// Excel (.xlsx) and CSV export built on ExcelJS. Produces a styled "Leads" sheet
// with embedded company logos, clickable links, filters and a summary sheet.

import ExcelJS from 'exceljs';
import { cleanText, displayDomain, isHttpUrl, leadDedupeKey, normalizeWebsiteUrl, timestampForFilename } from './utils.js';

export const SOCIAL_LABELS = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  twitter: 'X / Twitter',
  youtube: 'YouTube',
  tiktok: 'TikTok',
};

export const EXPORT_COLUMNS = [
  { header: '#', key: 'index', width: 5.5 },
  { header: 'Company Name', key: 'name', width: 30 },
  { header: 'Category', key: 'category', width: 20 },
  { header: 'Phone', key: 'phone', width: 18 },
  { header: 'Email(s)', key: 'emails', width: 28 },
  { header: 'Has Website', key: 'hasWebsite', width: 11 },
  { header: 'Website', key: 'website', width: 28 },
  { header: 'Logo', key: 'logo', width: 9.5 },
  { header: 'Description', key: 'description', width: 46 },
  { header: 'Address', key: 'address', width: 34 },
  { header: 'Rating', key: 'rating', width: 8 },
  { header: 'Reviews', key: 'reviews', width: 9 },
  { header: 'Google Maps', key: 'maps', width: 14 },
  { header: 'Social Profiles', key: 'socials', width: 32 },
  { header: 'Business Status', key: 'businessStatus', width: 18 },
  { header: 'Latitude', key: 'latitude', width: 11 },
  { header: 'Longitude', key: 'longitude', width: 11 },
  { header: 'Place ID', key: 'placeId', width: 26 },
  { header: 'Source', key: 'source', width: 18 },
  { header: 'Searched Category', key: 'searchCategory', width: 19 },
  { header: 'Searched Location', key: 'searchLocation', width: 22 },
  { header: 'Collected At', key: 'collectedAt', width: 18 },
  { header: 'Logo URL', key: 'logoUrl', width: 40 },
];

const COLORS = {
  ink: 'FF102A20',
  headerBg: 'FF0E3B2E',
  headerText: 'FFFFFFFF',
  accent: 'FF1F8A5B',
  zebra: 'FFF5F8F6',
  border: 'FFDDE5E0',
  link: 'FF0B63CE',
  yes: 'FF067647',
  no: 'FFB42318',
  muted: 'FF66756E',
  softGreen: 'FFE8F3EE',
};

const thinBorder = { style: 'thin', color: { argb: COLORS.border } };

export function socialLines(socials) {
  if (!socials || typeof socials !== 'object') return '';
  return Object.entries(SOCIAL_LABELS)
    .filter(([key]) => socials[key])
    .map(([key, label]) => `${label}: ${socials[key]}`)
    .join('\n');
}

export function collectedAtDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Plain row values in EXPORT_COLUMNS order (used by CSV and tests). */
export function leadToExportRecord(lead, index = 0) {
  const website = normalizeWebsiteUrl(lead.website || '');
  return {
    index: index + 1,
    name: cleanText(lead.name),
    category: cleanText(lead.category),
    phone: cleanText(lead.phone),
    emails: (lead.emails || []).join('\n'),
    hasWebsite: website ? 'Yes' : 'No',
    website,
    description: cleanText(lead.description),
    address: cleanText(lead.address),
    rating: typeof lead.rating === 'number' ? lead.rating : '',
    reviews: typeof lead.reviews === 'number' ? lead.reviews : '',
    maps: isHttpUrl(lead.googleMapsUrl) ? lead.googleMapsUrl : '',
    socials: socialLines(lead.socials),
    businessStatus: cleanText(lead.businessStatus || lead.hoursStatus || ''),
    latitude: typeof lead.latitude === 'number' ? lead.latitude : '',
    longitude: typeof lead.longitude === 'number' ? lead.longitude : '',
    placeId: cleanText(lead.placeId),
    source: cleanText(lead.source),
    searchCategory: cleanText(lead.searchCategory),
    searchLocation: cleanText(lead.searchLocation),
    collectedAt: collectedAtDate(lead.collectedAt),
    logoUrl: isHttpUrl(lead.logoUrl) ? lead.logoUrl : '',
  };
}

