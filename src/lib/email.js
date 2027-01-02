// Email outreach helpers: template rendering, sender configuration checks,
// and sending through supported email APIs or the Laravel Lead Manager relay.

import { cleanText } from './utils.js';
import { normalizeServerUrl } from './sync.js';

export const EMAIL_PROVIDERS = ['leadmanager', 'resend', 'brevo', 'sendgrid'];
export const EMAIL_ENCRYPTIONS = ['tls', 'ssl', 'none'];
export const EMAIL_PLACEHOLDERS = ['name', 'category', 'website', 'phone', 'address', 'email'];

export const DEFAULT_EMAIL_SUBJECT = 'Quick question for {name}';
export const DEFAULT_EMAIL_BODY = [
  'Hello {name} team,',
  '',
  'I came across {name} on Google Maps and wanted to get in touch.',
  'We help local businesses reach more customers online.',
  '',
  'Would you be open to a quick chat this week?',
  '',
  'Best regards,',
].join('\n');

export const PROVIDER_LABELS = {
  leadmanager: 'SMTP via Lead Manager',
  resend: 'Resend API',
  brevo: 'Brevo API',
  sendgrid: 'SendGrid API',
};

export const EMAIL_TIMEOUT_MS = 45000;
export const LEAD_MANAGER_EMAIL_TIMEOUT_MS = 60000;

const EMAIL_ADDRESS_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export class EmailError extends Error {
  constructor(message, { status = 0, code = 'email_error', provider = '' } = {}) {
    super(message);
    this.name = 'EmailError';
    this.status = status;
    this.code = code;
    this.provider = provider;
  }
}

export function normalizeEmailAddress(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = normalizeEmailAddress(value);
  return email.length > 0 && email.length <= 254 && EMAIL_ADDRESS_RE.test(email);
}

/** Return the first usable email address stored on a lead. */
export function primaryEmail(lead) {
  const emails = Array.isArray(lead?.emails) ? lead.emails : [];
  for (const value of emails) {
    if (isValidEmail(value)) return normalizeEmailAddress(value);
  }
  return '';
}

/**
 * Replace {name}, {category}, {website}, {phone}, {address} and {email}
 * placeholders with one lead's details. Unknown placeholders are left untouched.
 */
export function renderEmailTemplate(template, lead) {
  const name = cleanText(lead?.name || '');
  const values = {
    name,
    company: name,
    category: cleanText(lead?.category || ''),
    website: lead?.website || '',
    phone: cleanText(lead?.phone || ''),
    address: cleanText(lead?.address || ''),
    email: primaryEmail(lead),
  };

  return String(template ?? '').replace(/\{\{\s*([a-z]+)\s*\}\}|\{\s*([a-z]+)\s*\}/gi, (match, doubleKey, singleKey) => {
    const key = String(doubleKey || singleKey || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match;
  });
}

/** Return a human-readable error when the sender configuration is incomplete. */
export function validateEmailConfig(config = {}) {
  const provider = String(config.provider || '');
  if (!EMAIL_PROVIDERS.includes(provider)) {
    return 'Choose a sending method in the Email settings card.';
  }

  const fromEmail = normalizeEmailAddress(config.fromEmail);
  if (!fromEmail) return 'Enter your sender email address in the Email settings card.';
  if (!isValidEmail(fromEmail)) return 'The sender email address in Email settings is not valid.';

  const replyTo = String(config.replyTo || '').trim();
  if (replyTo && !isValidEmail(replyTo)) return 'The reply-to email address in Email settings is not valid.';

  if (provider === 'leadmanager') {
    if (!normalizeServerUrl(config.serverUrl)) {
      return 'Enter a valid Lead Manager URL in the Laravel Lead Manager card first.';
    }
    if (!String(config.serverToken || '').trim()) {
      return 'Paste the sync token in the Laravel Lead Manager card first.';
    }

    const host = String(config.smtpHost || '').trim();
    if (host) {
      const port = Number(config.smtpPort);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return 'Enter a valid SMTP port (for example 587 for TLS or 465 for SSL).';
      }
    }
    if (String(config.smtpUsername || '').trim() && !String(config.smtpPassword || '')) {
      return 'Enter the SMTP password (or app password) for this username.';
    }
    return '';
  }

  if (!String(config.apiKey || '').trim()) {
    return `Paste your ${PROVIDER_LABELS[provider]} key in the Email settings card.`;
  }
  return '';
}

function formatAddress(name, email) {
  const cleanName = String(name ?? '').replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleanName ? `${cleanName} <${email}>` : email;
}

