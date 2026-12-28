// Shared helpers used by the extension UI, scrapers and tests.

export const APP_NAME = 'MapLead';
export const MAPS_MAX_RESULTS = 120;
export const PLACES_MAX_RESULTS = 600;

const MULTI_PART_TLDS = new Set([
  'com.bd', 'net.bd', 'org.bd', 'edu.bd', 'gov.bd', 'ac.bd', 'co.bd',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'co.in', 'net.in', 'org.in', 'gov.in', 'ac.in',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'net.nz', 'org.nz',
  'co.za', 'org.za',
  'com.sg', 'com.my', 'com.pk', 'com.np', 'com.lk', 'com.bn', 'com.mm', 'com.kh',
  'com.br', 'com.mx', 'com.ar', 'com.co', 'com.pe', 'com.ec', 'com.uy', 'com.ve',
  'com.tr', 'com.ph', 'co.id', 'com.vn', 'co.th', 'co.kr', 'com.tw', 'com.hk', 'com.cn',
  'com.ng', 'com.gh', 'com.eg', 'com.sa', 'com.ae', 'co.il', 'com.ua', 'com.pl',
  'com.es', 'com.pt', 'com.gr', 'com.ru', 'co.ke', 'co.tz', 'co.ug', 'com.qa', 'com.kw',
  'com.om', 'com.bh', 'com.jo', 'com.lb', 'co.zw', 'com.fj', 'com.pg',
]);

