// GymDex – Datumshilfen. Tages-Schlüssel = LOKALES 'YYYY-MM-DD' (nie toISOString). Wochen = ISO, Montag zuerst.

export const DAY_MS = 86400000;
export const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

const p2 = (n) => String(n).padStart(2, '0');

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export const today = () => dayKey(new Date());
/** 'YYYY-MM-DD' → Date (lokal, 00:00) */
export function parseDay(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
/** Tage von a bis b (b − a), ganzzahlig */
export function diffDays(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / DAY_MS);
}
export const isFuture = (key) => key > today();
export const isToday = (key) => key === today();
/** 0 = Montag … 6 = Sonntag */
export function weekdayIndex(key) {
  return (parseDay(key).getDay() + 6) % 7;
}
export function startOfWeek(key) {
  return addDays(key, -weekdayIndex(key));
}
/** Die 7 Tage der Woche (Mo…So), in der `key` liegt */
export function weekDays(key) {
  const start = startOfWeek(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
/** ISO-Wochenschlüssel 'YYYY-Www' */
export function weekKey(key) {
  const d = parseDay(key);
  const thu = new Date(d);
  thu.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const year = thu.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const week = 1 + Math.round(((thu - jan4) / DAY_MS - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${year}-W${p2(week)}`;
}
export function weekNumber(key) { return Number(weekKey(key).slice(-2)); }
/** Monatsraster: Zellen mit key oder null (Auffüllung vor dem 1.), Wochen à 7, Montag zuerst */
export function monthGrid(year, month0) {
  const first = new Date(year, month0, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month0 + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${p2(month0 + 1)}-${p2(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function monthKey(key) { return String(key).slice(0, 7); }
export function fmtMonthTitle(year, month0) { return `${MONTHS[month0]} ${year}`; }

/** 'Di, 23. Dez.' (+ ' 2025' wenn nicht aktuelles Jahr). weekday=false → '23. Dez.' */
export function fmtDay(key, { weekday = true, year = 'auto' } = {}) {
  const d = parseDay(key);
  let s = `${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]}`;
  if (weekday) s = `${WEEKDAYS_SHORT[(d.getDay() + 6) % 7]}, ${s}`;
  if (year === true || (year === 'auto' && d.getFullYear() !== new Date().getFullYear())) s += ` ${d.getFullYear()}`;
  return s;
}
/** heute · gestern · vor 2 Tagen · vor 3 Wochen · vor 2 Monaten */
export function fmtRel(key) {
  const n = diffDays(key, today());
  if (n <= 0) return n === 0 ? 'heute' : 'in ' + Math.abs(n) + ' Tagen';
  if (n === 1) return 'gestern';
  if (n < 14) return `vor ${n} Tagen`;
  if (n < 60) return `vor ${Math.floor(n / 7)} Wochen`;
  const months = Math.floor(n / 30);
  return months === 1 ? 'vor 1 Monat' : `vor ${months} Monaten`;
}
/** Überschrift für Tagesumschalter: Heute · Gestern · Mo, 22. Dez. */
export function fmtDayTitle(key) {
  const n = diffDays(key, today());
  if (n === 0) return 'Heute';
  if (n === 1) return 'Gestern';
  return fmtDay(key);
}
export function fmtTime(ts) {
  const d = new Date(ts);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
/** Letzte n Wochen (Schlüssel der Montage), älteste zuerst, inkl. aktueller Woche */
export function lastWeeks(n, from = today()) {
  const start = startOfWeek(from);
  return Array.from({ length: n }, (_, i) => addDays(start, -7 * (n - 1 - i)));
}
