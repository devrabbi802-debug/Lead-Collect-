import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';

import { createLead } from '../src/lib/utils.js';
import {
  EXPORT_COLUMNS, buildLeadsCsv, buildLeadsWorkbook, buildLeadsXlsx, exportFilename, leadToExportRecord,
} from '../src/lib/xlsx-export.js';

async function sampleLeads() {
  const logo = await readFile(new URL('../src/icons/icon48.png', import.meta.url));
  return {
    logoBase64: `data:image/png;base64,${logo.toString('base64')}`,
    leads: [
      createLead({
        placeId: '0x3755:0xabc',
        name: 'Spice Route',
        category: 'Restaurant',
        phone: '01730-944216',
        website: 'https://www.spiceroute.com/',
        emails: ['info@spiceroute.com', 'bookings@spiceroute.com'],
        description: 'Modern Bangladeshi kitchen serving coastal recipes, with a warm dining room and daily lunch specials.',
        address: 'House 12, Road 5, Dhanmondi, Dhaka 1209',
        rating: 4.6,
        reviews: 1234,
        googleMapsUrl: 'https://www.google.com/maps/place/?q=place_id:0x3755:0xabc',
        socials: { facebook: 'https://www.facebook.com/spiceroutebd', instagram: 'https://www.instagram.com/spiceroutebd' },
        businessStatus: 'Open',
        latitude: 23.7454,
        longitude: 90.3715,
        logoUrl: 'https://www.spiceroute.com/logo.png',
        source: 'Google Maps',
        searchCategory: 'restaurants',
        searchLocation: 'Dhanmondi, Dhaka',
        collectedAt: '2026-12-28T09:05:00.000Z',
      }),
      createLead({
        placeId: 'ChIJminimal',
        name: 'Corner "Fresh" Bakery, Unit 2',
        category: 'Bakery',
        phone: '',
        googleMapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJminimal',
        logoUrl: 'https://cdn.example-bakery.net/logo.webp',
        source: 'Google Places API',
        searchCategory: 'bakeries',
        searchLocation: 'Gulshan 2, Dhaka',
        collectedAt: '2026-12-28T09:10:00.000Z',
      }),
    ],
  };
}

test('leadToExportRecord builds the expected flat record', async () => {
  const { leads } = await sampleLeads();
  const record = leadToExportRecord(leads[0], 0);
  assert.equal(record.index, 1);
  assert.equal(record.hasWebsite, 'Yes');
  assert.equal(record.website, 'https://www.spiceroute.com/');
  assert.equal(record.emails, 'info@spiceroute.com\nbookings@spiceroute.com');
  assert.equal(record.socials, 'Facebook: https://www.facebook.com/spiceroutebd\nInstagram: https://www.instagram.com/spiceroutebd');
  assert.equal(record.maps, 'https://www.google.com/maps/place/?q=place_id:0x3755:0xabc');
  assert.equal(record.rating, 4.6);
  assert.equal(record.reviews, 1234);
  assert.ok(record.collectedAt instanceof Date);
  const minimal = leadToExportRecord(leads[1], 1);
  assert.equal(minimal.hasWebsite, 'No');
  assert.equal(minimal.website, '');
  assert.equal(minimal.emails, '');
  assert.equal(minimal.rating, '');
});