function estimateRowHeight(record) {
  const descLines = Math.ceil((record.description || '').length / 62);
  const addressLines = Math.ceil((record.address || '').length / 48);
  const socialLinesCount = (record.socials || '').split('\n').filter(Boolean).length;
  const emailLines = (record.emails || '').split('\n').filter(Boolean).length;
  const lines = Math.max(2, descLines, addressLines, socialLinesCount, emailLines);
  return Math.min(126, Math.max(40, lines * 14 + 10));
}

function styleDataRow(row, record, rowIndex, hasEmbeddedLogo) {
  row.height = estimateRowHeight(record);
  for (let colNumber = 1; colNumber <= EXPORT_COLUMNS.length; colNumber += 1) {
    const cell = row.getCell(colNumber);
    cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.ink } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder };
    if (rowIndex % 2 === 0) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.zebra } };
    }
  }

  const align = (col, horizontal) => {
    row.getCell(col).alignment = { vertical: 'middle', horizontal, wrapText: true };
  };
  align(1, 'center');
  align(8, 'center');
  align(11, 'center');
  align(12, 'center');
  align(16, 'center');
  align(17, 'center');

  const nameCell = row.getCell(2);
  nameCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.ink } };
  if (record.maps) {
    nameCell.value = { text: record.name || '(Unnamed business)', hyperlink: record.maps, tooltip: 'Open in Google Maps' };
        nameCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.ink }, underline: false };
  }

  const websiteCell = row.getCell(7);
  if (record.website) {
    websiteCell.value = { text: displayDomain(record.website), hyperlink: record.website, tooltip: record.website };
    websiteCell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.link }, underline: true };
  }

  const hasWebsiteCell = row.getCell(6);
  hasWebsiteCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: record.hasWebsite === 'Yes' ? COLORS.yes : COLORS.no } };
  hasWebsiteCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: record.hasWebsite === 'Yes' ? 'FFECFDF3' : 'FFFEF3F2' } };

  const emailCell = row.getCell(5);
  const emails = (record.emails || '').split('\n').filter(Boolean);
  if (emails.length === 1) {
    emailCell.value = { text: emails[0], hyperlink: `mailto:${emails[0]}`, tooltip: `Email ${emails[0]}` };
    emailCell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.link }, underline: true };
  } else if (emails.length > 1) {
    emailCell.value = emails.join('\n');
  }

  const logoCell = row.getCell(8);
  if (!hasEmbeddedLogo && record.logoUrl) {
    logoCell.value = { text: 'View logo', hyperlink: record.logoUrl, tooltip: record.logoUrl };
    logoCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.link }, underline: true };
    logoCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  }

  const mapsCell = row.getCell(13);
  if (record.maps) {
    mapsCell.value = { text: 'Open in Maps', hyperlink: record.maps, tooltip: record.maps };
    mapsCell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.link }, underline: true };
  }

  const statusCell = row.getCell(15);
  if (/closed/i.test(record.businessStatus)) {
    statusCell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.no } };
  } else if (/^(open|operational)/i.test(record.businessStatus)) {
    statusCell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.yes } };
  }

  const ratingCell = row.getCell(11);
  if (typeof record.rating === 'number') {
    ratingCell.numFmt = '0.0';
    ratingCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.ink } };
  }
  const reviewsCell = row.getCell(12);
  if (typeof record.reviews === 'number') {
    reviewsCell.numFmt = '#,##0';
  }
  const latCell = row.getCell(16);
  if (typeof record.latitude === 'number') latCell.numFmt = '0.000000';
  const lngCell = row.getCell(17);
  if (typeof record.longitude === 'number') lngCell.numFmt = '0.000000';
  const collectedCell = row.getCell(22);
  if (record.collectedAt) {
    collectedCell.numFmt = 'yyyy-mm-dd hh:mm';
    collectedCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: false };
  }

  const logoUrlCell = row.getCell(23);
  if (record.logoUrl) {
    logoUrlCell.value = { text: record.logoUrl, hyperlink: record.logoUrl, tooltip: 'Open logo image' };
    logoUrlCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.link }, underline: true };
  }
  const placeIdCell = row.getCell(18);
  placeIdCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.muted } };
}

