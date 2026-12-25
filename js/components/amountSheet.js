// GymDex – Menge-Sheet (SPEC §6.4, Redesign §3.9, Vertrag in DEV.md).
// Menge + Mahlzeit für ein Lebensmittel wählen und eintragen · Eintrag ändern/löschen · Lade-Zustand (Barcode-Suche läuft)
// · manueller Modus (eigene Nährwerte, Barcode wird mitgespeichert, optional Etikett fotografieren).
// Runde 2: EIN Titel – der Sheet-Titel IST der Produktname (Marke klein dahinter, Produktbild 44 px davor), darunter im Kopf
// „100 g: 63 kcal · 11 g Protein“ + „Bearbeiten“; der Modus steht im Fuß („Hinzufügen“ bzw. „Speichern“ + „Löschen“).
// Runde 3: Menge „250 g“ über stepper({ unitInline }) (Einheit an der Zahl wie überall), Mengen-Chips mittig unter dem Stepper, Nährwert-Leiste
// in EINEM System – jede Zelle Zahl + Einheit über dem Nährstoff („158 kcal / KALORIEN · 28 g / PROTEIN (· KH · FETT nur mit Schalter)“, wie die
// Makro-Leiste im Mahlzeit-Sheet), Primärknopf mit Ergebnis „Hinzufügen · 158 kcal“ / „Speichern · 158 kcal“, Overline-Gruppen „MAHLZEIT“/„MENGE“.
// Option `grams` (Startmenge vor lastGrams, Protein-Hinweis); ein Eintrag MIT items[] (KI-Mahlzeit) wird sofort an
// openMealSheet({ entry, onSaved, onClose }) delegiert. Toasts dreizeilig: Eyebrow „HINZUGEFÜGT · FRÜHSTÜCK“ · „+158 kcal“ (KI-Schätzung „≈ 445 kcal“)
// · „Skyr natur · 250 g“. Runde 4: Makros überall nach format.fmtMacro (ab 10 g ganzzahlig) – die Leiste zeigt dieselbe Zahl wie die Essen-Zeile.
// Runde 5: Primärknopf mit Ziel wie im Mahlzeit-Sheet („Zu Snacks hinzufügen · 158 kcal“, bis 360 px „Hinzufügen · 158 kcal“), auch die Je-100-g-Werte nach
// fmtMacro („13,5 g“ → „14 g“), Kopfzeile ohne „·“ am Zeilenrand, Toast-Unterzeilen aus ganzen Wörtern (toastSub misst die Zeile, toastList: „Skyr natur,
// Banane und 4 weitere“), Bild-Ersatz foodGlyph: Glyphe der Lebensmittelgruppe statt Buchstabe (KI-Schätzung Funken bzw. Mikrofon, Schnell-Eintrag Blitz).
// Runde 6: Menge als großer Stepper (size 'xl' = Gewicht-Hero 60/900) mit den Mengen-Chips als EIN Block; der Chip der geltenden Menge als Türkis-Umriss
// (volle Türkis-Fläche nur am Primärknopf); Toast-Name wie eine iOS-Mitteilung (voller Name an der Kante gekürzt statt „Vollkornbrot…“ mit freier Zeile);
// Glyphe auch für KI-Schätzungen nach Gruppe (ohne Treffer Funken, nie das Mikrofon).
// Runde 7: Toast-Unterzeile ohne Ellipsen-Luft – der Name endet mit seiner Box (fitSub kürzt an der Kante selbst: ganze Grapheme + „…“), der Trenner „ · “
// steht als Text in der Meta (vor und hinter dem Punkt dasselbe Leerzeichen); Einheiten in Versal-Zeilen laufen versal mit (ui.subUnit: „NÄHRWERTE PRO 100 G“).
// Runde 8: Bild-Ersatz genauer – „Reis gekocht“, „Haferflocken“ und „Vollkornbrot“ trugen dieselbe Brotscheibe, „Banane“ den Apfel: eigene Glyphen für
// Flocken/Getreide (Ähre), Reis/Nudeln/Beilagen (Reisschale – Hügel statt Löffel, die Schale mit Löffel bleibt das Protein-Symbol) und die Banane.
// Schreibt Essen NUR über nutrition.js. Farben nur über Tokens/Bausteine.

import * as store from '../core/store.js';
import { el, button, stepper, chips, segmented, openSheet, openNumPad, toast, icon, caption, label, overline, subUnit } from '../core/ui.js';
import { saveFood, addEntry, updateEntry, removeEntry, restoreEntry } from '../core/nutrition.js';
import { openMealSheet } from './mealSheet.js';
import { macrosFor } from '../core/off.js';
import { fmtNum, fmtInt, fmtMacro, fmtMacroNum, truncate, shortName, round1, APPROX, ELLIPSIS } from '../core/format.js';
import { today, fmtDay } from '../core/dates.js';
import { MEALS, mealLabel, autoMeal, LIMITS } from '../core/constants.js';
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
/** Menge eines Eintrags für die Toast-Unterzeile: „250 g“ · KI-Mahlzeit „3 Teile“ · Schnell-Eintrag ohne Menge „30 g Protein“ (Makro-Regel wie die Zeile) */
function entryAmount(e) {
  if (Array.isArray(e.items)) { const n = e.items.length; return `${n} ${n === 1 ? 'Teil' : 'Teile'}`; }
  return e.grams ? fmtAmount(e.grams, unitOfEntry(e)) : `${fmtMacro(e.protein)} Protein`;
}
/** Hauptzeile der Essen-Toasts: „+158 kcal“ / „−158 kcal“ / „158 kcal“; eine KI-Schätzung „≈ 445 kcal“ wie in der Liste – ohne Vorzeichen (das Eyebrow
 *  „HINZUGEFÜGT“/„GELÖSCHT“ sagt die Richtung; „≈ +445“ läse sich wie Rauschen) */
const toastKcal = (e, sign = '') => `${e && e.source === 'ai' ? APPROX : sign}${fmtInt(e && e.kcal)} kcal`;
const entryName = (e) => e.name || (Array.isArray(e.items) ? 'Mahlzeit' : 'Eintrag');
const mealOfEntry = (e) => (e && MEALS.some((m) => m.id === e.meal) ? mealLabel(e.meal) : null);
// ---------- Toast-Unterzeilen: Name wie eine iOS-Mitteilung (voll bzw. an der Kante gekürzt), nie eine Lücke vor „· 3 Teile“ ----------
/** Fassungen eines Namens von lang nach kurz, jede aus ganzen Wörtern (format.shortName): „Vollkornbrot mit Hüttenkäse und Apfel“ →
 *  „Vollkornbrot mit Hüttenkäse…“ → „Vollkornbrot…“ (ein Gericht auf seinen Kern – die kürzeste Fassung ist der Text für die Pausen-Pille) */
