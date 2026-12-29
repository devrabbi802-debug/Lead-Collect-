<?php

namespace App\Support;

class LeadNormalizer
{
    /**
     * @var array<int, string>
     */
    public const SOCIAL_KEYS = ['facebook', 'instagram', 'linkedin', 'twitter', 'youtube', 'tiktok'];

    /**
     * @var array<string, string>
     */
    public const SOCIAL_LABELS = [
        'facebook' => 'Facebook',
        'instagram' => 'Instagram',
        'linkedin' => 'LinkedIn',
        'twitter' => 'X / Twitter',
        'youtube' => 'YouTube',
        'tiktok' => 'TikTok',
    ];

    /**
     * Collapse whitespace and remove invisible/private-use Google Maps icon glyphs.
     */
    public static function cleanText(mixed $value): string
    {
        $text = (string) ($value ?? '');
        $text = (string) preg_replace('/[\x{E000}-\x{F8FF}\x{200B}-\x{200D}\x{FEFF}]/u', '', $text);
        $text = str_replace("\u{00A0}", ' ', $text);
        $text = (string) preg_replace('/\s+/u', ' ', $text);

        return trim($text);
    }

    /**
     * Turn "example.com", "//example.com/x" or "https://example.com" into a valid absolute URL.
     */
    public static function normalizeWebsiteUrl(mixed $value): string
    {
        $raw = trim((string) ($value ?? ''));
        if ($raw === '' || preg_match('/\s/', $raw)) {
            return '';
        }

        if (str_starts_with($raw, '//')) {
            $raw = 'https:'.$raw;
        }

        if (! preg_match('#^https?://#i', $raw)) {
            $raw = 'https://'.$raw;
        }

        $parts = parse_url($raw);
        if ($parts === false) {
            return '';
        }

        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? '';
        if (! in_array($scheme, ['http', 'https'], true) || $host === '') {
            return '';
        }

        if (! str_contains($host, '.') && $host !== 'localhost') {
            return '';
        }

        return $raw;
    }

    public static function displayDomain(?string $url): string
    {
        $host = parse_url((string) $url, PHP_URL_HOST);
        if (! is_string($host) || $host === '') {
            return self::cleanText($url);
        }

        return (string) preg_replace('/^www\./i', '', strtolower($host));
    }

    public static function isHttpUrl(mixed $value): bool
    {
        if (! is_string($value) || $value === '') {
            return false;
        }

        $scheme = strtolower((string) parse_url($value, PHP_URL_SCHEME));
        $host = (string) parse_url($value, PHP_URL_HOST);

        return in_array($scheme, ['http', 'https'], true) && $host !== '';
    }

