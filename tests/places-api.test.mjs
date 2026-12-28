import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLACES_ENDPOINT, PLACES_FIELD_MASK, PlacesApiError, buildTextSearchBody, explainPlacesError,
  locateArea, mapPlaceToLead, searchPlacesApi, splitRect,
} from '../src/lib/places-api.js';
import { NOMINATIM_ENDPOINT } from '../src/lib/places-api.js';

const realFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function fakePlace(index) {
  return {
    id: `P${index}`,
    displayName: { text: `Business ${index}` },
    formattedAddress: `House ${index}, Road 5, Dhanmondi, Dhaka`,
    nationalPhoneNumber: `+8801700${String(index).padStart(5, '0')}`,
    websiteUri: index % 2 === 0 ? `https://business${index}.com/` : undefined,
    googleMapsUri: `https://maps.google.com/?cid=${index}`,
    rating: 4.2,
    userRatingCount: 100 + index,
    primaryTypeDisplayName: { text: 'Cafe' },
    types: ['cafe', 'food'],
    businessStatus: 'OPERATIONAL',
    location: { latitude: 23.74 + index * 0.0001, longitude: 90.37 + index * 0.0001 },
    editorialSummary: { text: `A popular cafe number ${index} in Dhanmondi.` },
  };
}

test('buildTextSearchBody builds the official request shape', () => {
  const rect = { low: { latitude: 23.7, longitude: 90.3 }, high: { latitude: 23.8, longitude: 90.4 } };
  const body = buildTextSearchBody({ textQuery: 'cafes in Dhanmondi, Dhaka', rect, pageToken: 'TOKEN', regionCode: 'BD' });
  assert.equal(body.textQuery, 'cafes in Dhanmondi, Dhaka');
  assert.equal(body.pageSize, 20);
  assert.equal(body.pageToken, 'TOKEN');
  assert.equal(body.languageCode, 'en');
  assert.equal(body.regionCode, 'BD');
  assert.deepEqual(body.locationRestriction.rectangle, {
    low: { latitude: 23.7, longitude: 90.3 },
    high: { latitude: 23.8, longitude: 90.4 },
  });
  assert.equal(buildTextSearchBody({ textQuery: 'x' }).locationRestriction, undefined);
  assert.ok(PLACES_FIELD_MASK.includes('places.websiteUri'));
  assert.ok(PLACES_FIELD_MASK.includes('nextPageToken'));
  assert.ok(!/\s/.test(PLACES_FIELD_MASK));
});

test('splitRect returns four non-overlapping quadrants', () => {
  const tiles = splitRect({ low: { latitude: 0, longitude: 0 }, high: { latitude: 10, longitude: 10 } });
  assert.equal(tiles.length, 4);
  assert.deepEqual(tiles[0], { low: { latitude: 0, longitude: 0 }, high: { latitude: 5, longitude: 5 } });
  assert.deepEqual(tiles[3], { low: { latitude: 5, longitude: 5 }, high: { latitude: 10, longitude: 10 } });
});

test('mapPlaceToLead maps official Places fields to a lead', () => {
  const lead = mapPlaceToLead(fakePlace(7), { searchCategory: 'cafes', searchLocation: 'Dhanmondi', searchQuery: 'cafes in Dhanmondi' });
  assert.equal(lead.placeId, 'P7');
  assert.equal(lead.name, 'Business 7');
  assert.equal(lead.category, 'Cafe');
  assert.equal(lead.address, 'House 7, Road 5, Dhanmondi, Dhaka');
  assert.equal(lead.phone, '+880170000007');
  assert.equal(lead.website, '');
  assert.equal(lead.rating, 4.2);
  assert.equal(lead.reviews, 107);
  assert.equal(lead.description, 'A popular cafe number 7 in Dhanmondi.');
  assert.equal(lead.businessStatus, 'Open');
  assert.equal(lead.source, 'Google Places API');
  assert.equal(lead.searchCategory, 'cafes');
  assert.equal(mapPlaceToLead(null), null);
});

