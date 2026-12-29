<?php

namespace Tests\Feature;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Models\Lead;
use App\Models\Tag;
use App\Models\User;
use App\Services\LeadExporter;
use App\Services\LeadImportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PhpOffice\PhpSpreadsheet\Reader\Xlsx as XlsxReader;
use PhpOffice\PhpSpreadsheet\Shared\Date;
use Tests\TestCase;

class LeadExportTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function exportLeadAttributes(): array
    {
        return [
            'place_id' => 'ChIJEXPORT123',
            'name' => 'Exportable Coffee',
            'category' => 'Coffee Shop',
            'phone' => '+880 1711-555555',
            'emails' => ['hello@exportable.example.com', 'sales@exportable.example.com'],
            'website' => 'https://exportable.example.com/',
            'logo_url' => 'https://exportable.example.com/logo.png',
            'description' => 'Great coffee and pastries.',
            'address' => 'Road 10, Dhanmondi, Dhaka',
            'rating' => 4.4,
            'reviews' => 88,
            'google_maps_url' => 'https://www.google.com/maps/place/Exportable+Coffee',
            'socials' => ['facebook' => 'https://facebook.com/exportable', 'instagram' => 'https://instagram.com/exportable'],
            'business_status' => 'OPERATIONAL',
            'latitude' => 23.7461,
            'longitude' => 90.3742,
            'source' => 'google_maps',
            'search_category' => 'coffee shops',
            'search_location' => 'Dhanmondi, Dhaka',
            'collected_at' => '2026-12-20 10:15:00',
            'status' => LeadStatus::Contacted,
            'contact_method' => ContactMethod::WhatsApp,
            'whatsapp_status' => WhatsAppStatus::Yes,
            'is_starred' => true,
            'follow_up_at' => '2027-01-10',
        ];
    }

    public function test_guests_cannot_export_leads(): void
    {
        $this->get(route('leads.export'))->assertRedirect(route('login'));
    }

    public function test_it_exports_leads_to_excel_with_management_columns(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create($this->exportLeadAttributes());
        $tag = Tag::factory()->create(['name' => 'Hot']);
        $lead->tags()->attach($tag);
        $lead->notes()->create(['body' => "Called on Monday.\nInterested in a demo."]);

        $response = $this->actingAs($user)->get(route('leads.export', ['format' => 'xlsx']));

        $response->assertOk();
        $response->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $this->assertStringContainsString('attachment; filename="maplead-leads-', (string) $response->headers->get('Content-Disposition'));

        $path = tempnam(sys_get_temp_dir(), 'maplead-export-test-');
        file_put_contents($path, $response->getContent());

        try {
            $spreadsheet = (new XlsxReader)->load($path);
            $sheet = $spreadsheet->getSheetByName('Leads');
            $this->assertNotNull($sheet);

            $headers = [];
            foreach (range(1, count(LeadExporter::COLUMNS)) as $column) {
                $headers[] = $sheet->getCell([$column, 1])->getValue();
            }
            $this->assertSame(array_column(LeadExporter::COLUMNS, 'header'), $headers);
            $this->assertSame('Company Name', $headers[1]);
            $this->assertSame('Logo URL', $headers[22]);
            $this->assertSame('Status', $headers[23]);
            $this->assertSame('Contacted Via', $headers[24]);
            $this->assertSame('WhatsApp', $headers[25]);
            $this->assertSame('Notes', $headers[29]);

            $this->assertSame('Exportable Coffee', $sheet->getCell('B2')->getValue());
            $this->assertSame('https://www.google.com/maps/place/Exportable+Coffee', $sheet->getCell('B2')->getHyperlink()->getUrl());
            $this->assertSame("hello@exportable.example.com\nsales@exportable.example.com", $sheet->getCell('E2')->getValue());
            $this->assertSame('Yes', $sheet->getCell('F2')->getValue());
            $this->assertSame('exportable.example.com', $sheet->getCell('G2')->getValue());
            $this->assertSame('https://exportable.example.com/', $sheet->getCell('G2')->getHyperlink()->getUrl());
            $this->assertSame(4.4, $sheet->getCell('K2')->getValue());
            $this->assertSame(88, $sheet->getCell('L2')->getValue());
            $this->assertSame('Open in Maps', $sheet->getCell('M2')->getValue());
            $this->assertSame('https://www.google.com/maps/place/Exportable+Coffee', $sheet->getCell('M2')->getHyperlink()->getUrl());
            $this->assertSame("Facebook: https://facebook.com/exportable\nInstagram: https://instagram.com/exportable", $sheet->getCell('N2')->getValue());
            $this->assertSame('ChIJEXPORT123', $sheet->getCell('R2')->getValue());
            $this->assertSame('2026-12-20 10:15:00', Date::excelToDateTimeObject($sheet->getCell('V2')->getValue())->format('Y-m-d H:i:s'));
            $this->assertSame('https://exportable.example.com/logo.png', $sheet->getCell('W2')->getValue());
            $this->assertSame('Contacted', $sheet->getCell('X2')->getValue());
            $this->assertSame('WhatsApp', $sheet->getCell('Y2')->getValue());
            $this->assertSame('Has WhatsApp', $sheet->getCell('Z2')->getValue());
            $this->assertSame('Hot', $sheet->getCell('AA2')->getValue());
            $this->assertSame('2027-01-10', $sheet->getCell('AB2')->getValue());
            $this->assertSame('Yes', $sheet->getCell('AC2')->getValue());
            $this->assertSame("Called on Monday.\nInterested in a demo.", $sheet->getCell('AD2')->getValue());

            $spreadsheet->disconnectWorksheets();
        } finally {
            @unlink($path);
        }
    }

    public function test_it_exports_csv_with_bom_and_escapes_multiline_values(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create($this->exportLeadAttributes());
        $lead->tags()->attach(Tag::factory()->create(['name' => 'Hot']));
        $lead->notes()->create(['body' => "Line one\nLine two"]);

        $response = $this->actingAs($user)->get(route('leads.export', ['format' => 'csv']));

        $response->assertOk();
        $this->assertStringContainsString('text/csv', (string) $response->headers->get('Content-Type'));
        $content = $response->getContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $content);

        $handle = fopen('php://temp', 'r+');
        fwrite($handle, substr($content, 3));
        rewind($handle);
        $headers = fgetcsv($handle, 0, ',', '"', '');
        $row = fgetcsv($handle, 0, ',', '"', '');
        fclose($handle);

        $this->assertSame('Company Name', $headers[1]);
        $this->assertContains('Status', $headers);
        $this->assertContains('Notes', $headers);

        $row = array_combine($headers, $row);
        $this->assertSame('Exportable Coffee', $row['Company Name']);
        $this->assertSame('hello@exportable.example.com; sales@exportable.example.com', $row['Email(s)']);
        $this->assertSame('Contacted', $row['Status']);
        $this->assertSame('WhatsApp', $row['Contacted Via']);
        $this->assertSame('Has WhatsApp', $row['WhatsApp']);
        $this->assertSame('Hot', $row['Tags']);
        $this->assertSame('2027-01-10', $row['Follow Up']);
        $this->assertSame('Line one; Line two', $row['Notes']);
    }

    public function test_export_respects_filters_and_selected_ids(): void
    {
        $user = User::factory()->create();
        $coffee = Lead::factory()->create(['name' => 'Alpha Coffee', 'status' => LeadStatus::New]);
        $dental = Lead::factory()->create(['name' => 'Beta Dental', 'status' => LeadStatus::Contacted]);
        Lead::factory()->create(['name' => 'Gamma Gym', 'status' => LeadStatus::Contacted]);

        $filtered = $this->actingAs($user)->get(route('leads.export', ['format' => 'csv', 'status' => 'contacted']));
        $filtered->assertOk();
        $filteredCsv = $filtered->getContent();
        $this->assertStringContainsString('Beta Dental', $filteredCsv);
        $this->assertStringContainsString('Gamma Gym', $filteredCsv);
        $this->assertStringNotContainsString('Alpha Coffee', $filteredCsv);

        $selected = $this->actingAs($user)->get(route('leads.export', ['format' => 'csv', 'ids' => [$coffee->id]]));
        $selected->assertOk();
        $selectedCsv = $selected->getContent();
        $this->assertStringContainsString('Alpha Coffee', $selectedCsv);
        $this->assertStringNotContainsString('Beta Dental', $selectedCsv);
        $this->assertStringNotContainsString('Gamma Gym', $selectedCsv);
        $this->assertNotEmpty($dental);
    }

    public function test_exported_excel_round_trips_through_the_importer_without_duplicates(): void
    {
        $lead = Lead::factory()->create($this->exportLeadAttributes());
        $lead->tags()->attach(Tag::factory()->create(['name' => 'Hot']));
        $lead->notes()->create(['body' => 'Round trip note']);

        $exporter = app(LeadExporter::class);
        $content = $exporter->toXlsx(Lead::query()->with(['tags', 'notes'])->get());

        $path = tempnam(sys_get_temp_dir(), 'maplead-roundtrip-');
        file_put_contents($path, $content);

        try {
            $service = app(LeadImportService::class);

            $again = $service->import($path, 'maplead-leads-export.xlsx');
            $this->assertSame(0, $again->imported_count);
            $this->assertSame(0, $again->updated_count);
            $this->assertSame(1, $again->skipped_count);
            $this->assertSame(1, Lead::query()->count());

            Lead::query()->delete();
            $fresh = $service->import($path, 'maplead-leads-export.xlsx');
            $this->assertSame(1, $fresh->imported_count);
            $this->assertSame(0, $fresh->failed_count);

            $imported = Lead::query()->firstOrFail();
            $this->assertSame('Exportable Coffee', $imported->name);
            $this->assertSame('ChIJEXPORT123', $imported->place_id);
            $this->assertSame(['hello@exportable.example.com', 'sales@exportable.example.com'], $imported->emails);
            $this->assertSame('https://exportable.example.com/', $imported->website);
            $this->assertSame('https://exportable.example.com/logo.png', $imported->logo_url);
            $this->assertSame(4.4, $imported->rating);
            $this->assertSame(88, $imported->reviews);
            $this->assertSame([
                'facebook' => 'https://facebook.com/exportable',
                'instagram' => 'https://instagram.com/exportable',
            ], $imported->socials);
            $this->assertSame(23.7461, $imported->latitude);
            $this->assertSame(90.3742, $imported->longitude);
            $this->assertSame('2026-12-20 10:15:00', $imported->collected_at?->format('Y-m-d H:i:s'));
            $this->assertSame(LeadStatus::New, $imported->status);
            $this->assertNull($imported->contact_method);
            $this->assertSame(WhatsAppStatus::No, $imported->whatsapp_status);
        } finally {
            @unlink($path);
        }
    }
}
