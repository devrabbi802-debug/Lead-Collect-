// HTML parsing helpers for website enrichment (emails, logo, description, socials, contact pages).
// Uses the standard DOMParser, which is available in browsers and in Node tests (via linkedom).

import { bareHostname, cleanText, getRegistrableDomain, getHostname, isHttpUrl } from './utils.js';

// Practical email pattern: letters, digits and . _ % + - in the local part. Deliberately excludes
// URL punctuation such as "/" so strings like "//tiktok.com/@handle" are never misread as emails.
const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/gi;

const BAD_EMAIL_TLDS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif', 'tif', 'tiff',
  'css', 'js', 'mjs', 'cjs', 'json', 'xml', 'html', 'htm', 'php', 'asp', 'aspx', 'jsp',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', 'rar', 'gz', 'tar', '7z',
  'mp3', 'mp4', 'wav', 'ogg', 'avi', 'mov', 'webm', 'woff', 'woff2', 'ttf', 'eot', 'otf', 'map', 'min', 'bundle',
]);

const BAD_EMAIL_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'domain.com', 'yourdomain.com', 'your-domain.com',
  'email.com', 'test.com', 'testing.com', 'site.com', 'website.com', 'company.com', 'mydomain.com',
  'sentry.io', 'sentry.wixpress.com', 'sentry-next.wixpress.com', 'wixpress.com', 'googleapis.com',
  'gstatic.com', 'w3.org', 'schema.org', 'sentry.dev',
]);

const GENERIC_LOCAL_RE = /^(info|contact|hello|sales|support|office|admin|enquir(?:y|ies)|inquir(?:y|ies)|business|marketing|team|hi|mail|reception|customercare|customer\.?service|help|connect|partners?(?:hip)?s?|reservations?|bookings?|orders?)([._+-].*)?$/i;
const LOW_PRIORITY_LOCAL_RE = /^(billing|accounts?|press|media|newsletter|feedback|complaints?)([._+-].*)?$/i;
const EXCLUDED_LOCAL_RE = /^(careers?|jobs?|hr|privacy|legal|webmaster|hostmaster|unsubscribe|abuse|postmaster|mailer-daemon|no-?reply|do-?not-?reply|donotreply|root|nobody|null)([+._-].*)?$/i;

const FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.co.in', 'ymail.com', 'rocketmail.com',
  'hotmail.com', 'outlook.com', 'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com',
  'protonmail.com', 'proton.me', 'pm.me', 'mail.com', 'gmx.com', 'gmx.net', 'zoho.com', 'yandex.com', 'yandex.ru',
]);