    /**
     * @return array<int, string>
     */
    public static function normalizeEmails(mixed $value): array
    {
        $items = is_array($value) ? $value : (preg_split('/[\s,;]+/', (string) $value) ?: []);
        $emails = [];

        foreach ($items as $item) {
            $email = strtolower(trim((string) $item, " \t\n\r\0\x0B<>()[]\"'.,;:"));
            if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) && ! in_array($email, $emails, true)) {
                $emails[] = $email;
            }
        }

        return $emails;
    }

    /**
     * @return array<string, string>
     */
    public static function sanitizeSocials(mixed $socials): array
    {
        $out = [];
        if (! is_array($socials)) {
            return [];
        }

        foreach (self::SOCIAL_KEYS as $key) {
            $value = $socials[$key] ?? null;
            if (is_array($value)) {
                $value = collect($value)->first(fn (mixed $item): bool => is_string($item) && $item !== '');
            }
            if (is_string($value) && self::isHttpUrl($value)) {
                $out[$key] = $value;
            }
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>|null  $socials
     */
    public static function socialLines(?array $socials): string
    {
        if (! is_array($socials) || $socials === []) {
            return '';
        }

        $lines = [];
        foreach (self::SOCIAL_LABELS as $key => $label) {
            if (! empty($socials[$key])) {
                $lines[] = "{$label}: {$socials[$key]}";
            }
        }

        return implode("\n", $lines);
    }

    public static function buildMapsLink(?string $placeId = '', string $fallback = ''): string
    {
        $id = self::cleanText($placeId);
        if ($id !== '') {
            if (preg_match('/^0x[0-9a-f]+:0x([0-9a-f]+)$/i', $id, $matches)) {
                $cid = self::hexToDecimal($matches[1]);
                if ($cid !== '') {
                    return 'https://www.google.com/maps?cid='.$cid;
                }
            }

            return 'https://www.google.com/maps/place/?q=place_id:'.rawurlencode($id);
        }

        return $fallback;
    }

    /**
     * Mirror of the extension's leadDedupeKey: Place ID first, then name + phone + address.
     *
     * @param  array<string, mixed>  $lead
     */
    public static function dedupeKey(array $lead): string
    {
        $placeId = strtolower(self::cleanText($lead['place_id'] ?? ''));
        if ($placeId !== '') {
            return 'pid:'.$placeId;
        }

        $name = mb_strtolower(self::cleanText($lead['name'] ?? ''));
        $phone = preg_replace('/\D+/', '', (string) ($lead['phone'] ?? '')) ?? '';
        $address = mb_strtolower(self::cleanText($lead['address'] ?? ''));

        return "nab:{$name}|{$phone}|{$address}";
    }

    /**
     * Loose business-name key for duplicate detection: lowercase, punctuation and
     * common legal suffixes removed, so "Medical & Dental" matches "Medical Dental".
     */
    public static function matchName(mixed $value): string
    {
        $name = mb_strtolower(self::cleanText($value));
        $name = (string) preg_replace('/[^\p{L}\p{N}\s]+/u', ' ', $name);
        $name = (string) preg_replace('/^the\s+/u', '', $name);
        $name = (string) preg_replace('/\b(ltd|limited|inc|incorporated|llc|llp|plc|corp|corporation|co|company)\b/u', ' ', $name);

        return trim((string) preg_replace('/\s+/u', ' ', $name));
    }

    /**
     * Comparable phone key: digits only, keeping the last 10 digits so country
     * code / trunk-zero formatting differences still match the same number.
     */
    public static function matchPhone(mixed $value): string
    {
        $digits = preg_replace('/\D+/', '', (string) $value) ?? '';
        if ($digits === '') {
            return '';
        }

        return strlen($digits) >= 10 ? substr($digits, -10) : $digits;
    }

    /**
     * Loose address key for duplicate detection: lowercase, punctuation removed.
     */
    public static function matchAddress(mixed $value): string
    {
        $address = mb_strtolower(self::cleanText($value));
        $address = (string) preg_replace('/[^\p{L}\p{N}\s]+/u', ' ', $address);

        return trim((string) preg_replace('/\s+/u', ' ', $address));
    }

    public static function toNumber(mixed $value): ?float
    {
        if (is_int($value) || is_float($value)) {
            return (float) $value;
        }

        if (! is_string($value)) {
            return null;
        }

        $clean = str_replace([',', ' '], '', trim($value));
        if ($clean === '' || ! is_numeric($clean)) {
            return null;
        }

        return (float) $clean;
    }

    public static function toInt(mixed $value): ?int
    {
        $number = self::toNumber($value);

        return $number === null ? null : (int) round($number);
    }

    private static function hexToDecimal(string $hex): string
    {
        $hex = ltrim(strtolower($hex), '0');
        if ($hex === '') {
            return '0';
        }

        if (function_exists('bcadd') && function_exists('bcmul')) {
            $decimal = '0';
            foreach (str_split($hex) as $character) {
                $decimal = bcmul($decimal, '16', 0);
                $decimal = bcadd($decimal, (string) hexdec($character), 0);
            }

            return $decimal;
        }

        return (string) hexdec($hex);
    }
}
