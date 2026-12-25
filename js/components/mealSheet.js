// GymDex – Mahlzeit-Sheet (Redesign §4.2 / §4.3 / §4.7). Besitz: food. Layout-Klassen .meal-* in css/meal.css (nur Layout, keine Farbwerte).
// Foto (+ Sprach-/Textnotiz) → KI schätzt Bestandteile → EIN foodEntry mit items[] (nutrition.addMealEntry). Alles korrigierbar
// (Portion ½·1·1½·2, Gramm-Stepper, Rückfrage-Chips, Nachschätzung per Diktat/Notiz), nie blockierend: ohne KI manueller Weg,
// Fehler schließen das Sheet nie. Bild und Notiz landen nie in der Konsole. Reine Helfer (mergeEstimate, applyPortion …) sind
// exportiert und in Node testbar (Scratchpad-Smoke-Test).
// Kopf: im Leerzustand (nur Notiz, noch nichts geschätzt) ist der Sheet-Titel die Frage „Was hast du gegessen?“ (24/700 wie jeder Sheet-Titel, bis 340 px
// 20/700 und damit einzeilig neben dem ×; .is-asking) ÜBER dem Feld, das sie beantwortet – Titel → Feld → Vorschläge wie ein iOS-Formular; der Erklärsatz ist
// der Platzhalter des Felds („Sprich oder tipp – z. B. 2 Scheiben Vollkornbrot mit Hüttenkäse“, auch im geöffneten Textfeld). Ab „Erkenne Mahlzeit …“ ist der
// Titel der leise Kicker 15/600 (Status: „Erkenne Mahlzeit …“ · „Mahlzeit erkannt“ · „Mahlzeit bearbeiten“ …), darunter Foto + Notizbox und der Inhaltstitel
// 24/700 (bis 340 px 20/700 wie die Frage: eine Titelstufe je Breite) – beim Laden sein zweizeiliger Platzhalter, danach der Name (Stift 8 px hinter dem
// letzten Wort = tippbar); die Kopfzeile bleibt gleich hoch, die Notizbox beim Schätzen an ihrem Platz.
// Leerzustand: direkt unter dem Feld „ZULETZT“ – bis zu 4 eigene letzte Mahlzeiten als Zeilen (Foto, sonst die Glyphe der Lebensmittelgruppe – nie das Mikrofon ·
// Name · „Gestern · 3 Teile“ · „≈ 445 kcal“; ein Tipp übernimmt die ganze Mahlzeit samt Herkunft ohne KI-Anfrage), darunter „ZUM BEISPIEL“ als EINE waagerechte
// Chip-Reihe (ein Tipp füllt die Notiz). Dort ist das Sheet so hoch wie sein Inhalt (mittlere Höhe wie ein iOS-Sheet, höchstens 92dvh) statt voller Höhe mit
// leerer Fläche über dem Fuß; mit dem Schätzen gleitet es auf die volle Höhe des Ergebnisses (glideHeight, zurück ebenso);
// Fuß-Primärknopf „Schätzen“ (aktiv, sobald die Notiz Text hat – live beim Tippen), Enter im Notizfeld (Eingabetaste „go“) und Diktat-Ende schätzen sofort;
// „Neu schätzen“ erst nach einer Antwort. Notiz: angezeigt kursiv als Zitat „…“ (Vorschau), getippt aufrecht in einem mitwachsenden Textfeld (bis 4 Zeilen).
// Look (css/meal.css): Bestandteile als gruppierte Liste – Name 15/600 führt · Stepper „− 90 g +“ (15/600 wie die kcal, Einheit leicht) · „220 kcal“ in Tinte;
// die Summe allein – bei einer KI-Schätzung „≈ 445 kcal“ (das ≈ EINMAL an der kcal-Summe wie in Liste, Toast und Zuletzt, dort klein und leicht wie die Einheit;
// Zeilen, Nährwert-Leiste und Knopf ohne), selbst eingetragen „445 kcal“ –, darunter die Nährwert-Leiste PROTEIN · KH · FETT wie im Mengen-Sheet. Rückfrage:
// Antworten als umbrechende Chips, „Egal“ als leisere dritte Antwort (--muted-strong; Türkis bleibt Auswahl und Primärknopf). Der Primärknopf trägt Ziel und
// Ergebnis: „Zu Snacks hinzufügen · 445 kcal“ (die Chips liegen meist unter dem Falz), bis 360 px die Kurzform „Hinzufügen · 445 kcal“ wie amountSheet.setCtaLabel,
// im Bearbeiten „Speichern · 445 kcal“. Läuft eine Nachschätzung, steht dort „Zu Snacks hinzufügen · …“ (aria-busy, Summe gedämpft): ein Tipp wartet mit
// Spinner auf die neue Schätzung und speichert dann – nie mit veralteten kcal; scheitert sie, wird nichts gespeichert.
// Laden = Platzhalter in der Geometrie des Ergebnisses (Name zweizeilig, Zeilen im Raster Name · Stepper · kcal, „+ Bestandteil“, Portion, Summe, Leiste):
// das Ergebnis tauscht Inhalte, keine Höhen. Geänderte Zeilen 1,5 s DECKEND türkis getönt; „Löschen“ nur bei Wischgeste sichtbar. Toasts über die geteilten
// Helfer aus amountSheet.js (toastAdded/toastDeleted, DEV.md).
// Verwerfen ohne Rückfrage (SPEC §0.5: keine Dialoge): ×, Wischen, Hintergrund oder Escape mit Ergebnis bzw. geänderter Mahlzeit → Toast „Schätzung verworfen“
// mit „Rückgängig“; das öffnet das Sheet mit dem gemerkten Zustand (Bestandteile, Name, Antworten, Portion, Mahlzeit, Foto) ohne neue Anfrage wieder.
//
// openMealSheet({ image, note, date, meal, entry, onSaved, onClose }) → { close }
//   image   { photo, thumb, aiImage } aus captureAll() – oder ein DataURL-String (= photo + aiImage) – oder null (nur Notiz / Bearbeiten)
//   entry   vorhandener foodEntry mit items[] → Bearbeiten-Modus (Kicker „Mahlzeit bearbeiten“, „Speichern · 445 kcal“ / „Löschen“)
//   onSaved(entry) nach addMealEntry / updateEntry · onClose() beim Schließen ohne Speichern (Scanner startet die Kamera neu)
//   restore (intern) gemerkter Zustand aus dem Toast „… verworfen · Rückgängig“ (snapshotOf) – dieselben Rückrufe, keine neue KI-Anfrage

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, clear, button, iconButton, icon, stepper, chips, segmented, openSheet, openNumPad, toast, morph, haptic, micButton, countTo, label, overline, setLoading } from '../core/ui.js';
import { estimateMeal, aiStatus } from '../core/ai.js';
import { itemTotals, scaleItem, addMealEntry, updateEntry, removeEntry, restoreEntry } from '../core/nutrition.js';
import { speechSupported, dictate } from '../core/speech.js';
import { recentFoods } from '../core/stats.js';
import { makeThumb } from '../core/img.js';
import { fmtInt, fmtNum, fmtMacro, fmtMacroNum, fmtWhen, clamp, APPROX, ELLIPSIS } from '../core/format.js';
import { today } from '../core/dates.js';
import { MEALS, mealLabel, autoMeal, PORTIONS, nameNorm, LIMITS } from '../core/constants.js';
import { openAddFoodSheet } from './addFoodSheet.js';
import * as amount from './amountSheet.js'; // toastAdded/toastDeleted (geteilte Essen-Toasts); Namensraum-Import, damit ein umbenannter Helfer nie das Laden bricht (Fallback unten)

const MAX_ITEMS = 12;
const MAX_QUESTION_ROUNDS = 2;
const MAX_RETRIES = 2;
const FLASH_MS = 1500;          // geänderte Zeilen nach einer Nachschätzung türkis markieren
const REESTIMATE_DEBOUNCE = 400; // nach Sprechende
// Platzhalter wie im Scanner (scan.js): neben dem 64-px-Foto höchstens zwei Zeilen; ELLIPSIS (geschütztes Leerzeichen + „…“) hält „…“ am letzten Wort
const NOTE_PLACEHOLDER = 'Sprachnotiz oder tippen' + ELLIPSIS;
const NOTE_INPUT_PLACEHOLDER = 'Notiz tippen' + ELLIPSIS; // geöffnetes Textfeld (außer im Leerzustand)
const LOADING_TITLE = 'Erkenne Mahlzeit' + ELLIPSIS; // derselbe Satzbau wie „Erkenne Maschine …“ im Satz-Sheet: EIN Ton für KI-Zustände
const ASK_TITLE = 'Was hast du gegessen?'; // Leerzustand: Sheet-Titel ÜBER dem Feld (.is-asking) – 24/700 wie jedes Sheet (.sheet-title; bis 340 px 20/700, einzeilig)
// Leerzustand: der Erklärsatz ist der Platzhalter des Felds (ohne Foto volle Breite, bis 3 Zeilen) – in der Anzeige wie im geöffneten Textfeld. Geschützte
// Leerzeichen (als Zeichencode, nie im Quelltext) halten „tipp –“, „z. B.“ und „2 Scheiben“ zusammen
const NBSP = String.fromCharCode(0xa0), NNBSP = String.fromCharCode(0x202f);
const ASK_PLACEHOLDER = `Sprich oder tipp${NBSP}– z.${NNBSP}B. 2${NBSP}Scheiben Vollkornbrot mit Hüttenkäse`;
const QUICK_MAX = 4;             // „Zuletzt“-Zeilen im Leerzustand (darunter die Beispiele)
// „ZUM BEISPIEL“ unter „Zuletzt“ (Mengen helfen der Schätzung) – die beiden vorderen kurz: bei 320 px stehen in der Reihe zwei ganze Chips (≈ 105 + 133 px)
// und der Anfang des dritten, der so zum Weiterwischen einlädt („2 Brote mit Käse“ schob ihn ganz hinter den Rand)
const QUICK_EXAMPLES = ['2 Käsebrote', 'Müsli mit Milch', 'Nudeln mit Tomatensoße'];
const GLIDE_MS = 320; // Höhenwechsel Leerzustand ↔ Ergebnis = --dur-slow (app.css, wie die Sheet-Einfahrt); Ende per transitionend, der Zeitgeber fängt Ausfälle ab
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const MACRO_CELLS = [{ key: 'protein', name: 'Protein' }, { key: 'carbs', name: 'KH' }, { key: 'fat', name: 'Fett' }]; // Nährwert-Leiste unter der Summe
let fallbackToastShown = false;  // „Diktat über die Tastatur“ einmal pro Sitzung

// ---------- Reine Helfer (exportiert, Node-testbar) ----------

/** Schrittweite der Gramm-Stepper: 5 g unter 50 g, sonst 10 g. */
export const stepFor = (grams) => (Number(grams) < 50 ? 5 : 10);

