<?php

namespace Tests\Feature;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LeadManagementTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_shows_lead_statistics(): void
    {
        $user = User::factory()->create();

        Lead::factory()->create();
        Lead::factory()->status(LeadStatus::Contacted)->create([
            'website' => null,
            'emails' => [],
            'follow_up_at' => today(),
            'name' => 'Follow Up Clinic',
        ]);
        Lead::factory()->starred()->status(LeadStatus::Converted)->create();

        $response = $this->actingAs($user)->get(route('dashboard'));

        $response->assertOk();
        $response->assertSee('Lead overview');
        $response->assertSee('Follow Up Clinic');
        $response->assertViewHas('totalLeads', 3);
        $response->assertViewHas('withEmail', 2);
        $response->assertViewHas('withWebsite', 2);
        $response->assertViewHas('withoutWebsite', 1);
        $response->assertViewHas('starred', 1);
        $response->assertViewHas('followUpCount', 1);
    }

    public function test_dashboard_shows_onboarding_when_there_are_no_leads(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertSee('Import your first MapLead export')
            ->assertSee('Download sample Excel');
    }

    public function test_leads_index_can_be_searched_and_filtered(): void
    {
        $user = User::factory()->create();

        $coffee = Lead::factory()->create([
            'name' => 'Dhanmondi Coffee House',
            'category' => 'Coffee Shop',
            'website' => 'https://coffee.example.com/',
            'emails' => ['hello@coffee.example.com'],
            'search_category' => 'cafes',
            'search_location' => 'Dhanmondi, Dhaka',
            'status' => LeadStatus::New,
            'is_starred' => false,
            'follow_up_at' => null,
        ]);

        $dental = Lead::factory()->create([
            'name' => 'Gulshan Dental Care',
            'category' => 'Dental Clinic',
            'website' => null,
            'emails' => [],
            'search_category' => 'dentists',
            'search_location' => 'Gulshan, Dhaka',
            'status' => LeadStatus::Contacted,
            'is_starred' => false,
            'follow_up_at' => null,
        ]);

        $tag = Tag::factory()->create(['name' => 'Hot']);
        $fitness = Lead::factory()->create([
            'name' => 'Banani Fitness Club',
            'category' => 'Gym',
            'website' => null,
            'emails' => [],
            'search_category' => 'gyms',
            'status' => LeadStatus::Qualified,
            'is_starred' => true,
            'follow_up_at' => today()->subDay(),
        ]);
        $fitness->tags()->attach($tag);

        $this->actingAs($user)->get(route('leads.index'))
            ->assertOk()
            ->assertSee('Dhanmondi Coffee House')
            ->assertSee('Gulshan Dental Care')
            ->assertSee('Banani Fitness Club');

        $this->actingAs($user)->get(route('leads.index', ['q' => 'coffee']))
            ->assertOk()
            ->assertSee('Dhanmondi Coffee House')
            ->assertDontSee('Gulshan Dental Care');

        $this->actingAs($user)->get(route('leads.index', ['q' => 'gulshan dhaka']))
            ->assertOk()
            ->assertSee('Gulshan Dental Care')
            ->assertDontSee('Banani Fitness Club');

        $this->actingAs($user)->get(route('leads.index', ['status' => 'contacted']))
            ->assertOk()
            ->assertSee('Gulshan Dental Care')
            ->assertDontSee('Dhanmondi Coffee House')
            ->assertDontSee('Banani Fitness Club');

        $this->actingAs($user)->get(route('leads.index', ['website' => 'no']))
            ->assertOk()
            ->assertSee('Gulshan Dental Care')
            ->assertSee('Banani Fitness Club')
            ->assertDontSee('Dhanmondi Coffee House');

        $this->actingAs($user)->get(route('leads.index', ['email' => 'yes']))
            ->assertOk()
            ->assertSee('Dhanmondi Coffee House')
            ->assertDontSee('Gulshan Dental Care');

        $this->actingAs($user)->get(route('leads.index', ['tag' => $tag->id]))
            ->assertOk()
            ->assertSee('Banani Fitness Club')
            ->assertDontSee('Dhanmondi Coffee House');

        $this->actingAs($user)->get(route('leads.index', ['starred' => '1']))
            ->assertOk()
            ->assertSee('Banani Fitness Club')
            ->assertDontSee('Gulshan Dental Care');

        $this->actingAs($user)->get(route('leads.index', ['follow_up' => 'due']))
            ->assertOk()
            ->assertSee('Banani Fitness Club')
            ->assertDontSee('Dhanmondi Coffee House');

        $sorted = $this->actingAs($user)->get(route('leads.index', ['sort' => 'name']));
        $sorted->assertOk();
        $this->assertSame(
            ['Banani Fitness Club', 'Dhanmondi Coffee House', 'Gulshan Dental Care'],
            $sorted->viewData('leads')->pluck('name')->all(),
        );

        $this->actingAs($user)->get(route('leads.index', ['status' => 'not-a-status', 'sort' => 'bogus']))
            ->assertOk()
            ->assertSee('Dhanmondi Coffee House')
            ->assertSee('Gulshan Dental Care');
    }

    public function test_leads_table_exposes_copy_text_attributes_for_ctrl_click_copy(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'name' => 'Copyable Coffee',
            'category' => 'Coffee Shop',
            'phone' => '+880 1711-222333',
            'emails' => ['hello@copyable.example.com', 'sales@copyable.example.com'],
            'website' => 'https://copyable.example.com/',
            'address' => 'Road 5, Dhanmondi',
            'search_location' => 'Dhanmondi, Dhaka',
            'is_starred' => true,
            'rating' => 4.6,
            'reviews' => 88,
            'follow_up_at' => '2027-01-15',
        ]);
        $lead->tags()->attach(Tag::factory()->create(['name' => 'Hot']));

        $response = $this->actingAs($user)->get(route('leads.index'));

        $response->assertOk()
            ->assertSee('data-ctrl-copy', false)
            ->assertSee('data-copy-text="Copyable Coffee"', false)
            ->assertSee('data-copy-text="Coffee Shop"', false)
            ->assertSee('data-copy-text="+880 1711-222333"', false)
            ->assertSee('data-copy-text="hello@copyable.example.com"', false)
            ->assertSee('data-copy-text="sales@copyable.example.com"', false)
            ->assertSee('data-copy-text="https://copyable.example.com/"', false)
            ->assertSee('data-copy-text="Road 5, Dhanmondi"', false)
            ->assertSee('data-copy-text="Dhanmondi, Dhaka"', false)
            ->assertSee('data-copy-text="Hot"', false)
            ->assertSee('data-copy-text="Jan 15, 2027"', false)
            ->assertSee('id="toastStack"', false)
            ->assertSee('click any text to copy');
    }

    public function test_user_can_create_a_lead(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post(route('leads.store'), [
            'name' => '  New   Bakery  ',
            'category' => 'Bakery',
            'phone' => '+880 123456',
            'emails' => "Hello@Bakery.example.com\nnot-an-email\nsales@bakery.example.com",
            'website' => 'bakery.example.com',
            'description' => 'Fresh bread every morning.',
            'address' => 'Road 1, Dhanmondi',
            'rating' => 4.7,
            'reviews' => 25,
            'google_maps_url' => '',
            'socials' => [
                'facebook' => 'https://facebook.com/newbakery',
                'instagram' => '',
            ],
            'place_id' => 'ChIJNEWPLACE',
            'source' => 'manual',
            'search_category' => 'bakeries',
            'search_location' => 'Dhanmondi, Dhaka',
            'collected_at' => '2026-12-20T10:15',
            'status' => 'new',
            'contact_method' => 'instagram',
            'whatsapp_status' => 'yes',
            'is_starred' => '1',
        ]);

        $lead = Lead::query()->firstOrFail();
        $response->assertRedirect(route('leads.show', $lead));

        $this->assertSame('New Bakery', $lead->name);
        $this->assertSame('Bakery', $lead->category);
        $this->assertSame(['hello@bakery.example.com', 'sales@bakery.example.com'], $lead->emails);
        $this->assertSame('https://bakery.example.com', $lead->website);
        $this->assertSame(['facebook' => 'https://facebook.com/newbakery'], $lead->socials);
        $this->assertSame(4.7, $lead->rating);
        $this->assertSame(25, $lead->reviews);
        $this->assertSame('https://www.google.com/maps/place/?q=place_id:ChIJNEWPLACE', $lead->google_maps_url);
        $this->assertSame('2026-12-20 10:15:00', $lead->collected_at?->format('Y-m-d H:i:s'));
        $this->assertTrue($lead->is_starred);
        $this->assertSame(LeadStatus::New, $lead->status);
        $this->assertSame(ContactMethod::Instagram, $lead->contact_method);
        $this->assertSame(WhatsAppStatus::Yes, $lead->whatsapp_status);
        $this->assertNotNull($lead->last_contacted_at);
        $this->assertSame('pid:chijnewplace', $lead->dedupe_key);
    }

    public function test_creating_a_duplicate_lead_returns_a_validation_error(): void
    {
        $user = User::factory()->create();
        Lead::factory()->create(['place_id' => 'ChIJDUPLICATE']);

        $this->actingAs($user)
            ->from(route('leads.create'))
            ->post(route('leads.store'), [
                'name' => 'Another Business',
                'place_id' => 'ChIJDUPLICATE',
                'status' => 'new',
            ])
            ->assertRedirect(route('leads.create'))
            ->assertSessionHasErrors('name');

        $this->assertSame(1, Lead::query()->count());
    }

    public function test_lead_validation_errors_are_reported(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->from(route('leads.create'))
            ->post(route('leads.store'), [
                'name' => '',
                'rating' => 9,
                'reviews' => -3,
                'latitude' => 200,
                'website' => 'not a website',
                'socials' => ['facebook' => 'not-a-url'],
                'status' => 'bogus',
                'contact_method' => 'pigeon',
                'whatsapp_status' => 'maybe',
            ])
            ->assertSessionHasErrors(['name', 'rating', 'reviews', 'latitude', 'website', 'socials.facebook', 'status', 'contact_method', 'whatsapp_status']);

        $this->assertSame(0, Lead::query()->count());
    }

    public function test_user_can_update_a_lead(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'name' => 'Original Name',
            'website' => null,
            'emails' => [],
            'status' => LeadStatus::New,
        ]);

        $response = $this->actingAs($user)->put(route('leads.update', $lead), [
            'name' => 'Updated Name',
            'category' => 'Updated Category',
            'phone' => '+880 999',
            'emails' => "one@example.com\ntwo@example.com",
            'website' => 'https://updated.example.com/',
            'description' => 'Updated description',
            'address' => 'Updated address',
            'status' => 'contacted',
            'contact_method' => 'whatsapp',
            'whatsapp_status' => 'no',
            'follow_up_at' => '2027-01-15',
        ]);

        $response->assertRedirect(route('leads.show', $lead));
        $lead->refresh();

        $this->assertSame('Updated Name', $lead->name);
        $this->assertSame('Updated Category', $lead->category);
        $this->assertSame(['one@example.com', 'two@example.com'], $lead->emails);
        $this->assertSame('https://updated.example.com/', $lead->website);
        $this->assertSame(LeadStatus::Contacted, $lead->status);
        $this->assertSame(ContactMethod::WhatsApp, $lead->contact_method);
        $this->assertSame(WhatsAppStatus::No, $lead->whatsapp_status);
        $this->assertNotNull($lead->last_contacted_at);
        $this->assertSame('2027-01-15', $lead->follow_up_at?->format('Y-m-d'));
    }

    public function test_updating_a_lead_cannot_collide_with_another_leads_dedupe_key(): void
    {
        $user = User::factory()->create();
        Lead::factory()->create(['place_id' => 'ChIJTAKEN']);
        $lead = Lead::factory()->create(['place_id' => 'ChIJMINE']);

        $this->actingAs($user)
            ->from(route('leads.edit', $lead))
            ->put(route('leads.update', $lead), [
                'name' => $lead->name,
                'place_id' => 'ChIJTAKEN',
                'status' => $lead->status->value,
            ])
            ->assertRedirect(route('leads.edit', $lead))
            ->assertSessionHasErrors('name');

        $this->assertSame('ChIJMINE', $lead->fresh()->place_id);
    }

    public function test_status_can_be_changed_and_sets_last_contacted_at(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create(['status' => LeadStatus::New, 'last_contacted_at' => null]);

        $this->actingAs($user)
            ->from(route('leads.show', $lead))
            ->patch(route('leads.status', $lead), ['status' => 'contacted'])
            ->assertRedirect(route('leads.show', $lead));

        $lead->refresh();
        $this->assertSame(LeadStatus::Contacted, $lead->status);
        $this->assertNotNull($lead->last_contacted_at);

        $this->actingAs($user)
            ->patch(route('leads.status', $lead), ['status' => 'invalid'])
            ->assertSessionHasErrors('status');

        $this->assertSame(LeadStatus::Contacted, $lead->fresh()->status);
    }

    public function test_status_and_contact_method_update_inline_with_json_responses(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'status' => LeadStatus::New,
            'contact_method' => null,
            'last_contacted_at' => null,
        ]);

        $this->actingAs($user)
            ->patchJson(route('leads.status', $lead), ['status' => 'qualified'])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'status' => 'qualified',
                'status_label' => 'Qualified',
                'message' => 'Status updated to Qualified.',
            ]);

        $this->assertSame(LeadStatus::Qualified, $lead->fresh()->status);
        $this->assertNotNull($lead->fresh()->last_contacted_at);

        $this->actingAs($user)
            ->patchJson(route('leads.contact-method', $lead), ['contact_method' => 'whatsapp'])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'contact_method' => 'whatsapp',
                'contact_method_label' => 'WhatsApp',
                'contact_method_tone' => 'whatsapp',
                'message' => 'Contacted via WhatsApp saved.',
            ]);

        $this->assertSame(ContactMethod::WhatsApp, $lead->fresh()->contact_method);

        $this->actingAs($user)
            ->patchJson(route('leads.contact-method', $lead), ['contact_method' => ''])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'contact_method' => null,
                'contact_method_label' => null,
                'contact_method_tone' => null,
                'message' => 'Contact method cleared.',
            ]);

        $this->assertNull($lead->fresh()->contact_method);

        $this->actingAs($user)
            ->patchJson(route('leads.whatsapp-status', $lead), ['whatsapp_status' => 'yes'])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'whatsapp_status' => 'yes',
                'whatsapp_status_label' => 'Has WhatsApp',
                'whatsapp_status_tone' => 'yes',
                'message' => 'WhatsApp status: Has WhatsApp.',
            ]);

        $this->assertSame(WhatsAppStatus::Yes, $lead->fresh()->whatsapp_status);

        $this->actingAs($user)
            ->patchJson(route('leads.whatsapp-status', $lead), ['whatsapp_status' => ''])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'whatsapp_status' => null,
                'whatsapp_status_label' => null,
                'whatsapp_status_tone' => null,
                'message' => 'WhatsApp status cleared.',
            ]);

        $this->assertNull($lead->fresh()->whatsapp_status);
    }

    public function test_whatsapp_status_can_be_updated_filtered_and_bulk_updated(): void
    {
        $user = User::factory()->create();
        $unknownLead = Lead::factory()->create([
            'name' => 'Unknown WhatsApp Lead',
            'phone' => '+880 1711-000001',
            'whatsapp_status' => null,
        ]);
        $yesLead = Lead::factory()->create([
            'name' => 'Has WhatsApp Lead',
            'phone' => '+880 1711-000002',
            'whatsapp_status' => WhatsAppStatus::Yes,
        ]);
        $noneLead = Lead::factory()->create([
            'name' => 'Unchecked WhatsApp Lead',
            'phone' => '+880 1711-000003',
            'whatsapp_status' => null,
        ]);

        $this->actingAs($user)
            ->get(route('leads.index'))
            ->assertOk()
            ->assertSee('WhatsApp?')
            ->assertSee('whatsapp-toggle', false);

        $this->actingAs($user)
            ->from(route('leads.index'))
            ->patch(route('leads.whatsapp-status', $unknownLead), ['whatsapp_status' => 'no'])
            ->assertRedirect(route('leads.index'));
        $this->assertSame(WhatsAppStatus::No, $unknownLead->fresh()->whatsapp_status);

        $this->actingAs($user)
            ->patch(route('leads.whatsapp-status', $unknownLead), ['whatsapp_status' => 'maybe'])
            ->assertSessionHasErrors('whatsapp_status');
        $this->assertSame(WhatsAppStatus::No, $unknownLead->fresh()->whatsapp_status);

        $this->actingAs($user)
            ->get(route('leads.index', ['whatsapp_status' => 'yes']))
            ->assertOk()
            ->assertSee($yesLead->name)
            ->assertDontSee($unknownLead->name);

        $this->actingAs($user)
            ->get(route('leads.index', ['whatsapp_status' => 'no']))
            ->assertOk()
            ->assertSee($unknownLead->name)
            ->assertDontSee($noneLead->name)
            ->assertDontSee($yesLead->name);

        $this->actingAs($user)
            ->get(route('leads.index', ['whatsapp_status' => 'none']))
            ->assertOk()
            ->assertSee($noneLead->name)
            ->assertDontSee($unknownLead->name)
            ->assertDontSee($yesLead->name);

        $this->actingAs($user)
            ->get(route('leads.show', $yesLead))
            ->assertOk()
            ->assertSee('Has WhatsApp')
            ->assertSee('id="side-whatsapp-status"', false);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$unknownLead->id, $yesLead->id], 'action' => 'whatsapp:no'])
            ->assertRedirect();
        $this->assertSame(WhatsAppStatus::No, $unknownLead->fresh()->whatsapp_status);
        $this->assertSame(WhatsAppStatus::No, $yesLead->fresh()->whatsapp_status);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$unknownLead->id], 'action' => 'whatsapp:yes'])
            ->assertRedirect();
        $this->assertSame(WhatsAppStatus::Yes, $unknownLead->fresh()->whatsapp_status);
        $this->assertSame(WhatsAppStatus::No, $yesLead->fresh()->whatsapp_status);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$yesLead->id], 'action' => 'whatsapp:clear'])
            ->assertRedirect();
        $this->assertNull($yesLead->fresh()->whatsapp_status);
        $this->assertSame(WhatsAppStatus::Yes, $unknownLead->fresh()->whatsapp_status);
    }

    public function test_contact_method_can_be_updated_filtered_and_bulk_updated(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'status' => LeadStatus::New,
            'contact_method' => null,
            'last_contacted_at' => null,
        ]);
        $emailLead = Lead::factory()->create([
            'status' => LeadStatus::Contacted,
            'contact_method' => ContactMethod::Email,
            'last_contacted_at' => now(),
        ]);

        $this->actingAs($user)
            ->get(route('leads.index'))
            ->assertOk()
            ->assertSee('Contacted via')
            ->assertSee('contact-select', false);

        $this->actingAs($user)
            ->from(route('leads.index'))
            ->patch(route('leads.contact-method', $lead), ['contact_method' => 'whatsapp'])
            ->assertRedirect(route('leads.index'));

        $lead->refresh();
        $this->assertSame(ContactMethod::WhatsApp, $lead->contact_method);
        $this->assertNotNull($lead->last_contacted_at);

        $this->actingAs($user)
            ->patch(route('leads.contact-method', $lead), ['contact_method' => 'pigeon'])
            ->assertSessionHasErrors('contact_method');
        $this->assertSame(ContactMethod::WhatsApp, $lead->fresh()->contact_method);

        $this->actingAs($user)
            ->get(route('leads.index', ['contact_method' => 'whatsapp']))
            ->assertOk()
            ->assertSee($lead->name)
            ->assertDontSee($emailLead->name);

        $this->actingAs($user)
            ->get(route('leads.index', ['contact_method' => 'none']))
            ->assertOk()
            ->assertDontSee($lead->name)
            ->assertDontSee($emailLead->name);

        $this->actingAs($user)
            ->get(route('leads.show', $lead))
            ->assertOk()
            ->assertSee('Contacted via WhatsApp')
            ->assertSee('id="side-contact-method"', false);

        $this->actingAs($user)
            ->patch(route('leads.contact-method', $lead), ['contact_method' => ''])
            ->assertRedirect();
        $this->assertNull($lead->fresh()->contact_method);
        $this->assertNotNull($lead->fresh()->last_contacted_at);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$lead->id, $emailLead->id], 'action' => 'contact:instagram'])
            ->assertRedirect();
        $this->assertSame(ContactMethod::Instagram, $lead->fresh()->contact_method);
        $this->assertSame(ContactMethod::Instagram, $emailLead->fresh()->contact_method);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$lead->id], 'action' => 'contact:clear'])
            ->assertRedirect();
        $this->assertNull($lead->fresh()->contact_method);
        $this->assertSame(ContactMethod::Instagram, $emailLead->fresh()->contact_method);
    }

    public function test_user_can_star_and_unstar_a_lead(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create(['is_starred' => false]);

        $this->actingAs($user)->patch(route('leads.star', $lead))->assertRedirect();
        $this->assertTrue($lead->fresh()->is_starred);

        $this->actingAs($user)->patch(route('leads.star', $lead))->assertRedirect();
        $this->assertFalse($lead->fresh()->is_starred);
    }

    public function test_user_can_set_and_clear_a_follow_up_date(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create(['follow_up_at' => null]);

        $this->actingAs($user)
            ->patch(route('leads.follow-up', $lead), ['follow_up_at' => '2027-01-15'])
            ->assertRedirect();
        $this->assertSame('2027-01-15', $lead->fresh()->follow_up_at?->format('Y-m-d'));

        $this->actingAs($user)
            ->patch(route('leads.follow-up', $lead), ['follow_up_at' => ''])
            ->assertRedirect();
        $this->assertNull($lead->fresh()->follow_up_at);

        $this->actingAs($user)
            ->patch(route('leads.follow-up', $lead), ['follow_up_at' => 'not-a-date'])
            ->assertSessionHasErrors('follow_up_at');
    }

    public function test_user_can_add_and_delete_notes(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create();
        $otherLead = Lead::factory()->create();

        $this->actingAs($user)
            ->post(route('leads.notes.store', $lead), ['body' => '  Called the owner, asked for a quote.  '])
            ->assertRedirect();

        $note = $lead->notes()->firstOrFail();
        $this->assertSame('Called the owner, asked for a quote.', $note->body);
        $this->assertSame($user->id, $note->user_id);

        $foreignNote = $otherLead->notes()->create(['body' => 'Foreign note']);

        $this->actingAs($user)
            ->delete(route('leads.notes.destroy', [$lead, $foreignNote]))
            ->assertNotFound();
        $this->assertDatabaseHas('lead_notes', ['id' => $foreignNote->id]);

        $this->actingAs($user)
            ->delete(route('leads.notes.destroy', [$lead, $note]))
            ->assertRedirect();
        $this->assertDatabaseMissing('lead_notes', ['id' => $note->id]);

        $this->actingAs($user)
            ->post(route('leads.notes.store', $lead), ['body' => ''])
            ->assertSessionHasErrors('body');
    }

    public function test_user_can_attach_and_detach_tags(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create();

        $this->actingAs($user)
            ->post(route('leads.tags.attach', $lead), ['name' => ' Hot Lead '])
            ->assertRedirect();

        $tag = Tag::query()->firstOrFail();
        $this->assertSame('Hot Lead', $tag->name);
        $this->assertTrue($lead->fresh()->tags->contains($tag));

        $this->actingAs($user)
            ->post(route('leads.tags.attach', $lead), ['name' => 'hot lead'])
            ->assertRedirect();
        $this->assertSame(1, Tag::query()->count());

        $this->actingAs($user)
            ->delete(route('leads.tags.detach', [$lead, $tag]))
            ->assertRedirect();
        $this->assertFalse($lead->fresh()->tags->contains($tag));
        $this->assertDatabaseHas('tags', ['id' => $tag->id]);

        $this->actingAs($user)
            ->post(route('leads.tags.attach', $lead), ['name' => ''])
            ->assertSessionHasErrors('name');
    }

    public function test_bulk_actions_update_only_selected_leads(): void
    {
        $user = User::factory()->create();
        $leads = Lead::factory()->count(3)->create(['status' => LeadStatus::New, 'is_starred' => false]);
        $tag = Tag::factory()->create(['name' => 'Bulk Tag']);
        $ids = $leads->take(2)->pluck('id')->all();
        $untouched = $leads->last();

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => $ids, 'action' => 'status:converted'])
            ->assertRedirect();

        $this->assertSame(2, Lead::query()->whereIn('id', $ids)->where('status', LeadStatus::Converted->value)->count());
        $this->assertNotNull(Lead::query()->find($ids[0])->last_contacted_at);
        $this->assertSame(LeadStatus::New, $untouched->fresh()->status);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => $ids, 'action' => 'add_tag', 'tag_id' => $tag->id])
            ->assertRedirect();
        $this->assertSame(2, $tag->leads()->count());

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => $ids, 'action' => 'remove_tag', 'tag_id' => $tag->id])
            ->assertRedirect();
        $this->assertSame(0, $tag->leads()->count());

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => $ids, 'action' => 'star'])
            ->assertRedirect();
        $this->assertSame(2, Lead::query()->whereIn('id', $ids)->where('is_starred', true)->count());

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => $ids, 'action' => 'delete'])
            ->assertRedirect();
        $this->assertSame(1, Lead::query()->count());
        $this->assertDatabaseHas('leads', ['id' => $untouched->id]);

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [$untouched->id], 'action' => 'add_tag'])
            ->assertSessionHasErrors('tag_id');

        $this->actingAs($user)
            ->post(route('leads.bulk'), ['ids' => [], 'action' => 'star'])
            ->assertSessionHasErrors('ids');
    }

    public function test_user_can_delete_a_lead(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create();
        $lead->notes()->create(['body' => 'A note']);
        $lead->tags()->attach(Tag::factory()->create());

        $this->actingAs($user)
            ->delete(route('leads.destroy', $lead))
            ->assertRedirect(route('leads.index'));

        $this->assertDatabaseMissing('leads', ['id' => $lead->id]);
        $this->assertSame(0, LeadNote::query()->count());
        $this->assertSame(0, Tag::query()->first()->leads()->count());
    }

    public function test_lead_pages_render(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'name' => 'Renderable Bakery',
            'website' => 'https://renderable.example.com/',
            'emails' => ['hello@renderable.example.com'],
            'socials' => ['facebook' => 'https://facebook.com/renderable'],
        ]);
        $tag = Tag::factory()->create(['name' => 'Visible Tag']);
        $lead->tags()->attach($tag);
        $lead->notes()->create(['body' => 'Visible note body', 'user_id' => $user->id]);

        $this->actingAs($user)->get(route('leads.create'))->assertOk()->assertSee('Add a lead manually');
        $this->actingAs($user)->get(route('leads.edit', $lead))->assertOk()->assertSee('Renderable Bakery');

        $this->actingAs($user)
            ->get(route('leads.show', $lead))
            ->assertOk()
            ->assertSee('Renderable Bakery')
            ->assertSee('hello@renderable.example.com')
            ->assertSee('https://renderable.example.com/')
            ->assertSee('Visible Tag')
            ->assertSee('Visible note body')
            ->assertSee('https://facebook.com/renderable');
    }

    public function test_manual_duplicate_is_blocked_across_phone_name_and_place_id_variations(): void
    {
        $user = User::factory()->create();
        $existing = Lead::factory()->create([
            'place_id' => 'ChIJEXISTING',
            'name' => 'Smile Dental',
            'phone' => '+1 416-555-0100',
            'address' => '10 King St, Toronto, ON',
        ]);

        $this->actingAs($user)
            ->from(route('leads.create'))
            ->post(route('leads.store'), [
                'name' => 'The Smile Dental Inc.',
                'phone' => '14165550100',
                'website' => 'smiledental.example.com',
                'address' => '10 King St., Toronto, ON',
                'status' => 'new',
            ])
            ->assertRedirect(route('leads.create'))
            ->assertSessionHasErrors('name');

        $this->assertSame(1, Lead::query()->count());
        $this->assertSame('ChIJEXISTING', $existing->fresh()->place_id);

        // Same brand name and phone at a different address is treated as another branch and allowed.
        $this->actingAs($user)
            ->post(route('leads.store'), [
                'name' => 'Smile Dental',
                'phone' => '+1 416-555-0100',
                'address' => '20 Queen St, Toronto, ON',
                'status' => 'new',
            ])
            ->assertRedirect();

        $this->assertSame(2, Lead::query()->count());
    }

    public function test_updating_a_lead_into_a_duplicate_is_blocked(): void
    {
        $user = User::factory()->create();
        $first = Lead::factory()->create([
            'place_id' => null,
            'name' => 'Alpha Dental',
            'phone' => '+1 416-555-0111',
            'address' => '1 First St, Toronto, ON',
        ]);
        $second = Lead::factory()->create([
            'place_id' => null,
            'name' => 'Beta Dental',
            'phone' => '+1 416-555-0222',
            'address' => '2 Second St, Toronto, ON',
        ]);

        $this->actingAs($user)
            ->from(route('leads.edit', $second))
            ->put(route('leads.update', $second), [
                'name' => 'Alpha Dental',
                'phone' => '4165550111',
                'address' => '1 First St., Toronto, ON',
                'status' => $second->status->value,
            ])
            ->assertRedirect(route('leads.edit', $second))
            ->assertSessionHasErrors('name');

        $this->assertSame('Beta Dental', $second->fresh()->name);
        $this->assertSame('Alpha Dental', $first->fresh()->name);
    }
}