test('searchPlacesApi paginates and splits saturated areas to collect beyond 60 results', async () => {
  const requests = [];
  const pageCounts = new Map();
  const initialRectKey = 'root';
  let placesCalls = 0;

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    requests.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    if (url.startsWith('https://maps.googleapis.com/maps/api/geocode/json')) {
      return jsonResponse({
        status: 'OK',
        results: [{
          formatted_address: 'Dhanmondi, Dhaka, Bangladesh',
          geometry: { viewport: { northeast: { lat: 23.76, lng: 90.39 }, southwest: { lat: 23.73, lng: 90.36 } } },
          address_components: [{ types: ['country'], short_name: 'BD' }],
        }],
      });
    }
    if (url === PLACES_ENDPOINT) {
      placesCalls += 1;
      const body = JSON.parse(init.body);
      const rect = body.locationRestriction.rectangle;
      const key = rect ? `${rect.low.latitude},${rect.low.longitude},${rect.high.latitude},${rect.high.longitude}` : 'no-rect';
      const page = (pageCounts.get(key) || 0) + 1;
      pageCounts.set(key, page);
      const count = pageCounts.size; // 1 = root tile, 2..5 = child tiles
      if (count === 1) {
        const base = (page - 1) * 20;
        const places = Array.from({ length: 20 }, (_, i) => fakePlace(base + i));
        return jsonResponse({ places, ...(page < 3 ? { nextPageToken: `root-page-${page + 1}` } : {}) });
      }
      const childBase = 100 + (count - 2) * 10;
      return jsonResponse({ places: Array.from({ length: 5 }, (_, i) => fakePlace(childBase + i)) });
    }
    if (url.startsWith('https://maps.googleapis.com')) {
      return jsonResponse({ status: 'REQUEST_DENIED', error_message: 'Geocoding failed' });
    }
    return jsonResponse({ error: { message: 'unexpected url' } }, 404);
  };

  const batches = [];
  const progress = [];
  const result = await searchPlacesApi({
    apiKey: 'TEST_KEY',
    keyword: 'cafes',
    location: 'Dhanmondi, Dhaka',
    maxResults: 80,
    onPlaces: (leads) => batches.push(leads),
    onProgress: (p) => progress.push(p),
  });

  assert.equal(result.cancelled, false);
  assert.equal(result.leads.length, 80);
  assert.equal(new Set(result.leads.map((l) => l.placeId)).size, 80);
  assert.equal(result.leads[0].meta?.source, undefined); // leads carry source field
  assert.equal(result.leads[0].source, 'Google Places API');
  assert.equal(result.leads[0].searchLocation, 'Dhanmondi, Dhaka');
  assert.equal(result.area.source, 'google');
  assert.equal(result.area.countryCode, 'BD');
  assert.equal(result.stats.tiles, 5);
  assert.equal(result.stats.splitTiles, 1);
  assert.equal(result.leads.filter((l) => Number(l.placeId.slice(1)) >= 100).length, 20);
  assert.equal(batches.reduce((sum, b) => sum + b.length, 0), 80);
  assert.equal(progress.at(-1).phase, 'done');
  assert.equal(progress.at(-1).found, 80);

  const placesRequests = requests.filter((r) => r.url === PLACES_ENDPOINT);
  assert.equal(placesRequests.length, 7);
  assert.equal(placesRequests[0].method, 'POST');
  assert.equal(placesRequests[0].headers['X-Goog-Api-Key'], 'TEST_KEY');
  assert.equal(placesRequests[0].headers['X-Goog-FieldMask'], PLACES_FIELD_MASK);
  assert.equal(placesRequests[0].body.regionCode, 'BD');
  assert.equal(placesRequests[1].body.pageToken, 'root-page-2');
  assert.equal(placesRequests[2].body.pageToken, 'root-page-3');
  assert.ok(requests.some((r) => r.url.startsWith('https://maps.googleapis.com/maps/api/geocode/json?address=Dhanmondi%2C%20Dhaka')));
});