/** Beschriftung der Portions-Chips: 0.5 → ½ · 1 · 1.5 → 1½ · 2 */
export function portionLabel(p) {
  const n = Number(p);
  if (n === 0.5) return '½';
  if (n === 1.5) return '1½';
  return fmtNum(n, 1);
}

/** Konfidenz-Hinweis: ≥ 0,7 nichts · 0,4–0,7 „Grobe Schätzung – Gramm prüfen“ · < 0,4 „Unsicher – Sprachnotiz hilft“ */
export function confidenceHint(c) {
  const v = Number(c);
  if (c === null || c === undefined || !Number.isFinite(v) || v >= 0.7) return '';
  return v >= 0.4 ? 'Grobe Schätzung – Gramm prüfen' : 'Unsicher – Sprachnotiz hilft';
}

/** Speichern erlaubt? Mindestens ein Bestandteil und Summe > 0 kcal. */
export function canSave(items) {
  const list = Array.isArray(items) ? items : [];
  return list.length > 0 && itemTotals(list).kcal > 0;
}

/**
 * Portion wechseln: jeder Bestandteil grams·to/from (Makros proportional über scaleItem), edited-Flags bleiben unberührt (Spec §4.3.5).
 * Gibt Kopien zurück; from/to ≤ 0 zählen als 1.
 */
export function applyPortion(items, from, to) {
  const f0 = Number(from) > 0 ? Number(from) : 1;
  const t0 = Number(to) > 0 ? Number(to) : 1;
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (f0 === t0) return list.map((i) => ({ ...i }));
  return list.map((i) => scaleItem(i, Math.round((Number(i.grams) || 0) * t0 / f0), { mark: false }));
}

/**
 * Nachschätzung einarbeiten: die neue Liste gilt; ein neuer Bestandteil mit gleichem nameNorm wie ein edited-Bestandteil
 * behält dessen Gramm (Makros proportional) und bleibt edited – client-seitig erzwungen, unabhängig vom Modell (Spec §4.2.6).
 */
export function mergeEstimate(prevItems, newItems) {
  const edited = new Map();
  for (const p of Array.isArray(prevItems) ? prevItems : []) {
    if (!p || !p.edited) continue;
    const k = nameNorm(p.name);
    if (!edited.has(k)) edited.set(k, p);
  }
  return (Array.isArray(newItems) ? newItems : []).filter((n) => n && n.name).slice(0, MAX_ITEMS).map((n) => {
    const base = { ...n, edited: false };
    const p = edited.get(nameNorm(n.name));
    if (!p) return base;
    return { ...scaleItem(base, p.grams, { mark: true }), edited: true };
  });
}

/** Welche Zeilen sind nach einer Antwort neu oder anders (Gramm/kcal)? → boolean[] je Bestandteil der neuen Liste */
export function changedFlags(prevItems, nextItems) {
  const prev = new Map();
  for (const p of Array.isArray(prevItems) ? prevItems : []) { if (p) { const k = nameNorm(p.name); if (!prev.has(k)) prev.set(k, p); } }
  return (Array.isArray(nextItems) ? nextItems : []).map((n) => {
    const p = prev.get(nameNorm(n.name));
    return !p || Math.round(Number(p.grams) || 0) !== Math.round(Number(n.grams) || 0) || Math.round(Number(p.kcal) || 0) !== Math.round(Number(n.kcal) || 0);
  });
}

/** Kurzzeile „28 g P · 52 g KH · 6,8 g F“ (Tests/Fremdnutzung – im Sheet steht stattdessen die Nährwert-Leiste .meal-macros); Rundung = format.fmtMacro */
export function macroLine(t) {
  const x = t || {};
  return `${fmtMacro(x.protein)} P · ${fmtMacro(x.carbs)} KH · ${fmtMacro(x.fat)} F`;
}

/** Zahl einer Makro-Zelle („26“ · „8,4“ · „0“): die EINE Makro-Rundung der App (format.fmtMacroNum, ab 10 g ganzzahlig) – Name bleibt für Fremdnutzung */
export const macroNum = (v) => fmtMacroNum(v);

/**
 * „Zuletzt“ im Leerzustand: die letzten Mahlzeiten mit Bestandteilen (KI oder selbst eingetragen, Summe > 0 kcal), neueste zuerst, ohne Dubletten
 * (nameNorm; der Standardname „Mahlzeit“ zählt nicht), höchstens n – die Einträge selbst: ein Tipp übernimmt die ganze Mahlzeit
 */
export function recentMeals(entries, n = QUICK_MAX) {
  const seen = new Set([nameNorm('Mahlzeit')]); // Standardname ohne Inhalt: nicht unterscheidbar
  const out = [];
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && Array.isArray(e.items) && canSave(e.items.filter(Boolean)) && String(e.name || '').trim());
  list.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  for (const e of list) {
    const k = nameNorm(String(e.name).replace(/\s+/g, ' ').trim());
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(e);
    if (out.length >= n) break;
  }
  return out;
}

/** Nur die Namen dazu (Tests/Fremdnutzung) */
export function recentMealNames(entries, n = QUICK_MAX) {
  return recentMeals(entries, n).map((e) => String(e.name).replace(/\s+/g, ' ').trim());
}

/** Unterzeile einer „Zuletzt“-Zeile: „Gestern · 3 Teile“ (format.fmtWhen am Zeilenanfang: „Heute“ · „Gestern“ · „Vor 3 Tagen“ · „16. Dez.“; ohne gültiges Datum nur die Teile) */
export function recentMeta(e) {
  const x = e || {};
  const n = (Array.isArray(x.items) ? x.items : []).filter(Boolean).length;
  const parts = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) parts.push(fmtWhen(x.date, { cap: true }));
  if (n) parts.push(`${n} ${n === 1 ? 'Teil' : 'Teile'}`);
  return parts.join(' · ');
}

/** Vergleichs-Signatur (Bestandteile mit Gramm/kcal, Name, Mahlzeit, Portion, Notiz) – „wirklich geändert?“ im Bearbeiten-Modus */
export function mealSig(s) {
  const x = s || {};
  const items = (Array.isArray(x.items) ? x.items : []).filter(Boolean).map((i) => [String(i.name || ''), Math.round(Number(i.grams) || 0), Math.round(Number(i.kcal) || 0)]);
  return JSON.stringify([items, String(x.name || '').trim(), x.meal || null, Number(x.portion) > 0 ? Number(x.portion) : 1, String(x.note || '').replace(/\s+/g, ' ').trim()]);
}

const SNAP_KEYS = ['mode', 'phase', 'name', 'nameEdited', 'note', 'noteDirty', 'confidence', 'question', 'rounds', 'portion', 'meal', 'date', 'hadResult', 'photoThumb', 'source'];
/**
 * Zustand fürs Wiederherstellen nach dem Verwerfen: nur Daten, als Kopien (Bestandteile, Antworten, Rückfrage-Optionen); eine laufende Erst-Anfrage
 * zählt nicht (phase 'loading' → 'result'/'idle'), Fehler und Anfrage-Zähler starten im neuen Sheet frisch.
 */
export function snapshotOf(s) {
  const x = s || {};
  const out = {};
  for (const k of SNAP_KEYS) if (x[k] !== undefined) out[k] = x[k];
  out.items = (Array.isArray(x.items) ? x.items : []).filter(Boolean).map((i) => ({ ...i }));
  out.answers = (Array.isArray(x.answers) ? x.answers : []).filter((a) => a && a.q).map((a) => ({ q: String(a.q), a: String(a.a ?? '') }));
  out.options = Array.isArray(x.options) ? x.options.slice() : [];
  if (out.phase === 'loading' || out.phase === undefined) out.phase = out.hadResult ? 'result' : 'idle';
  return out;
}

/** Eigene Toast-Unterzeile „3 Teile · 390 g · ≈ 445 kcal“ (≈ nur bei KI-Schätzung, format.APPROX) – Ersatz, falls amountSheet.toastSub fehlt (s. toastSubFor) */
export function mealSub(e) {
  const x = e || {};
  const n = Array.isArray(x.items) ? x.items.length : 0;
  const parts = [];
  if (n) parts.push(`${n} ${n === 1 ? 'Teil' : 'Teile'}`);
  if (Number(x.grams) > 0) parts.push(`${fmtInt(x.grams)} g`);
  parts.push(`${x.source === 'ai' ? APPROX : ''}${fmtInt(x.kcal || 0)} kcal`);
  return parts.join(' · ');
}

/** Toast-Hauptzeile wie amountSheet (toastAdded/toastSaved/toastDeleted): KI-Schätzung „≈ 445 kcal“ (APPROX), sonst mit Vorzeichen „+445 kcal“ / „−445 kcal“ */
const toastKcal = (e, sign = '') => `${e && e.source === 'ai' ? APPROX : sign}${fmtInt(e && e.kcal)} kcal`;

/** Toast-Unterzeile wie jede Essen-Karte (amountSheet.toastSub): „Vollkornbrot mit Hüttenk… · 3 Teile“ – Name einzeilig, Teile bleiben sichtbar */
function toastSubFor(e) {
  const x = e || {};
  const n = Array.isArray(x.items) ? x.items.length : 0;
  if (typeof amount.toastSub === 'function') return amount.toastSub(String(x.name || '').trim() || 'Mahlzeit', `${n} ${n === 1 ? 'Teil' : 'Teile'}`);
  return mealSub(x);
}

/** Bild-Ersatz einer „Zuletzt“-Zeile ohne Foto: dieselbe Kachel wie in der Essen-Liste (amountSheet.foodGlyph – die Glyphe der Lebensmittelgruppe aus dem
 *  Inhalt: Brot, Apfel …; KI-Schätzung ohne Treffer der Funken, sonst der Buchstabe), 40 px mit Glyphe 20 px. Nie das Mikrofon einer Notiz-Mahlzeit: es stünde
 *  direkt unter dem Aufnahmeknopf der Notizbox und läse sich als zweiter (ein Symbol = eine Aktion; das „≈“ an den kcal sagt schon „geschätzt“) – nennt der
 *  Helfer es doch, gilt der Inhalt (Gruppe aus Name/Bestandteilen, sonst der Funken). Fehlt der Helfer, das Besteck der Essen-Platzhalter */
function recentGlyph(e) {
  const cls = 'meal-recent-thumb meal-recent-glyph';
  if (typeof amount.foodGlyph === 'function') {
    try {
      const nameOf = (x) => (typeof amount.foodGlyphName === 'function' ? amount.foodGlyphName(x) : null);
      const content = { ...e, source: 'manual', note: '' }; // nur der Inhalt: Gruppe aus Name/Bestandteilen, sonst null
      const x = nameOf(e) !== 'mic' ? e : nameOf(content) ? content : { ...e, note: '' }; // KI ohne Notiz und ohne Gruppe = Funken
      const g = amount.foodGlyph(x, { size: 40, className: cls, phClass: cls });
      if (g) return g;
    } catch { /* Fallback unten */ }
  }
  return el('span', { class: cls, 'aria-hidden': 'true' }, icon('utensils', { size: 18 }));
}