function nameVariants(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim() || 'Eintrag';
  const out = [s, shortName(s, { max: 30 }), shortName(s, { max: 22 }), shortName(s, { max: 16, dish: true, mark: true }), shortName(s, { max: 12, dish: true, mark: true })];
  return out.filter((v, i) => v && out.indexOf(v) === i);
}
/** Schriftgröße eines Knotens in px (Messen der Luft hinter einer Fassung); ohne Layout 13 (= --fs-caption) */
function fontPx(node) {
  try { return (typeof getComputedStyle === 'function' && parseFloat(getComputedStyle(node).fontSize)) || 13; } catch { return 13; }
}
/** Zeichen eines Textes als ganze Grapheme (Umlaute, Emoji mit Zusätzen bleiben ganz); ohne Intl.Segmenter Code-Punkte */
const GRAPHEMES = typeof Intl === 'object' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null;
const graphemes = (s) => (GRAPHEMES ? Array.from(GRAPHEMES.segment(s), (x) => x.segment) : Array.from(s));
/**
 * span.food-toast-sub = Text · Meta („ · 3 Teile“ bleibt IMMER stehen) – gemessen, sobald der Toast steht (ResizeObserver, auch nach dem Warten unter einem
 * Sheet; ohne ihn im nächsten Frame). Bis dahin steht die kürzeste Fassung darin: die übernimmt auch die Pausen-Pille als Text, wenn sie die Bestätigung zeigt.
 * edge: false (Aufzählungen, toastList) → die längste Fassung, die passt, sonst die letzte („6 Einträge“ – nie eine angeschnittene Zahl).
 * edge: true (ein Name, toastSub) → wie eine iOS-Mitteilung: der volle Name, wenn er passt; sonst eine Fassung aus ganzen Wörtern, die die Zeile füllt
 * (höchstens ≈ 2 em Luft dahinter); sonst der volle Name, an der echten Kante gekürzt („Vollkornbrot mit Hüttenk… · 3 Teile“) – nie „Vollkornbrot… · 3 Teile“
 * mit 60 px freier Zeile. Gekürzt wird HIER (clip: längster Anfang aus ganzen Graphemen + „…“, der passt), nicht per CSS-Ellipse: die setzt das „…“ bis zu
 * eine Glyphe vor die Kante der geschrumpften Box, und diese Luft stand als zweite Lücke vor dem „·“. So endet die Box mit dem Text (food.css: clip, keine
 * gap); der Trenner „ · “ steht als Text in der Meta (white-space: pre) – vor und hinter dem Punkt dasselbe Leerzeichen der Schrift.
 */
function fitSub(variants, meta = '', { edge = false } = {}) {
  const list = variants.length ? variants : [''];
  const short = list[list.length - 1];
  const textEl = el('span', { class: 'food-toast-name' }, short);
  const node = el('span', { class: 'food-toast-sub' }, textEl, meta ? el('span', { class: 'food-toast-meta' }, ` · ${meta}`) : null);
  // die Pillen-Fassung bleibt am Knoten, auch nachdem der Toast gemessen hat (data-pill) – für eine stehende Bestätigung, die erst beim Ansichtswechsel in
  // die Pausen-Pille wandert (ui.plainText liest data-pill statt textContent = der gemessenen, ggf. langen Fassung)
  node.dataset.pill = meta ? `${short} · ${meta}` : short;
  const fits = () => textEl.scrollWidth <= textEl.clientWidth + 1; // +1: Rundung der Layout-Breiten; ≤ 1 px Überstand schneidet nur Glyphen-Luft ab (clip)
  /** längster Anfang von s aus ganzen Graphemen + „…“, der in die Zeile passt (Binärsuche; Leerzeichen/Satzzeichen vor dem „…“ entfallen) */
  const clip = (s) => {
    const g = graphemes(s);
    const cut = (k) => g.slice(0, k).join('').replace(/[\s,;:·–(&+\/-]+$/u, '') + '…';
    let lo = 1, hi = g.length - 1, best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      textEl.textContent = cut(mid);
      if (fits()) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    textEl.textContent = best ? cut(best) : '…';
  };
  const fit = () => {
    if (!node.isConnected || !(textEl.clientWidth > 0)) return;
    if (!edge) { for (const v of list) { textEl.textContent = v; if (fits()) return; } clip(short); return; } // keine passt: die letzte an der Kante
    textEl.textContent = list[0];
    if (fits()) return;
    const room = textEl.clientWidth; // der zu lange Name ist auf den Platz neben der Meta geschrumpft (min-width: 0)
    const slack = 2 * fontPx(textEl);
    for (const v of list.slice(1)) {
      textEl.textContent = v;
      const w = textEl.scrollWidth;
      if (w > room + 1) continue;
      if (room - w <= slack) return; // ganze Wörter, die die Zeile füllen
      break;                         // passt nur mit viel Luft (z. B. der Gericht-Kern) – dann lieber mehr vom Namen
    }
    clip(list[0]);                   // an der echten Kante gekürzt, die Meta bleibt stehen
  };
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => { if (node.isConnected) fit(); else ro.disconnect(); });
    ro.observe(node);
  } else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fit);
  return node;
}
/** Toast-Unterzeile eines Eintrags: Name · Menge („Skyr natur · 250 g“, „Vollkornbrot mit Hütt… · 3 Teile“ – voller Name bzw. ganze Wörter, sonst an der
 *  Kante gekürzt; die Pausen-Pille bekommt den Kern „Vollkornbrot… · 3 Teile“). Auch vom Mahlzeit-Sheet genutzt. */
export function toastSub(name, meta = '') {
  return fitSub(nameVariants(name), meta, { edge: true });
}
const entryToastSub = (e) => toastSub(entryName(e), entryAmount(e));
/**
 * Toast-Unterzeile für mehrere Einträge („Wie gestern“): ganze Namen, die Anzahl steckt im Satz – „Skyr natur, Banane und 4 weitere“ · „Skyr natur und Banane“
 * · „Skyr natur, Banane und Reis gekocht“; bei Platzmangel „Skyr natur und 5 weitere“ bzw. „6 Einträge“. Gleiche Namen zählen einmal („2× Banane“).
 * Ein einzelner Eintrag bekommt die Zeile von toastAdded („Skyr natur · 250 g“).
 */