function addSummarySheet(workbook, leads, generatedAt) {
  const ws = workbook.addWorksheet('Summary', {
    properties: { tabColor: { argb: 'FFF2B544' } },
    views: [{ showGridLines: false }],
  });
  ws.columns = [{ width: 4 }, { width: 34 }, { width: 22 }, { width: 22 }];

  const addTitle = (text, row) => {
    ws.mergeCells(row, 2, row, 4);
    const cell = ws.getCell(row, 2);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: COLORS.headerBg } };
    cell.alignment = { vertical: 'middle' };
    ws.getRow(row).height = 30;
  };
  const addKV = (label, value, row) => {
    const l = ws.getCell(row, 2);
    const v = ws.getCell(row, 3);
    l.value = label;
    v.value = value;
    l.font = { name: 'Calibri', size: 11, color: { argb: COLORS.muted } };
    v.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.ink } };
  };

  addTitle('MapLead — Export Summary', 2);
  ws.getCell(3, 2).value = 'Google Maps lead research · public data only';
  ws.getCell(3, 2).font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.muted } };

  const withPhone = leads.filter((l) => cleanText(l.phone)).length;
  const withSite = leads.filter((l) => normalizeWebsiteUrl(l.website)).length;
  const withEmail = leads.filter((l) => (l.emails || []).length > 0).length;
  const withLogo = leads.filter((l) => l.logoUrl).length;
  const withDesc = leads.filter((l) => cleanText(l.description)).length;

  const stats = [
    ['Total leads', leads.length],
    ['With phone number', withPhone],
    ['With website', withSite],
    ['Without website', leads.length - withSite],
    ['With email found', withEmail],
    ['With logo', withLogo],
    ['With description', withDesc],
    ['Generated at', new Date(generatedAt).toLocaleString()],
  ];
  let row = 5;
  for (const [label, value] of stats) {
    addKV(label, value, row);
    row += 1;
  }

  row += 1;
  ws.mergeCells(row, 2, row, 4);
  const header = ws.getCell(row, 2);
  header.value = 'Searches included';
  header.font = { name: 'Calibri', size: 12, bold: true, color: { argb: COLORS.headerBg } };
  row += 1;
  const searches = new Map();
  for (const lead of leads) {
    const key = `${lead.searchCategory || '—'} · ${lead.searchLocation || '—'} · ${lead.source || '—'}`;
    searches.set(key, (searches.get(key) || 0) + 1);
  }
  for (const [label, count] of searches) {
    addKV(label, count, row);
    row += 1;
  }
  if (!searches.size) addKV('No searches recorded', 0, row);

  row += 2;
  ws.mergeCells(row, 2, row, 4);
  const note = ws.getCell(row, 2);
  note.value = 'Emails and logos are collected only from publicly accessible websites. Blank fields mean data was not publicly available or the site could not be reached. Verify details before outreach.';
  note.font = { name: 'Calibri', size: 9, italic: true, color: { argb: COLORS.muted } };
  note.alignment = { wrapText: true, vertical: 'top' };
  ws.getRow(row).height = 42;
}

/**
 * Build an ExcelJS workbook for the given leads.
 * @param {Array} leads
 * @param {{logoImages?: Record<string, {base64:string, extension:string}>, generatedAt?: Date|string}} options
 */
