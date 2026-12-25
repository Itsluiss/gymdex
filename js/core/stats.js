// GymDex – reine Statistik-Funktionen über den Speicher (store.state). Formeln siehe SPEC.md §10/§11.
// machineStats(id) ist memoisiert und wird bei jeder Änderung an sets/machines/workoutDays/settings sowie beim Datumswechsel geleert.

import { state, on, setsFor, setsOn, dayOf, machine as getMachine, getSettings, trainedDates } from './store.js';
import { PUSH_MUSCLES, PULL_MUSCLES, LEG_MUSCLES, MUSCLE_GROUPS, groupsOf } from './constants.js';
import { today, addDays, weekDays, startOfWeek, diffDays, lastWeeks, monthKey, weekKey } from './dates.js';
import { round1, fmtPct, clamp, roundMacro, fmtInt, fmtNum, fmtSet, fmtVolume, fmtVolumeParts, fmtMinutes } from './format.js';

const memo = new Map();
let memoDay = null;   // Tag, für den die Memo-Werte gelten: trainedToday/daysSince/neglected/Streak hängen vom Datum ab → Datumswechsel bei offener App leert
on('change', (e) => { if (['sets', 'machines', 'workoutDays', 'all', 'settings'].includes(e.store)) memo.clear(); });
/** Memo-Treffer oder undefined; beim ersten Zugriff eines neuen Tages wird der Cache geleert */
function memoGet(key) {
  const t = today();
  if (t !== memoDay) { memo.clear(); memoDay = t; }
  return memo.get(key);
}

// ---------- Satz-Grundwerte ----------
export const setVolume = (s) => (Number(s.weight) || 0) * (Number(s.reps) || 0);
/** kg-Volumen für Summen über Maschinen hinweg (Tag, Woche, Monat, gesamt): Cardio-Sätze (Stufe × Minuten) zählen nicht */
export const liftVolume = (s) => (getMachine(s.machineId)?.category === 'Cardio' ? 0 : setVolume(s));
/** Epley – nur für 1–10 Wdh. und Gewicht > 0, sonst null */
export function e1RM(s) {
  const w = Number(s.weight) || 0, r = Number(s.reps) || 0;
  if (w <= 0 || r < 1 || r > 10) return null;
  return w * (1 + r / 30);
}
/** 1 XP je 10 kg bewegt, mindestens 5 */
export const setXP = (s) => Math.max(5, Math.round(((Number(s.weight) || 0) * (Number(s.reps) || 0)) / 10));
/** Level aus XP: L = floor(sqrt(xp/base)) + 1 */
export function levelFromXP(xp, base = 100) {
  const x = Math.max(0, Number(xp) || 0);
  const level = Math.floor(Math.sqrt(x / base)) + 1;
  const start = base * (level - 1) ** 2;
  const next = base * level * level;
  return { level, xp: x, start, next, progress: Math.max(0, Math.min(1, (x - start) / (next - start))) };
}

// ---------- Sessions ----------
function sortByTs(a, b) { return (a.ts || 0) - (b.ts || 0); }
/** Sessions (= Tage) einer Maschine, aufsteigend nach Datum */
export function sessionsOf(machineId) {
  const byDate = new Map();
  for (const s of setsFor(machineId).sort(sortByTs)) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }
  return Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([date, sets]) => {
    let bestWeight = 0, bestE1RM = null, bestSet = null, volume = 0;
    for (const s of sets) {
      volume += setVolume(s);
      const w = Number(s.weight) || 0;
      if (!bestSet || w > bestSet.weight || (w === bestSet.weight && s.reps > bestSet.reps)) bestSet = s;
      if (w > bestWeight) bestWeight = w;
      const e = e1RM(s);
      if (e !== null && (bestE1RM === null || e > bestE1RM)) bestE1RM = e;
    }
    return { date, sets, volume, bestWeight, bestE1RM, bestSet };
  });
}
/** Cardio: Minuten einer Session = Summe der Wdh. (reps = Minuten); ohne Session 0 */
export const sessionMinutes = (se) => ((se && se.sets) || []).reduce((a, s) => a + (Number(s.reps) || 0), 0);