export function toastList(entries) {
  const list = (Array.isArray(entries) ? entries : []).filter(Boolean);
  if (list.length === 1) return entryToastSub(list[0]);
  const names = []; const count = new Map();
  for (const e of list) {
    // Gericht ohne Lebensmittel auf seinen Kern („Vollkornbrot“), sonst ganze Wörter bis 18 Zeichen – in der Aufzählung ohne „…“ („Haferflocken, Banane und …“)
    const nm = shortName(entryName(e), { dish: !e.foodId }).replace(/…$/u, '');
    if (!count.has(nm)) names.push(nm);
    count.set(nm, (count.get(nm) || 0) + 1);
  }
  const n = list.length;
  const left = (k) => n - names.slice(0, k).reduce((a, nm) => a + count.get(nm), 0);
  const more = (r) => (r === 1 ? 'ein weiterer' : `${fmtInt(r)} weitere`);
  const v = [];
  if (names.length === 1) v.push(`${fmtInt(n)}× ${names[0]}`);
  if (names.length === 2) v.push(`${names[0]} und ${names[1]}`);
  if (names.length === 3) v.push(`${names[0]}, ${names[1]} und ${names[2]}`);
  if (names.length >= 3) v.push(`${names[0]}, ${names[1]} und ${more(left(2))}`);
  if (names.length >= 2) v.push(`${names[0]} und ${more(left(1))}`);
  v.push(`${fmtInt(n)} Einträge`);
  return fitSub(v.filter((x, i) => v.indexOf(x) === i));
}
/** Toast nach dem Eintragen: „HINZUGEFÜGT · FRÜHSTÜCK“ · „+158 kcal“ (Hauptzeile 17/700 = die Zahl, wie der Satz-Toast „65 kg × 8“) · „Skyr natur · 250 g“.
 *  Rückgängig löscht den Eintrag wieder (Redesign §4.8). Auch für KI-Mahlzeiten (mealSheet) und die Zuletzt-Chips auf Heute. */
export function toastAdded(entry) {
  if (!entry) return;
  const meal = mealOfEntry(entry);
  toast({
    eyebrow: meal ? `Hinzugefügt · ${meal}` : 'Hinzugefügt', text: toastKcal(entry, '+'), sub: entryToastSub(entry),
    actionLabel: 'Rückgängig', onAction: () => removeEntry(entry.id),
  });
}
/** Toast nach dem Ändern (wie toastAdded: „GESPEICHERT · FRÜHSTÜCK“ · „158 kcal“ · „Skyr natur · 250 g“) – Rückgängig stellt den alten Stand wieder her. */
function toastSaved(entry, old) {
  if (!old) return;
  const e = entry || old;
  const meal = mealOfEntry(e);
  toast({ eyebrow: meal ? `Gespeichert · ${meal}` : 'Gespeichert', text: toastKcal(e), sub: entryToastSub(e), actionLabel: 'Rückgängig', onAction: () => restoreEntry(old) });
}
/** Toast nach dem Löschen („GELÖSCHT · FRÜHSTÜCK“ · „−158 kcal“ · „Skyr natur · 250 g“ – welcher von zwei gleichen Einträgen) – Rückgängig stellt ihn wieder her. */
export function toastDeleted(entry) {
  if (!entry) return;
  const meal = mealOfEntry(entry);
  toast({ eyebrow: meal ? `Gelöscht · ${meal}` : 'Gelöscht', text: toastKcal(entry, '−'), sub: entryToastSub(entry), actionLabel: 'Rückgängig', onAction: () => restoreEntry(entry) });
}
/** KH/Fett zeigen? (Profil „KH und Fett anzeigen“, Standard an) – sonst nur kcal + Protein in Kopfzeile und Nährwert-Leiste */
const showCarbsFat = () => store.getSettings().showCarbsFat !== false;
/** „63 kcal · 11 g Protein“ für Listen (Makros nach fmtMacro: „372 kcal · 14 g Protein“); basis: true hängt „/ 100 g“ an (die Suchliste nennt die Basis einmal
 *  im Sektionskopf „JE 100 G“) */
export function per100Short(food, { basis = true } = {}) {
  const p = (food && food.per100) || {};
  return `${fmtInt(p.kcal)} kcal${basis ? ` / 100 ${unitOf(food)}` : ''} · ${gOrDash(p.protein)} Protein`;
}
/** „100 g: 63 kcal · 11 g Protein · 4 g KH · 0,2 g Fett“ (carbsFat: false → nur kcal + Protein) */
export function per100Line(food, { carbsFat = true } = {}) {
  const p = (food && food.per100) || {};
  const parts = [`${fmtInt(p.kcal)} kcal`, `${gOrDash(p.protein)} Protein`];
  if (carbsFat) parts.push(`${gOrDash(p.carbs)} KH`, `${gOrDash(p.fat)} Fett`);
  return `100 ${unitOf(food)}: ${parts.join(' · ')}`;
}
/** Dieselbe Zeile als Gruppen für den Sheet-Kopf: [„100 g: 63 kcal“, „11 g Protein“] und (mit KH/Fett) [„4 g KH“, „0,2 g Fett“] – umbrochen wird zwischen
 *  Teilen, bevorzugt zwischen den Gruppen (paintHead, food.css .food-per-*) */
function per100Groups(food, { carbsFat = true } = {}) {
  const p = (food && food.per100) || {};
  const groups = [[`100 ${unitOf(food)}: ${fmtInt(p.kcal)} kcal`, `${gOrDash(p.protein)} Protein`]];
  if (carbsFat) groups.push([`${gOrDash(p.carbs)} KH`, `${gOrDash(p.fat)} Fett`]);
  return groups;
}
/** „= 189 kcal · 33 g Protein · 12 g KH · 0,6 g Fett“ (eine Zeile, z. B. für VoiceOver-Beschriftungen; Makros nach format.fmtMacro) */
export function liveLine(per100, grams) {
  const m = macrosFor(per100 || {}, grams);
  return `= ${fmtInt(m.kcal)} kcal · ${fmtMacro(m.protein)} Protein · ${fmtMacro(m.carbs)} KH · ${fmtMacro(m.fat)} Fett`;
}
/**
 * Ergebnis im Sheet als Nährwert-Leiste in EINEM System: jede Zelle Zahl + Einheit (20/900 + 13/600) über dem Nährstoff (.label) –
 * „158 kcal / KALORIEN · 28 g / PROTEIN · 10 g / KH · 0,5 g / FETT“ wie die Makro-Leiste im Mahlzeit-Sheet. Makros nach format.fmtMacroNum (ab 10 g
 * ganzzahlig, darunter 1 Nachkomma) – dieselbe Zahl, die danach in der Essen-Zeile steht („28 g Protein“, nicht „27,5“). carbsFat: false (Profil-Schalter aus)
 * → nur Kalorien + Protein. set(per100, grams) rechnet und füllt alle Zellen (Rückgabe: die Werte), show(m) zeigt fertige Werte, clear() → „–“.
 */
