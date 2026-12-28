import test from 'node:test';
import assert from 'node:assert/strict';

import { damerauLevenshtein, suggestCategorySpelling } from '../src/lib/spelling.js';

test('suggestCategorySpelling leaves known categories untouched', () => {
  for (const value of ['restaurants', 'Coffee Shops', '  real estate agencies  ', 'dental clinics', 'cafe', 'café', 'plumber', 'beauty salon']) {
    assert.equal(suggestCategorySpelling(value), '', value);
  }
});

test('suggestCategorySpelling corrects common single-word and multi-word typos', () => {
  assert.equal(suggestCategorySpelling('resturant'), 'restaurant');
  assert.equal(suggestCategorySpelling('resturants'), 'restaurants');
  assert.equal(suggestCategorySpelling('restraunt'), 'restaurant');
  assert.equal(suggestCategorySpelling('cofee shops'), 'coffee shops');
  assert.equal(suggestCategorySpelling('real state agencies'), 'real estate agencies');
  assert.equal(suggestCategorySpelling('real state'), 'real estate');
  assert.equal(suggestCategorySpelling('clothing stor'), 'clothing store');
  assert.equal(suggestCategorySpelling('dental clininc'), 'dental clinic');
  assert.equal(suggestCategorySpelling('pharmcy'), 'pharmacy');
  assert.equal(suggestCategorySpelling('beauti salon'), 'beauty salon');
  assert.equal(suggestCategorySpelling('bakary'), 'bakery');
});

test('suggestCategorySpelling corrects a typo inside a longer query', () => {
  assert.equal(suggestCategorySpelling('cofee shops in gulshan'), 'coffee shops in gulshan');
});

test('suggestCategorySpelling stays quiet for unknown or unrelated input', () => {
  for (const value of ['', 'res', 'gym', 'zzzz', 'tiffin stall', 'restaurants in dhaka', 'cars', 'fast-food', '12345']) {
    assert.equal(suggestCategorySpelling(value), '', value);
  }
});

test('damerauLevenshtein counts insertions, deletions, substitutions and transpositions', () => {
  assert.equal(damerauLevenshtein('cafe', 'cafe'), 0);
  assert.equal(damerauLevenshtein('cafe', 'cafes'), 1);
  assert.equal(damerauLevenshtein('cafe', 'caf'), 1);
  assert.equal(damerauLevenshtein('cafe', 'cafe'), 0);
  assert.equal(damerauLevenshtein('form', 'from'), 1);
  assert.equal(damerauLevenshtein('kitten', 'sitting'), 3);
});
