<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class MailController extends Controller
{
    /**
     * Relay one plain-text email through the server's mailer or through the
     * SMTP account the extension supplied for this request.
     */
    public function send(Request $request): JsonResponse
    {
        $smtpInput = $request->input('smtp');
        $hasSmtpOverride = is_array($smtpInput) && $smtpInput !== [];

        $rules = [
            'to' => ['required', 'email', 'max:254'],
            'toName' => ['nullable', 'string', 'max:255'],
            'subject' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:100000'],
            'fromEmail' => ['required', 'email', 'max:254'],
            'fromName' => ['nullable', 'string', 'max:255'],
            'replyTo' => ['nullable', 'email', 'max:254'],
            'smtp' => ['nullable', 'array'],
        ];

        if ($hasSmtpOverride) {
            $rules += [
                'smtp.host' => ['required', 'string', 'max:255'],
                'smtp.port' => ['required', 'integer', 'between:1,65535'],
                'smtp.encryption' => ['required', 'string', Rule::in(['tls', 'ssl', 'none'])],
                'smtp.username' => ['nullable', 'string', 'max:255'],
                'smtp.password' => ['nullable', 'string', 'max:500'],
            ];
        }

        $validated = $request->validate($rules);
        $smtp = $hasSmtpOverride ? $validated['smtp'] : null;

        if ($smtp !== null && filled($smtp['username'] ?? null) && blank($smtp['password'] ?? null)) {
            throw ValidationException::withMessages([
                'smtp.password' => 'The SMTP password is required when a username is provided.',
            ]);
        }

        $to = (string) $validated['to'];
        $toName = $this->nullableString($validated['toName'] ?? null);
        $fromEmail = (string) $validated['fromEmail'];
        $fromName = $this->nullableString($validated['fromName'] ?? null);
        $replyTo = $this->nullableString($validated['replyTo'] ?? null);
        $subject = trim((string) preg_replace('/[\r\n]+/', ' ', (string) $validated['subject']));
        $body = (string) $validated['body'];

        if ($smtp !== null) {
            $this->configureSmtp($smtp);
        }

        try {
            Mail::raw($body, function (Message $message) use ($fromEmail, $fromName, $to, $toName, $replyTo, $subject): void {
                $message->from($fromEmail, $fromName)
                    ->to($to, $toName)
                    ->subject($subject);

                if ($replyTo !== null) {
                    $message->replyTo($replyTo);
                }
            });
        } catch (Throwable $exception) {
            $reason = $this->safeErrorMessage($exception, $smtp);
            Log::warning('MapLead email relay failed', ['error' => $reason]);

            return response()->json([
                'ok' => false,
                'message' => 'Could not send email: '.$reason,
            ], 502);
        }

        return response()->json([
            'ok' => true,
            'to' => $to,
            'message' => 'Email sent.',
        ]);
    }

    /**
     * Override the framework SMTP mailer with the account supplied by the
     * extension. The change only lives for this request.
     *
     * @param  array<string, mixed>  $smtp
     */
    private function configureSmtp(array $smtp): void
    {
        $encryption = (string) $smtp['encryption'];
        $password = $smtp['password'] ?? null;
        $password = is_string($password) && $password !== '' ? $password : null;

        config([
            'mail.default' => 'smtp',
            'mail.mailers.smtp.transport' => 'smtp',
            'mail.mailers.smtp.url' => null,
            'mail.mailers.smtp.scheme' => $encryption === 'ssl' ? 'smtps' : 'smtp',
            'mail.mailers.smtp.host' => (string) $smtp['host'],
            'mail.mailers.smtp.port' => (int) $smtp['port'],
            'mail.mailers.smtp.username' => $this->nullableString($smtp['username'] ?? null),
            'mail.mailers.smtp.password' => $password,
            'mail.mailers.smtp.timeout' => 30,
            'mail.mailers.smtp.auto_tls' => $encryption !== 'none',
            'mail.mailers.smtp.require_tls' => false,
        ]);

        Mail::purge('smtp');
    }

    private function nullableString(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }

    /**
     * Keep transport failures readable without exposing SMTP passwords.
     *
     * @param  array<string, mixed>|null  $smtp
     */
    private function safeErrorMessage(Throwable $exception, ?array $smtp): string
    {
        $message = trim((string) preg_replace('/\s+/', ' ', $exception->getMessage()));

        $secrets = array_filter([
            is_array($smtp) ? ($smtp['password'] ?? null) : null,
            config('mail.mailers.smtp.password'),
        ], fn (mixed $value): bool => is_string($value) && $value !== '');

        foreach ($secrets as $secret) {
            $message = str_replace($secret, '***', $message);
        }

        if ($message === '') {
            $message = 'The mail server did not accept the message.';
        }

        if (mb_strlen($message) > 240) {
            $message = mb_substr($message, 0, 239).'…';
        }

        return $message;
    }
}
