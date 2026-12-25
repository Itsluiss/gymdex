// GymDex – Zahlenformate (deutsch). Gewichte 1 Nachkommastelle, kcal/XP ganzzahlig, Makros ab 10 g ganzzahlig. EIN Formatierer je Größe – Views bauen
// keine eigenen Kopien (Satz = fmtSet, Körpergewicht = fmtBody*, Makros = fmtMacro/sumShown, Volumen = fmtVolume/fmtVolumeParts, Minuten = fmtMinutes,
// „wann“ = fmtWhen, feste Nachkommastelle = fmtNumFixed, Zeichen = APPROX/ELLIPSIS, Kurzname = shortName, Überschuss = fmtOver, Zuletzt-Chip = recentLabel).

import { today as todayKey, diffDays, fmtDay } from './dates.js';

const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nfFixed = new Map();                    // digits → Intl.NumberFormat mit fester Nachkommastelle
// Schmales geschütztes Leerzeichen (U+202F) um das „ד im Satz: „65 × 8“ bricht nie um und steht enger als ein normales Leerzeichen
const NNBSP = String.fromCharCode(0x202f);

export const round1 = (x) => Math.round((Number(x) || 0) * 10) / 10;
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

/** 82,4 · 80 · 1.240 (digits = max. Nachkommastellen, 0 oder 1) */
export function fmtNum(x, digits = 1) {
  if (x === null || x === undefined || Number.isNaN(Number(x))) return '–';
  return digits === 0 ? nf0.format(Math.round(x)) : nf1.format(x);
}
export const fmtInt = (x) => (x === null || x === undefined ? '–' : nf0.format(Math.round(Number(x) || 0)));
export const fmtKg = (x) => (x === null || x === undefined ? '–' : nf1.format(x) + ' kg');
/** mit Vorzeichen: +0,4 kg / −0,6 kg */
export function fmtKgDelta(x) {
  if (x === null || x === undefined) return '–';
  const r = round1(x);
  const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
  return sign + nf1.format(Math.abs(r)) + ' kg';
}
export const fmtKcal = (x) => fmtInt(x) + ' kcal';
export const fmtG = (x, digits = 0) => fmtNum(x, digits) + ' g';
// ---------- Makros (Protein, KH, Fett): EINE Rundungsregel für Zeilen, Mahlzeit-Köpfe, Hero, Kacheln, Menge- und Mahlzeit-Sheet ----------
/** Angezeigter Makrowert: ab 10 g ganzzahlig, darunter eine Nachkommastelle (27,5 → 28 · 6,84 → 6,8 · 9,96 → 10); nie negativ */
export function roundMacro(g) {
  const v = Math.max(0, Number(g) || 0);
  const r = round1(v);
  return r >= 10 ? Math.round(v) : r;
}
/** Nur die Zahl („28“, „6,8“, „0“) – für statTile({ value, unit: 'g' }) und Makro-Leisten mit eigener Einheit */
export function fmtMacroNum(g) { const r = roundMacro(g); return fmtNum(r, r >= 10 ? 0 : 1); }
/** „28 g“ · „6,8 g“ · „0 g“ */
export const fmtMacro = (g) => fmtMacroNum(g) + ' g';
/** Menge nach derselben Regel mit Einheit: fmtGrams(250) → „250 g“ · fmtGrams(250, 'ml') → „250 ml“ · fmtGrams(7.46) → „7,5 g“ */
export const fmtGrams = (g, unit = 'g') => fmtMacroNum(g) + (unit === 'ml' ? ' ml' : ' g');
/**
 * Summe der ANGEZEIGTEN Werte (Mahlzeit-Kopf, Tages-Hero, Heute-Kacheln, „Noch x g Protein“): kcal je Eintrag ganzzahlig, Makros je Eintrag nach roundMacro –
 * ein Kopf ist so immer die Summe seiner Zeilen (Zeilen 28 + 1 + 26 → Kopf 55 statt der ungerundeten Summe 54). key: 'kcal' | 'protein' | 'carbs' | 'fat'.
 * Gerundet wird genau EINMAL je Eintrag (hier) und EINMAL für die Anzeige der Summe (fmtMacro auf die Tagessumme) – nie auf Teilsummen. Eine Abweichung um
 * ±1 g zwischen „Summe“ und „Ziel − Rest“ (35 + 126 ≠ 160) ist so nur möglich, wenn Einträge unter 10 g (eine Nachkommastelle, „6,8 g“) die Summe krumm machen;
 * ab 10 g je Eintrag ist alles ganzzahlig und geht auf.
 */
