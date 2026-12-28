import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapsLink, buildSearchQuery, clamp, cleanText, createLead, displayDomain, getRegistrableDomain,
  leadDedupeKey, mapsSearchUrl, mergeLeads, normalizeWebsiteUrl, parseMapsPlaceId, sanitizeFilename,
} from '../src/lib/utils.js';

test('cleanText strips Maps icon glyphs and collapses whitespace', () => {
  assert.equal(cleanText('\uE0C8\n  Phone:\u00A0 01730-944216 \u200B'), 'Phone: 01730-944216');
});

test('normalizeWebsiteUrl handles bare, protocol-relative and invalid URLs', () => {
  assert.equal(normalizeWebsiteUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeWebsiteUrl('//example.com/path'), 'https://example.com/path');
  assert.equal(normalizeWebsiteUrl('http://example.com'), 'http://example.com/');
  assert.equal(normalizeWebsiteUrl('javascript:alert(1)'), '');
  assert.equal(normalizeWebsiteUrl('not a url'), '');
  assert.equal(normalizeWebsiteUrl(''), '');
});

test('registrable domain understands common multi-part suffixes', () => {
  assert.equal(getRegistrableDomain('www.shop.example.com.bd'), 'example.com.bd');
  assert.equal(getRegistrableDomain('sales.mybiz.co.uk'), 'mybiz.co.uk');
  assert.equal(getRegistrableDomain('sub.example.com'), 'example.com');
  assert.equal(displayDomain('https://www.yumchadistrict.com/menu'), 'yumchadistrict.com');
});

test('parseMapsPlaceId extracts feature ids and place ids', () => {
  const href = 'https://www.google.com/maps/place/Ozz+Cafe/data=!4m10!1s0x3755bf50215d2885:0x73b4574a678e2e65!8m2!3d23.75!4d90.36?hl=en';
  assert.equal(parseMapsPlaceId(href), '0x3755bf50215d2885:0x73b4574a678e2e65');
  assert.equal(parseMapsPlaceId('https://www.google.com/maps/place/?q=place_id:ChIJabc123'), 'ChIJabc123');
  assert.equal(parseMapsPlaceId('https://www.google.com/maps/place/?q=place_id:0x864c3cee7dc3276d:0x5f17d87550a5bec1'), '0x864c3cee7dc3276d:0x5f17d87550a5bec1');
  assert.equal(buildMapsLink('ChIJabc123'), 'https://www.google.com/maps/place/?q=place_id:ChIJabc123');
  assert.equal(buildMapsLink('0x864c3cee7dc3276d:0x5f17d87550a5bec1'), 'https://www.google.com/maps?cid=6852183356443311809');
});

test('createLead converts legacy feature-id Maps links to working CID links', () => {
  const lead = createLead({
    placeId: '0x864c3cee7dc3276d:0x5f17d87550a5bec1',
    name: 'Legacy Lead',
    googleMapsUrl: 'https://www.google.com/maps/place/?q=place_id:0x864c3cee7dc3276d:0x5f17d87550a5bec1',
  });
  assert.equal(lead.googleMapsUrl, 'https://www.google.com/maps?cid=6852183356443311809');
});

test('search URL and query build correctly', () => {
  assert.equal(buildSearchQuery('restaurants', 'Dhanmondi, Dhaka'), 'restaurants in Dhanmondi, Dhaka');
  assert.equal(mapsSearchUrl('coffee shops', 'Gulani 2'), 'https://www.google.com/maps/search/coffee%20shops%20in%20Gulani%202?hl=en');
});

test('createLead normalizes every field and preserves enrichment fields', () => {
  const lead = createLead({
    placeId: '0x1:0x2',
    name: '  Ozz   Cafe ',
    website: 'ozzcafe.com',
    emails: ['INFO@ozzcafe.com', 'info@ozzcafe.com'],
    socials: { facebook: 'https://facebook.com/ozz', bogus: 'javascript:alert(1)' },
    rating: '4.4', reviews: '1,234', description: '  A   nice cafe ',
  }, { source: 'Google Maps', searchCategory: 'cafes', searchLocation: 'Dhaka' });
  assert.equal(lead.name, 'Ozz Cafe');
  assert.equal(lead.website, 'https://ozzcafe.com/');
  assert.deepEqual(lead.emails, ['info@ozzcafe.com']);
  assert.deepEqual(lead.socials, { facebook: 'https://facebook.com/ozz' });
  assert.equal(lead.rating, 4.4);
  assert.equal(lead.reviews, 1234);
  assert.equal(lead.description, 'A nice cafe');
  assert.equal(lead.source, 'Google Maps');
  assert.equal(lead.searchCategory, 'cafes');
  assert.equal(lead.id, '0x1:0x2');
});

test('mergeLeads deduplicates, adds new leads and keeps enrichment on existing rows', () => {
  const existing = [createLead({ placeId: 'p1', name: 'Alpha', website: 'alpha.com', emails: ['hi@alpha.com'], enrichedAt: '2026-01-01T00:00:00.000Z', enrichmentStatus: 'ok' })];
  const incoming = [
    createLead({ placeId: 'p1', name: 'Alpha', phone: '01700000000', website: 'https://alpha.com/', emails: [] }),
    createLead({ placeId: 'p2', name: 'Beta', phone: '01800000000' }),
    createLead({ name: 'Gamma', address: 'Road 1', phone: '01900000000' }),
    createLead({ name: 'Gamma', address: 'Road 1', phone: '01900000000' }),
  ];
  const merged = mergeLeads(existing, incoming);
  assert.equal(merged.added, 2);
  assert.equal(merged.leads.length, 3);
  const alpha = merged.leads.find((l) => l.placeId === 'p1');
  assert.equal(alpha.phone, '01700000000');
  assert.deepEqual(alpha.emails, ['hi@alpha.com']);
  assert.equal(alpha.enrichedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(leadDedupeKey(merged.leads.find((l) => l.name === 'Gamma')), 'nab:gamma|01900000000|road 1');
});

test('clamp and sanitizeFilename behave safely', () => {
  assert.equal(clamp('120', 1, 120), 120);
  assert.equal(clamp('999', 1, 120), 120);
  assert.equal(clamp('abc', 1, 120), 1);
  assert.equal(sanitizeFilename('My Café / Leads?? 2026'), 'My-Cafe-Leads-2026');
  assert.equal(sanitizeFilename('///'), 'maplead-export');
});
