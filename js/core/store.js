// GymDex – Datenhaltung.
// Alles liegt im Speicher (state) und wird bei jeder Änderung sofort in IndexedDB geschrieben.
// Views lesen synchron aus `state` und hören auf 'change'-Events.

const DB_NAME = 'gymdex';
const DB_VERSION = 1;
const SETTINGS_KEY = 'gymdex.settings';

export const STORES = {
  machines: { keyPath: 'id' },      // {id,name,nameNorm,category,muscles[],photo(dataURL|null),thumb(dataURL|null),stepKg|null,aliases[],createdAt,updatedAt}
  sets: { keyPath: 'id' },          // {id,machineId,date:'YYYY-MM-DD',ts,weight,reps}
  workoutDays: { keyPath: 'date' }, // {date,type:'push'|'pull'|'legs'|'upper'|'full'|'cardio'|'other'|null,typeSource:'auto'|'manual',note}
  foods: { keyPath: 'id' },         // {id,barcode|null,name,brand,per100{kcal,protein,carbs,fat},servingG|null,packageG|null,unit:'g'|'ml',imageUrl|null,favorite,lastGrams|null,lastUsed,source:'off'|'manual'|'quick'}
  foodEntries: { keyPath: 'id' },   // {id,date,ts,foodId|null,name,brand,grams|null,kcal,protein,carbs,fat,meal}
  weights: { keyPath: 'id' },       // {id,date (eindeutig),ts,kg}
};

export const DEFAULT_SETTINGS = {
  goals: null,              // {kcal,protein,carbs,fat} oder null = noch nicht festgelegt
  weekGoal: 4,
  targetKg: null,
  stepKg: 2.5,
  restSec: 90,              // Pause nach Satz in Sekunden, 0 = aus (Bestandsdaten bekommen den Default per Deep-Merge)
  theme: 'system',          // 'system' | 'light' | 'dark'
  ai: { provider: 'gemini', geminiKey: '', anthropicKey: '', model: '', useAI: true },
  haptics: true,
  showCarbsFat: true,
  dexSort: 'recent',        // 'recent' | 'sessions' | 'heaviest' | 'neglected' | 'name'
  dexFilter: 'all',         // 'all' | Gruppen-ID
  dismissed: { install: false, goals: false, ai: false, installAt: null },   // installAt: Zeitstempel von „Verstanden“ (Heute-Install-Hinweis, 7-Tage-Wiedervorlage in home.js)
  lastBackupAt: null,
};

export const state = {
  machines: [],
  sets: [],
  workoutDays: [],
  foods: [],
  foodEntries: [],
  weights: [],
  settings: clone(DEFAULT_SETTINGS),
  ready: false,
  persistError: null,
};

// ---------- Events ----------
const listeners = new Map();
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => off(event, fn);
}
export function off(event, fn) {
  listeners.get(event)?.delete(fn);
}
function emit(event, payload) {
  for (const fn of listeners.get(event) || []) {
    try { fn(payload); } catch (e) { console.error('[store] listener', e); }
  }
}
/** Bequem: nur auf bestimmte Stores reagieren. Gibt die Abmelde-Funktion zurück. */
export function onStores(names, fn) {
  const set = new Set(names);
  return on('change', (e) => {
    if (e.store === 'all' || set.has(e.store)) fn(e);
  });
}

// ---------- Hilfen ----------
export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function deepMerge(base, patch) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = deepMerge(base[k], v);
    else out[k] = v;
  }
  return out;
}
export function localDateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const todayStr = () => localDateStr(new Date());

// ---------- IndexedDB ----------
let dbPromise = null;
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB fehlt'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, opts] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // WebKit schließt Verbindungen unerwartet (Hintergrund, Speicherdruck) → nächster Zugriff öffnet neu
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB konnte nicht geöffnet werden'));
    req.onblocked = () => reject(new Error('IndexedDB blockiert'));
  });
  return dbPromise;
}
function tx(name, mode, fn, retry = true) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    let t;
    try { t = db.transaction(name, mode); } catch (e) {
      // Verbindung schon geschlossen (InvalidStateError) → einmal neu öffnen und wiederholen
      if (retry && e && e.name === 'InvalidStateError') { dbPromise = null; return resolve(tx(name, mode, fn, false)); }
      return reject(e);
    }
    const s = t.objectStore(name);
    let result;
    const r = fn(s);
    if (r && typeof r === 'object' && 'onsuccess' in r) {
      r.onsuccess = () => { result = r.result; };
      r.onerror = () => reject(r.error);
    }
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('abgebrochen'));
  }));
}
function persist(storeName, op, value) {
  if (state.persistError) return;
  tx(storeName, 'readwrite', (s) => (op === 'put' ? s.put(value) : s.delete(value))).catch((e) => {
    console.error('[store] persist', storeName, op, e);
    emit('error', { message: 'Speichern fehlgeschlagen', error: e });
  });
}