export function buildLeadsWorkbook(leads, options = {}) {
  const { logoImages = {}, generatedAt = new Date() } = options;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MapLead';
  workbook.lastModifiedBy = 'MapLead';
  workbook.title = 'Google Maps leads';
  workbook.subject = 'Local business leads exported from MapLead';
  workbook.created = new Date(generatedAt);
  workbook.modified = new Date(generatedAt);

  const ws = workbook.addWorksheet('Leads', {
    properties: { tabColor: { argb: COLORS.headerBg } },
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1, activeCell: 'C2' }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = EXPORT_COLUMNS.map((col) => ({ header: col.header, key: col.key, width: col.width }));

  const header = ws.getRow(1);
  header.height = 30;
  header.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.headerText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: thinBorder, left: thinBorder, right: thinBorder,
      bottom: { style: 'medium', color: { argb: COLORS.accent } },
    };
  });

  const embeddedCount = { value: 0 };
  leads.forEach((lead, i) => {
    const record = leadToExportRecord(lead, i);
    const row = ws.addRow([record.index, record.name, record.category, record.phone, record.emails, record.hasWebsite, record.website, '', record.description, record.address, record.rating, record.reviews, record.maps, record.socials, record.businessStatus, record.latitude, record.longitude, record.placeId, record.source, record.searchCategory, record.searchLocation, record.collectedAt, record.logoUrl]);
    const rowNumber = row.number;

    const logo = logoImages[lead.id] || logoImages[leadDedupeKey(lead)];
    let hasEmbeddedLogo = false;
    if (logo?.base64) {
      try {
        const extension = ['png', 'jpeg', 'jpg', 'gif'].includes(String(logo.extension || '').toLowerCase())
          ? String(logo.extension).toLowerCase().replace('jpg', 'jpeg')
          : 'png';
        const imageId = workbook.addImage({ base64: logo.base64, extension });
        ws.addImage(imageId, {
          tl: { col: 7 + 0.18, row: rowNumber - 1 + 0.1 },
          ext: { width: 46, height: 46 },
        });
        hasEmbeddedLogo = true;
        embeddedCount.value += 1;
      } catch {
        hasEmbeddedLogo = false;
      }
    }
    styleDataRow(row, record, i + 1, hasEmbeddedLogo);
  });

  if (leads.length > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: leads.length + 1, column: EXPORT_COLUMNS.length } };
  }
  addSummarySheet(workbook, leads, generatedAt);
  workbook.__mapleadStats = { embeddedLogos: embeddedCount.value };
  return workbook;
}

/** Build an .xlsx file and return its bytes (Uint8Array-compatible ArrayBuffer/Buffer). */
export async function buildLeadsXlsx(leads, options = {}) {
  const workbook = buildLeadsWorkbook(leads, options);
  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer, stats: workbook.__mapleadStats || { embeddedLogos: 0 } };
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildLeadsCsv(leads) {
  const headers = EXPORT_COLUMNS.filter((c) => c.key !== 'logo').map((c) => c.header);
  const lines = [headers.map(csvEscape).join(',')];
  leads.forEach((lead, i) => {
    const record = leadToExportRecord(lead, i);
    const values = EXPORT_COLUMNS.filter((c) => c.key !== 'logo').map((col) => {
      let value = record[col.key];
      if (col.key === 'collectedAt' && value instanceof Date) value = value.toISOString();
      if (col.key === 'emails' || col.key === 'socials') value = String(value || '').replace(/\n/g, '; ');
      return csvEscape(value);
    });
    lines.push(values.join(','));
  });
  return `\ufeff${lines.join('\r\n')}\r\n`;
}

export function exportFilename(leads, ext, date = new Date()) {
  const first = leads[0] || {};
  const category = cleanText(first.searchCategory || 'leads').replace(/[^\w]+/g, '-').slice(0, 28);
  const location = cleanText(first.searchLocation || '').replace(/[^\w]+/g, '-').slice(0, 24);
  const parts = ['maplead', category, location, timestampForFilename(date)].filter(Boolean);
  return `${parts.join('-').replace(/-+/g, '-')}.${ext}`;
}
