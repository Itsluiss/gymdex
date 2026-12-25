// GymDex – Ernährungs-Logik: Lebensmittel speichern, Einträge anlegen/löschen/kopieren. Views schreiben Essen NUR hierüber.

import * as store from './store.js';
import { autoMeal, LIMITS } from './constants.js';
import { round1, clamp } from './format.js';
import { macrosFor } from './off.js';

/** Produkt (z. B. aus off.js) in `foods` speichern/aktualisieren. Gleicher Barcode → gleicher Eintrag. Gibt das gespeicherte Food zurück. */
export function saveFood(p) {
  if (!p) return null;
  let existing = null;
  if (p.id) existing = store.food(p.id);
  if (!existing && p.barcode) existing = store.foodByBarcode(p.barcode);
  const food = existing || { id: store.uid(), favorite: false, lastGrams: null, lastUsed: 0, uses: 0 };
  food.barcode = p.barcode || food.barcode || null;
  food.name = (p.name || food.name || 'Lebensmittel').trim();
  food.brand = (p.brand ?? food.brand ?? '').trim();
  food.per100 = {
    kcal: num(p.per100?.kcal), protein: num(p.per100?.protein), carbs: num(p.per100?.carbs), fat: num(p.per100?.fat),
  };
  food.servingG = p.servingG ?? food.servingG ?? null;
  food.packageG = p.packageG ?? food.packageG ?? null;
  food.unit = p.unit || food.unit || 'g';
  food.imageUrl = p.imageUrl ?? p.image ?? food.imageUrl ?? null;
  food.source = p.source || food.source || 'manual';
  return store.put('foods', food);
}
function num(v) { return v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v); }

export function toggleFavorite(foodId) {
  const f = store.food(foodId);
  if (!f) return null;
  f.favorite = !f.favorite;
  return store.put('foods', f);
}

/** Eintrag aus Food + Menge. Makros werden beim Anlegen fest eingetragen (spätere Food-Änderungen ändern die Historie nicht). */
export function entryFromFood(food, grams, { date = store.todayStr(), meal = null, ts = Date.now() } = {}) {
  const m = macrosFor(food.per100 || {}, grams);
  return { date, ts, foodId: food.id, name: food.name, brand: food.brand || '', grams: Math.round(grams), kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, meal: meal || autoMeal(new Date(ts)) };
}
/**
 * Eintrag speichern. Entweder {food, grams} ODER fertige Werte {name, kcal, protein, carbs, fat, grams|null}.
 * Aktualisiert lastGrams/lastUsed des Foods. Gibt den gespeicherten Eintrag zurück (für Rückgängig: removeEntry(entry.id)).
 */
