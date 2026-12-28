// Website enrichment: fetch a business website, then extract public emails, logo,
// company description and social profiles. Runs in the extension page (host permissions bypass CORS).

import { parsePage, rankEmails } from './html-extract.js';
import { bareHostname, cleanText, getHostname, normalizeWebsiteUrl } from './utils.js';

const PLATFORM_HOSTS = [
  'facebook.com', 'instagram.com', 'linkedin.com', 'twitter.com', 'x.com', 'youtube.com', 'tiktok.com',
  'linktr.ee', 'wa.me', 'whatsapp.com', 'foodpanda.com', 'foodpanda.com.bd', 'ubereats.com', 'pathao.com',
];

const DEFAULT_TIMEOUT = 11000;
const SECONDARY_TIMEOUT = 8500;
const MAX_HTML_BYTES = 1_500_000;

export class FetchError extends Error {
  constructor(message, { status = 0, code = 'fetch_error' } = {}) {
    super(message);
    this.name = 'FetchError';
    this.status = status;
    this.code = code;
  }
}

function charsetFromContentType(contentType) {
  const match = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType || '');
  return match ? match[1] : 'utf-8';
}

async function readLimitedText(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try { await reader.cancel(); } catch { /* stream already closed */ }
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const remaining = merged.length - offset;
    if (remaining <= 0) break;
    const slice = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
    merged.set(slice, offset);
    offset += slice.byteLength;
  }
  let decoder;
  try {
    decoder = new TextDecoder(charsetFromContentType(response.headers.get('content-type')), { fatal: false });
  } catch {
    decoder = new TextDecoder('utf-8', { fatal: false });
  }
  return decoder.decode(merged);
}

function linkAbort(parentSignal, controller) {
  if (!parentSignal) return () => {};
  const onAbort = () => controller.abort();
  if (parentSignal.aborted) {
    controller.abort();
    return () => {};
  }
  parentSignal.addEventListener('abort', onAbort, { once: true });
  return () => parentSignal.removeEventListener('abort', onAbort);
}

/** Fetch a URL with a timeout and byte cap. Honours an outer AbortSignal. */
export async function fetchResource(url, { timeoutMs = DEFAULT_TIMEOUT, signal, maxBytes = MAX_HTML_BYTES, headers = {} } = {}) {
  const controller = new AbortController();
  const unlink = linkAbort(signal, controller);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      credentials: 'omit',
      cache: 'force-cache',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        ...headers,
      },
    });
    if (!response.ok) {
      throw new FetchError(`HTTP ${response.status}`, { status: response.status, code: response.status === 404 ? 'not_found' : 'http_error' });
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const text = await readLimitedText(response, maxBytes);
    return { text, contentType, status: response.status, finalUrl: response.url || url };
  } catch (error) {
    if (signal?.aborted) throw new FetchError('Cancelled', { code: 'cancelled' });
    if (timedOut) throw new FetchError('Request timed out', { code: 'timeout' });
    if (error instanceof FetchError) throw error;
    throw new FetchError(error?.message || 'Network error', { code: 'network_error' });
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

/** Fetch an HTML page, retrying http:// if https:// fails. Returns { html, finalUrl }. */
export async function fetchHtmlPage(url, { timeoutMs = DEFAULT_TIMEOUT, signal } = {}) {
  const normalized = normalizeWebsiteUrl(url);
  if (!normalized) throw new FetchError('Invalid website URL', { code: 'invalid_url' });
  const attempts = [{ url: normalized, timeoutMs }];
  if (normalized.startsWith('https://')) {
    // Sites without HTTPS can still work over plain HTTP; keep this fallback shorter.
    attempts.push({ url: `http://${normalized.slice('https://'.length)}`, timeoutMs: Math.min(timeoutMs, 6000) });
  }

  let lastError = null;
  for (const attempt of attempts) {
    if (signal?.aborted) throw new FetchError('Cancelled', { code: 'cancelled' });
    try {
      const res = await fetchResource(attempt.url, { timeoutMs: attempt.timeoutMs, signal });
      const looksLikeHtml = /html|xml/i.test(res.contentType) || /<html[\s>]|<head[\s>]|<body[\s>]|<meta[\s>]/i.test(res.text.slice(0, 4000));
      if (!looksLikeHtml) {
        throw new FetchError(`Not an HTML page (${res.contentType || 'unknown content type'})`, { code: 'not_html', status: res.status });
      }
      return { html: res.text, finalUrl: res.finalUrl, status: res.status };
    } catch (error) {
      lastError = error;
      if (signal?.aborted) break;
      if (error.code === 'not_html') break;
    }
  }
  throw lastError || new FetchError('Could not load website', { code: 'fetch_error' });
}

export function isPlatformHost(hostname) {
  const host = bareHostname(hostname);
  return PLATFORM_HOSTS.some((platform) => host === platform || host.endsWith(`.${platform}`));
}

/** Load an image in the extension page to check that it really exists and is reasonably sized. */
export function probeImage(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(true);
      return;
    }
    let settled = false;
    const img = new Image();
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    img.onload = () => {
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      if (!w || !h || w < 16 || h < 16) return finish(false);
      const ratio = Math.max(w / h, h / w);
      return finish(ratio <= 9);
    };
    img.onerror = () => finish(false);
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });
}