/** image-Parameter vereinheitlichen → { photo, thumb, aiImage } | null */
export function normalizeImage(image) {
  if (!image) return null;
  if (typeof image === 'string') return { photo: image, thumb: null, aiImage: image };
  if (typeof image === 'object') {
    const photo = image.photo || image.aiImage || image.thumb || null;
    if (!photo) return null;
    return { photo, thumb: image.thumb || null, aiImage: image.aiImage || photo };
  }
  return null;
}

/** Fehlertext je AIError-Code (Spec §4.7) */
export function errorText(code, message) {
  if (code === 'offline') return 'Keine Verbindung';
  if (code === 'parse') return 'KI-Antwort unlesbar';
  return message || 'KI-Dienst nicht erreichbar';
}

const validMeal = (id) => (MEALS.some((m) => m.id === id) ? id : null);

// ---------- Sheet ----------

export function openMealSheet({ image = null, note = '', date = today(), meal = null, entry = null, onSaved = null, onClose = null, restore = null } = {}) {
  const img = normalizeImage(image);
  const editMode = !!(entry && entry.id);
  const st = {
    mode: editMode ? 'edit' : 'ai',          // 'ai' | 'manual' (ohne KI) | 'edit'
    phase: 'idle',                           // 'idle' | 'loading' | 'result' | 'error' | 'empty'
    items: editMode ? (entry.items || []).filter(Boolean).map((i) => ({ ...i })) : [],
    name: editMode ? String(entry.name || '') : '',
    nameEdited: editMode,
    note: String(editMode ? (entry.note || '') : (note || '')).replace(/\s+/g, ' ').trim(),
    noteDirty: false,                        // getippte, noch nicht gesendete Notiz → „Neu schätzen“
    answers: editMode ? (entry.answers || []).filter((a) => a && a.q).map((a) => ({ q: String(a.q), a: String(a.a ?? '') })) : [],
    confidence: editMode ? (entry.confidence ?? null) : null,
    question: null, options: [], rounds: 0,
    portion: editMode && Number(entry.portion) > 0 ? Number(entry.portion) : 1,
    meal: validMeal(editMode ? entry.meal : meal) || autoMeal(),
    date: editMode ? (entry.date || date) : (date || today()),
    reqId: 0, pending: false, retries: 0, error: null, hadResult: editMode,
    photoThumb: editMode ? (entry.photoThumb || null) : null,
    // Herkunft der Werte: 'ai' (KI-Antwort) | 'manual' (ohne KI eingetragen; übernommene „Zuletzt“-Mahlzeit: ihre eigene) → „≈“ an der Summe + gespeicherte source
    source: editMode && entry.source === 'manual' ? 'manual' : 'ai',
    saving: false, closed: false, finished: false, // finished = gespeichert/delegiert → kein onClose
  };
  const sig0 = editMode ? mealSig(st) : null;   // Bearbeiten: Stand des Eintrags – nur echte Änderungen bieten nach dem Verwerfen „Rückgängig“ an
  if (restore && typeof restore === 'object') Object.assign(st, snapshotOf(restore)); // „Rückgängig“ aus dem Verwerfen-Toast: genau dieser Stand, keine neue Anfrage
  // Thumb fürs Speichern (160 px, ≈ 6–12 KB) schon im Hintergrund erzeugen – das volle Foto wird nie gespeichert (wiederhergestellt: der schon erzeugte)
  const thumbPromise = restore && st.photoThumb ? Promise.resolve(st.photoThumb)
    : !editMode && img ? makeThumb(img.photo, 160, 0.6).catch(() => img.thumb || null) : Promise.resolve(st.photoThumb);
  thumbPromise.then((t) => { if (t) st.photoThumb = t; });

  let dict = null, interim = '', noteBefore = '', reestimateTimer = 0, itemsDirty = true, placeholderHeight = 0; // placeholderHeight: Platzhalter im leeren Notizfeld (showNoteInput)
  let saveQueued = false; // Tipp auf den Primärknopf während einer Nachschätzung: gespeichert wird erst mit der neuen Schätzung (settleQueuedSave)
  let glideTimer = 0;     // Höhenwechsel des Sheets läuft (glideHeight → endGlide)
  let rowRefs = [];
  const flashTimers = new Set();

  // Größe 'full' für Laden, Ergebnis und Bearbeiten; im Leerzustand ist das Sheet so hoch wie sein Inhalt (.is-asking, css/meal.css) – der Wechsel gleitet
  const h = openSheet({ title: LOADING_TITLE, size: 'full', className: 'meal-sheet', onClose: handleClosed }); // Kicker in allen Phasen (titleFor, css/meal.css)
  h.el.addEventListener('transitionend', (e) => { if (e.target === h.el && e.propertyName === 'height') endGlide(); });

  // ---- Kopf: Foto + Notizbox (Mikrofon, Text, Textfeld-Fallback) ----
  const mic = micButton({ onToggle: toggleDictation, label: 'Sprachnotiz' });
  const noteCopy = el('span', { class: 'meal-note-copy' }); // Text im Span: max. 4 Zeilen mit Ellipse (Zeilenklammer nicht am Knopf selbst)
  const noteText = el('button', { class: 'meal-note-text', type: 'button', title: 'Notiz bearbeiten', onClick: openNoteInput }, noteCopy); // zugänglicher Name = Notiztext; renderNote() setzt aria-label „<Text> – Notiz bearbeiten“
  // Eingabe = mitwachsendes Textfeld (rows 1, bis 4 Zeilen, dann scrollt es) in der Metrik der Anzeige, aber aufrecht: getippt wird eigener Text, das Zitat „…“ entsteht danach
  const noteInput = el('textarea', { class: 'field meal-note-input', rows: 1, hidden: true, placeholder: NOTE_INPUT_PLACEHOLDER, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Notiz' }); // Platzhalter + Eingabetaste je Zustand: showNoteInput
  noteInput.addEventListener('keydown', (e) => { // Enter (ohne Umschalt) übernimmt; im Leerzustand = Schätzen
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault(); noteInput.blur();
    if (isEmptyState() && st.note) estimate();
  });
  noteInput.addEventListener('input', () => { fitNoteInput(); syncQuick(); if (isEmptyState()) renderFooter(); }); // „Schätzen“ wird live beim Tippen aktiv, nicht erst nach Blur
  noteInput.addEventListener('blur', commitNoteInput);
  const noteBox = el('div', { class: 'meal-note' }, mic.el, noteText, noteInput);
  noteBox.addEventListener('click', (e) => { if (e.target === noteBox && !noteInput.hidden) noteInput.focus(); }); // ganze Box = Trefferfläche, auch unter einer kurzen Zeile
  let photoEl = buildPhoto(); // ohne eigenes Foto zeigt eine übernommene „Zuletzt“-Mahlzeit ihr Foto (setPhoto)
  const reestimateBtn = button('Neu schätzen', { kind: 'text', size: 'sm', icon: 'sparkle', className: 'meal-reestimate', onClick: () => { st.noteDirty = false; estimate(); } });
  const headEl = el('div', { class: 'meal-head' }, photoEl, noteBox);
  const headWrap = el('div', { class: 'meal-head-wrap' }, headEl, reestimateBtn);

  // ---- Leerzustand (nur Notiz, noch nichts geschätzt): die Frage ist der Sheet-Titel ÜBER dem Feld (titleFor, .is-asking), der Erklärsatz sein Platzhalter;
  //      direkt darunter „ZULETZT“ – bis zu 4 eigene letzte Mahlzeiten als Zeilen, ein Tipp übernimmt die ganze Mahlzeit (useRecent, keine KI-Anfrage).
  //      Darunter (ohne eigene Mahlzeiten allein) „ZUM BEISPIEL“ (Overline-Gruppe wie „ZULETZT“) als EINE waagerechte Chip-Reihe (ui.chips scroll: bis an die
  //      Sheet-Kante mit weichem Auslauf wie „Zuletzt“ im Essen-Screen, nie eine Chip-Liste) – ein Tipp füllt die Notiz (gewählt = türkis, syncQuick), „Schätzen“
  //      im Fuß schickt sie ab. Das Sheet ist hier so hoch wie dieser Inhalt (.is-asking) und gleitet beim Schätzen auf volle Höhe (glideHeight) ----
  const recent = editMode ? [] : (() => { try { return recentMeals(store.state.foodEntries); } catch { return []; } })();
  const recentThumbs = recent.some((e) => e.photoThumb); // Bild-Spalte nur, wenn eine der Mahlzeiten ein Foto hat (die übrigen: recentGlyph)
  const recentEl = overline('Zuletzt', el('div', { class: 'meal-recent' + (recentThumbs ? ' has-thumbs' : '') }, ...recent.map((e) => recentRow(e))));
  recentEl.classList.add('meal-recent-group'); recentEl.hidden = true;
  const quickChips = editMode ? null : chips({ items: QUICK_EXAMPLES.map((text, i) => ({ id: String(i), label: text })), value: null, scroll: true, className: 'meal-quick-chips', onChange: (id) => useQuick(QUICK_EXAMPLES[Number(id)]) });
  const quickEl = quickChips ? overline('Zum Beispiel', quickChips.el) : null;
  if (quickEl) { quickEl.classList.add('meal-quick'); quickEl.hidden = true; }

  // ---- Name = der Inhaltstitel an der Stelle der Frage (Stift 8 px hinter dem letzten Wort zeigt: tippbar; nie gekürzt); Laden: zweizeiliger Platzhalter ----
  const nameText = el('span', { class: 'meal-name-text' });
  const namePen = icon('edit', { size: 16 }); // steht 8 px hinter dem letzten Wort (renderName), nicht am rechten Rand
  const nameBtn = el('button', { class: 'meal-name title', type: 'button', title: 'Name ändern', onClick: openNameInput }, nameText); // zugänglicher Name = Mahlzeitname; renderName() setzt aria-label „<Name> – Name ändern“
  const nameSk = el('div', { class: 'meal-name-sk', hidden: true, 'aria-hidden': 'true' }, el('span', { class: 'shimmer meal-name-bar' }), el('span', { class: 'shimmer meal-name-bar short' }));
  const nameInput = el('input', { class: 'field meal-name-input', type: 'text', hidden: true, maxlength: 60, placeholder: 'Name der Mahlzeit', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name der Mahlzeit' });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); } });
  nameInput.addEventListener('blur', () => {
    const v = nameInput.value.replace(/\s+/g, ' ').trim();
    nameInput.hidden = true; nameBtn.hidden = false;
    if (v && v !== st.name) { st.name = v; st.nameEdited = true; }
    renderName();
  });
  const nameWrap = el('div', { class: 'meal-name-wrap' }, nameSk, nameBtn, nameInput);

  // ---- Hinweis ohne KI, Rückfrage, Fehler, Liste, „+ Bestandteil“ ----
  const hintEl = el('div', { class: 'caption meal-hint', hidden: true },
    el('button', { class: 'text-link', type: 'button', onClick: () => { h.close('settings'); navigate('/einstellungen'); } }, 'KI aus – in Einstellungen aktivieren'));
  const questionEl = el('div', { class: 'meal-question', hidden: true });
  const errorEl = el('div', { class: 'meal-error', hidden: true });
  const itemsEl = el('div', { class: 'meal-items', role: 'list' });
  const addWrap = el('div', { class: 'meal-add-wrap' });

  // ---- Portion: Overline-Gruppe „PORTION“ über dem Segment ½ | 1 | 1½ | 2 in voller Breite – dieselbe Label-Stelle wie „MAHLZEIT“ (ui.overline, 8 px), das
  //      Segment beginnt an der Inhaltskante wie jedes Steuerelement im Sheet; dann Summe, Konfidenz, Mahlzeit ----
  const portionSeg = segmented({ items: PORTIONS.map((p) => ({ id: String(p), label: portionLabel(p) })), value: String(st.portion), className: 'meal-portion-seg', onChange: (id) => setPortion(Number(id)) });
  portionSeg.el.setAttribute('aria-label', 'Portion');
  const portionEl = overline('Portion', portionSeg.el); // Laden: dieselbe Gruppe, Segment gesperrt (renderPortion, .is-loading)
  portionEl.classList.add('meal-portion');
  const kcalEl = el('span', { class: 'number-lg tnum meal-total-kcal' }, '…');
  const spinnerEl = el('span', { class: 'spinner meal-total-spinner', hidden: true, 'aria-hidden': 'true' });
  // „≈“ (format.APPROX) vor der Summe einer KI-Schätzung – EINMAL wie in Liste, Toast und Zuletzt (renderTotal); Beiwerk wie die Einheit: klein (20 statt 34),
  // leicht, mittig zur Zahl (css/meal.css) – es rahmt die Zahl, statt sich wie ihre erste Ziffer zu lesen
  const approxEl = el('span', { class: 'meal-total-approx', hidden: true }, APPROX);
  // „≈ 445 kcal“ steht allein (Einheit klein und leicht wie in der Essen-Hero, .stat-unit); während einer Nachschätzung Spinner daneben, Zahlen gedämpft (.is-refining)
  const totalEl = el('div', { class: 'meal-total' }, approxEl, kcalEl, el('span', { class: 'stat-unit meal-total-unit' }, 'kcal'), spinnerEl);
  // Nährwert-Leiste wie im Mengen-Sheet (.food-live): je Zelle Zahl + leichte Einheit, darunter .label – „26 g PROTEIN“ statt der Kürzelzeile „26 G P“
  const macroCells = MACRO_CELLS.map((c) => ({ ...c, num: el('span', { class: 'meal-macro-num tnum' }) }));
  const macrosEl = el('div', { class: 'meal-macros' }, ...macroCells.map((c) => el('div', { class: 'meal-macro' }, c.num, label(c.name))));
  const confEl = el('div', { class: 'caption muted-strong meal-confidence', hidden: true });
  const mealChips = chips({ items: MEALS.map((m) => ({ id: m.id, label: m.label })), value: st.meal, className: 'meal-meal-chips', onChange: (id) => { st.meal = id; renderFooter(); } }); // der Primärknopf nennt die Mahlzeit
  const mealEl = overline('Mahlzeit', mealChips.el); // Overline-Gruppe wie im Mengen-Sheet
  mealEl.classList.add('meal-meal');

  // ---- Fuß: Primärknopf = „Schätzen“ im Leerzustand, sonst „Zu Snacks hinzufügen · n kcal“ / „Speichern · n kcal“ (renderFooter); bis 360 px die Kurzform
  //      „Hinzufügen · n kcal“ wie amountSheet.setCtaLabel – die kcal bleiben bei jeder Breite stehen ----
  const primary = button(editMode ? 'Speichern' : `Zu ${mealLabel(st.meal)} hinzufügen`, { kind: 'primary', full: true, className: 'meal-save', onClick: onPrimary });
  const footHint = el('div', { class: 'caption meal-foot-hint', hidden: true }, 'Mindestens ein Bestandteil mit kcal');
  const secondary = editMode
    ? button('Löschen', { kind: 'destructive', icon: 'trash', className: 'meal-foot-text', onClick: deleteEntry }) // Tinte statt Türkis (nichts rot), wie jedes Löschen der App
    : button('Selbst eintragen', { kind: 'text', className: 'meal-foot-text', onClick: manualEntry });
  h.setFooter(el('div', { class: 'meal-foot' }, primary, footHint, secondary));
  const listEl = el('div', { class: 'stack-xs meal-list' }, itemsEl, addWrap); // „+ Bestandteil“ hängt 4 px unter der Liste (statt negativem Rand)
  const sumEl = el('div', { class: 'stack meal-sum' }, totalEl, macrosEl, confEl); // Summe · Nährwert-Leiste · Konfidenz im 8-px-Takt
  h.setContent(el('div', { class: 'meal-body' }, headWrap, recentEl, quickEl, nameWrap, hintEl, questionEl, errorEl, listEl, portionEl, sumEl, mealEl)); // Leerzustand: Feld → Vorschläge; danach der Name unter dem Kopf

  // ---- Start ----
  if (!speechSupported()) mic.set('off'); // Textfeld ist immer da (iOS-Tastaturdiktat)
  const ai = aiStatus();
  if (editMode || restore) {
    if (!ai.enabled || !ai.configured) mic.set('off'); // ohne KI bringt eine Nachschätzung nichts; Notiz bleibt tippbar
    render(); // Bearbeiten bzw. wiederhergestellter Stand: keine neue Anfrage
  } else if (!ai.enabled || !ai.configured) enterManual();
  else estimate();

  return { ...h, close: (r) => h.close(r) };

  // ================= Rendern =================
  /** Leerzustand: KI-Weg, noch kein Bestandteil, keine Anfrage unterwegs (nur Notiz ohne Foto, oder Notiz gelöscht) */
  function isEmptyState() { return st.mode === 'ai' && st.phase === 'idle' && !st.items.length && !st.pending; }
  /** Notiz, wie sie gerade gilt: offenes Textfeld zählt live (Primärknopf „Schätzen“ reagiert beim Tippen) */
  function currentNote() { return (noteInput.hidden ? st.note : noteInput.value).replace(/\s+/g, ' ').trim(); }
  function render() {
    const empty = isEmptyState();
    const loading = st.phase === 'loading';
    // Leerzustand ↔ Rest wechselt die Sheet-Höhe (Inhaltshöhe ↔ volle Höhe, .is-asking): Starthöhe VOR allen Änderungen messen, am Ende gleitet das Sheet
    const glideFrom = h.el.classList.contains('is-asking') !== empty && canGlide() ? h.el.getBoundingClientRect().height : 0;
    h.setTitle(titleFor()); // Leerzustand: die Frage 24/700 über dem Feld; sonst der Kicker 15/600 über dem Inhaltstitel (Name) – css/meal.css
    h.el.classList.toggle('is-asking', empty);
    renderNote(); renderReestimate();
    recentEl.hidden = !empty || !recent.length;
    if (quickEl) quickEl.hidden = !empty;
    if (empty && !img && st.photoThumb) { st.photoThumb = null; setPhoto(null); } // Leerzustand = frisch: kein Foto einer zuvor übernommenen Mahlzeit
    nameWrap.hidden = empty || (!st.items.length && !loading && !st.name); // Name erst, wenn es etwas zu benennen gibt (kein „Mahlzeit“ über Fehler/leerer Liste)
    renderName();
    hintEl.hidden = st.mode !== 'manual';
    renderQuestion(); renderError(); renderItems(); renderAdd();
    listEl.hidden = empty;
    renderPortion();
    renderTotal(); renderFooter();
    const sum = loading || st.items.length > 0; // keine nackte „0 kcal“; beim Laden schon an der Endposition
    sumEl.hidden = !sum;
    mealEl.hidden = empty;
    if (glideFrom) glideHeight(glideFrom);
  }
  /** Höhenwechsel animieren? Nur im sichtbaren, eingefahrenen Sheet (die erste Darstellung fährt mit ihrer Höhe ein) und nie bei reduzierter Bewegung */
  function canGlide() { return h.el.classList.contains('in') && !h.el.classList.contains('out') && !reduceMotion(); }
  /** Sheet gleitet von der gemessenen auf die neue Höhe wie ein iOS-Sheet zwischen mittlerer und voller Höhe (unten verankert: die Oberkante wandert, der Fuß
   *  bleibt): Starthöhe inline (Ziel: Inhaltshöhe in px bzw. die CSS-Höhe der vollen Stufe), .is-gliding trägt die Transition (css/meal.css); danach gilt wieder die CSS-Höhe – derselbe Wert, kein Sprung */
  function glideHeight(from) {
    const p = h.el;
    endGlide(); // laufender Wechsel: from wurde mitten im Gleiten gemessen, das Ziel neu
    const to = p.getBoundingClientRect().height;
    if (!(from > 0) || !(to > 0) || Math.abs(to - from) < 2) return;
    p.style.height = `${from}px`;
    void p.offsetHeight; // Starthöhe festschreiben – sonst stünde die Transition sofort am Ziel
    p.classList.add('is-gliding');
    // Anwachsen auf volle Höhe: Ziel = die CSS-Höhe selbst (calc(92dvh − --kb)) – schließt die Tastatur mitten im Gleiten, folgt die Höhe mit bottom und
    // max-height derselben Kurve, die Oberkante bleibt stehen und endGlide hat nichts nachzuziehen; nur der Rückweg in die Inhaltshöhe braucht ein px-Ziel
    p.style.height = p.classList.contains('is-asking') ? `${to}px` : '';
    glideTimer = setTimeout(endGlide, 2 * GLIDE_MS + 200);   // Netz: eine durch --kb neu gestartete Transition braucht bis zu eine weitere Dauer
  }
  function endGlide() {
    clearTimeout(glideTimer); glideTimer = 0;
    h.el.classList.remove('is-gliding');
    h.el.style.height = '';
  }
  /** Portion: beim Laden schon da (gesperrt, halbe Deckung) – so springt beim Ergebnis nichts nach unten */
  function renderPortion() {
    const loading = st.phase === 'loading';
    portionEl.hidden = !(loading || st.items.length);
    portionEl.classList.toggle('is-loading', loading);
    for (const b of portionSeg.el.querySelectorAll('.segment')) b.disabled = loading;
    portionSeg.set(String(st.portion));
  }
  /** Sheet-Titel: im Leerzustand die Frage (24/700 wie jedes Sheet, .is-asking) – sonst der Kicker (Status) über Foto + Notiz, in jeder Phase dieselbe leise Zeile */
  function titleFor() {
    if (st.mode === 'edit') return 'Mahlzeit bearbeiten';
    if (st.mode === 'manual') return 'Mahlzeit eintragen';
    if (isEmptyState()) return ASK_TITLE;
    switch (st.phase) {
      case 'loading': return LOADING_TITLE;
      case 'result': return 'Mahlzeit erkannt';
      case 'error': return 'Nicht erkannt';
      case 'empty': return 'Kein Essen erkannt';
      default: return 'Mahlzeit eintragen'; // übernommene „Zuletzt“-Mahlzeit
    }
  }
  function buildPhoto() {
    const src = st.photoThumb || (img ? (img.thumb || img.photo) : null);
    return src ? el('img', { class: 'meal-photo', src, alt: '', decoding: 'async' }) : null; // ohne Foto kein Platzhalter-Ring (wirkt wie ein fehlendes Foto) – die Notizbox füllt den Kopf
  }
  function renderNote() {
    const listening = mic.get() === 'listening';
    const text = listening ? (noteBefore + ' ' + interim).trim() : st.note;
    const manual = st.mode === 'manual';
    const shown = text || (manual ? 'Notiz (optional)' : isEmptyState() ? ASK_PLACEHOLDER : NOTE_PLACEHOLDER); // Leerzustand: der Erklärsatz unter der Frage
    noteCopy.textContent = text ? `„${text}“` : shown; // Notiz = Zitat des Gesagten/Getippten (kursiv, wie die Vorschau); der Platzhalter bleibt ohne Anführungszeichen
    noteText.setAttribute('aria-label', `${shown} – Notiz bearbeiten`); // VoiceOver liest Transkript/Platzhalter (ohne Anführungszeichen) UND die Aktion
    noteText.classList.toggle('is-placeholder', !text);
    noteBox.classList.toggle('listening', listening);
    if (manual && mic.get() !== 'off') mic.set('off');
    syncQuick();
  }
  /** Beispiel-Chip türkis, solange genau sein Text in der Notiz steht (nur im Leerzustand, wo die Reihe zu sehen ist); ui.chips set() rollt einen gewählten
   *  Chip, der am Rand nur anliegt, ganz ins Bild */
  function syncQuick() {
    if (!quickChips) return;
    const i = isEmptyState() ? QUICK_EXAMPLES.indexOf(currentNote()) : -1;
    quickChips.set(i >= 0 ? String(i) : null);
  }
  function useQuick(text) {
    if (st.closed || !isEmptyState()) return;
    if (!noteInput.hidden) { noteInput.value = text; commitNoteInput(); return; } // offenes Textfeld übernimmt den Vorschlag
    st.note = text;
    renderNote(); renderFooter();
  }
  /** „Zuletzt“-Zeile: Name (bis 2 Zeilen) über „Gestern · 3 Teile“, rechts „≈ 445 kcal“ (das ≈ leicht wie die Einheit, wie an der Summe); Bild-Spalte nur,
   *  wenn eine Mahlzeit ein Foto hat – ohne eigenes Foto dort die Glyphe der Lebensmittelgruppe (recentGlyph → amountSheet.foodGlyph, nie das Mikrofon) */
  function recentRow(e) {
    const name = String(e.name).replace(/\s+/g, ' ').trim();
    const pic = !recentThumbs ? null
      : e.photoThumb ? el('img', { class: 'meal-recent-thumb', src: e.photoThumb, alt: '', decoding: 'async' }) // kleines Daten-Thumb, sofort sichtbar
        : recentGlyph(e);
    return el('button', { class: 'meal-recent-row', type: 'button', onClick: () => useRecent(e) }, pic,
      el('span', { class: 'meal-recent-text' }, el('span', { class: 'meal-recent-name' }, name), el('span', { class: 'meal-recent-meta' }, recentMeta(e))),
      el('span', { class: 'meal-recent-kcal' }, e.source === 'ai' ? el('span', { class: 'meal-recent-approx' }, APPROX) : null,
        `${fmtInt(itemTotals(e.items).kcal)} `, el('span', { class: 'meal-recent-unit' }, 'kcal')));
  }
  /** Tipp auf „Zuletzt“: die ganze Mahlzeit übernehmen (Bestandteile, Name, Notiz, Antworten, Portion, Foto) – keine KI-Anfrage; Tag und Mahlzeit bleiben die von jetzt */
  function useRecent(e) {
    if (st.closed || !isEmptyState()) return;
    if (!noteInput.hidden) noteInput.blur(); // offenes Textfeld schließen – der Entwurf weicht der Notiz der Mahlzeit
    if (!noteInput.hidden) { noteInput.hidden = true; noteText.hidden = false; }
    if (dict) { try { dict.abort(); } catch { /* egal */ } }
    clearTimeout(reestimateTimer);
    st.items = e.items.filter(Boolean).map((i) => ({ ...i }));
    st.name = String(e.name).replace(/\s+/g, ' ').trim(); st.nameEdited = true; // der gewählte Name bleibt, auch nach einer Nachschätzung
    st.note = String(e.note || '').replace(/\s+/g, ' ').trim(); st.noteDirty = false;
    noteBefore = st.note; interim = ''; // ein endendes Diktat löst damit keine Nachschätzung aus
    st.answers = (Array.isArray(e.answers) ? e.answers : []).filter((a) => a && a.q).map((a) => ({ q: String(a.q), a: String(a.a ?? '') }));
    st.confidence = e.confidence ?? null;
    st.source = e.source === 'manual' ? 'manual' : 'ai'; // Herkunft wie das Original (wie nutrition.readdRecent): selbst eingetragen bleibt ohne „≈“
    st.portion = Number(e.portion) > 0 ? Number(e.portion) : 1;
    st.question = null; st.options = []; st.rounds = 0; st.error = null;
    st.phase = 'idle'; // übernommen, nicht erkannt: Titel „Mahlzeit eintragen“, keine Konfidenz-Zeile
    if (!img) st.photoThumb = e.photoThumb || null; // ohne eigenes Foto: das der übernommenen Mahlzeit (oder keins)
    itemsDirty = true;
    haptic();
    render();
    if (!img) setPhoto(st.photoThumb); // erst nach render(): das Sheet gleitet von der GEZEIGTEN Höhe (ohne das neue Foto) auf die volle Höhe
  }
  /** Foto im Kopf setzen, tauschen oder entfernen (nur ohne eigenes Foto: das einer übernommenen Mahlzeit) */
  function setPhoto(src) {
    if (!src) { if (photoEl) { photoEl.remove(); photoEl = null; } return; }
    if (photoEl) { photoEl.setAttribute('src', src); return; }
    photoEl = el('img', { class: 'meal-photo', src, alt: '', decoding: 'async' });
    headEl.prepend(photoEl);
  }
  function renderReestimate() {
    reestimateBtn.hidden = isEmptyState() || !(st.noteDirty && st.mode !== 'manual' && !st.pending && !!st.note); // im Leerzustand schätzt der Fuß-Primärknopf
    const span = reestimateBtn.querySelector('span');
    if (span) span.textContent = st.hadResult ? 'Neu schätzen' : 'Schätzen'; // „Neu“ erst, wenn es schon eine Antwort gab
  }
  function renderName() {
    const loading = st.phase === 'loading' && !st.name;
    const name = st.name || 'Mahlzeit';
    // Stift 8 px hinter dem letzten Wort, auch bei zwei Zeilen: ein kurzes letztes Wort bricht nie ohne ihn um (sehr lange Wörter dürfen allein umbrechen)
    const cut = name.lastIndexOf(' ');
    const last = name.slice(cut + 1);
    if (last.length <= 14) nameText.replaceChildren(name.slice(0, cut + 1), el('span', { class: 'meal-name-tail' }, last, namePen));
    else nameText.replaceChildren(name, namePen);
    nameBtn.setAttribute('aria-label', `${name} – Name ändern`); // VoiceOver liest den erkannten Namen UND die Aktion
    nameBtn.classList.toggle('is-placeholder', !st.name && !loading); // „Mahlzeit“ = Platzhalter (gedämpft), kein erkannter Name
    nameBtn.disabled = loading;
    nameSk.hidden = !loading;                     // Laden: zwei Balken in der Höhe eines zweizeiligen Namens
    nameBtn.hidden = loading || !nameInput.hidden; // offenes Umbenennen-Feld bleibt offen
  }
  /** Rückfrage: Antworten als umbrechende Chips (alle sichtbar, kein seitliches Rollen in der Box); „Egal“ ist die leisere dritte Antwort – gleicher
   *  Umriss, Text --muted-strong, nie Türkis (Türkis = Auswahl/Aktion): sie überspringt ohne Nachschätzung */
  function renderQuestion() {
    clear(questionEl);
    if (!st.question || st.phase === 'loading') { questionEl.hidden = true; return; }
    questionEl.hidden = false;
    const q = st.question;
    const row = chips({ items: st.options.map((o, i) => ({ id: String(i), label: o })), value: null, scroll: false, className: 'meal-question-chips', onChange: (id) => answer(q, st.options[Number(id)]) });
    row.el.append(el('button', { class: 'chip meal-question-skip', type: 'button', onClick: () => skipQuestion(q) }, el('span', null, 'Egal')));
    questionEl.append(el('div', { class: 'meal-question-text' }, q), row.el);
  }
  function renderError() {
    clear(errorEl);
    if (st.phase === 'empty' && !st.pending) {
      errorEl.hidden = false;
      errorEl.append(el('div', { class: 'caption muted-strong' }, img ? 'Sprachnotiz hinzufügen oder neues Foto' : 'Beschreibe das Essen genauer – Mengen helfen'),
        st.mode !== 'edit' && img ? el('div', { class: 'meal-error-actions' }, button('Neues Foto', { kind: 'secondary', size: 'sm', icon: 'camera', onClick: () => h.close('retake') })) : null); // ohne Foto gibt es kein „Neues Foto“
      return;
    }
    if (!st.error || st.pending) { errorEl.hidden = true; return; }
    errorEl.hidden = false;
    errorEl.append(el('div', { class: 'caption muted-strong' }, st.error.message),
      st.retries < MAX_RETRIES ? el('div', { class: 'meal-error-actions' }, button('Nochmal', { kind: 'secondary', size: 'sm', icon: 'refresh', onClick: retry })) : null);
  }
  function renderItems() {
    if (st.phase === 'loading') {
      clear(itemsEl); rowRefs = []; itemsDirty = true;
      itemsEl.setAttribute('aria-busy', 'true');
      // Platzhalter im Raster der fertigen Zeile: Name · Stepper (Kreise an den Stellen der Knöpfe, dazwischen der Wert) · kcal
      itemsEl.append(el('span', { class: 'sr-only' }, LOADING_TITLE), ...[0, 1, 2].map((i) => el('div', { class: 'meal-sk-row', 'aria-hidden': 'true' },
        el('span', { class: 'shimmer meal-sk meal-sk-name' + (i === 1 ? ' short' : '') }),
        el('span', { class: 'meal-sk-step' }, el('span', { class: 'shimmer meal-sk meal-sk-dot' }), el('span', { class: 'shimmer meal-sk meal-sk-val' }), el('span', { class: 'shimmer meal-sk meal-sk-dot' })),
        el('span', { class: 'shimmer meal-sk meal-sk-kcal' }))));
      return;
    }
    itemsEl.removeAttribute('aria-busy');
    if (!itemsDirty) return;
    itemsDirty = false;
    clear(itemsEl);
    rowRefs = st.items.map(buildRow);
    itemsEl.append(...rowRefs.map((r) => r.row));
  }
  function renderAdd() {
    clear(addWrap);
    if (st.items.length >= MAX_ITEMS) return;
    if (st.phase === 'loading') { // sichtbarer Platzhalter an der Stelle von „+ Bestandteil“ (keine Lücke): Summe und Mahlzeit stehen schon an ihrer Endposition
      addWrap.append(el('div', { class: 'meal-add-sk', 'aria-hidden': 'true' }, el('span', { class: 'shimmer meal-sk' })));
      return;
    }
    addWrap.append(st.items.length
      ? button('Bestandteil', { kind: 'text', size: 'sm', icon: 'plus', className: 'meal-add-btn', onClick: openAdd }) // Textknopf rechts unter der Liste statt Chip-Reihe
      : button('Bestandteil hinzufügen', { kind: 'ghost', icon: 'plus', full: true, className: 'meal-add-first', onClick: openAdd })); // leere Liste (ohne KI, Fehler, nichts erkannt): gestrichelter Platzhalter an der Stelle der Liste
  }
  function renderTotal() {
    const t = itemTotals(st.items);
    const loading = st.phase === 'loading';
    kcalEl.classList.toggle('shimmer', loading); // Laden: Balken an der Stelle der Zahl statt eines nackten „…“ (der Text bleibt für Screenreader)
    approxEl.hidden = loading || st.source !== 'ai'; // „≈ 445 kcal“ nur bei KI-Schätzung (wie Liste, Toast, Zuletzt) – selbst eingetragen „445 kcal“
    if (loading) { kcalEl.textContent = '…'; delete kcalEl.dataset.countValue; }
    else countTo(kcalEl, t.kcal, { from: kcalEl.dataset.countValue === undefined ? 0 : null, format: (v) => fmtInt(v) }); // erste Summe zählt von 0 hoch
    // Leiste: beim Laden Balken an der Stelle der Zahlen (Beschriftungen stehen schon), danach „26 g“ – VoiceOver liest „26 g Protein“
    if (loading) macrosEl.setAttribute('aria-hidden', 'true'); else macrosEl.removeAttribute('aria-hidden');
    for (const c of macroCells) {
      c.num.classList.toggle('shimmer', loading);
      if (loading) c.num.textContent = '–';
      else c.num.replaceChildren(fmtMacroNum(t[c.key]), el('span', { class: 'meal-macro-unit' }, ' g')); // echtes (kleines) Leerzeichen in der Einheit: „26 g“ auch für VoiceOver
    }
    // Nachschätzung unterwegs: Spinner an der Summe, Summe + Leiste gedämpft (gleich ändern sie sich) – der Primärknopf zeigt dann „· …“ statt der Zahl
    spinnerEl.hidden = !refining();
    sumEl.classList.toggle('is-refining', refining());
    if (refining()) sumEl.setAttribute('aria-busy', 'true'); else sumEl.removeAttribute('aria-busy');
    const hint = st.mode === 'manual' || !st.items.length || st.phase !== 'result' ? '' : confidenceHint(st.confidence);
    confEl.textContent = hint; confEl.hidden = !hint;
  }
  /** Nachschätzung unterwegs, während die Liste schon dasteht (nicht die Erst-Erkennung): die angezeigten kcal sind nicht die, die gespeichert würden */
  function refining() { return st.pending && st.phase !== 'loading'; }
  function renderFooter() {
    if (st.saving || saveQueued) return; // Morph läuft bzw. der Knopf wartet mit Spinner auf die Nachschätzung
    const empty = isEmptyState();
    const t = itemTotals(st.items);
    const ok = canSave(st.items);
    const busy = !empty && ok && refining(); // die Zahl auf dem Knopf ist immer die, die gespeichert wird – solange sie unterwegs ist: „· …“
    // Ziel und Ergebnis im Knopf („Zu Snacks hinzufügen · 445 kcal“, im Bearbeiten „Speichern · 445 kcal“ wie im Mengen-Sheet): die Mahlzeit-Chips liegen meist
    // unter dem Falz. Bis 360 px steht wie in amountSheet.setCtaLabel die Kurzform „Hinzufügen · 445 kcal“ (css/meal.css .meal-verb-long/-short) – die kcal
    // bleiben bei jeder Breite, das Verb kürzt notfalls mit Ellipse
    const verb = empty ? 'Schätzen' : editMode ? 'Speichern' : `Zu ${mealLabel(st.meal)} hinzufügen`;
    const short = empty || editMode ? '' : 'Hinzufügen'; // „Schätzen“ und „Speichern“ sind schon kurz
    const kcal = empty || !ok ? '' : busy ? ' · …' : ` · ${fmtInt(t.kcal)} kcal`;
    const want = verb + kcal;
    if (primary.dataset.label !== want) { // Beschriftung (und Funken-Icon im Leerzustand) nur bei Wechsel neu aufbauen
      clear(primary);
      if (empty) primary.append(icon('sparkle', { size: 22 }));
      const verbEl = el('span', { class: 'meal-save-verb' }, short ? [el('span', { class: 'meal-verb-long' }, verb), el('span', { class: 'meal-verb-short' }, short)] : verb);
      primary.append(el('span', { class: 'meal-save-text' }, verbEl, kcal ? el('span', { class: 'meal-save-kcal' }, kcal) : null));
      primary.dataset.label = want;
    }
    if (busy) primary.setAttribute('aria-busy', 'true'); else primary.removeAttribute('aria-busy');
    primary.disabled = empty ? !currentNote() : (!ok || st.phase === 'loading');
    footHint.hidden = empty || ok || st.phase === 'loading';
  }
  /** Fuß-Primärknopf: im Leerzustand Schätzung aus der Notiz, sonst Speichern – während einer Nachschätzung wartet der Tipp auf ihr Ergebnis */
  function onPrimary() {
    if (!isEmptyState()) {
      if (refining()) queueSave(); else save();
      return;
    }
    if (!noteInput.hidden) commitNoteInput();
    if (!st.note) { showNoteInput(); return; }
    st.noteDirty = false;
    estimate();
  }
  /** Tipp während einer Nachschätzung: Spinner im Knopf (ui.setLoading, aria-busy), gespeichert wird erst mit der neuen Schätzung (settleQueuedSave) */
  function queueSave() {
    if (saveQueued || st.saving || st.closed || !canSave(st.items)) return;
    saveQueued = true;
    setLoading(primary, true);
  }
  /** Nachschätzung fertig (ok) bzw. gescheitert: ein wartender Tipp speichert jetzt mit den NEUEN kcal – oder gar nicht (der Knopf zeigt wieder die geltenden kcal) */
  function settleQueuedSave(ok) {
    if (!saveQueued) return;
    saveQueued = false;
    setLoading(primary, false);
    renderFooter(); // Knopf nennt sofort die geltenden kcal, auch im Augenblick bis zum Morph
    if (ok && !st.closed && canSave(st.items)) save();
  }

  // ================= Bestandteil-Zeilen =================
  function buildRow(item) {
    const ref = { item };
    const nameSpan = el('span', { class: 'meal-item-name-text' }, item.name); // lange Namen zweizeilig (Zeilenklammer am Span)
    const nameBtnRow = el('button', { class: 'meal-item-name', type: 'button', 'aria-label': `${item.name} umbenennen`, onClick: () => renameItem(ref) }, nameSpan);
    const nameIn = el('input', { class: 'field meal-item-input', type: 'text', hidden: true, maxlength: 40, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Bestandteil umbenennen' });
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
    nameIn.addEventListener('blur', () => {
      const v = nameIn.value.replace(/\s+/g, ' ').trim();
      nameIn.hidden = true; nameBtnRow.hidden = false;
      const idx = st.items.indexOf(ref.item);
      if (v && idx >= 0 && v !== ref.item.name) { ref.item = { ...ref.item, name: v }; st.items[idx] = ref.item; nameSpan.textContent = v; nameBtnRow.setAttribute('aria-label', `${v} umbenennen`); ref.del.setAttribute('aria-label', `${v} entfernen`); }
    });
    const kcalCell = el('span', { class: 'meal-item-kcal tnum' });
    setKcal(kcalCell, item.kcal);
    const stp = stepper({
      value: item.grams, step: stepFor(item.grams), min: 5, max: 2000, decimals: 0, unit: 'g', size: 'sm', title: item.name,
      onChange: (g) => {
        const idx = st.items.indexOf(ref.item); if (idx < 0) return;
        ref.item = scaleItem(ref.item, g); // markiert edited, Makros proportional
        st.items[idx] = ref.item;
        stp.setStep(stepFor(g));
        setKcal(kcalCell, ref.item.kcal);
        renderTotal(); renderFooter();
      },
    });
    const inner = el('div', { class: 'meal-item-inner' }, el('div', { class: 'meal-item-text' }, nameBtnRow, nameIn), stp.el, kcalCell);
    const del = el('button', { class: 'meal-item-delete', type: 'button', 'aria-label': `${item.name} entfernen`, onClick: () => removeItem(ref) }, 'Löschen');
    const row = el('div', { class: 'meal-item', role: 'listitem' }, del, inner);
    attachSwipe(row, inner, () => removeItem(ref));
    Object.assign(ref, { row, del, nameBtn: nameBtnRow, nameIn, stepper: stp, kcalCell });
    return ref;
  }
  /** kcal-Zelle: Zahl in Tinte (das Ergebnis der Zeile) + leichte Einheit „kcal“ – echtes Leerzeichen dazwischen (VoiceOver: „220 kcal“) */
  function setKcal(cell, kcal) { cell.replaceChildren(`${fmtInt(kcal)} `, el('span', { class: 'meal-item-kcal-unit' }, 'kcal')); }
  function renameItem(ref) {
    ref.nameIn.value = ref.item.name; ref.nameBtn.hidden = true; ref.nameIn.hidden = false; ref.nameIn.focus(); ref.nameIn.select();
  }
  function removeItem(ref) {
    const idx = st.items.indexOf(ref.item);
    if (idx >= 0) st.items.splice(idx, 1);
    itemsDirty = true;
    render();
  }
  /** Wisch nach links enthüllt „Löschen“ (ab 96 px direkt löschen) – Stepper-Knöpfe (Halte-Wiederholung) und Felder lösen kein Wischen aus */
  function attachSwipe(root, inner, onDelete) {
    let sx = 0, sy = 0, dx = 0, dragging = false, decided = false, open = false, swiped = false;
    const reset = () => { open = false; inner.style.transform = ''; root.classList.remove('swiping'); };
    inner.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.stepper, input')) return;
      sx = e.clientX; sy = e.clientY; dx = 0; dragging = true; decided = false; inner.style.transition = 'none';
    });
    inner.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!decided) {
        if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
        decided = true;
        if (Math.abs(my) > Math.abs(mx)) { dragging = false; inner.style.transition = ''; return; }
        try { inner.setPointerCapture(e.pointerId); } catch { /* egal */ }
      }
      dx = Math.min(0, mx + (open ? -88 : 0));
      inner.style.transform = `translateX(${dx}px)`;
      root.classList.add('swiping');
    });
    const end = () => {
      if (!dragging) return; dragging = false; inner.style.transition = '';
      if (dx < -96) { reset(); onDelete(); return; }
      if (dx < -40) { open = true; inner.style.transform = 'translateX(-88px)'; } else reset();
      if (decided) { swiped = true; setTimeout(() => { swiped = false; }, 50); }
    };
    inner.addEventListener('pointerup', end); inner.addEventListener('pointercancel', end);
    inner.addEventListener('click', (e) => { if (swiped || open) { e.stopPropagation(); e.preventDefault(); if (open && !swiped) reset(); } }, true);
  }

  // ================= „+ Bestandteil“ =================
  function aiUsable() { return st.mode !== 'manual' && aiStatus().ready; }
  function openAdd() {
    clear(addWrap);
    if (aiUsable()) {
      // Inline-Feld: Text wird als „zusätzlich: …“ an die Notiz gehängt und löst eine Nachschätzung aus
      const input = el('input', { class: 'field meal-add-input', type: 'text', placeholder: 'Was fehlt?', 'aria-label': 'Fehlender Bestandteil', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'send' });
      const submit = () => {
        const v = input.value.replace(/\s+/g, ' ').trim();
        if (!v) { input.focus(); return; }
        st.note = (st.note ? st.note + ', zusätzlich: ' : 'zusätzlich: ') + v;
        st.noteDirty = false; renderNote(); renderAdd(); estimate();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      addWrap.append(el('div', { class: 'meal-add' }, input, button('Schätzen', { kind: 'secondary', size: 'sm', onClick: submit }), iconButton('x', { label: 'Abbrechen', onClick: renderAdd })));
      input.focus();
      return;
    }
    // Ohne KI: Mini-Formular (Name, Gramm, kcal, Protein, KH, Fett per Numpad)
    const vals = { grams: 100, kcal: 0, protein: 0, carbs: 0, fat: 0 };
    const nameIn = el('input', { class: 'field meal-form-name', type: 'text', placeholder: 'Name', 'aria-label': 'Name des Bestandteils', maxlength: 40, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done' });
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
    const fmtVal = (k) => (k === 'kcal' ? `${fmtInt(vals[k])} kcal` : `${fmtNum(vals[k], k === 'grams' ? 0 : 1)} g`);
    const tile = (key, lbl, unit, decimals, max) => {
      const num = el('span', { class: 'meal-form-num tnum' }, fmtVal(key));
      return el('button', { class: 'meal-form-val', type: 'button', 'aria-label': lbl, onClick: async () => {
        const r = await openNumPad({ value: vals[key], decimals, min: 0, max, unit, title: lbl });
        if (r !== null) { vals[key] = r; num.textContent = fmtVal(key); }
      } }, label(lbl), num);
    };
    const add = () => {
      const grams = clamp(Math.round(vals.grams) || 0, LIMITS.grams.min, LIMITS.grams.max);
      const kcal = Math.round(vals.kcal) || Math.round(4 * vals.protein + 4 * vals.carbs + 9 * vals.fat);
      st.items.push({ name: nameIn.value.replace(/\s+/g, ' ').trim() || 'Bestandteil', grams, kcal, protein: vals.protein, carbs: vals.carbs, fat: vals.fat, confidence: null, edited: true });
      if (!st.hadResult && st.phase !== 'error') st.phase = 'idle';
      itemsDirty = true; render();
    };
    addWrap.append(el('div', { class: 'meal-form' },
      nameIn,
      el('div', { class: 'meal-form-grid' }, tile('grams', 'Gramm', 'g', 0, LIMITS.grams.max), tile('kcal', 'kcal', 'kcal', 0, LIMITS.kcal.max), tile('protein', 'Protein', 'g', 1, 1000), tile('carbs', 'KH', 'g', 1, 1000), tile('fat', 'Fett', 'g', 1, 1000)),
      el('div', { class: 'meal-form-actions' }, button('Abbrechen', { kind: 'text', size: 'sm', onClick: renderAdd }), button('Hinzufügen', { kind: 'secondary', size: 'sm', icon: 'plus', onClick: add }))));
    nameIn.focus();
  }

  // ================= Portion / Rückfrage / Name / Notiz =================
  function setPortion(p) {
    if (!(p > 0) || p === st.portion) return;
    st.items = applyPortion(st.items, st.portion, p);
    st.portion = p;
    rowRefs.forEach((r, idx) => {
      const it = st.items[idx]; if (!it) return;
      r.item = it; r.stepper.set(it.grams, { silent: true }); r.stepper.setStep(stepFor(it.grams)); setKcal(r.kcalCell, it.kcal);
    });
    renderTotal(); renderFooter();
  }
  function answer(q, a) {
    if (!a) return;
    st.answers.push({ q, a });
    st.question = null; st.options = [];
    renderQuestion();
    estimate();
  }
  function skipQuestion(q) {
    st.answers.push({ q, a: 'egal' });
    st.question = null; st.options = [];
    renderQuestion();
  }
  function openNameInput() {
    if (nameBtn.disabled) return;
    nameInput.value = st.name; nameBtn.hidden = true; nameInput.hidden = false; nameInput.focus(); nameInput.select();
  }
  function openNoteInput() {
    if (dict) { dict.stop(); return; } // Tipp während des Diktats beendet es; der Text landet in der Zeile (sonst überschriebe der Blur die Sprachnotiz)
    showNoteInput();
  }
  function showNoteInput() {
    if (st.closed) return; // später Diktat-Fehler nach dem Schließen
    const empty = isEmptyState(); // Leerzustand: derselbe Erklärsatz wie in der Anzeige (der Tipp ins Feld tauscht keinen Text), Eingabetaste „go“ = Schätzen
    noteInput.placeholder = empty ? ASK_PLACEHOLDER : NOTE_INPUT_PLACEHOLDER;
    noteInput.setAttribute('enterkeyhint', empty ? 'go' : 'done');
    noteText.hidden = true; noteInput.hidden = false;
    // Höhe des Platzhalters einmal je Öffnen messen, solange das Feld noch nicht fokussiert ist (nie ein Ersatzwert im fokussierten Feld)
    noteInput.style.height = 'auto'; noteInput.value = noteInput.placeholder; placeholderHeight = noteInput.scrollHeight;
    noteInput.value = st.note; fitNoteInput(); noteInput.focus();
  }
  /** Textfeld auf Inhaltshöhe (die CSS-Obergrenze = 4 Zeilen, darüber scrollt es) – erst sichtbar messbar. Leer gilt die Höhe des Platzhalters (Leerzustand:
   *  bis 3 Zeilen), sonst schnitte iOS ihn in der Höhe einer Zeile ab */
  function fitNoteInput() {
    if (noteInput.hidden) return;
    noteInput.style.height = 'auto';
    const hgt = noteInput.value ? noteInput.scrollHeight : Math.max(noteInput.scrollHeight, placeholderHeight);
    if (hgt > 0) noteInput.style.height = hgt + 'px';
  }
  function commitNoteInput() {
    const v = noteInput.value.replace(/\s+/g, ' ').trim();
    noteInput.hidden = true; noteText.hidden = false;
    if (v !== st.note) { st.note = v; st.noteDirty = st.mode !== 'manual' && !!v; }
    renderNote(); renderReestimate();
    if (isEmptyState()) renderFooter(); // „Schätzen“ folgt der übernommenen Notiz
  }

  // ================= Diktat (Spec §4.6) – Kamera stoppt hier nicht: der Scanner hat sie schon gestoppt =================
  function toggleDictation(state) {
    if (state === 'listening') { if (dict) dict.stop(); return; }
    if (st.closed || dict) return;
    haptic();
    noteBefore = st.note; interim = '';
    mic.set('listening'); renderNote();
    dict = dictate({
      onInterim: (t) => { interim = t; renderNote(); },
      onFinal: (t) => { st.note = (st.note + ' ' + t).trim(); if (!noteInput.hidden) { noteInput.value = st.note; fitNoteInput(); } }, // offenes Textfeld (Tastatur-Fallback) zieht nach
      onEnd: () => {
        dict = null; interim = '';
        if (mic.get() !== 'off') mic.set('idle');
        renderNote();
        if (st.closed) return;
        if (st.note && st.note !== noteBefore) { st.noteDirty = false; clearTimeout(reestimateTimer); reestimateTimer = setTimeout(() => { if (!st.closed) estimate(); }, REESTIMATE_DEBOUNCE); }
      },
      onError: (code) => {
        if (code === 'no-speech' || code === 'aborted' || code === 'busy') return; // leise zurück auf idle (onEnd)
        if (code !== 'silent') mic.set('off'); // unsupported / not-allowed / audio-capture / network → Knopf weg
        keyboardFallback();
      },
    });
  }
  function keyboardFallback() {
    showNoteInput(); // nicht openNoteInput(): das endende Diktat ist hier noch gesetzt und würde nur gestoppt
    if (!fallbackToastShown) { fallbackToastShown = true; toast('Diktat über die Tastatur (Mikrofon-Taste)'); }
  }

  // ================= KI-Anfrage =================
  function recentNames() { try { return recentFoods(10).map((r) => r && r.name).filter(Boolean); } catch { return []; } }
  async function estimate() {
    if (st.closed || st.saving) return;
    const s = aiStatus();
    if (!s.enabled || !s.configured) {
      if (st.mode === 'edit') { st.error = { code: 'off', message: 'KI aus – in Einstellungen aktivieren' }; st.retries = MAX_RETRIES; render(); } // Bearbeiten bleibt Bearbeiten
      else enterManual();
      return;
    }
    const aiImage = st.mode === 'edit' ? null : (img ? img.aiImage : null);
    if (!aiImage && !st.note) { st.phase = st.items.length ? st.phase : 'idle'; render(); return; } // nichts zu schätzen
    const id = ++st.reqId;
    const prevItems = st.items, noteSent = st.note; // nur diese Notiz gilt nach der Antwort als gesendet
    st.pending = true; st.error = null;
    if (!st.hadResult && !prevItems.length) st.phase = 'loading';
    render();
    try {
      const res = await estimateMeal({ image: aiImage, note: st.note, previous: prevItems, answers: st.answers, recentFoods: recentNames() });
      if (st.closed || id !== st.reqId) return; // veraltet → verwerfen
      st.pending = false; st.retries = 0; st.hadResult = true;
      applyResult(res, prevItems, noteSent);
      settleQueuedSave(true); // ein wartender Tipp speichert jetzt – mit den kcal, die der Knopf ab jetzt zeigt
    } catch (e) {
      if (st.closed || id !== st.reqId) return;
      st.pending = false;
      settleQueuedSave(false); // gescheitert: nichts speichern, der Knopf nennt wieder die geltenden kcal (Fehlerbox mit „Nochmal“)
      const code = (e && e.code) || 'http';
      if (code === 'nokey' || code === 'off') { enterManual(); return; }
      st.error = { code, message: errorText(code, e && e.message) };
      st.phase = st.items.length ? (st.hadResult ? 'result' : 'idle') : 'error';
      render();
    }
  }
  function applyResult(res, prevItems, noteSent) {
    const items = res && Array.isArray(res.items) ? res.items : [];
    if (!items.length) {
      if (!prevItems.length) { st.phase = 'empty'; st.confidence = 0; st.question = null; st.options = []; itemsDirty = true; render(); return; }
      st.phase = 'result'; render(); toast('Nichts Neues erkannt'); return; // Nachschätzung ohne Bestandteile → Liste behalten
    }
    const merged = mergeEstimate(prevItems, items);
    const flags = prevItems.length ? changedFlags(prevItems, merged) : [];
    st.items = merged;
    if (!st.nameEdited && res.name) st.name = res.name;
    st.confidence = res.confidence ?? null;
    st.portion = 1;
    if (res.question && st.rounds < MAX_QUESTION_ROUNDS) { st.question = res.question; st.options = (res.options || []).slice(0, 4); st.rounds++; }
    else { st.question = null; st.options = []; }
    st.phase = 'result'; st.error = null; st.source = 'ai'; // Werte aus der KI-Antwort → „≈“ an der Summe, gespeichert als source 'ai'
    if (st.note === noteSent) st.noteDirty = false; // eine WÄHREND der Anfrage getippte Notiz war nicht Teil der Anfrage → „Neu schätzen“ bleibt
    itemsDirty = true;
    render();
    flashChanged(flags);
  }
  function flashChanged(flags) {
    flags.forEach((changed, i) => {
      const r = rowRefs[i]; if (!changed || !r) return;
      r.row.classList.add('meal-item-changed');
      const t = setTimeout(() => { r.row.classList.remove('meal-item-changed'); flashTimers.delete(t); }, FLASH_MS);
      flashTimers.add(t);
    });
  }
  function retry() {
    if (st.retries >= MAX_RETRIES || st.pending) return;
    st.retries++;
    estimate();
  }
  function enterManual() {
    st.mode = 'manual'; st.pending = false; st.error = null; st.question = null; st.options = [];
    if (!st.items.length) st.source = 'manual'; // ohne KI eingetragen – schon geschätzte Bestandteile bleiben Schätzung („≈“)
    st.phase = 'idle'; itemsDirty = true;
    mic.set('off');
    render();
  }

  // ================= Speichern / Löschen / Selbst eintragen =================
  async function save() {
    if (st.saving || st.closed || !canSave(st.items)) return;
    st.saving = true; st.reqId++; st.pending = false; // laufende Anfrage verwerfen
    if (dict) { try { dict.abort(); } catch { /* egal */ } }
    const name = st.name.trim() || 'Mahlzeit';
    let saved = null, undo = null;
    try {
      if (editMode) {
        const old = updateEntry(entry.id, { name, items: st.items, meal: st.meal, note: st.note, answers: st.answers, portion: st.portion, confidence: st.confidence, source: st.source }); // nachgeschätzt → 'ai'
        saved = store.get('foodEntries', entry.id) || { ...entry, name, items: st.items, ...itemTotals(st.items), meal: st.meal, source: st.source };
        undo = () => { if (old) restoreEntry(old); };
      } else {
        const photoThumb = img ? await thumbPromise : (st.photoThumb || null); // ohne eigenes Foto: das einer übernommenen „Zuletzt“-Mahlzeit (oder keins)
        if (st.closed) return;
        saved = addMealEntry({ items: st.items, name, note: st.note, answers: st.answers, confidence: st.confidence, photoThumb, portion: st.portion, date: st.date, meal: st.meal, source: st.source }); // KI-Antwort 'ai'; ohne KI bzw. übernommen selbst eingetragen 'manual'
        undo = () => removeEntry(saved.id);
      }
    } catch (e) {
      st.saving = false; console.error('[mealSheet] Speichern fehlgeschlagen', e && e.message); toast('Speichern fehlgeschlagen'); renderFooter(); return;
    }
    st.finished = true;
    haptic();
    morph(primary, 'Gespeichert', { ms: 600 });
    setTimeout(() => {
      h.close('saved');
      // dreizeilige Karte wie jedes andere Hinzufügen in Essen: Eyebrow „HINZUGEFÜGT · FRÜHSTÜCK“ · „≈ 445 kcal“ (KI-Schätzung; selbst eingetragen „+445 kcal“) · „Name · 3 Teile“
      if (editMode) toast({ eyebrow: `Gespeichert · ${mealLabel(saved.meal || st.meal)}`, text: toastKcal(saved), sub: toastSubFor(saved), actionLabel: 'Rückgängig', onAction: undo }); // wie toastSaved in amountSheet.js
      else if (typeof amount.toastAdded === 'function') amount.toastAdded(saved); // Rückgängig = removeEntry (wie undo)
      else toast({ eyebrow: `Hinzugefügt · ${mealLabel(saved.meal || st.meal)}`, text: toastKcal(saved, '+'), sub: toastSubFor(saved), actionLabel: 'Rückgängig', onAction: undo });
      try { onSaved && onSaved(saved); } catch (err) { console.error('[mealSheet] onSaved', err); }
    }, 600);
  }
  function deleteEntry() {
    if (st.closed) return;
    const removed = removeEntry(entry.id) || entry;
    h.close('deleted'); // onClose folgt (nicht gespeichert)
    if (typeof amount.toastDeleted === 'function') amount.toastDeleted(removed); // „GELÖSCHT · FRÜHSTÜCK“ · „−445 kcal“ · Name · Rückgängig (restoreEntry)
    else toast({ eyebrow: 'Gelöscht', text: toastKcal(removed, '−'), sub: toastSubFor(removed), actionLabel: 'Rückgängig', onAction: () => restoreEntry(removed) });
  }
  /** „Selbst eintragen“ (jederzeit, auch während loading): Schnell-Segment mit allem, was schon bekannt ist; dieses Sheet schließt */
  async function manualEntry() {
    if (st.closed) return;
    st.reqId++; st.pending = false;
    if (dict) { try { dict.abort(); } catch { /* egal */ } }
    const t = itemTotals(st.items);
    const photoThumb = img ? ((await Promise.race([thumbPromise, new Promise((r) => setTimeout(() => r(null), 400))])) || img.thumb || null) : (st.photoThumb || null); // ohne eigenes Foto: das einer übernommenen Mahlzeit
    if (st.closed) return;
    const prefill = { name: st.name.trim() || (st.items[0] ? st.items[0].name : ''), kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, grams: t.grams || null, photoThumb };
    let savedThere = false;
    let h2 = null;
    try {
      h2 = openAddFoodSheet({ segment: 'quick', date: st.date, meal: st.meal, prefill, onSaved: (e) => { savedThere = true; try { onSaved && onSaved(e); } catch (err) { console.error('[mealSheet] onSaved', err); } } });
    } catch (err) { console.error('[mealSheet] Hinzufügen-Sheet', err); }
    if (!h2) { h.close('manual'); return; } // onClose läuft normal
    st.finished = true; // onClose erst, wenn das Hinzufügen-Sheet ohne Speichern schließt
    h.close('manual');
    const after = () => { if (!savedThere && typeof onClose === 'function') { try { onClose(); } catch (err) { console.error('[mealSheet] onClose', err); } } };
    if (h2.closed && typeof h2.closed.then === 'function') h2.closed.then(after); else after();
  }
  function handleClosed(result) {
    st.closed = true; st.reqId++; st.pending = false;
    clearTimeout(reestimateTimer);
    endGlide(); // ein laufender Höhenwechsel endet: die Ausfahrt (.sheet.out) fährt nur noch nach unten
    for (const t of flashTimers) clearTimeout(t);
    flashTimers.clear();
    if (dict) { try { dict.abort(); } catch { /* egal */ } dict = null; }
    if (!st.finished && typeof onClose === 'function') { try { onClose(); } catch (e) { console.error('[mealSheet] onClose', e); } }
    // ×, Wischen, Hintergrund, Escape (result undefined) – nicht Speichern, „Selbst eintragen“, Löschen, Einstellungen, Neues Foto
    if (!st.finished && result === undefined) { flushInputs(); if (worthRestoring()) offerRestore(); }
  }
  /** Offene Felder (Notiz, Name) zählen zum verworfenen Stand – „Rückgängig“ bringt auch den getippten Text zurück */
  function flushInputs() {
    if (!noteInput.hidden) st.note = currentNote();
    const v = nameInput.hidden ? '' : nameInput.value.replace(/\s+/g, ' ').trim();
    if (v && v !== st.name) { st.name = v; st.nameEdited = true; }
  }
  /** Lohnt „Rückgängig“? Mit Bestandteilen; beim Bearbeiten nur, wenn sich wirklich etwas geändert hat (Öffnen + Schließen bleibt still) */
  function worthRestoring() {
    if (!st.items.length) return false;
    return editMode ? mealSig(st) !== sig0 : true;
  }
  /** Toast wie toastAdded/toastDeleted: „SCHÄTZUNG VERWORFEN“ · „≈ 445 kcal“ · „Name · 3 Teile“ · Rückgängig (5 s) → dasselbe Sheet mit diesem Stand */
  function offerRestore() {
    const snap = snapshotOf(st);
    const t = itemTotals(snap.items);
    const source = st.source; // „≈“ nur bei KI-Schätzung – wie die Summe im Sheet
    let used = false; // Doppeltipp während des Ausblendens öffnet nicht zwei Sheets
    toast({
      eyebrow: editMode ? 'Änderungen verworfen' : st.mode === 'manual' || !st.hadResult ? 'Mahlzeit verworfen' : 'Schätzung verworfen', // übernommen/selbst eingetragen ist keine Schätzung
      text: toastKcal({ source, kcal: t.kcal }), // ohne Vorzeichen: nichts wurde ein- oder ausgetragen
      sub: toastSubFor({ ...snap, grams: t.grams, kcal: t.kcal, source }),
      actionLabel: 'Rückgängig',
      onAction: () => {
        if (used) return; used = true;
        try { openMealSheet({ image, entry, onSaved, onClose, restore: snap }); } catch (e) { console.error('[mealSheet] Wiederherstellen', e); }
      },
    });
  }
}
