// MapLead dashboard controller.
// Orchestrates Google Maps scraping (via a background Maps tab), official Places API
// searches, website enrichment, and Excel/CSV export.

import {
  MAPS_MAX_RESULTS,
  PLACES_MAX_RESULTS,
  buildSearchQuery,
  clamp,
  cleanText,
  createLead,
  displayDomain,
  escapeHtml,
  humanDuration,
  isHttpUrl,
  leadDedupeKey,
  mapsSearchUrl,
  mergeLeads,
  normalizeWebsiteUrl,
  truncate,
  uid,
} from './lib/utils.js';
import { enrichLeads } from './lib/enrichment.js';
import { explainPlacesError, searchPlacesApi } from './lib/places-api.js';
import { buildLeadsCsv, buildLeadsXlsx, exportFilename } from './lib/xlsx-export.js';
import { prepareLogoImages } from './lib/logo-embed.js';
import { suggestCategorySpelling } from './lib/spelling.js';
import { fetchLocationSuggestions, mergeLocationSuggestions, searchLocalLocations } from './lib/locations.js';
import { fetchServerLeads, normalizeServerUrl, SyncError } from './lib/sync.js';

const STORAGE_KEYS = {
  settings: 'maplead.settings.v1',
  leads: 'maplead.leads.v1',
};
const PAGE_SIZE_OPTIONS = [25, 50, 100, 'all'];
const DEFAULT_SETTINGS = {
  source: 'maps',
  maxResults: 120,
  apiKey: '',
  wantEmails: true,
  wantLogo: true,
  wantDescription: true,
  autoClose: true,
  keyword: '',
  location: '',
  serverUrl: '',
  serverToken: '',
  pageSize: 25,
};
const PHASE_STEPS = {
  maps: ['Load listings', 'Read details', 'Enrich websites'],
  places: ['Locate area', 'Search places', 'Enrich websites'],
};
const QUICK_FILTERS = ['all', 'email', 'website', 'no_website', 'phone'];
const LOCATION_SUGGESTION_LIMIT = 7;
const locationSuggestionCache = new Map();

const state = {
  leads: [],
  settings: { ...DEFAULT_SETTINGS },
  filter: { text: '', quick: 'all' },
  selected: new Set(),
  page: 1,
  currentFiltered: [],
  activeJob: null,
  lastResult: null,
  exporting: false,
  syncing: false,
  lastSyncAt: 0,
  syncError: '',
  selfTab: null,
  lastFocusToastAt: 0,
  saveTimer: null,
  settingsSaveTimer: null,
  progressTimer: null,
  resultsTimer: null,
  searchTimer: null,
  spellDismissedFor: '',
  locationSuggest: { items: [], activeIndex: -1, query: '', loading: false },
  locationSuggestTimer: null,
  locationAbort: null,
  locationSuggestSeq: 0,
};

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function icon(name, extraClass = '') {
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function fmt(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function currentSource() {
  return document.querySelector('input[name="source"]:checked')?.value === 'places' ? 'places' : 'maps';
}

// ---------- Theme (dark by default, remembered locally) ----------

function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function syncThemeToggle() {
  const isDark = currentTheme() === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const btn = $('themeToggle');
  if (!btn) return;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
  btn.setAttribute('aria-pressed', String(isDark));
}

function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    window.localStorage.setItem('maplead-theme', next);
  } catch {
    /* storage blocked: theme still applies for this session */
  }
  syncThemeToggle();
}

// ---------- Storage ----------

function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  const source = s.source === 'places' ? 'places' : 'maps';
  return {
    source,
    maxResults: clamp(s.maxResults, 1, source === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS),
    apiKey: String(s.apiKey || '').slice(0, 220),
    wantEmails: s.wantEmails !== false,
    wantLogo: s.wantLogo !== false,
    wantDescription: s.wantDescription !== false,
    autoClose: s.autoClose !== false,
    keyword: String(s.keyword || '').slice(0, 90),
    location: String(s.location || '').slice(0, 120),
    serverUrl: normalizeServerUrl(s.serverUrl || ''),
    serverToken: String(s.serverToken || '').slice(0, 220),
    pageSize: PAGE_SIZE_OPTIONS.includes(s.pageSize) ? s.pageSize : 25,
  };
}

function readFormSettings() {
  const source = currentSource();
  const max = source === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS;
  return {
    source,
    maxResults: clamp($('maxResults').value || (source === 'maps' ? 120 : 120), 1, max),
    apiKey: $('apiKey').value.trim(),
    wantEmails: $('wantEmails').checked,
    wantLogo: $('wantLogo').checked,
    wantDescription: $('wantDescription').checked,
    autoClose: $('autoClose').checked,
    keyword: $('keyword').value,
    location: $('location').value,
    serverUrl: $('serverUrl') ? $('serverUrl').value.trim() : '',
    serverToken: $('serverToken') ? $('serverToken').value.trim() : '',
    pageSize: readPageSize(),
  };
}

function readPageSize() {
  const select = $('pageSize');
  if (!select) return 25;
  if (select.value === 'all') return 'all';
  const size = Number(select.value);
  return PAGE_SIZE_OPTIONS.includes(size) ? size : 25;
}

function applySettingsToForm() {
  const s = state.settings;
  document.querySelectorAll('input[name="source"]').forEach((radio) => {
    radio.checked = radio.value === s.source;
  });
  $('keyword').value = s.keyword || '';
  $('location').value = s.location || '';
  $('apiKey').value = s.apiKey || '';
  $('maxResults').value = s.maxResults;
  $('wantEmails').checked = s.wantEmails;
  $('wantLogo').checked = s.wantLogo;
  $('wantDescription').checked = s.wantDescription;
  $('autoClose').checked = s.autoClose;
  if ($('serverUrl')) $('serverUrl').value = s.serverUrl || '';
  if ($('serverToken')) $('serverToken').value = s.serverToken || '';
  if ($('pageSize')) $('pageSize').value = String(s.pageSize);
  updateSourceUi();
  updateClearButtons();
  updateMaxButtons();
  updateSpellSuggestion();
  updateSyncUi();
}

async function loadStoredState() {
  try {
    const data = await chrome.storage.local.get([STORAGE_KEYS.settings, STORAGE_KEYS.leads]);
    if (data[STORAGE_KEYS.settings]) state.settings = sanitizeSettings(data[STORAGE_KEYS.settings]);
    if (Array.isArray(data[STORAGE_KEYS.leads])) {
      state.leads = data[STORAGE_KEYS.leads]
        .filter((item) => item && typeof item === 'object')
        .map((item) => createLead(item));
    }
  } catch (error) {
    console.warn('MapLead: could not read saved data', error);
  }
}

function setSaveState(kind) {
  const el = $('saveState');
  const text = $('saveStateText');
  if (!el || !text) return;
  el.classList.toggle('is-saving', kind === 'saving');
  el.classList.toggle('is-error', kind === 'error');
  text.textContent = kind === 'saving' ? 'Saving…' : kind === 'error' ? 'Not saved' : 'Saved locally';
}

async function saveLeadsNow() {
  if (state.leadsSavePromise) return state.leadsSavePromise;
  setSaveState('saving');
  const run = (async () => {
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.leads]: state.leads });
      setSaveState('saved');
    } catch (error) {
      console.warn('MapLead: could not save leads', error);
      setSaveState('error');
      throw error;
    }
  })();
  state.leadsSavePromise = run;
  try {
    await run;
  } finally {
    state.leadsSavePromise = null;
  }
}

function scheduleSaveLeads() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    // If a save is already running, try again once it settles.
    (state.leadsSavePromise ? state.leadsSavePromise.catch(() => {}).then(() => saveLeadsNow()) : saveLeadsNow()).catch(() => {});
  }, 500);
}

function scheduleSaveSettings() {
  clearTimeout(state.settingsSaveTimer);
  state.settingsSaveTimer = setTimeout(async () => {
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.settings]: state.settings });
    } catch (error) {
      console.warn('MapLead: could not save settings', error);
    }
  }, 350);
}

// ---------- Form helpers ----------

function selectedFieldError(fieldId, errorId, message) {
  const field = $(fieldId);
  const err = $(errorId);
  if (!field || !err) return;
  field.classList.toggle('has-error', Boolean(message));
  err.hidden = !message;
  err.textContent = message || '';
}

function clearAllErrors() {
  selectedFieldError('keywordField', 'keywordError', '');
  selectedFieldError('locationField', 'locationError', '');
  selectedFieldError('apiKeyField', 'apiKeyError', '');
}

function clearErrorOnInput(fieldId, errorId) {
  selectedFieldError(fieldId, errorId, '');
  state.settings = { ...state.settings, ...readFormSettings() };
  scheduleSaveSettings();
}

function updateClearButtons() {
  const kwClear = $('keywordClear');
  const locClear = $('locationClear');
  if (kwClear) kwClear.hidden = !$('keyword').value;
  if (locClear) locClear.hidden = !$('location').value;
}

function updateSpellSuggestion() {
  const box = $('keywordSuggestion');
  const btn = $('keywordSuggestionBtn');
  const input = $('keyword');
  if (!box || !btn || !input) return;
  const raw = input.value;
  const suggestion = suggestCategorySpelling(raw);
  if (!suggestion || (state.spellDismissedFor && state.spellDismissedFor === raw)) {
    box.hidden = true;
    btn.textContent = '';
    btn.removeAttribute('aria-label');
    return;
  }
  btn.textContent = suggestion;
  btn.setAttribute('aria-label', `Use suggested spelling: ${suggestion}`);
  box.hidden = false;
}

function cancelLocationRequest() {
  if (state.locationSuggestTimer) {
    clearTimeout(state.locationSuggestTimer);
    state.locationSuggestTimer = null;
  }
  if (state.locationAbort) {
    try { state.locationAbort.abort(); } catch { /* ignore */ }
    state.locationAbort = null;
  }
  state.locationSuggestSeq += 1;
}

