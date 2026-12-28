import test from 'node:test';
import assert from 'node:assert/strict';

import {
  NOMINATIM_SEARCH_ENDPOINT, fetchLocationSuggestions, formatNominatimResult, mergeLocationSuggestions,
  searchLocalLocations,
} from '../src/lib/locations.js';

const realFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('searchLocalLocations matches popular areas by prefix and tokens', () => {
  assert.equal(searchLocalLocations('dhan')[0].value, 'Dhanmondi, Dhaka');
  assert.equal(searchLocalLocations('gulshan 2')[0].value, 'Gulshan 2, Dhaka');
  assert.ok(searchLocalLocations('dhaka', 10).length <= 10);
  assert.ok(searchLocalLocations('chattogram').some((item) => item.value === 'Chattogram'));
  assert.deepEqual(searchLocalLocations(''), []);
  assert.deepEqual(searchLocalLocations('zzzz'), []);
});

test('formatNominatimResult builds concise deduplicated place labels', () => {
  assert.deepEqual(
    formatNominatimResult({
      name: 'Dhanmondi',
      display_name: 'Dhanmondi, Dhaka, Dhaka District, Dhaka Division, Bangladesh',
      address: { suburb: 'Dhanmondi', city: 'Dhaka', state: 'Dhaka Division', country: 'Bangladesh' },
    }),
    { label: 'Dhanmondi, Dhaka, Bangladesh', value: 'Dhanmondi, Dhaka, Bangladesh' },
  );
  assert.deepEqual(
    formatNominatimResult({
      name: 'New York',
      display_name: 'New York, United States',
      address: { city: 'New York', state: 'New York', country: 'United States' },
    }),
    { label: 'New York, United States', value: 'New York, United States' },
  );
  assert.deepEqual(
    formatNominatimResult({ display_name: 'Some Place, Some City, Some Country' }),
    { label: 'Some Place, Some City, Some Country', value: 'Some Place, Some City, Some Country' },
  );
  assert.equal(formatNominatimResult(null), null);
  assert.equal(formatNominatimResult({}), null);
});

test('fetchLocationSuggestions queries Nominatim and deduplicates results', async () => {
  let requestedUrl = '';
  globalThis.fetch = async (input, init = {}) => {
    requestedUrl = String(input);
    assert.equal(init.headers.Accept, 'application/json');
    return new Response(JSON.stringify([
      {
        name: 'Banani',
        display_name: 'Banani, Dhaka, Bangladesh',
        address: { suburb: 'Banani', city: 'Dhaka', country: 'Bangladesh' },
      },
      {
        name: 'Banani',
        display_name: 'Banani, Dhaka, Bangladesh',
        address: { suburb: 'Banani', city: 'Dhaka', country: 'Bangladesh' },
      },
      {
        name: 'Gulshan',
        display_name: 'Gulshan, Dhaka, Bangladesh',
        address: { suburb: 'Gulshan', city: 'Dhaka', country: 'Bangladesh' },
      },
    ]), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const items = await fetchLocationSuggestions('Banani, Dhaka', { limit: 5 });
  assert.ok(requestedUrl.startsWith(`${NOMINATIM_SEARCH_ENDPOINT}?`));
  assert.match(requestedUrl, /q=Banani%2C%20Dhaka/);
  assert.match(requestedUrl, /limit=5/);
  assert.deepEqual(items.map((item) => item.label), ['Banani, Dhaka, Bangladesh', 'Gulshan, Dhaka, Bangladesh']);
});

test('fetchLocationSuggestions returns an empty list on HTTP failures', async () => {
  globalThis.fetch = async () => new Response('busy', { status: 503 });
  assert.deepEqual(await fetchLocationSuggestions('Dhaka'), []);
  assert.deepEqual(await fetchLocationSuggestions('D'), []);
});

test('mergeLocationSuggestions keeps local items first and drops redundant/prefix duplicates', () => {
  const merged = mergeLocationSuggestions(
    [{ label: 'Dhanmondi, Dhaka', value: 'Dhanmondi, Dhaka' }],
    [
      { label: 'Dhanmondi, Dhaka, Bangladesh', value: 'Dhanmondi, Dhaka, Bangladesh' },
      { label: 'Dhanmondi, Dhaka', value: 'Dhanmondi, Dhaka' },
      { label: 'Kalabagan, Dhaka, Bangladesh', value: 'Kalabagan, Dhaka, Bangladesh' },
    ],
    5,
  );
  assert.deepEqual(merged.map((item) => item.value), ['Dhanmondi, Dhaka', 'Kalabagan, Dhaka, Bangladesh']);
  assert.equal(mergeLocationSuggestions([], [{ label: 'A', value: 'A' }], 0).length, 0);
});
