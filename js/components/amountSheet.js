// GymDex – Menge-Sheet (SPEC §6.4, Vertrag in DEV.md).
// Menge + Mahlzeit für ein Lebensmittel wählen und eintragen · Eintrag ändern/löschen · Lade-Zustand (Barcode-Suche läuft)
// · manueller Modus (eigene Nährwerte, Barcode wird mitgespeichert, optional Etikett fotografieren).
// Schreibt Essen NUR über nutrition.js. Grün kommt hier nirgends vor.

import * as store from '../core/store.js';
import { el, button, stepper, chips, segmented, openSheet, openNumPad, toast, icon, caption } from '../core/ui.js';
import { saveFood, addEntry, updateEntry, removeEntry, restoreEntry } from '../core/nutrition.js';
import { macrosFor } from '../core/off.js';
import { fmtNum, fmtInt, truncate, round1 } from '../core/format.js';
import { today, fmtDay } from '../core/dates.js';
import { MEALS, autoMeal, LIMITS } from '../core/constants.js';
import { aiStatus, readNutritionLabel } from '../core/ai.js';
import { fileToDataURL } from '../core/img.js';

// ---------- Gemeinsame Helfer (auch von food.js und addFoodSheet.js genutzt) ----------

/** 300 g · 250 ml */
export function fmtAmount(grams, unit = 'g') {
  return `${fmtNum(grams, 0)} ${unit === 'ml' ? 'ml' : 'g'}`;
}
function unitOfEntry(e) {
  const f = e && e.foodId ? store.food(e.foodId) : null;
  return (f && f.unit) || 'g';
}
/** „Skyr 300 g“ bzw. „Döner 850 kcal“ (Schnell-Eintrag ohne Menge) */
export function entryLabel(e) {
  const name = truncate(e.name || 'Eintrag', 24);
  return e.grams ? `${name} ${fmtAmount(e.grams, unitOfEntry(e))}` : `${name} ${fmtInt(e.kcal)} kcal`;
}
/** Toast nach dem Eintragen – Rückgängig löscht den Eintrag wieder. */
export function toastAdded(entry) {
  if (!entry) return;
  toast({ text: `${entryLabel(entry)} hinzugefügt`, actionLabel: 'Rückgängig', onAction: () => removeEntry(entry.id) });
}
/** Toast nach dem Löschen – Rückgängig stellt den Eintrag wieder her. */
export function toastDeleted(entry) {
  if (!entry) return;
  toast({ text: 'Gelöscht', actionLabel: 'Rückgängig', onAction: () => restoreEntry(entry) });
}
/** „pro 100 g: 63 kcal · 11 g P“ (kurz, für Listen) */
export function per100Short(food) {
  const p = (food && food.per100) || {};
  return `pro 100 ${unitOf(food)}: ${fmtInt(p.kcal)} kcal · ${gOrDash(p.protein)} P`;
}
/** „pro 100 g: 63 kcal · 11 g P · 4 g KH · 0,2 g F“ */
export function per100Line(food) {
  const p = (food && food.per100) || {};
  return `pro 100 ${unitOf(food)}: ${fmtInt(p.kcal)} kcal · ${gOrDash(p.protein)} P · ${gOrDash(p.carbs)} KH · ${gOrDash(p.fat)} F`;
}
/** „= 189 kcal · 33 g Protein · 12 g KH · 0,6 g Fett“ */
export function liveLine(per100, grams) {
  const m = macrosFor(per100 || {}, grams);
  return `= ${fmtInt(m.kcal)} kcal · ${fmtNum(m.protein, 1)} g Protein · ${fmtNum(m.carbs, 1)} g KH · ${fmtNum(m.fat, 1)} g Fett`;
}
const unitOf = (food) => ((food && food.unit) === 'ml' ? 'ml' : 'g');
const gOrDash = (v) => (v === null || v === undefined ? '– g' : `${fmtNum(v, 1)} g`);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clampGrams = (g) => Math.min(LIMITS.grams.max, Math.max(LIMITS.grams.min, Math.round(Number(g) || 100)));
/** Food hat eine Kalorienangabe pro 100 g? Ohne sie geht es in den manuellen Modus (SPEC §6.2). */
const hasKcal = (f) => !!(f && f.per100 && isNum(f.per100.kcal));
const NO_KCAL_HINT = 'Keine Kalorienangabe – Werte eingeben';

