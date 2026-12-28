// Download company logos and normalize them to small PNG data URLs for embedding in Excel.
// Runs inside the extension page, where host permissions allow cross-origin image fetches.

import { isHttpUrl } from './utils.js';

const CANVAS_SIZE = 96;

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch { /* ignore */ }
      reject(new Error('timeout'));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function blobToPngDataUrl(blob) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = objectUrl;
    await withTimeout(img.decode(), 6500, () => { img.src = ''; });
    let width = img.naturalWidth || 0;
    let height = img.naturalHeight || 0;
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Tiny favicons look better scaled up as crisp blocks than as blurry full-cell art.
    const minSide = Math.min(width, height);
    if (minSide <= 32) {
      const target = 64;
      const w = width >= height ? target : Math.max(16, Math.round((width / height) * target));
      const h = height >= width ? target : Math.max(16, Math.round((height / width) * target));
      ctx.drawImage(img, Math.round((CANVAS_SIZE - w) / 2), Math.round((CANVAS_SIZE - h) / 2), w, h);
    } else {
      const scale = Math.min(90 / width, 90 / height);
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      ctx.drawImage(img, Math.round((CANVAS_SIZE - w) / 2), Math.round((CANVAS_SIZE - h) / 2), w, h);
    }
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Fetch one logo URL and return {base64 (PNG data URL), extension:'png'} or null. */
export async function fetchLogoForExcel(logoUrl, { timeoutMs = 9000 } = {}) {
  if (!isHttpUrl(logoUrl)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(logoUrl, {
      method: 'GET',
      redirect: 'follow',
      credentials: 'omit',
      cache: 'force-cache',
      signal: controller.signal,
      headers: { Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' },
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const blob = await res.blob();
    if (!blob.size || blob.size > 6 * 1024 * 1024) return null;
    if (contentType && !/^image\//.test(contentType) && !/octet-stream/.test(contentType)) {
      // Some CDNs serve images as binary/octet-stream; attempt decode anyway only when URL looks like an image.
      if (!/\.(png|jpe?g|gif|webp|svg|ico)(\?|$)/i.test(logoUrl)) return null;
    }
    const base64 = await blobToPngDataUrl(blob);
    if (!base64 || base64.length < 200) return null;
    return { base64, extension: 'png' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Prepare embedded logo images for a list of leads. Returns a map keyed by lead.id.
 * Failures are skipped; the workbook then shows a clickable "View logo" link.
 */
export async function prepareLogoImages(leads, { onProgress = () => {}, concurrency = 6 } = {}) {
  const urlCache = new Map();
  const uniqueUrls = [...new Set(leads.map((l) => l.logoUrl).filter(isHttpUrl))];
  let done = 0;
  onProgress({ done: 0, total: uniqueUrls.length });

  let cursor = 0;
  const worker = async () => {
    while (cursor < uniqueUrls.length) {
      const url = uniqueUrls[cursor];
      cursor += 1;
      const result = await fetchLogoForExcel(url, { timeoutMs: 9000 });
      urlCache.set(url, result);
      done += 1;
      onProgress({ done, total: uniqueUrls.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, uniqueUrls.length)) }, () => worker()));

  const map = {};
  for (const lead of leads) {
    if (lead.logoUrl && urlCache.get(lead.logoUrl)) {
      map[lead.id] = urlCache.get(lead.logoUrl);
    }
  }
  return map;
}