/** Collapse whitespace and remove invisible/private-use Google Maps icon glyphs. */
export function cleanText(value) {
  return String(value ?? '')
    .replace(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(value, max = 80) {
  const text = cleanText(value);
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function uid(prefix = 'id') {
  const rand = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

export function toIntOrNull(value) {
  const n = toNumberOrNull(value);
  return n === null ? null : Math.round(n);
}

/** Turn "example.com", "//example.com/x" or "https://example.com" into a valid absolute URL. */
export function normalizeWebsiteUrl(input) {
  let raw = String(input ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('//')) raw = `https:${raw}`;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getHostname(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

export function bareHostname(hostname) {
  return String(hostname || '').toLowerCase().replace(/^www\./, '');
}

/** Small, dependency-free approximation of the public suffix list for common markets. */
export function getRegistrableDomain(hostnameOrUrl) {
  const host = String(hostnameOrUrl || '').toLowerCase().replace(/^www\./, '');
  if (!host) return '';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastThree = parts.slice(-3).join('.');
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo)) return parts.slice(-3).join('.');
  // Unknown two-part suffix with a short second-level label is usually a ccTLD registry.
  if (lastThree.length <= 12 && MULTI_PART_TLDS.has(lastThree)) return parts.slice(-4).join('.');
  return parts.slice(-2).join('.');
}

export function displayDomain(value) {
  const host = bareHostname(getHostname(value));
  return host || cleanText(value);
}

export function parseMapsPlaceId(href) {
  const raw = String(href || '');
  if (!raw) return '';
  const m1 = raw.match(/!1s([^!?#]+)/);
  if (m1) {
    try {
      const decoded = decodeURIComponent(m1[1]);
      if (/^(0x[0-9a-f]+:0x[0-9a-f]+|ChIJ[\w-]+|places\/)/i.test(decoded)) return decoded.replace(/^places\//, '');
    } catch {
      /* ignore malformed escapes */
    }
  }
  const m2 = raw.match(/place_id:([\w:-]+)/);
  if (m2) return m2[1];
  const m3 = raw.match(/!16s([^!?#]+)/);
  if (m3) {
    try {
      return decodeURIComponent(m3[1]);
    } catch {
      return m3[1];
    }
  }
  return '';
}

export function featureIdToCid(placeId) {
  const m = cleanText(placeId).match(/^0x[0-9a-f]+:0x([0-9a-f]+)$/i);
  if (!m) return '';
  try {
    return BigInt(`0x${m[1]}`).toString(10);
  } catch {
    return '';
  }
}

export function buildMapsLink(placeId, fallback = '') {
  const id = cleanText(placeId);
  if (id) {
    const cid = featureIdToCid(id);
    if (cid) return `https://www.google.com/maps?cid=${cid}`;
    return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(id)}`;
  }
  return fallback || '';
}

function isBrokenFeatureMapsUrl(url) {
  return /\/maps\/place\/\?q=place_id:0x[0-9a-f]+:0x[0-9a-f]+/i.test(url);
}

export function mapsSearchUrl(keyword, location) {
  return `https://www.google.com/maps/search/${encodeURIComponent(buildSearchQuery(keyword, location))}?hl=en`;
}

export function buildSearchQuery(keyword, location) {
  const k = cleanText(keyword);
  const l = cleanText(location);
  return l ? `${k} in ${l}` : k;
}

export function leadDedupeKey(lead) {
  if (lead.placeId) return `pid:${String(lead.placeId).toLowerCase()}`;
  const name = cleanText(lead.name).toLowerCase();
  const phone = String(lead.phone || '').replace(/\D/g, '');
  const address = cleanText(lead.address).toLowerCase();
  return `nab:${name}|${phone}|${address}`;
}

/** Create a normalized lead record with every field the UI/export expects. */
export function createLead(input = {}, meta = {}) {
  const website = normalizeWebsiteUrl(input.website) || '';
  const placeId = cleanText(input.placeId || '');
  const rawMapsUrl = cleanText(input.googleMapsUrl || '');
  const mapsUrl = rawMapsUrl && !isBrokenFeatureMapsUrl(rawMapsUrl) ? rawMapsUrl : '';
  const lead = {
    id: input.id || '',
    placeId,
    name: cleanText(input.name || ''),
    category: cleanText(input.category || ''),
    address: cleanText(input.address || ''),
    phone: cleanText(input.phone || ''),
    website,
    websiteLabel: cleanText(input.websiteLabel || ''),
    googleMapsUrl: mapsUrl || buildMapsLink(placeId || parseMapsPlaceId(rawMapsUrl), ''),
    rating: toNumberOrNull(input.rating),
    reviews: toIntOrNull(input.reviews),
    description: cleanText(input.description || ''),
    logoUrl: cleanText(input.logoUrl || ''),
    emails: Array.isArray(input.emails) ? [...new Set(input.emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))] : [],
    socials: sanitizeSocials(input.socials),
    latitude: toNumberOrNull(input.latitude),
    longitude: toNumberOrNull(input.longitude),
    plusCode: cleanText(input.plusCode || ''),
    businessStatus: cleanText(input.businessStatus || ''),
    hoursStatus: cleanText(input.hoursStatus || ''),
    source: cleanText(input.source || meta.source || ''),
    searchQuery: cleanText(input.searchQuery || meta.searchQuery || ''),
    searchCategory: cleanText(input.searchCategory || meta.searchCategory || ''),
    searchLocation: cleanText(input.searchLocation || meta.searchLocation || ''),
    collectedAt: input.collectedAt || meta.collectedAt || new Date().toISOString(),
    enrichedAt: input.enrichedAt || '',
    enrichmentStatus: cleanText(input.enrichmentStatus || ''),
    websiteFetchStatus: cleanText(input.websiteFetchStatus || ''),
  };
  lead.id = lead.id || lead.placeId || leadDedupeKey(lead) || uid('lead');
  return lead;
}

export function sanitizeSocials(socials) {
  const out = {};
  if (!socials || typeof socials !== 'object') return out;
  for (const key of ['facebook', 'instagram', 'linkedin', 'twitter', 'youtube', 'tiktok']) {
    const val = Array.isArray(socials[key]) ? socials[key].find(Boolean) : socials[key];
    if (val && isHttpUrl(val)) out[key] = val;
  }
  return out;
}

/**
 * Merge incoming leads into the existing list. Existing rows keep enrichment data,
 * while still picking up newly discovered contact fields.
 */
export function mergeLeads(existing, incoming) {
  const leads = existing.map((lead) => ({ ...lead }));
  const index = new Map(leads.map((lead, i) => [leadDedupeKey(lead), i]));
  let added = 0;
  let updated = 0;
  for (const raw of incoming) {
    const candidate = createLead(raw);
    const key = leadDedupeKey(candidate);
    if (index.has(key)) {
      const i = index.get(key);
      const current = leads[i];
      let changed = false;
      for (const field of ['placeId', 'category', 'address', 'phone', 'website', 'websiteLabel', 'googleMapsUrl', 'description', 'plusCode', 'businessStatus', 'hoursStatus', 'searchQuery', 'searchCategory', 'searchLocation']) {
        if (!current[field] && candidate[field]) {
          current[field] = candidate[field];
          changed = true;
        }
      }
      if ((current.rating === null || current.rating === undefined) && candidate.rating !== null) {
        current.rating = candidate.rating;
        changed = true;
      }
      if ((current.reviews === null || current.reviews === undefined) && candidate.reviews !== null) {
        current.reviews = candidate.reviews;
        changed = true;
      }
      if (!current.logoUrl && candidate.logoUrl) {
        current.logoUrl = candidate.logoUrl;
        changed = true;
      }
      if (changed) updated += 1;
    } else {
      leads.push(candidate);
      index.set(key, leads.length - 1);
      added += 1;
    }
  }
  return { leads, added, updated };
}

export function sanitizeFilename(name, fallback = 'maplead-export') {
  const cleaned = String(name || '')
    .normalize('NFKD')
    .replace(/[^\w\s.-]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

export function timestampForFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uniqueBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function humanDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}