export function sumShown(list, key = 'protein') {
  let s = 0;
  for (const e of list || []) s += key === 'kcal' ? Math.round(Number(e && e.kcal) || 0) : roundMacro(e && e[key]);
  return key === 'kcal' ? s : round1(s);
}
// ---------- Volumen: EINE Schwelle (ab 10.000 kg in t), in t immer mit einer Nachkommastelle („11,0 t“ neben „12,2 t“) ----------
export const VOLUME_T_FROM = 10000;
/** { value, unit }: { '7.450', 'kg' } · { '18,2', 't' } – für Kacheln (Zahl + .stat-unit). tons: true/false erzwingt die Einheit (Woche + Vorwoche in EINER Einheit) */
export function fmtVolumeParts(kg, { tons = null } = {}) {
  const v = Math.max(0, Number(kg) || 0);
  const t = tons === null || tons === undefined ? Math.round(v) >= VOLUME_T_FROM : !!tons;
  return t ? { value: fmtNumFixed(v / 1000, 1), unit: 't' } : { value: nf0.format(Math.round(v)), unit: 'kg' };
}
/** < 10.000 kg → „7.450 kg“, sonst „18,2 t“ / „11,0 t“ (Leerzeichen wie bei kg/kcal). Zahl und Einheit getrennt (Kachel + .stat-unit): fmtVolumeParts */
export function fmtVolume(kg, opts = {}) { const p = fmtVolumeParts(kg, opts); return p.value + ' ' + p.unit; }
/** Cardio-Minuten: „25 min“ – Einheitenzeichen ohne Punkt wie „kg“/„kcal“ (EINE Schreibweise; auch die Stepper-Einheit heißt 'min') */
export const fmtMinutes = (n) => fmtInt(n) + ' min';
/** Satz kompakt „80 × 10“ (schmale geschützte Leerzeichen U+202F um das ×) / lang „80 kg × 10“; Gewicht 0 → „12 Wdh.“ / „Körpergewicht × 12“ (nie „– × 12“: der Strich las sich wie ein fehlender Wert).
 *  Der EINE Satz-Formatierer der App. Schreibweise: KOMPAKT, wo der Satz neben anderem steht – Zeilen mit Satzzahl („2 Sätze · bester 172,5 × 8“: Heute,
 *  Tag-Sheet, Wähler, Dex-Karten), Chips, Pausen-Pille; LANG („172,5 kg × 8“), wo er allein steht – Köpfe („Rekord 72,5 kg × 8“), Karten, Toast, Morph.
 *  Pille = kompakt, auch bei weitergeleiteten Toasts: ui.toast nimmt dort toast({ pillText }) bzw. compactSets(text) statt der Langform des Toasts. */
export function fmtSet(weight, reps, long = false) {
  const w = Number(weight) || 0;
  const r = Math.round(Number(reps) || 0);
  if (!w) return long ? `Körpergewicht × ${r}` : `${fmtInt(r)} Wdh.`;
  return long ? `${nf1.format(w)} kg × ${r}` : `${nf1.format(w)}${NNBSP}×${NNBSP}${r}`;
}
/** Langform jedes Satzes in einem Text → Kompaktform (fmtSet): „Geändert · 70 kg × 8 · auf Mi“ → „Geändert · 70 × 8 · auf Mi“, „Körpergewicht × 12“ →
 *  „12 Wdh.“. Für Text, der in die Pausen-Pille wandert (ui.toast → setToastRouter), wenn der Aufrufer kein pillText mitgibt; anderer Text bleibt unverändert. */
