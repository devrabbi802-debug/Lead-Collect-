import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';

globalThis.DOMParser = DOMParser;

const {
  classifySocialUrl, decodeCloudflareEmail, deobfuscateEmails, isValidEmail, parseHtmlDocument, parsePage, rankEmails,
} = await import('../src/lib/html-extract.js');

function cfEncode(email, key = 0x42) {
  let out = key.toString(16).padStart(2, '0');
  for (const ch of email) out += (ch.charCodeAt(0) ^ key).toString(16).padStart(2, '0');
  return out;
}

function fixtureHtml() {
  const cf = cfEncode('hello@spicegarden.com');
  return `<!doctype html>
<html>
<head>
  <title>Spice Garden — Authentic flavors in Dhanmondi</title>
  <base href="https://www.spicegarden.com/home/">
  <meta name="description" content="Spice Garden is a family restaurant in Dhanmondi serving Bengali and Mughlai dishes since 2012.">
  <meta property="og:site_name" content="Spice Garden">
  <meta property="og:image" content="/images/social-card.jpg">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "name": "Spice Garden", "url": "https://www.spicegarden.com" },
      { "@type": "Restaurant", "name": "Spice Garden", "description": "Family-run restaurant known for slow-cooked kacchi and fresh kebabs.",
        "logo": { "@type": "ImageObject", "url": "https://cdn.spicegarden.com/logo.png" },
        "sameAs": ["https://www.facebook.com/spicegardendhanmondi", "https://www.instagram.com/spicegarden.bd/"] }
    ]
  }
  </script>
</head>
<body>
  <header>
    <img src="/assets/brand-logo.png" class="site-logo" alt="Spice Garden logo" width="140" height="48">
    <img src="/assets/hero-banner.jpg" alt="Banner">
  </header>
  <main>
    <p>Write to us: info@spicegarden.com or sales@spicegarden.com.</p>
    <p>Support: support [at] spicegarden [dot] com</p>
    <p>Careers: jobs@spicegarden.com</p>
    <p>Junk: user@example.com, logo@2x.png, hero@3x.jpg, noreply@spicegarden.com</p>
    <a href="mailto:reservations@spicegarden.com?subject=Table">Reserve by email</a>
    <a href="mailto:hello@spicegarden.com">Email</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=https://spicegarden.com">Share on Facebook</a>
    <a href="https://www.facebook.com/spicegardendhanmondi?utm_source=site">Facebook</a>
    <a href="https://www.instagram.com/p/abc123/">Recent post</a>
    <a href="https://www.youtube.com/watch?v=abc">Watch</a>
    <a href="https://www.linkedin.com/company/spice-garden/about/">LinkedIn</a>
    <a href="/home/contact-us/?ref=footer#form">Contact us</a>
    <a href="/home/about">About us</a>
    <a href="https://external.example.org/contact">External contact</a>
    <a href="/privacy-policy">Privacy</a>
  </main>
  <span data-cfemail="${cf}"></span>
</body>
</html>`;
}

test('decodeCloudflareEmail and deobfuscateEmails work', () => {
  assert.equal(decodeCloudflareEmail(cfEncode('sales@mybiz.com')), 'sales@mybiz.com');
  assert.equal(decodeCloudflareEmail('zzzz'), '');
  assert.equal(deobfuscateEmails('info [at] mybiz [dot] com'), 'info@mybiz.com');
  assert.equal(deobfuscateEmails('info(at)mybiz(dot)com'), 'info@mybiz.com');
});

