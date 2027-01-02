import test from 'node:test';
import assert from 'node:assert/strict';

const {
  DEFAULT_EMAIL_BODY,
  DEFAULT_EMAIL_SUBJECT,
  EMAIL_PLACEHOLDERS,
  EMAIL_PROVIDERS,
  EmailError,
  PROVIDER_LABELS,
  isValidEmail,
  primaryEmail,
  renderEmailTemplate,
  sendEmail,
  validateEmailConfig,
} = await import('../src/lib/email.js');

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(body === null ? '' : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

const sampleLead = {
  name: 'Dhanmondi Coffee House',
  category: 'Coffee Shop',
  website: 'https://coffee.example.com/',
  phone: '+880 1711-000001',
  address: 'House 12, Road 5, Dhanmondi',
  emails: ['hello@coffee.example.com', 'second@coffee.example.com'],
};

const directConfig = {
  provider: 'resend',
  fromName: 'Rahim',
  fromEmail: 'rahim@gmail.com',
  replyTo: 'reply@example.com',
  apiKey: 'key-abc',
};

const relayConfig = {
  provider: 'leadmanager',
  fromName: 'Rahim',
  fromEmail: 'rahim@gmail.com',
  replyTo: 'reply@example.com',
  serverUrl: 'https://leads.example.com/',
  serverToken: 'tok-123',
  smtpHost: 'smtp.gmail.com',
  smtpPort: 465,
  smtpEncryption: 'ssl',
  smtpUsername: 'rahim@gmail.com',
  smtpPassword: 'app-pass',
};

test('email address validation and primaryEmail pick the first valid address', () => {
  assert.equal(isValidEmail('Hello@Example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(primaryEmail(sampleLead), 'hello@coffee.example.com');
  assert.equal(primaryEmail({ emails: ['bad', 'good@example.com'] }), 'good@example.com');
  assert.equal(primaryEmail({ emails: [] }), '');
  assert.equal(primaryEmail(null), '');
});

test('renderEmailTemplate replaces placeholders and leaves unknown tokens alone', () => {
  assert.equal(renderEmailTemplate('Hi {name} ({category})', sampleLead), 'Hi Dhanmondi Coffee House (Coffee Shop)');
  assert.equal(
    renderEmailTemplate('{website} | {phone} | {address} | {email}', sampleLead),
    'https://coffee.example.com/ | +880 1711-000001 | House 12, Road 5, Dhanmondi | hello@coffee.example.com',
  );
  assert.equal(renderEmailTemplate('{{name}} / {{company}}', sampleLead), 'Dhanmondi Coffee House / Dhanmondi Coffee House');
  assert.equal(renderEmailTemplate('Hello {unknown}', sampleLead), 'Hello {unknown}');
  assert.equal(renderEmailTemplate('No tokens', sampleLead), 'No tokens');
  assert.ok(DEFAULT_EMAIL_SUBJECT.includes('{name}'));
  assert.ok(DEFAULT_EMAIL_BODY.includes('{name}'));
  assert.deepEqual(EMAIL_PLACEHOLDERS, ['name', 'category', 'website', 'phone', 'address', 'email']);
});

test('supported sending methods and their settings are validated', () => {
  assert.deepEqual(EMAIL_PROVIDERS, ['leadmanager', 'resend', 'brevo', 'sendgrid']);
  assert.deepEqual(Object.keys(PROVIDER_LABELS), EMAIL_PROVIDERS);

  assert.equal(validateEmailConfig(directConfig), '');
  assert.equal(validateEmailConfig(relayConfig), '');
  assert.match(validateEmailConfig({ ...directConfig, provider: 'unknown' }), /sending method/);
  assert.match(validateEmailConfig({ ...directConfig, fromEmail: '' }), /sender email/);
  assert.match(validateEmailConfig({ ...directConfig, fromEmail: 'nope' }), /not valid/);
  assert.match(validateEmailConfig({ ...directConfig, replyTo: 'nope' }), /reply-to/);
  assert.match(validateEmailConfig({ ...directConfig, apiKey: '' }), /Resend API key/);

  assert.match(validateEmailConfig({ ...relayConfig, serverUrl: '' }), /Lead Manager URL/);
  assert.match(validateEmailConfig({ ...relayConfig, serverToken: '' }), /sync token/);
  assert.match(validateEmailConfig({ ...relayConfig, smtpPort: 70000 }), /SMTP port/);
  assert.match(validateEmailConfig({ ...relayConfig, smtpPassword: '' }), /SMTP password/);
  assert.equal(validateEmailConfig({ ...relayConfig, smtpHost: '', smtpUsername: '', smtpPassword: '' }), '');

  for (const provider of ['resend', 'brevo', 'sendgrid']) {
    const direct = { provider, fromEmail: 'me@example.com', apiKey: '' };
    assert.match(validateEmailConfig(direct), /API key|key/);
    assert.equal(validateEmailConfig({ ...direct, apiKey: 'key-123' }), '');
  }
});

test('sendEmail builds direct provider requests for Resend, Brevo and SendGrid', async () => {
  const cases = [
    {
      provider: 'resend',
      url: 'https://api.resend.com/emails',
      checkHeaders: (headers, apiKey) => {
        assert.equal(headers.Authorization, `Bearer ${apiKey}`);
      },
      checkBody: (body) => {
        assert.equal(body.from, 'Rahim <rahim@gmail.com>');
        assert.deepEqual(body.to, ['hello@coffee.example.com']);
        assert.equal(body.subject, 'Subject <here>');
        assert.equal(body.text, 'Message body');
        assert.equal(body.reply_to, 'reply@example.com');
      },
      response: () => jsonResponse({ id: 're_123' }, 200),
      expectedId: 're_123',
    },
    {
      provider: 'brevo',
      url: 'https://api.brevo.com/v3/smtp/email',
      checkHeaders: (headers, apiKey) => {
        assert.equal(headers['api-key'], apiKey);
      },
      checkBody: (body) => {
        assert.deepEqual(body.sender, { email: 'rahim@gmail.com', name: 'Rahim' });
        assert.deepEqual(body.to, [{ email: 'hello@coffee.example.com', name: 'Cafe' }]);
        assert.equal(body.subject, 'Subject <here>');
        assert.equal(body.textContent, 'Message body');
        assert.deepEqual(body.replyTo, { email: 'reply@example.com' });
      },
      response: () => jsonResponse({ messageId: 'brevo_123' }, 201),
      expectedId: 'brevo_123',
    },
    {
      provider: 'sendgrid',
      url: 'https://api.sendgrid.com/v3/mail/send',
      checkHeaders: (headers, apiKey) => {
        assert.equal(headers.Authorization, `Bearer ${apiKey}`);
      },
      checkBody: (body) => {
        assert.deepEqual(body.from, { email: 'rahim@gmail.com', name: 'Rahim' });
        assert.equal(body.personalizations[0].to[0].email, 'hello@coffee.example.com');
        assert.equal(body.personalizations[0].to[0].name, 'Cafe');
        assert.equal(body.personalizations[0].subject, 'Subject <here>');
        assert.equal(body.content[0].type, 'text/plain');
        assert.equal(body.content[0].value, 'Message body');
        assert.deepEqual(body.reply_to, { email: 'reply@example.com' });
      },
      response: () => new Response(null, { status: 202, headers: { 'x-message-id': 'sg_123' } }),
      expectedId: 'sg_123',
    },
  ];

  for (const entry of cases) {
    const calls = [];
    const result = await sendEmail({
      config: { provider: entry.provider, fromName: 'Rahim', fromEmail: 'rahim@gmail.com', replyTo: 'reply@example.com', apiKey: 'key-abc' },
      toEmail: 'Hello@Coffee.example.com',
      toName: 'Cafe',
      subject: 'Subject <here>',
      text: 'Message body',
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return entry.response();
      },
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, entry.url);
    assert.equal(calls[0].init.method, 'POST');
    entry.checkHeaders(calls[0].init.headers, 'key-abc');
    entry.checkBody(JSON.parse(calls[0].init.body));
    assert.equal(result.ok, true);
    assert.equal(result.provider, entry.provider);
    assert.equal(result.id, entry.expectedId);
  }
});

test('sendEmail sends through the Laravel Lead Manager relay with optional SMTP details', async () => {
  const calls = [];
  const result = await sendEmail({
    config: relayConfig,
    toEmail: 'Hello@Coffee.example.com',
    toName: 'Cafe',
    subject: 'Subject <here>',
    text: 'Message body',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ ok: true, to: 'hello@coffee.example.com', message: 'Email sent.' });
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://leads.example.com/api/mail/send');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-123');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    to: 'hello@coffee.example.com',
    toName: 'Cafe',
    subject: 'Subject <here>',
    body: 'Message body',
    fromEmail: 'rahim@gmail.com',
    fromName: 'Rahim',
    replyTo: 'reply@example.com',
    smtp: {
      host: 'smtp.gmail.com',
      port: 465,
      encryption: 'ssl',
      username: 'rahim@gmail.com',
      password: 'app-pass',
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'leadmanager');

  const fallbackCalls = [];
  await sendEmail({
    config: { ...relayConfig, smtpHost: '', smtpUsername: '', smtpPassword: '' },
    toEmail: 'hello@coffee.example.com',
    subject: 'Subject',
    text: 'Body',
    fetchImpl: async (url, init) => {
      fallbackCalls.push({ url, init });
      return jsonResponse({ ok: true, message: 'Email sent.' });
    },
  });
  assert.equal(fallbackCalls.length, 1);
  assert.equal(JSON.parse(fallbackCalls[0].init.body).smtp, null);
});

test('sendEmail rejects invalid input and reports provider errors with readable messages', async () => {
  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'hello@coffee.example.com',
      subject: '',
      text: 'Body',
      fetchImpl: async () => jsonResponse({ ok: true }),
    }),
    (error) => error instanceof EmailError && error.code === 'missing_subject',
  );

  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'not-an-email',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => jsonResponse({ ok: true }),
    }),
    (error) => error instanceof EmailError && error.code === 'invalid_recipient',
  );

  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => jsonResponse({ message: 'API key is invalid', name: 'validation_error' }, 401),
    }),
    (error) => error instanceof EmailError && error.status === 401 && error.provider === 'resend' && /API key is invalid/.test(error.message),
  );

  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => jsonResponse({ errors: { from: ['The sender domain is not verified.'] } }, 403),
    }),
    (error) => error instanceof EmailError && error.status === 403 && /sender domain is not verified/.test(error.message),
  );

  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    }),
    (error) => error instanceof EmailError && error.code === 'network_error' && /internet connection/.test(error.message),
  );

  await assert.rejects(
    () => sendEmail({
      config: relayConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    }),
    (error) => error instanceof EmailError && error.provider === 'leadmanager' && error.code === 'network_error' && /Lead Manager server/.test(error.message),
  );

  await assert.rejects(
    () => sendEmail({
      config: relayConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      fetchImpl: async () => jsonResponse({ message: 'Could not send email: Connection refused' }, 502),
    }),
    (error) => error instanceof EmailError && error.status === 502 && error.provider === 'leadmanager' && /Connection refused/.test(error.message),
  );
});

test('sendEmail aborts slow provider requests with a timeout error', async () => {
  await assert.rejects(
    () => sendEmail({
      config: directConfig,
      toEmail: 'hello@coffee.example.com',
      subject: 'Hi',
      text: 'Body',
      timeoutMs: 10,
      fetchImpl: (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      }),
    }),
    (error) => error instanceof EmailError && error.code === 'timeout' && /did not respond in time/.test(error.message),
  );
});