const CONTACT_KW_RE = /(contact|get[-_ ]?in[-_ ]?touch|reach[-_ ]?us|যোগাযোগ|kontakt|contacto|contactez|fale[-_ ]?conosco|kapcsolat|liên[-_ ]?hệ)/i;
const ABOUT_KW_RE = /(about|our[-_ ]?story|who[-_ ]?we[-_ ]?are|our[-_ ]?company|our[-_ ]?team|company|সম্পর্কে|আমাদের|über[-_ ]?uns|nosotros|quienes[-_ ]?somos|à[-_ ]?propos)/i;
const SKIP_LINK_RE = /(privacy|terms|conditions|cookie|login|signin|sign-in|signup|sign-up|register|cart|checkout|account|wishlist|wp-json|\/feed\/?|sitemap|xmlrpc|javascript:|mailto:|tel:)/i;
const FILE_EXT_RE = /\.(?:pdf|jpe?g|png|gif|webp|svg|ico|zip|rar|docx?|xlsx?|pptx?|mp[34]|avi|mov|css|js|xml)(?:$|[?#])/i;
const SOCIAL_HOSTS = ['facebook.com', 'instagram.com', 'linkedin.com', 'twitter.com', 'x.com', 'youtube.com', 'tiktok.com'];

const TAG_WITH_ATTRS_RE = /<[a-zA-Z][a-zA-Z0-9:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/g;
const INLINE_HANDLER_ATTR_RE = /\s+on[a-z]{3,}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi;

// Chrome falsely reports CSP violations for on* attributes in DOMParser documents on some versions.
function stripInlineHandlers(html) {
  return html.replace(TAG_WITH_ATTRS_RE, (tag) => tag.replace(INLINE_HANDLER_ATTR_RE, ''));
}

export function parseHtmlDocument(html) {
  const Parser = globalThis.DOMParser;
  if (!Parser) throw new Error('DOMParser is not available in this environment');
  return new Parser().parseFromString(stripInlineHandlers(String(html || '')), 'text/html');
}

function safeDecodeUri(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Decode Cloudflare's data-cfemail hex obfuscation. */
export function decodeCloudflareEmail(hex) {
  const value = String(hex || '').trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(value) || value.length < 4 || value.length % 2 !== 0) return '';
  const key = parseInt(value.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < value.length; i += 2) {
    out += String.fromCharCode(parseInt(value.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

export function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(Number(dec)); } catch { return ''; }
    })
    .replace(/&commat;/gi, '@')
    .replace(/&period;/gi, '.')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');
}

export function deobfuscateEmails(text) {
  return String(text || '')
    .replace(/\s*[[({]\s*(?:at|@)\s*[\])}]\s*/gi, '@')
    .replace(/\s*[[({]\s*dot\s*[\])}]\s*/gi, '.');
}

export function isValidEmail(email) {
  const value = String(email || '').trim().toLowerCase().replace(/^mailto:/, '').replace(/[.,;:]+$/, '');
  if (value.length < 6 || value.length > 100) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain || domain.length > 253) return false;
  if (!/^[a-z0-9._%+-]+$/.test(local)) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) return false;
  const tld = domain.split('.').pop();
  if (!tld || tld.length < 2 || /^\d+$/.test(tld) || BAD_EMAIL_TLDS.has(tld)) return false;
  if (BAD_EMAIL_DOMAINS.has(domain)) return false;
  for (const bad of BAD_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${bad}`)) return false;
  }
  // Common leftovers from escaped JSON, hex hashes and bundled library strings.
  if (/^u00[0-9a-f]{2}/i.test(local)) return false;
  if (/^[0-9a-f]{20,}$/i.test(local)) return false;
  if (EXCLUDED_LOCAL_RE.test(local)) return false;
  if (local.length > 40 && !/[._-]/.test(local)) return false;
  if (domain.endsWith('.local') || domain.endsWith('.internal') || domain.endsWith('.invalid')) return false;
  return true;
}

/** Validate, rank and de-duplicate email candidates. Same-domain and role addresses come first. */
export function rankEmails(candidates, siteHost = '', limit = 8) {
  const siteBase = getRegistrableDomain(siteHost) || getRegistrableDomain(getHostname(siteHost));
  const unique = new Map();
  for (const raw of candidates || []) {
    const value = String(raw || '').trim().toLowerCase().replace(/^mailto:/, '').replace(/[.,;:]+$/, '');
    if (!isValidEmail(value) || unique.has(value)) continue;
    const [local, domain] = value.split('@');
    const domainBase = getRegistrableDomain(domain);
    let score = 0;
    if (siteBase && domainBase && (domainBase === siteBase || domain === siteBase || domain.endsWith(`.${siteBase}`))) score += 100;
    else if (FREE_MAIL_DOMAINS.has(domain)) score += 40;
    else score += 50;
    if (GENERIC_LOCAL_RE.test(local)) score += 20;
    if (LOW_PRIORITY_LOCAL_RE.test(local)) score -= 35;
    if (local.includes('+')) score -= 5;
    unique.set(value, { value, score });
  }
  return [...unique.values()]
    .sort((a, b) => b.score - a.score || a.value.localeCompare(b.value))
    .slice(0, limit)
    .map((entry) => entry.value);
}

function collectEmailsFromDoc(html, doc) {
  const found = new Set();
  const add = (value) => {
    String(value || '').split(/[;,]/).forEach((part) => {
      const email = part.trim().toLowerCase();
      if (email && isValidEmail(email)) found.add(email);
    });
  };

  const normalizedHtml = String(html || '')
    .replace(/\\u0040/gi, '@')
    .replace(/\\u002e/gi, '.');
  const decodedHtml = decodeHtmlEntities(normalizedHtml);

  for (const match of decodedHtml.matchAll(EMAIL_RE)) add(match[0].replace(/[.,;:]+$/, ''));

  for (const el of doc.querySelectorAll('a[href^="mailto:"], a[href^="MAILTO:"]')) {
    const href = el.getAttribute('href') || '';
    const addr = safeDecodeUri(href.replace(/^mailto:/i, '').split('?')[0]).replace(/\+/g, ' ');
    add(addr);
  }

  for (const el of doc.querySelectorAll('[data-cfemail]')) {
    const decoded = decodeCloudflareEmail(el.getAttribute('data-cfemail'));
    if (decoded) add(decoded);
  }
  for (const match of normalizedHtml.matchAll(/data-cfemail=["']?([0-9a-f]{8,})["']?/gi)) {
    const decoded = decodeCloudflareEmail(match[1]);
    if (decoded) add(decoded);
  }

  // Tag-stripped text keeps element boundaries as spaces. Concatenating textContent directly
  // can glue an email to the next link label (e.g. "info@site.comInstagram") and create false addresses.
  const visibleText = decodeHtmlEntities(
    String(html || '')
      .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
  if (visibleText) {
    for (const match of deobfuscateEmails(visibleText).matchAll(EMAIL_RE)) add(match[0].replace(/[.,;:]+$/, ''));
  }

  return [...found];
}

function parseJsonLdScripts(doc) {
  const nodes = [];
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    let text = (script.textContent || '').trim();
    if (!text) continue;
    text = text.replace(/^<!--/, '').replace(/-->$/, '').replace(/^\/\*<!\[CDATA\[\*\//, '').replace(/\/\*\]\]>\*\/$/, '').trim();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Some sites wrap JSON-LD with stray markup or trailing semicolons.
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try { parsed = JSON.parse(text.slice(start, end + 1)); } catch { parsed = null; }
      }
    }
    if (parsed) flattenJsonLd(parsed, nodes);
  }
  return nodes;
}

function flattenJsonLd(value, out) {
  if (Array.isArray(value)) {
    value.forEach((item) => flattenJsonLd(item, out));
    return;
  }
  if (!value || typeof value !== 'object') return;
  out.push(value);
  if (value['@graph']) flattenJsonLd(value['@graph'], out);
}

function nodeTypes(node) {
  const raw = node?.['@type'];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter(Boolean).map((t) => String(t).toLowerCase());
}

function isOrganizationLike(node) {
  if (!node || typeof node !== 'object') return false;
  const types = nodeTypes(node);
  if (types.some((t) => /(organization|localbusiness|business|store|restaurant|cafe|hotel|agency|corporation|company|shop|salon|clinic|hospital|school|college|university|institute|firm|studio|contractor|automotive|bank|church|ngo|service|wholesale|distributor|manufacturer)/.test(t))) return true;
  return Boolean(node.logo && (node.name || node.url));
}

function resolveAbsoluteUrl(value, baseUrl) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, baseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function readJsonLdImages(value) {
  const out = [];
  const visit = (item) => {
    if (!item) return;
    if (typeof item === 'string') {
      out.push(item);
    } else if (Array.isArray(item)) {
      item.forEach(visit);
    } else if (typeof item === 'object') {
      if (typeof item.url === 'string') out.push(item.url);
      else if (typeof item.contentUrl === 'string') out.push(item.contentUrl);
      else if (typeof item['@id'] === 'string' && /^https?:\/\//i.test(item['@id'])) out.push(item['@id']);
    }
  };
  visit(value);
  return out;
}

function metaContent(doc, selectors) {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const content = cleanText(el?.getAttribute('content') || '');
    if (content) return content;
  }
  return '';
}

function isPlaceholderImage(src) {
  return !src || /^(data:|blob:)/i.test(src) || /(spacer|blank\.gif|pixel\.gif|cleardot|lazy\.png|placeholder|transparent\.png)/i.test(src);
}

function getImgSource(img, baseUrl) {
  const attrs = ['src', 'data-src', 'data-lazy-src', 'data-original', 'data-url'];
  for (const attr of attrs) {
    const value = img.getAttribute(attr);
    if (value && !isPlaceholderImage(value)) {
      const resolved = resolveAbsoluteUrl(value, baseUrl);
      if (resolved) return resolved;
    }
  }
  const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
  if (srcset) {
    const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
    if (first && !isPlaceholderImage(first)) return resolveAbsoluteUrl(first, baseUrl);
  }
  return '';
}

function isInHeaderContext(el) {
  let node = el;
  for (let depth = 0; node && depth < 7; depth += 1) {
    const tag = String(node.tagName || '').toLowerCase();
    const cls = `${node.getAttribute?.('class') || ''} ${node.getAttribute?.('id') || ''}`;
    if (tag === 'header' || tag === 'nav' || /(header|navbar|nav-bar|topbar|top-bar|masthead|brand|logo)/i.test(cls)) return true;
    node = node.parentElement;
  }
  return false;
}

function collectLogoMeta(doc, jsonLdNodes, baseUrl) {
  const candidates = [];
  const seen = new Set();
  const add = (value, source) => {
    const url = resolveAbsoluteUrl(value, baseUrl);
    if (!url || seen.has(url)) return;
    if (/(gravatar|avatar|sprite|placeholder|spacer|pixel\.gif|blank\.gif)/i.test(url)) return;
    seen.add(url);
    candidates.push({ url, source });
  };

  for (const node of jsonLdNodes) {
    if (node.logo) readJsonLdImages(node.logo).forEach((value) => add(value, 'json-ld'));
  }

  const logoImgs = [];
  const headerImgs = [];
  for (const img of doc.querySelectorAll('img')) {
    const src = getImgSource(img, baseUrl);
    if (!src) continue;
    const rawAttrs = ['class', 'id', 'alt', 'itemprop', 'src', 'data-src', 'data-lazy-src']
      .map((a) => img.getAttribute(a) || '')
      .join(' ');
    const strong = /(^|[^a-z])(logo|site-logo|custom-logo|brand-logo|logo-img|logo-image|company-logo|main-logo)([^a-z]|$)/i.test(rawAttrs);
    const width = Number(img.getAttribute('width') || 0);
    const height = Number(img.getAttribute('height') || 0);
    if (width && height && Math.max(width, height) < 32) continue;
    const header = isInHeaderContext(img);
    if (strong) {
      logoImgs.push({ url: src, score: (header ? 4 : 0) + (/(logo|brand)/i.test(rawAttrs) ? 2 : 0) });
    } else if (header) {
      headerImgs.push({ url: src, score: header ? 1 : 0 });
    }
  }
  logoImgs.sort((a, b) => b.score - a.score).forEach((item) => add(item.url, 'logo-img'));

  const appleIcons = [];
  const icons = [];
  for (const link of doc.querySelectorAll('link[href]')) {
    const rel = (link.getAttribute('rel') || '').toLowerCase();
    const href = link.getAttribute('href') || '';
    if (rel.includes('apple-touch-icon')) appleIcons.push(href);
    else if (rel.split(/\s+/).includes('icon') || rel.includes('shortcut icon')) {
      const sizes = (link.getAttribute('sizes') || '').toLowerCase();
      let sizeScore = 0;
      for (const token of sizes.split(/\s+/)) {
        const match = token.match(/^(\d+)x(\d+)$/);
        if (match) sizeScore = Math.max(sizeScore, Math.min(Number(match[1]), Number(match[2])));
      }
      if (sizes === 'any' || /svg/.test(link.getAttribute('type') || '')) sizeScore = Math.max(sizeScore, 256);
      icons.push({ href, score: sizeScore });
    }
  }
  appleIcons.forEach((href) => add(href, 'apple-touch-icon'));
  icons.sort((a, b) => b.score - a.score).forEach((item) => add(item.href, 'icon'));

  headerImgs.slice(0, 2).forEach((item) => add(item.url, 'header-img'));

  const ogImage = metaContent(doc, ['meta[property="og:image:secure_url"]', 'meta[property="og:image"]', 'meta[name="og:image"]']);
  if (ogImage) add(ogImage, 'og-image');
  const twitterImage = metaContent(doc, ['meta[name="twitter:image"]', 'meta[property="twitter:image"]', 'meta[name="twitter:image:src"]']);
  if (twitterImage) add(twitterImage, 'twitter-image');

  add('/favicon.ico', 'favicon');
  return candidates;
}

function cleanSocialUrl(url) {
  const u = new URL(url.href);
  u.hash = '';
  for (const key of [...u.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|ref|ref_src|ref_url|mibextid|igsh|igshid|s|t|si|feature|share|__)/i.test(key)) u.searchParams.delete(key);
  }
  let path = u.pathname.replace(/\/+$/, '');
  if (!path) path = '/';
  return `${u.protocol}//${u.host}${path}${u.search}`;
}

/** Return {platform, url} for a public profile URL, or null for share widgets and non-social links. */
export function classifySocialUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = bareHostname(u.hostname);
  const path = u.pathname.toLowerCase();
  const pathNoSlash = path.replace(/^\/+|\/+$/g, '');
  let platform = '';
  if (host === 'facebook.com' || host.endsWith('.facebook.com')) {
    platform = 'facebook';
    if (/^\/(sharer|share|dialog|plugins|tr|login|login\.php|help|policies|groups|events|watch|hashtag|search)/.test(path)) return null;
    if (u.searchParams.has('u') || u.searchParams.has('href')) return null;
  } else if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    platform = 'instagram';
    if (/^\/(p|reel|reels|explore|stories|direct|accounts|tv)\b/.test(path)) return null;
  } else if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    platform = 'linkedin';
    if (/^\/(sharearticle|sharing|share|feed|login|signup|jobs|groups|posts|pulse|newsletter)/.test(path)) return null;
  } else if (host === 'twitter.com' || host === 'x.com' || host.endsWith('.twitter.com')) {
    platform = 'twitter';
    if (/^\/(intent|share|home|search|hashtag|i\/|login|signup|explore|settings|messages|notifications)/.test(path)) return null;
    if (host === 'x.com') {
      // Normalize x.com profile links to twitter.com for consistent output.
    }
  } else if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
    platform = 'youtube';
    if (host === 'youtu.be' || /^\/(embed|watch|shorts|results|feed|playlist|attribution_link)/.test(path)) return null;
  } else if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    platform = 'tiktok';
    if (/^\/(video|tag|discover|music|live|share|embed)/.test(path) || host.startsWith('vm.')) return null;
  } else {
    return null;
  }
  if (!pathNoSlash) return null;
  return { platform, url: cleanSocialUrl(u) };
}

