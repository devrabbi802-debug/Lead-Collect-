# AGENTS.md

MapLead is a Manifest V3 Chrome extension (Chrome >= 114, vanilla JS ES modules, no framework/TypeScript) for collecting Google Maps / Places API leads, enriching business websites, and exporting Excel/CSV. User-facing docs (`README.md`) are in Bengali.

## Source of truth and build layout

- Edit only `src/`. `extension/` is the generated, load-unpacked artifact: `npm run build` deletes and recreates it.
- `npm run build` (esbuild) bundles `src/app.js` plus `src/lib/*` and the `exceljs` dependency into a single minified `extension/app.js`; it copies `manifest.json`, `app.html`, `app.css`, `background.js`, `content-maps.js`, and icons verbatim. Do not edit `extension/` or grep it for logic.
- `src/content-maps.js` is injected raw via `chrome.scripting.executeScript` — it must stay self-contained (no `import` statements).
- `maplead-extension.zip` is prebuilt but not produced by the build script; update it manually if needed.
- No lint, typecheck, or formatter scripts exist. `npm test` is the main verification step.

## Commands

```bash
npm install
npm run build        # src/ -> extension/ (run after any src/ change)
npm test             # node --test tests/*.test.mjs (offline, excludes e2e)
npm run test:e2e     # live Playwright test against extension/ (real network)
```

- Run one test file: `node --test tests/utils.test.mjs`
- Run one test by name: `node --test --test-name-pattern="parseMapsPlaceId" tests/utils.test.mjs`
- `npm run test:e2e` requires `CHROME_PATH` pointing to Chrome for Testing / Chromium (branded Chrome ignores `--load-extension`) and network access to Google Maps + real business sites. It uses the built `extension/`, not `src/`. Run `npm run build` first. Artifacts go to `%TEMP%\maplead-e2e-artifacts` (overridable via `E2E_ARTIFACTS`).

## Architecture notes

- `src/app.js` — dashboard controller: form/state, job lifecycle, `chrome.storage.local` persistence, export UI.
- `src/background.js` — service worker: opens/focuses `app.html` on action click/install and handles `MAPLEAD_FOCUS_APP` messages.
- `src/content-maps.js` — Maps scraper + shadow-DOM progress overlay. On Collect, the dashboard opens a Maps tab, waits for load, injects this file, connects a port named `maplead-job-<id>`, and sends `START`. Messages are `MAPLEAD_PROGRESS`, `MAPLEAD_LEAD`, `MAPLEAD_DONE`, `MAPLEAD_ERROR` with matching `jobId`. Closing/navigating the Maps tab or disconnecting the port aborts the scrape.
- `src/lib/places-api.js` — Places API (New) text search, Google Geocoding with OpenStreetMap Nominatim fallback, and adaptive quadrant splitting when a tile hits Google's 60-result ceiling.
- `src/lib/enrichment.js` — fetches homepage + contact/about pages, extracts emails/logo/description/socials; skips leads already enriched (unless `enrichmentStatus === 'cancelled'`), dedupes by normalized website, and groups duplicate sites into one fetch.
- `src/lib/html-extract.js` — DOMParser-based extraction (Cloudflare-encoded emails, obfuscated emails, JSON-LD, meta, logo candidates, social link filtering).
- `src/lib/xlsx-export.js` — ExcelJS `Leads` + `Summary` sheets, embedded logos, BOM CSV without logo images.
- `src/lib/logo-embed.js` — browser-only (fetch + canvas) logo download and PNG conversion for embedding.
- Storage keys: `maplead.leads.v1` and `maplead.settings.v1`. The Google API key is stored in plaintext in settings by design.

## Testing quirks

- Unit tests import `src/lib/*.js` directly as Node ESM and mock `globalThis.fetch` (restored in `test.afterEach`).
- `html-extract.js` and `enrichment.js` need `globalThis.DOMParser`; tests set it from `linkedom` **before** dynamically importing those modules. Follow the same pattern for new tests.
- Expected behavior is pinned by fixtures in `tests/html-extract.test.mjs` and `tests/enrichment.test.mjs`; the export column order/sheet names are pinned in `tests/xlsx-export.test.mjs` and `tests/e2e.mjs`.