// ---------- Maschinen-Statistik ----------
export function machineStats(id) {
  const key = 'm:' + id;
  const hit = memoGet(key); if (hit !== undefined) return hit;
  const sets = setsFor(id).sort(sortByTs);
  const sessions = sessionsOf(id);
  let xp = 0, totalVolume = 0, totalReps = 0;
  let bestSet = null, bestE1RM = { value: null, date: null, set: null }, bestSessionVolume = { value: 0, date: null };
  for (const s of sets) {
    xp += setXP(s); totalVolume += setVolume(s); totalReps += Number(s.reps) || 0;
    const w = Number(s.weight) || 0;
    if (!bestSet || w > bestSet.weight || (w === bestSet.weight && (s.reps > bestSet.reps || (s.reps === bestSet.reps && s.ts > bestSet.ts)))) bestSet = s;
    const e = e1RM(s);
    if (e !== null && (bestE1RM.value === null || e > bestE1RM.value)) bestE1RM = { value: e, date: s.date, set: s };
  }
  for (const se of sessions) if (se.volume > bestSessionVolume.value) bestSessionVolume = { value: se.volume, date: se.date };
  // Rekorde per Replay: erste Session ist Basis (keine PRs), danach Gewicht > bisheriges Max, e1RM > bisheriges Max oder beim bisherigen Höchstgewicht
  // mehr Wdh. als je zuvor (= die REKORD-Kachel, bestSet, wird besser). Letzteres trägt Körpergewicht (Gewicht 0: 10 → 12 Wdh.) und Sätze über 10 Wdh.
  // (80 × 12 nach 80 × 10 – Epley rechnet nur bis 10); leichtere Sätze mit mehr Wdh. bleiben ohne PR, solange ihr e1RM nicht steigt
  const prIds = new Set();
  const firstDate = sessions.length ? sessions[0].date : null;
  // Basis ist die GANZE erste Session nach Datum, auch wenn sie erst später nachgetragen wurde (sonst wäre ein vorher eingetragener Satz von heute gegen
  // „nichts“ ein PR); danach zählt die Reihenfolge des Eintragens (ts): ein Nachtrag gilt nur gegen das, was beim Eintragen schon bekannt war
  let maxW = 0, repsAtMax = 0, maxE = null;
  const track = (s) => {
    const w = Number(s.weight) || 0, r = Number(s.reps) || 0, e = e1RM(s);
    if (w > maxW) { maxW = w; repsAtMax = r; } else if (w === maxW && r > repsAtMax) repsAtMax = r;
    if (e !== null && (maxE === null || e > maxE)) maxE = e;
  };
  if (sessions.length) sessions[0].sets.forEach(track);
  for (const s of sets) {
    if (s.date === firstDate) continue;
    const w = Number(s.weight) || 0, r = Number(s.reps) || 0, e = e1RM(s);
    if (w > maxW || (w === maxW && r > repsAtMax) || (e !== null && maxE !== null && e > maxE)) prIds.add(s.id);
    track(s);
  }
  // Der EINE gefüllte Rekord-Satz der Listen (Dex-Detail, Satz-Sheet): das erste Vorkommen des Rekordwerts (bestSet: Gewicht × Wdh.) – nach der ersten
  // Session ist das genau der PR-Satz, der ihn aufgestellt hat; steht der Rekord noch aus Training 1, ist es dieser Satz (gefüllt, aber ohne PR-Marke)
  let recordId = null;
  if (bestSet) for (const s of sets) if ((Number(s.weight) || 0) === (Number(bestSet.weight) || 0) && (Number(s.reps) || 0) === (Number(bestSet.reps) || 0)) { recordId = s.id; break; }
  const lastDate = sessions.length ? sessions[sessions.length - 1].date : null;
  const daysSince = lastDate ? diffDays(lastDate, today()) : null;
  const res = {
    id, sets, sessions, sessionCount: sessions.length, totalSets: sets.length, totalReps, totalVolume,
    xp, level: levelFromXP(xp, 100),
    bestSet, bestE1RM, bestSessionVolume, e1RM: bestE1RM.value,
    lastDate, daysSince, neglected: daysSince !== null && daysSince >= 14,
    trainedToday: lastDate === today(),
    prIds, recordId, lastPRDate: lastPRDate(sets, prIds),
    trend: trendOf(sessions),
  };
  memo.set(key, res);
  return res;
}
function lastPRDate(sets, prIds) {
  let d = null;
  for (const s of sets) if (prIds.has(s.id)) d = s.date;
  return d;
}
export const isPR = (set) => !!set && machineStats(set.machineId).prIds.has(set.id);