function closeLocationSuggestions() {
  cancelLocationRequest();
  state.locationSuggest = { items: [], activeIndex: -1, query: '', loading: false };
  const list = $('locationSuggestions');
  const input = $('location');
  if (list) {
    list.hidden = true;
    list.innerHTML = '';
  }
  if (input) {
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
}

function renderLocationSuggestions() {
  const list = $('locationSuggestions');
  const input = $('location');
  if (!list || !input) return;
  const { items, activeIndex, loading } = state.locationSuggest;
  if (!items.length && !loading) {
    list.hidden = true;
    list.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    return;
  }
  const rows = items.map((item, index) => `
    <button type="button" class="suggest-item${index === activeIndex ? ' is-active' : ''}" role="option" id="locationOption${index}" data-index="${index}" aria-selected="${index === activeIndex}">
      <svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg>
      <span class="suggest-item-label">${escapeHtml(item.label)}</span>
    </button>`).join('');
  const status = loading ? '<div class="suggest-status" role="presentation">Searching locations…</div>' : '';
  list.innerHTML = rows + status;
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (activeIndex >= 0 && items[activeIndex]) {
    input.setAttribute('aria-activedescendant', `locationOption${activeIndex}`);
    list.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView?.({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}

function cacheLocationSuggestions(query, items) {
  if (locationSuggestionCache.size >= 40) {
    const oldestKey = locationSuggestionCache.keys().next().value;
    locationSuggestionCache.delete(oldestKey);
  }
  locationSuggestionCache.set(query.toLowerCase(), items);
}

async function loadRemoteLocationSuggestions(query, seq) {
  if (seq !== state.locationSuggestSeq || state.locationSuggest.query !== query) return;
  const controller = new AbortController();
  state.locationAbort = controller;
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const remote = await fetchLocationSuggestions(query, { signal: controller.signal, limit: LOCATION_SUGGESTION_LIMIT });
    if (seq !== state.locationSuggestSeq || state.locationSuggest.query !== query) return;
    cacheLocationSuggestions(query, remote);
    state.locationSuggest.items = mergeLocationSuggestions(
      state.locationSuggest.items,
      remote,
      LOCATION_SUGGESTION_LIMIT,
    );
    state.locationSuggest.loading = false;
    if (state.locationSuggest.activeIndex >= state.locationSuggest.items.length) {
      state.locationSuggest.activeIndex = -1;
    }
    renderLocationSuggestions();
  } catch {
    if (seq !== state.locationSuggestSeq || state.locationSuggest.query !== query) return;
    state.locationSuggest.loading = false;
    renderLocationSuggestions();
  } finally {
    clearTimeout(timeout);
    if (state.locationAbort === controller) state.locationAbort = null;
  }
}

function queueLocationSuggestions({ immediate = false } = {}) {
  cancelLocationRequest();
  const input = $('location');
  if (!input) return;
  const query = cleanText(input.value);
  if (query.length < 2) {
    closeLocationSuggestions();
    return;
  }
  const local = searchLocalLocations(query, LOCATION_SUGGESTION_LIMIT);
  const cached = locationSuggestionCache.get(query.toLowerCase());
  if (cached) {
    state.locationSuggest = {
      items: mergeLocationSuggestions(local, cached, LOCATION_SUGGESTION_LIMIT),
      activeIndex: -1,
      query,
      loading: false,
    };
    renderLocationSuggestions();
    return;
  }
  state.locationSuggest = { items: local, activeIndex: -1, query, loading: true };
  renderLocationSuggestions();
  const seq = state.locationSuggestSeq;
  state.locationSuggestTimer = setTimeout(() => {
    state.locationSuggestTimer = null;
    loadRemoteLocationSuggestions(query, seq);
  }, immediate ? 0 : 380);
}

function selectLocationSuggestion(item) {
  if (!item) return;
  const input = $('location');
  if (!input) return;
  const value = String(item.value || item.label || '').slice(0, 120);
  closeLocationSuggestions();
  input.value = value;
  updateClearButtons();
  selectedFieldError('locationField', 'locationError', '');
  state.settings = { ...state.settings, ...readFormSettings() };
  scheduleSaveSettings();
  input.focus();
  try { input.setSelectionRange(value.length, value.length); } catch { /* ignore */ }
}

function updateMaxButtons() {
  const input = $('maxResults');
  const max = Number(input.max) || (currentSource() === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS);
  const value = Number(input.value) || 0;
  $('maxMinus').disabled = value <= 1;
  $('maxPlus').disabled = value >= max;
}

function updateSourceUi() {
  const source = currentSource();
  document.querySelectorAll('.source-option').forEach((el) => {
    el.classList.toggle('active', el.dataset.source === source);
  });
  $('apiKeyRow').hidden = source !== 'places';
  $('autoCloseWrap').hidden = source !== 'maps';
  const maxInput = $('maxResults');
  maxInput.max = String(source === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS);
  $('maxHint').textContent = source === 'maps'
    ? 'Google Maps shows up to 120 listings per search.'
    : 'Places mode splits busy areas for deeper coverage (up to 600; more API calls may apply).';
  if (Number(maxInput.value) > Number(maxInput.max)) maxInput.value = maxInput.max;
  if (!Number(maxInput.value) || Number(maxInput.value) < 1) maxInput.value = source === 'maps' ? 120 : 120;
  updateMaxButtons();
  if (source !== 'places') setApiKeyVisibility(false);
}

function setApiKeyVisibility(visible) {
  const input = $('apiKey');
  const btn = $('toggleApiKey');
  if (!input || !btn) return;
  input.type = visible ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(visible));
  btn.setAttribute('aria-label', visible ? 'Hide API key' : 'Show API key');
  btn.innerHTML = icon(visible ? 'eye-off' : 'eye');
}

// ---------- Laravel Lead Manager sync ----------

function setServerTokenVisibility(visible) {
  const input = $('serverToken');
  const btn = $('toggleServerToken');
  if (!input || !btn) return;
  input.type = visible ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(visible));
  btn.setAttribute('aria-label', visible ? 'Hide sync token' : 'Show sync token');
  btn.innerHTML = icon(visible ? 'eye-off' : 'eye');
}

function setSyncStatus(kind, text) {
  const wrap = $('syncState');
  const label = $('syncStateText');
  if (!wrap || !label) return;
  wrap.classList.remove('is-ok', 'is-error', 'is-busy');
  if (kind === 'ok') wrap.classList.add('is-ok');
  else if (kind === 'error') wrap.classList.add('is-error');
  else if (kind === 'busy') wrap.classList.add('is-busy');
  label.textContent = text;
}

function showSyncError(message) {
  const el = $('syncError');
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || '';
}

function updateSyncUi() {
  const busy = state.syncing;
  const btn = $('syncNowBtn');
  const btnText = $('syncBtnText');
  if (btn) btn.disabled = busy || Boolean(state.activeJob);
  if (btnText) btnText.textContent = busy ? 'Syncing…' : 'Sync leads';

  if (busy) {
    setSyncStatus('busy', 'Syncing…');
    return;
  }
  if (state.syncError) {
    setSyncStatus('error', 'Sync failed');
    return;
  }
  const configured = Boolean(state.settings.serverUrl && state.settings.serverToken);
  if (state.lastSyncAt) {
    const time = new Date(state.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setSyncStatus('ok', `Synced at ${time}`);
  } else if (configured) {
    setSyncStatus('off', 'Ready to sync');
  } else {
    setSyncStatus('off', 'Not connected');
  }
}

async function syncFromServer({ silent = false } = {}) {
  if (state.syncing) return;
  if (state.activeJob) {
    if (!silent) showToast('Wait for the current collection job to finish before syncing.', 'warn');
    return;
  }

  const settings = readFormSettings();
  const serverUrl = normalizeServerUrl(settings.serverUrl);
  const token = settings.serverToken;

  if (!serverUrl || !token) {
    state.syncError = '';
    showSyncError('');
    updateSyncUi();
    if (!silent) {
      showSyncError('Enter your Lead Manager URL and sync token first.');
      (settings.serverUrl ? $('serverToken') : $('serverUrl')).focus();
    }
    return;
  }

  state.syncing = true;
  state.syncError = '';
  showSyncError('');
  updateSyncUi();

  try {
    const incoming = await fetchServerLeads({ serverUrl, token });
    const merged = mergeLeads(state.leads, incoming);
    const changed = merged.added + merged.updated;
    const before = state.leads.length;
    state.leads = merged.leads;
    state.lastSyncAt = Date.now();
    state.syncError = '';
    if (changed > 0 || state.leads.length !== before) {
      await saveLeadsNow().catch(() => {});
    }
    renderAll();
    if (!silent || changed > 0) {
      const detail = changed > 0
        ? `${fmt(merged.added)} added, ${fmt(merged.updated)} updated`
        : 'already up to date';
      showToast(
        `Lead Manager sync: ${fmt(incoming.length)} lead${incoming.length === 1 ? '' : 's'} from server — ${detail}.`,
        'success',
      );
    }
  } catch (error) {
    const message = error instanceof SyncError ? error.message : error?.message || 'Sync failed.';
    state.syncError = message;
    showSyncError(message);
    if (!silent) showToast(`Sync failed: ${message}`, 'error');
  } finally {
    state.syncing = false;
    updateSyncUi();
  }
}

function validateForm() {
  clearAllErrors();
  const settings = readFormSettings();
  const keyword = cleanText($('keyword').value);
  const location = cleanText($('location').value);
  let firstInvalid = null;

  if (!keyword) {
    selectedFieldError('keywordField', 'keywordError', 'Enter a category or business type — for example, “restaurants”.');
    firstInvalid = firstInvalid || $('keyword');
  } else if (keyword.length < 2) {
    selectedFieldError('keywordField', 'keywordError', 'Please enter at least 2 characters.');
    firstInvalid = firstInvalid || $('keyword');
  }
  if (!location) {
    selectedFieldError('locationField', 'locationError', 'Enter a location — for example, “Dhanmondi, Dhaka”.');
    firstInvalid = firstInvalid || $('location');
  } else if (location.length < 2) {
    selectedFieldError('locationField', 'locationError', 'Please enter at least 2 characters.');
    firstInvalid = firstInvalid || $('location');
  }
  if (settings.source === 'places' && !settings.apiKey) {
    selectedFieldError('apiKeyField', 'apiKeyError', 'Add your Google API key, or switch to the free Google Maps source.');
    firstInvalid = firstInvalid || $('apiKey');
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return null;
  }
  return { keyword, location, settings };
}

function updateStartButton() {
  const btn = $('startBtn');
  if (!btn) return;
  if (state.activeJob) {
    const enriching = state.activeJob.phase === 'enriching';
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span id="startBtnText">${enriching ? 'Enriching…' : 'Collecting…'}</span>`;
    return;
  }
  const label = state.leads.length ? 'Add more leads' : 'Collect leads';
  btn.innerHTML = `${icon('search')}<span id="startBtnText">${label}</span><span class="kbd" aria-hidden="true">Ctrl ↵</span>`;
}

function syncBusyState() {
  const busy = Boolean(state.activeJob);
  if (busy) closeLocationSuggestions();
  const fieldset = $('searchFields');
  if (fieldset) {
    fieldset.disabled = busy;
    fieldset.classList.toggle('is-busy', busy);
  }
  const btn = $('startBtn');
  if (btn) btn.disabled = busy;
  updateStartButton();
  updateMaxButtons();
  updateSyncUi();
}

function applyQuickPick(keyword, location, { focusStart = false } = {}) {
  if (state.activeJob) return;
  closeLocationSuggestions();
  $('keyword').value = keyword;
  $('location').value = location;
  state.spellDismissedFor = '';
  clearAllErrors();
  updateClearButtons();
  updateSpellSuggestion();
  state.settings = { ...state.settings, ...readFormSettings() };
  scheduleSaveSettings();
  if (focusStart) {
    $('searchCard')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    $('startBtn').focus({ preventScroll: true });
  } else {
    $('startBtn').focus({ preventScroll: true });
  }
}

// ---------- Toasts & dialogs ----------

function showToast(message, type = 'info') {
  const stack = $('toastStack');
  if (!stack) return;
  while (stack.children.length >= 4) stack.firstElementChild.remove();
  const div = document.createElement('div');
  div.className = `toast ${type}`;
  const iconName = type === 'success' ? 'check' : type === 'error' || type === 'warn' ? 'alert' : 'info';
  div.innerHTML = `${icon(iconName)}<span></span>`;
  div.querySelector('span').textContent = message;
  stack.appendChild(div);
  setTimeout(() => {
    div.classList.add('out');
    setTimeout(() => div.remove(), 260);
  }, 4800);
}

function openConfirmClear() {
  if (state.activeJob || !state.leads.length) return;
  const count = state.leads.length;
  $('confirmTitle').textContent = 'Clear all leads?';
  $('confirmText').textContent = `This removes all ${fmt(count)} collected lead${count === 1 ? '' : 's'} from this browser. It can't be undone.`;
  $('confirmOkBtn').textContent = 'Clear all';
  $('confirmDialog').showModal();
}

// ---------- Job lifecycle ----------

function createJob({ keyword, location, settings }) {
  const queryText = buildSearchQuery(keyword, location);
  const sourceLabel = settings.source === 'maps' ? 'Google Maps' : 'Google Places API';
  return {
    id: uid('job'),
    source: settings.source,
    keyword,
    location,
    queryText,
    maxResults: settings.maxResults,
    apiKey: settings.apiKey,
    wantEmails: settings.wantEmails,
    wantLogo: settings.wantLogo,
    wantDescription: settings.wantDescription,
    autoClose: settings.autoClose,
    meta: {
      source: sourceLabel,
      searchQuery: queryText,
      searchCategory: keyword,
      searchLocation: location,
    },
    leads: [],
    seenKeys: new Set(),
    tabId: null,
    tabWindowId: null,
    port: null,
    phase: settings.source === 'maps' ? 'launching' : 'geocoding',
    stageIndex: 0,
    processed: 0,
    total: 0,
    found: 0,
    sent: 0,
    failed: 0,
    enrichProcessed: 0,
    enrichTotal: 0,
    emailsNew: 0,
    logosNew: 0,
    descsNew: 0,
    message: settings.source === 'maps' ? 'Opening Google Maps…' : 'Starting Google Places search…',
    startedAt: Date.now(),
    cancelled: false,
    cancelling: false,
    sourceSettled: false,
    sourceFinished: false,
    finalized: false,
    error: null,
    result: null,
    abort: null,
    enrichAbort: null,
    resolveSource: null,
    enrichRan: false,
    enrichSummary: null,
    enrichmentSkipped: false,
    added: 0,
    duplicates: 0,
    mapsTabKept: false,
  };
}

function resolveSourceOnce(job, value) {
  if (job.sourceSettled) return;
  job.sourceSettled = true;
  try { job.resolveSource?.(value); } catch { /* ignore */ }
}

function addLeadToJob(job, rawLead) {
  const lead = createLead(rawLead, job.meta);
  const key = leadDedupeKey(lead);
  if (job.seenKeys.has(key)) return false;
  job.seenKeys.add(key);
  job.leads.push(lead);
  return true;
}

function addLeadsToJob(job, rawLeads) {
  let added = 0;
  for (const raw of rawLeads || []) {
    if (addLeadToJob(job, raw)) added += 1;
  }
  return added;
}

async function launchMapsSource(job) {
  job.phase = 'launching';
  job.stageIndex = 0;
  job.message = 'Opening Google Maps…';
  scheduleProgressRender();

  let tab;
  try {
    tab = await chrome.tabs.create({
      url: mapsSearchUrl(job.keyword, job.location),
      active: true,
      ...(state.selfTab?.windowId !== undefined ? { windowId: state.selfTab.windowId } : {}),
    });
    job.tabId = tab.id;
    job.tabWindowId = tab.windowId;
  } catch (error) {
    job.error = { message: `Could not open a Google Maps tab: ${error?.message || 'unknown error'}`, code: 'tab_create_failed', needsAttention: false };
    resolveSourceOnce(job, { error: job.error });
    return;
  }

  const start = Date.now();
  let ready = false;
  while (!job.cancelled && Date.now() - start < 60000) {
    let current;
    try {
      current = await chrome.tabs.get(job.tabId);
    } catch {
      job.error = { message: 'The Google Maps tab was closed before collection started.', code: 'tab_closed', needsAttention: false };
      resolveSourceOnce(job, { error: job.error });
      return;
    }
    if (current.status === 'complete' && current.url && /^https?:/i.test(current.url)) {
      ready = true;
      break;
    }
    await sleep(400);
  }
  if (job.cancelled) {
    resolveSourceOnce(job, { cancelled: true });
    return;
  }
  if (!ready) {
    job.error = {
      message: 'Google Maps took too long to open. Check your internet connection, or finish any Google consent/captcha prompt in the Maps tab and try again.',
      code: 'tab_timeout',
      needsAttention: true,
    };
    resolveSourceOnce(job, { error: job.error });
    return;
  }

  try {
    await chrome.scripting.executeScript({ target: { tabId: job.tabId }, files: ['content-maps.js'] });
    const port = chrome.tabs.connect(job.tabId, { name: `maplead-job-${job.id}` });
    job.port = port;
    port.onMessage.addListener((msg) => onMapsMessage(job, msg));
    port.onDisconnect.addListener(() => onMapsDisconnect(job));
    port.postMessage({
      type: 'START',
      jobId: job.id,
      keyword: job.keyword,
      location: job.location,
      queryText: job.queryText,
      maxResults: job.maxResults,
    });
  } catch (error) {
    job.error = {
      message: `Could not start reading Google Maps (${error?.message || 'the page may still be loading'}). Try again — if it keeps failing, reload the extension.`,
      code: 'launch_failed',
      needsAttention: true,
    };
    resolveSourceOnce(job, { error: job.error });
  }
}

function onMapsMessage(job, msg) {
  if (!msg || msg.jobId !== job.id || job.finalized) return;
  switch (msg.type) {
    case 'MAPLEAD_PROGRESS': {
      if (msg.phase) job.phase = msg.phase;
      if (msg.found !== undefined) job.found = Math.max(job.found, Number(msg.found) || 0);
      if (msg.total !== undefined) job.total = Number(msg.total) || 0;
      if (msg.processed !== undefined) job.processed = Number(msg.processed) || 0;
      if (msg.sent !== undefined) job.sent = Number(msg.sent) || 0;
      if (msg.failed !== undefined) job.failed = Number(msg.failed) || 0;
      if (msg.message) job.message = msg.message;
      job.stageIndex = job.phase === 'details' ? 1 : job.stageIndex;
      if (job.phase === 'details' && job.total > 0) job.stageIndex = 1;
      scheduleProgressRender();
      break;
    }
    case 'MAPLEAD_LEAD': {
      if (addLeadToJob(job, msg.lead)) {
        job.sent = job.leads.length;
        if (job.leads.length > job.found) job.found = job.leads.length;
        scheduleProgressRender();
      }
      break;
    }
    case 'MAPLEAD_DONE': {
      job.result = msg;
      job.sourceFinished = true;
      job.found = Number(msg.found) || job.found;
      job.processed = Number(msg.processed) || job.processed;
      job.failed = Number(msg.failed) || job.failed;
      job.sent = job.leads.length;
      if (msg.cancelled) job.cancelled = true;
      if (msg.message) job.message = msg.message;
      job.stageIndex = 2;
      resolveSourceOnce(job, msg);
      break;
    }
    case 'MAPLEAD_ERROR': {
      job.error = {
        message: msg.message || 'Google Maps could not be read.',
        code: msg.code || 'maps_error',
        needsAttention: Boolean(msg.needsAttention),
      };
      job.sourceFinished = true;
      resolveSourceOnce(job, { error: job.error });
      break;
    }
    default:
      break;
  }
}

function onMapsDisconnect(job) {
  if (job.sourceFinished || job.finalized || job.sourceSettled) return;
  if (job.cancelled) {
    resolveSourceOnce(job, { cancelled: true });
    return;
  }
  (async () => {
    let tabExists = false;
    try {
      if (job.tabId) {
        await chrome.tabs.get(job.tabId);
        tabExists = true;
      }
    } catch { /* tab is gone */ }
    if (job.sourceSettled || job.finalized) return;
    job.error = {
      message: tabExists
        ? 'The Google Maps tab was reloaded or navigated away before collection finished.'
        : 'The Google Maps tab was closed before collection finished.',
      code: tabExists ? 'tab_navigated' : 'tab_closed',
      needsAttention: false,
    };
    resolveSourceOnce(job, { error: job.error });
  })();
}

async function runPlacesSource(job) {
  job.abort = new AbortController();
  job.phase = 'geocoding';
  job.stageIndex = 0;
  job.message = 'Locating the search area…';
  scheduleProgressRender();
  try {
    const result = await searchPlacesApi({
      apiKey: job.apiKey,
      keyword: job.keyword,
      location: job.location,
      maxResults: job.maxResults,
      signal: job.abort.signal,
      onPlaces: (batch) => {
        addLeadsToJob(job, batch);
        job.found = job.leads.length;
        scheduleProgressRender();
      },
      onProgress: (p) => {
        if (p.phase === 'geocoding') {
          job.phase = 'geocoding';
          job.stageIndex = 0;
        } else if (p.phase === 'searching') {
          job.phase = 'searching';
          job.stageIndex = 1;
        } else if (p.phase === 'done') {
          job.phase = 'finishing';
          job.stageIndex = 1;
        }
        if (p.found !== undefined) job.found = Math.max(job.found, Number(p.found) || 0);
        if (p.message) job.message = p.message;
        scheduleProgressRender();
      },
    });
    if (result.cancelled || job.cancelled) {
      job.cancelled = true;
      resolveSourceOnce(job, { cancelled: true });
      return;
    }
    // Defensive: include anything returned without having gone through the callback.
    addLeadsToJob(job, result.leads || []);
    job.found = job.leads.length;
    job.sourceFinished = true;
    job.message = `Google Places returned ${job.leads.length} business${job.leads.length === 1 ? '' : 'es'}`;
    job.stageIndex = 2;
    resolveSourceOnce(job, { done: true, total: job.leads.length, message: job.message });
  } catch (error) {
    if (job.cancelled || job.abort?.signal.aborted) {
      job.cancelled = true;
      resolveSourceOnce(job, { cancelled: true });
      return;
    }
    job.error = {
      message: explainPlacesError(error),
      code: error?.code || 'places_error',
      needsAttention: false,
    };
    resolveSourceOnce(job, { error: job.error });
  }
}

async function startCollection() {
  if (state.activeJob) return;
  closeLocationSuggestions();
  const validated = validateForm();
  if (!validated) return;
  const { keyword, location } = validated;

  // Normalize visible inputs + settings.
  $('keyword').value = keyword;
  $('location').value = location;
  updateClearButtons();
  const settings = readFormSettings();
  settings.maxResults = clamp(settings.maxResults, 1, settings.source === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS);
  $('maxResults').value = settings.maxResults;
  state.settings = { ...state.settings, ...settings };
  scheduleSaveSettings();

  // Clean up a stale Maps tab left open by a previous consent/captcha error.
  if (state.lastResult?.keepsTab && state.lastResult.tabId) {
    try { await chrome.tabs.remove(state.lastResult.tabId); } catch { /* already closed */ }
  }
  state.lastResult = null;

  const job = createJob({ keyword, location, settings });
  job.sourceDone = new Promise((resolve) => {
    job.resolveSource = resolve;
  });
  state.activeJob = job;
  syncBusyState();
  renderProgressCard();
  renderResults();

  let sourceResult = null;
  try {
    if (job.source === 'maps') await launchMapsSource(job);
    else await runPlacesSource(job);
    sourceResult = await job.sourceDone;
  } catch (error) {
    job.error = job.error || {
      message: error?.message || 'Something went wrong while collecting leads.',
      code: 'unexpected',
      needsAttention: false,
    };
    sourceResult = { error: job.error };
  }
  await finishJob(job, sourceResult || {});
}

function cancelActiveJob() {
  const job = state.activeJob;
  if (!job || job.cancelling) return;
  job.cancelling = true;
  job.cancelled = true;
  job.message = 'Stopping…';
  try { job.abort?.abort(); } catch { /* ignore */ }
  try { job.enrichAbort?.abort(); } catch { /* ignore */ }
  try { job.port?.postMessage({ type: 'CANCEL', jobId: job.id }); } catch { /* port already closed */ }
  if (job.tabId && !job.sourceSettled) {
    // Safety net: if the Maps page does not acknowledge the cancel, settle the job anyway.
    setTimeout(() => {
      if (state.activeJob === job && !job.sourceSettled) {
        job.error = job.error || { message: 'Stopped by you.', code: 'cancelled_by_user', needsAttention: false };
        resolveSourceOnce(job, { cancelled: true });
      }
    }, 5000);
  } else if (!job.tabId && job.source === 'maps' && !job.sourceSettled) {
    resolveSourceOnce(job, { cancelled: true });
  }
  renderProgressCard();
}

async function finishJob(job, sourceResult) {
  const error = job.error || sourceResult?.error || null;
  if (error) job.error = error;

  if (job.leads.length) {
    const merged = mergeLeads(state.leads, job.leads);
    job.added = merged.added;
    job.duplicates = Math.max(0, job.leads.length - merged.added);
    state.leads = merged.leads;
  } else {
    job.added = 0;
    job.duplicates = 0;
  }

  if (job.error) {
    await concludeJob(job, { type: 'error', error: job.error });
    return;
  }
  if (!job.leads.length) {
    await concludeJob(job, {
      type: sourceResult?.cancelled ? 'cancelled' : 'empty',
      message: sourceResult?.message || job.message || 'No listings were found.',
    });
    return;
  }
  if (job.cancelled) {
    await concludeJob(job, { type: 'cancelled' });
    return;
  }

  // Show the freshly collected leads immediately — enrichment updates them in place.
  renderStats();
  renderResults();

  const anyFlags = job.wantEmails || job.wantLogo || job.wantDescription;
  if (anyFlags) {
    const pendingCount = state.leads.filter((lead) => (
      lead.website
      && normalizeWebsiteUrl(lead.website)
      && !(lead.enrichedAt && lead.enrichmentStatus && lead.enrichmentStatus !== 'cancelled')
    )).length;

    if (pendingCount > 0 && !job.cancelled) {
      // Bring the dashboard forward now: website enrichment can take a while, and the
      // user should see its live progress instead of a finished Maps tab.
      if (job.source === 'maps' && job.tabId) await focusSelf();
      job.enrichRan = true;
      job.phase = 'enriching';
      job.stageIndex = 2;
      job.enrichProcessed = 0;
      job.enrichTotal = pendingCount;
      job.processed = 0;
      job.total = pendingCount;
      job.message = `Checking business websites — 0 of ${pendingCount} done`;
      renderProgressCard();
      job.enrichAbort = new AbortController();
      try {
        job.enrichSummary = await enrichLeads(state.leads, {
          wantEmails: job.wantEmails,
          wantLogo: job.wantLogo,
          wantDescription: job.wantDescription,
          signal: job.enrichAbort.signal,
          concurrency: 4,
          onLeadUpdate: (updated) => {
            const idx = state.leads.findIndex((lead) => lead.id === updated.id);
            if (idx >= 0) state.leads[idx] = updated;
            scheduleResultsRefresh();
          },
          onProgress: (p) => {
            job.enrichProcessed = p.done;
            job.enrichTotal = p.total;
            job.emailsNew = p.emailsFound;
            job.logosNew = p.logosFound;
            job.descsNew = p.descriptionsFound;
            job.message = p.total === 0
              ? 'No new websites to check.'
              : `Checking business websites — ${p.done} of ${p.total} done · ${p.emailsFound} email${p.emailsFound === 1 ? '' : 's'}, ${p.logosFound} logo${p.logosFound === 1 ? '' : 's'} found`;
            scheduleProgressRender();
          },
        });
      } catch (enrichError) {
        console.warn('MapLead: enrichment failed unexpectedly', enrichError);
      }
      if (job.enrichSummary?.cancelled) job.cancelled = true;
    } else if (pendingCount === 0) {
      job.enrichmentSkipped = true;
    }
  }

  saveLeadsNow().catch(() => {});
  await concludeJob(job, { type: job.cancelled ? 'cancelled' : 'success', enrichRan: Boolean(job.enrichRan) });
}

function currentStage(job) {
  if (job.phase === 'enriching') return 2;
  if (job.phase === 'details') return 1;
  if (job.phase === 'searching' || job.phase === 'finishing') return 1;
  return 0;
}

async function concludeJob(job, { type, error = null, message = '', enrichRan = false }) {
  const stageBefore = currentStage(job);
  const sourceLabel = job.source === 'maps' ? 'Google Maps' : 'Google Places API';
  const labels = PHASE_STEPS[job.source];
  const needsAttention = Boolean(error?.needsAttention) && Boolean(job.tabId);
  job.mapsTabKept = needsAttention;
  const added = job.added || 0;
  const duplicates = job.duplicates || 0;
  const summary = job.enrichSummary;
  const enrichedCount = summary?.processed || 0;
  const elapsedMs = Date.now() - job.startedAt;

  let resultType = type;
  let title = '';
  let text = '';
  let steps = [];
  const chips = [];

  if (type === 'success') {
    title = 'Lead list ready';
    const parts = [];
    const srcMessage = cleanText(job.result?.message || (job.source === 'places' ? job.message : ''));
    if (srcMessage) parts.push(`${srcMessage.replace(/\.$/, '')}.`);
    parts.push(`${added} new lead${added === 1 ? '' : 's'} added${duplicates ? `, ${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped` : ''}.`);
    if (enrichRan && summary) {
      const bits = [];
      if (job.wantEmails) bits.push(`${fmt(job.emailsNew)} email${job.emailsNew === 1 ? '' : 's'}`);
      if (job.wantLogo) bits.push(`${fmt(job.logosNew)} logo${job.logosNew === 1 ? '' : 's'}`);
      if (job.wantDescription) bits.push(`${fmt(job.descsNew)} description${job.descsNew === 1 ? '' : 's'}`);
      parts.push(`Website check: ${fmt(enrichedCount)} of ${fmt(summary.total)} checked — ${bits.join(', ') || 'no new fields found'}.`);
    } else if (job.enrichmentSkipped) {
      parts.push('No websites needed checking.');
    } else {
      parts.push('Website enrichment was turned off for this run.');
    }
    text = parts.join(' ');
    steps = labels.map((label, i) => ({ label, state: (i < 2 || (enrichRan && !summary?.cancelled)) ? 'done' : 'skipped' }));
  } else if (type === 'empty') {
    title = 'No listings found';
    text = `${message} Try a broader or differently spelled category, a nearby area, or switch data source.`;
    steps = labels.map((label, i) => ({ label, state: i === 0 ? 'done' : 'skipped' }));
  } else if (type === 'cancelled') {
    title = 'Collection stopped';
    const kept = job.leads.length;
    text = kept
      ? `${kept} listing${kept === 1 ? '' : 's'} read from this run · ${added} new lead${added === 1 ? '' : 's'} added to your list. Export what you have or start another search.`
      : 'No new leads were collected before stopping. You can close this notice and try again whenever you like.';
    steps = labels.map((label, i) => ({ label, state: i < stageBefore ? 'done' : i === stageBefore ? 'stopped' : 'pending' }));
  } else {
    resultType = 'error';
    const partial = added > 0 ? ` Partial results were kept: ${added} new lead${added === 1 ? '' : 's'} added.` : '';
    title = needsAttention
      ? (error?.code === 'captcha' ? 'Google is asking for verification' : 'Google Maps needs your attention')
      : (error?.code === 'tab_closed' || error?.code === 'tab_navigated' ? 'Google Maps tab was interrupted' : 'Couldn’t finish this search');
    text = `${error?.message || 'Something went wrong while collecting leads.'}${partial}`;
    steps = labels.map((label, i) => ({ label, state: i < stageBefore ? 'done' : i === stageBefore ? 'stopped' : 'pending' }));
  }

  const showChips = ['success', 'cancelled', 'error'].includes(resultType) && (added > 0 || duplicates > 0 || (enrichRan && summary));
  if (showChips) {
    chips.push({ label: resultType === 'error' ? 'new leads kept' : 'new leads', value: added });
    if (duplicates > 0) chips.push({ label: 'duplicates skipped', value: duplicates });
    if (enrichRan && summary) {
      if (job.wantEmails) chips.push({ label: 'emails', value: job.emailsNew || 0 });
      if (job.wantLogo) chips.push({ label: 'logos', value: job.logosNew || 0 });
      if (job.wantDescription) chips.push({ label: 'descriptions', value: job.descsNew || 0 });
    }
    chips.push({ label: 'total in list', value: state.leads.length });
  }

  const result = {
    type: resultType,
    title,
    message: text,
    code: error?.code || '',
    source: job.source,
    keyword: job.keyword,
    location: job.location,
    added,
    duplicates,
    emailsNew: job.emailsNew || 0,
    logosNew: job.logosNew || 0,
    descsNew: job.descsNew || 0,
    totalLeads: state.leads.length,
    steps,
    chips,
    keepsTab: needsAttention,
    tabId: needsAttention ? job.tabId : null,
    tabWindowId: needsAttention ? job.tabWindowId : null,
    elapsedMs,
    countsLabel: resultType === 'success'
      ? 'Completed'
      : resultType === 'cancelled'
        ? 'Stopped'
        : resultType === 'error'
          ? (needsAttention ? 'Action needed' : 'Stopped')
          : 'No results',
  };

  state.lastResult = result;
  state.activeJob = null;
  job.finalized = true;
  syncBusyState();
  renderAll();
  try { await saveLeadsNow(); } catch { /* already surfaced via save indicator */ }

  if (job.source === 'maps' && job.tabId) {
    if (needsAttention) {
      // Keep the Maps tab in front so the user can complete verification, then click "Open MapLead".
    } else {
      if (job.autoClose) {
        try { await chrome.tabs.remove(job.tabId); } catch { /* tab already closed */ }
      }
      await focusSelf();
    }
  }
  if (resultType === 'success' && state.lastResult === result) {
    // Keep success quiet — the progress card already confirms it. A short toast helps when the tab regains focus.
    showToast(`Collected ${added} new lead${added === 1 ? '' : 's'} in ${humanDuration(elapsedMs)}.`, 'success');
  }
}

// ---------- Tabs & focus ----------

async function initSelfTab() {
  try { state.selfTab = await chrome.tabs.getCurrent(); } catch { state.selfTab = null; }
  if (!state.selfTab) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      state.selfTab = tab || null;
    } catch { state.selfTab = null; }
  }
}

async function focusSelf() {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab) state.selfTab = tab;
  } catch { /* use cached tab */ }
  try {
    if (state.selfTab?.id) {
      await chrome.tabs.update(state.selfTab.id, { active: true });
      if (state.selfTab.windowId !== undefined) {
        try { await chrome.windows.update(state.selfTab.windowId, { focused: true }); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
}

async function focusMapsTab(tabId, windowId) {
  try {
    await chrome.tabs.update(Number(tabId), { active: true });
    if (windowId !== undefined && windowId !== null) {
      try { await chrome.windows.update(Number(windowId), { focused: true }); } catch { /* ignore */ }
    }
    return true;
  } catch {
    showToast('That Google Maps tab is no longer open. Run the search again to get a fresh one.', 'warn');
    return false;
  }
}

// ---------- Progress card ----------

function scheduleProgressRender() {
  if (state.progressTimer) return;
  state.progressTimer = setTimeout(() => {
    state.progressTimer = null;
    renderProgressCard();
  }, 110);
}

function progressCardModelForJob(job) {
  const stage = currentStage(job);
  const labels = PHASE_STEPS[job.source];
  const steps = labels.map((label, i) => ({
    label,
    state: i < stage ? 'done' : i === stage ? 'active' : 'pending',
  }));
  const titles = {
    launching: 'Opening Google Maps',
    starting: 'Loading Google Maps',
    list: 'Scanning Google Maps listings',
    details: 'Reading business details',
    geocoding: 'Locating the search area',
    searching: 'Searching Google Places',
    finishing: 'Wrapping up Google Places results',
    enriching: 'Enriching leads from business websites',
  };
  let percent = 0;
  let indeterminate = false;
  let counts = '';
  if (job.phase === 'details') {
    percent = job.total > 0 ? Math.min(100, (job.processed / job.total) * 100) : 0;
    counts = job.total > 0 ? `${fmt(job.processed)} / ${fmt(job.total)}` : `${fmt(job.found)} found`;
  } else if (job.phase === 'enriching') {
    percent = job.enrichTotal > 0 ? Math.min(100, (job.enrichProcessed / job.enrichTotal) * 100) : 0;
    counts = job.enrichTotal > 0 ? `${fmt(job.enrichProcessed)} / ${fmt(job.enrichTotal)} sites` : '';
    if (job.enrichTotal === 0) indeterminate = true;
  } else if (job.phase === 'list' || job.phase === 'starting' || job.phase === 'launching' || job.phase === 'geocoding' || job.phase === 'searching' || job.phase === 'finishing') {
    indeterminate = true;
    if (job.found > 0) counts = `${fmt(job.found)} found`;
  }
  return {
    mode: 'active',
    eyebrow: `${job.source === 'maps' ? 'Google Maps' : 'Google Places API'} · ${truncate(job.queryText, 70)}`,
    title: titles[job.phase] || 'Collecting leads',
    message: job.cancelling ? 'Stopping after the current step…' : job.message,
    counts,
    percent,
    indeterminate,
    steps,
    icon: icon('loader', 'spinning'),
    className: 'is-active',
    showCancel: true,
    showDismiss: false,
    showOpenMaps: false,
    chips: [],
  };
}

function progressCardModelForResult(r) {
  const labels = PHASE_STEPS[r.source] || PHASE_STEPS.maps;
  const eyebrow = `${r.source === 'maps' ? 'Google Maps' : 'Google Places API'} · ${truncate(buildSearchQuery(r.keyword || '', r.location || ''), 70)} · ${r.countsLabel}`;
  if (r.type === 'success') {
    return {
      mode: 'result',
      eyebrow,
      title: r.title,
      message: r.message,
      counts: r.countsLabel,
      percent: 100,
      indeterminate: false,
      steps: r.steps || labels.map((label) => ({ label, state: 'done' })),
      icon: icon('check'),
      className: 'is-done',
      showCancel: false,
      showDismiss: true,
      showOpenMaps: false,
      chips: r.chips || [],
    };
  }
  if (r.type === 'cancelled') {
    return {
      mode: 'result',
      eyebrow,
      title: r.title,
      message: r.message,
      counts: r.countsLabel,
      percent: 100,
      indeterminate: false,
      steps: r.steps || [],
      icon: icon('x'),
      className: 'is-cancelled',
      showCancel: false,
      showDismiss: true,
      showOpenMaps: false,
      chips: r.chips || [],
    };
  }
  if (r.type === 'empty') {
    return {
      mode: 'result',
      eyebrow,
      title: r.title,
      message: r.message,
      counts: r.countsLabel,
      percent: 100,
      indeterminate: false,
      steps: [],
      icon: icon('search'),
      className: 'is-empty',
      showCancel: false,
      showDismiss: true,
      showOpenMaps: false,
      chips: [],
    };
  }
  return {
    mode: 'result',
    eyebrow,
    title: r.title,
    message: r.message,
    counts: r.countsLabel,
    percent: 100,
    indeterminate: false,
    steps: r.steps || [],
    icon: icon('alert'),
    className: 'is-error',
    showCancel: false,
    showDismiss: true,
    showOpenMaps: Boolean(r.keepsTab && r.tabId),
    chips: r.chips || [],
  };
}

function renderProgressCard() {
  const card = $('progressCard');
  if (!card) return;
  const job = state.activeJob;
  const result = state.lastResult;
  if (!job && !result) {
    card.hidden = true;
    return;
  }
  const model = job ? progressCardModelForJob(job) : progressCardModelForResult(result);
  card.hidden = false;
  card.className = `progress-card ${model.className}`;
  $('progressIcon').innerHTML = model.icon;
  $('progressEyebrow').textContent = model.eyebrow;
  $('progressEyebrow').title = model.eyebrow;
  $('progressTitle').textContent = model.title;
  $('progressMessage').textContent = model.message || '';
  $('progressCounts').textContent = model.counts || '';

  const track = $('progressTrack');
  track.classList.toggle('indeterminate', Boolean(model.indeterminate));
  $('progressFill').style.width = `${Math.max(0, Math.min(100, model.percent || 0))}%`;

  const chipsEl = $('resultChips');
  if (model.chips && model.chips.length) {
    chipsEl.hidden = false;
    chipsEl.innerHTML = model.chips.map((chip) => `<span class="stat-chip"><b>${escapeHtml(fmt(chip.value))}</b> ${escapeHtml(chip.label)}</span>`).join('');
  } else {
    chipsEl.hidden = true;
    chipsEl.innerHTML = '';
  }

  const stepsEl = $('progressSteps');
  if (model.steps && model.steps.length) {
    stepsEl.hidden = false;
    stepsEl.innerHTML = model.steps.map((step) => `<li class="${escapeHtml(step.state)}">${escapeHtml(step.label)}</li>`).join('');
  } else {
    stepsEl.hidden = true;
    stepsEl.innerHTML = '';
  }

  const cancelBtn = $('cancelJobBtn');
  cancelBtn.hidden = !model.showCancel;
  if (model.showCancel) {
    cancelBtn.textContent = job?.cancelling ? 'Stopping…' : 'Stop';
    cancelBtn.disabled = Boolean(job?.cancelling);
  }

  const dismissBtn = $('dismissProgressBtn');
  dismissBtn.hidden = !model.showDismiss;

  const openBtn = $('openMapsTabBtn');
  openBtn.hidden = !model.showOpenMaps;
  if (model.showOpenMaps && result?.tabId) {
    openBtn.dataset.tabId = String(result.tabId);
    openBtn.dataset.windowId = result.tabWindowId !== null && result.tabWindowId !== undefined ? String(result.tabWindowId) : '';
  } else {
    delete openBtn.dataset.tabId;
    delete openBtn.dataset.windowId;
  }
}

// ---------- Stats & results rendering ----------

function scheduleResultsRefresh() {
  if (state.resultsTimer) return;
  state.resultsTimer = setTimeout(() => {
    state.resultsTimer = null;
    renderStats();
    renderResults();
  }, 220);
}

function textMatchesLead(lead, query) {
  if (!query) return true;
  const haystack = [
    lead.name, lead.category, lead.phone, lead.address, lead.description, lead.website,
    ...(lead.emails || []),
    ...Object.values(lead.socials || {}),
    lead.searchCategory, lead.searchLocation,
  ].join(' ').toLowerCase();
  return query.split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}

function matchesQuickFilter(lead, quick) {
  switch (quick) {
    case 'email': return (lead.emails || []).length > 0;
    case 'website': return Boolean(normalizeWebsiteUrl(lead.website));
    case 'no_website': return !normalizeWebsiteUrl(lead.website);
    case 'phone': return Boolean(cleanText(lead.phone));
    default: return true;
  }
}

function renderStats() {
  const grid = $('statsGrid');
  const leads = state.leads;
  if (!leads.length) {
    grid.hidden = true;
    grid.innerHTML = '';
    return;
  }
  const total = leads.length;
  const withPhone = leads.filter((l) => cleanText(l.phone)).length;
  const withSite = leads.filter((l) => normalizeWebsiteUrl(l.website)).length;
  const withEmail = leads.filter((l) => (l.emails || []).length > 0).length;
  const withLogo = leads.filter((l) => Boolean(l.logoUrl)).length;
  const withDesc = leads.filter((l) => Boolean(cleanText(l.description))).length;
  const pct = (n) => (total ? `${Math.round((n / total) * 100)}% of leads` : '—');
  const cards = [
    { label: 'Total leads', value: total, foot: `${fmt(withPhone)} with phone · ${fmt(withSite)} with website`, iconName: 'users', featured: true },
    { label: 'Phone numbers', value: withPhone, foot: pct(withPhone), iconName: 'phone' },
    { label: 'Emails found', value: withEmail, foot: pct(withEmail), iconName: 'mail' },
    { label: 'Websites', value: withSite, foot: `${pct(withSite)} · ${fmt(total - withSite)} without`, iconName: 'globe' },
    { label: 'Logos found', value: withLogo, foot: pct(withLogo), iconName: 'image' },
    { label: 'Descriptions', value: withDesc, foot: pct(withDesc), iconName: 'file' },
  ];
  grid.hidden = false;
  grid.innerHTML = cards.map((card) => `
    <article class="stat-card${card.featured ? ' featured' : ''}">
      <div class="stat-top">
        <span class="stat-label">${escapeHtml(card.label)}</span>
        <span class="stat-icon">${icon(card.iconName)}</span>
      </div>
      <div class="stat-value">${escapeHtml(fmt(card.value))}</div>
      <div class="stat-foot">${escapeHtml(card.foot)}</div>
    </article>`).join('');
}

function hashCode(text) {
  let hash = 0;
  for (let i = 0; i < String(text || '').length; i += 1) {
    hash = ((hash << 5) - hash + String(text || '').charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function renderLeadRow(lead, busy) {
  const selected = state.selected.has(lead.id);
  const site = normalizeWebsiteUrl(lead.website);
  const logoUrl = lead.logoUrl && isHttpUrl(lead.logoUrl) ? lead.logoUrl : '';
  const initial = escapeHtml((cleanText(lead.name)[0] || '?').toUpperCase());
  const mgClass = `mg-${hashCode(lead.name || lead.id) % 6}`;
  const logoHtml = logoUrl
    ? `<span class="logo-wrap"><img class="logo-img" src="${escapeHtml(logoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="logo-fallback ${mgClass}">${initial}</span></span>`
    : `<span class="logo-wrap no-logo" aria-hidden="true"><span class="logo-fallback ${mgClass}">${initial}</span></span>`;

  const name = cleanText(lead.name) || 'Unnamed business';
  const category = cleanText(lead.category);
  const phone = cleanText(lead.phone);
  const emails = (lead.emails || []).filter(Boolean);
  const emailHtml = emails.length
    ? `<a class="email-main" href="mailto:${escapeHtml(emails[0])}" title="${escapeHtml(emails.join(', '))}">${escapeHtml(emails[0])}</a>${emails.length > 1 ? `<span class="email-more" title="${escapeHtml(emails.slice(1).join(', '))}">+${emails.length - 1} more</span>` : ''}`
    : '<span class="missing">—</span>';
  const websiteHtml = site
    ? `<a class="site-link" href="${escapeHtml(site)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(site)}"><span>${escapeHtml(displayDomain(site))}</span>${icon('external')}</a>`
    : '<span class="no-site">No website</span>';
  const address = cleanText(lead.address);
  const addressHtml = address ? `<div class="clamp-2" title="${escapeHtml(address)}">${escapeHtml(address)}</div>` : '<span class="missing">—</span>';
  const hasRating = typeof lead.rating === 'number' && Number.isFinite(lead.rating);
  const ratingHtml = hasRating
    ? `<div class="rating-cell">${icon('star')}<span>${escapeHtml(lead.rating.toFixed(1))}</span></div>${typeof lead.reviews === 'number' ? `<div class="review-count">${escapeHtml(fmt(lead.reviews))} reviews</div>` : ''}`
    : '<span class="missing">—</span>';
  const description = cleanText(lead.description);
  const descHtml = description ? `<div class="clamp-2 desc-text" title="${escapeHtml(description)}">${escapeHtml(description)}</div>` : '<span class="missing">—</span>';
  const mapsUrl = isHttpUrl(lead.googleMapsUrl) ? lead.googleMapsUrl : '';
  const actionsHtml = `${mapsUrl ? `<a class="row-link${busy ? ' is-disabled' : ''}" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" title="Open in Google Maps" aria-label="Open ${escapeHtml(name)} in Google Maps">${icon('pin')}</a>` : ''}<button type="button" class="row-remove" data-action="remove" data-id="${escapeHtml(lead.id)}" title="Remove lead" aria-label="Remove ${escapeHtml(name)}"${busy ? ' disabled' : ''}>${icon('trash')}</button>`;

  return `<tr data-id="${escapeHtml(lead.id)}"${selected ? ' class="is-selected"' : ''}>
    <td class="col-check"><input type="checkbox" class="row-check" data-id="${escapeHtml(lead.id)}" aria-label="Select ${escapeHtml(name)}"${selected ? ' checked' : ''}></td>
    <td><div class="company-cell">${logoHtml}<div class="company-info"><span class="company-name" title="${escapeHtml(name)}">${escapeHtml(name)}</span><span class="company-cat" title="${escapeHtml(category)}">${escapeHtml(category || 'Business')}</span></div></div></td>
    <td>${phone ? `<span class="phone-text" title="${escapeHtml(phone)}">${escapeHtml(phone)}</span>` : '<span class="missing">—</span>'}</td>
    <td>${emailHtml}</td>
    <td>${websiteHtml}</td>
    <td>${addressHtml}</td>
    <td>${ratingHtml}</td>
    <td>${descHtml}</td>
    <td class="col-actions"><div class="row-actions">${actionsHtml}</div></td>
  </tr>`;
}

function renderResults() {
  const leads = state.leads;
  const busy = Boolean(state.activeJob);
  const hasLeads = leads.length > 0;
  const q = state.filter.text.trim().toLowerCase();
  const quick = QUICK_FILTERS.includes(state.filter.quick) ? state.filter.quick : 'all';
  const base = leads.filter((lead) => textMatchesLead(lead, q));
  const filtered = base.filter((lead) => matchesQuickFilter(lead, quick));
  state.currentFiltered = filtered;

  // Toolbar tab counts reflect the current text search.
  const counts = {
    all: base.length,
    email: base.filter((l) => matchesQuickFilter(l, 'email')).length,
    website: base.filter((l) => matchesQuickFilter(l, 'website')).length,
    no_website: base.filter((l) => matchesQuickFilter(l, 'no_website')).length,
    phone: base.filter((l) => matchesQuickFilter(l, 'phone')).length,
  };
  document.querySelectorAll('#filterTabs [data-count]').forEach((el) => {
    const key = el.dataset.count;
    if (key in counts) el.textContent = fmt(counts[key]);
  });
  document.querySelectorAll('#filterTabs button[data-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === quick);
  });

  $('resultsBadge').hidden = !hasLeads;
  $('resultsBadge').textContent = hasLeads ? `${fmt(leads.length)} lead${leads.length === 1 ? '' : 's'}` : '0';
  $('emptyState').hidden = hasLeads;
  $('resultsToolbar').hidden = !hasLeads;
  $('tableWrap').hidden = !(hasLeads && filtered.length > 0);
  $('emptyFilter').hidden = !(hasLeads && filtered.length === 0);
  $('tableFooter').hidden = !(hasLeads && filtered.length > 0);
  $('clearBtn').hidden = !hasLeads;
  $('exportXlsxBtn').hidden = !hasLeads;
  $('exportCsvBtn').hidden = !hasLeads;
  $('clearBtn').disabled = busy;

  if (hasLeads && filtered.length === 0) {
    const bits = [];
    if (q) bits.push(`matching “${truncate(state.filter.text.trim(), 34)}”`);
    if (quick !== 'all') bits.push(`with the “${quick.replace('_', ' ')}” filter`);
    $('emptyFilterText').textContent = `No leads ${bits.join(' and ') || 'in this view'}. Try clearing the search or switching filters.`;
  }

  const showAll = state.settings.pageSize === 'all';
  const pageSize = showAll ? Math.max(filtered.length, 1) : Number(state.settings.pageSize) || 25;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  state.page = Math.min(Math.max(1, state.page), pageCount);
  const startIndex = (state.page - 1) * pageSize;
  const pageLeads = showAll ? filtered : filtered.slice(startIndex, startIndex + pageSize);

  const tbody = $('leadsBody');
  tbody.innerHTML = pageLeads.map((lead) => renderLeadRow(lead, busy)).join('');

  $('pageInfo').textContent = filtered.length
    ? `Page ${state.page} of ${pageCount} · showing ${fmt(pageLeads.length)} of ${fmt(filtered.length)}`
    : 'Page 1 of 1';
  $('prevPageBtn').disabled = state.page <= 1;
  $('nextPageBtn').disabled = state.page >= pageCount;
  if ($('pageSize')) {
    $('pageSize').disabled = busy;
    $('pageSize').value = String(state.settings.pageSize);
  }

  updateSelectionUi();
}

function updateSelectionUi() {
  const busy = Boolean(state.activeJob);
  const filtered = state.currentFiltered || [];
  // Drop selections for leads that no longer exist.
  const existingIds = new Set(state.leads.map((lead) => lead.id));
  for (const id of [...state.selected]) {
    if (!existingIds.has(id)) state.selected.delete(id);
  }
  const selectedCount = state.selected.size;
  const exportableCount = selectedCount > 0 ? selectedCount : filtered.length;
  const canExport = !busy && !state.exporting && exportableCount > 0;

  const xlsxBtn = $('exportXlsxBtn');
  const csvBtn = $('exportCsvBtn');
  xlsxBtn.disabled = !canExport;
  csvBtn.disabled = !canExport;
  $('exportXlsxLabel').textContent = state.exporting ? 'Preparing…' : selectedCount > 0 ? 'Export selected' : 'Export Excel';
  $('exportCount').textContent = fmt(exportableCount);

  const scope = selectedCount > 0 ? `${selectedCount} selected lead${selectedCount === 1 ? '' : 's'}` : `${filtered.length} lead${filtered.length === 1 ? '' : 's'} in this view`;
  xlsxBtn.title = state.exporting ? 'Preparing your Excel file…' : `Export ${scope} to Excel`;
  csvBtn.title = state.exporting ? 'Please wait for the current export' : `Export ${scope} to CSV`;
  $('exportStatus').hidden = !state.exporting;

  $('selectionInfo').innerHTML = selectedCount > 0 ? `<b>${fmt(selectedCount)}</b> selected` : 'No rows selected';
  $('clearBtn').disabled = busy;

  // Select-all checkbox for the current page.
  const pageIds = [...document.querySelectorAll('#leadsBody .row-check')].map((el) => el.dataset.id);
  const selectedOnPage = pageIds.filter((id) => state.selected.has(id)).length;
  const selectPage = $('selectPage');
  selectPage.disabled = busy || pageIds.length === 0;
  selectPage.checked = pageIds.length > 0 && selectedOnPage === pageIds.length;
  selectPage.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length;

  // Row remove buttons + selection visuals (only needed when busy toggles without re-render).
  document.querySelectorAll('#leadsBody .row-remove').forEach((btn) => { btn.disabled = busy; });
}

function renderAll() {
  renderStats();
  renderResults();
  renderProgressCard();
}

// ---------- Lead actions ----------

function removeLead(id) {
  if (state.activeJob) return;
  const lead = state.leads.find((l) => l.id === id);
  if (!lead) return;
  if (state.lastResult?.keepsTab && state.lastResult.tabId) {
    chrome.tabs.remove(state.lastResult.tabId).catch(() => {});
  }
  state.leads = state.leads.filter((l) => l.id !== id);
  state.selected.delete(id);
  state.lastResult = null;
  syncBusyState();
  saveLeadsNow().catch(() => {});
  renderAll();
  showToast(`Removed ${truncate(lead.name || 'lead', 40)}.`, 'info');
}

async function clearAllLeads() {
  if (state.activeJob) return;
  if (state.lastResult?.keepsTab && state.lastResult.tabId) {
    try { await chrome.tabs.remove(state.lastResult.tabId); } catch { /* already closed */ }
  }
  state.leads = [];
  state.selected.clear();
  state.lastResult = null;
  state.currentFiltered = [];
  state.filter = { text: '', quick: 'all' };
  state.page = 1;
  state.lastSyncAt = 0;
  state.syncError = '';
  showSyncError('');
  $('tableSearch').value = '';
  syncBusyState();
  renderAll();
  try { await saveLeadsNow(); } catch { /* ignore */ }
  showToast('All leads cleared.', 'info');
}

// ---------- Export ----------

function leadsForExport() {
  const selected = state.leads.filter((lead) => state.selected.has(lead.id));
  if (selected.length) return selected;
  return state.currentFiltered || [];
}

function setExportStatus(message) {
  const bar = $('exportStatus');
  if (!bar) return;
  if (!message) {
    bar.hidden = true;
    $('exportStatusText').textContent = '';
    return;
  }
  $('exportStatusText').textContent = message;
  bar.hidden = false;
}

async function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  let started = false;
  try {
    if (chrome?.downloads?.download) {
      await chrome.downloads.download({ url, filename, saveAs: false, conflictAction: 'uniquify' });
      started = true;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (error) {
    console.warn('MapLead: downloads API failed, using anchor fallback', error);
  }
  if (!started) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
}

async function handleExportXlsx() {
  if (state.activeJob || state.exporting) return;
  const leads = leadsForExport();
  if (!leads.length) {
    showToast('There are no leads to export yet.', 'warn');
    return;
  }
  state.exporting = true;
  updateSelectionUi();
  setExportStatus('Preparing company logos for Excel…');
  try {
    const logoImages = await prepareLogoImages(leads, {
      onProgress: ({ done, total }) => {
        setExportStatus(total > 0 ? `Embedding company logos — ${done} of ${total}` : 'Building your Excel workbook…');
      },
    });
    setExportStatus('Building your Excel workbook…');
    const generatedAt = new Date();
    const { buffer, stats } = await buildLeadsXlsx(leads, { logoImages, generatedAt });
    const filename = exportFilename(leads, 'xlsx', generatedAt);
    await downloadBlob(
      new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      filename,
    );
    showToast(`Excel ready — ${leads.length} lead${leads.length === 1 ? '' : 's'}, ${stats.embeddedLogos} logo${stats.embeddedLogos === 1 ? '' : 's'} embedded.`, 'success');
  } catch (error) {
    console.error('MapLead Excel export failed', error);
    showToast(`Could not export Excel: ${error?.message || 'unknown error'}`, 'error');
  } finally {
    state.exporting = false;
    setExportStatus('');
    updateSelectionUi();
  }
}

async function handleExportCsv() {
  if (state.activeJob || state.exporting) return;
  const leads = leadsForExport();
  if (!leads.length) {
    showToast('There are no leads to export yet.', 'warn');
    return;
  }
  try {
    const generatedAt = new Date();
    const csv = buildLeadsCsv(leads);
    const filename = exportFilename(leads, 'csv', generatedAt);
    await downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
    showToast(`CSV ready — ${leads.length} lead${leads.length === 1 ? '' : 's'} exported.`, 'success');
  } catch (error) {
    console.error('MapLead CSV export failed', error);
    showToast(`Could not export CSV: ${error?.message || 'unknown error'}`, 'error');
  }
}

// ---------- Event wiring ----------

function bindEvents() {
  $('searchForm').addEventListener('submit', (event) => {
    event.preventDefault();
    startCollection();
  });

  $('keyword').addEventListener('input', () => {
    state.spellDismissedFor = '';
    updateClearButtons();
    updateSpellSuggestion();
    clearErrorOnInput('keywordField', 'keywordError');
  });
  $('keywordSuggestionBtn').addEventListener('click', () => {
    const suggestion = $('keywordSuggestionBtn').textContent.trim();
    if (!suggestion) return;
    $('keyword').value = suggestion;
    state.spellDismissedFor = '';
    $('keyword').dispatchEvent(new Event('input', { bubbles: true }));
    $('keyword').focus();
  });
  $('keywordSuggestionDismiss').addEventListener('click', () => {
    state.spellDismissedFor = $('keyword').value;
    updateSpellSuggestion();
  });
  $('location').addEventListener('input', () => {
    updateClearButtons();
    clearErrorOnInput('locationField', 'locationError');
    queueLocationSuggestions();
  });
  $('location').addEventListener('focus', () => {
    const query = cleanText($('location').value);
    if (query.length >= 2 && state.locationSuggest.query !== query) queueLocationSuggestions();
  });
  $('location').addEventListener('keydown', (event) => {
    const list = $('locationSuggestions');
    const isOpen = list && !list.hidden;
    const { items, activeIndex } = state.locationSuggest;
    if (event.key === 'ArrowDown' && isOpen && items.length) {
      event.preventDefault();
      state.locationSuggest.activeIndex = activeIndex < items.length - 1 ? activeIndex + 1 : 0;
      renderLocationSuggestions();
    } else if (event.key === 'ArrowUp' && isOpen && items.length) {
      event.preventDefault();
      state.locationSuggest.activeIndex = activeIndex > 0 ? activeIndex - 1 : items.length - 1;
      renderLocationSuggestions();
    } else if (event.key === 'Enter' && isOpen && activeIndex >= 0 && items[activeIndex]) {
      event.preventDefault();
      selectLocationSuggestion(items[activeIndex]);
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closeLocationSuggestions();
    } else if (event.key === 'Tab') {
      closeLocationSuggestions();
    }
  });
  $('locationSuggestions').addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  $('locationSuggestions').addEventListener('click', (event) => {
    const btn = event.target.closest('.suggest-item');
    if (!btn) return;
    const index = Number(btn.dataset.index);
    selectLocationSuggestion(state.locationSuggest.items[index]);
  });
  document.addEventListener('pointerdown', (event) => {
    const field = $('locationField');
    if (field && !field.contains(event.target) && !$('locationSuggestions').hidden) {
      closeLocationSuggestions();
    }
  });
  $('keywordClear').addEventListener('click', () => {
    $('keyword').value = '';
    $('keyword').dispatchEvent(new Event('input', { bubbles: true }));
    $('keyword').focus();
  });
  $('locationClear').addEventListener('click', () => {
    $('location').value = '';
    $('location').dispatchEvent(new Event('input', { bubbles: true }));
    $('location').focus();
  });

  document.querySelectorAll('.chip[data-keyword]').forEach((chip) => {
    chip.addEventListener('click', () => applyQuickPick(chip.dataset.keyword || '', chip.dataset.location || ''));
  });
  $('emptyTryBtn').addEventListener('click', () => applyQuickPick('restaurants', 'Dhanmondi, Dhaka', { focusStart: true }));

  document.querySelectorAll('input[name="source"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      clearAllErrors();
      updateSourceUi();
      state.settings = { ...state.settings, ...readFormSettings() };
      scheduleSaveSettings();
    });
  });

  $('apiKey').addEventListener('input', () => clearErrorOnInput('apiKeyField', 'apiKeyError'));
  $('toggleApiKey').addEventListener('click', () => {
    setApiKeyVisibility($('apiKey').type === 'password');
  });

  $('maxResults').addEventListener('input', () => {
    updateMaxButtons();
    state.settings = { ...state.settings, ...readFormSettings() };
    scheduleSaveSettings();
  });
  $('maxResults').addEventListener('blur', () => {
    const source = currentSource();
    const min = 1;
    const max = source === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS;
    const fallback = source === 'maps' ? 120 : 120;
    const value = clamp($('maxResults').value || fallback, min, max);
    $('maxResults').value = value;
    updateMaxButtons();
  });
  const stepMax = (delta) => {
    if (state.activeJob) return;
    const input = $('maxResults');
    const max = Number(input.max) || (currentSource() === 'maps' ? MAPS_MAX_RESULTS : PLACES_MAX_RESULTS);
    const current = Number(input.value) || (currentSource() === 'maps' ? 120 : 120);
    const step = current <= 10 ? 1 : 10;
    input.value = clamp(current + delta * step, 1, max);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    updateMaxButtons();
  };
  $('maxMinus').addEventListener('click', () => stepMax(-1));
  $('maxPlus').addEventListener('click', () => stepMax(1));

  ['wantEmails', 'wantLogo', 'wantDescription', 'autoClose'].forEach((id) => {
    $(id).addEventListener('change', () => {
      state.settings = { ...state.settings, ...readFormSettings() };
      scheduleSaveSettings();
    });
  });

  // Laravel Lead Manager sync card
  ['serverUrl', 'serverToken'].forEach((id) => {
    $(id).addEventListener('input', () => {
      if (state.syncError || state.lastSyncAt) {
        state.syncError = '';
        state.lastSyncAt = 0;
        showSyncError('');
      }
      state.settings = { ...state.settings, ...readFormSettings() };
      scheduleSaveSettings();
      updateSyncUi();
    });
  });
  $('serverUrl').addEventListener('blur', () => {
    const normalized = normalizeServerUrl($('serverUrl').value);
    if (normalized) $('serverUrl').value = normalized;
    state.settings = { ...state.settings, ...readFormSettings() };
    scheduleSaveSettings();
    updateSyncUi();
  });
  $('toggleServerToken').addEventListener('click', () => {
    setServerTokenVisibility($('serverToken').type === 'password');
  });
  $('syncNowBtn').addEventListener('click', () => syncFromServer());

  // Theme toggle
  syncThemeToggle();
  $('themeToggle')?.addEventListener('click', () => {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });

  // Progress / result card
  $('cancelJobBtn').addEventListener('click', cancelActiveJob);
  $('dismissProgressBtn').addEventListener('click', () => {
    state.lastResult = null;
    renderProgressCard();
  });
  $('openMapsTabBtn').addEventListener('click', (event) => {
    const btn = event.currentTarget;
    if (!btn.dataset.tabId) return;
    const windowId = btn.dataset.windowId !== '' && btn.dataset.windowId !== undefined ? Number(btn.dataset.windowId) : undefined;
    focusMapsTab(Number(btn.dataset.tabId), windowId);
  });

  // Results toolbar
  $('filterTabs').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-filter]');
    if (!btn) return;
    state.filter.quick = btn.dataset.filter;
    state.page = 1;
    renderResults();
  });
  $('tableSearch').addEventListener('input', () => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => {
      state.filter.text = $('tableSearch').value || '';
      state.page = 1;
      renderResults();
    }, 130);
  });
  $('resetFiltersBtn').addEventListener('click', () => {
    state.filter = { text: '', quick: 'all' };
    $('tableSearch').value = '';
    state.page = 1;
    renderResults();
  });

  $('prevPageBtn').addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      renderResults();
    }
  });
  $('nextPageBtn').addEventListener('click', () => {
    state.page += 1;
    renderResults();
  });
  $('pageSize').addEventListener('change', () => {
    state.page = 1;
    state.settings = { ...state.settings, ...readFormSettings() };
    scheduleSaveSettings();
    renderResults();
  });

  $('selectPage').addEventListener('change', () => {
    const checked = $('selectPage').checked;
    const ids = [...document.querySelectorAll('#leadsBody .row-check')].map((el) => el.dataset.id);
    ids.forEach((id) => { if (checked) state.selected.add(id); else state.selected.delete(id); });
    document.querySelectorAll('#leadsBody .row-check').forEach((el) => {
      el.checked = checked;
      el.closest('tr')?.classList.toggle('is-selected', checked);
    });
    updateSelectionUi();
  });

  $('leadsBody').addEventListener('change', (event) => {
    const checkbox = event.target.closest('input.row-check');
    if (!checkbox) return;
    const id = checkbox.dataset.id;
    if (checkbox.checked) state.selected.add(id);
    else state.selected.delete(id);
    checkbox.closest('tr')?.classList.toggle('is-selected', checkbox.checked);
    updateSelectionUi();
  });

  $('leadsBody').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action="remove"]');
    if (!btn || btn.disabled) return;
    removeLead(btn.dataset.id);
  });

  // Broken remote logos gracefully fall back to a colored monogram.
  document.addEventListener('error', (event) => {
    const target = event.target;
    if (target instanceof HTMLImageElement && target.classList.contains('logo-img')) {
      target.closest('.logo-wrap')?.classList.add('show-fallback');
    }
  }, true);

  $('exportXlsxBtn').addEventListener('click', handleExportXlsx);
  $('exportCsvBtn').addEventListener('click', handleExportCsv);
  $('clearBtn').addEventListener('click', openConfirmClear);

  // Dialogs
  $('helpBtn').addEventListener('click', () => $('helpDialog').showModal());
  document.querySelectorAll('[data-close-dialog]').forEach((el) => {
    el.addEventListener('click', () => el.closest('dialog')?.close());
  });
  [$('helpDialog'), $('confirmDialog')].forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
  $('confirmCancelBtn').addEventListener('click', () => $('confirmDialog').close());
  $('confirmOkBtn').addEventListener('click', () => {
    $('confirmDialog').close();
    clearAllLeads();
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      if (document.querySelector('dialog[open]') || state.activeJob) return;
      event.preventDefault();
      startCollection();
    }
  });
}

async function init() {
  await initSelfTab();
  await loadStoredState();
  applySettingsToForm();
  bindEvents();
  syncBusyState();
  renderAll();
  if (state.settings.serverUrl && state.settings.serverToken) {
    syncFromServer({ silent: true });
  }
}

init().catch((error) => {
  console.error('MapLead failed to initialise', error);
  showToast(`MapLead could not initialise: ${error?.message || 'unknown error'}`, 'error');
});
