import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';

globalThis.DOMParser = DOMParser;

const {
  applyEnrichmentToLead, chooseLogo, cleanDescription, enrichLeads, enrichWebsite, isPlatformHost,
} = await import('../src/lib/enrichment.js');
const { createLead } = await import('../src/lib/utils.js');

function htmlResponse(html, status = 200, contentType = 'text/html; charset=utf-8') {
  return new Response(html, { status, headers: { 'content-type': contentType } });
}

const realFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('cleanDescription normalizes and truncates long text', () => {
  assert.equal(cleanDescription('  "A   family restaurant serving fresh food."  '), '"A family restaurant serving fresh food."'.replace(/^"|"$/g, ''));
  assert.equal(cleanDescription('too short'), '');
  const long = cleanDescription('word '.repeat(200), 80);
  assert.ok(long.length <= 80);
  assert.ok(long.endsWith('…'));
});

test('isPlatformHost recognizes social and delivery platforms', () => {
  assert.equal(isPlatformHost('www.facebook.com'), true);
  assert.equal(isPlatformHost('m.youtube.com'), true);
  assert.equal(isPlatformHost('spiceroute.com'), false);
});

test('enrichWebsite fetches homepage + contact page and extracts public facts', async () => {
  const requested = [];
  const home = `<!doctype html><html><head>
    <title>Spice Route</title>
    <meta property="og:site_name" content="Spice Route">
    <script type="application/ld+json">{"@type":"Restaurant","name":"Spice Route","description":"Modern Bangladeshi kitchen serving coastal recipes in Dhaka.","logo":"https://spiceroute.com/logo.png","sameAs":["https://www.facebook.com/spiceroutebd"]}</script>
    </head><body>
      <header><img src="/assets/site-logo.png" class="site-logo" alt="Spice Route logo"></header>
      <p>General enquiries: info@spiceroute.com</p>
      <a href="/contact-us">Contact us</a>
      <a href="/about">About</a>
    </body></html>`;
  const contact = `<!doctype html><html><head><title>Contact</title><meta name="description" content="Call or email Spice Route for reservations and catering."></head>
    <body><p>Email hello@spiceroute.com or bookings@spiceroute.com</p><a href="https://www.instagram.com/spiceroute.bd">Instagram</a></body></html>`;

  globalThis.fetch = async (input) => {
    const url = String(input);
    requested.push(url);
    if (url === 'https://spiceroute.com/') return htmlResponse(home);
    if (url === 'https://spiceroute.com/contact-us') return htmlResponse(contact);
    return htmlResponse('missing', 404);
  };

  const result = await enrichWebsite('spiceroute.com', {
    validateImage: async (url) => url.includes('logo'),
  });
  assert.equal(result.status, 'ok');
  assert.equal(result.finalUrl, 'https://spiceroute.com/');
  assert.equal(result.pagesFetched, 2);
  assert.ok(requested.includes('https://spiceroute.com/contact-us'));
  assert.ok(requested.includes('https://spiceroute.com/about'), 'about page should be fetched as secondary page');
  assert.deepEqual(result.emails, ['bookings@spiceroute.com', 'hello@spiceroute.com', 'info@spiceroute.com']);
  assert.equal(result.logoUrl, 'https://spiceroute.com/logo.png');
  assert.equal(result.description, 'Modern Bangladeshi kitchen serving coastal recipes in Dhaka.');
  assert.equal(result.socials.facebook, 'https://www.facebook.com/spiceroutebd');
  assert.equal(result.socials.instagram, 'https://www.instagram.com/spiceroute.bd');
  assert.equal(result.error, '');
});

test('enrichWebsite chooses the first valid logo candidate and falls back to Google favicon service', async () => {
  const home = `<html><head><meta name="description" content="A neighbourhood bakery with fresh bread every morning."><link rel="apple-touch-icon" href="/touch.png"></head><body><img src="/logo.svg" class="logo" alt="logo"><p>hello@bakery.com</p></body></html>`;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://bakery.com/') return htmlResponse(home);
    return htmlResponse('missing', 404);
  };

  let result = await enrichWebsite('https://bakery.com/', { validateImage: async (url) => url.endsWith('touch.png') || url.endsWith('logo.svg') });
  assert.equal(result.logoUrl, 'https://bakery.com/logo.svg');

  result = await enrichWebsite('https://bakery.com/', { validateImage: async (url) => url.includes('google.com/s2/favicons') });
  assert.equal(result.logoUrl, 'https://www.google.com/s2/favicons?domain=bakery.com&sz=128');

  result = await enrichWebsite('https://bakery.com/', { validateImage: async () => false });
  assert.equal(result.logoUrl, '', 'a dead favicon fallback should not be stored as a logo');

  const noLogo = await chooseLogo([{ url: 'https://a.test/x.png' }], 'a.test', async () => false);
  assert.equal(noLogo, '');
  const fallbackOnly = await chooseLogo([{ url: 'https://a.test/x.png' }], 'a.test', async (url) => url.includes('google.com/s2/favicons'));
  assert.equal(fallbackOnly, 'https://www.google.com/s2/favicons?domain=a.test&sz=128');
});

test('enrichWebsite returns social_only for platform links without making requests', async () => {
  let called = 0;
  globalThis.fetch = async () => { called += 1; return htmlResponse('never'); };
  const result = await enrichWebsite('https://www.facebook.com/some-business');
  assert.equal(result.status, 'social_only');
  assert.equal(called, 0);
  assert.equal(result.logoUrl, '');
});