/**
 * Workaround für eine Core-Lücke (ui.js attachSwipeDown ruft setPointerCapture auf der Sheet-Kopfzeile auf; aktuelle Browser
 * schicken den Klick dann an das einfangende Element statt an das ×): ein kurzer Tipp auf × schließt das Sheet trotzdem.
 * close() ist idempotent – kommt der Klick doch an, passiert nichts doppelt.
 */
export function fixSheetClose(h) {
  const btn = h && h.el ? h.el.querySelector('.sheet-close') : null;
  const head = btn ? btn.parentElement : null;
  if (!btn || !head) return;
  let armed = false, x = 0, y = 0;
  btn.addEventListener('pointerdown', (e) => { armed = true; x = e.clientX; y = e.clientY; });
  head.addEventListener('pointerup', (e) => {
    if (!armed) return; armed = false;
    if (Math.abs(e.clientX - x) < 12 && Math.abs(e.clientY - y) < 12) h.close();
  });
  head.addEventListener('pointercancel', () => { armed = false; });
}

/** Platzhalterbild (Besteck) für Lebensmittel ohne Foto */
export function foodPlaceholder(size = 56, className = 'food-head-ph') {
  return el('div', { class: className }, icon('utensils', { size: Math.round(size * 0.45) }));
}
/** Produktbild (lazy) oder Platzhalter; Ladefehler → Platzhalter */
export function foodImage(src, className = 'food-head-img', phClass = 'food-head-ph', size = 56) {
  if (!src) return foodPlaceholder(size, phClass);
  return el('img', {
    class: className, src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
    onError: (e) => { try { e.target.replaceWith(foodPlaceholder(size, phClass)); } catch { /* egal */ } },
  });
}

/** Wert-Kachel (Beschriftung + Zahl), Tipp → NumPad. get/set arbeiten auf dem Zustand des Aufrufers. */
function valueTile({ label, unit, decimals, max, get, set, onChange = null }) {
  const num = el('span', { class: 'food-val-num tnum' });
  const b = el('button', { class: 'food-val', type: 'button' }, el('span', { class: 'food-val-label' }, label), num);
  const paint = () => {
    const v = get();
    const empty = v === null || v === undefined;
    b.classList.toggle('is-empty', empty); // nicht „empty“: das ist der Leerzustand-Container in app.css
    num.textContent = empty ? `– ${unit}` : `${fmtNum(v, decimals)} ${unit}`;
  };
  b.addEventListener('click', async () => {
    const cur = get();
    const r = await openNumPad({ value: cur === null || cur === undefined ? 0 : cur, decimals, min: 0, max, unit, title: label });
    if (r === null) return;
    set(decimals === 0 ? Math.round(r) : round1(r));
    paint();
    onChange && onChange();
  });
  paint();
  return b;
}

/** Vorbelegung der Menge: Eintrag → lastGrams → Portion → 100 */
function initialGrams(st) {
  if (st.entry && st.entry.grams) return clampGrams(st.entry.grams);
  if (st.food) return clampGrams(st.food.lastGrams || st.food.servingG || 100);
  return 100;
}
/** Manuelle Felder aus einem Food (oder leer) */
function manualFrom(food) {
  const p = (food && food.per100) || {};
  const n = (v) => (isNum(v) ? v : null);
  return {
    name: (food && food.name) || '', brand: (food && food.brand) || '',
    kcal: n(p.kcal), protein: n(p.protein), carbs: n(p.carbs), fat: n(p.fat),
    unit: unitOf(food), servingG: food && isNum(food.servingG) ? food.servingG : null,
  };
}
/** Mengen-Chips: Zuletzt · Portion · 100 g · Packung – nur vorhandene, keine Doppelten, max. 4 */
function presetItems(food) {
  const out = []; const seen = new Set();
  const push = (id, label, g) => {
    const v = Math.round(Number(g) || 0);
    if (v < LIMITS.grams.min || v > LIMITS.grams.max || seen.has(v)) return;
    seen.add(v);
    out.push({ id, label: `${label ? label + ' ' : ''}${fmtAmount(v, food.unit)}`, grams: v });
  };
  push('last', 'Zuletzt', food.lastGrams);
  push('serving', 'Portion', food.servingG);
  push('100', '', 100);
  push('pack', 'Packung', food.packageG);
  return out.slice(0, 4);
}
const matchPreset = (presets, g) => { const p = presets.find((x) => x.grams === g); return p ? p.id : null; };