function collectSocials(doc, jsonLdNodes, baseUrl) {
  const socials = {};
  const consider = (rawUrl) => {
    let url = rawUrl;
    if (!/^https?:\/\//i.test(url)) url = resolveAbsoluteUrl(url, baseUrl);
    if (!url) return;
    const found = classifySocialUrl(url);
    if (found && !socials[found.platform]) socials[found.platform] = found.url;
  };
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    const lower = href.toLowerCase();
    if (lower.startsWith('mailto:') || lower.startsWith('tel:') || lower.startsWith('javascript:')) continue;
    if (!SOCIAL_HOSTS.some((host) => lower.includes(host))) continue;
    consider(href);
  }
  for (const node of jsonLdNodes) {
    const sameAs = Array.isArray(node.sameAs) ? node.sameAs : (node.sameAs ? [node.sameAs] : []);
    for (const item of sameAs) {
      if (typeof item === 'string') consider(item);
    }
  }
  return socials;
}

function collectContactLinks(doc, baseUrl) {
  const baseHost = getHostname(baseUrl);
  const baseDomain = getRegistrableDomain(baseHost);
  if (!baseDomain) return [];
  const links = new Map();
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript|sms|whatsapp):/i.test(href)) continue;
    let url;
    try {
      url = new URL(href, baseUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const linkHost = bareHostname(url.hostname);
    if (getRegistrableDomain(linkHost) !== baseDomain) continue;
    if (SOCIAL_HOSTS.some((host) => linkHost === host || linkHost.endsWith(`.${host}`))) continue;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|ref_|fbclid|gclid|mc_|_ga)/i.test(key)) url.searchParams.delete(key);
    }
    const cleanPath = url.pathname.replace(/\/+$/, '') || '/';
    const cleanHref = `${url.origin}${cleanPath}${url.search}`;
    if (cleanHref === baseUrl.replace(/\/+$/, '') || cleanHref === baseUrl) continue;
    if (SKIP_LINK_RE.test(url.pathname) || FILE_EXT_RE.test(url.pathname)) continue;
    const text = cleanText(`${a.textContent || ''} ${a.getAttribute('aria-label') || ''} ${a.getAttribute('title') || ''}`);
    const haystack = `${url.pathname} ${text}`;
    let kind = '';
    let score = 0;
    if (CONTACT_KW_RE.test(haystack)) {
      kind = 'contact';
      score = 10 + (CONTACT_KW_RE.test(url.pathname) ? 5 : 0);
    } else if (ABOUT_KW_RE.test(haystack)) {
      kind = 'about';
      score = 6 + (ABOUT_KW_RE.test(url.pathname) ? 2 : 0);
    } else {
      continue;
    }
    if (pathDepth(url.pathname) > 3) score -= 2;
    const existing = links.get(cleanHref);
    if (!existing || score > existing.score) links.set(cleanHref, { url: cleanHref, kind, score });
  }
  return [...links.values()].sort((a, b) => b.score - a.score || a.url.length - b.url.length).slice(0, 8);
}