const LIVE_CELLS = [{ key: 'kcal', name: 'Kalorien', unit: 'kcal' }, { key: 'protein', name: 'Protein', unit: 'g' }, { key: 'carbs', name: 'KH', unit: 'g' }, { key: 'fat', name: 'Fett', unit: 'g' }];
function liveRow({ carbsFat = true } = {}) {
  const cells = (carbsFat ? LIVE_CELLS : LIVE_CELLS.slice(0, 2)).map((c) => ({ ...c, num: el('span', { class: 'food-live-num tnum' }) }));
  // Lesereihenfolge je Zelle Zahl → Einheit → Name: VoiceOver liest „158 kcal, Kalorien, 28 g, Protein, …“ ohne eigenes aria-label
  const node = el('div', { class: 'food-live' + (carbsFat ? '' : ' two') }, ...cells.map((c) => el('div', { class: 'food-live-cell' }, c.num, label(c.name))));
  const paint = (m) => {
    node.classList.toggle('is-empty', !m);
    for (const c of cells) {
      c.num.textContent = !m ? '–' : c.key === 'kcal' ? fmtInt(m.kcal) : fmtMacroNum(m[c.key]);
      if (m) c.num.append(el('span', { class: 'food-live-unit' }, ' ' + c.unit)); // das Leerzeichen steht IN der Einheit (13 px ≈ 3 px Abstand, wie .meal-macro-unit)
    }
  };
  paint(null);
  return {
    el: node, clear: () => paint(null), show: (m) => paint(m || null),
    set: (per100, grams) => { const m = macrosFor(per100 || {}, grams); paint(m); return m; },
  };
}
/** Primärknopf mit Ziel und Ergebnis wie im Mahlzeit-Sheet: meal (Mahlzeit-ID) → „Zu Snacks hinzufügen · 158 kcal“, bis 360 px Breite die Kurzform
 *  „Hinzufügen · 158 kcal“ (food.css .food-cta-*; die kcal bleiben immer); ohne meal „Speichern · 158 kcal“. Ohne kcal (0 bzw. unbekannt) nur das Verb.
 *  Auch vom Schnell-Segment des Hinzufügen-Sheets genutzt („Zu Mittag hinzufügen · 500 kcal“). */
export function setCtaLabel(btn, verb, kcal, { meal = null } = {}) {
  if (!btn) return;
  const tail = isNum(kcal) && Math.round(kcal) > 0 ? ` · ${fmtInt(kcal)} kcal` : '';
  const target = meal && MEALS.some((m) => m.id === meal) ? `Zu ${mealLabel(meal)} ${verb.charAt(0).toLowerCase()}${verb.slice(1)}` : null;
  const span = btn.querySelector('span') || btn;
  if (!target) { span.textContent = verb + tail; return; }
  span.replaceChildren(el('span', { class: 'food-cta-long' }, target), el('span', { class: 'food-cta-short' }, verb), tail);
}
/** Gespeicherte Werte eines Eintrags (kcal/Protein/KH/Fett) – Menge unverändert → das Sheet zeigt genau das, was gespeichert bleibt */
const entryMacros = (e) => ({ kcal: Number(e.kcal) || 0, protein: Number(e.protein) || 0, carbs: Number(e.carbs) || 0, fat: Number(e.fat) || 0 });
const unitOf = (food) => ((food && food.unit) === 'ml' ? 'ml' : 'g');
const gOrDash = (v) => (v === null || v === undefined ? '– g' : fmtMacro(v)); // EINE Zahl-Regel wie Zeile und Leiste: „14 g“, „1,1 g“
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

/** Platzhalterbild (Besteck) für ein einzelnes Lebensmittel ohne Foto (Sheet-Kopf nach Ladefehler); in Listen steht stattdessen foodGlyph */
export function foodPlaceholder(size = 56, className = 'food-head-ph') {
  return el('div', { class: className }, icon('utensils', { size: Math.round(size * 0.45) }));
}

// ---------- Bild-Ersatz in Listen: Glyphe der Lebensmittelgruppe statt Buchstabe (Strich wie ui.ICONS: 24er-Raster, currentColor, runde Enden) ----------
// Jede Glyphe sitzt mittig im Raster, samt Strich höchstens 20 × 20 Einheiten – sonst springt eine Glyphe in der Spalte der 40/44-px-Kacheln heraus.
const FOOD_GLYPHS = {
  fruit: '<path d="M12 7.6c-1.4-1.2-3.3-1.6-5-.9C4.6 7.7 3.8 10.6 4.6 13.7c.9 3.6 3.4 6.8 5.7 6.8.7 0 1.2-.4 1.7-.4s1 .4 1.7.4c2.3 0 4.8-3.2 5.7-6.8.8-3.1 0-6-2.4-7-1.7-.7-3.6-.3-5 .9z"/><path d="M12 7.6c0-1.8.5-3.1 1.6-4.1"/><path d="M13.4 5.6c1.7.4 3.3-.2 4.2-1.8-1.7-.4-3.3.2-4.2 1.8z"/>', // Apfel mit Blatt
  banana: '<path d="M15.2 6.4C15.4 11.8 11 16.2 4.6 17.6c-1 .2-1 1.6 0 2 8 3.4 17.5-4.2 15.2-12.8z"/><path d="M16.6 6.2 17.2 3.6"/>', // Banane mit Stiel
  dairy: '<path d="M7.5 9.5 9.5 6h5l2 3.5V19a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19z"/><path d="M7.5 9.5h9M10 6V3.5h4V6"/>', // Milchtüte
  bread: '<path d="M6 11.6A4 4 0 0 1 8 4h8a4 4 0 0 1 2 7.6V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19z"/>', // Brotscheibe
  cereal: '<path d="M12 21V8.8"/><path d="M12 8.8C14.5 7.5 14.5 4.3 12 3C9.5 4.3 9.5 7.5 12 8.8zM12 13.3C12.2 10.7 9.4 8.7 7.1 9.7C6.9 12.3 9.6 14.3 12 13.3zM12 13.3C14.4 14.3 17.1 12.3 16.9 9.7C14.6 8.7 11.8 10.7 12 13.3zM12 18.3C12.2 15.7 9.4 13.7 7.1 14.7C6.9 17.3 9.6 19.3 12 18.3zM12 18.3C14.4 19.3 17.1 17.3 16.9 14.7C14.6 13.7 11.8 15.7 12 18.3z"/>', // Ähre: Halm, Spitzkorn, zwei Kornpaare
  rice: '<path d="M4 11.5h16a8 6.5 0 0 1-16 0z"/><path d="M6.2 11.5c0-1.8 1.4-3 3-2.7.6-1.8 1.4-2.8 2.8-2.8s2.2 1 2.8 2.8c1.6-.3 3 .9 3 2.7"/>', // Reisschale mit Hügel (ohne Löffel – Schale + Löffel = Protein)
  meat: '<path d="M10.2 13.8C8.1 11.7 8.4 8 10.9 5.5s6.2-2.8 8.3-.7.8 5.8-1.7 8.3-6.2 2.8-7.3.7z"/><path d="M10.2 13.8 6.9 17.1"/><circle cx="5.4" cy="16.8" r="1.6"/><circle cx="7.2" cy="18.6" r="1.6"/>', // Keule
  fish: '<path d="M3 12c2.2-3.4 5-5 8.2-5 3 0 5.4 1.6 7 4.2L21 8.5v7l-2.8-2.7c-1.6 2.6-4 4.2-7 4.2-3.2 0-6-1.6-8.2-5z"/><path d="M7.4 11.3h.01"/>',
  egg: '<path d="M12 3.5c3.6 0 6.5 5.5 6.5 9.8a6.5 6.5 0 0 1-13 0C5.5 9 8.4 3.5 12 3.5z"/><path d="M8.8 13.6a3.3 3.3 0 0 0 2.4 3"/>',
  veg: '<path d="M4 20 12.7 6.7a3.2 3.2 0 0 1 4.5 4.5z"/><path d="M17 7l3.2-3.2M17 7l.4-3.4M17 7l3.4-.4"/><path d="M10.4 12.2l1.4 1.4M7.9 16l1.1 1.1"/>', // Karotte
  drink: '<path d="M6 7.5h12l-1.4 11.6a1.6 1.6 0 0 1-1.6 1.4H9a1.6 1.6 0 0 1-1.6-1.4z"/><path d="M6.5 11.5h11"/><path d="M13 7.5 15 3.5h3"/>', // Glas mit Strohhalm
  sweet: '<path d="M20.5 12A8.5 8.5 0 1 1 12 3.5a3 3 0 0 0 3.5 3.5 3 3 0 0 0 5 5z"/><path d="M8.5 10h.01M12 15.5h.01M8.5 15h.01M13.5 11h.01"/>', // angebissener Keks
  nut: '<path d="M5 10.5C5 7.2 8.1 5 12 5s7 2.2 7 5.5z"/><path d="M12 5V3"/><path d="M6.5 10.5c0 4.5 2.4 8.3 5.5 10 3.1-1.7 5.5-5.5 5.5-10"/>', // Nuss (Eichel-Form)
};
/**
 * Stichwörter je Gruppe (klein; Umlaute plus ae/oe/ue, ein paar englische). „=wort“ nur als ganzes Wort („Ei“, nicht „Brei“), „-wort“ nur am Wortende („Grüntee“,
 * nicht „Steak“). Je Wort gewinnt der Treffer, der am weitesten hinten endet – im Kompositum trägt das Grundwort („Käsebrot“ = Brot, „Haferflocken“ = Ähre,
 * „Vollkornnudeln“ = Reisschale, „Apfelsaft“ = Getränk) –, bei Gleichstand der längere („Schwein“ vor „-wein“, „Reis“ vor „-eis“, „Reiswaffel“ vor „Waffel“,
 * „Tortellini“ vor „Torte“). Das erste Wort mit Treffer entscheidet („Hähnchen mit Reis“).
 */