function buildEmailRequest({ config, toEmail, toName, subject, text }) {
  const provider = config.provider;
  const fromEmail = normalizeEmailAddress(config.fromEmail);
  const fromName = String(config.fromName || '').trim();
  const replyTo = String(config.replyTo || '').trim();

  if (provider === 'leadmanager') {
    const base = normalizeServerUrl(config.serverUrl);
    const smtpHost = String(config.smtpHost || '').trim();
    const payload = {
      to: toEmail,
      toName: String(toName || '').trim(),
      subject,
      body: text,
      fromEmail,
      fromName,
      replyTo,
      smtp: smtpHost
        ? {
            host: smtpHost,
            port: Number(config.smtpPort) || 587,
            encryption: EMAIL_ENCRYPTIONS.includes(config.smtpEncryption) ? config.smtpEncryption : 'tls',
            username: String(config.smtpUsername || '').trim(),
            password: String(config.smtpPassword || ''),
          }
        : null,
    };
    return {
      url: `${base}/api/mail/send`,
      init: {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${String(config.serverToken || '').trim()}`,
        },
        body: JSON.stringify(payload),
      },
    };
  }

  const apiKey = String(config.apiKey || '').trim();

  if (provider === 'resend') {
    const payload = {
      from: formatAddress(fromName, fromEmail),
      to: [toEmail],
      subject,
      text,
      ...(replyTo ? { reply_to: normalizeEmailAddress(replyTo) } : {}),
    };
    return {
      url: 'https://api.resend.com/emails',
      init: {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      },
    };
  }

  if (provider === 'brevo') {
    const payload = {
      sender: { email: fromEmail, name: fromName || fromEmail },
      to: [{ email: toEmail, name: String(toName || '').trim() || toEmail }],
      subject,
      textContent: text,
      ...(replyTo ? { replyTo: { email: normalizeEmailAddress(replyTo) } } : {}),
    };
    return {
      url: 'https://api.brevo.com/v3/smtp/email',
      init: {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify(payload),
      },
    };
  }

  // SendGrid
  const payload = {
    personalizations: [{
      to: [{ email: toEmail, ...(String(toName || '').trim() ? { name: String(toName).trim() } : {}) }],
      subject,
    }],
    from: { email: fromEmail, ...(fromName ? { name: fromName } : {}) },
    content: [{ type: 'text/plain', value: text }],
    ...(replyTo ? { reply_to: { email: normalizeEmailAddress(replyTo) } } : {}),
  };
  return {
    url: 'https://api.sendgrid.com/v3/mail/send',
    init: {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    },
  };
}

function extractErrorMessage(payload, rawText, status) {
  let detail = '';

  if (payload && typeof payload === 'object') {
    if (payload.errors && typeof payload.errors === 'object') {
      const first = Object.values(payload.errors).flat().find((value) => typeof value === 'string' && value.trim());
      if (first) detail = first;
    }
    if (!detail && typeof payload.message === 'string') detail = payload.message;
    if (!detail && typeof payload.error === 'string') detail = payload.error;
    if (!detail && payload.error && typeof payload.error.message === 'string') detail = payload.error.message;
  }
  if (!detail && rawText) detail = rawText;

  detail = String(detail || '').replace(/\s+/g, ' ').trim();
  if (detail.length > 240) detail = `${detail.slice(0, 239)}…`;
  if (detail) return detail;
  if (status === 401 || status === 403) return 'The email service rejected the credentials.';
  return `The email service returned HTTP ${status}.`;
}

function extractMessageId(payload, response) {
  if (payload && typeof payload === 'object') {
    const id = payload.id || payload.messageId || payload.message_id;
    if (id) return String(id);
  }
  try {
    return response.headers?.get?.('x-message-id') || response.headers?.get?.('x-request-id') || '';
  } catch {
    return '';
  }
}

/**
 * Send one plain-text email through the configured provider.
 * `fetchImpl` and `timeoutMs` exist for tests.
 */
export async function sendEmail({
  config = {},
  toEmail,
  toName = '',
  subject,
  text,
  fetchImpl = globalThis.fetch,
  timeoutMs,
} = {}) {
  const provider = String(config.provider || '');
  const problem = validateEmailConfig(config);
  if (problem) throw new EmailError(problem, { code: 'invalid_config', provider });

  const recipient = normalizeEmailAddress(toEmail);
  if (!isValidEmail(recipient)) {
    throw new EmailError('The recipient email address is not valid.', { code: 'invalid_recipient', provider });
  }

  const cleanSubject = String(subject ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!cleanSubject) throw new EmailError('Enter an email subject.', { code: 'missing_subject', provider });

  const messageText = String(text ?? '');
  if (!messageText.trim()) throw new EmailError('Write a message before sending.', { code: 'missing_body', provider });

  if (typeof fetchImpl !== 'function') {
    throw new EmailError('Fetch is not available in this browser.', { code: 'no_fetch', provider });
  }

  const request = buildEmailRequest({ config, toEmail: recipient, toName, subject: cleanSubject, text: messageText });
  const effectiveTimeout = Number(timeoutMs) > 0
    ? Number(timeoutMs)
    : provider === 'leadmanager'
      ? LEAD_MANAGER_EMAIL_TIMEOUT_MS
      : EMAIL_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, effectiveTimeout);

  try {
    let response;
    try {
      response = await fetchImpl(request.url, { ...request.init, signal: controller.signal });
    } catch (error) {
      if (timedOut || error?.name === 'AbortError') {
        throw new EmailError('The email service did not respond in time.', { code: 'timeout', provider });
      }
      throw new EmailError(
        provider === 'leadmanager'
          ? 'Could not reach the Lead Manager server. Check the URL and that the Laravel app is running.'
          : 'Could not reach the email service. Check your internet connection.',
        { code: 'network_error', provider },
      );
    }

    let rawText = '';
    try {
      rawText = await response.text();
    } catch {
      /* some providers return an empty body */
    }

    let payload = null;
    if (rawText) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      throw new EmailError(extractErrorMessage(payload, rawText, response.status), {
        status: response.status,
        code: `http_${response.status}`,
        provider,
      });
    }

    return {
      ok: true,
      provider,
      id: extractMessageId(payload, response),
    };
  } finally {
    clearTimeout(timer);
  }
}
