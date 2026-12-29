<?php

namespace Tests\Feature;

use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WhatsAppLinkTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_builds_whatsapp_links_from_phone_numbers(): void
    {
        config([
            'maplead.whatsapp.country_code' => '880',
            'maplead.whatsapp.message' => 'Hello {name} ({category}) in {location} — interested.',
        ]);

        $international = Lead::factory()->make([
            'phone' => '+1 (416) 653-5914',
            'name' => 'Smiles On Eglinton',
            'category' => 'Dentist',
            'search_location' => 'Toronto',
        ]);
        $this->assertSame('14166535914', $international->whatsappNumber());
        $this->assertSame(
            'https://web.whatsapp.com/send?phone=14166535914&text='.rawurlencode('Hello Smiles On Eglinton (Dentist) in Toronto — interested.'),
            $international->whatsappUrl(),
        );

        $local = Lead::factory()->make(['phone' => '01711-000001']);
        $this->assertSame('8801711000001', $local->whatsappNumber());

        $zeroZero = Lead::factory()->make(['phone' => '00880 1711 000002']);
        $this->assertSame('8801711000002', $zeroZero->whatsappNumber());

        $withoutPlus = Lead::factory()->make(['phone' => '880 1811-000003']);
        $this->assertSame('8801811000003', $withoutPlus->whatsappNumber());
    }

    public function test_message_can_be_empty_and_blank_phones_have_no_whatsapp_link(): void
    {
        config(['maplead.whatsapp.message' => '']);

        $lead = Lead::factory()->make(['phone' => '+880 1711 000001']);
        $this->assertSame('https://web.whatsapp.com/send?phone=8801711000001', $lead->whatsappUrl());

        $empty = Lead::factory()->make(['phone' => '   ']);
        $this->assertSame('', $empty->whatsappNumber());
        $this->assertSame('', $empty->whatsappUrl());
    }

    public function test_target_can_be_switched_to_the_desktop_app_or_wa_me_redirect(): void
    {
        config([
            'maplead.whatsapp.message' => 'Hi {name}',
            'maplead.whatsapp.target' => 'app',
        ]);
        $lead = Lead::factory()->make(['phone' => '+1 416-653-5914', 'name' => 'Smiles']);
        $this->assertSame('whatsapp://send?phone=14166535914&text='.rawurlencode('Hi Smiles'), $lead->whatsappUrl());

        config(['maplead.whatsapp.target' => 'wa_me']);
        $this->assertSame('https://wa.me/14166535914?text='.rawurlencode('Hi Smiles'), $lead->whatsappUrl());

        config(['maplead.whatsapp.target' => 'web', 'maplead.whatsapp.message' => '']);
        $this->assertSame('https://web.whatsapp.com/send?phone=14166535914', $lead->whatsappUrl());
    }

    public function test_phone_numbers_on_lead_pages_open_whatsapp_with_prefilled_message(): void
    {
        config([
            'maplead.whatsapp.country_code' => '880',
            'maplead.whatsapp.message' => 'Hello {name}, I found your business on Google Maps.',
        ]);

        $user = User::factory()->create();
        $lead = Lead::factory()->create([
            'name' => 'Smiles On Eglinton',
            'phone' => '+1 416-653-5914',
            'category' => 'Dentist',
            'search_location' => 'Toronto',
        ]);
        $expected = 'https://web.whatsapp.com/send?phone=14166535914&text='.rawurlencode('Hello Smiles On Eglinton, I found your business on Google Maps.');

        $this->actingAs($user)->get(route('leads.index'))
            ->assertOk()
            ->assertSee('href="'.e($expected).'"', false)
            ->assertSee('data-copy-text="+1 416-653-5914"', false)
            ->assertSee('Open WhatsApp chat with Smiles On Eglinton', false)
            ->assertDontSee('href="tel:', false);

        $this->actingAs($user)->get(route('leads.show', $lead))
            ->assertOk()
            ->assertSee('href="'.e($expected).'"', false)
            ->assertSee('Message on WhatsApp')
            ->assertSee('WhatsApp')
            ->assertDontSee('href="tel:', false);

        $this->actingAs($user)->get(route('dashboard'))
            ->assertOk()
            ->assertSee('href="'.e($expected).'"', false);
    }

    public function test_it_falls_back_to_a_tel_link_when_the_phone_has_no_digits(): void
    {
        $user = User::factory()->create();
        $lead = Lead::factory()->create(['phone' => '—', 'name' => 'No Digits Ltd']);

        $this->assertSame('', $lead->whatsappNumber());
        $this->assertSame('', $lead->whatsappUrl());

        $this->actingAs($user)->get(route('leads.index'))
            ->assertOk()
            ->assertSee('href="tel:"', false);
    }
}
