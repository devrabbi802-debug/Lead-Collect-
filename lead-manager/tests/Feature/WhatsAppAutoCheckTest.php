<?php

namespace Tests\Feature;

use App\Enums\WhatsAppStatus;
use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppAutoCheckTest extends TestCase
{
    use RefreshDatabase;

    private function configureChecker(): void
    {
        config([
            'maplead.whatsapp_checker.api_key' => 'test-wavalidator-key',
            'maplead.whatsapp_checker.base_url' => 'https://checker.test/api/v1',
            'maplead.whatsapp_checker.batch_size' => 100,
        ]);
    }

    public function test_auto_check_requires_an_api_key(): void
    {
        config(['maplead.whatsapp_checker.api_key' => '']);
        Http::fake();
        $user = User::factory()->create();
        Lead::factory()->create(['whatsapp_checked_at' => null]);

        $this->actingAs($user)
            ->postJson(route('leads.whatsapp-check'))
            ->assertStatus(422)
            ->assertJson(['ok' => false])
            ->assertJsonPath('message', fn (string $message): bool => str_contains($message, 'MAPLEAD_WAVALIDATOR_API_KEY'));

        Http::assertNothingSent();
        $this->assertNull(Lead::query()->firstOrFail()->whatsapp_checked_at);
    }

    public function test_it_checks_unchecked_leads_in_batches_and_updates_statuses(): void
    {
        $this->configureChecker();
        $user = User::factory()->create();

        $first = Lead::factory()->create([
            'phone' => '+880 1711-000001',
            'whatsapp_status' => WhatsAppStatus::No,
            'whatsapp_checked_at' => null,
        ]);
        $sameNumber = Lead::factory()->create([
            'phone' => '8801711000001',
            'whatsapp_status' => WhatsAppStatus::No,
            'whatsapp_checked_at' => null,
        ]);
        $noWhatsApp = Lead::factory()->create([
            'phone' => '+880 1711-000002',
            'whatsapp_status' => WhatsAppStatus::No,
            'whatsapp_checked_at' => null,
        ]);
        $invalid = Lead::factory()->create([
            'phone' => '—',
            'whatsapp_status' => WhatsAppStatus::No,
            'whatsapp_checked_at' => null,
        ]);
        $alreadyChecked = Lead::factory()->create([
            'phone' => '+880 1711-000003',
            'whatsapp_status' => WhatsAppStatus::Yes,
            'whatsapp_checked_at' => now()->subDay(),
        ]);

        Http::fake([
            'https://checker.test/api/v1/bulk-check/' => Http::response([
                'checked' => 2,
                'invalid' => 0,
                'total' => 2,
                'credits_used' => 2,
                'credits_remaining' => 98,
                'results' => [
                    ['number' => '8801711000001', 'exists' => true, 'status' => 'valid'],
                    ['number' => '8801711000002', 'exists' => false, 'status' => 'invalid'],
                ],
            ]),
        ]);

        $this->actingAs($user)
            ->postJson(route('leads.whatsapp-check'))
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'checked' => 4,
                'has_whatsapp' => 2,
                'no_whatsapp' => 1,
                'skipped' => 1,
                'remaining' => 0,
                'credits_remaining' => 98,
            ]);

        foreach ([$first, $sameNumber] as $lead) {
            $lead->refresh();
            $this->assertSame(WhatsAppStatus::Yes, $lead->whatsapp_status);
            $this->assertNotNull($lead->whatsapp_checked_at);
        }

        foreach ([$noWhatsApp, $invalid] as $lead) {
            $lead->refresh();
            $this->assertSame(WhatsAppStatus::No, $lead->whatsapp_status);
            $this->assertNotNull($lead->whatsapp_checked_at);
        }

        $alreadyChecked->refresh();
        $this->assertSame(WhatsAppStatus::Yes, $alreadyChecked->whatsapp_status);
        $this->assertTrue($alreadyChecked->whatsapp_checked_at->lt(now()->subHours(12)));

        Http::assertSentCount(1);
        Http::assertSent(function (Request $request): bool {
            return $request->url() === 'https://checker.test/api/v1/bulk-check/'
                && $request->hasHeader('Authorization', 'Bearer test-wavalidator-key')
                && $request['numbers'] === ['8801711000001', '8801711000002'];
        });
    }

    public function test_it_returns_rate_limit_details_and_keeps_leads_unchanged(): void
    {
        $this->configureChecker();
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'phone' => '+880 1711-000001',
            'whatsapp_status' => WhatsAppStatus::Yes,
            'whatsapp_checked_at' => null,
        ]);

        Http::fake([
            'https://checker.test/api/v1/bulk-check/' => Http::response([
                'status' => 'limit',
                'message' => 'Maximum 10 bulk check requests per minute. Try again in 42 seconds.',
                'retry_after' => 42,
            ], 429),
        ]);

        $this->actingAs($user)
            ->postJson(route('leads.whatsapp-check'))
            ->assertStatus(429)
            ->assertJson([
                'ok' => false,
                'retry_after' => 42,
                'message' => 'Maximum 10 bulk check requests per minute. Try again in 42 seconds.',
            ]);

        $lead->refresh();
        $this->assertSame(WhatsAppStatus::Yes, $lead->whatsapp_status);
        $this->assertNull($lead->whatsapp_checked_at);
    }

    public function test_selected_ids_are_rechecked_even_when_already_checked(): void
    {
        $this->configureChecker();
        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'phone' => '+1 416-653-5914',
            'whatsapp_status' => WhatsAppStatus::Yes,
            'whatsapp_checked_at' => now()->subDay(),
        ]);

        Http::fake([
            'https://checker.test/api/v1/bulk-check/' => Http::response([
                'checked' => 1,
                'invalid' => 0,
                'total' => 1,
                'credits_used' => 1,
                'credits_remaining' => 10,
                'results' => [
                    ['number' => '14166535914', 'exists' => false, 'status' => 'invalid'],
                ],
            ]),
        ]);

        $this->actingAs($user)
            ->postJson(route('leads.whatsapp-check'), ['ids' => [$lead->id]])
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'checked' => 1,
                'has_whatsapp' => 0,
                'no_whatsapp' => 1,
                'remaining' => 0,
                'credits_remaining' => 10,
            ]);

        $lead->refresh();
        $this->assertSame(WhatsAppStatus::No, $lead->whatsapp_status);
        $this->assertTrue($lead->whatsapp_checked_at->gt(now()->subMinute()));

        Http::assertSent(fn (Request $request): bool => $request['numbers'] === ['14166535914']);
    }

    public function test_it_reports_nothing_left_when_all_leads_are_checked(): void
    {
        $this->configureChecker();
        Http::fake();
        $user = User::factory()->create();
        Lead::factory()->create(['whatsapp_checked_at' => now()]);

        $this->actingAs($user)
            ->postJson(route('leads.whatsapp-check'))
            ->assertOk()
            ->assertJson([
                'ok' => true,
                'checked' => 0,
                'remaining' => 0,
                'message' => 'Everything is already checked.',
            ]);

        Http::assertNothingSent();
    }

    public function test_leads_page_has_the_auto_check_button_and_pending_count(): void
    {
        $this->configureChecker();
        $user = User::factory()->create();
        Lead::factory()->create(['phone' => '+880 1711-000001', 'whatsapp_checked_at' => null]);
        Lead::factory()->create(['phone' => '+880 1711-000002', 'whatsapp_checked_at' => now()]);
        Lead::factory()->create(['phone' => '', 'whatsapp_checked_at' => null]);

        $this->actingAs($user)
            ->get(route('leads.index'))
            ->assertOk()
            ->assertSee('id="autoCheckWhatsAppBtn"', false)
            ->assertSee('data-pending="1"', false)
            ->assertSee('Check WhatsApp')
            ->assertSee(route('leads.whatsapp-check'), false);
    }
}
