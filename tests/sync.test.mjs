import test from 'node:test';
import assert from 'node:assert/strict';

const {
  fetchServerLeads,
  mapServerLead,
  normalizeServerUrl,
  serverLeadsEndpoint,
  SyncError,
} = await import('../src/lib/sync.js');
const { mergeLeads } = await import('../src/lib/utils.js');

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('normalizeServerUrl cleans base URLs and strips the API suffix', () => {
  assert.equal(normalizeServerUrl('http://localhost:8000'), 'http://localhost:8000');
  assert.equal(normalizeServerUrl('http://localhost:8000/'), 'http://localhost:8000');
  assert.equal(normalizeServerUrl('localhost:8000'), 'http://localhost:8000');
  assert.equal(normalizeServerUrl('http://localhost:8000/api/leads'), 'http://localhost:8000');
  assert.equal(normalizeServerUrl('https://leads.example.com/api/'), 'https://leads.example.com');
  assert.equal(normalizeServerUrl('https://leads.example.com/app/'), 'https://leads.example.com/app');
  assert.equal(normalizeServerUrl('leads.example.com'), 'https://leads.example.com');
  assert.equal(normalizeServerUrl(''), '');
  assert.equal(normalizeServerUrl('ftp://example.com'), '');
  assert.equal(serverLeadsEndpoint('localhost:8000'), 'http://localhost:8000/api/leads');
  assert.equal(serverLeadsEndpoint('nonsense'), '');
});

test('mapServerLead converts the Laravel payload into a normalized lead', () => {
  const lead = mapServerLead({
    id: 'ChIJ123SYNC',
    placeId: 'ChIJ123SYNC',
    name: '  Dhanmondi Coffee House ',
    category: 'Coffee Shop',
    phone: '+880 1711-000001',
    website: 'https://coffee.example.com/',
    emails: ['hello@coffee.example.com', 'info@coffee.example.com'],
    socials: { facebook: 'https://facebook.com/coffee' },
    rating: 4.6,
    reviews: 128,
    description: 'Specialty coffee shop.',
    address: 'House 12, Road 5, Dhanmondi',
    googleMapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJ123SYNC',
    logoUrl: 'https://coffee.example.com/logo.png',
    latitude: 23.7461,
    longitude: 90.3742,
    businessStatus: 'OPERATIONAL',
    source: 'google_maps',
    searchCategory: 'coffee shops',
    searchLocation: 'Dhanmondi, Dhaka',
    collectedAt: '2026-12-20T10:15:00+06:00',
  });

  assert.equal(lead.id, 'ChIJ123SYNC');
  assert.equal(lead.name, 'Dhanmondi Coffee House');
  assert.equal(lead.phone, '+880 1711-000001');
  assert.equal(lead.website, 'https://coffee.example.com/');
  assert.deepEqual(lead.emails, ['hello@coffee.example.com', 'info@coffee.example.com']);
  assert.equal(lead.socials.facebook, 'https://facebook.com/coffee');
  assert.equal(lead.rating, 4.6);
  assert.equal(lead.reviews, 128);
  assert.equal(lead.latitude, 23.7461);
  assert.equal(lead.searchCategory, 'coffee shops');
  assert.equal(lead.searchLocation, 'Dhanmondi, Dhaka');
  assert.equal(lead.collectedAt, '2026-12-20T10:15:00+06:00');

  const manual = mapServerLead({
    name: 'Banani Fitness Club',
    phone: '+880 1911-000003',
    address: 'Road 27, Banani, Dhaka 1213',
  });
  assert.equal(manual.placeId, '');
  assert.equal(manual.id, 'nab:banani fitness club|8801911000003|road 27, banani, dhaka 1213');

  assert.equal(mapServerLead(null), null);
  assert.equal(mapServerLead({ category: 'Empty' }), null);
});