/** Trend über die letzten Sessions: ≥ 4 Sessions nötig */
export function trendOf(sessions) {
  if (!sessions || sessions.length < 4) return { dir: null, delta: null, n: sessions ? sessions.length : 0, text: 'Noch zu wenig Daten' };
  const metric = (se) => (se.bestE1RM !== null ? se.bestE1RM : se.bestWeight);
  const last3 = sessions.slice(-3);
  const prev = sessions.slice(Math.max(0, sessions.length - 6), sessions.length - 3);
  const mean = (arr) => arr.reduce((a, se) => a + metric(se), 0) / arr.length;
  const l = mean(last3), p = mean(prev);
  if (!p) return { dir: null, delta: null, n: sessions.length, text: 'Noch zu wenig Daten' };
  const delta = (l - p) / p;
  const n = last3.length + prev.length;
  const dir = delta >= 0.025 ? 'up' : delta <= -0.025 ? 'down' : 'flat';
  const label = dir === 'up' ? 'Aufwärts' : dir === 'down' ? 'Abwärts' : 'Stabil';
  return { dir, delta, n, text: dir === 'flat' ? 'Stabil' : `${label} · ${fmtPct(delta)} in ${n} Trainings` };
}

/** Vorbelegung für den Satz-Sheet: heute schon Satz → der letzte von heute; sonst erster Satz der letzten Session; sonst 20×10 */
export function prefillFor(machineId, date = today()) {
  const sets = setsFor(machineId).sort(sortByTs);
  const todays = sets.filter((s) => s.date === date);
  if (todays.length) { const s = todays[todays.length - 1]; return { weight: s.weight, reps: s.reps, source: 'today' }; }
  const all = sessionsOf(machineId);
  const prior = all.filter((se) => se.date < date);
  const pool = prior.length ? prior : all.filter((se) => se.date !== date);
  if (pool.length) { const s = pool[pool.length - 1].sets[0]; return { weight: s.weight, reps: s.reps, source: 'last' }; }
  return { weight: 20, reps: 10, source: 'default' };
}
/** Letzte Session vor `date` (für die Kontextzeile „Letztes Mal (Mo): 80×8 · …“) */
export function lastSessionBefore(machineId, date = today()) {
  const sessions = sessionsOf(machineId).filter((se) => se.date < date);
  return sessions.length ? sessions[sessions.length - 1] : null;
}

// ---------- Dex ----------
export const SORTS = [
  { id: 'recent', label: 'Zuletzt genutzt' },
  { id: 'sessions', label: 'Am häufigsten' },
  { id: 'heaviest', label: 'Am schwersten' },
  { id: 'neglected', label: 'Lange nicht' },
  { id: 'name', label: 'Name' },
];
export function sortMachines(list, sortId) {
  const st = (m) => machineStats(m.id);
  const arr = list.slice();
  const byName = (a, b) => a.name.localeCompare(b.name, 'de');
  switch (sortId) {
    case 'sessions': return arr.sort((a, b) => st(b).sessionCount - st(a).sessionCount || byName(a, b));
    case 'heaviest': return arr.sort((a, b) => ((st(b).bestSet || {}).weight || 0) - ((st(a).bestSet || {}).weight || 0) || byName(a, b));
    case 'neglected': return arr.sort((a, b) => {
      const la = st(a).lastDate, lb = st(b).lastDate;
      if (!la && !lb) return byName(a, b); if (!la) return 1; if (!lb) return -1;
      return la.localeCompare(lb) || byName(a, b);
    });
    case 'name': return arr.sort(byName);
    default: return arr.sort((a, b) => {
      const la = st(a).lastDate || '', lb = st(b).lastDate || '';
      return lb.localeCompare(la) || (b.createdAt || 0) - (a.createdAt || 0);
    });
  }
}
export function filterMachines(list, groupId, query = '') {
  const q = String(query || '').toLowerCase().trim();
  return list.filter((m) => {
    if (groupId && groupId !== 'all' && !groupsOf(m).includes(groupId)) return false;
    if (q && !(m.name.toLowerCase().includes(q) || (m.muscles || []).some((x) => x.toLowerCase().includes(q)) || (m.aliases || []).some((x) => x.toLowerCase().includes(q)))) return false;
    return true;
  });
}

