/* MapLead — Google Maps content script.
 * Injected only into the Maps tab opened by the extension. Scrapes the public
 * results feed, opens each listing for its public details, and streams leads
 * back over a long-lived port. Also renders a small progress overlay on Maps.
 */
(() => {
  if (globalThis.__MAPLEAD_CONTENT_LOADED__) return;
  globalThis.__MAPLEAD_CONTENT_LOADED__ = true;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clean = (value) => String(value ?? '')
    .replace(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const norm = (value) => clean(value).toLowerCase();
  const truncate = (value, max) => {
    const text = clean(value);
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  };

  class ScrapeError extends Error {
    constructor(message, code = 'error', needsAttention = false) {
      super(message);
      this.name = 'ScrapeError';
      this.code = code;
      this.needsAttention = needsAttention;
    }
  }

  function parsePlaceId(href) {
    const raw = String(href || '');
    const m1 = raw.match(/!1s([^!?#]+)/);
    if (m1) {
      try {
        const decoded = decodeURIComponent(m1[1]);
        if (/^(0x[0-9a-f]+:0x[0-9a-f]+|ChIJ[\w-]+|places\/)/i.test(decoded)) return decoded.replace(/^places\//, '');
      } catch { /* ignore */ }
    }
    const m2 = raw.match(/place_id:([\w:-]+)/);
    if (m2) return m2[1];
    const m3 = raw.match(/!16s([^!?#]+)/);
    if (m3) {
      try { return decodeURIComponent(m3[1]); } catch { return m3[1]; }
    }
    return '';
  }

  function featureIdToCid(placeId) {
    const m = String(placeId || '').trim().match(/^0x[0-9a-f]+:0x([0-9a-f]+)$/i);
    if (!m) return '';
    try {
      return BigInt(`0x${m[1]}`).toString(10);
    } catch {
      return '';
    }
  }

  function mapsLink(placeId, fallback) {
    const id = String(placeId || '').trim();
    if (id) {
      const cid = featureIdToCid(id);
      if (cid) return `https://www.google.com/maps?cid=${cid}`;
      return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(id)}`;
    }
    return String(fallback || '').split('?')[0];
  }

  function getFeed() {
    return document.querySelector('div[role="feed"]');
  }

  function getDetailPane() {
    const titles = [...document.querySelectorAll('h1.DUwDvf')];
    for (const h1 of titles) {
      if (!(h1.offsetWidth || h1.offsetHeight || h1.getClientRects().length)) continue;
      const pane = h1.closest('div[role="main"]');
      if (pane) return pane;
    }
    return null;
  }

  // ---------- Progress overlay ----------

  function createOverlay(job) {
    const host = document.createElement('div');
    host.id = 'maplead-overlay-host';
    host.style.cssText = 'position:fixed;z-index:2147483647;right:22px;bottom:22px;pointer-events:none;';
    const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    const overlayCss = `
        * { box-sizing: border-box; }
        .card {
          pointer-events: auto; width: 330px; padding: 16px 16px 14px; border-radius: 18px;
          background: linear-gradient(160deg, #0d2f25 0%, #113f30 55%, #0b2a21 100%);
          color: #f3f7f4; font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
          box-shadow: 0 18px 45px rgba(4, 24, 17, .45), 0 0 0 1px rgba(255,255,255,.08) inset;
          animation: ml-in .28s ease-out;
        }
        @keyframes ml-in { from { opacity: 0; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }
        .top { display: flex; align-items: center; gap: 10px; }
        .mark {
          width: 34px; height: 34px; border-radius: 11px; background: #e9b44c; color: #14352a;
          display: grid; place-items: center; flex: 0 0 auto; font-weight: 800;
        }
        .brand { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #9cc9b7; font-weight: 700; }
        .title { font-size: 15px; font-weight: 700; margin-top: 1px; }
        .spinner {
          width: 14px; height: 14px; border: 2px solid rgba(255,255,255,.25); border-top-color: #e9b44c;
          border-radius: 50%; margin-left: auto; animation: ml-spin .8s linear infinite; flex: 0 0 auto;
        }
        .spinner.hidden { display: none; }
        @keyframes ml-spin { to { transform: rotate(360deg); } }
        .msg { margin-top: 12px; font-size: 13px; line-height: 1.45; color: #dbe9e2; min-height: 38px; word-break: break-word; }
        .bar { height: 6px; border-radius: 99px; background: rgba(255,255,255,.12); overflow: hidden; margin-top: 10px; }
        .bar > i { display: block; height: 100%; width: 0%; border-radius: inherit; background: linear-gradient(90deg, #e9b44c, #f6d48b); transition: width .35s ease; }
        .bar.indeterminate > i { width: 35% !important; animation: ml-slide 1.2s ease-in-out infinite alternate; }
        @keyframes ml-slide { from { margin-left: 0; } to { margin-left: 65%; } }
        .bottom { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 11px; }
        .stats { font-size: 11.5px; color: #a9c8bb; font-variant-numeric: tabular-nums; }
        button {
          font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; border-radius: 9px;
          padding: 7px 12px; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.08); color: #f3f7f4;
        }
        button:hover { background: rgba(255,255,255,.16); }
        button.primary { background: #e9b44c; color: #15372b; border-color: transparent; }
        button.primary:hover { background: #f3c565; }
        button[hidden] { display: none; }
        .error .msg { color: #ffd7d2; }
      `;
    root.innerHTML = `
      <div class="card" role="status" aria-live="polite">
        <div class="top">
          <div class="mark">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s7-5.6 7-11.5A7 7 0 1 0 5 9.5C5 15.4 12 21 12 21Z" fill="currentColor"/><circle cx="12" cy="9.5" r="2.6" fill="#e9b44c"/></svg>
          </div>
          <div>
            <div class="brand">MapLead</div>
            <div class="title">Collecting leads from Maps</div>
          </div>
          <div class="spinner"></div>
        </div>
        <div class="msg">Starting…</div>
        <div class="bar indeterminate"><i></i></div>
        <div class="bottom">
          <div class="stats">Keep this tab open</div>
          <div style="display:flex; gap:7px;">
            <button class="primary" id="ml-open-app" hidden>Open MapLead</button>
            <button id="ml-cancel">Cancel</button>
          </div>
        </div>
      </div>`;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(overlayCss);
      root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = overlayCss;
      root.prepend(style);
    }

    document.documentElement.appendChild(host);
    const card = root.querySelector('.card');
    const els = {
      host,
      card,
      msg: root.querySelector('.msg'),
      bar: root.querySelector('.bar'),
      fill: root.querySelector('.bar > i'),
      stats: root.querySelector('.stats'),
      spinner: root.querySelector('.spinner'),
      cancelBtn: root.querySelector('#ml-cancel'),
      openBtn: root.querySelector('#ml-open-app'),
    };
    els.cancelBtn.addEventListener('click', () => {
      job.cancelled = true;
      els.cancelBtn.hidden = true;
      els.msg.textContent = 'Stopping after the current page…';
    });
    els.openBtn.addEventListener('click', () => {
      try {
        chrome.runtime.sendMessage({ type: 'MAPLEAD_FOCUS_APP', jobId: job.jobId });
      } catch { /* ignore */ }
    });
    job.overlay = els;
  }

  function updateOverlay(job, data = {}) {
    const o = job.overlay;
    if (!o || !o.host?.isConnected) return;
    if (data.message) o.msg.textContent = data.message;
    const total = Number(data.total || 0);
    const processed = Number(data.processed || 0);
    if (data.phase === 'details' && total > 0) {
      o.bar.classList.remove('indeterminate');
      o.fill.style.width = `${Math.max(2, Math.min(100, Math.round((processed / total) * 100)))}%`;
      o.stats.textContent = `Details ${processed} / ${total} · ${total - processed} left`;
    } else if (data.phase === 'list') {
      o.bar.classList.add('indeterminate');
      o.stats.textContent = data.found ? `${data.found} listings found` : 'Scanning results…';
    } else if (data.phase === 'starting' || data.phase === 'geocoding') {
      o.bar.classList.add('indeterminate');
    }
    if (data.phase === 'done' || data.phase === 'error' || data.phase === 'cancelled') {
      o.spinner.classList.add('hidden');
      o.cancelBtn.hidden = true;
      if (data.phase === 'done') {
        o.bar.classList.remove('indeterminate');
        o.fill.style.width = '100%';
        o.msg.textContent = data.message || 'Collection complete. Returning to MapLead…';
        o.stats.textContent = `${data.sent ?? data.total ?? 0} leads collected`;
      } else if (data.phase === 'error') {
        o.card.classList.add('error');
        o.bar.classList.remove('indeterminate');
        o.fill.style.width = '100%';
        o.fill.style.background = '#e87562';
        o.msg.textContent = data.message || 'Something went wrong.';
        o.stats.textContent = 'Maps needs attention';
        o.openBtn.hidden = false;
      } else if (data.phase === 'cancelled') {
        o.msg.textContent = data.message || 'Stopped. Partial results are kept.';
        o.stats.textContent = 'Stopped';
      }
    }
  }

  function removeOverlayLater(job, delayMs) {
    setTimeout(() => {
      try { job.overlay?.host?.remove(); } catch { /* ignore */ }
    }, delayMs);
  }

  // ---------- Messaging ----------

  function post(job, type, data = {}) {
    const message = { type, jobId: job.jobId, ...data };
    if (type === 'MAPLEAD_PROGRESS') updateOverlay(job, data);
    if ((type === 'MAPLEAD_DONE' || type === 'MAPLEAD_ERROR') && data.phase) updateOverlay(job, data);
    try {
      job.port.postMessage(message);
    } catch {
      job.cancelled = true;
      job.portClosed = true;
    }
  }

  let activeJob = null;

  chrome.runtime.onConnect.addListener((port) => {
    if (!port.name || !port.name.startsWith('maplead-job')) return;
    let job = null;
    port.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'START') {
        if (activeJob) {
          try { port.postMessage({ type: 'MAPLEAD_ERROR', jobId: msg.jobId, message: 'A scrape is already running in this tab.', code: 'busy' }); } catch { /* ignore */ }
          return;
        }
        job = { jobId: msg.jobId || 'job', cancelled: false, portClosed: false, port, overlay: null, startedAt: Date.now() };
        activeJob = job;
        runJob(job, msg)
          .catch((error) => {
            const message = error?.message || 'Unexpected error while reading Google Maps.';
            post(job, 'MAPLEAD_ERROR', { phase: 'error', message, code: error?.code || 'error', needsAttention: error?.needsAttention ?? true });
          })
          .finally(() => {
            removeOverlayLater(job, job.portClosed ? 0 : 15000);
            if (activeJob === job) activeJob = null;
          });
      } else if (msg.type === 'CANCEL' && job) {
        job.cancelled = true;
        if (job.overlay) {
          job.overlay.cancelBtn.hidden = true;
          job.overlay.msg.textContent = 'Stopping after the current page…';
        }
      }
    });
    port.onDisconnect.addListener(() => {
      if (job) {
        job.cancelled = true;
        job.portClosed = true;
      }
    });
  });

  // ---------- Feed + detail scraping ----------

  function detectBlocked() {
    const href = location.href;
    const bodyText = (document.body?.innerText || '').slice(0, 5000);
    if (/\/sorry\/index|consent\.google\.|consent\.youtube\./i.test(href)) {
      return new ScrapeError('Google is showing a consent or verification page in the Maps tab. Complete it in that tab, then run the search again.', 'blocked', true);
    }
    if (document.querySelector('iframe[src*="recaptcha"], iframe[title*="captcha" i], form[action*="sorry"], #captcha-form')) {
      return new ScrapeError('Google is asking for a captcha in the Maps tab. Solve it in that tab, then run the search again.', 'captcha', true);
    }
    if (/unusual traffic from your computer|verify you.re not a robot|before you continue to google/i.test(bodyText) && !getFeed() && !getDetailPane()) {
      return new ScrapeError('Google is asking for verification in the Maps tab. Complete it in that tab, then run the search again.', 'blocked', true);
    }
    return null;
  }

  async function waitForReady(job) {
    const started = Date.now();
    let lastNote = 0;
    while (!job.cancelled && Date.now() - started < 40000) {
      const blocked = detectBlocked();
      if (blocked) throw blocked;
      const feed = getFeed();
      if (feed) {
        if (feed.querySelector('a.hfpxzc')) return { mode: 'feed' };
        const text = feed.innerText || '';
        if (/No results found|Google Maps can't find|couldn't find|can't find/i.test(text)) return { mode: 'none' };
      }
      if (!feed) {
        const bodyText = (document.body?.innerText || '').slice(0, 4000);
        if (/Google Maps can't find|couldn't find|No results found/i.test(bodyText)) return { mode: 'none' };
      }
      if (/\/maps\/place\//.test(location.href) && getDetailPane()) return { mode: 'place' };
      if (Date.now() - lastNote > 6000) {
        lastNote = Date.now();
        post(job, 'MAPLEAD_PROGRESS', { phase: 'starting', message: 'Waiting for Google Maps to load listings…' });
      }
      await sleep(350);
    }
    if (job.cancelled) return { mode: 'cancelled' };
    throw new ScrapeError('Google Maps took too long to load. Check the Maps tab — cookie consent or a captcha may be blocking it — then try again.', 'timeout', true);
  }

  function parseReviewCount(text) {
    const value = clean(text);
    const before = value.match(/([\d][\d,.\s]*)\s*(?:reviews?|রিভিউ|রিভিউসমূহ)/i);
    if (before) {
      const n = Number(before[1].replace(/[,\s]/g, ''));
      if (Number.isFinite(n)) return Math.round(n);
    }
    const after = value.match(/(?:reviews?|রিভিউ)\D{0,4}([\d][\d,]*)/i);
    if (after) {
      const n = Number(after[1].replace(/[,\s]/g, ''));
      if (Number.isFinite(n)) return Math.round(n);
    }
    return null;
  }

  function parseCardFallback(cardEl, name) {
    const out = { category: '', address: '', description: '', rating: null, reviews: null, hoursStatus: '' };
    if (!cardEl) return out;
    const star = cardEl.querySelector('[role="img"][aria-label*="star" i]');
    if (star) {
      const aria = clean(star.getAttribute('aria-label') || '');
      const m = aria.match(/(\d+(?:[.,]\d+)?)\s*stars?/i);
      if (m) out.rating = Number(m[1].replace(',', '.'));
      const rc = parseReviewCount(aria);
      if (rc !== null) out.reviews = rc;
    }
    const rawLines = String(cardEl.innerText || '').split('\n').map(clean).filter(Boolean);
    const lines = [];
    for (const line of rawLines) {
      if (lines[lines.length - 1] !== line) lines.push(line);
    }
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\(?\d+(?:[.,]\d+)?\)?$/.test(line)) {
        if (out.rating === null) out.rating = Number(line.replace(/[(),]/g, '').replace(',', '.'));
        continue;
      }
      if (/^(Open|Closed|Opens|Closes|Temporarily closed|Permanently closed)\b/i.test(line) && !out.hoursStatus) {
        out.hoursStatus = line;
        continue;
      }
      if (line.includes('·') && !out.category) {
        const parts = line.split('·').map(clean).filter(Boolean);
        if (parts.length) {
          out.category = parts[0];
          if (parts.length > 1) out.address = parts[parts.length - 1];
        }
        continue;
      }
      if (i > 1 && norm(line) !== norm(name) && !out.description && line.length >= 12 && !/[·]/.test(line) && !/^\(?\d/.test(line)) {
        out.description = line;
      }
    }
    return out;
  }

  function readFeedCards() {
    const feed = getFeed();
    if (!feed) return [];
    const links = [...feed.querySelectorAll('a.hfpxzc')];
    return links.map((a) => {
      const href = a.href || a.getAttribute('href') || '';
      const placeId = parsePlaceId(href);
      let cardEl = a;
      while (cardEl.parentElement && cardEl.parentElement !== feed) cardEl = cardEl.parentElement;
      if (cardEl === a) cardEl = a.closest('div.Nv2PK') || a.parentElement;
      const name = clean(a.getAttribute('aria-label') || a.innerText || '') || clean((cardEl?.innerText || '').split('\n')[0] || '');
      return {
        key: placeId || href.split('?')[0] || name,
        name,
        href,
        placeId,
        fallback: parseCardFallback(cardEl, name),
      };
    }).filter((card) => card.name || card.placeId);
  }

  function uniqueCards(cards) {
    const seen = new Set();
    const out = [];
    for (const card of cards) {
      if (seen.has(card.key)) continue;
      seen.add(card.key);
      out.push(card);
    }
    return out;
  }

  async function loadFeedCards(job, maxResults) {
    let lastCount = -1;
    let stale = 0;
    let grewOnce = false;
    let endReached = false;
    let reported = -1;
    let truncated = false;

    for (let step = 0; step < 95; step += 1) {
      if (job.cancelled) break;
      const feed = getFeed();
      if (!feed) break;
      const cards = uniqueCards(readFeedCards());
      if (cards.length !== reported) {
        reported = cards.length;
        post(job, 'MAPLEAD_PROGRESS', {
          phase: 'list', found: cards.length, total: 0, processed: 0,
          message: `Loading listings from Google Maps… ${cards.length} found so far`,
        });
      }
      if (cards.length >= maxResults) {
        truncated = true;
        break;
      }
      const text = feed.innerText || '';
      if (/You've reached the end of the list|You have reached the end|End of results/i.test(text)) {
        endReached = true;
        break;
      }

      feed.scrollTop = feed.scrollHeight;
      try { feed.dispatchEvent(new Event('scroll', { bubbles: true })); } catch { /* ignore */ }
      await sleep(1150 + Math.floor(Math.random() * 220));

      const after = uniqueCards(readFeedCards()).length;
      if (after > lastCount) {
        lastCount = after;
        stale = 0;
        grewOnce = true;
      } else {
        stale += 1;
        if (grewOnce && stale >= 8) break;
        if (!grewOnce && stale >= 12) break;
      }
    }

    const all = uniqueCards(readFeedCards());
    if (all.length > maxResults) truncated = true;
    return { cards: all.slice(0, maxResults), truncated, endReached };
  }

  function findCardLink(card) {
    const feed = getFeed();
    if (!feed) return null;
    const links = [...feed.querySelectorAll('a.hfpxzc')];
    if (card.placeId) {
      const byId = links.find((a) => parsePlaceId(a.href || '') === card.placeId);
      if (byId) return byId;
    }
    const byHref = links.find((a) => (a.href || '').split('?')[0] === card.href.split('?')[0]);
    if (byHref) return byHref;
    return links.find((a) => norm(a.getAttribute('aria-label') || a.innerText || '') === norm(card.name)) || null;
  }

  function urlHasPlaceId(placeId) {
    if (!placeId) return false;
    try { return decodeURIComponent(location.href).includes(placeId); } catch { return location.href.includes(placeId); }
  }

  function paneSignature(pane) {
    if (!pane) return '';
    return clean(pane.innerText || '').slice(0, 500);
  }

  async function waitForDetailData(pane) {
    const started = Date.now();
    while (Date.now() - started < 1400) {
      if (pane.querySelector('[data-item-id="address"], [data-item-id^="phone:tel:"], a[data-item-id="authority"]')) {
        await sleep(180);
        return;
      }
      await sleep(100);
    }
  }

  async function openCardDetail(job, card) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (job.cancelled) return null;
      const feed = getFeed();
      if (!feed) {
        throw new ScrapeError('Google Maps search results are no longer visible. Keep the Maps tab on the results list and try again.', 'feed_lost', false);
      }
      const link = findCardLink(card);
      if (!link) {
        // The feed may still be re-rendering its cards; give it a moment.
        await sleep(450);
        continue;
      }
      const beforePane = getDetailPane();
      const beforeHref = location.href;
      const beforeTitle = clean(beforePane?.querySelector('h1.DUwDvf')?.innerText || '');
      const beforeSig = paneSignature(beforePane);
      try { link.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch { /* ignore */ }
      await sleep(attempt === 0 ? 120 : 260);
      try { link.click(); } catch { /* ignore */ }

      const started = Date.now();
      const waitMs = attempt === 0 ? 1500 : 3200;
      while (Date.now() - started < waitMs) {
        if (job.cancelled) return null;
        const pane = getDetailPane();
        if (pane) {
          const h1 = clean(pane.querySelector('h1.DUwDvf')?.innerText || '');
          if (h1) {
            const target = norm(card.name);
            const got = norm(h1);
            const nameOk = !target || got === target || got.includes(target) || target.includes(got);
            const urlOk = card.placeId ? urlHasPlaceId(card.placeId) : location.href !== beforeHref;
            const contentChanged = !beforePane || pane !== beforePane || paneSignature(pane) !== beforeSig || got !== norm(beforeTitle);
            if ((card.placeId ? urlOk && nameOk : nameOk && urlOk) && contentChanged) {
              await waitForDetailData(pane);
              const current = getDetailPane() || pane;
              if (current) return current;
            }
          }
        }
        await sleep(100);
      }
    }
    return null;
  }

  function unwrapWebsiteUrl(href) {
    const raw = String(href || '');
    try {
      const u = new URL(raw);
      if (/(^|\.)google\.[^/]+\/url$/i.test(u.hostname + u.pathname) || /\/url$/.test(u.pathname)) {
        return u.searchParams.get('q') || u.searchParams.get('url') || raw;
      }
    } catch { /* ignore */ }
    return raw;
  }

  function extractDetail(pane, card) {
    if (!pane) return null;
    const labelOf = (selector) => {
      const el = pane.querySelector(selector);
      if (!el) return '';
      return clean(el.getAttribute('aria-label') || el.innerText || el.textContent || '');
    };
    const strip = (text, re) => clean(String(text || '').replace(re, ''));

    const name = clean(pane.querySelector('h1.DUwDvf')?.innerText || '') || card.name || '';
    if (!name) return null;

    const category = clean(pane.querySelector('button.DkEaL')?.innerText || '') || card.fallback?.category || '';
    const address = strip(labelOf('[data-item-id="address"]'), /^Address:\s*/i);

    const websiteEl = pane.querySelector('a[data-item-id="authority"]');
    const website = websiteEl ? unwrapWebsiteUrl(websiteEl.href || websiteEl.getAttribute('href') || '') : '';

    let phone = '';
    const phoneEl = pane.querySelector('[data-item-id^="phone:tel:"]');
    if (phoneEl) {
      phone = clean(phoneEl.innerText || phoneEl.textContent || '');
      if (!phone) {
        const itemId = phoneEl.getAttribute('data-item-id') || '';
        try { phone = decodeURIComponent(itemId.replace(/^phone:tel:/, '')); } catch { phone = itemId.replace(/^phone:tel:/, ''); }
      }
    }
    const plusCode = strip(labelOf('[data-item-id="oloc"]'), /^Plus code:\s*/i);

    let description = '';
    const descSelectors = ['button.XJ8h0e.waIsr', 'div.PYvSY', 'button.XJ8h0e'];
    for (const selector of descSelectors) {
      const el = pane.querySelector(selector);
      const text = clean(el?.innerText || el?.textContent || '')
        .replace(/\s*(See more|See less)$/i, '')
        .trim();
      if (text.length >= 8 && !/^(Suggest an edit|Add photos|Write a review|Claim this business|See photos)/i.test(text)) {
        description = text;
        break;
      }
    }
    if (!description && card.fallback?.description) description = card.fallback.description;

    let rating = null;
    let reviews = card.fallback?.reviews ?? null;
    const f7 = pane.querySelector('.F7nice');
    if (f7) {
      const hidden = f7.querySelector('span[aria-hidden="true"]');
      const rm = clean(hidden?.innerText || '').match(/(\d+(?:[.,]\d+)?)/);
      if (rm) rating = Number(rm[1].replace(',', '.'));
      for (const el of f7.querySelectorAll('[aria-label*="review" i]')) {
        const rc = parseReviewCount(el.getAttribute('aria-label') || '');
        if (rc !== null) { reviews = rc; break; }
      }
      if (reviews === null) {
        const tm = clean(f7.innerText || '').match(/\(([\d.,]+)\)/);
        if (tm) {
          const n = Number(tm[1].replace(/[,\s]/g, ''));
          if (Number.isFinite(n)) reviews = Math.round(n);
        }
      }
    }
    if (rating === null) {
      for (const el of pane.querySelectorAll('[role="img"][aria-label*="star" i]')) {
        const aria = clean(el.getAttribute('aria-label') || '');
        const rm = aria.match(/(\d+(?:[.,]\d+)?)\s*stars?/i);
        if (rm) { rating = Number(rm[1].replace(',', '.')); break; }
      }
      if (rating === null && card.fallback?.rating !== null && card.fallback?.rating !== undefined) rating = card.fallback.rating;
    }
    if (reviews === null) {
      for (const el of pane.querySelectorAll('button[aria-label*="review" i], a[aria-label*="review" i], span[aria-label*="review" i]')) {
        const rc = parseReviewCount(el.getAttribute('aria-label') || '');
        if (rc !== null) { reviews = rc; break; }
      }
    }

    const paneText = pane.innerText || '';
    const statusMatch = paneText.match(/^\s*(Open 24 hours|Open|Closed|Opens|Closes|Temporarily closed|Permanently closed)\b[^\n]*/m);
    const hoursStatus = statusMatch ? clean(statusMatch[0]) : (card.fallback?.hoursStatus || '');
    let businessStatus = '';
    if (/Permanently closed/i.test(paneText)) businessStatus = 'Permanently closed';
    else if (/Temporarily closed/i.test(paneText)) businessStatus = 'Temporarily closed';

    let latitude = null;
    let longitude = null;
    const coords = location.href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || location.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (coords) {
      latitude = Number(coords[1]);
      longitude = Number(coords[2]);
    }

    return {
      placeId: card.placeId || parsePlaceId(card.href) || '',
      name,
      category,
      address,
      phone,
      website,
      googleMapsUrl: mapsLink(card.placeId || parsePlaceId(card.href) || '', location.href),
      rating,
      reviews,
      description,
      plusCode,
      hoursStatus,
      businessStatus,
      latitude,
      longitude,
      source: 'Google Maps',
    };
  }

  async function finishCancelled(job, total = 0, processed = 0) {
    post(job, 'MAPLEAD_DONE', {
      phase: 'done', cancelled: true, total, found: total, processed, sent: 0,
      message: total ? 'Stopped. Partial results are kept.' : 'Search cancelled.',
    });
  }

  async function runJob(job, cfg) {
    createOverlay(job);
    const maxResults = Math.max(1, Math.min(120, Math.round(Number(cfg.maxResults) || 120)));
    const queryText = clean(cfg.queryText || (cfg.location ? `${cfg.keyword} in ${cfg.location}` : cfg.keyword));

    post(job, 'MAPLEAD_PROGRESS', { phase: 'starting', message: 'Opening Google Maps and loading results…' });
    const ready = await waitForReady(job);
    if (job.cancelled || ready.mode === 'cancelled') return finishCancelled(job);

    if (ready.mode === 'none') {
      post(job, 'MAPLEAD_DONE', {
        phase: 'done', cancelled: false, total: 0, found: 0, processed: 0, sent: 0, failed: 0,
        truncated: false, endReached: true, empty: true,
        message: 'Google Maps returned no listings for this category and location.',
      });
      return;
    }

    if (ready.mode === 'place') {
      post(job, 'MAPLEAD_PROGRESS', { phase: 'details', total: 1, processed: 0, message: 'Reading the business details…' });
      await sleep(900);
      const pane = getDetailPane();
      let lead = null;
      try { lead = extractDetail(pane, { name: '', href: location.href, placeId: parsePlaceId(location.href), fallback: {} }); } catch { lead = null; }
      let sent = 0;
      if (lead) { sent = 1; post(job, 'MAPLEAD_LEAD', { lead, index: 1, total: 1 }); }
      post(job, 'MAPLEAD_DONE', {
        phase: 'done', cancelled: job.cancelled, total: 1, found: 1, processed: 1, sent, failed: sent ? 0 : 1,
        truncated: false, endReached: true,
        message: sent ? 'Finished 1 listing.' : 'Could not read this place. Try a category + location search instead.',
      });
      return;
    }

    // Give Maps a moment to finish hydrating click handlers before interacting.
    await sleep(1400);
    if (job.cancelled) return finishCancelled(job);

    const { cards, truncated, endReached } = await loadFeedCards(job, maxResults);
    if (job.cancelled) return finishCancelled(job, cards.length, 0);
    if (!cards.length) {
      post(job, 'MAPLEAD_DONE', {
        phase: 'done', cancelled: false, total: 0, found: 0, processed: 0, sent: 0, failed: 0,
        truncated: false, endReached: true, empty: true,
        message: 'No listings could be read from the Google Maps results panel.',
      });
      return;
    }

    post(job, 'MAPLEAD_PROGRESS', {
      phase: 'details', found: cards.length, total: cards.length, processed: 0,
      message: `Found ${cards.length} listings. Opening each place for phone, website and details…`,
    });

    let processed = 0;
    let sent = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    for (let i = 0; i < cards.length; i += 1) {
      if (job.cancelled) break;
      const card = cards[i];
      post(job, 'MAPLEAD_PROGRESS', {
        phase: 'details', found: cards.length, total: cards.length, processed,
        message: `Checking ${i + 1} of ${cards.length}: ${truncate(card.name || 'listing', 34)}`,
      });
      let lead = null;
      try {
        const pane = await openCardDetail(job, card);
        if (pane) lead = extractDetail(pane, card);
      } catch (error) {
        if (error instanceof ScrapeError) {
          post(job, 'MAPLEAD_ERROR', {
            jobId: job.id,
            message: `${error.message} ${sent} complete listing${sent === 1 ? '' : 's'} were kept.`,
            code: error.code,
            needsAttention: error.needsAttention,
          });
          return;
        }
        lead = null;
      }
      if (job.cancelled) break;
      processed += 1;
      if (lead && lead.name) {
        sent += 1;
        consecutiveFailures = 0;
        post(job, 'MAPLEAD_LEAD', { lead, index: processed, total: cards.length });
      } else {
        failed += 1;
        consecutiveFailures += 1;
        if (consecutiveFailures >= 5) {
          post(job, 'MAPLEAD_ERROR', {
            jobId: job.id,
            message: `Google Maps stopped opening business details after ${sent} of ${cards.length} listings. ${sent} complete listing${sent === 1 ? '' : 's'} were kept — try again.`,
            code: 'details_stalled',
            needsAttention: false,
          });
          return;
        }
      }
      post(job, 'MAPLEAD_PROGRESS', {
        phase: 'details', found: cards.length, total: cards.length, processed, failed,
        message: `Reading details — ${processed} of ${cards.length} done`,
      });
      await sleep(120);
    }

    post(job, 'MAPLEAD_DONE', {
      phase: 'done', cancelled: job.cancelled, total: cards.length, found: cards.length,
      processed, sent, failed, truncated, endReached,
      message: job.cancelled
        ? `Stopped. ${sent} listings were kept.`
        : `Finished ${sent} of ${cards.length} listings${truncated ? ' (result limit reached)' : ''}.`,
    });
  }
})();
