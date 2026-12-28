// Official Google Places API (New) mode. Text Search returns up to 60 places per query,
// so saturated areas are automatically split into quadrants to collect more real listings.

import { buildMapsLink, buildSearchQuery, createLead, cleanText } from './utils.js';

export const PLACES_ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
export const GEOCODE_ENDPOINT = 'https://maps.googleapis.com/maps/api/geocode/json';
export const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.rating',
  'places.userRatingCount',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.businessStatus',
  'places.location',
  'places.editorialSummary',
  'nextPageToken',
].join(',');

export class PlacesApiError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.name = 'PlacesApiError';
    this.status = status;
    this.code = code;
  }
}

export function humanizePlaceType(type) {
  return cleanText(String(type || '').replace(/_/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase());
}

export function businessStatusLabel(status) {
  switch (String(status || '').toUpperCase()) {
    case 'OPERATIONAL': return 'Open';
    case 'CLOSED_TEMPORARILY': return 'Temporarily closed';
    case 'CLOSED_PERMANENTLY': return 'Permanently closed';
    default: return '';
  }
}

export function mapPlaceToLead(place, meta = {}) {
  if (!place || typeof place !== 'object') return null;
  const category = place.primaryTypeDisplayName?.text || humanizePlaceType(place.primaryType || place.types?.[0] || '');
  return createLead({
    placeId: place.id || '',
    name: place.displayName?.text || '',
    category,
    address: place.formattedAddress || '',
    phone: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
    website: place.websiteUri || '',
    googleMapsUrl: place.googleMapsUri || buildMapsLink(place.id, ''),
    rating: place.rating ?? null,
    reviews: place.userRatingCount ?? null,
    description: place.editorialSummary?.text || '',
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
    businessStatus: businessStatusLabel(place.businessStatus),
    source: 'Google Places API',
  }, meta);
}

export function buildTextSearchBody({ textQuery, rect = null, pageToken = '', regionCode = '', languageCode = 'en' }) {
  const body = {
    textQuery,
    pageSize: 20,
    languageCode,
  };
  if (regionCode) body.regionCode = regionCode;
  if (pageToken) body.pageToken = pageToken;
  if (rect?.low && rect?.high) {
    body.locationRestriction = {
      rectangle: {
        low: { latitude: rect.low.latitude, longitude: rect.low.longitude },
        high: { latitude: rect.high.latitude, longitude: rect.high.longitude },
      },
    };
  }
  return body;
}

export function splitRect(rect) {
  const midLat = (rect.low.latitude + rect.high.latitude) / 2;
  const midLng = (rect.low.longitude + rect.high.longitude) / 2;
  return [
    { low: { latitude: rect.low.latitude, longitude: rect.low.longitude }, high: { latitude: midLat, longitude: midLng } },
    { low: { latitude: rect.low.latitude, longitude: midLng }, high: { latitude: midLat, longitude: rect.high.longitude } },
    { low: { latitude: midLat, longitude: rect.low.longitude }, high: { latitude: rect.high.latitude, longitude: midLng } },
    { low: { latitude: midLat, longitude: midLng }, high: { latitude: rect.high.latitude, longitude: rect.high.longitude } },
  ];
}

function rectFromBounds(south, north, west, east) {
  const low = { latitude: Math.min(south, north), longitude: Math.min(west, east) };
  const high = { latitude: Math.max(south, north), longitude: Math.max(west, east) };
  if (![low.latitude, low.longitude, high.latitude, high.longitude].every(Number.isFinite)) return null;
  return { low, high };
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

async function fetchJson(url, options = {}, { signal, timeoutMs = 12000 } = {}) {
  const controller = new AbortController();
  const unlink = linkAbort(signal, controller);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : {}; } catch { data = null; }
    if (!res.ok) {
      const message = data?.error?.message || data?.error_message || `Request failed with HTTP ${res.status}`;
      throw new PlacesApiError(message, { status: res.status, code: data?.error?.status || data?.status || '' });
    }
    return data ?? {};
  } catch (error) {
    if (signal?.aborted) throw new PlacesApiError('Cancelled', { code: 'CANCELLED' });
    if (timedOut) throw new PlacesApiError('Google API request timed out. Check your connection and try again.', { code: 'TIMEOUT' });
    if (error instanceof PlacesApiError) throw error;
    throw new PlacesApiError(`Network error while calling Google: ${error?.message || 'unknown error'}`, { code: 'NETWORK' });
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

/** Turn Google API errors into short, actionable messages for the UI. */
export function explainPlacesError(error) {
  const status = String(error?.code || '').toUpperCase();
  const raw = String(error?.message || 'Google Places request failed');
  if (status === 'CANCELLED') return 'Search cancelled.';
  if (/API_KEY_INVALID|api key not valid|invalid.*api key|api key.*(?:missing|invalid|not valid)|missing a valid api key|valid api key/i.test(raw) || /API_KEY_INVALID/i.test(status)) {
    return 'Google rejected the API key. Check the key in the form and make sure Places API (New) is enabled for this project.';
  }
  if (/Places API \(New\) is not enabled|SERVICE_DISABLED|has not been used|is disabled/i.test(raw) || /PERMISSION_DENIED|SERVICE_DISABLED/.test(status)) {
    return `Google API access problem: ${raw}`;
  }
  if (/RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota|billing/i.test(`${status} ${raw}`)) {
    return `Google API quota or billing problem: ${raw}`;
  }
  if (error?.status === 403) return `Google denied the request (403): ${raw}`;
  return raw;
}

async function geocodeWithGoogle(location, apiKey, { signal }) {
  const url = `${GEOCODE_ENDPOINT}?address=${encodeURIComponent(location)}&key=${encodeURIComponent(apiKey)}&language=en`;
  const data = await fetchJson(url, {}, { signal, timeoutMs: 10000 });
  if (data.status !== 'OK' || !data.results?.length) {
    const msg = data.error_message || (data.status === 'ZERO_RESULTS' ? 'Location not found' : `Geocoding status: ${data.status || 'unknown'}`);
    throw new PlacesApiError(msg, { code: data.status || 'GEOCODE_FAILED' });
  }
  const first = data.results[0];
  const vp = first.geometry?.viewport || first.geometry?.bounds;
  const rect = vp ? rectFromBounds(vp.southwest.lat, vp.northeast.lat, vp.southwest.lng, vp.northeast.lng) : null;
  return {
    rect,
    source: 'google',
    label: first.formatted_address || location,
    countryCode: (first.address_components || []).find((c) => (c.types || []).includes('country'))?.short_name || '',
  };
}

async function geocodeWithNominatim(location, { signal }) {
  const url = `${NOMINATIM_ENDPOINT}?format=jsonv2&limit=1&q=${encodeURIComponent(location)}`;
  const controller = new AbortController();
  const unlink = linkAbort(signal, controller);
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : null;
    if (!first?.boundingbox || first.boundingbox.length !== 4) {
      return { rect: null, source: 'none', label: location, countryCode: '' };
    }
    const [south, north, west, east] = first.boundingbox.map(Number);
    return {
      rect: rectFromBounds(south, north, west, east),
      source: 'nominatim',
      label: first.display_name || location,
      countryCode: String(first.address?.country_code || '').toUpperCase(),
    };
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

/** Find an area rectangle using Geocoding API, with a free Nominatim fallback. Never fatal. */
export async function locateArea(location, apiKey, { signal } = {}) {
  try {
    const google = await geocodeWithGoogle(location, apiKey, { signal });
    if (google.rect) return google;
  } catch (error) {
    if (error?.code === 'CANCELLED' || signal?.aborted) return { rect: null, source: 'none', label: location, countryCode: '', error: 'cancelled' };
  }
  try {
    return await geocodeWithNominatim(location, { signal });
  } catch {
    return { rect: null, source: 'none', label: location, countryCode: '' };
  }
}

/**
 * Search Google Places API (New) with adaptive area splitting.
 * @param {object} opts
 */
export async function searchPlacesApi(opts) {
  const {
    apiKey,
    keyword,
    location,
    maxResults = 300,
    signal,
    maxDepth,
    onPlaces = () => {},
    onProgress = () => {},
    languageCode = 'en',
  } = opts;

  if (!apiKey || !String(apiKey).trim()) {
    throw new PlacesApiError('Add your Google Places API key to use official Places mode. You can switch to the free Google Maps mode without a key.', { code: 'MISSING_KEY' });
  }
  const limit = Math.max(1, Math.round(Number(maxResults) || 300));
  const textQuery = buildSearchQuery(keyword, location);
  const meta = {
    source: 'Google Places API',
    searchQuery: textQuery,
    searchCategory: cleanText(keyword),
    searchLocation: cleanText(location),
  };

  onProgress({ phase: 'geocoding', found: 0, message: 'Locating search area…' });
  const area = await locateArea(location, apiKey, { signal });
  if (signal?.aborted) return { leads: [], cancelled: true, area: null, stats: { requests: 0, pages: 0, tiles: 0 } };

  const depthLimit = maxDepth !== undefined ? maxDepth : (limit > 60 ? 2 : 0);
  const queue = [{ rect: area.rect, depth: 0 }];
  const seen = new Map();
  const stats = { requests: 0, pages: 0, tiles: 0, splitTiles: 0, failures: 0 };
  let lastTileError = null;

  onProgress({
    phase: 'searching',
    found: 0,
    message: area.rect
      ? 'Searching businesses via Google Places…'
      : 'Searching via Google Places (area split unavailable — enable Geocoding API for deeper coverage)…',
    area,
  });

  while (queue.length && seen.size < limit) {
    if (signal?.aborted) return { leads: [...seen.values()], cancelled: true, area, stats };
    const tile = queue.shift();
    stats.tiles += 1;
    const tilePlaces = [];
    let pageToken = '';
    let tileOk = false;
    let page = 0;

    while (page < 3) {
      if (signal?.aborted) return { leads: [...seen.values()], cancelled: true, area, stats };
      const body = buildTextSearchBody({
        textQuery,
        rect: tile.rect,
        pageToken,
        regionCode: area.countryCode,
        languageCode,
      });
      let data;
      try {
        stats.requests += 1;
        data = await fetchJson(PLACES_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': String(apiKey).trim(),
            'X-Goog-FieldMask': PLACES_FIELD_MASK,
          },
          body: JSON.stringify(body),
        }, { signal, timeoutMs: 15000 });
        tileOk = true;
      } catch (error) {
        if (error?.code === 'CANCELLED' || signal?.aborted) {
          return { leads: [...seen.values()], cancelled: true, area, stats };
        }
        const isBaseTile = tile.depth === 0 && stats.tiles === 1;
        const isAccountError = [400, 401, 403].includes(error?.status) || /API key|not enabled|billing|quota|PERMISSION_DENIED|RESOURCE_EXHAUSTED|INVALID_ARGUMENT/i.test(`${error?.code} ${error?.message}`);
        if (isBaseTile || isAccountError || seen.size === 0) throw error;
        lastTileError = error;
        stats.failures += 1;
        break;
      }
      stats.pages += 1;
      page += 1;
      const places = Array.isArray(data.places) ? data.places : [];
      tilePlaces.push(...places);
      pageToken = data.nextPageToken || '';

      // Publish new places immediately after each page.
      const freshBatch = [];
      for (const place of places) {
        const lead = mapPlaceToLead(place, meta);
        if (!lead) continue;
        const key = lead.placeId || `${lead.name}|${lead.address}`.toLowerCase();
        if (!key || seen.has(key)) continue;
        if (seen.size >= limit) break;
        seen.set(key, lead);
        freshBatch.push(lead);
      }
      if (freshBatch.length) onPlaces(freshBatch);
      onProgress({
        phase: 'searching',
        found: seen.size,
        tilesDone: stats.tiles,
        tilesQueued: queue.length + 1,
        message: `Places API: ${seen.size} found · page ${page} of tile ${stats.tiles}`,
      });
      if (!pageToken || seen.size >= limit) break;
    }

    // A tile that hits Google's 60-result ceiling is probably truncated; split it.
    const saturated = tilePlaces.length >= 60;
    if (tileOk && saturated && tile.rect && tile.depth < depthLimit && seen.size < limit) {
      stats.splitTiles += 1;
      for (const child of splitRect(tile.rect)) queue.push({ rect: child, depth: tile.depth + 1 });
      onProgress({
        phase: 'searching',
        found: seen.size,
        tilesDone: stats.tiles,
        tilesQueued: queue.length,
        message: `Area has many businesses — splitting into smaller areas (${seen.size} found so far)`,
      });
    }
  }

  if (seen.size === 0 && lastTileError) throw lastTileError;
  const leads = [...seen.values()];
  onProgress({ phase: 'done', found: leads.length, tilesDone: stats.tiles, tilesQueued: queue.length, message: `Google Places returned ${leads.length} businesses` });
  return { leads, cancelled: false, area, stats };
}
