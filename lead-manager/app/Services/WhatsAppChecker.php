<?php

namespace App\Services;

use App\Exceptions\WhatsAppCheckerException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Throwable;

class WhatsAppChecker
{
    public function configured(): bool
    {
        return trim((string) config('maplead.whatsapp_checker.api_key')) !== '';
    }

    /**
     * Check numbers with the configured WAValidator bulk endpoint.
     *
     * @param  array<int, string>  $numbers
     * @return array{results: array<string, bool>, credits_remaining: int|null}
     *
     * @throws WhatsAppCheckerException
     */
    public function check(array $numbers): array
    {
        $apiKey = trim((string) config('maplead.whatsapp_checker.api_key'));
        if ($apiKey === '') {
            throw new WhatsAppCheckerException('WhatsApp auto-check is not configured. Add MAPLEAD_WAVALIDATOR_API_KEY to .env and run php artisan config:clear.');
        }

        $numbers = array_values(array_unique(array_map('strval', $numbers)));
        if ($numbers === []) {
            return ['results' => [], 'credits_remaining' => null];
        }

        $baseUrl = rtrim((string) config('maplead.whatsapp_checker.base_url', 'https://wavalidator.com/api/v1'), '/');

        try {
            $response = Http::withToken($apiKey)
                ->acceptJson()
                ->asJson()
                ->timeout(120)
                ->post($baseUrl.'/bulk-check/', ['numbers' => $numbers]);
        } catch (ConnectionException $exception) {
            throw new WhatsAppCheckerException('Could not reach the WhatsApp checker service. Check the internet connection and try again.', previous: $exception);
        } catch (Throwable $exception) {
            throw new WhatsAppCheckerException('Could not reach the WhatsApp checker service. Try again later.', previous: $exception);
        }

        if ($response->status() === 429) {
            $retryAfter = (int) ($response->json('retry_after') ?? $response->header('Retry-After') ?? 60);
            $message = (string) ($response->json('message') ?: "WhatsApp checker rate limit reached. Try again in {$retryAfter} seconds.");

            throw new WhatsAppCheckerException($message, retryAfter: max(1, $retryAfter));
        }

        if ($response->failed()) {
            throw new WhatsAppCheckerException($this->errorMessage($response));
        }

        $data = $response->json();
        if (! is_array($data)) {
            throw new WhatsAppCheckerException('The WhatsApp checker returned an unexpected response.');
        }

        $results = [];
        foreach ((array) ($data['results'] ?? []) as $item) {
            if (! is_array($item) || ($item['status'] ?? '') === 'error') {
                continue;
            }

            $number = preg_replace('/\D+/', '', (string) ($item['number'] ?? '')) ?? '';
            if ($number === '') {
                continue;
            }

            $results[$number] = (bool) ($item['exists'] ?? false);
        }

        return [
            'results' => $results,
            'credits_remaining' => isset($data['credits_remaining']) ? (int) $data['credits_remaining'] : null,
        ];
    }

    private function errorMessage(Response $response): string
    {
        $message = trim((string) ($response->json('message') ?? ''));

        return match ($response->status()) {
            401 => 'The WhatsApp checker API key was rejected. Check MAPLEAD_WAVALIDATOR_API_KEY in .env.',
            402 => 'Not enough WhatsApp checker credits. Top up your WAValidator balance and try again.',
            400 => $message !== '' ? $message : 'The WhatsApp checker rejected the phone numbers.',
            403 => 'The WhatsApp checker API key does not have permission for this request.',
            default => $message !== ''
                ? $message
                : 'The WhatsApp checker returned HTTP '.$response->status().'. Try again later.',
        };
    }
}