export function compactSets(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/(\d[\d.]*(?:,\d+)?) kg × (\d+)/g, `$1${NNBSP}×${NNBSP}$2`)
    .replace(/Körpergewicht × (\d+)/g, '$1 Wdh.');
}
/** Feste Nachkommastellen: fmtNumFixed(82, 1) → „82,0“ · fmtNumFixed(81.14) → „81,1“ · null → „–“ (nie „-0,0“). Für Stepper({ fixed }) und Körpergewicht. */
export function fmtNumFixed(x, digits = 1) {
  if (x === null || x === undefined || x === '' || !Number.isFinite(Number(x))) return '–';
  const d = Math.max(0, Math.min(3, Math.round(Number(digits) || 0)));
  if (!nfFixed.has(d)) nfFixed.set(d, new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const f = 10 ** d;
  return nfFixed.get(d).format(Math.round(Number(x) * f) / f || 0);
}
// ---------- Körpergewicht (Heute, Gewicht, Profil, Eintragen): immer GENAU eine Nachkommastelle – Liste, Kacheln und Hero bleiben dezimalbündig ----------
const isNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x));
/** 82 → „82,0“ · 81.14 → „81,1“ · null → „–“ */
export const fmtBodyNum = (x) => (isNum(x) ? fmtNumFixed(round1(x), 1) : '–');
/** „82,0 kg“ */
export const fmtBodyKg = (x) => (isNum(x) ? fmtBodyNum(x) + ' kg' : '–');
/** Mit Vorzeichen und fester Nachkommastelle: „+0,3 kg“ · „−1,0 kg“ · „±0,0 kg“ */
export function fmtBodyDelta(x) {
  if (!isNum(x)) return '–';
  const r = round1(x);
  return (r > 0 ? '+' : r < 0 ? '−' : '±') + fmtNumFixed(Math.abs(r), 1) + ' kg';
}
/** Anteil als Prozent mit Vorzeichen: 0.04 → „+4 %“ */
export function fmtPct(frac) {
  const p = Math.round((Number(frac) || 0) * 100);
  return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + ' %';
}
/** Sekunden → „1:20“ */
export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** Dezimal-String mit Komma oder Punkt → Zahl (null wenn leer/ungültig) */
export function parseNum(str) {
  if (str === null || str === undefined) return null;
  const s = String(str).trim().replace(',', '.');
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
/** Text auf n Zeichen kürzen (mit …) */
export function truncate(s, n = 16) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

// ---------- Zeichen ----------
/** „≈ 445 kcal“: Näherungszeichen + schmales geschütztes Leerzeichen (U+202F) – klebt nicht an der Zahl, bricht nie allein um */
export const APPROX = '≈' + NNBSP;
/**
 * Überschuss über einem Ziel in EINER Form: fmtOver(90, 'kcal') → „+90 kcal über“ · fmtOver(44, 'g') → „+44 g über“ · ohne Einheit „+90 über“.
 * Für Fließtext, Toast, aria-label; in Versal-Unterzeilen dieselbe Form als Knoten über ui.overSub („+90 KCAL ÜBER“). digits wie fmtNum; n ≤ 0 → „+0 … über“.
 */
export function fmtOver(n, unit = '', digits = 0) {
  return `+${fmtNum(Math.max(0, Number(n) || 0), digits)}${unit ? ' ' + unit : ''} über`;
}
/** Auslassung in Platzhaltern und Ladetexten: geschütztes Leerzeichen (U+00A0) + „…“ („Maschine suchen …“, „Erkenne …“); Kürzungen (truncate, shortName) bleiben ohne Abstand */
export const ELLIPSIS = String.fromCharCode(0xa0) + '…';

// ---------- Kurzname (Chips, Toasts): ganze Wörter, Gerichte auf ihren Kern ----------
const CONNECTOR = /\s+(?:mit|und|an|auf|&|\+)\s+|\s*[,(]\s*/i;          // Gericht: „Vollkornbrot mit Hüttenkäse“, „Reis, Hähnchen“, „Bowl (groß)“
const TRAILING_CONNECTOR = /\s+(?:mit|und|an|auf|in|von|&|\+)$/i;       // nie auf „… mit“ enden
/**
 * Kurzname aus GANZEN Wörtern (höchstens max Zeichen, nie mitten im Wort): dish = true (KI-Mahlzeit, Schnell-Eintrag ohne Lebensmittel) → Kern vor
 * „mit/und/,“ („Vollkornbrot mit Hüttenkäse und Apfel“ → „Vollkornbrot“), sonst bis zum letzten ganzen Wort + „…“; ein einzelnes Riesenwort wird hart gekürzt.
 * mark = true: auch der Gericht-Kern zeigt, dass etwas fehlt („Vollkornbrot…“) – Option für Stellen ohne Foto; der Zuletzt-Chip (recentLabel) nutzt sie nicht mehr.
 */
export function shortName(name, { max = 18, dish = false, mark = false } = {}) {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  if (dish) { const head = s.split(CONNECTOR)[0].trim(); if (head.length >= 3 && head.length <= max) return mark ? `${head}…` : head; }
  let out = '';
  for (const w of s.split(' ')) { const next = out ? `${out} ${w}` : w; if (next.length > max) break; out = next; }
  out = out.replace(TRAILING_CONNECTOR, '');
  return out ? `${out}…` : truncate(s, max);
}
/**
 * Zuletzt-Chip (Heute, Essen, Scanner) in EINEM Aufbau: recentLabel(stats.recentFoods-Eintrag) → { name, sub, meal, photo }.
 * Lebensmittel mit Menge: Name aus ganzen Wörtern + Menge („Banane“ · „120 g“, „Cola“ · „330 ml“). Gericht ohne Lebensmittel (KI-Mahlzeit, Schnell-Eintrag):
 * der Kern vor „mit/und/,“ OHNE Auslassung („Vollkornbrot“ statt „Vollkornbrot…“ – ein „…“ mitten im Chip vor „≈ 445 kcal“ las sich wie abgeschnitten;
 * Foto und kcal zeigen das Gericht) + kcal, KI-geschätzt mit „≈“ („≈ 445 kcal“; source 'ai'). meal = Gericht, photo = photoThumb des Gerichts (Views setzen
 * es als rundes 20-px-Bild img.chip-photo vor den Namen) oder null. Der volle Name gehört ins aria-label/title des Chips.
 */
export function recentLabel(it, { max = 18 } = {}) {
  const raw = String((it && it.name) || '').replace(/\s+/g, ' ').trim() || 'Eintrag';
  const meal = !(it && it.foodId);
  if (!meal && it.grams) return { name: shortName(raw, { max }), sub: `${fmtNum(it.grams, 0)} ${it.food && it.food.unit === 'ml' ? 'ml' : 'g'}`, meal, photo: null };   // Menge ganzzahlig wie amountSheet.fmtAmount
  return {
    name: meal ? shortName(raw, { max, dish: true, mark: false }) : shortName(raw, { max }),
    sub: `${meal && it && it.source === 'ai' ? APPROX : ''}${fmtKcal(it && it.kcal)}`,
    meal, photo: (meal && it && it.photoThumb) || null,
  };
}

// ---------- „Wann“: EINE Leiter für Kurzangaben ----------
/**
 * fmtWhen(key) → „heute“ · „gestern“ · „vor 3 Tagen“ (2–6 Tage) · „16. Dez.“ (ab 7 Tagen, „16. Dez. 2025“ in einem anderen Jahr) · Zukunft „morgen“ / „27. Dez.“.
 * Für alle Kurzangaben: Dex-Kartenmeta, Kachel-Unterzeilen (Rekord, Bestes Training, Trainings), Satz-Sheet-Overline, Zuletzt-Listen, Heute „ZULETZT …“.
 * Kleinschreibung für die Zeilenmitte („70 kg × 8 · gestern“), cap: true am Zeilenanfang („Gestern“); Versalien nur per CSS.
 * Abschnittsköpfe von Listen („Mi, 23. Dez.“) bleiben bei dates.fmtDayTitle. ref = Bezugstag (Standard: heute; für Tests).
 */
export function fmtWhen(key, { cap = false, ref = null } = {}) {
  if (!key) return '–';
  const n = diffDays(key, ref || todayKey());
  const s = n === 0 ? 'heute' : n === 1 ? 'gestern' : n === -1 ? 'morgen' : n >= 2 && n <= 6 ? `vor ${n} Tagen` : fmtDay(key, { weekday: false });
  return cap ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
/** Derselbe Formatierer unter dem Namen aus der App-Store-Kritik – keine zweite Leiter */
export const fmtRelDay = fmtWhen;
