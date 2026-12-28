// Spelling suggestions for the "Category or business type" field.
// Suggestions are advisory only: the user can accept or ignore them, so unusual
// or local category names remain searchable exactly as typed.

export const CATEGORY_PHRASES = [
  'restaurants', 'restaurant', 'coffee shops', 'coffee shop', 'coffee', 'cafes', 'cafe',
  'fast food restaurants', 'fast food', 'pizza restaurants', 'bakeries', 'bakery',
  'bars', 'bar', 'tea houses', 'juice shops', 'ice cream shops', 'sweet shops',
  'grocery stores', 'supermarkets', 'convenience stores', 'department stores',
  'clothing stores', 'clothing store', 'shoe stores', 'jewelry stores', 'electronics stores',
  'furniture stores', 'hardware stores', 'bookstores', 'book stores', 'toy stores',
  'sports stores', 'gift shops', 'stationery stores', 'mobile phone stores', 'cell phone stores',
  'computer stores', 'computer repair services', 'pet stores', 'pet shops', 'florists', 'flower shops',
  'pharmacies', 'pharmacy', 'medical clinics', 'medical centers', 'dental clinics', 'dental clinic',
  'dentists', 'dentist', 'doctors', 'hospitals', 'diagnostic centers', 'veterinarians',
  'veterinary clinics', 'opticians', 'optical stores', 'physiotherapists', 'nursing homes',
  'real estate', 'real estate agencies', 'real estate agency', 'real estate agents', 'real estate agent',
  'property developers', 'law firms', 'lawyers', 'accountants', 'accounting firms',
  'insurance agencies', 'banks', 'financial services', 'travel agencies', 'travel agents',
  'tour operators', 'hotels', 'motels', 'resorts', 'guest houses', 'hostels', 'bed and breakfasts',
  'beauty salons', 'hair salons', 'barber shops', 'nail salons', 'spas', 'massage therapists',
  'gyms', 'fitness centers', 'yoga studios', 'sports clubs', 'swimming pools',
  'car repair shops', 'auto repair shops', 'car washes', 'car dealerships', 'auto dealerships',
  'car rental services', 'auto parts stores', 'used car dealers', 'motorcycle dealers',
  'plumbers', 'electricians', 'contractors', 'painters', 'carpenters', 'roofing contractors',
  'air conditioning repair', 'appliance repair', 'locksmiths', 'pest control services',
  'cleaning services', 'laundry services', 'dry cleaners', 'tailors', 'sewing shops',
  'landscaping services', 'moving companies', 'courier services', 'storage facilities',
  'photographers', 'event planners', 'wedding planners', 'catering services', 'printing services',
  'advertising agencies', 'software companies', 'employment agencies', 'security services',
  'schools', 'private schools', 'colleges', 'universities', 'kindergartens', 'day care centers',
  'child care centers', 'driving schools', 'music schools', 'tutors', 'libraries',
  'gift shops', 'hobby shops', 'pawn shops', 'liquor stores', 'tobacco shops', 'vape shops',
  'golf courses', 'bowling alleys', 'cinemas', 'night clubs', 'karaoke bars',
  'art galleries', 'museums', 'tourist attractions', 'parks', 'post offices', 'police stations',
  'gas stations', 'parking lots', 'bus stations', 'taxi services', 'delivery services',
  'wholesale stores', 'warehouses', 'factories', 'construction companies', 'home services',
];