// ---------- Tag / Woche / Monat ----------
/** Automatische Trainingsart aus den Sätzen eines Tages (null = keine Sätze) */
export function inferType(date) {
  let push = 0, pull = 0, legs = 0, cardio = 0, total = 0;
  for (const s of setsOn(date)) {
    const m = getMachine(s.machineId);
    if (!m) continue;
    total++;
    if (m.category === 'Cardio') { cardio++; continue; }
    // jeder Satz zählt je Eimer höchstens einmal (sonst gewinnt eine Maschine mit vielen Muskeln)
    const mus = m.muscles || [];
    if (mus.some((mu) => PUSH_MUSCLES.includes(mu))) push++;
    if (mus.some((mu) => PULL_MUSCLES.includes(mu))) pull++;
    if (mus.some((mu) => LEG_MUSCLES.includes(mu))) legs++;
  }
  if (!total) return null;
  if (cardio === total) return 'cardio';
  const tot = push + pull + legs;
  if (tot === 0) return 'other';
  if (legs / tot >= 0.6) return 'legs';
  if (legs === 0 && push / tot >= 0.7) return 'push';
  if (legs === 0 && pull / tot >= 0.7) return 'pull';
  if (legs === 0) return 'upper';
  return 'full';
}
export const isTrainedDay = (date) => !!(dayOf(date)?.type) || setsOn(date).length > 0;
/** Sätze eines Tages nach Maschine gruppiert, Reihenfolge = letzter Satz zuerst */
export function dayByMachine(date) {
  const groups = new Map();
  for (const s of setsOn(date).sort(sortByTs)) {
    if (!groups.has(s.machineId)) groups.set(s.machineId, { machineId: s.machineId, machine: getMachine(s.machineId), sets: [], volume: 0, lastTs: 0, hasPR: false });
    const g = groups.get(s.machineId);
    g.sets.push(s); g.volume += liftVolume(s); g.lastTs = Math.max(g.lastTs, s.ts || 0);
    if (isPR(s)) g.hasPR = true;
  }
  return Array.from(groups.values()).sort((a, b) => b.lastTs - a.lastTs);
}
/**
 * Zeile je Maschine eines Tages (eine dayByMachine-Gruppe) – EINE Aussage für Heute und das Tag-Sheet: Anzahl + BESTER Satz statt des zufällig letzten
 * („2 Sätze · bester 72,5 × 8“, ein Satz „1 Satz · 70 × 8“; long: „bester 72,5 kg × 8“) mit Volumen rechts; Körpergewicht „3 Sätze · bester 12 Wdh.“ mit allen
 * Wdh. rechts (ein Satz ohne rechten Wert – stünde doppelt da); Cardio (weight = Stufe, reps = Minuten) „1 Satz · Stufe 8“ mit „20 min“ rechts, Stufe 0 entfällt.
 * Bester Satz = schwerster, dann meiste Wdh. (wie sessionsOf). → { meta, right (Text | null), best ({ weight, reps } | null), parts }
 * parts = { count „2 Sätze“, lead 'bester' | '' (ein Satz), value „72,5 × 8“ | „12 Wdh.“ | „Stufe 8“ | '', prValue } – die Bausteine von meta, damit niemand
 * meta wieder zerlegt: prValue = schwerster REKORD-Satz des Tages („172,5 × 8“, Körpergewicht „12 Wdh.“; meist der beste Satz, ein e1RM-Rekord kann leichter
 * sein) oder null (kein Rekord, Cardio). ui.machineMeta baut daraus „2 Sätze · [PR] 172,5 × 8“. Schreibweise kompakt (Zeile mit Satzzahl), long: „kg ד.
 */