/**
 * Pick the first working logo candidate. Falls back to Google's favicon service
 * (a real site icon, though lower resolution) when no candidate validates.
 */
export async function chooseLogo(candidates, siteHost, validateImage = probeImage) {
  const unique = [];
  const seen = new Set();
  for (const item of candidates || []) {
    const url = typeof item === 'string' ? item : item?.url;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    unique.push(url);
  }
  const shortlist = unique.slice(0, 5);
  if (shortlist.length) {
    const checks = await Promise.all(shortlist.map(async (url) => {
      try { return await validateImage(url); } catch { return false; }
    }));
    const index = checks.findIndex(Boolean);
    if (index >= 0) return shortlist[index];
  }
  const fallback = fallbackFaviconUrl(siteHost);
  if (!fallback) return '';
  // Only keep the favicon-service fallback if it really resolves; avoid storing dead logo links.
  try {
    return (await validateImage(fallback)) ? fallback : '';
  } catch {
    return '';
  }
}

function fallbackFaviconUrl(siteHost) {
  const host = bareHostname(siteHost);
  return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128` : '';
}

export function cleanDescription(text, maxLength = 480) {
  let value = cleanText(text)
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s*\|\s*$/g, '')
    .trim();
  if (value.length < 10) return '';
  if (value.length > maxLength) {
    const cut = value.slice(0, maxLength - 1);
    const lastSpace = cut.lastIndexOf(' ');
    value = `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
  }
  return value;
}

function pickSecondaryLinks(contactLinks) {
  const contacts = (contactLinks || []).filter((l) => l.kind === 'contact').slice(0, 2);
  const about = (contactLinks || []).filter((l) => l.kind === 'about').slice(0, 1);
  const chosen = [];
  const seen = new Set();
  for (const link of [...contacts, ...about]) {
    if (!link?.url || seen.has(link.url)) continue;
    seen.add(link.url);
    chosen.push(link);
  }
  return chosen.slice(0, 3);
}

/**
 * Enrich one website. Never throws: returns a result object with a status.
 * @param {string} websiteUrl
 * @param {{wantEmails?: boolean, wantLogo?: boolean, wantDescription?: boolean, signal?: AbortSignal, validateImage?: Function}} options
 */
export async function enrichWebsite(websiteUrl, options = {}) {
  const {
    wantEmails = true,
    wantLogo = true,
    wantDescription = true,
    signal,
    validateImage = probeImage,
  } = options;

  const baseResult = {
    status: 'no_website',
    finalUrl: '',
    emails: [],
    logoUrl: '',
    description: '',
    socials: {},
    pagesFetched: 0,
    error: '',
  };

  const normalized = normalizeWebsiteUrl(websiteUrl);
  if (!normalized) return baseResult;

  const host = getHostname(normalized);
  if (isPlatformHost(host)) {
    return { ...baseResult, status: 'social_only', finalUrl: normalized };
  }

  let homepage;
  try {
    homepage = await fetchHtmlPage(normalized, { timeoutMs: DEFAULT_TIMEOUT, signal });
  } catch (error) {
    if (error.code === 'cancelled' || signal?.aborted) {
      return { ...baseResult, status: 'cancelled', finalUrl: normalized, error: 'Cancelled' };
    }
    const status = error.status === 401 || error.status === 403 || error.status === 429 || error.status === 503 ? 'blocked' : 'unreachable';
    const fallbackLogo = wantLogo ? await chooseLogo([], host, validateImage) : '';
    return {
      ...baseResult,
      status,
      finalUrl: normalized,
      logoUrl: fallbackLogo,
      error: error.message || 'Could not load website',
    };
  }

  const homeUrl = homepage.finalUrl || normalized;
  const home = parsePage(homepage.html, homeUrl);
  let pagesFetched = 1;
  const pages = [home];

  if (wantEmails || wantDescription) {
    const secondaryLinks = pickSecondaryLinks(home.contactLinks);
    if (secondaryLinks.length) {
      const results = await Promise.allSettled(secondaryLinks.map(async (link) => {
        const page = await fetchHtmlPage(link.url, { timeoutMs: SECONDARY_TIMEOUT, signal });
        return { page, parsed: parsePage(page.html, page.finalUrl || link.url) };
      }));
      for (const item of results) {
        if (item.status !== 'fulfilled') continue;
        pagesFetched += 1;
        pages.push(item.value.parsed);
      }
    }
  }

  const allEmails = [];
  if (wantEmails) {
    for (const page of pages) allEmails.push(...page.emails);
  }
  const emails = wantEmails ? rankEmails(allEmails, getHostname(homeUrl), 5) : [];

  let logoUrl = '';
  if (wantLogo) {
    const candidates = [];
    for (const page of pages) candidates.push(...page.logoCandidates);
    logoUrl = await chooseLogo(candidates, getHostname(homeUrl), validateImage);
  }

  let description = '';
  if (wantDescription) {
    // Homepage first; if it has none, prefer structured organization descriptions on
    // secondary pages, then ordinary metadata (about/contact pages).
    description = cleanDescription(home.description);
    if (!description) {
      for (const page of pages.slice(1)) {
        const cleaned = cleanDescription(page.jsonLdDescription);
        if (cleaned) { description = cleaned; break; }
      }
    }
    if (!description) {
      for (const page of pages.slice(1)) {
        const cleaned = cleanDescription(page.description);
        if (cleaned) { description = cleaned; break; }
      }
    }
  }

  const socials = {};
  for (const page of pages) {
    for (const [platform, url] of Object.entries(page.socials || {})) {
      if (!socials[platform]) socials[platform] = url;
    }
  }

  let status = 'ok';
  if (wantEmails && !emails.length) status = 'no_email';
  else if (!wantEmails && wantLogo && !logoUrl) status = 'no_logo';

  return {
    status,
    finalUrl: homeUrl,
    emails,
    logoUrl,
    description,
    socials,
    pagesFetched,
    error: '',
  };
}