export function addEntry({ food = null, grams = null, name = null, brand = '', kcal = 0, protein = 0, carbs = 0, fat = 0, date = store.todayStr(), meal = null, ts = Date.now(), id = null } = {}) {
  let entry;
  if (food) {
    entry = entryFromFood(food, grams || 0, { date, meal, ts });
    food.lastGrams = Math.round(grams || 0); food.lastUsed = ts; food.uses = (food.uses || 0) + 1;
    store.put('foods', food);
  } else {
    entry = { date, ts, foodId: null, name: (name || '').trim() || 'Schnell-Eintrag', brand, grams: grams === null ? null : Math.round(grams), kcal: Math.round(kcal || 0), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), meal: meal || autoMeal(new Date(ts)) };
  }
  if (id) entry.id = id;
  return store.put('foodEntries', entry);
}
// ---------- KI-Mahlzeit: EIN Eintrag mit items[] (Redesign §4.4) ----------
/** Summen über Bestandteile: Gramm/kcal ganzzahlig, Makros round1. → { grams, kcal, protein, carbs, fat } */
export function itemTotals(items) {
  const t = { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const i of Array.isArray(items) ? items : []) {
    if (!i) continue;
    t.grams += Number(i.grams) || 0; t.kcal += Number(i.kcal) || 0; t.protein += Number(i.protein) || 0; t.carbs += Number(i.carbs) || 0; t.fat += Number(i.fat) || 0;
  }
  return { grams: Math.round(t.grams), kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}
/**
 * Bestandteil auf neue Gramm skalieren: Kopie, Makros × grams/item.grams (Gramm auf LIMITS.grams geklemmt), edited: true.
 * `{ mark: false }` lässt die edited-Markierung unverändert (Portions-Chips skalieren alles, markieren aber nichts).
 */
export function scaleItem(item, grams, { mark = true } = {}) {
  const from = Number(item.grams) || 0;
  const to = Math.round(clamp(Number(grams) || 0, LIMITS.grams.min, LIMITS.grams.max));
  const f = from > 0 ? to / from : 1;
  return {
    ...item, grams: to,
    kcal: Math.round((Number(item.kcal) || 0) * f), protein: round1((Number(item.protein) || 0) * f), carbs: round1((Number(item.carbs) || 0) * f), fat: round1((Number(item.fat) || 0) * f),
    edited: mark ? true : !!item.edited,
  };
}
/** Bestandteile bereinigen (Kopien): Name (leer → „Bestandteil“), Gramm 1–5000 ganzzahlig, kcal ganzzahlig ≥ 0, Makros round1 ≥ 0, confidence 0–1|null, edited bool; max. 12. */
function normalizeItems(items) {
  const n0 = (v) => Math.max(0, Number(v) || 0);
  return (Array.isArray(items) ? items : []).filter(Boolean).slice(0, 12).map((i) => ({
    name: String(i.name || '').replace(/\s+/g, ' ').trim() || 'Bestandteil',
    grams: Math.round(clamp(n0(i.grams), LIMITS.grams.min, LIMITS.grams.max)),
    kcal: Math.round(n0(i.kcal)), protein: round1(n0(i.protein)), carbs: round1(n0(i.carbs)), fat: round1(n0(i.fat)),
    confidence: i.confidence === null || i.confidence === undefined ? null : clamp(Number(i.confidence) || 0, 0, 1),
    edited: !!i.edited,
  }));
}
function normalizeAnswers(list) {
  return (Array.isArray(list) ? list : []).filter((a) => a && a.q).map((a) => ({ q: String(a.q), a: String(a.a ?? '') }));
}
/** Summen aus items in den Eintrag schreiben (kcal auf LIMITS.kcal geklemmt). */
function applyItemSums(e) {
  const t = itemTotals(e.items);
  Object.assign(e, { grams: t.grams, kcal: Math.round(clamp(t.kcal, LIMITS.kcal.min, LIMITS.kcal.max)), protein: t.protein, carbs: t.carbs, fat: t.fat });
}
/**
 * KI-Mahlzeit speichern: EIN Eintrag mit items[] (foodId null, source 'ai' – oder 'manual' für den Weg ohne KI), Summen aus itemTotals, meal || autoMeal.
 * photoThumb = kleines JPEG (makeThumb 160 px, ≈ 6–12 KB) oder null – das volle Foto wird nie gespeichert.
 * Rückgabe = gespeicherter Eintrag (Rückgängig: removeEntry(entry.id)).
 */
export function addMealEntry({ items = [], name = '', note = '', answers = [], confidence = null, photoThumb = null, portion = 1, date = store.todayStr(), meal = null, ts = Date.now(), source = 'ai', id = null } = {}) {
  const entry = {
    date, ts, foodId: null, name: String(name || '').trim() || 'Mahlzeit', brand: '',
    grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0,
    meal: meal || autoMeal(new Date(ts)),
    source: source === 'manual' ? 'manual' : 'ai',
    confidence: confidence === null || confidence === undefined ? null : clamp(Number(confidence) || 0, 0, 1),
    note: String(note || '').trim(),
    answers: normalizeAnswers(answers),
    portion: Number(portion) > 0 ? Number(portion) : 1,
    photoThumb: photoThumb || null,
    items: normalizeItems(items),
  };
  applyItemSums(entry);
  if (id) entry.id = id;
  return store.put('foodEntries', entry);
}
function cloneEntry(e) {
  return { ...e, ...(Array.isArray(e.items) ? { items: e.items.map((i) => ({ ...i })) } : {}), ...(Array.isArray(e.answers) ? { answers: e.answers.map((a) => ({ ...a })) } : {}) };
}
/**
 * Eintrag ändern (Menge/Mahlzeit/Werte). Gibt Kopie des alten Eintrags zurück (Rückgängig: restoreEntry(old)).
 * - Food-Eintrag + grams → Makros aus per100 neu (wie bisher).
 * - patch.items (KI-Mahlzeit) → Bestandteile ersetzen, Summen neu aus itemTotals; kcal/protein/carbs/fat sind nie frei editierbar, solange items existiert.
 * - Eintrag mit items + grams (ohne items) → alle Bestandteile proportional skalieren, Summen neu.
 * - Schnell-Eintrag (foodId null, ohne items) + grams → Makros proportional skalieren; explizite Werte im Patch gewinnen.
 * - note/answers/portion/confidence/photoThumb/source werden übernommen (Meal-Sheet „Speichern“).
 */
export function updateEntry(id, patch) {
  const e = store.get('foodEntries', id);
  if (!e) return null;
  const old = cloneEntry(e);
  const food = e.foodId ? store.food(e.foodId) : null;
  const newGrams = Number(patch.grams);
  if (Array.isArray(patch.items)) {
    e.items = normalizeItems(patch.items);
    applyItemSums(e);
    for (const k of ['name', 'brand']) if (patch[k] !== undefined) e[k] = patch[k];
  } else if (patch.grams !== undefined && food) {
    const m = macrosFor(food.per100 || {}, patch.grams);
    Object.assign(e, { grams: Math.round(patch.grams), kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat });
    food.lastGrams = Math.round(patch.grams); store.put('foods', food);
  } else if (Array.isArray(e.items)) {
    if (patch.grams !== undefined && e.grams > 0 && newGrams > 0) {
      const f = newGrams / e.grams;
      e.items = e.items.map((i) => scaleItem(i, (Number(i.grams) || 0) * f, { mark: false }));
      applyItemSums(e);
    }
    for (const k of ['name', 'brand']) if (patch[k] !== undefined) e[k] = patch[k];
  } else {
    if (patch.grams !== undefined && e.grams > 0 && newGrams > 0) {
      // Schnell-Eintrag ohne Food: neue Menge → Makros proportional (Jury-Fix für amountSheet)
      const f = newGrams / e.grams;
      Object.assign(e, { kcal: Math.round((Number(e.kcal) || 0) * f), protein: round1((Number(e.protein) || 0) * f), carbs: round1((Number(e.carbs) || 0) * f), fat: round1((Number(e.fat) || 0) * f) });
    }
    for (const k of ['grams', 'kcal', 'protein', 'carbs', 'fat', 'name', 'brand']) if (patch[k] !== undefined) e[k] = patch[k];
  }
  if (patch.meal) e.meal = patch.meal;
  if (patch.date) e.date = patch.date;
  if (patch.note !== undefined) e.note = String(patch.note || '').trim();
  if (patch.answers !== undefined) e.answers = normalizeAnswers(patch.answers);
  if (patch.portion !== undefined) e.portion = Number(patch.portion) > 0 ? Number(patch.portion) : 1;
  if (patch.confidence !== undefined) e.confidence = patch.confidence === null ? null : clamp(Number(patch.confidence) || 0, 0, 1);
  if (patch.photoThumb !== undefined) e.photoThumb = patch.photoThumb || null;
  if (patch.source !== undefined) e.source = patch.source;
  store.put('foodEntries', e);
  return old;
}
export function removeEntry(id) { return store.remove('foodEntries', id); }
export function restoreEntry(entry) { if (entry) store.put('foodEntries', entry); }
/** Einträge eines Tages (optional einer Mahlzeit) auf einen anderen Tag kopieren. Gibt die neuen Einträge zurück (für Rückgängig). */
export function copyEntries(fromDate, toDate, meal = null) {
  const src = store.entriesOn(fromDate).filter((e) => !meal || e.meal === meal);
  const out = [];
  const base = Date.now();
  src.forEach((e, i) => { const copy = { ...e, id: undefined, date: toDate, ts: base + i, createdAt: undefined }; delete copy.id; delete copy.createdAt; delete copy.updatedAt; out.push(store.put('foodEntries', copy)); });
  return out;
}
/** Zuletzt-Chip erneut eintragen: Food mit letzter Menge; eine Mahlzeit (KI-Schätzung oder Teile-Liste) als ganze Kopie ihres letzten Eintrags –
 *  items, source, Foto, Notiz und Rückfragen bleiben, damit „≈“, „3 Teile“ und das Foto wie im Original erscheinen; sonst Kopie der Werte. */
export function readdRecent(recent, { date = store.todayStr(), meal = null } = {}) {
  const food = recent.foodId ? store.food(recent.foodId) : null;
  if (food && recent.grams) return addEntry({ food, grams: recent.grams, date, meal });
  const src = recent.entryId ? store.get('foodEntries', recent.entryId) : null;
  if (src && !src.foodId && ((Array.isArray(src.items) && src.items.length > 0) || src.source === 'ai')) {
    const ts = Date.now();
    const copy = { ...cloneEntry(src), date, ts, meal: meal || autoMeal(new Date(ts)) };
    delete copy.id; delete copy.createdAt; delete copy.updatedAt;
    return store.put('foodEntries', copy);
  }
  return addEntry({ name: recent.name, brand: recent.brand || '', grams: recent.grams, kcal: recent.kcal, protein: recent.protein, carbs: recent.carbs, fat: recent.fat, date, meal });
}
/** Zielvorschlag (Faustformel): kcal = 30·kg ±300, Protein 2 g/kg, Fett 25 % kcal, KH Rest */
export function suggestGoals(kg, goal = 'maintain') {
  const adj = goal === 'cut' ? -300 : goal === 'bulk' ? 300 : 0;
  const kcal = Math.round(30 * kg) + adj;
  const protein = Math.round(2 * kg);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat };
}