test('isValidEmail rejects files, placeholders and unusable addresses', () => {
  assert.equal(isValidEmail('info@spicegarden.com'), true);
  assert.equal(isValidEmail('first.last+sales@sub.mybiz.co.uk'), true);
  assert.equal(isValidEmail('user@example.com'), false);
  assert.equal(isValidEmail('logo@2x.png'), false);
  assert.equal(isValidEmail('noreply@spicegarden.com'), false);
  assert.equal(isValidEmail('careers@spicegarden.com'), false);
  assert.equal(isValidEmail('u003einfo@spicegarden.com'), false);
  assert.equal(isValidEmail('//tiktok.com/@metisse.bd'), false);
  assert.equal(isValidEmail('https://example.org/@user'), false);
  assert.equal(isValidEmail('first_last+tag@my-biz.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('a@b.c'), false);
});

test('rankEmails prioritizes same-domain role addresses and removes duplicates', () => {
  const ranked = rankEmails([
    'someone@gmail.com',
    'info@spicegarden.com',
    'INFO@spicegarden.com',
    'sales@otherbiz.com',
    'contact@spicegarden.com',
    'jobs@spicegarden.com',
    'noreply@spicegarden.com',
    'user@example.com',
  ], 'www.spicegarden.com');
  assert.deepEqual(ranked.slice(0, 3), ['contact@spicegarden.com', 'info@spicegarden.com', 'sales@otherbiz.com']);
  assert.ok(ranked.includes('someone@gmail.com'));
  assert.ok(!ranked.includes('jobs@spicegarden.com'));
  assert.ok(!ranked.includes('noreply@spicegarden.com'));
  assert.ok(!ranked.includes('user@example.com'));
});

test('parsePage extracts emails, description, logo candidates, socials and contact links', () => {
  const page = parsePage(fixtureHtml(), 'https://www.spicegarden.com/');
  assert.equal(page.siteName, 'Spice Garden');
  assert.match(page.title, /Spice Garden/);
  assert.equal(page.description, 'Family-run restaurant known for slow-cooked kacchi and fresh kebabs.');
  assert.equal(page.jsonLdDescription, 'Family-run restaurant known for slow-cooked kacchi and fresh kebabs.');

  assert.ok(page.emails.includes('info@spicegarden.com'));
  assert.ok(page.emails.includes('sales@spicegarden.com'));
  assert.ok(page.emails.includes('support@spicegarden.com'));
  assert.ok(page.emails.includes('reservations@spicegarden.com'));
  assert.ok(page.emails.includes('hello@spicegarden.com'));
  assert.ok(!page.emails.includes('jobs@spicegarden.com'));
  assert.ok(!page.emails.includes('noreply@spicegarden.com'));
  assert.ok(!page.emails.includes('user@example.com'));
  assert.ok(!page.emails.some((e) => /\.(png|jpg)$/.test(e)));

  const sources = page.logoCandidates.map((c) => c.source);
  assert.equal(page.logoCandidates[0].url, 'https://cdn.spicegarden.com/logo.png');
  assert.equal(sources[0], 'json-ld');
  assert.ok(page.logoCandidates.some((c) => c.source === 'logo-img' && c.url === 'https://www.spicegarden.com/assets/brand-logo.png'));
  assert.ok(page.logoCandidates.some((c) => c.source === 'apple-touch-icon' && c.url === 'https://www.spicegarden.com/apple-touch-icon.png'));
  // 192px icon should come before 32px icon
  const iconUrls = page.logoCandidates.filter((c) => c.source === 'icon').map((c) => c.url);
  assert.deepEqual(iconUrls, ['https://www.spicegarden.com/favicon-192.png', 'https://www.spicegarden.com/favicon-32.png']);
  assert.ok(page.logoCandidates.some((c) => c.source === 'og-image' && c.url === 'https://www.spicegarden.com/images/social-card.jpg'));
  assert.ok(page.logoCandidates.some((c) => c.source === 'favicon' && c.url === 'https://www.spicegarden.com/favicon.ico'));

  assert.equal(page.socials.facebook, 'https://www.facebook.com/spicegardendhanmondi');
  assert.equal(page.socials.instagram, 'https://www.instagram.com/spicegarden.bd');
  assert.equal(page.socials.linkedin, 'https://www.linkedin.com/company/spice-garden/about');
  assert.equal(page.socials.youtube, undefined);

  assert.equal(page.contactLinks[0].kind, 'contact');
  assert.equal(page.contactLinks[0].url, 'https://www.spicegarden.com/home/contact-us');
  assert.ok(page.contactLinks.some((l) => l.kind === 'about' && l.url === 'https://www.spicegarden.com/home/about'));
  assert.ok(!page.contactLinks.some((l) => l.url.includes('external.example.org')));
  assert.ok(!page.contactLinks.some((l) => l.url.includes('privacy')));
});

test('parsePage falls back to meta description when JSON-LD has no organization description', () => {
  const html = `<html><head><title>Small Shop</title><meta name="description" content="A small neighbourhood shop selling handmade gifts and stationery."><meta property="og:description" content="OG fallback"></head><body><p>Contact: shop@smallshop.net</p></body></html>`;
  const page = parsePage(html, 'https://smallshop.net/');
  assert.equal(page.description, 'A small neighbourhood shop selling handmade gifts and stationery.');
  assert.deepEqual(page.emails, ['shop@smallshop.net']);
  assert.deepEqual(page.logoCandidates.map((c) => c.source), ['favicon']);
  assert.equal(page.logoCandidates[0].url, 'https://smallshop.net/favicon.ico');
});

test('parseHtmlDocument strips inline event handlers from parsed markup', () => {
  const doc = parseHtmlDocument('<html><body onload="boot()"><img src="/logo.png" onerror="fallback()" alt="Logo"><a href="/one" onclick="track()">One</a></body></html>');
  assert.equal(doc.querySelector('body').getAttribute('onload'), null);
  assert.equal(doc.querySelector('img').getAttribute('onerror'), null);
  assert.equal(doc.querySelector('img').getAttribute('alt'), 'Logo');
  assert.equal(doc.querySelector('a').getAttribute('onclick'), null);
  assert.equal(doc.querySelector('a').getAttribute('href'), '/one');
});

test('classifySocialUrl filters share links and normalizes tracking', () => {
  assert.equal(classifySocialUrl('https://www.facebook.com/sharer/sharer.php?u=x'), null);
  assert.equal(classifySocialUrl('https://twitter.com/intent/tweet?text=hi'), null);
  assert.equal(classifySocialUrl('https://www.instagram.com/p/abc/'), null);
  assert.equal(classifySocialUrl('https://youtu.be/abc'), null);
  assert.equal(classifySocialUrl('https://www.facebook.com/my.biz?utm_source=x&mibextid=123').url, 'https://www.facebook.com/my.biz');
  assert.equal(classifySocialUrl('https://x.com/my_biz/').url, 'https://x.com/my_biz');
  assert.equal(classifySocialUrl('https://www.linkedin.com/company/acme/').platform, 'linkedin');
});