test('buildLeadsWorkbook creates styled Leads + Summary sheets with embedded logo and hyperlinks', async (t) => {
  const { leads, logoBase64 } = await sampleLeads();
  const generatedAt = new Date('2026-12-28T10:00:00.000Z');
  const dir = await mkdtemp(path.join(tmpdir(), 'maplead-xlsx-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'leads.xlsx');

  const { buffer, stats } = await buildLeadsXlsx(leads, {
    logoImages: { [leads[0].id]: { base64: logoBase64, extension: 'png' } },
    generatedAt,
  });
  assert.equal(stats.embeddedLogos, 1);
  await writeFile(file, Buffer.from(buffer));

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  assert.deepEqual(wb.worksheets.map((ws) => ws.name), ['Leads', 'Summary']);

  const ws = wb.getWorksheet('Leads');
  const headers = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => { headers[col - 1] = cell.value; });
  assert.deepEqual(headers.slice(0, EXPORT_COLUMNS.length), EXPORT_COLUMNS.map((c) => c.header));
  assert.equal(ws.getRow(1).height, 30);
  assert.equal(ws.views[0].state, 'frozen');
  assert.equal(ws.views[0].ySplit, 1);
  assert.equal(ws.views[0].xSplit, 2);
  assert.equal(ws.autoFilter, 'A1:W3');
  assert.equal(ws.getImages().length, 1, 'first lead should have an embedded logo');
  assert.equal(ws.rowCount, 3);

  const r2 = ws.getRow(2);
  assert.equal(r2.getCell(1).value, 1);
  assert.equal(r2.getCell(2).value.text, 'Spice Route');
  assert.equal(r2.getCell(2).value.hyperlink, 'https://www.google.com/maps/place/?q=place_id:0x3755:0xabc');
  assert.equal(r2.getCell(4).value, '01730-944216');
  assert.match(r2.getCell(5).value, /info@spiceroute\.com/);
  assert.match(r2.getCell(5).value, /bookings@spiceroute\.com/);
  assert.equal(r2.getCell(6).value, 'Yes');
  assert.equal(r2.getCell(7).value.text, 'spiceroute.com');
  assert.equal(r2.getCell(7).value.hyperlink, 'https://www.spiceroute.com/');
  assert.ok(r2.getCell(8).value === '' || r2.getCell(8).value === null);
  assert.match(r2.getCell(9).value, /coastal recipes/);
  assert.equal(r2.getCell(11).value, 4.6);
  assert.equal(r2.getCell(11).numFmt, '0.0');
  assert.equal(r2.getCell(12).value, 1234);
  assert.equal(r2.getCell(12).numFmt, '#,##0');
  assert.equal(r2.getCell(13).value.hyperlink, 'https://www.google.com/maps/place/?q=place_id:0x3755:0xabc');
  assert.match(r2.getCell(14).value, /Facebook: https:\/\/www\.facebook\.com\/spiceroutebd/);
  assert.equal(r2.getCell(15).value, 'Open');
  assert.equal(r2.getCell(16).value, 23.7454);
  assert.equal(r2.getCell(17).value, 90.3715);
  assert.equal(r2.getCell(18).value, '0x3755:0xabc');
  assert.equal(r2.getCell(19).value, 'Google Maps');
  assert.equal(r2.getCell(20).value, 'restaurants');
  assert.equal(r2.getCell(21).value, 'Dhanmondi, Dhaka');
  assert.ok(r2.getCell(22).value instanceof Date);
  assert.equal(r2.getCell(23).value.hyperlink, 'https://www.spiceroute.com/logo.png');

  const r3 = ws.getRow(3);
  assert.equal(r3.getCell(2).value.text, 'Corner "Fresh" Bakery, Unit 2');
  assert.equal(r3.getCell(6).value, 'No');
  assert.ok(r3.getCell(7).value === '' || r3.getCell(7).value === null);
  assert.equal(r3.getCell(8).value.text, 'View logo');
  assert.equal(r3.getCell(8).value.hyperlink, 'https://cdn.example-bakery.net/logo.webp');
  assert.equal(r3.getCell(19).value, 'Google Places API');

  const summary = wb.getWorksheet('Summary');
  const summaryMap = new Map();
  for (let row = 5; row <= summary.rowCount; row += 1) {
    const label = summary.getCell(row, 2).value;
    const value = summary.getCell(row, 3).value;
    if (typeof label === 'string' && value !== null && value !== undefined) summaryMap.set(label, value);
  }
  assert.equal(summaryMap.get('Total leads'), 2);
  assert.equal(summaryMap.get('With phone number'), 1);
  assert.equal(summaryMap.get('With website'), 1);
  assert.equal(summaryMap.get('Without website'), 1);
  assert.equal(summaryMap.get('With email found'), 1);
  assert.equal(summaryMap.get('With logo'), 2);
  assert.equal(summaryMap.get('With description'), 1);
});

test('buildLeadsWorkbook handles an empty list without throwing', () => {
  const wb = buildLeadsWorkbook([], { generatedAt: new Date('2026-12-28T10:00:00.000Z') });
  assert.equal(wb.getWorksheet('Leads').rowCount, 1);
  assert.equal(wb.getWorksheet('Leads').autoFilter, null);
});

test('buildLeadsCsv produces an Excel-friendly BOM CSV with escaping and no binary logo column', async () => {
  const { leads } = await sampleLeads();
  const csv = buildLeadsCsv(leads);
  assert.ok(csv.startsWith('\ufeff'));
  const [headerLine, row1, row2] = csv.trim().split('\r\n');
  const header = headerLine.replace(/^\ufeff/, '');
  assert.ok(header.startsWith('#,Company Name,Category,Phone,Email(s),Has Website,Website,Description,Address,Rating,Reviews,Google Maps,Social Profiles,Business Status,Latitude,Longitude,Place ID,Source,Searched Category,Searched Location,Collected At,Logo URL'));
  assert.ok(!header.split(',').includes('Logo'));
  assert.ok(header.endsWith('Logo URL'));
  assert.match(row1, /^1,Spice Route,Restaurant,01730-944216,info@spiceroute\.com; bookings@spiceroute\.com,Yes,https:\/\/www\.spiceroute\.com\/,/);
  assert.match(row1, /"Modern Bangladeshi kitchen serving coastal recipes, with a warm dining room and daily lunch specials\."/);
  assert.match(row1, /Facebook: https:\/\/www\.facebook\.com\/spiceroutebd; Instagram: https:\/\/www\.instagram\.com\/spiceroutebd,Open,/);
  assert.match(row2, /^2,"Corner ""Fresh"" Bakery, Unit 2",Bakery,,,No,,/);
  assert.ok(row2.endsWith('https://cdn.example-bakery.net/logo.webp'));
});

test('exportFilename builds a clean timestamped filename', async () => {
  const { leads } = await sampleLeads();
  const name = exportFilename(leads, 'xlsx', new Date(2026, 11, 28, 9, 5));
  assert.equal(name, 'maplead-restaurants-Dhanmondi-Dhaka-20261228-0905.xlsx');
  assert.match(exportFilename([], 'csv', new Date(2026, 0, 2, 3, 4)), /^maplead-leads-20260102-0304\.csv$/);
});