test('searchPlacesApi respects small result limits without unnecessary splitting', async () => {
  let placesCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.startsWith('https://maps.googleapis.com/maps/api/geocode/json')) {
      return jsonResponse({ status: 'ZERO_RESULTS', results: [] });
    }
    if (url.startsWith(NOMINATIM_ENDPOINT)) {
      return jsonResponse([{ display_name: 'Dhanmondi, Dhaka', boundingbox: ['23.73', '23.76', '90.36', '90.39'], address: { country_code: 'bd' } }]);
    }
    if (url === PLACES_ENDPOINT) {
      placesCalls += 1;
      const body = JSON.parse(init.body);
      assert.ok(body.locationRestriction, 'should use the Nominatim fallback rectangle');
      return jsonResponse({ places: Array.from({ length: 20 }, (_, i) => fakePlace(i)), nextPageToken: 'more' });
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const result = await searchPlacesApi({ apiKey: 'KEY', keyword: 'cafes', location: 'Dhanmondi', maxResults: 20 });
  assert.equal(result.leads.length, 20);
  assert.equal(placesCalls, 1);
  assert.equal(result.area.source, 'nominatim');
  assert.equal(result.area.countryCode, 'BD');
});

test('searchPlacesApi surfaces actionable API key errors and missing keys', async () => {
  await assert.rejects(() => searchPlacesApi({ apiKey: '', keyword: 'cafes', location: 'Dhaka' }), (error) => {
    assert.ok(error instanceof PlacesApiError);
    assert.equal(error.code, 'MISSING_KEY');
    return true;
  });

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.startsWith('https://maps.googleapis.com/maps/api/geocode/json')) return jsonResponse({ status: 'ZERO_RESULTS', results: [] });
    if (url.startsWith(NOMINATIM_ENDPOINT)) return jsonResponse([]);
    if (url === PLACES_ENDPOINT) {
      return jsonResponse({ error: { code: 403, message: 'The request is missing a valid API key.', status: 'PERMISSION_DENIED' } }, 403);
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  await assert.rejects(
    () => searchPlacesApi({ apiKey: 'BAD_KEY', keyword: 'cafes', location: 'Dhaka' }),
    (error) => {
      assert.ok(error instanceof PlacesApiError);
      assert.equal(error.status, 403);
      const explained = explainPlacesError(error);
      assert.match(explained, /rejected the API key/i);
      assert.match(explained, /Places API \(New\)/);
      return true;
    },
  );
});

test('locateArea falls back to Nominatim when Google geocoding is denied', async () => {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.startsWith('https://maps.googleapis.com')) {
      return jsonResponse({ status: 'REQUEST_DENIED', error_message: 'Geocoding API not enabled' });
    }
    if (url.startsWith(NOMINATIM_ENDPOINT)) {
      return jsonResponse([{ display_name: 'Gulshan 2, Dhaka', boundingbox: ['23.77', '23.80', '90.40', '90.43'], address: { country_code: 'bd' } }]);
    }
    throw new Error('unexpected');
  };
  const area = await locateArea('Gulshan 2, Dhaka', 'KEY');
  assert.equal(area.source, 'nominatim');
  assert.equal(area.rect.low.latitude, 23.77);
  assert.equal(area.rect.high.longitude, 90.43);
  assert.equal(area.countryCode, 'BD');
});

test('explainPlacesError covers quota, disabled API and plain failures', () => {
  assert.match(explainPlacesError(new PlacesApiError('quota exceeded', { code: 'RESOURCE_EXHAUSTED', status: 429 })), /quota or billing/i);
  assert.match(explainPlacesError(new PlacesApiError('Places API (New) is not enabled', { code: 'PERMISSION_DENIED', status: 403 })), /access problem/i);
  assert.equal(explainPlacesError(new PlacesApiError('boom', { code: 'X' })), 'boom');
  assert.equal(explainPlacesError(new PlacesApiError('Cancelled', { code: 'CANCELLED' })), 'Search cancelled.');
});