const FOOD_WORDS = {
  fruit: 'apfel äpfel apple birne beere berry berries traube orange mandarine clementine kiwi mango ananas melone pfirsich nektarine kirsche pflaume zwetschge aprikose obst frucht früchte fruit zitrone limette limone grapefruit dattel feige rosine papaya maracuja litschi obstsalat fruchtsalat',
  banana: 'banane banana bananas',
  dairy: 'skyr joghurt jogurt yoghurt yogurt quark milch käse kaese cheese mozzarella feta parmesan gouda emmentaler cheddar camembert mascarpone ricotta halloumi sahne schmand kefir ayran cottage =butter =brie',
  bread: 'brot brötchen broetchen semmel schrippe toast baguette ciabatta vollkorn wrap tortilla bagel brezel breze laugen knäcke reiswaffel pizza croissant',
  cereal: 'hafer oats müsli muesli granola porridge flakes flocken grieß griess kleie dinkel weizen roggen gerste getreide cerealien cereal',
  rice: 'reis basmati risotto nudel noodle pasta spaghetti penne fusilli tagliatelle makkaroni rigatoni farfalle lasagne ravioli tortellini gnocchi spätzle maultasche couscous bulgur quinoa hirse polenta kartoffel pommes',
  meat: 'hähnchen haehnchen hühnchen huhn chicken pute truthahn rind beef steak hack schwein pork schnitzel wurst würstchen salami schinken speck bacon frikadelle bulette burger döner doener gyros kebab kebap fleisch fleischkäse leberkäse lamm =ente entenbrust chorizo gulasch nugget kassler kasseler mett pastrami',
  fish: 'fisch fish lachs salmon forelle kabeljau dorsch hering matjes makrele sardine garnele shrimp scampi krabbe muschel calamari sushi pangasius scholle',
  egg: '=ei =eier =egg =eggs rührei ruehrei spiegelei hühnerei omelett eiklar eigelb eiweiß eiweiss',
  veg: 'gemüse gemuese veggie salat salad tomate tomato gurke paprika brokkoli broccoli karotte möhre moehre zucchini aubergine spinat kohl zwiebel mais erbse bohne linse avocado pilz champignon rucola spargel kürbis mangold lauch sellerie fenchel edamame radieschen olive hummus tofu kraut',
  drink: 'wasser saft schorle cola limo fanta sprite spezi kaffee coffee cappuccino espresso macchiato =latte -tee kakao shake smoothie -bier radler -wein sekt prosecco energy =bull =mate matcha =chai kombucha getränk drink whey proteinpulver eiweißpulver eiweisspulver casein',
  sweet: 'schoko choco chocolate kuchen cake keks cookie gummi bonbon riegel donut muffin waffel eiscreme -eis pudding nutella praline torte brownie zucker honig marmelade konfitüre haribo snickers twix kitkat milka oreo popcorn chips flips dessert tiramisu crêpe crepe pancake strudel krapfen marzipan lakritz plätzchen',
  nut: 'nuss nüsse nuesse mandel cashew pistazie macadamia pekan kerne samen chia studentenfutter',
};
const FOOD_WORD_LIST = Object.entries(FOOD_WORDS).flatMap(([g, s]) => s.split(' ').filter(Boolean)
  .map((w) => (w[0] === '=' ? [w.slice(1), g, 'whole'] : w[0] === '-' ? [w.slice(1), g, 'end'] : [w, g, ''])));
const groupCache = new Map();
/** Lebensmittelgruppe eines Textes („Vollkornbrot mit Hüttenkäse“ → 'bread', „Reis gekocht“ → 'rice') oder null */
function foodGroupOf(text) {
  const key = String(text || '').toLocaleLowerCase('de');
  if (groupCache.has(key)) return groupCache.get(key);
  let hit = null;
  for (const w of key.split(/[^\p{L}]+/u)) {
    if (!w) continue;
    let best = null;
    for (const [kw, g, mode] of FOOD_WORD_LIST) {
      const i = mode === 'whole' ? (w === kw ? 0 : -1) : w.lastIndexOf(kw);
      if (i < 0 || (mode === 'end' && i + kw.length !== w.length)) continue;
      const end = i + kw.length;
      if (!best || end > best.end || (end === best.end && kw.length > best.len)) best = { g, end, len: kw.length };
    }
    if (best) { hit = best.g; break; }
  }
  if (groupCache.size > 500) groupCache.clear();
  groupCache.set(key, hit);
  return hit;
}
/**
 * Glyphe für einen Eintrag, ein Lebensmittel oder einen Zuletzt-Eintrag (stats.recentFoods): die Gruppe aus Name, Marke bzw. den Bestandteilen einer Mahlzeit
 * (Schlüssel von FOOD_GLYPHS) – auch für KI-Schätzungen („Vollkornbrot mit Hüttenkäse“ = Brot; eine aus einer Notiz beschriebene Mahlzeit zuletzt auch aus
 * der Notiz). KI-Schätzung ohne Treffer 'sparkle', ein Schnell-Eintrag ohne Treffer 'flash'; null → Buchstabe. Nie 'mic': das Mikrofon ist in Liste und
 * Mahlzeit-Sheet der Aufnahmeknopf – als Bild-Ersatz läse es sich wie ein zweiter.
 */
