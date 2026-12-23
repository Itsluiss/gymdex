// GymDex – Ernährungs-Logik: Lebensmittel speichern, Einträge anlegen/löschen/kopieren. Views schreiben Essen NUR hierüber.

import * as store from './store.js';
import { autoMeal } from './constants.js';
import { round1 } from './format.js';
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
/** Eintrag ändern (Menge/Mahlzeit/Werte). Bei Food-Eintrag mit neuer Menge werden Makros neu gerechnet. Gibt Kopie des alten Eintrags zurück. */
export function updateEntry(id, patch) {
  const e = store.get('foodEntries', id);
  if (!e) return null;
  const old = { ...e };
  const food = e.foodId ? store.food(e.foodId) : null;
  if (patch.grams !== undefined && food) {
    const m = macrosFor(food.per100 || {}, patch.grams);
    Object.assign(e, { grams: Math.round(patch.grams), kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat });
    food.lastGrams = Math.round(patch.grams); store.put('foods', food);
  } else {
    for (const k of ['grams', 'kcal', 'protein', 'carbs', 'fat', 'name', 'brand']) if (patch[k] !== undefined) e[k] = patch[k];
  }
  if (patch.meal) e.meal = patch.meal;
  if (patch.date) e.date = patch.date;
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
/** Zuletzt-Chip erneut eintragen: Food mit letzter Menge, sonst Kopie der Werte. */
export function readdRecent(recent, { date = store.todayStr(), meal = null } = {}) {
  const food = recent.foodId ? store.food(recent.foodId) : null;
  if (food && recent.grams) return addEntry({ food, grams: recent.grams, date, meal });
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
