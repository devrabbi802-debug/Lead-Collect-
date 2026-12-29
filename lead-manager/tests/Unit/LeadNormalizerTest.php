<?php

namespace Tests\Unit;

use App\Support\LeadNormalizer;
use PHPUnit\Framework\TestCase;

class LeadNormalizerTest extends TestCase
{
    public function test_it_builds_the_same_dedupe_key_as_the_extension(): void
    {
        $this->assertSame(
            'pid:chij1234abcd',
            LeadNormalizer::dedupeKey(['place_id' => ' ChIJ1234ABCD ', 'name' => 'Ignored']),
        );

        $this->assertSame(
            'nab:banani fitness club|8801911000003|road 27, banani, dhaka 1213',
            LeadNormalizer::dedupeKey([
                'place_id' => null,
                'name' => '  Banani   Fitness Club ',
                'phone' => '+880 1911-000003',
                'address' => 'Road 27, Banani, Dhaka 1213',
            ]),
        );
    }

    public function test_it_cleans_invisible_glyphs_and_whitespace(): void
    {
        $this->assertSame(
            'Dhanmondi Coffee House',
            LeadNormalizer::cleanText("  Dhanmondi\u{00A0}\u{E000} Coffee\u{200B}   House \n"),
        );
    }

    public function test_it_normalizes_website_urls(): void
    {
        $this->assertSame('https://example.com', LeadNormalizer::normalizeWebsiteUrl('example.com'));
        $this->assertSame('https://example.com/path?x=1', LeadNormalizer::normalizeWebsiteUrl('//example.com/path?x=1'));
        $this->assertSame('http://example.com', LeadNormalizer::normalizeWebsiteUrl('http://example.com'));
        $this->assertSame('', LeadNormalizer::normalizeWebsiteUrl('not a url'));
        $this->assertSame('', LeadNormalizer::normalizeWebsiteUrl('javascript:alert(1)'));
        $this->assertSame('', LeadNormalizer::normalizeWebsiteUrl(''));

        $this->assertSame('example.com', LeadNormalizer::displayDomain('https://www.example.com/path'));
        $this->assertTrue(LeadNormalizer::isHttpUrl('https://example.com'));
        $this->assertFalse(LeadNormalizer::isHttpUrl('mailto:hello@example.com'));
    }

    public function test_it_normalizes_emails(): void
    {
        $this->assertSame(
            ['hello@example.com', 'sales@example.com'],
            LeadNormalizer::normalizeEmails("Hello@Example.com, hello@example.com; sales@example.com\nnot-an-email"),
        );
        $this->assertSame([], LeadNormalizer::normalizeEmails(''));
    }

    public function test_it_sanitizes_socials_and_formats_social_lines(): void
    {
        $socials = LeadNormalizer::sanitizeSocials([
            'facebook' => 'https://facebook.com/example',
            'instagram' => ['', 'https://instagram.com/example'],
            'twitter' => 'not-a-url',
            'unknown' => 'https://example.com',
        ]);

        $this->assertSame([
            'facebook' => 'https://facebook.com/example',
            'instagram' => 'https://instagram.com/example',
        ], $socials);

        $this->assertSame(
            "Facebook: https://facebook.com/example\nInstagram: https://instagram.com/example",
            LeadNormalizer::socialLines($socials),
        );
    }

    public function test_it_builds_google_maps_links(): void
    {
        $this->assertSame(
            'https://www.google.com/maps?cid=10249957573652213375',
            LeadNormalizer::buildMapsLink('0x3758e00b100876c7:0x8e3f2a1b4c5d6e7f'),
        );
        $this->assertSame(
            'https://www.google.com/maps/place/?q=place_id:ChIJ1234abcdEXAMPLE',
            LeadNormalizer::buildMapsLink('ChIJ1234abcdEXAMPLE'),
        );
        $this->assertSame('https://fallback.example.com', LeadNormalizer::buildMapsLink('', 'https://fallback.example.com'));
        $this->assertSame('', LeadNormalizer::buildMapsLink(''));
    }

    public function test_it_parses_numbers(): void
    {
        $this->assertSame(4.6, LeadNormalizer::toNumber('4.6'));
        $this->assertSame(1280.0, LeadNormalizer::toNumber('1,280'));
        $this->assertNull(LeadNormalizer::toNumber(''));
        $this->assertNull(LeadNormalizer::toNumber('abc'));
        $this->assertSame(1280, LeadNormalizer::toInt('1,280.4'));
    }

    public function test_it_builds_loose_match_keys_for_duplicate_detection(): void
    {
        $this->assertSame('medical dental', LeadNormalizer::matchName('Medical & Dental'));
        $this->assertSame('medical dental', LeadNormalizer::matchName('Medical Dental'));
        $this->assertSame('smile dental', LeadNormalizer::matchName('The Smile Dental Ltd.'));
        $this->assertSame('4166535914', LeadNormalizer::matchPhone('+1 (416) 653-5914'));
        $this->assertSame('4166535914', LeadNormalizer::matchPhone('416-653-5914'));
        $this->assertSame('1711000001', LeadNormalizer::matchPhone('+880 1711-000001'));
        $this->assertSame('1711000001', LeadNormalizer::matchPhone('01711-000001'));
        $this->assertSame('', LeadNormalizer::matchPhone('—'));
        $this->assertSame('10 king st toronto on', LeadNormalizer::matchAddress('10 King St., Toronto, ON'));
        $this->assertSame('10 king st toronto on', LeadNormalizer::matchAddress('  10   King St  Toronto ON '));
    }
}