export function machineLine(g, { long = false } = {}) {
  const sets = (g && g.sets) || [];
  const one = sets.length === 1;
  const n = `${fmtInt(sets.length)} ${one ? 'Satz' : 'Sätze'}`;
  const reps = (s) => Math.round(Number(s.reps) || 0);
  if (g && g.machine && g.machine.category === 'Cardio') {
    const level = Math.max(0, ...sets.map((s) => Number(s.weight) || 0));
    const min = sets.reduce((a, s) => a + reps(s), 0);
    const value = level > 0 ? `Stufe ${fmtNum(level, 0)}` : '';
    return { meta: value ? `${n} · ${value}` : n, right: min > 0 ? fmtMinutes(min) : null, best: null, parts: { count: n, lead: '', value, prValue: null } };
  }
  let best = null, pr = null;
  for (const s of sets) {
    const w = Number(s.weight) || 0, r = reps(s);
    if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = { weight: w, reps: r };
    if (isPR(s) && (!pr || w > pr.weight || (w === pr.weight && r > pr.reps))) pr = { weight: w, reps: r };
  }
  if (!best) return { meta: n, right: null, best: null, parts: { count: n, lead: '', value: '', prValue: null } };
  const lead = one ? '' : 'bester';
  const show = (x) => (x.weight > 0 ? fmtSet(x.weight, x.reps, long) : `${fmtInt(x.reps)} Wdh.`);
  const value = show(best);
  const parts = { count: n, lead, value, prValue: pr ? show(pr) : null };
  const meta = `${n} · ${lead ? lead + ' ' : ''}${value}`;
  if (best.weight > 0) return { meta, right: g.volume > 0 ? fmtVolume(g.volume) : null, best, parts };
  const total = sets.reduce((a, s) => a + reps(s), 0);
  return { meta, right: !one && total > 0 ? `${fmtInt(total)} Wdh.` : null, best, parts };
}
/**
 * Kopfzeile über den Maschinenzeilen eines Tages (Info-Zeile des Trainings-Heros auf Heute, Kopf der Liste im Tag-Sheet) – nennt nur, was die Zeilen nicht
 * zeigen: „1.700 kg Volumen“, ohne Volumen (nur Körpergewicht/Cardio) „3 Sätze“. rowsShowVolume: die Zeilen zeigen ihr Volumen rechts (Tag-Sheet) → bei
 * EINER Maschine nur „Training“ (keine Zahl doppelt). sum = daySummary(date). Als Text (aria-label, Fließtext); sichtbar in einer Versal-Zeile baut
 * ui.dayMeta denselben Inhalt als Knoten („1.700 KG VOLUMEN“ – die Einheit läuft versal mit, span.sub-unit) – beide über dayMetaParts.
 */
export function dayMeta(sum, opts = {}) {
  const p = dayMetaParts(sum, opts);
  return p.text !== undefined ? p.text : `${p.value} ${p.unit} ${p.tail}`;
}
/**
 * Teile der Kopfzeile (EINE Regel für stats.dayMeta und ui.dayMeta): mit Volumen { value: '1.700', unit: 'kg', tail: 'Volumen' }, sonst { text: '3 Sätze' }
 * bzw. { text: 'Training' }. Ein Tagesvolumen hat überall dieselbe Einheit – format.fmtVolumeParts OHNE Tonnen-Zwang: kg bis 9.999, ab 10 t (VOLUME_T_FROM)
 * in t. Nur Woche und Monat dürfen eine gemeinsame t-Einheit erzwingen (Wochenkachel + Vorwoche); ein Tag übernimmt sie nie („6.220 kg“ neben „13,5 t“).
 */
export function dayMetaParts(sum, { rowsShowVolume = false } = {}) {
  const s = sum || {};
  const sets = Number(s.sets) || 0;
  if (rowsShowVolume && (Number(s.machines) || 0) <= 1) return { text: 'Training' };
  const vol = Number(s.volume) || 0;
  if (vol > 0) { const p = fmtVolumeParts(vol); return { value: p.value, unit: p.unit, tail: 'Volumen' }; }
  return { text: `${fmtInt(sets)} ${sets === 1 ? 'Satz' : 'Sätze'}` };
}
export function daySummary(date) {
  const sets = setsOn(date);
  return { sets: sets.length, machines: new Set(sets.map((s) => s.machineId)).size, volume: sets.reduce((a, s) => a + liftVolume(s), 0) };
}
/** Trainierte Tage in der Woche von `anyDay` */
export function weekTrainedCount(anyDay = today()) {
  return weekDays(anyDay).filter(isTrainedDay).length;
}
export const weekGoal = () => Number(getSettings().weekGoal) || 4;
export const isWeekComplete = (anyDay) => weekTrainedCount(anyDay) >= weekGoal();
/** Tag, an dem das Wochenziel der Woche von `anyDay` erreicht wurde (der weekGoal-te trainierte Tag bis einschließlich anyDay) oder null – EIN Signal je
 *  Woche: an diesem Tag „Wochenziel erreicht“, danach sagen Ring und Serie-Pille es allein (Heute; ersetzt die Kopie weekGoalDay in home.js) */