// ---------- Sortierung ----------
const SORT = {
  sets: (a, b) => (a.ts || 0) - (b.ts || 0),
  weights: (a, b) => (a.date || '').localeCompare(b.date || '') || (a.ts || 0) - (b.ts || 0),
  foodEntries: (a, b) => (a.ts || 0) - (b.ts || 0),
  workoutDays: (a, b) => (a.date || '').localeCompare(b.date || ''),
  machines: (a, b) => (a.name || '').localeCompare(b.name || '', 'de'),
  foods: (a, b) => (b.lastUsed || 0) - (a.lastUsed || 0),
};
function sortStore(name) { if (SORT[name]) state[name].sort(SORT[name]); }

// ---------- Settings ----------
function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    state.settings = raw ? deepMerge(clone(DEFAULT_SETTINGS), JSON.parse(raw)) : clone(DEFAULT_SETTINGS);
  } catch { state.settings = clone(DEFAULT_SETTINGS); }
}
// Einstellungen schon beim Laden des Moduls lesen (localStorage ist synchron): app.js setzt das Farbschema vor store.init() – sonst gälte beim Start kurz bzw. dauerhaft „System“
loadSettings();
export function getSettings() { return state.settings; }
/** Teil-Objekt reicht, z. B. saveSettings({goals:{protein:180}}) */
export function saveSettings(patch) {
  state.settings = deepMerge(state.settings, patch);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch (e) { console.warn('[store] settings', e); }
  emit('change', { store: 'settings', type: 'put', key: null, obj: state.settings });
  return state.settings;
}

// ---------- Start ----------
export async function init() {
  loadSettings();
  try {
    await openDB();
    for (const name of Object.keys(STORES)) {
      state[name] = (await tx(name, 'readonly', (s) => s.getAll())) || [];
      sortStore(name);
    }
  } catch (e) {
    console.warn('[store] IndexedDB nicht verfügbar – Daten bleiben nur im Speicher', e);
    state.persistError = String((e && e.message) || e);
  }
  try { navigator.storage?.persist?.(); } catch { /* egal */ }
  state.ready = true;
  emit('ready', state);
  return state;
}

// ---------- CRUD ----------
/** Legt an oder aktualisiert (nach Schlüssel). Gibt das Objekt (mit id) zurück. Synchron. */
export function put(storeName, obj) {
  const def = STORES[storeName];
  if (!def) throw new Error('Unbekannter Store: ' + storeName);
  const kp = def.keyPath;
  if (kp === 'id' && !obj.id) obj.id = uid();
  if (kp === 'date' && !obj.date) throw new Error('date fehlt');
  const now = Date.now();
  if (!obj.createdAt) obj.createdAt = now;
  obj.updatedAt = now;
  const list = state[storeName];
  const i = list.findIndex((x) => x[kp] === obj[kp]);
  if (i >= 0) list[i] = obj; else list.push(obj);
  sortStore(storeName);
  persist(storeName, 'put', obj);
  emit('change', { store: storeName, type: 'put', key: obj[kp], obj });
  return obj;
}
export function get(storeName, key) {
  const kp = STORES[storeName].keyPath;
  return state[storeName].find((x) => x[kp] === key) || null;
}
/** Entfernt und gibt das entfernte Objekt zurück (für „Rückgängig“). */
export function remove(storeName, key) {
  const kp = STORES[storeName].keyPath;
  const list = state[storeName];
  const i = list.findIndex((x) => x[kp] === key);
  if (i < 0) return null;
  const [obj] = list.splice(i, 1);
  persist(storeName, 'delete', key);
  emit('change', { store: storeName, type: 'remove', key, obj });
  return obj;
}
export async function bulkPut(storeName, objs) {
  const def = STORES[storeName];
  const kp = def.keyPath;
  const now = Date.now();
  for (const obj of objs) {
    if (kp === 'id' && !obj.id) obj.id = uid();
    if (!obj.createdAt) obj.createdAt = now;
    const i = state[storeName].findIndex((x) => x[kp] === obj[kp]);
    if (i >= 0) state[storeName][i] = obj; else state[storeName].push(obj);
  }
  sortStore(storeName);
  if (!state.persistError) {
    await tx(storeName, 'readwrite', (s) => { for (const o of objs) s.put(o); }).catch((e) => emit('error', { message: 'Speichern fehlgeschlagen', error: e }));
  }
  emit('change', { store: storeName, type: 'bulk', key: null, obj: null });
}

