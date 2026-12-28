// End-to-end test for the real unpacked extension.
// It loads the extension in Chrome for Testing, runs a live Google Maps search,
// enriches real websites, exports Excel + CSV, and verifies the downloaded workbook.
//
// Usage: CHROME_PATH="C:/path/to/chrome-for-testing/chrome.exe" npm run test:e2e
// Requires network access to Google Maps and the businesses' public websites.

import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, unlink, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extPath = path.join(root, 'extension');
const artifactsDir = process.env.E2E_ARTIFACTS || path.join(tmpdir(), 'maplead-e2e-artifacts');
const defaultCft = 'C:/Users/User/AppData/Local/Temp/opencode/browsers/chrome/win64-159.0.8154.112/chrome-win64/chrome.exe';
const chromePath = process.env.CHROME_PATH || (existsSync(defaultCft) ? defaultCft : '');
if (!chromePath || !existsSync(chromePath)) {
  console.error('Set CHROME_PATH to a Chrome for Testing / Chromium executable (branded Chrome ignores --load-extension).');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, { timeout = 30000, interval = 300, label = 'condition' } = {}) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

async function main() {
  const { mkdir } = await import('node:fs/promises');
  await mkdir(artifactsDir, { recursive: true });
  const profile = await mkdtemp(path.join(tmpdir(), 'maplead-e2e-profile-'));
  const downloadedFiles = [];
  let context;
  let failed = false;

  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath: chromePath,
      headless: false,
      viewport: { width: 1440, height: 950 },
      args: [
        `--disable-extensions-except=${extPath}`,
        `--load-extension=${extPath}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--lang=en-US',
        '--window-size=1440,1000',
      ],
    });

    const appPage = await waitFor(
      () => Promise.resolve(context.pages().find((p) => p.url().includes('chrome-extension://') && p.url().endsWith('/app.html'))),
      { timeout: 15000, label: 'MapLead app tab' },
    );
    const consoleErrors = [];
    appPage.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
    appPage.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`); });
    await appPage.waitForLoadState('domcontentloaded');
    await appPage.waitForSelector('#startBtn');
    console.log('✓ Extension loaded:', appPage.url());

    // --- Initial UI, guide and validation ---
    assert.equal(await appPage.isVisible('#emptyState'), true);
    assert.equal(await appPage.isVisible('#resultsToolbar'), false);
    await appPage.click('#helpBtn');
    await appPage.waitForSelector('#helpDialog[open]');
    await appPage.click('#helpDialog [data-close-dialog]');
    await appPage.waitForSelector('#helpDialog', { state: 'hidden' });

    await appPage.click('#startBtn');
    await appPage.waitForSelector('#keywordError:not([hidden])');
    assert.match(await appPage.textContent('#keywordError'), /category|business type/i);
    await appPage.waitForSelector('#locationError:not([hidden])');

    // Places mode reveals the API key row and validates it.
    await appPage.click('.source-option[data-source="places"]');
    await appPage.waitForSelector('#apiKeyRow:not([hidden])');
    assert.equal(await appPage.getAttribute('#maxResults', 'max'), '600');
    await appPage.fill('#keyword', 'coffee shops');
    await appPage.fill('#location', 'Banani, Dhaka');
    await appPage.click('#startBtn');
    await appPage.waitForSelector('#apiKeyError:not([hidden])');
    assert.match(await appPage.textContent('#apiKeyError'), /API key/i);
    await appPage.click('.source-option[data-source="maps"]');
    await appPage.waitForSelector('#apiKeyRow', { state: 'hidden' });
    assert.equal(await appPage.getAttribute('#maxResults', 'max'), '120');

    // --- Live Google Maps scrape ---
    await appPage.fill('#keyword', 'coffee shops');
    await appPage.fill('#location', 'Banani, Dhaka');
    await appPage.fill('#maxResults', '6');
    await appPage.locator('#maxResults').blur();
    assert.equal(await appPage.isChecked('#wantEmails'), true);
    assert.equal(await appPage.isChecked('#wantLogo'), true);
    assert.equal(await appPage.isChecked('#wantDescription'), true);
    await appPage.click('#startBtn');
    console.log('→ Live scrape started: coffee shops in Banani, Dhaka (max 6)');

    let overlaySeen = false;
    let mapsUrlSeen = '';
    const scrapeStart = Date.now();
    let lastSignature = '';
    let finalInfo = null;
    while (Date.now() - scrapeStart < 300000) {
      const mapsPage = context.pages().find((p) => /google\.[^/]+\/maps/.test(p.url()));
      if (mapsPage) {
        mapsUrlSeen = mapsPage.url();
        if (!overlaySeen) {
          overlaySeen = await mapsPage.evaluate(() => Boolean(document.getElementById('maplead-overlay-host')?.shadowRoot?.textContent?.includes('MapLead'))).catch(() => false);
          if (overlaySeen) console.log('✓ Progress overlay visible on the Maps tab');
        }
      }
      const info = await appPage.evaluate(() => {
        const card = document.getElementById('progressCard');
        return {
          hidden: card.hidden,
          cls: card.className,
          title: document.getElementById('progressTitle')?.textContent || '',
          message: document.getElementById('progressMessage')?.textContent || '',
          counts: document.getElementById('progressCounts')?.textContent || '',
          busy: document.getElementById('searchFields')?.disabled,
          rows: document.querySelectorAll('#leadsBody tr').length,
        };
      });
      const signature = JSON.stringify([info.cls, info.title, info.message, info.rows, info.busy]);
      if (signature !== lastSignature) {
        lastSignature = signature;
        console.log(`  [${((Date.now() - scrapeStart) / 1000).toFixed(1)}s] ${info.cls} | ${info.title} | ${info.message} | rows=${info.rows}`);
      }
      if (!info.busy && /is-done|is-error|is-cancelled|is-empty/.test(info.cls)) {
        finalInfo = info;
        break;
      }
      await sleep(700);
    }
    assert.ok(finalInfo, 'scrape should finish within 5 minutes');
    assert.match(finalInfo.cls, /is-done/, `expected successful scrape, got: ${finalInfo.cls} / ${finalInfo.message}`);
    assert.ok(mapsUrlSeen.includes('google.'), 'Google Maps tab should have been opened');
    assert.match(finalInfo.message, /new lead/i);
    await appPage.screenshot({ path: path.join(artifactsDir, '01-results.png'), fullPage: true });

    // Maps tab should be closed automatically after success.
    await waitFor(() => Promise.resolve(!context.pages().some((p) => /google\.[^/]+\/maps/.test(p.url()))), { timeout: 8000, label: 'Maps tab auto-close' });
    console.log('✓ Maps tab closed automatically; dashboard focused again');

    const tableData = await appPage.evaluate(() => [...document.querySelectorAll('#leadsBody tr')].map((tr) => ({
      name: tr.querySelector('.company-name')?.textContent?.trim() || '',
      phone: tr.querySelector('.phone-text')?.textContent?.trim() || '',
      email: tr.querySelector('.email-main')?.textContent?.trim() || '',
      website: tr.querySelector('.site-link')?.getAttribute('href') || '',
      hasNoWebsiteBadge: Boolean(tr.querySelector('.no-site')),
      rating: tr.querySelector('.rating-cell')?.textContent?.trim() || '',
      logo: tr.querySelector('.logo-img')?.getAttribute('src') || '',
      description: tr.querySelector('.desc-text')?.getAttribute('title') || '',
      maps: tr.querySelector('.row-link')?.getAttribute('href') || '',
    })));
    console.log('  Leads:', tableData.map((l) => `${l.name} | ${l.phone || 'no phone'} | ${l.website || 'no site'} | ${l.email || 'no email'} | ${l.logo ? 'logo' : 'no logo'}`));
    assert.ok(tableData.length >= 3, `expected at least 3 real listings, got ${tableData.length}`);
    assert.ok(tableData.every((l) => l.name.length > 1), 'every row needs a company name');
    assert.ok(tableData.filter((l) => l.phone).length >= 2, 'expected phone numbers from Maps');
    assert.ok(tableData.every((l) => l.maps.includes('google.com/maps')), 'every row should link to Google Maps');

    const statTotal = await appPage.textContent('.stat-card.featured .stat-value');
    assert.equal(Number(statTotal.replace(/,/g, '')), tableData.length);

    // --- Filters, search, selection ---
    await appPage.click('#filterTabs button[data-filter="no_website"]');
    await sleep(250);
    const noSiteRows = await appPage.locator('#leadsBody tr').count();
    const badges = await appPage.locator('#leadsBody .no-site').count();
    assert.equal(noSiteRows, badges, 'No website filter should only show leads without a website');
    await appPage.click('#filterTabs button[data-filter="all"]');
    await sleep(200);

    const uniqueName = tableData.find((l) => l.name.length > 8)?.name || tableData[0].name;
    await appPage.fill('#tableSearch', uniqueName.slice(0, Math.min(12, uniqueName.length)));
    await sleep(350);
    assert.ok(await appPage.locator('#leadsBody tr').count() >= 1);
    await appPage.fill('#tableSearch', 'zzz-no-such-lead-zzz');
    await sleep(350);
    assert.equal(await appPage.isVisible('#emptyFilter'), true);
    await appPage.click('#resetFiltersBtn');
    await sleep(300);
    assert.equal(await appPage.locator('#leadsBody tr').count(), tableData.length);

    const firstCheckbox = appPage.locator('#leadsBody .row-check').first();
    await firstCheckbox.check();
    await sleep(150);
    assert.match(await appPage.textContent('#exportXlsxLabel'), /Export selected/);
    assert.equal((await appPage.textContent('#exportCount')).trim(), '1');
    assert.match(await appPage.textContent('#selectionInfo'), /1\s*selected/);
    await firstCheckbox.uncheck();
    await sleep(150);
    assert.match(await appPage.textContent('#exportXlsxLabel'), /^Export Excel$/);
    assert.equal((await appPage.textContent('#exportCount')).trim(), String(tableData.length));

    // Playwright saves downloads to an internal artifacts folder with a random filename,
    // so identify new downloads by their increasing chrome.downloads id instead of extension.
    async function latestDownloadId() {
      const list = await appPage.evaluate(() => chrome.downloads.search({ orderBy: ['-startTime'], limit: 50 }));
      return list.reduce((max, d) => Math.max(max, d.id || 0), 0);
    }
    async function waitForNewDownload(afterId, label) {
      return waitFor(async () => {
        const list = await appPage.evaluate(() => chrome.downloads.search({ orderBy: ['-startTime'], limit: 50 }));
        return list.find((d) => d.id > afterId && d.state === 'complete' && d.exists !== false) || null;
      }, { timeout: 30000, label });
    }

    // --- Excel export ---
    const beforeXlsxId = await latestDownloadId();
    await appPage.click('#exportXlsxBtn');
    console.log('→ Exporting Excel…');
    const xlsxToast = await waitFor(async () => {
      const text = await appPage.evaluate(() => [...document.querySelectorAll('.toast.success')].map((t) => t.textContent).find((t) => /Excel ready/.test(t)) || '');
      return text || null;
    }, { timeout: 60000, label: 'Excel export toast' });
    console.log('✓', xlsxToast);
    const logoReported = Number((xlsxToast.match(/(\d+)\s+logos? embedded/) || [])[1] || 0);

    const downloads = await waitForNewDownload(beforeXlsxId, 'completed .xlsx download');
    downloadedFiles.push(downloads.filename);
    console.log('  Downloaded:', downloads.filename, `(${downloads.fileSize || downloads.totalBytes || '?'} bytes)`);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(downloads.filename);
    assert.deepEqual(wb.worksheets.map((ws) => ws.name), ['Leads', 'Summary']);
    const leadsSheet = wb.getWorksheet('Leads');
    assert.equal(leadsSheet.rowCount, tableData.length + 1);
    assert.equal(leadsSheet.getRow(1).getCell(2).value, 'Company Name');
    assert.equal(leadsSheet.getRow(1).getCell(8).value, 'Logo');
    assert.equal(leadsSheet.getRow(1).getCell(23).value, 'Logo URL');
    assert.equal(leadsSheet.getImages().length, logoReported, 'embedded logo count should match export summary');
    assert.ok(leadsSheet.getRow(2).getCell(2).value.text, 'company name cell should be populated');
    const exportedNames = [];
    for (let r = 2; r <= leadsSheet.rowCount; r += 1) exportedNames.push(leadsSheet.getRow(r).getCell(2).value.text);
    assert.deepEqual(exportedNames.sort(), tableData.map((l) => l.name).sort());
    console.log(`✓ Excel verified: ${exportedNames.length} rows, ${leadsSheet.getImages().length} embedded logos, ${wb.getWorksheet('Summary').rowCount} summary rows`);

    // --- CSV export ---
    const beforeCsvId = await latestDownloadId();
    await appPage.click('#exportCsvBtn');
    const csvToast = await waitFor(async () => {
      const text = await appPage.evaluate(() => [...document.querySelectorAll('.toast.success')].map((t) => t.textContent).find((t) => /CSV ready/.test(t)) || '');
      return text || null;
    }, { timeout: 20000, label: 'CSV export toast' });
    console.log('✓', csvToast);
    const csvDownload = await waitForNewDownload(beforeCsvId, 'completed .csv download');
    downloadedFiles.push(csvDownload.filename);
    const csvText = await readFile(csvDownload.filename, 'utf8');
    assert.ok(csvText.startsWith('\ufeff#,'), 'CSV should start with UTF-8 BOM and header');
    assert.equal(csvText.trim().split(/\r\n/).length, tableData.length + 1);

    // --- Persistence across reload ---
    await appPage.reload();
    await appPage.waitForSelector('#startBtn');
    await waitFor(async () => (await appPage.locator('#leadsBody tr').count()) === tableData.length, { timeout: 10000, label: 'leads restored after reload' });
    assert.match(await appPage.textContent('#startBtnText'), /Add more leads/);
    console.log('✓ Leads persisted and restored after reload');

    // --- Clear all ---
    await appPage.click('#clearBtn');
    await appPage.waitForSelector('#confirmDialog[open]');
    await appPage.click('#confirmOkBtn');
    await waitFor(() => appPage.isVisible('#emptyState'), { timeout: 8000, label: 'empty state after clear' });
    assert.equal(await appPage.locator('#leadsBody tr').count(), 0);
    assert.match(await appPage.textContent('#startBtnText'), /Collect leads/);
    const storedAfterClear = await appPage.evaluate(() => chrome.storage.local.get('maplead.leads.v1'));
    assert.deepEqual(storedAfterClear['maplead.leads.v1'], []);
    console.log('✓ Clear all leads works and storage is empty');

    console.log(`  Overlay observed on Maps tab: ${overlaySeen}`);
    const fatalErrors = consoleErrors.filter((e) => !/Failed to load resource/.test(e));
    assert.deepEqual(fatalErrors, [], `unexpected app errors: ${fatalErrors.join('; ')}`);
    console.log('\nE2E PASSED');
  } catch (error) {
    failed = true;
    console.error('\nE2E FAILED:', error?.stack || error);
    if (context) {
      const app = context.pages().find((p) => p.url().includes('app.html'));
      if (app) {
        await app.screenshot({ path: path.join(artifactsDir, 'e2e-failure.png'), fullPage: true }).catch(() => {});
        console.error('App text at failure:\n', (await app.locator('body').innerText().catch(() => '')).slice(0, 1800));
      }
      console.error('Pages:', context.pages().map((p) => p.url()));
    }
    process.exitCode = 1;
  } finally {
    if (context) await context.close().catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
    for (const file of downloadedFiles) {
      await unlink(file).catch(() => {});
    }
    if (failed) console.error('Artifacts:', artifactsDir);
  }
}

main();