test('fetchServerLeads calls /api/leads with the bearer token and maps the response', async () => {
  const calls = [];
  const leads = await fetchServerLeads({
    serverUrl: 'localhost:8000/api/leads',
    token: ' secret-token ',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({
        count: 2,
        leads: [
          { id: 'ChIJ1', name: 'Coffee House', placeId: 'ChIJ1', emails: ['a@b.com'] },
          { id: 'nab:x|1|y', name: 'Fitness Club', phone: '1', address: 'y' },
          { name: '' },
        ],
      });
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://localhost:8000/api/leads');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret-token');
  assert.equal(calls[0].init.headers.Accept, 'application/json');
  assert.equal(leads.length, 2);
  assert.equal(leads[0].name, 'Coffee House');
  assert.deepEqual(leads[0].emails, ['a@b.com']);
  assert.equal(leads[1].id, 'nab:x|1|y');
});

test('fetchServerLeads validates input and reports server errors clearly', async () => {
  await assert.rejects(
    () => fetchServerLeads({ serverUrl: '', token: 'x', fetchImpl: async () => jsonResponse({}) }),
    (error) => error instanceof SyncError && error.code === 'invalid_url',
  );

  await assert.rejects(
    () => fetchServerLeads({ serverUrl: 'http://localhost:8000', token: '', fetchImpl: async () => jsonResponse({}) }),
    (error) => error instanceof SyncError && error.code === 'missing_token',
  );

  await assert.rejects(
    () => fetchServerLeads({
      serverUrl: 'http://localhost:8000',
      token: 'bad',
      fetchImpl: async () => jsonResponse({ message: 'Unauthorized' }, 401),
    }),
    (error) => error instanceof SyncError && error.code === 'unauthorized' && error.status === 401,
  );

  await assert.rejects(
    () => fetchServerLeads({
      serverUrl: 'http://localhost:8000',
      token: 'x',
      fetchImpl: async () => jsonResponse({ message: 'Missing' }, 404),
    }),
    (error) => error instanceof SyncError && error.code === 'not_found',
  );

  await assert.rejects(
    () => fetchServerLeads({
      serverUrl: 'http://localhost:8000',
      token: 'x',
      fetchImpl: async () => jsonResponse({ message: 'Oops' }, 500),
    }),
    (error) => error instanceof SyncError && error.code === 'http_error' && error.status === 500,
  );

  await assert.rejects(
    () => fetchServerLeads({
      serverUrl: 'http://localhost:8000',
      token: 'x',
      fetchImpl: async () => new Response('not json', { status: 200 }),
    }),
    (error) => error instanceof SyncError && error.code === 'invalid_response',
  );

  await assert.rejects(
    () => fetchServerLeads({
      serverUrl: 'http://localhost:8000',
      token: 'x',
      fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
    }),
    (error) => error instanceof SyncError && error.code === 'network_error',
  );
});

test('server leads merge together with locally collected leads', async () => {
  const serverLeads = await fetchServerLeads({
    serverUrl: 'http://localhost:8000',
    token: 'token',
    fetchImpl: async () => jsonResponse({
      leads: [
        { id: 'ChIJ1', placeId: 'ChIJ1', name: 'Coffee House', phone: '111', emails: ['server@coffee.com'] },
        { id: 'nab:new bakery|222|road 2', name: 'New Bakery', phone: '222', address: 'Road 2' },
      ],
    }),
  });

  const local = [
    { placeId: 'ChIJ1', name: 'Coffee House', phone: '111', website: 'https://local.example.com/', emails: ['local@coffee.com'] },
    { placeId: 'ChIJ9', name: 'Local Only Shop', phone: '999' },
  ];
  const { leads, added, updated } = mergeLeads(local, serverLeads);

  assert.equal(leads.length, 3);
  assert.equal(added, 1);
  assert.equal(updated, 1);
  const coffee = leads.find((lead) => lead.placeId === 'ChIJ1');
  assert.equal(coffee.website, 'https://local.example.com/');
  assert.deepEqual(coffee.emails, ['local@coffee.com']);
  assert.ok(leads.some((lead) => lead.name === 'Local Only Shop'));
  assert.ok(leads.some((lead) => lead.name === 'New Bakery'));
});