export function weekGoalDay(anyDay = today()) {
  const goal = weekGoal();
  const trained = weekDays(anyDay).filter((d) => d <= anyDay && isTrainedDay(d));
  return trained.length >= goal ? trained[goal - 1] : null;
}
/** Wochen in Folge (abgeschlossene Wochen; aktuelle zählt nur, wenn schon komplett) */
export function weekStreak() {
  const key = 'streak'; const hit = memoGet(key); if (hit !== undefined) return hit;
  let n = 0;
  let w = startOfWeek(addDays(today(), -7));
  while (n < 1000 && isWeekComplete(w)) { n++; w = addDays(w, -7); }
  if (isWeekComplete(today())) n++;
  memo.set(key, n);
  return n;
}
/** Balken für die letzten n Wochen */
export function weeksBars(n = 12) {
  const goal = weekGoal();
  const cur = startOfWeek(today());
  return lastWeeks(n).map((start) => {
    const count = weekTrainedCount(start);
    return { weekStart: start, week: weekKey(start), count, complete: count >= goal, current: start === cur };
  });
}
export function monthSummary(ym) {
  const dates = trainedDates();
  let trainings = 0; for (const d of dates) if (d.startsWith(ym)) trainings++;
  const sets = state.sets.filter((s) => s.date.startsWith(ym));
  const typeCounts = {};
  for (const d of state.workoutDays) if (d.date.startsWith(ym) && d.type) typeCounts[d.type] = (typeCounts[d.type] || 0) + 1;
  return { trainings, sets: sets.length, volume: sets.reduce((a, s) => a + liftVolume(s), 0), typeCounts };
}
/** Anzahl Trainingstage insgesamt (verschiedene Tage mit ≥ 1 Satz) */
export const totalSessions = () => new Set(state.sets.map((s) => s.date)).size;