test('enrichWebsite reports blocked/unreachable sites and uses a favicon fallback', async () => {
  globalThis.fetch = async () => htmlResponse('<html>Forbidden</html>', 403);
  const result = await enrichWebsite('blockedsite.com');
  assert.equal(result.status, 'blocked');
  assert.equal(result.error, 'HTTP 403');
  assert.equal(result.logoUrl, 'https://www.google.com/s2/favicons?domain=blockedsite.com&sz=128');
  assert.deepEqual(result.emails, []);

  const none = await enrichWebsite('');
  assert.equal(none.status, 'no_website');
});

test('applyEnrichmentToLead keeps Google Maps data and adds website facts', () => {
  const lead = createLead({
    placeId: 'p1', name: 'Spice Route', website: 'https://spiceroute.com/', description: 'Google Maps editorial summary.', emails: [],
  });
  const enriched = applyEnrichmentToLead(lead, {
    status: 'ok', emails: ['info@spiceroute.com'], logoUrl: 'https://spiceroute.com/logo.png',
    description: 'Website meta description that should not overwrite Maps.', socials: { facebook: 'https://facebook.com/x' },
  }, { wantEmails: true, wantLogo: true, wantDescription: true });
  assert.equal(enriched.description, 'Google Maps editorial summary.');
  assert.deepEqual(enriched.emails, ['info@spiceroute.com']);
  assert.equal(enriched.logoUrl, 'https://spiceroute.com/logo.png');
  assert.equal(enriched.socials.facebook, 'https://facebook.com/x');
  assert.equal(enriched.enrichmentStatus, 'ok');
  assert.ok(enriched.enrichedAt);

  const mapsWithoutDescription = createLead({ placeId: 'p2', name: 'No Desc' });
  const updated = applyEnrichmentToLead(mapsWithoutDescription, {
    status: 'ok', emails: [], logoUrl: '', description: 'A great local shop for handmade gifts.', socials: {},
  });
  assert.equal(updated.description, 'A great local shop for handmade gifts.');
});

test('enrichLeads groups duplicate websites, skips already-enriched leads and reports progress', async () => {
  const homepage = (name, email) => `<html><head><meta name="description" content="${name} is a trusted local business serving customers with care and quality."><script type="application/ld+json">{"@type":"Organization","name":"${name}","logo":"https://${name.toLowerCase()}.com/logo.png"}</script></head><body><p>${email}</p></body></html>`;
  const requests = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url === 'https://site-a.com/') return htmlResponse(homepage('SiteA', 'info@site-a.com'));
    if (url === 'https://site-b.com/') return htmlResponse(homepage('SiteB', 'hello@site-b.com'));
    return htmlResponse('missing', 404);
  };

  const leads = [
    createLead({ placeId: 'a1', name: 'Site A One', website: 'https://site-a.com/' }),
    createLead({ placeId: 'a2', name: 'Site A Two', website: 'site-a.com' }),
    createLead({ placeId: 'b1', name: 'Site B', website: 'https://site-b.com/' }),
    createLead({ placeId: 'n1', name: 'No Website' }),
    createLead({ placeId: 'e1', name: 'Already Enriched', website: 'https://site-a.com/', enrichedAt: '2026-01-01T00:00:00.000Z', enrichmentStatus: 'ok' }),
  ];
  const updates = [];
  const progress = [];
  const summary = await enrichLeads(leads, {
    concurrency: 2,
    validateImage: async () => true,
    onLeadUpdate: (lead) => updates.push(lead.placeId),
    onProgress: (p) => progress.push(p),
  });

  assert.equal(summary.total, 3);
  assert.equal(summary.processed, 3);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.emailsFound, 3);
  assert.equal(summary.logosFound, 3);
  assert.equal(summary.descriptionsFound, 3);
  assert.deepEqual(updates.sort(), ['a1', 'a2', 'b1']);
  assert.equal(requests.filter((u) => u === 'https://site-a.com/').length, 1, 'duplicate website should only be fetched once');
  assert.equal(requests.filter((u) => u === 'https://site-b.com/').length, 1);
  assert.equal(progress.at(-1).done, 3);
  const updatedA1 = summary.updatedLeads.get('a1');
  assert.deepEqual(updatedA1.emails, ['info@site-a.com']);
  assert.equal(updatedA1.logoUrl, 'https://sitea.com/logo.png');
  assert.match(updatedA1.description, /trusted local business/);
});

test('enrichLeads honours AbortSignal and keeps partial results', async () => {
  const controller = new AbortController();
  globalThis.fetch = async (input, init) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 40);
      init?.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
    });
    return htmlResponse('<html><head><meta name="description" content="Some company description that is long enough."></head><body>info@slow.com</body></html>');
  };
  const leads = [
    createLead({ placeId: 's1', name: 'Slow One', website: 'https://slow.com' }),
    createLead({ placeId: 's2', name: 'Slow Two', website: 'https://slow.com' }),
  ];
  const promise = enrichLeads(leads, { signal: controller.signal, validateImage: async () => true });
  setTimeout(() => controller.abort(), 10);
  const summary = await promise;
  assert.equal(summary.cancelled, true);
  assert.equal(summary.processed, 0);
});