function pathDepth(pathname) {
  return String(pathname || '').split('/').filter(Boolean).length;
}

/**
 * Parse one HTML page into structured enrichment facts.
 * @param {string} html
 * @param {string} pageUrl
 */
export function parsePage(html, pageUrl) {
  const doc = parseHtmlDocument(html);
  const baseHref = doc.querySelector('base[href]')?.getAttribute('href');
  const baseUrl = (baseHref && resolveAbsoluteUrl(baseHref, pageUrl)) || pageUrl;
  const jsonLdNodes = parseJsonLdScripts(doc);

  const title = cleanText(doc.querySelector('title')?.textContent || metaContent(doc, ['meta[property="og:title"]', 'meta[name="twitter:title"]']));
  const siteName = metaContent(doc, ['meta[property="og:site_name"]', 'meta[name="application-name"]']);
  const metaDescription = metaContent(doc, ['meta[name="description"]', 'meta[property="description"]']);
  const ogDescription = metaContent(doc, ['meta[property="og:description"]']);
  const twitterDescription = metaContent(doc, ['meta[name="twitter:description"]', 'meta[property="twitter:description"]']);

  let jsonLdDescription = '';
  for (const node of jsonLdNodes) {
    if (!isOrganizationLike(node)) continue;
    const desc = cleanText(typeof node.description === 'string' ? node.description : '');
    if (desc.length >= 12) {
      jsonLdDescription = desc;
      break;
    }
  }

  const logoCandidates = collectLogoMeta(doc, jsonLdNodes, baseUrl);
  const emails = rankEmails(collectEmailsFromDoc(html, doc), getHostname(baseUrl), 8);
  const socials = collectSocials(doc, jsonLdNodes, baseUrl);
  const contactLinks = collectContactLinks(doc, baseUrl);

  return {
    url: pageUrl,
    baseUrl,
    title,
    siteName,
    description: jsonLdDescription || metaDescription || ogDescription || twitterDescription || '',
    jsonLdDescription,
    metaDescription,
    ogDescription,
    twitterDescription,
    emails,
    socials,
    contactLinks,
    logoCandidates,
  };
}

export function describeEmailSource() {
  return 'homepage + contact/about pages';
}
