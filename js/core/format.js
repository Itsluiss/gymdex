// GymDex – Zahlenformate (deutsch). Gewichte 1 Nachkommastelle, kcal/g/XP ganzzahlig.

const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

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
/** < 10.000 kg → „7.450 kg“, sonst „18,2 t“ */
export function fmtVolume(kg) {
  const v = Number(kg) || 0;
  return v >= 10000 ? nf1.format(v / 1000) + ' t' : nf0.format(Math.round(v)) + ' kg';
}
/** Satz kompakt „80×10“ / lang „80 kg × 10“; Gewicht 0 → „–×12“ / „Körpergewicht × 12“ */
export function fmtSet(weight, reps, long = false) {
  const w = Number(weight) || 0;
  const r = Math.round(Number(reps) || 0);
  if (!w) return long ? `Körpergewicht × ${r}` : `–×${r}`;
  return long ? `${nf1.format(w)} kg × ${r}` : `${nf1.format(w)}×${r}`;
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