// ---------- Körpergewicht ----------
export function avg7(date) {
  const from = addDays(date, -6);
  const vals = state.weights.filter((w) => w.date >= from && w.date <= date).map((w) => w.kg);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
export function weightTrend() {
  const latest = state.weights.length ? state.weights[state.weights.length - 1] : null;
  const t = today();
  const a0 = avg7(t), a7 = avg7(addDays(t, -7)), a30 = avg7(addDays(t, -30));
  return {
    latest, avg7: a0,
    delta7: a0 !== null && a7 !== null ? round1(a0 - a7) : null,
    delta30: a0 !== null && a30 !== null ? round1(a0 - a30) : null,
    count: state.weights.length,
  };
}
/** Gleitender 7-Tage-Schnitt je vorhandenem Eintrag */
export function weightAverageSeries(entries = state.weights, window = 7) {
  return entries.map((w) => {
    const from = addDays(w.date, -(window - 1));
    const vals = entries.filter((x) => x.date >= from && x.date <= w.date).map((x) => x.kg);
    return { date: w.date, kg: round1(vals.reduce((a, b) => a + b, 0) / vals.length) };
  });
}
const GOAL_TOLERANCE_KG = 0.3;   // Zielgewicht „erreicht“ bei |aktuell − Ziel| ≤ 0,3 kg
/**
 * Weg vom ersten Eintrag (START) zum Zielgewicht – EINE Rechnung für die GEWICHT-Kachel auf Heute und die ZIEL-Kachel auf Gewicht (bisher weightEntry.bodyGoal).
 * → { target (kg | null), first, latest, reached, progress } · progress 0..1 = (aktuell − Start) / (Ziel − Start), erreicht = 1;
 * null ohne Ziel, mit weniger als 2 Einträgen oder wenn Start und Ziel zusammenfallen (Abnehmen und Zunehmen gleichermaßen).
 */
export function bodyGoal() {
  const ws = state.weights || [];   // nach Datum aufsteigend
  const target = Number(getSettings().targetKg) || 0;
  const first = ws[0] || null, latest = ws[ws.length - 1] || null;
  const reached = !!(target > 0 && latest && Math.abs(latest.kg - target) <= GOAL_TOLERANCE_KG);
  const span = first ? target - first.kg : 0;
  const progress = target > 0 && ws.length >= 2 && Math.abs(span) >= 0.1 ? (reached ? 1 : clamp((latest.kg - first.kg) / span, 0, 1)) : null;
  return { target: target > 0 ? target : null, first, latest, reached, progress };
}

// ---------- Ziel-Zustand: EINE Regel für Kacheln, Balken und Unterzeilen (Heute, Essen, Sheets) ----------
/**
 * goalState(value, goal, kind) → 'open' | 'reached' | 'over' – wann eine Zahl „erreicht“ ist (Limette + ✓) und wann „drüber“ (voller Balken neutral, kein ✓,
 * Unterzeile „+90 kcal über“ – zu viel gegessen ist kein Erfolg, aber auch nichts Rotes):
 * 'kcal' → erreicht im Korridor 95–105 % des Ziels, darüber 'over' · 'protein' / 'min' (Mindestziel) → erreicht ab 100 %, nie 'over' ·
 * 'carbs' / 'fat' / 'max' (Obergrenzen) → bis 100 % 'open', darüber 'over' (nie 'reached'). Ohne Ziel (≤ 0) immer 'open'. Verglichen wird, was angezeigt wird
 * (Tagessummen aus daySums, nicht die ungerundeten Werte).
 */
export const GOAL_KCAL_BAND = 0.05;
export function goalState(value, goal, kind = 'min') {
  const v = Number(value) || 0, g = Number(goal) || 0;
  if (g <= 0) return 'open';
  const r = v / g;
  if (kind === 'kcal') return r > 1 + GOAL_KCAL_BAND ? 'over' : r >= 1 - GOAL_KCAL_BAND ? 'reached' : 'open';
  if (kind === 'carbs' || kind === 'fat' || kind === 'max') return r > 1 ? 'over' : 'open';
  return r >= 1 ? 'reached' : 'open';
}

// ---------- Ernährung ----------
/** Tagessummen aus den ANGEZEIGTEN Eintragswerten (format.sumShown-Regel: kcal ganzzahlig, Makros roundMacro je Eintrag) – Hero, Heute-Kacheln,
 *  Tag-Sheet und „Noch x g Protein“ ergeben so dieselbe Zahl wie die Summe der Zeilen. */
export function daySums(date) {
  const out = { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 };
  for (const e of state.foodEntries) {
    if (e.date !== date) continue;
    out.kcal += Math.round(Number(e.kcal) || 0); out.protein += roundMacro(e.protein); out.carbs += roundMacro(e.carbs); out.fat += roundMacro(e.fat); out.count++;
  }
  out.protein = round1(out.protein); out.carbs = round1(out.carbs); out.fat = round1(out.fat);
  return out;
}
/** Zuletzt-Chips: Einträge nach Zeit, je Lebensmittel einmal, Favoriten zuerst */
export function recentFoods(limit = 10) {
  const seen = new Set(); const out = [];
  const entries = state.foodEntries.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  for (const e of entries) {
    const key = e.foodId ? 'f:' + e.foodId : 'n:' + (e.name || '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const food = e.foodId ? state.foods.find((f) => f.id === e.foodId) : null;
    out.push({ key, foodId: e.foodId || null, food, name: e.name, brand: e.brand || (food && food.brand) || '', grams: e.grams, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, favorite: !!(food && food.favorite), lastTs: e.ts,
      entryId: e.id || null, source: e.source || null, itemCount: Array.isArray(e.items) ? e.items.length : 0, photoThumb: e.photoThumb || null });   // Quelle für readdRecent (Mahlzeit = ganze Kopie); Foto für format.recentLabel
    if (out.length >= limit * 3) break;
  }
  out.sort((a, b) => (b.favorite - a.favorite) || (b.lastTs - a.lastTs));
  return out.slice(0, limit);
}

// ---------- Profil / Abzeichen ----------
export function totals() {
  let volume = 0, prs = 0;
  for (const s of state.sets) { volume += liftVolume(s); if (isPR(s)) prs++; }
  const xp = state.machines.reduce((a, m) => a + machineStats(m.id).xp, 0);
  return { machines: state.machines.length, sets: state.sets.length, volume, trainedDays: trainedDates().size, streak: weekStreak(), prs, xp, level: levelFromXP(xp, 500) };
}
export const BADGES = [
  { id: 'm1', label: 'Erste Maschine', kind: 'machines', n: 1 },
  { id: 'm10', label: '10 Maschinen', kind: 'machines', n: 10 },
  { id: 'm25', label: '25 Maschinen', kind: 'machines', n: 25 },
  { id: 's100', label: '100 Sätze', kind: 'sets', n: 100 },
  { id: 's1000', label: '1.000 Sätze', kind: 'sets', n: 1000 },
  { id: 'v10', label: '10 t bewegt', kind: 'volume', n: 10000 },
  { id: 'v100', label: '100 t bewegt', kind: 'volume', n: 100000 },
  { id: 'v1000', label: '1.000 t bewegt', kind: 'volume', n: 1000000 },
  { id: 'w4', label: '4 Wochen Serie', kind: 'streak', n: 4 },
  { id: 'w12', label: '12 Wochen Serie', kind: 'streak', n: 12 },
  { id: 'groups', label: 'Alle Muskelgruppen', kind: 'groups', n: 6 },
  { id: 'pr1', label: 'Erster Rekord', kind: 'pr', n: 1 },
];
export function badges() {
  const key = 'badges'; const hit = memoGet(key); if (hit !== undefined) return hit;
  const sets = state.sets.slice().sort(sortByTs);
  const machines = state.machines.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const t = totals();
  const out = BADGES.map((b) => {
    let unlocked = false, date = null, progress = '';
    if (b.kind === 'machines') { unlocked = machines.length >= b.n; date = unlocked ? dateOfTs(machines[b.n - 1].createdAt) : null; progress = `${b.n} Maschinen · noch ${Math.max(0, b.n - machines.length)}`; }
    if (b.kind === 'sets') { unlocked = sets.length >= b.n; date = unlocked ? sets[b.n - 1].date : null; progress = `${b.n} Sätze · noch ${Math.max(0, b.n - sets.length)}`; }
    if (b.kind === 'volume') { let acc = 0; for (const s of sets) { acc += liftVolume(s); if (acc >= b.n) { unlocked = true; date = s.date; break; } } progress = `noch ${Math.max(0, Math.round((b.n - t.volume) / 1000))} t`; }
    if (b.kind === 'streak') { unlocked = t.streak >= b.n || maxStreakEver() >= b.n; progress = `${b.n} Wochen · aktuell ${t.streak}`; }
    if (b.kind === 'groups') {
      const have = new Set(); let last = null;
      for (const m of machines) for (const g of groupsOf(m)) if (g !== 'cardio' && !have.has(g)) { have.add(g); last = m.createdAt; }
      unlocked = have.size >= 6; date = unlocked ? dateOfTs(last) : null; progress = `${have.size} von 6 Gruppen`;
    }
    if (b.kind === 'pr') { const first = sets.find((s) => isPR(s)); unlocked = !!first; date = first ? first.date : null; progress = 'noch kein Rekord'; }
    return { ...b, unlocked, date, progress };
  });
  memo.set(key, out);
  return out;
}
function dateOfTs(ts) { if (!ts) return null; const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function maxStreakEver() {
  if (!state.sets.length && !state.workoutDays.length) return 0;
  const first = [...state.sets.map((s) => s.date), ...state.workoutDays.map((d) => d.date)].sort()[0];
  let w = startOfWeek(first); const end = startOfWeek(today());
  let best = 0, cur = 0;
  while (w <= end) { if (isWeekComplete(w)) { cur++; best = Math.max(best, cur); } else cur = 0; w = addDays(w, 7); }
  return best;
}
export const unlockedBadgeIds = () => new Set(badges().filter((b) => b.unlocked).map((b) => b.id));
export { MUSCLE_GROUPS };
