<?php

namespace Tests\Feature;

use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use Symfony\Component\Mime\Email;
use Tests\TestCase;

class MailSendApiTest extends TestCase
{
    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'to' => 'owner@coffee.example.com',
            'toName' => 'Dhanmondi Coffee House',
            'subject' => 'Quick question for Dhanmondi Coffee House',
            'body' => "Hello Dhanmondi Coffee House team,\n\nWould you be open to a quick chat this week?",
            'fromEmail' => 'sales@maplead.test',
            'fromName' => 'MapLead Sales',
            'replyTo' => 'reply@maplead.test',
            'smtp' => null,
        ], $overrides);
    }

    private function configureToken(): void
    {
        config(['maplead.sync.token' => 'secret-sync-token']);
    }

    private function sentEmail(ArrayTransport $transport): Email
    {
        $message = $transport->messages()->first();
        $this->assertNotNull($message, 'No email was handed to the mail transport.');

        $email = $message->getOriginalMessage();
        $this->assertInstanceOf(Email::class, $email);

        return $email;
    }

    public function test_mail_api_rejects_missing_or_invalid_tokens(): void
    {
        $this->configureToken();

        $this->postJson(route('api.mail.send'), $this->payload())->assertUnauthorized();
        $this->withToken('wrong-token')->postJson(route('api.mail.send'), $this->payload())->assertUnauthorized();

        config(['maplead.sync.token' => '']);
        $this->withToken('anything')->postJson(route('api.mail.send'), $this->payload())->assertUnauthorized();
    }

    public function test_mail_api_validates_required_fields_and_smtp_settings(): void
    {
        $this->configureToken();

        $response = $this->withToken('secret-sync-token')->postJson(route('api.mail.send'), $this->payload([
            'to' => 'not-an-email',
            'fromEmail' => '',
            'subject' => '',
            'body' => '',
            'smtp' => [
                'host' => '',
                'port' => 70000,
                'encryption' => 'md5',
            ],
        ]));

        $response->assertStatus(422);
        $response->assertJsonValidationErrors([
            'to',
            'fromEmail',
            'subject',
            'body',
            'smtp.host',
            'smtp.port',
            'smtp.encryption',
        ]);

        $missingPassword = $this->withToken('secret-sync-token')->postJson(route('api.mail.send'), $this->payload([
            'smtp' => [
                'host' => 'smtp.gmail.com',
                'port' => 587,
                'encryption' => 'tls',
                'username' => 'sender@gmail.com',
                'password' => '',
            ],
        ]));

        $missingPassword->assertStatus(422)->assertJsonValidationErrors(['smtp.password']);
    }

    public function test_relays_email_through_the_server_mailer_by_default(): void
    {
        $this->configureToken();
        config(['mail.default' => 'array']);

        $payload = $this->payload();

        $this->withToken('secret-sync-token')
            ->postJson(route('api.mail.send'), $payload)
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('to', 'owner@coffee.example.com')
            ->assertJsonPath('message', 'Email sent.');

        $this->assertSame('array', config('mail.default'));

        $transport = Mail::mailer('array')->getSymfonyTransport();
        $this->assertInstanceOf(ArrayTransport::class, $transport);
        $this->assertCount(1, $transport->messages());

        $email = $this->sentEmail($transport);
        $this->assertSame('sales@maplead.test', $email->getFrom()[0]->getAddress());
        $this->assertSame('MapLead Sales', $email->getFrom()[0]->getName());
        $this->assertSame('owner@coffee.example.com', $email->getTo()[0]->getAddress());
        $this->assertSame('Dhanmondi Coffee House', $email->getTo()[0]->getName());
        $this->assertSame('Quick question for Dhanmondi Coffee House', $email->getSubject());
        $this->assertSame('reply@maplead.test', $email->getReplyTo()[0]->getAddress());
        $this->assertStringContainsString('Would you be open to a quick chat this week?', (string) $email->getTextBody());
    }

    public function test_overrides_smtp_transport_with_extension_settings(): void
    {
        $this->configureToken();
        config([
            'mail.default' => 'array',
            'mail.mailers.smtp.url' => 'smtp://old-user:old-pass@old.example.com:2525',
        ]);

        $capturedConfig = null;
        $transport = null;

        Mail::extend('smtp', function (array $config) use (&$capturedConfig, &$transport): ArrayTransport {
            $capturedConfig = $config;
            $transport = new ArrayTransport;

            return $transport;
        });

        $this->withToken('secret-sync-token')->postJson(route('api.mail.send'), $this->payload([
            'smtp' => [
                'host' => 'smtp.gmail.com',
                'port' => 465,
                'encryption' => 'ssl',
                'username' => 'sender@gmail.com',
                'password' => 'app-password',
            ],
        ]))->assertOk()->assertJsonPath('ok', true);

        $this->assertIsArray($capturedConfig);
        $this->assertSame('smtp', config('mail.default'));
        $this->assertSame('smtp.gmail.com', $capturedConfig['host']);
        $this->assertSame(465, $capturedConfig['port']);
        $this->assertSame('smtps', $capturedConfig['scheme']);
        $this->assertSame('sender@gmail.com', $capturedConfig['username']);
        $this->assertSame('app-password', $capturedConfig['password']);
        $this->assertSame(30, $capturedConfig['timeout']);
        $this->assertTrue($capturedConfig['auto_tls']);
        $this->assertFalse($capturedConfig['require_tls']);
        $this->assertNull($capturedConfig['url'] ?? null);

        $this->assertInstanceOf(ArrayTransport::class, $transport);
        $this->assertCount(1, $transport->messages());

        $email = $this->sentEmail($transport);
        $this->assertSame('sales@maplead.test', $email->getFrom()[0]->getAddress());
        $this->assertSame('owner@coffee.example.com', $email->getTo()[0]->getAddress());
        $this->assertSame('Quick question for Dhanmondi Coffee House', $email->getSubject());
    }

    public function test_smtp_encryption_modes_map_to_the_right_transport_options(): void
    {
        $this->configureToken();

        foreach ([
            ['encryption' => 'tls', 'port' => 587, 'scheme' => 'smtp', 'auto_tls' => true],
            ['encryption' => 'none', 'port' => 25, 'scheme' => 'smtp', 'auto_tls' => false],
            ['encryption' => 'ssl', 'port' => 465, 'scheme' => 'smtps', 'auto_tls' => true],
        ] as $case) {
            $capturedConfig = null;

            Mail::extend('smtp', function (array $config) use (&$capturedConfig): ArrayTransport {
                $capturedConfig = $config;

                return new ArrayTransport;
            });

            $this->withToken('secret-sync-token')->postJson(route('api.mail.send'), $this->payload([
                'smtp' => [
                    'host' => 'smtp.example.com',
                    'port' => $case['port'],
                    'encryption' => $case['encryption'],
                ],
            ]))->assertOk();

            $this->assertIsArray($capturedConfig);
            $this->assertSame($case['scheme'], $capturedConfig['scheme']);
            $this->assertSame($case['auto_tls'], $capturedConfig['auto_tls']);
            $this->assertSame($case['port'], $capturedConfig['port']);
            $this->assertNull($capturedConfig['username']);
            $this->assertNull($capturedConfig['password']);
        }
    }

    public function test_returns_readable_error_without_leaking_smtp_password(): void
    {
        $this->configureToken();

        Mail::swap(new class
        {
            public function purge($name = null): void {}

            public function raw($text, $callback): never
            {
                throw new RuntimeException('Connection could not be established with host "smtp.gmail.com:587" using password "super-secret-app-password".');
            }
        });

        $response = $this->withToken('secret-sync-token')->postJson(route('api.mail.send'), $this->payload([
            'smtp' => [
                'host' => 'smtp.gmail.com',
                'port' => 587,
                'encryption' => 'tls',
                'username' => 'sender@gmail.com',
                'password' => 'super-secret-app-password',
            ],
        ]));

        $response->assertStatus(502);
        $response->assertJsonPath('ok', false);
        $response->assertJsonPath(
            'message',
            'Could not send email: Connection could not be established with host "smtp.gmail.com:587" using password "***".',
        );
        $this->assertStringNotContainsString('super-secret-app-password', (string) $response->getContent());
    }

    public function test_mail_api_allows_extension_cors_preflight(): void
    {
        $this->configureToken();

        $response = $this->withHeaders([
            'Origin' => 'chrome-extension://abcdefghijklmnop',
            'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'authorization,content-type',
        ])->options('/api/mail/send');

        $response->assertNoContent();
        $response->assertHeader('Access-Control-Allow-Origin', '*');
    }
}