export function foodGlyphName(x) {
  if (!x) return null;
  const src = !Array.isArray(x.items) && x.entryId ? store.get('foodEntries', x.entryId) || x : x; // Zuletzt-Eintrag: Notiz und Bestandteile stehen am Eintrag
  const ai = src.source === 'ai';
  const items = Array.isArray(src.items) ? src.items : [];
  for (const t of [x.name, x.brand, ...items.map((it) => it && it.name), ai ? src.note : null]) {
    const g = t ? foodGroupOf(t) : null;
    if (g) return g;
  }
  if (ai) return 'sparkle';
  return !x.per100 && !x.foodId && !src.source && !items.length && !x.itemCount ? 'flash' : null;
}
function glyphSvg(d, size) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', size <= 22 ? 2 : 1.75);
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.innerHTML = d;
  return svg;
}
/**
 * Bild-Ersatz-Kachel für Listen (Essen, Suche, Zuletzt): className/Größe wie das Foto, Glyphe halb so groß in --muted-strong auf --surface-2 (.food-glyph) –
 * zeigt, WAS es ist, statt einer Spalte gleicher Platzhalter. Ohne Treffer der erste Buchstabe (foodMonogram), ohne Buchstaben das Besteck (phClass).
 */
export function foodGlyph(x, { size = 44, className = 'thumb food-thumb-44', phClass = 'thumb thumb-placeholder food-thumb-44' } = {}) {
  const name = foodGlyphName(x);
  const gs = Math.round(size / 2);
  if (!name) return foodMonogram(x && x.name, { size, className, phClass });
  return el('div', { class: className + ' food-glyph', 'aria-hidden': 'true' }, FOOD_GLYPHS[name] ? glyphSvg(FOOD_GLYPHS[name], gs) : icon(name, { size: gs }));
}
/** Letzte Stufe vor dem Besteck: erster Buchstabe bzw. erste Ziffer des Namens (.food-mono). Name ohne Buchstaben/Ziffern (nur Emoji) → Besteck (phClass). */
const MONO_CHAR = /[\p{L}\p{N}]/u;
export function foodMonogram(name, { size = 44, className = 'thumb food-thumb-44', phClass = 'thumb thumb-placeholder food-thumb-44' } = {}) {
  const m = String(name || '').match(MONO_CHAR);
  return m ? el('div', { class: className + ' food-mono', 'aria-hidden': 'true' }, m[0].toLocaleUpperCase('de')) : foodPlaceholder(size, phClass);
}
/**
 * Produktbild (lazy). Ohne src bzw. bei Ladefehler: fallback() (z. B. foodGlyph), sonst der Platzhalter, wenn phClass gesetzt ist –
 * sonst null bzw. das Bild verschwindet.
 */
export function foodImage(src, className = 'food-head-img', phClass = 'food-head-ph', size = 56, fallback = null) {
  const make = () => (typeof fallback === 'function' ? fallback() : phClass ? foodPlaceholder(size, phClass) : null);
  if (!src) return make();
  return el('img', {
    class: className, src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
    onError: (e) => { try { const n = make(); if (n) e.target.replaceWith(n); else e.target.remove(); } catch { /* egal */ } },
  });
}