/** Merge website facts into a lead without discarding existing (e.g. Google Maps) data. */
export function applyEnrichmentToLead(lead, result, flags = {}) {
  const { wantEmails = true, wantLogo = true, wantDescription = true } = flags;
  const mergedEmails = wantEmails
    ? [...new Set([...(lead.emails || []), ...(result.emails || [])])]
    : [...(lead.emails || [])];
  const mergedSocials = { ...(result.socials || {}), ...(lead.socials || {}) };
  const description = wantDescription && !cleanText(lead.description) && result.description
    ? result.description
    : lead.description;
  return {
    ...lead,
    emails: mergedEmails,
    logoUrl: (wantLogo && result.logoUrl) || lead.logoUrl || '',
    description: description || '',
    socials: mergedSocials,
    enrichedAt: new Date().toISOString(),
    enrichmentStatus: result.status,
    websiteFetchStatus: result.status,
    enrichmentError: result.error || '',
  };
}

/**
 * Enrich a list of leads, grouping duplicate websites. Calls onLeadUpdate for each
 * lead as its site finishes so the UI can update progressively.
 */
export async function enrichLeads(leads, options = {}) {
  const {
    wantEmails = true,
    wantLogo = true,
    wantDescription = true,
    signal,
    concurrency = 4,
    onLeadUpdate = () => {},
    onProgress = () => {},
    validateImage = probeImage,
  } = options;

  const flags = { wantEmails, wantLogo, wantDescription };
  const groups = new Map();
  const skipped = [];

  leads.forEach((lead, index) => {
    if (!lead.website || !normalizeWebsiteUrl(lead.website)) {
      skipped.push(lead.id);
      return;
    }
    if (lead.enrichedAt && lead.enrichmentStatus && lead.enrichmentStatus !== 'cancelled') {
      skipped.push(lead.id);
      return;
    }
    const key = normalizeWebsiteUrl(lead.website).replace(/\/+$/, '').toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ lead, index });
  });

  const queue = [...groups.values()];
  const total = queue.reduce((sum, group) => sum + group.length, 0);
  const summary = {
    total,
    processed: 0,
    skipped: skipped.length,
    emailsFound: 0,
    logosFound: 0,
    descriptionsFound: 0,
    cancelled: false,
    updatedLeads: new Map(),
  };
  onProgress({ done: 0, total, emailsFound: 0, logosFound: 0, descriptionsFound: 0, currentSite: '' });

  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      if (signal?.aborted) return;
      const group = queue[cursor];
      cursor += 1;
      const { lead: sample } = group[0];
      let result;
      try {
        result = await enrichWebsite(sample.website, { ...flags, signal, validateImage });
      } catch (error) {
        result = {
          status: signal?.aborted ? 'cancelled' : 'error',
          emails: [], logoUrl: '', description: '', socials: {}, pagesFetched: 0, error: error?.message || 'Enrichment failed',
        };
      }
      if (result.status === 'cancelled' || signal?.aborted) {
        summary.cancelled = true;
        return;
      }
      for (const { lead, index } of group) {
        const updated = applyEnrichmentToLead(lead, result, flags);
        summary.updatedLeads.set(lead.id, updated);
        summary.processed += 1;
        if (updated.emails.length > (lead.emails?.length || 0)) summary.emailsFound += 1;
        if (updated.logoUrl && updated.logoUrl !== lead.logoUrl) summary.logosFound += 1;
        if (updated.description && updated.description !== lead.description) summary.descriptionsFound += 1;
        onLeadUpdate(updated, index);
      }
      onProgress({
        done: summary.processed,
        total,
        emailsFound: summary.emailsFound,
        logosFound: summary.logosFound,
        descriptionsFound: summary.descriptionsFound,
        currentSite: bareHostname(getHostname(sample.website)),
      });
    }
  };

  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), Math.max(1, queue.length)) }, () => worker()));
  summary.cancelled = Boolean(signal?.aborted);
  onProgress({
    done: summary.processed,
    total,
    emailsFound: summary.emailsFound,
    logosFound: summary.logosFound,
    descriptionsFound: summary.descriptionsFound,
    currentSite: '',
  });
  return summary;
}
