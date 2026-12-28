// Location suggestions for the dashboard "Location" field.
// Common local areas appear immediately from POPULAR_LOCATIONS; OpenStreetMap
// Nominatim adds remote matches for arbitrary places and addresses.

export const NOMINATIM_SEARCH_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export const POPULAR_LOCATIONS = [
  'Dhanmondi, Dhaka', 'Gulshan 1, Dhaka', 'Gulshan 2, Dhaka', 'Banani, Dhaka', 'Baridhara, Dhaka',
  'Uttara, Dhaka', 'Mirpur, Dhaka', 'Mohammadpur, Dhaka', 'Bashundhara R/A, Dhaka', 'Badda, Dhaka',
  'Rampura, Dhaka', 'Khilgaon, Dhaka', 'Malibagh, Dhaka', 'Motijheel, Dhaka', 'Paltan, Dhaka',
  'Farmgate, Dhaka', 'Tejgaon, Dhaka', 'Shyamoli, Dhaka', 'Lalmatia, Dhaka', 'Kalabagan, Dhaka',
  'Jigatola, Dhaka', 'Green Road, Dhaka', 'Panthapath, Dhaka', 'Karwan Bazar, Dhaka', 'Moghbazar, Dhaka',
  'Eskaton, Dhaka', 'Aftabnagar, Dhaka', 'Merul Badda, Dhaka', 'Notun Bazar, Dhaka', 'Niketon, Dhaka',
  'New Market, Dhaka', 'Elephant Road, Dhaka', 'Wari, Dhaka', 'Old Dhaka', 'Chawkbazar, Dhaka',
  'Demra, Dhaka', 'Savar, Dhaka', 'Gazipur', 'Narayanganj', 'Chattogram',
  'Agrabad, Chattogram', 'GEC Circle, Chattogram', 'Pahartali, Chattogram', 'Khulna', 'Rajshahi',
  'Sylhet', 'Barishal', 'Rangpur', 'Mymensingh', 'Cox\'s Bazar',
  'Cumilla', 'Bogura', 'Jashore', 'Dinajpur', 'Pabna',
  'Tangail', 'Faridpur', 'Noakhali', 'Feni', 'Brahmanbaria',
  'Kishoreganj', 'Jamalpur', 'Sirajganj', 'Kushtia', 'Satkhira',
  'Bagerhat', 'Patuakhali', 'Bhola', 'Chandpur', 'Habiganj',
  'Moulvibazar', 'Sunamganj', 'Netrokona', 'Sherpur', 'Kurigram',
  'Lalmonirhat', 'Nilphamari', 'Thakurgaon', 'Panchagarh', 'Joypurhat',
  'Natore', 'Naogaon', 'Chapainawabganj', 'Rangamati', 'Khagrachhari', 'Bandarban',
];

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchLocalLocations(query, limit = 6) {
  const normalized = normalizeText(query);
  if (!normalized) return [];
  const tokens = normalized.split(' ');
  const firstToken = tokens[0];
  const scored = [];
  POPULAR_LOCATIONS.forEach((label, order) => {
    const haystack = normalizeText(label);
    if (!tokens.every((token) => haystack.includes(token))) return;
    let rank = 3;
    if (haystack === normalized) rank = 0;
    else if (haystack.startsWith(normalized)) rank = 1;
    else if (haystack.split(' ').some((word) => word.startsWith(firstToken))) rank = 2;
    scored.push({ label, rank, order });
  });
  scored.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return scored.slice(0, Math.max(0, limit)).map((item) => ({ label: item.label, value: item.label }));
}

function firstText(...values) {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
}

export function formatNominatimResult(result) {
  if (!result || typeof result !== 'object') return null;
  const address = result.address && typeof result.address === 'object' ? result.address : {};
  const displayParts = String(result.display_name || '').split(',').map((part) => part.trim()).filter(Boolean);
  const primary = firstText(
    result.name,
    address.neighbourhood, address.suburb, address.quarter, address.village, address.hamlet,
    address.town, address.city_district, address.city, displayParts[0],
  );
  const city = firstText(
    address.city, address.town, address.village, address.municipality, address.county, address.city_district,
  );
  const state = firstText(address.state, address.region, address.state_district);
  const country = firstText(address.country);

  const parts = [];
  const add = (value) => {
    const text = String(value || '').trim();
    if (!text || text.length > 80) return;
    if (parts.some((part) => part.toLowerCase() === text.toLowerCase())) return;
    parts.push(text);
  };
  add(primary);
  add(city);
  if (state && !(city && (state.toLowerCase().startsWith(city.toLowerCase()) || city.toLowerCase().startsWith(state.toLowerCase())))) {
    add(state);
  }
  add(country);
  if (!city && !state && !country && displayParts.length > 1) {
    parts.length = 0;
    add(displayParts[0]);
    add(displayParts[1]);
    add(displayParts[2]);
  }
  if (!parts.length && displayParts.length) {
    add(displayParts[0]);
    add(displayParts[1]);
    add(displayParts[displayParts.length - 1]);
  }
  if (!parts.length) return null;

  let label = parts.join(', ');
  while (label.length > 120 && parts.length > 1) {
    parts.pop();
    label = parts.join(', ');
  }
  if (label.length > 120) label = label.slice(0, 120).trimEnd();
  return { label, value: label };
}

export async function fetchLocationSuggestions(query, { signal, limit = 6 } = {}) {
  const q = String(query ?? '').trim();
  if (q.length < 2) return [];
  const url = `${NOMINATIM_SEARCH_ENDPOINT}?format=jsonv2&addressdetails=1&limit=${limit}&accept-language=en&q=${encodeURIComponent(q)}`;
  try {
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    const out = [];
    const seen = new Set();
    for (const result of data) {
      const item = formatNominatimResult(result);
      if (!item) continue;
      const key = item.value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
    return out;
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
}

export function mergeLocationSuggestions(local = [], remote = [], limit = 7) {
  const out = [];
  const add = (item) => {
    const value = String(item?.value || item?.label || '').trim();
    if (!value) return;
    const label = String(item?.label || value).trim();
    const key = value.toLowerCase();
    if (out.some((existing) => {
      const existingKey = existing.value.toLowerCase();
      return existingKey === key || key.startsWith(`${existingKey},`) || existingKey.startsWith(`${key},`);
    })) return;
    out.push({ label, value });
  };
  for (const item of local || []) add(item);
  for (const item of remote || []) add(item);
  return out.slice(0, Math.max(0, limit));
}
