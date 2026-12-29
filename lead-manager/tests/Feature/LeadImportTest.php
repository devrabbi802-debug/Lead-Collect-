<?php

namespace Tests\Feature;

use App\Enums\LeadStatus;
use App\Exceptions\LeadImportException;
use App\Models\Import;
use App\Models\Lead;
use App\Models\Tag;
use App\Models\User;
use App\Services\LeadImportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class LeadImportTest extends TestCase
{
    use RefreshDatabase;

    private function fixture(string $name): string
    {
        return base_path('tests/Fixtures/'.$name);
    }

    private function service(): LeadImportService
    {
        return app(LeadImportService::class);
    }

    public function test_it_imports_a_maplead_excel_export(): void
    {
        $import = $this->service()->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $this->assertSame('completed', $import->status);
        $this->assertSame(3, $import->total_rows);
        $this->assertSame(3, $import->imported_count);
        $this->assertSame(0, $import->updated_count);
        $this->assertSame(0, $import->skipped_count);
        $this->assertSame(0, $import->failed_count);
        $this->assertSame(3, Lead::query()->count());

        $coffee = Lead::query()->where('name', 'Dhanmondi Coffee House')->firstOrFail();
        $this->assertSame('ChIJ1234abcdEXAMPLE', $coffee->place_id);
        $this->assertSame('Coffee Shop', $coffee->category);
        $this->assertSame('+880 1711-000001', $coffee->phone);
        $this->assertSame(
            ['hello@dhanmondicoffee.example.com', 'info@dhanmondicoffee.example.com'],
            $coffee->emails,
        );
        $this->assertSame('https://dhanmondicoffee.example.com/', $coffee->website);
        $this->assertSame('https://dhanmondicoffee.example.com/logo.png', $coffee->logo_url);
        $this->assertSame(4.6, $coffee->rating);
        $this->assertSame(128, $coffee->reviews);
        $this->assertSame('https://www.google.com/maps/place/Dhanmondi+Coffee+House', $coffee->google_maps_url);
        $this->assertSame([
            'facebook' => 'https://facebook.com/dhanmondicoffee',
            'instagram' => 'https://instagram.com/dhanmondicoffee',
        ], $coffee->socials);
        $this->assertSame('OPERATIONAL', $coffee->business_status);
        $this->assertSame(23.7461, $coffee->latitude);
        $this->assertSame(90.3742, $coffee->longitude);
        $this->assertSame('google_maps', $coffee->source);
        $this->assertSame('coffee shops', $coffee->search_category);
        $this->assertSame('Dhanmondi, Dhaka', $coffee->search_location);
        $this->assertSame('2026-12-20 10:15:00', $coffee->collected_at?->format('Y-m-d H:i:s'));
        $this->assertSame('pid:chij1234abcdexample', $coffee->dedupe_key);
        $this->assertSame(LeadStatus::New, $coffee->status);
        $this->assertSame($import->id, $coffee->import_id);

        $dental = Lead::query()->where('name', 'Gulshan Dental Care')->firstOrFail();
        $this->assertNull($dental->website);
        $this->assertNull($dental->logo_url);
        $this->assertSame([], $dental->emails);
        $this->assertSame('https://www.google.com/maps?cid=10249957573652213375', $dental->google_maps_url);

        $fitness = Lead::query()->where('name', 'Banani Fitness Club')->firstOrFail();
        $this->assertNull($fitness->place_id);
        $this->assertSame('https://bananifitness.example.com/', $fitness->website);
        $this->assertSame(['twitter', 'youtube', 'tiktok'], array_keys($fitness->socials));
        $this->assertSame('https://x.com/bananifitness', $fitness->socials['twitter']);
        $this->assertStringStartsWith('nab:banani fitness club|8801911000003|', $fitness->dedupe_key);
    }

    public function test_it_imports_a_maplead_csv_export(): void
    {
        $import = $this->service()->import($this->fixture('sample-leads.csv'), 'sample-leads.csv');

        $this->assertSame(3, $import->imported_count);
        $this->assertSame(0, $import->failed_count);
        $this->assertSame(3, Lead::query()->count());

        $coffee = Lead::query()->where('name', 'Dhanmondi Coffee House')->firstOrFail();
        $this->assertSame(
            ['hello@dhanmondicoffee.example.com', 'info@dhanmondicoffee.example.com'],
            $coffee->emails,
        );
        $this->assertSame('https://dhanmondicoffee.example.com/', $coffee->website);
        $this->assertSame(4.6, $coffee->rating);
        $this->assertSame(128, $coffee->reviews);
        $this->assertSame(23.7461, $coffee->latitude);
        $this->assertSame('2026-12-20 10:15:00', $coffee->collected_at?->format('Y-m-d H:i:s'));
        $this->assertSame([
            'facebook' => 'https://facebook.com/dhanmondicoffee',
            'instagram' => 'https://instagram.com/dhanmondicoffee',
        ], $coffee->socials);

        $dental = Lead::query()->where('name', 'Gulshan Dental Care')->firstOrFail();
        $this->assertNull($dental->website);
        $this->assertSame('https://www.google.com/maps?cid=10249957573652213375', $dental->google_maps_url);

        $fitness = Lead::query()->where('name', 'Banani Fitness Club')->firstOrFail();
        $this->assertSame(['twitter', 'youtube', 'tiktok'], array_keys($fitness->socials));
        $this->assertSame('https://bananifitness.example.com/', $fitness->website);
    }

    public function test_reimporting_merges_new_data_and_keeps_management_state(): void
    {
        $service = $this->service();
        $service->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $coffee = Lead::query()->where('name', 'Dhanmondi Coffee House')->firstOrFail();
        $coffee->changeStatus(LeadStatus::Contacted);
        $coffee->update([
            'is_starred' => true,
            'follow_up_at' => '2027-01-05',
            'description' => 'My custom description.',
        ]);
        $tag = Tag::factory()->create(['name' => 'Hot']);
        $coffee->tags()->attach($tag);
        $coffee->notes()->create(['body' => 'Called once.']);

        $fitness = Lead::query()->where('name', 'Banani Fitness Club')->firstOrFail();
        $fitness->update(['website' => null, 'emails' => []]);

        $again = $service->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $this->assertSame(0, $again->imported_count);
        $this->assertSame(1, $again->updated_count);
        $this->assertSame(2, $again->skipped_count);
        $this->assertSame(3, Lead::query()->count());

        $coffee->refresh();
        $this->assertSame(LeadStatus::Contacted, $coffee->status);
        $this->assertTrue($coffee->is_starred);
        $this->assertSame('2027-01-05', $coffee->follow_up_at?->format('Y-m-d'));
        $this->assertSame('My custom description.', $coffee->description);
        $this->assertTrue($coffee->tags->contains($tag));
        $this->assertCount(1, $coffee->notes);

        $fitness->refresh();
        $this->assertSame('https://bananifitness.example.com/', $fitness->website);
        $this->assertSame(['join@bananifitness.example.com'], $fitness->emails);
    }

    public function test_overwrite_mode_replaces_fields_from_file_but_preserves_pipeline_data(): void
    {
        $service = $this->service();
        $service->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $coffee = Lead::query()->where('name', 'Dhanmondi Coffee House')->firstOrFail();
        $coffee->changeStatus(LeadStatus::Qualified);
        $coffee->update(['is_starred' => true, 'follow_up_at' => '2027-02-01']);
        $tag = Tag::factory()->create(['name' => 'Priority']);
        $coffee->tags()->attach($tag);
        $coffee->notes()->create(['body' => 'Keep this note.']);

        Lead::query()->get()->each->update([
            'description' => 'Old description',
            'category' => 'Stale category',
        ]);

        $result = $service->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx', overwriteExisting: true);

        $this->assertSame(0, $result->imported_count);
        $this->assertSame(3, $result->updated_count);
        $this->assertSame(0, $result->skipped_count);
        $this->assertSame(3, Lead::query()->count());

        $coffee->refresh();
        $this->assertStringStartsWith('A neighbourhood specialty coffee shop', $coffee->description);
        $this->assertSame('Coffee Shop', $coffee->category);
        $this->assertSame(LeadStatus::Qualified, $coffee->status);
        $this->assertTrue($coffee->is_starred);
        $this->assertSame('2027-02-01', $coffee->follow_up_at?->format('Y-m-d'));
        $this->assertTrue($coffee->tags->contains($tag));
        $this->assertCount(1, $coffee->notes);
    }

    public function test_it_matches_a_manual_lead_without_place_id_when_the_export_fills_it(): void
    {
        $manual = Lead::factory()->create([
            'name' => 'Dhanmondi Coffee House',
            'phone' => '+880 1711-000001',
            'address' => 'House 12, Road 5, Dhanmondi, Dhaka 1205',
            'place_id' => null,
            'website' => null,
            'emails' => [],
            'socials' => [],
            'status' => LeadStatus::Qualified,
        ]);

        $import = $this->service()->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $this->assertSame(3, Lead::query()->count());
        $this->assertSame(2, $import->imported_count);
        $this->assertSame(1, $import->updated_count);

        $manual->refresh();
        $this->assertSame('ChIJ1234abcdEXAMPLE', $manual->place_id);
        $this->assertSame('pid:chij1234abcdexample', $manual->dedupe_key);
        $this->assertSame('https://dhanmondicoffee.example.com/', $manual->website);
        $this->assertSame(LeadStatus::Qualified, $manual->status);
    }

    public function test_it_records_failed_imports_for_invalid_files(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'maplead-bad-');
        file_put_contents($path, "Something,Else\n1,2\n");

        try {
            $this->service()->import($path, 'not-a-maplead-export.csv');
            $this->fail('Expected a LeadImportException to be thrown.');
        } catch (LeadImportException $exception) {
            $this->assertStringContainsString('header', $exception->getMessage());
        } finally {
            @unlink($path);
        }

        $import = Import::query()->firstOrFail();
        $this->assertSame('failed', $import->status);
        $this->assertNotNull($import->error_message);
        $this->assertSame(0, Lead::query()->count());
    }

    public function test_it_rejects_unsupported_file_types_and_records_a_failed_import(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'maplead-pdf-');

        try {
            $this->service()->import($path, 'leads.pdf');
            $this->fail('Expected a LeadImportException to be thrown.');
        } catch (LeadImportException $exception) {
            $this->assertStringContainsString('Unsupported file type', $exception->getMessage());
        } finally {
            @unlink($path);
        }

        $import = Import::query()->firstOrFail();
        $this->assertSame('failed', $import->status);
        $this->assertSame('pdf', $import->format);
    }

    public function test_user_can_import_a_file_through_the_upload_form(): void
    {
        $user = User::factory()->create();
        $file = new UploadedFile(
            $this->fixture('sample-leads.xlsx'),
            'sample-leads.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            null,
            true,
        );

        $response = $this->actingAs($user)->post(route('imports.store'), ['file' => $file]);

        $response->assertRedirect(route('imports.index'));
        $response->assertSessionHas('status');
        $this->assertDatabaseHas('imports', [
            'original_filename' => 'sample-leads.xlsx',
            'user_id' => $user->id,
            'status' => 'completed',
            'imported_count' => 3,
        ]);
        $this->assertSame(3, Lead::query()->count());

        $this->actingAs($user)
            ->get(route('imports.index'))
            ->assertOk()
            ->assertSee('sample-leads.xlsx')
            ->assertSee('Import history');
    }

    public function test_upload_form_rejects_invalid_files(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('imports.store'), [
                'file' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf'),
            ])
            ->assertSessionHasErrors('file');

        $this->assertSame(0, Import::query()->count());

        $badCsv = UploadedFile::fake()->createWithContent('bad.csv', "Something,Else\n1,2\n");

        $this->actingAs($user)
            ->post(route('imports.store'), ['file' => $badCsv])
            ->assertRedirect(route('imports.index'))
            ->assertSessionHas('error');

        $this->assertDatabaseHas('imports', ['original_filename' => 'bad.csv', 'status' => 'failed']);
        $this->assertSame(0, Lead::query()->count());
    }

    public function test_sample_files_can_be_downloaded(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get(route('imports.sample', 'xlsx'))
            ->assertOk()
            ->assertDownload('maplead-sample-leads.xlsx');

        $this->actingAs($user)
            ->get(route('imports.sample', 'csv'))
            ->assertOk()
            ->assertDownload('maplead-sample-leads.csv');

        $this->actingAs($user)->get(route('imports.sample', 'pdf'))->assertNotFound();
    }

    public function test_importing_a_row_without_place_id_matches_the_existing_lead_with_place_id(): void
    {
        $service = $this->service();
        $service->import($this->fixture('sample-leads.xlsx'), 'sample-leads.xlsx');

        $csv = str_replace('ChIJ1234abcdEXAMPLE', '', (string) file_get_contents($this->fixture('sample-leads.csv')));
        $path = tempnam(sys_get_temp_dir(), 'maplead-nopid-');
        file_put_contents($path, $csv);

        try {
            $result = $service->import($path, 'sample-leads.csv');
        } finally {
            @unlink($path);
        }

        $this->assertSame(0, $result->imported_count);
        $this->assertSame(0, $result->updated_count);
        $this->assertSame(3, $result->skipped_count);
        $this->assertSame(3, Lead::query()->count());
        $this->assertSame('ChIJ1234abcdEXAMPLE', Lead::query()->where('name', 'Dhanmondi Coffee House')->value('place_id'));
    }

    public function test_importing_with_a_different_place_id_and_same_phone_merges_instead_of_duplicating(): void
    {
        $existing = Lead::factory()->create([
            'place_id' => 'ChIJOLDLISTING',
            'name' => 'Medical & Dental',
            'phone' => '+1 647-555-0100',
            'address' => '10 King St, Toronto, ON',
            'website' => null,
            'category' => null,
        ]);

        $path = tempnam(sys_get_temp_dir(), 'maplead-match-');
        file_put_contents($path, implode("\r\n", [
            'Company Name,Category,Phone,Website,Address,Place ID',
            'Medical Dental,Dental Clinic,16475550100,https://meddental.example.com/,"10 King St., Toronto, ON",ChIJNEWLISTING',
        ]));

        try {
            $result = $this->service()->import($path, 'leads.csv');
        } finally {
            @unlink($path);
        }

        $this->assertSame(0, $result->imported_count);
        $this->assertSame(1, $result->updated_count);
        $this->assertSame(1, Lead::query()->count());

        $existing->refresh();
        $this->assertSame('https://meddental.example.com/', $existing->website);
        $this->assertSame('Dental Clinic', $existing->category);
        $this->assertSame('ChIJOLDLISTING', $existing->place_id);
        $this->assertSame('pid:chijoldlisting', $existing->dedupe_key);
    }

    public function test_importing_keeps_same_name_and_phone_leads_with_different_addresses_as_separate_branches(): void
    {
        Lead::factory()->create([
            'place_id' => 'ChIJBRANCHONE',
            'name' => 'Smile Dental',
            'phone' => '+1 416-555-0100',
            'address' => '10 King St, Toronto, ON',
        ]);

        $path = tempnam(sys_get_temp_dir(), 'maplead-branch-');
        file_put_contents($path, implode("\r\n", [
            'Company Name,Phone,Address,Place ID',
            'Smile Dental,+1 416-555-0100,"20 Queen St, Toronto, ON",ChIJBRANCHTWO',
        ]));

        try {
            $result = $this->service()->import($path, 'leads.csv');
        } finally {
            @unlink($path);
        }

        $this->assertSame(1, $result->imported_count);
        $this->assertSame(0, $result->updated_count);
        $this->assertSame(2, Lead::query()->count());
    }
}
