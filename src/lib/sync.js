// Read-only sync helpers: pull leads from the MapLead Manager Laravel app so they
// can be shown together with locally collected leads in the extension's Results list.

import { cleanText, createLead } from './utils.js';

export const SYNC_TIMEOUT_MS = 15000;

export class SyncError extends Error {
  constructor(message, { status = 0, code = 'sync_error' } = {}) {
    super(message);
    this.name = 'SyncError';
    this.status = status;
    this.code = code;
  }
}

function isLocalHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'localhost'
    || host === '127.0.0.1'
    || host === '::1'
    || host === '[::1]'
    || host.endsWith('.local')
    || host.endsWith('.test')
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

/** Turn "localhost:8000", "http://x.test/api/leads" etc. into a clean base URL. */
export function normalizeServerUrl(input) {
  let raw = String(input ?? '').trim();
  if (!raw) return '';

  if (raw.startsWith('//')) {
    raw = `http:${raw}`;
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (!/^https?:\/\//i.test(raw)) return '';
  } else {
    const host = raw.split('/')[0].split(':')[0];
    raw = `${isLocalHost(host) ? 'http' : 'https'}://${raw}`;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    const host = url.hostname.toLowerCase();
    const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    if (!host || (!host.includes('.') && !loopback)) return '';
    let path = url.pathname.replace(/\/+$/, '');
    path = path.replace(/\/api(\/leads|\/ping)?$/i, '');
    return `${url.origin}${path}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function serverLeadsEndpoint(serverUrl) {
  const base = normalizeServerUrl(serverUrl);
  return base ? `${base}/api/leads` : '';
}

/** Convert one lead from the Laravel API into the extension's normalized lead record. */
export function mapServerLead(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const pick = (camel, snake) => raw[camel] ?? raw[snake];
  const emails = Array.isArray(raw.emails)
    ? raw.emails
    : typeof raw.emails === 'string'
      ? raw.emails.split(/[\s,;]+/)
      : [];
  const socials = raw.socials && typeof raw.socials === 'object' && !Array.isArray(raw.socials)
    ? raw.socials
    : {};

  const lead = createLead({
    id: cleanText(raw.id ?? ''),
    placeId: pick('placeId', 'place_id') ?? '',
    name: pick('name', 'name') ?? '',
    category: raw.category ?? '',
    address: raw.address ?? '',
    phone: raw.phone ?? '',
    website: raw.website ?? '',
    websiteLabel: raw.websiteLabel ?? '',
    googleMapsUrl: pick('googleMapsUrl', 'google_maps_url') ?? '',
    rating: raw.rating ?? null,
    reviews: raw.reviews ?? null,
    description: raw.description ?? '',
    logoUrl: pick('logoUrl', 'logo_url') ?? '',
    emails,
    socials,
    latitude: raw.latitude ?? null,
    longitude: raw.longitude ?? null,
    plusCode: raw.plusCode ?? '',
    businessStatus: pick('businessStatus', 'business_status') ?? '',
    source: raw.source ?? '',
    searchQuery: raw.searchQuery ?? '',
    searchCategory: pick('searchCategory', 'search_category') ?? '',
    searchLocation: pick('searchLocation', 'search_location') ?? '',
    collectedAt: pick('collectedAt', 'collected_at') || undefined,
  });

  if (!cleanText(lead.name) && !lead.placeId) return null;
  return lead;
}

/**
 * Fetch every lead from the Lead Manager app. Read-only: sends the bearer token
 * and never modifies anything on the server.
 */
export async function fetchServerLeads({
  serverUrl,
  token,
  fetchImpl = globalThis.fetch,
  timeoutMs = SYNC_TIMEOUT_MS,
} = {}) {
  const endpoint = serverLeadsEndpoint(serverUrl);
  if (!endpoint) {
    throw new SyncError('Enter a valid Lead Manager URL, for example http://localhost:8000.', { code: 'invalid_url' });
  }

  const apiToken = String(token ?? '').trim();
  if (!apiToken) {
    throw new SyncError('Paste the sync token from the Lead Manager’s Extension Sync page.', { code: 'missing_token' });
  }

  if (typeof fetchImpl !== 'function') {
    throw new SyncError('Fetch is not available in this browser.', { code: 'no_fetch' });
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut || error?.name === 'AbortError') {
        throw new SyncError('The Lead Manager server did not respond in time.', { code: 'timeout' });
      }
      throw new SyncError(
        'Could not reach the Lead Manager server. Check the URL and that the Laravel app is running.',
        { code: 'network_error' },
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new SyncError(
        'The sync token was rejected. Copy the current token from the Lead Manager’s Extension Sync page.',
        { status: response.status, code: 'unauthorized' },
      );
    }

    if (response.status === 404) {
      throw new SyncError(
        'The Lead Manager URL looks wrong (HTTP 404). Use the URL shown on the Extension Sync page.',
        { status: 404, code: 'not_found' },
      );
    }

    if (!response.ok) {
      throw new SyncError(`The Lead Manager server returned HTTP ${response.status}.`, {
        status: response.status,
        code: 'http_error',
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new SyncError('The server response was not valid JSON. Check the Lead Manager URL.', {
        status: response.status,
        code: 'invalid_response',
      });
    }

    const rows = Array.isArray(payload) ? payload : payload?.leads;
    if (!Array.isArray(rows)) {
      throw new SyncError('Unexpected response from the Lead Manager server.', {
        status: response.status,
        code: 'invalid_response',
      });
    }

    return rows.map(mapServerLead).filter(Boolean);
  } finally {
    clearTimeout(timer);
  }
}