/**
 * Menge-Sheet öffnen. Rückgabe: Sheet-Handle + { setFood(food), setManual(hintText) } (für den Lade-Zustand aus dem Scanner).
 */
export function openAmountSheet({ food = null, entry = null, date = null, meal = null, manual = false, barcode = null, loading = false, onSaved = null, onClose = null } = {}) {
  const st = {
    food: food || null,
    entry: entry || null,
    date: (entry && entry.date) || date || today(),
    meal: null,
    barcode: barcode ? String(barcode) : null,
    mode: 'add',        // 'loading' | 'add' | 'edit' | 'manual'
    hint: '',           // z. B. „Nicht gefunden – Werte eingeben“
    note: '',           // Rückmeldung (Etikett gelesen / Fehler)
    grams: 100,
    m: null,            // manuelle Werte {name, brand, kcal, protein, carbs, fat, unit, servingG}
    editingFood: null,  // Food, dessen Werte im manuellen Modus bearbeitet werden
    busy: false,
  };
  if (st.entry && st.entry.foodId && !st.food) st.food = store.food(st.entry.foodId);
  st.meal = meal || (st.entry && st.entry.meal) || autoMeal(new Date());
  if (!MEALS.some((x) => x.id === st.meal)) st.meal = 'snack';
  if (loading) st.mode = 'loading';
  else if (manual) { st.mode = 'manual'; st.editingFood = st.food; st.m = manualFrom(st.food); }
  else if (st.entry) st.mode = 'edit';
  else if (st.food && !hasKcal(st.food)) { st.mode = 'manual'; st.editingFood = st.food; st.m = manualFrom(st.food); st.hint = NO_KCAL_HINT; }
  else if (st.food) st.mode = 'add';
  else { st.mode = 'manual'; st.m = manualFrom(null); }
  st.grams = initialGrams(st);

  let closed = false;
  const h = openSheet({ title: '', size: 'auto', className: 'food-amount', onClose });
  fixSheetClose(h);
  h.closed.then(() => { closed = true; });

  function finish(e) {
    try { onSaved && onSaved(e); } catch (err) { console.error('[amountSheet] onSaved', err); }
    h.close('saved');
  }
  function titleFor() {
    if (st.mode === 'edit') return 'Eintrag ändern';
    if (st.mode === 'manual') return st.editingFood ? 'Werte bearbeiten' : 'Lebensmittel anlegen';
    return '';
  }
  function render() {
    if (closed) return;
    h.setTitle(titleFor());
    const body = el('div', { class: 'food-amount-body' });
    const footer = el('div', { class: 'stack' });
    if (st.mode === 'loading') renderLoading(body, footer);
    else if (st.mode === 'manual') renderManual(body, footer);
    else renderAmount(body, footer);
    h.setContent(body);
    h.setFooter(footer);
  }

  // ----- Kopf: Bild · Name · Marke · pro 100 g · Werte bearbeiten -----
  function headBlock(f, onEdit) {
    return el('div', { class: 'food-head' },
      foodImage(f.imageUrl),
      el('div', { class: 'food-head-text' },
        el('div', { class: 'food-head-name' }, f.name || 'Lebensmittel'),
        f.brand ? el('div', { class: 'food-head-brand' }, f.brand) : null,
        el('div', { class: 'food-head-per tnum' }, per100Line(f)),
        onEdit ? button('Werte bearbeiten', { kind: 'text', size: 'sm', className: 'food-head-edit', onClick: onEdit }) : null));
  }
  function startEditValues() {
    st.editingFood = st.food;
    st.m = manualFrom(st.food);
    st.mode = 'manual';
    render();
  }
  const dateCaption = () => (st.date !== today() ? el('div', { class: 'food-for caption' }, `für ${fmtDay(st.date)}`) : null);

  // ----- Lade-Zustand -----
  function renderLoading(body, footer) {
    body.append(el('div', { class: 'food-head' },
      el('div', { class: 'food-head-ph shimmer' }),
      el('div', { class: 'food-head-text' },
        el('div', { class: 'food-head-name muted' }, 'Lade Produkt…'),
        el('div', { class: 'food-sk shimmer' }),
        el('div', { class: 'food-sk w70 shimmer' }))));
    if (dateCaption()) body.append(dateCaption());
    const sp = stepper({ value: st.grams, step: 10, min: LIMITS.grams.min, max: LIMITS.grams.max, decimals: 0, unit: 'g', size: 'lg', disabled: true, title: 'Menge' });
    body.append(sp.el);
    body.append(el('div', { class: 'food-live tnum muted' }, '= – kcal'));
    const mealChips = chips({ items: MEALS, value: st.meal, onChange: (id) => { st.meal = id; } });
    body.append(mealChips.el);
    footer.append(button('Hinzufügen', { kind: 'primary', full: true, disabled: true }));
  }

  // ----- Hinzufügen / Eintrag ändern -----
  function renderAmount(body, footer) {
    const isEdit = st.mode === 'edit';
    const f = st.food;
    let getValues = null; // nur für Schnell-Einträge (kein Food): absolute Werte bearbeiten
    if (f) body.append(headBlock(f, startEditValues));
    if (dateCaption()) body.append(dateCaption());
    if (f) {
      const live = el('div', { class: 'food-live tnum' });
      const presets = presetItems(f);
      let presetChips = null;
      const update = () => { live.textContent = liveLine(f.per100, st.grams); if (presetChips) presetChips.set(matchPreset(presets, st.grams)); };
      const sp = stepper({ value: st.grams, step: 10, min: LIMITS.grams.min, max: LIMITS.grams.max, decimals: 0, unit: unitOf(f), size: 'lg', title: 'Menge', onChange: (v) => { st.grams = v; update(); } });
      if (presets.length) {
        presetChips = chips({
          items: presets.map((p) => ({ id: p.id, label: p.label })), value: matchPreset(presets, st.grams),
          onChange: (id) => { const p = presets.find((x) => x.id === id); if (!p) return; st.grams = p.grams; sp.set(p.grams, { silent: true }); update(); },
        });
      }
      body.append(sp.el);
      if (presetChips) body.append(presetChips.el);
      body.append(live);
      update();
    } else {
      const e = st.entry || {};
      const vals = { name: e.name || '', kcal: isNum(e.kcal) ? Math.round(e.kcal) : 0, protein: isNum(e.protein) ? round1(e.protein) : 0, carbs: isNum(e.carbs) ? round1(e.carbs) : 0, fat: isNum(e.fat) ? round1(e.fat) : 0 };
      const nameIn = el('input', { type: 'text', placeholder: 'Name', value: vals.name, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', onInput: (ev) => { vals.name = ev.target.value; }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
      body.append(el('div', { class: 'field' }, el('div', { class: 'field-label' }, 'Name'), nameIn));
      body.append(el('div', { class: 'food-fields' },
        valueTile({ label: 'kcal', unit: 'kcal', decimals: 0, max: LIMITS.kcal.max, get: () => vals.kcal, set: (v) => { vals.kcal = v; } }),
        valueTile({ label: 'Protein', unit: 'g', decimals: 1, max: 500, get: () => vals.protein, set: (v) => { vals.protein = v; } }),
        valueTile({ label: 'Kohlenhydrate', unit: 'g', decimals: 1, max: 1000, get: () => vals.carbs, set: (v) => { vals.carbs = v; } }),
        valueTile({ label: 'Fett', unit: 'g', decimals: 1, max: 500, get: () => vals.fat, set: (v) => { vals.fat = v; } })));
      getValues = () => vals;
    }
    const mealChips = chips({ items: MEALS, value: st.meal, onChange: (id) => { st.meal = id; } });
    body.append(mealChips.el);
    if (isEdit) {
      footer.append(button('Löschen', { kind: 'text', full: true, onClick: () => { const removed = removeEntry(st.entry.id); if (removed) toastDeleted(removed); h.close('deleted'); } }));
      footer.append(button('Speichern', { kind: 'primary', full: true, onClick: () => saveEdit(getValues) }));
    } else {
      footer.append(button('Hinzufügen', { kind: 'primary', full: true, onClick: saveAdd }));
    }
  }
  function saveAdd() {
    if (!st.food) return;
    const e = addEntry({ food: st.food, grams: st.grams, date: st.date, meal: st.meal });
    toastAdded(e);
    finish(e);
  }
  function saveEdit(getValues) {
    const id = st.entry.id;
    let old = null;
    if (!getValues) {
      const patch = { meal: st.meal };
      if (st.grams !== st.entry.grams) patch.grams = st.grams; // nur bei neuer Menge neu rechnen (Historie bleibt sonst exakt)
      old = updateEntry(id, patch);
    } else {
      const v = getValues();
      old = updateEntry(id, { name: (v.name || '').trim() || 'Schnell-Eintrag', kcal: Math.round(v.kcal || 0), protein: round1(v.protein || 0), carbs: round1(v.carbs || 0), fat: round1(v.fat || 0), meal: st.meal });
    }
    if (old) toast({ text: 'Gespeichert', actionLabel: 'Rückgängig', onAction: () => restoreEntry(old) });
    finish(store.get('foodEntries', id));
  }

  // ----- Manueller Modus: Name · Marke · Werte pro 100 g · Menge · Mahlzeit -----
  const isManualValid = () => !!(st.m && st.m.name.trim() && isNum(st.m.kcal));
  function renderManual(body, footer) {
    const m = st.m;
    const primary = button(st.entry ? 'Speichern' : 'Speichern & hinzufügen', { kind: 'primary', full: true, onClick: saveManual });
    const validate = () => { primary.disabled = !isManualValid(); };
    if (st.hint) body.append(el('div', { class: 'food-hint' }, icon('info', { size: 16 }), el('span', null, st.hint)));
    if (dateCaption()) body.append(dateCaption());
    if (aiStatus().ready) {
      const fileIn = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: (ev) => { const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (file) readLabel(file); } });
      const labelBtn = button(st.busy ? 'Lese Etikett…' : 'Etikett fotografieren', { kind: 'secondary', size: 'sm', icon: st.busy ? null : 'camera', disabled: st.busy, onClick: () => fileIn.click() });
      if (st.busy) labelBtn.prepend(el('span', { class: 'spinner' }));
      body.append(el('div', { class: 'hstack' }, labelBtn, fileIn));
    }
    if (st.note) body.append(caption(st.note));
    // enterkeyhint + Enter→blur: als Home-Bildschirm-App zeigt iOS keine „Fertig“-Leiste über der Tastatur
    const nameIn = el('input', { type: 'text', placeholder: 'Name', value: m.name, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', onInput: (ev) => { m.name = ev.target.value; validate(); }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
    const brandIn = el('input', { type: 'text', placeholder: 'Marke (optional)', value: m.brand, autocomplete: 'off', enterkeyhint: 'done', onInput: (ev) => { m.brand = ev.target.value; }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
    body.append(el('div', { class: 'stack' }, nameIn, brandIn));
    const unitSeg = segmented({ items: [{ id: 'g', label: 'g' }, { id: 'ml', label: 'ml' }], value: m.unit, className: 'food-unit-seg', onChange: (id) => { m.unit = id; render(); } });
    body.append(el('div', { class: 'food-per-row' }, el('div', { class: 'field-label' }, `Nährwerte pro 100 ${m.unit}`), unitSeg.el));
    const live = el('div', { class: 'food-live tnum' });
    const updLive = () => { live.textContent = liveLine({ kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat }, st.grams); };
    body.append(el('div', { class: 'food-fields' },
      valueTile({ label: 'kcal', unit: 'kcal', decimals: 0, max: 1000, get: () => m.kcal, set: (v) => { m.kcal = v; }, onChange: () => { validate(); updLive(); } }),
      valueTile({ label: 'Protein', unit: 'g', decimals: 1, max: 100, get: () => m.protein, set: (v) => { m.protein = v; }, onChange: updLive }),
      valueTile({ label: 'Kohlenhydrate', unit: 'g', decimals: 1, max: 100, get: () => m.carbs, set: (v) => { m.carbs = v; }, onChange: updLive }),
      valueTile({ label: 'Fett', unit: 'g', decimals: 1, max: 100, get: () => m.fat, set: (v) => { m.fat = v; }, onChange: updLive })));
    const sp = stepper({ value: st.grams, step: 10, min: LIMITS.grams.min, max: LIMITS.grams.max, decimals: 0, unit: m.unit, size: 'md', title: 'Menge', onChange: (v) => { st.grams = v; updLive(); } });
    body.append(el('div', { class: 'field' }, el('div', { class: 'field-label' }, 'Menge'), sp.el));
    body.append(live);
    updLive();
    const mealChips = chips({ items: MEALS, value: st.meal, onChange: (id) => { st.meal = id; } });
    body.append(mealChips.el);
    validate();
    footer.append(primary);
  }
  function saveManual() {
    if (!isManualValid()) return;
    const m = st.m; const base = st.editingFood;
    const saved = saveFood({
      id: base ? base.id : undefined,
      barcode: st.barcode || (base ? base.barcode : null) || null,
      name: m.name.trim(), brand: m.brand.trim(),
      per100: { kcal: Math.round(m.kcal), protein: m.protein, carbs: m.carbs, fat: m.fat },
      unit: m.unit, servingG: isNum(m.servingG) ? m.servingG : undefined, source: 'manual',
    });
    if (!saved) return;
    if (st.entry) {
      const old = updateEntry(st.entry.id, { grams: st.grams, meal: st.meal });
      if (old) toast({ text: 'Gespeichert', actionLabel: 'Rückgängig', onAction: () => restoreEntry(old) });
      finish(store.get('foodEntries', st.entry.id));
    } else {
      const e = addEntry({ food: saved, grams: st.grams, date: st.date, meal: st.meal });
      toastAdded(e);
      finish(e);
    }
  }
  async function readLabel(file) {
    st.busy = true; st.note = ''; render();
    try {
      const url = await fileToDataURL(file, { max: 1024, quality: 0.85 });
      const r = await readNutritionLabel(url);
      const m = st.m; const p = (r && r.per100) || {};
      if (r.name && !m.name.trim()) m.name = r.name;
      if (r.brand && !m.brand.trim()) m.brand = r.brand;
      if (isNum(p.kcal)) m.kcal = Math.round(p.kcal);
      if (isNum(p.protein)) m.protein = round1(p.protein);
      if (isNum(p.carbs)) m.carbs = round1(p.carbs);
      if (isNum(p.fat)) m.fat = round1(p.fat);
      if (isNum(r.servingG) && r.servingG > 0) m.servingG = Math.round(r.servingG);
      st.note = 'Etikett gelesen – bitte Werte prüfen.';
    } catch (e) {
      st.note = (e && e.message) || 'Etikett konnte nicht gelesen werden.';
    }
    st.busy = false;
    render();
  }

  // ----- Öffentliche Zusätze (Lade-Zustand aus dem Scanner) -----
  function setFood(f) {
    if (closed) return;
    if (!f) { setManual('Nicht gefunden – Werte eingeben'); return; }
    st.food = f; st.entry = null;
    st.grams = initialGrams(st);
    if (!hasKcal(f)) { // Produkt ohne kcal (z. B. nur Portionswerte bei OFF) → manuell, Name/Marke vorbelegt, Barcode bleibt dran
      st.editingFood = f; st.m = manualFrom(f); st.hint = NO_KCAL_HINT; st.mode = 'manual';
    } else {
      st.editingFood = null; st.hint = ''; st.mode = 'add';
    }
    render();
  }
  function setManual(text) {
    if (closed) return;
    st.hint = text || '';
    st.mode = 'manual';
    if (!st.m) st.m = manualFrom(null);
    render();
  }

  render();
  h.setFood = setFood;
  h.setManual = setManual;
  return h;
}
