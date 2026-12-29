<?php

namespace Tests\Feature;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Models\Lead;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SyncApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_sync_api_rejects_missing_or_invalid_tokens(): void
    {
        config(['maplead.sync.token' => '']);

        $this->withToken('anything')->getJson(route('api.leads'))->assertUnauthorized();

        config(['maplead.sync.token' => 'secret-sync-token']);

        $this->getJson(route('api.leads'))->assertUnauthorized();
        $this->withToken('wrong-token')->getJson(route('api.leads'))->assertUnauthorized();
        $this->getJson(route('api.ping'))->assertUnauthorized();
        $this->withToken('secret-sync-token')->getJson(route('api.leads'))->assertOk();
    }

    public function test_it_returns_all_leads_in_the_extension_shape(): void
    {
        config(['maplead.sync.token' => 'secret-sync-token']);

        $tag = Tag::factory()->create(['name' => 'Hot']);
        $full = Lead::factory()->create([
            'place_id' => 'ChIJ123SYNC',
            'name' => 'Dhanmondi Coffee House',
            'category' => 'Coffee Shop',
            'phone' => '+880 1711-000001',
            'emails' => ['hello@coffee.example.com', 'info@coffee.example.com'],
            'website' => 'https://coffee.example.com/',
            'logo_url' => 'https://coffee.example.com/logo.png',
            'description' => 'Specialty coffee shop.',
            'address' => 'House 12, Road 5, Dhanmondi',
            'rating' => 4.6,
            'reviews' => 128,
            'google_maps_url' => null,
            'socials' => ['facebook' => 'https://facebook.com/coffee'],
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
            'follow_up_at' => '2027-01-10',
            'last_contacted_at' => '2026-12-21 09:00:00',
        ]);
        $full->tags()->attach($tag);

        $manual = Lead::factory()->create([
            'place_id' => null,
            'name' => 'Banani Fitness Club',
            'phone' => '+880 1911-000003',
            'address' => 'Road 27, Banani, Dhaka 1213',
            'emails' => [],
            'socials' => [],
            'rating' => null,
            'reviews' => null,
            'website' => null,
            'status' => LeadStatus::New,
            'follow_up_at' => null,
            'last_contacted_at' => null,
        ]);

        $response = $this->withToken('secret-sync-token')->getJson(route('api.leads'));

        $response->assertOk();
        $response->assertJsonPath('count', 2);
        $response->assertJsonCount(2, 'leads');
        $response->assertJsonPath('leads.0.id', 'ChIJ123SYNC');
        $response->assertJsonPath('leads.0.placeId', 'ChIJ123SYNC');
        $response->assertJsonPath('leads.0.name', 'Dhanmondi Coffee House');
        $response->assertJsonPath('leads.0.category', 'Coffee Shop');
        $response->assertJsonPath('leads.0.phone', '+880 1711-000001');
        $response->assertJsonPath('leads.0.website', 'https://coffee.example.com/');
        $response->assertJsonPath('leads.0.emails', ['hello@coffee.example.com', 'info@coffee.example.com']);
        $response->assertJsonPath('leads.0.socials.facebook', 'https://facebook.com/coffee');
        $response->assertJsonPath('leads.0.googleMapsUrl', 'https://www.google.com/maps/place/?q=place_id:ChIJ123SYNC');
        $response->assertJsonPath('leads.0.rating', 4.6);
        $response->assertJsonPath('leads.0.reviews', 128);
        $response->assertJsonPath('leads.0.businessStatus', 'OPERATIONAL');
        $response->assertJsonPath('leads.0.searchCategory', 'coffee shops');
        $response->assertJsonPath('leads.0.searchLocation', 'Dhanmondi, Dhaka');
        $response->assertJsonPath('leads.0.logoUrl', 'https://coffee.example.com/logo.png');
        $response->assertJsonPath('leads.0.status', 'contacted');
        $response->assertJsonPath('leads.0.statusLabel', 'Contacted');
        $response->assertJsonPath('leads.0.contactMethod', 'whatsapp');
        $response->assertJsonPath('leads.0.contactMethodLabel', 'WhatsApp');
        $response->assertJsonPath('leads.0.whatsappStatus', 'yes');
        $response->assertJsonPath('leads.0.whatsappStatusLabel', 'Has WhatsApp');
        $response->assertJsonPath('leads.0.tags', ['Hot']);
        $response->assertJsonPath('leads.0.followUpAt', '2027-01-10');
        $this->assertStringStartsWith('2026-12-20T10:15:00', $response->json('leads.0.collectedAt'));

        $response->assertJsonPath('leads.1.id', $manual->dedupe_key);
        $response->assertJsonPath('leads.1.placeId', '');
        $response->assertJsonPath('leads.1.name', 'Banani Fitness Club');
        $response->assertJsonPath('leads.1.website', '');
        $response->assertJsonPath('leads.1.googleMapsUrl', '');
        $response->assertJsonPath('leads.1.status', 'new');
        $response->assertJsonPath('leads.1.contactMethod', null);
        $response->assertJsonPath('leads.1.contactMethodLabel', null);
        $response->assertJsonPath('leads.1.whatsappStatus', 'no');
        $response->assertJsonPath('leads.1.whatsappStatusLabel', 'No WhatsApp');
        $response->assertJsonPath('leads.1.tags', []);
        $this->assertStringContainsString('"socials":{}', (string) $response->getContent());
    }

    public function test_ping_endpoint_reports_connection_and_lead_count(): void
    {
        config(['maplead.sync.token' => 'secret-sync-token']);
        Lead::factory()->count(2)->create();

        $this->withToken('secret-sync-token')
            ->getJson(route('api.ping'))
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('leads', 2);
    }

    public function test_sync_api_allows_extension_cors_preflight(): void
    {
        config(['maplead.sync.token' => 'secret-sync-token']);

        $response = $this->withHeaders([
            'Origin' => 'chrome-extension://abcdefghijklmnop',
            'Access-Control-Request-Method' => 'GET',
            'Access-Control-Request-Headers' => 'authorization',
        ])->options('/api/leads');

        $response->assertNoContent();
        $response->assertHeader('Access-Control-Allow-Origin', '*');
    }

    public function test_extension_sync_page_shows_connection_details(): void
    {
        config(['maplead.sync.token' => 'secret-sync-token']);
        Lead::factory()->count(3)->create();
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get(route('extension.index'))
            ->assertOk()
            ->assertSee('Show all leads together in the extension')
            ->assertSee(rtrim(url('/'), '/'))
            ->assertSee('secret-sync-token')
            ->assertSee(url('/api/leads'))
            ->assertSee('3 leads')
            ->assertSee('Connect the Chrome extension');
    }

    public function test_extension_sync_page_warns_when_token_is_missing(): void
    {
        config(['maplead.sync.token' => '']);
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get(route('extension.index'))
            ->assertOk()
            ->assertSee('Sync token is not configured');
    }

    public function test_extension_sync_page_requires_authentication(): void
    {
        $this->get(route('extension.index'))->assertRedirect(route('login'));
    }
}