// ---------- Fach-Hilfen ----------
export const machine = (id) => get('machines', id);
export const food = (id) => get('foods', id);
export const setsFor = (machineId) => state.sets.filter((s) => s.machineId === machineId);
export const setsOn = (date) => state.sets.filter((s) => s.date === date);
export const entriesOn = (date) => state.foodEntries.filter((e) => e.date === date);
export const dayOf = (date) => state.workoutDays.find((d) => d.date === date) || null;
export const latestWeight = () => (state.weights.length ? state.weights[state.weights.length - 1] : null);

/** Tage, an denen trainiert wurde: Sätze geloggt ODER Kalender-Typ gesetzt. */
export function trainedDates() {
  const set = new Set();
  for (const s of state.sets) set.add(s.date);
  for (const d of state.workoutDays) if (d.type) set.add(d.date);
  return set;
}
export const isTrained = (date) => !!(dayOf(date)?.type) || state.sets.some((s) => s.date === date);

/** Körpergewicht für ein Datum setzen (ein Eintrag je Tag). Gibt {entry, previous} zurück (previous = alter Wert oder null, für Rückgängig). */
export function putWeight(date, kg) {
  const existing = state.weights.find((w) => w.date === date);
  const previous = existing ? existing.kg : null;
  const entry = existing || { id: uid(), date, ts: Date.now() };
  entry.kg = Math.round(Number(kg) * 10) / 10;
  entry.ts = Date.now();
  put('weights', entry);
  return { entry, previous };
}
export const weightOn = (date) => state.weights.find((w) => w.date === date) || null;
export const foodByBarcode = (code) => state.foods.find((f) => f.barcode && f.barcode === String(code)) || null;

/** Maschine samt Sätzen löschen – gibt alles zurück, damit „Rückgängig“ geht. */
export function removeMachine(id) {
  const sets = setsFor(id);
  for (const s of sets) remove('sets', s.id);
  const m = remove('machines', id);
  return { machine: m, sets };
}
export function restoreMachine({ machine: m, sets }) {
  if (m) put('machines', m);
  for (const s of sets || []) put('sets', s);
}
/** Zwei Dex-Einträge zusammenführen: alle Sätze von `fromId` wandern zu `intoId`. */
export function mergeMachines(fromId, intoId) {
  if (fromId === intoId) return;
  const from = machine(fromId); const into = machine(intoId);
  if (!from || !into) return;
  for (const s of setsFor(fromId)) { s.machineId = intoId; put('sets', s); }
  into.aliases = Array.from(new Set([...(into.aliases || []), from.name, ...(from.aliases || [])].filter(Boolean)));
  if (!into.photo && from.photo) { into.photo = from.photo; into.thumb = from.thumb; }
  put('machines', into);
  remove('machines', fromId);
}

// ---------- Export / Import ----------
export function exportJSON() {
  const out = { app: 'gymdex', version: DB_VERSION, exportedAt: new Date().toISOString(), settings: state.settings };
  for (const name of Object.keys(STORES)) out[name] = state[name];
  return out;
}
/** replace=true leert vorher alles. Sonst wird zusammengeführt (gleiche Schlüssel überschreiben). */
export async function importJSON(data, { replace = false } = {}) {
  if (!data || data.app !== 'gymdex') throw new Error('Keine GymDex-Sicherung');
  if (replace) await clearAll({ keepSettings: true, silent: true });
  for (const name of Object.keys(STORES)) {
    if (Array.isArray(data[name]) && data[name].length) await bulkPut(name, data[name]);
  }
  if (data.settings) saveSettings(data.settings);
  emit('change', { store: 'all', type: 'import', key: null, obj: null });
}
export async function clearAll({ keepSettings = false, silent = false } = {}) {
  for (const name of Object.keys(STORES)) {
    state[name] = [];
    if (!state.persistError) await tx(name, 'readwrite', (s) => s.clear()).catch(() => {});
  }
  if (!keepSettings) {
    state.settings = clone(DEFAULT_SETTINGS);
    try { localStorage.removeItem(SETTINGS_KEY); } catch { /* egal */ }
  }
  if (!silent) emit('change', { store: 'all', type: 'clear', key: null, obj: null });
}