/** Wert-Kachel im .stat-tile-Look (Label oben, Zahl .number-md + Einheit), Tipp → NumPad. get/set arbeiten auf dem Zustand des Aufrufers. */
function valueTile({ label, unit, decimals, max, get, set, onChange = null }) {
  const num = el('span', { class: 'food-val-num' });
  const b = el('button', { class: 'stat-tile tappable food-val', type: 'button' },
    el('span', { class: 'stat-label label' }, label),
    el('span', { class: 'stat-value number-md tnum' }, num, el('span', { class: 'stat-unit' }, unit)));
  const paint = () => {
    const v = get();
    const empty = v === null || v === undefined;
    b.classList.toggle('is-empty', empty); // nicht „empty“: das ist der Leerzustand-Container in app.css
    num.textContent = empty ? '–' : fmtNum(v, decimals);
    b.setAttribute('aria-label', `${label}: ${empty ? 'leer' : `${fmtNum(v, decimals)} ${unit}`}`); // VoiceOver liest Beschriftung + aktuellen Wert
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

/** Vorbelegung der Menge: Eintrag → Option grams (z. B. Protein-Hinweis) → lastGrams → Portion → 100 */
function initialGrams(st) {
  if (st.entry && st.entry.grams) return clampGrams(st.entry.grams);
  if (isNum(st.startGrams) && st.startGrams > 0) return clampGrams(st.startGrams);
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
 * grams = Startmenge (vor lastGrams/Portion). Ein Eintrag mit items[] (KI-Mahlzeit) öffnet stattdessen das Mahlzeit-Sheet (Redesign §3.9/§4.3).
 */
export function openAmountSheet({ food = null, entry = null, date = null, meal = null, grams = null, manual = false, barcode = null, loading = false, onSaved = null, onClose = null } = {}) {
  if (entry && Array.isArray(entry.items)) return openMealSheet({ entry, onSaved, onClose }); // Bestandteile bearbeitet nur das Mahlzeit-Sheet
  const st = {
    food: food || null,
    entry: entry || null,
    date: (entry && entry.date) || date || today(),
    meal: null,
    startGrams: isNum(Number(grams)) && Number(grams) > 0 ? Number(grams) : null,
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
  /** Titel ohne Produkt (Formular-Modi): immer ein Titel – sonst steht oben nur das × in einer leeren Zeile. Mit Produkt ist der Titel der Produktname (paintHead). */
  function titleFor() {
    if (st.mode === 'edit') return 'Eintrag ändern';  // Schnell-Eintrag ohne Lebensmittel: der Name ist ein Feld im Sheet
    if (st.mode === 'manual') return st.editingFood ? 'Werte bearbeiten' : 'Lebensmittel anlegen';
    if (st.mode === 'loading') return 'Barcode erkannt';
    return 'Lebensmittel';
  }
  function render() {
    if (closed) return;
    const f = st.food;
    if ((st.mode === 'add' || st.mode === 'edit') && f) paintHead(f.name || 'Lebensmittel', { food: f, onEdit: startEditValues });
    else paintHead(titleFor(), { loading: st.mode === 'loading' });
    const body = el('div', { class: 'food-amount-body' });
    const footer = el('div', { class: 'food-foot' }); // wie im Mahlzeit-Sheet: Primärknopf oben, „Löschen“ (Tinte) mittig darunter
    if (st.mode === 'loading') renderLoading(body, footer);
    else if (st.mode === 'manual') renderManual(body, footer);
    else renderAmount(body, footer);
    h.setContent(body);
    h.setFooter(footer);
  }

  // ----- Kopf: EIN Titel = Produktname (.sheet-title 24/700) + Marke 13 px dahinter, Produktbild 44 px davor (nur wenn vorhanden), darunter über die volle Breite
  //       „100 g: 63 kcal · 11 g Protein“ + „Bearbeiten“. Die Zusätze (.food-head-x) hängen im Sheet-Kopf (h.header) und werden bei jedem render() ersetzt;
  //       ein Bild-Ladefehler tauscht das Bild gegen den Platzhalter (gleiche Klasse → wird ebenso ersetzt). Lade-Zustand: Shimmer statt Zeile. -----
  function paintHead(title, { food: f = null, onEdit = null, loading: isLoading = false } = {}) {
    h.setTitle(title); // textContent: entfernt auch die Marke des vorigen Aufbaus
    const head = h.header; const titleEl = head ? head.querySelector('.sheet-title') : null;
    if (!head || !titleEl) return;
    for (const n of Array.from(head.querySelectorAll('.food-head-x'))) n.remove();
    let img = null, sub = null;
    if (f) {
      if (f.brand) titleEl.append(el('span', { class: 'food-title-brand' }, f.brand));
      img = f.imageUrl ? foodImage(f.imageUrl, 'food-title-img food-head-x', 'food-title-img food-title-ph food-head-x', 44) : null;
      const edit = onEdit ? button('Bearbeiten', { kind: 'text', size: 'sm', className: 'food-head-edit', onClick: onEdit }) : null;
      if (edit) edit.setAttribute('aria-label', 'Nährwerte bearbeiten');
      // Segmente untrennbar („0,2 g Fett“ bricht nie in sich), jedes trägt sein „·“ VORN (food.css ::before): am Zeilenanfang liegt der Punkt im
      // abgeschnittenen Rand – kein „·“ hängt am Zeilenende, keiner beginnt eine Zeile. Umbruch bevorzugt zwischen den Gruppen (kcal · Protein | KH · Fett).
      const groups = per100Groups(f, { carbsFat: showCarbsFat() }).map((g) => el('span', { class: 'food-per-group' }, ...g.flatMap((seg, i) => [i ? ' ' : null, el('span', { class: 'food-per-seg' }, seg)])));
      const list = el('span', { class: 'food-per-list' }, ...groups.flatMap((g, i) => [i ? ' ' : null, g]));
      sub = el('div', { class: 'food-sheet-sub food-head-x' }, el('span', { class: 'food-sheet-per tnum' }, list), edit); // VoiceOver liest die Teile der Reihe nach, die Punkte sind stumm
    } else if (isLoading) {
      sub = el('div', { class: 'food-sheet-sub food-head-x' }, el('span', { class: 'food-sk shimmer', 'aria-hidden': 'true' }), el('span', { class: 'sr-only' }, `Lade Produkt${ELLIPSIS}`));
    }
    if (img) head.prepend(img);
    if (sub) head.append(sub);
    head.classList.toggle('food-sheet-head', !!sub);
    head.classList.toggle('has-img', !!img);
  }
  function startEditValues() {
    st.editingFood = st.food;
    st.m = manualFrom(st.food);
    st.mode = 'manual';
    render();
  }
  const dateCaption = () => (st.date !== today() ? el('div', { class: 'food-for caption' }, `für ${fmtDay(st.date)}`) : null);
  /** Mahlzeit-Wahl: Overline-Gruppe „MAHLZEIT“ über den Chips (wie im Mahlzeit-Sheet) – trennt sie sichtbar von den Mengen-Chips darüber */
  function mealPick(onChange = null) {
    const c = chips({ items: MEALS, value: st.meal, onChange: (id) => { st.meal = id; if (onChange) onChange(id); } });
    c.el.setAttribute('role', 'group'); c.el.setAttribute('aria-label', 'Mahlzeit');
    const g = overline('Mahlzeit', c.el);
    g.classList.add('food-meal-pick');
    return g;
  }
  /** Mengen-Stepper „− 250 g +“: die EINE große Zahl des Sheets (size 'xl' = Gewicht-Hero 60/900, ≤ 360 px 44/40; Einheit an der Zahl wie Gewicht und
   *  Mahlzeit-Sheet), Tipp auf die Zahl → NumPad */
  const amountStepper = (opts) => stepper({ value: st.grams, step: 10, min: LIMITS.grams.min, max: LIMITS.grams.max, decimals: 0, size: 'xl', title: 'Menge', unitInline: true, ...opts });

  // ----- Lade-Zustand (Titel „Barcode erkannt“, Kopfzeile als Shimmer – dasselbe Gerüst wie danach, nichts springt) -----
  function renderLoading(body, footer) {
    if (dateCaption()) body.append(dateCaption());
    body.append(amountStepper({ unit: 'g', disabled: true }).el);
    body.append(liveRow({ carbsFat: showCarbsFat() }).el); // „–“ in allen Zellen
    const primary = button('Hinzufügen', { kind: 'primary', full: true, disabled: true });
    setCtaLabel(primary, 'Hinzufügen', 0, { meal: st.meal }); // „Zu Snacks hinzufügen“ – dieselbe Zeile wie danach, nur noch ohne kcal
    body.append(mealPick(() => setCtaLabel(primary, 'Hinzufügen', 0, { meal: st.meal })));
    footer.append(primary);
  }

  // ----- Hinzufügen / Eintrag ändern (Produkt steht im Kopf, s. paintHead). Der Primärknopf trägt Ziel und Ergebnis („Zu Snacks hinzufügen · 158 kcal“,
  //       beim Ändern „Speichern · 158 kcal“); die Mahlzeit-Chips schreiben das Ziel sofort um. -----
  function renderAmount(body, footer) {
    const isEdit = st.mode === 'edit';
    const f = st.food;
    const verb = isEdit ? 'Speichern' : 'Hinzufügen';
    const target = () => (isEdit ? null : st.meal);
    let lastKcal = 0; // für das Umschreiben bei neuer Mahlzeit
    const paintCta = (kcal) => { lastKcal = kcal; setCtaLabel(primary, verb, kcal, { meal: target() }); };
    let getValues = null; // nur für Schnell-Einträge (kein Food): absolute Werte bearbeiten
    const primary = button(verb, { kind: 'primary', full: true, onClick: () => (isEdit ? saveEdit(getValues) : saveAdd()) });
    if (dateCaption()) body.append(dateCaption());
    if (f) {
      const live = liveRow({ carbsFat: showCarbsFat() });
      const presets = presetItems(f);
      let presetChips = null;
      // Menge unverändert (Eintrag ändern): die gespeicherten Werte zeigen – nur eine neue Menge wird neu gerechnet (s. saveEdit)
      const update = () => {
        const m = isEdit && st.entry && st.grams === st.entry.grams ? entryMacros(st.entry) : macrosFor(f.per100 || {}, st.grams);
        live.show(m); paintCta(m.kcal);
        if (presetChips) presetChips.set(matchPreset(presets, st.grams));
      };
      const sp = amountStepper({ unit: unitOf(f), onChange: (v) => { st.grams = v; update(); } });
      if (presets.length) {
        presetChips = chips({ // mittig unter dem mittigen Stepper (Umbruch statt Scroll-Reihe); der Chip der geltenden Menge als Türkis-Umriss (food.css)
          items: presets.map((p) => ({ id: p.id, label: p.label })), value: matchPreset(presets, st.grams), scroll: false, className: 'food-presets',
          onChange: (id) => { const p = presets.find((x) => x.id === id); if (!p) return; st.grams = p.grams; sp.set(p.grams, { silent: true }); update(); },
        });
      }
      body.append(el('div', { class: 'food-amount-ctl' }, sp.el, presetChips ? presetChips.el : null)); // Stepper + Mengen-Chips = EIN Bedienblock (10 px statt Sheet-Takt 16)
      body.append(live.el);
      update();
    } else {
      const e = st.entry || {};
      const vals = { name: e.name || '', kcal: isNum(e.kcal) ? Math.round(e.kcal) : 0, protein: isNum(e.protein) ? round1(e.protein) : 0, carbs: isNum(e.carbs) ? round1(e.carbs) : 0, fat: isNum(e.fat) ? round1(e.fat) : 0 };
      const nameIn = el('input', { type: 'text', placeholder: 'Name', value: vals.name, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name', onInput: (ev) => { vals.name = ev.target.value; }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
      body.append(overline('Name', nameIn));
      body.append(el('div', { class: 'stat-grid food-fields' },
        valueTile({ label: 'Kalorien', unit: 'kcal', decimals: 0, max: LIMITS.kcal.max, get: () => vals.kcal, set: (v) => { vals.kcal = v; }, onChange: () => paintCta(vals.kcal) }),
        valueTile({ label: 'Protein', unit: 'g', decimals: 1, max: 500, get: () => vals.protein, set: (v) => { vals.protein = v; } }),
        valueTile({ label: 'Kohlenhydrate', unit: 'g', decimals: 1, max: 1000, get: () => vals.carbs, set: (v) => { vals.carbs = v; } }),
        valueTile({ label: 'Fett', unit: 'g', decimals: 1, max: 500, get: () => vals.fat, set: (v) => { vals.fat = v; } })));
      paintCta(vals.kcal);
      getValues = () => vals;
    }
    body.append(mealPick(() => paintCta(lastKcal)));
    footer.append(primary);
    if (isEdit) footer.append(button('Löschen', { kind: 'destructive', icon: 'trash', onClick: () => { const removed = removeEntry(st.entry.id); if (removed) toastDeleted(removed); h.close('deleted'); } })); // Tinte statt Türkis: keine zweite positive Aktion unter „Speichern“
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
    const now = store.get('foodEntries', id);
    toastSaved(now, old);
    finish(now);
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
      const labelBtn = button(st.busy ? `Lese Etikett${ELLIPSIS}` : 'Etikett fotografieren', { kind: 'secondary', full: true, icon: st.busy ? null : 'camera', disabled: st.busy, onClick: () => fileIn.click() });
      if (st.busy) labelBtn.prepend(el('span', { class: 'spinner' }));
      body.append(el('div', { class: 'stack' }, labelBtn, fileIn));
    }
    if (st.note) body.append(caption(st.note));
    // enterkeyhint + Enter→blur: als Home-Bildschirm-App zeigt iOS keine „Fertig“-Leiste über der Tastatur
    const nameIn = el('input', { type: 'text', placeholder: 'Name', value: m.name, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', onInput: (ev) => { m.name = ev.target.value; validate(); }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
    const brandIn = el('input', { type: 'text', placeholder: 'Marke (optional)', value: m.brand, autocomplete: 'off', enterkeyhint: 'done', onInput: (ev) => { m.brand = ev.target.value; }, onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
    body.append(el('div', { class: 'stack' }, nameIn, brandIn));
    const unitSeg = segmented({ items: [{ id: 'g', label: 'g' }, { id: 'ml', label: 'ml' }], value: m.unit, className: 'food-unit-seg', onChange: (id) => { m.unit = id; render(); } });
    const live = liveRow({ carbsFat: showCarbsFat() });
    const updLive = () => { if (isNum(m.kcal)) live.set({ kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat }, st.grams); else live.clear(); }; // ohne kcal-Angabe „– kcal“ statt „0 kcal“
    // Overline-Gruppe: „NÄHRWERTE PRO 100 G“ (Einheit als ui.subUnit – sie läuft versal mit wie in jeder Versal-Zeile) + g|ml in einer Zeile, darunter die
    // Wert-Kacheln (Nährstoff oben, Zahl + Einheit – wie die Leiste)
    body.append(el('div', { class: 'overline-group' },
      el('div', { class: 'food-per-row' }, label(['Nährwerte pro 100 ', subUnit(m.unit === 'ml' ? 'ml' : 'g')]), unitSeg.el),
      el('div', { class: 'stat-grid food-fields' },
        valueTile({ label: 'Kalorien', unit: 'kcal', decimals: 0, max: 1000, get: () => m.kcal, set: (v) => { m.kcal = v; }, onChange: () => { validate(); updLive(); } }),
        valueTile({ label: 'Protein', unit: 'g', decimals: 1, max: 100, get: () => m.protein, set: (v) => { m.protein = v; }, onChange: updLive }),
        valueTile({ label: 'Kohlenhydrate', unit: 'g', decimals: 1, max: 100, get: () => m.carbs, set: (v) => { m.carbs = v; }, onChange: updLive }),
        valueTile({ label: 'Fett', unit: 'g', decimals: 1, max: 100, get: () => m.fat, set: (v) => { m.fat = v; }, onChange: updLive }))));
    const sp = stepper({ value: st.grams, step: 10, min: LIMITS.grams.min, max: LIMITS.grams.max, decimals: 0, unit: m.unit, size: 'md', title: 'Menge', unitInline: true, onChange: (v) => { st.grams = v; updLive(); } });
    body.append(overline('Menge', sp.el));
    body.append(live.el);
    updLive();
    body.append(mealPick());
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
      const now = store.get('foodEntries', st.entry.id);
      toastSaved(now, old);
      finish(now);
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