function normalizePhrase(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Words worth correcting towards. Helper words ("care", "day", "air", …) are
// excluded so an unrecognised word like "cars" is not changed to "care".
const EXTRA_TARGET_WORDS = [
  'shop', 'shops', 'store', 'stores', 'agency', 'agencies', 'agent', 'agents',
  'clinic', 'clinics', 'center', 'centers', 'centre', 'centres', 'service', 'services',
  'office', 'offices', 'school', 'schools', 'salon', 'salons', 'house', 'houses',
  'station', 'stations', 'repair', 'repairs', 'planner', 'planners', 'therapist', 'therapists',
  'contractor', 'contractors', 'developer', 'developers', 'dealer', 'dealers', 'supplier', 'suppliers',
  'grocery', 'groceries', 'clothing', 'clothes', 'electronics', 'electronic', 'studio', 'studios',
  'club', 'clubs', 'firm', 'firms', 'florist', 'optician', 'veterinarian', 'accountant', 'kindergarten',
  'photographer', 'architect', 'architects', 'tailor', 'plumber', 'electrician', 'painter', 'carpenter',
  'beauty', 'dental', 'medical', 'hair', 'nail',
];

const NORMALIZED_PHRASES = [...new Set(CATEGORY_PHRASES.map(normalizePhrase).filter(Boolean))];
const PHRASE_SET = new Set(NORMALIZED_PHRASES);
const VOCABULARY = [...new Set(NORMALIZED_PHRASES.flatMap((phrase) => phrase.split(' ')))];
const VOCABULARY_SET = new Set(VOCABULARY);
const TARGET_VOCABULARY = [...new Set([
  ...NORMALIZED_PHRASES.filter((phrase) => !phrase.includes(' ')),
  ...EXTRA_TARGET_WORDS,
])];
const TARGET_VOCABULARY_SET = new Set(TARGET_VOCABULARY);

function maxDistanceForLength(length) {
  if (length <= 3) return 0;
  if (length <= 5) return 1;
  if (length <= 8) return 2;
  return 3;
}

export function damerauLevenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i += 1) dp[i][0] = i;
  for (let j = 0; j < cols; j += 1) dp[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[a.length][b.length];
}

function compareScore(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function bestPhraseMatch(normalized) {
  if (normalized.length < 4) return '';
  const words = normalized.split(' ').length;
  const maxDist = maxDistanceForLength(normalized.length);
  let best = null;
  for (const phrase of NORMALIZED_PHRASES) {
    if (phrase === normalized) return '';
    const [shorter, longer] = normalized.length <= phrase.length ? [normalized, phrase] : [phrase, normalized];
    if (longer === `${shorter}s` || longer === `${shorter}es`) continue;
    if (Math.abs(phrase.length - normalized.length) > maxDist) continue;
    if (Math.abs(phrase.split(' ').length - words) > 1) continue;
    const distance = damerauLevenshtein(normalized, phrase);
    if (distance === 0 || distance > maxDist) continue;
    const firstDiff = phrase[0] !== normalized[0];
    if (firstDiff && !(normalized.length >= 6 && distance === 1)) continue;
    const score = [distance, firstDiff ? 1 : 0, Math.abs(phrase.length - normalized.length)];
    if (!best || compareScore(score, best.score) < 0) best = { phrase, score };
  }
  return best?.phrase || '';
}

function correctTokens(tokens) {
  let changed = false;
  const corrected = tokens.map((token) => {
    if (token.length < 4 || VOCABULARY_SET.has(token) || TARGET_VOCABULARY_SET.has(token) || /\d/.test(token)) return token;
    const maxDist = maxDistanceForLength(token.length);
    let best = null;
    for (const candidate of TARGET_VOCABULARY) {
      if (Math.abs(candidate.length - token.length) > maxDist) continue;
      const distance = damerauLevenshtein(token, candidate);
      if (distance === 0 || distance > maxDist) continue;
      const firstDiff = candidate[0] !== token[0];
      if (firstDiff && !(token.length >= 6 && distance === 1)) continue;
      const score = [distance, firstDiff ? 1 : 0, Math.abs(candidate.length - token.length)];
      if (!best || compareScore(score, best.score) < 0) best = { candidate, score };
    }
    if (!best) return token;
    changed = true;
    return best.candidate;
  });
  return changed ? corrected.join(' ') : '';
}

/**
 * Return a corrected category phrase for a likely misspelling, or '' when the
 * input already looks known or no confident candidate exists.
 */
export function suggestCategorySpelling(query) {
  const normalized = normalizePhrase(query);
  if (!normalized || normalized.length < 4) return '';
  if (PHRASE_SET.has(normalized)) return '';

  const phraseMatch = bestPhraseMatch(normalized);
  const tokens = normalized.split(' ');
  const tokenMatch = tokens.every((token) => VOCABULARY_SET.has(token)) ? '' : correctTokens(tokens);

  if (phraseMatch && tokenMatch) {
    const phraseDistance = damerauLevenshtein(normalized, phraseMatch);
    const tokenDistance = damerauLevenshtein(normalized, tokenMatch);
    if (tokenDistance < phraseDistance) return tokenMatch;
    return phraseMatch;
  }
  return phraseMatch || tokenMatch || '';
}
