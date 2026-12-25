// GymDex – Auswertungen für Heute/Dex/Essen/Gewicht/Kalender: Trainings-Vorschlag, Progression, Gewichts-Prognose,
// Monats-Kacheln, Wochen-Insight, Protein-Hinweis. Reine Funktionen über store.state + stats.js, memoisiert, kein DOM.
// `today` ('YYYY-MM-DD') und `now` (Date) sind immer injizierbar – alles läuft in Node (tools/test-core.mjs).

import { state, on, setsOn, dayOf, machine as getMachine, getSettings, trainedDates, todayStr, localDateStr } from './store.js';
import { machineStats, isPR, e1RM, setVolume, setXP, inferType, prefillFor, lastSessionBefore, isWeekComplete, weekStreak, weekTrainedCount, weekGoal, monthSummary, avg7, daySums } from './stats.js';
import { MUSCLE_GROUPS, groupsOf, groupOfMuscle, LIMITS } from './constants.js';
import { addDays, diffDays, weekDays } from './dates.js';
import { round1, clamp, fmtKg, fmtKgDelta, fmtInt, truncate } from './format.js';

const memo = new Map();
on('change', (e) => { if (['sets', 'machines', 'workoutDays', 'weights', 'foodEntries', 'foods', 'settings', 'all'].includes(e.store)) memo.clear(); });
function memoed(key, fn) { if (memo.has(key)) return memo.get(key); const v = fn(); memo.set(key, v); return v; }

const byTs = (a, b) => (a.ts || 0) - (b.ts || 0);
const isCardio = (m) => !!m && m.category === 'Cardio';

// ---------- Trainings-Vorschlag ----------
/** Muskelgruppen je Trainingsart (Insight-Regel 3 unterdrückt Gruppen, die der Vorschlag nennt). */
export const TYPE_GROUPS = {
  push: ['chest', 'shoulders', 'arms'], pull: ['back', 'arms'], legs: ['legs'],
  upper: ['chest', 'back', 'shoulders', 'arms'], full: ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'],
};
const PPL_NEXT = { push: 'pull', pull: 'legs', legs: 'push' };

/** Trainierte Tage vor `today` mit Tagesart (Kalender-Typ, sonst automatisch); cardio/other zählen nicht. Aufsteigend. */
function typeHistory(today) {
  const out = [];
  for (const date of trainedDates()) {
    if (date >= today) continue;
    const type = (dayOf(date) || {}).type || inferType(date);
    if (type && type !== 'cardio' && type !== 'other') out.push({ date, type });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** Bis zu 3 Maschinen eines Trainingstags (meiste Sätze zuerst, ohne Cardio) mit Vorbelegung wie im Satz-Sheet. */
function sessionMachines(date, today) {
  if (!date) return [];
  const count = new Map();   // Einfüge-Reihenfolge = erster Satz zuerst (Gleichstand)
  for (const s of setsOn(date).sort(byTs)) count.set(s.machineId, (count.get(s.machineId) || 0) + 1);
  return Array.from(count, ([id, n]) => ({ m: getMachine(id), n })).filter((x) => x.m && !isCardio(x.m))
    .sort((a, b) => b.n - a.n).slice(0, 3)
    .map(({ m }) => { const p = prefillFor(m.id, today); return { id: m.id, name: m.name, weight: p.weight, reps: p.reps }; });
}
/** Am längsten nicht trainierter Kandidat (nie trainiert zuerst). */
function leastRecent(candidates, hist) {
  const lastDate = (t) => { let d = ''; for (const h of hist) if (h.type === t) d = h.date; return d; };
  return candidates.slice().sort((a, b) => lastDate(a).localeCompare(lastDate(b)))[0];
}
/**
 * Vorschlag für heute (nur Hinweis, nie automatisch gesetzt):
 * { type, lastType, lastDate, reason:'pattern'|'rotation'|'always', machines:[{id,name,weight,reps}] } | null.
 * null wenn heute schon trainiert (Sätze oder Tagesart) oder keine Historie. Nur Ganzkörper in der Historie → 'always'.
 * Muster: Nachfolger des letzten Typs in den letzten 8 Wochen (≥ 2 Übergänge → häufigster); sonst Rotation
 * (Historie mit upper → upper ↔ legs, sonst push → pull → legs → push).
 */
export function suggestNextType(today = todayStr()) {
  return memoed('sug:' + today, () => {
    if (setsOn(today).length || (dayOf(today) || {}).type) return null;
    const hist = typeHistory(today);
    if (!hist.length) return null;
    const last = hist[hist.length - 1];
    const types = new Set(hist.map((h) => h.type));
    let type = null, reason = 'rotation';
    if (types.size === 1 && types.has('full')) { type = 'full'; reason = 'always'; }
    else {
      const recent = hist.filter((h) => h.date >= addDays(today, -56));
      const next = new Map(); let total = 0;
      for (let i = 1; i < recent.length; i++) {
        if (recent[i - 1].type !== last.type) continue;
        total++; const c = next.get(recent[i].type) || { n: 0, at: 0 }; c.n++; c.at = i; next.set(recent[i].type, c);
      }
      if (total >= 2) {
        let best = null;   // häufigster Nachfolger, Gleichstand → der jüngere
        for (const [t, c] of next) if (!best || c.n > best.n || (c.n === best.n && c.at > best.at)) { best = c; type = t; }
        reason = 'pattern';
      } else if (types.has('upper')) type = last.type === 'upper' ? 'legs' : 'upper';
      else type = PPL_NEXT[last.type] || leastRecent(['push', 'pull', 'legs'], hist);
    }
    const lastOfType = hist.filter((h) => h.type === type && setsOn(h.date).length).pop();
    return { type, lastType: last.type, lastDate: last.date, reason, machines: sessionMachines(lastOfType ? lastOfType.date : null, today) };
  });
}

// ---------- Progressions-Chip ----------
const gt = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
/** Bester Satz einer Session: höchstes e1RM; ohne e1RM (Körpergewicht, > 10 Wdh.) höchstes Gewicht×Wdh., dann mehr Wdh. */
function bestOfSession(se) {
  let best = null, bk = null;
  for (const s of se.sets) {
    const e = e1RM(s);
    const k = [e !== null ? 1 : 0, e !== null ? e : setVolume(s), Number(s.reps) || 0, s.ts || 0];
    if (!best || gt(k, bk)) { best = s; bk = k; }
  }
  return best;
}
/** Ein Satz der Maschine am Tag `date` erreicht oder übertrifft den Vorschlag (Gewicht ≥ und Wdh. ≥) */
const reachedOn = (machineId, date, next) => setsOn(date).some((s) => s.machineId === machineId && (Number(s.weight) || 0) >= next.weight && (Number(s.reps) || 0) >= next.reps);
/**
 * { same:{weight,reps}, next:{weight,reps}, reached } | null (keine frühere Session, Cardio oder unbekannte Maschine).
 * next = Gewicht auf den Schritt gerundet + Schritt (machine.stepKg ?? settings.stepKg ?? 2,5), Deckel 500 → gleiche Last und +1 Wdh.;
 * Körpergewicht (0) → +1 Wdh. (max. 100). reached = am Tag `date` schon geschafft (ein Satz ≥ next) → „✓ 82,5 × 8 geschafft“ statt „↑“;
 * der nächste Schritt gilt erst fürs nächste Training (gerechnet wird bewusst nur mit der Einheit davor).
 */
export function progressionFor(machineId, date = todayStr()) {
  return memoed(`prog:${machineId}:${date}`, () => {
    const m = getMachine(machineId);
    if (!m || isCardio(m)) return null;
    const se = lastSessionBefore(machineId, date);
    if (!se) return null;
    const b = bestOfSession(se);
    const same = { weight: Number(b.weight) || 0, reps: Number(b.reps) || 1 };
    const moreReps = Math.min(same.reps + 1, LIMITS.reps.max);
    let next;
    if (same.weight <= 0) next = { weight: 0, reps: moreReps };
    else {
      const step = Number(m.stepKg) || Number(getSettings().stepKg) || 2.5;
      const up = Math.min(round1(Math.round(same.weight / step) * step + step), LIMITS.weight.max);
      next = up > same.weight ? { weight: up, reps: same.reps } : { weight: same.weight, reps: moreReps };
    }
    return { same, next, reached: reachedOn(machineId, date, next) };
  });
}

// ---------- Gewichts-Prognose ----------
/** Tagesmittel der Gewichte in [from, to], aufsteigend */
function dailyMeans(from, to) {
  const byDate = new Map();
  for (const w of state.weights) {
    if (w.date < from || w.date > to) continue;
    const a = byDate.get(w.date) || { sum: 0, n: 0 }; a.sum += Number(w.kg) || 0; a.n++; byDate.set(w.date, a);
  }
  return Array.from(byDate, ([date, a]) => ({ date, kg: a.sum / a.n })).sort((a, b) => a.date.localeCompare(b.date));
}
/** Steigung (kg/Tag) per kleinster Quadrate, x = Tage seit dem ersten Punkt */
function slopePerDay(pts) {
  const n = pts.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of pts) { const x = diffDays(pts[0].date, p.date); sx += x; sy += p.kg; sxx += x * x; sxy += x * p.kg; }
  const den = n * sxx - sx * sx;
  return den ? (n * sxy - sx * sy) / den : 0;
}
/**
 * { perWeek, perDay, n, spanDays, startDate, startKg, targetKg, weeksToGoal, reachDate, text } | null.
 * Regression über die Tagesmittel der letzten 28 Tage (n ≥ 6, Spanne ≥ 14 Tage), sonst 14 Tage (n ≥ 5), sonst null.
 * Start = 7-Tage-Mittel am letzten Eintragstag. Prognose nur mit Ziel, |perWeek| ≥ 0,1, Trend Richtung Ziel und ≤ 52 Wochen.
 */
export function weightForecast(today = todayStr()) {
  return memoed('wf:' + today, () => {
    let pts = dailyMeans(addDays(today, -27), today);
    const span = (p) => (p.length ? diffDays(p[0].date, p[p.length - 1].date) : 0);
    if (pts.length < 6 || span(pts) < 14) {
      pts = dailyMeans(addDays(today, -13), today);
      if (pts.length < 5) return null;
    }
    const perDay = slopePerDay(pts);
    const perWeek = round1(7 * perDay) || 0;   // -0 → 0
    const startDate = pts[pts.length - 1].date;
    const startKg = round1(avg7(startDate));
    const targetKg = Number(getSettings().targetKg) || null;
    let weeksToGoal = null, reachDate = null;
    if (targetKg && Math.abs(perWeek) >= 0.1) {
      const w = (targetKg - startKg) / perWeek;   // > 0 ⇔ Trend zeigt Richtung Ziel
      if (w > 0 && w <= 52) { weeksToGoal = Math.max(1, Math.round(w)); reachDate = addDays(startDate, Math.round(w * 7)); }
    }
    const text = weeksToGoal !== null ? `Ziel ${fmtKg(targetKg)} voraussichtlich in ${weeksToGoal} ${weeksToGoal === 1 ? 'Woche' : 'Wochen'}`
      : Math.abs(perWeek) >= 0.1 ? `Trend ${fmtKgDelta(perWeek)}/Woche`
        : 'Stabil · ±0,0 kg/Woche';   // perWeek ist hier 0 (fmtKgDelta würde „±0 kg“ liefern)
    return { perWeek, perDay: Math.round(perDay * 1000) / 1000, n: pts.length, spanDays: span(pts), startDate, startKg, targetKg, weeksToGoal, reachDate, text };
  });
}

// ---------- Kalender-Kacheln ----------
/**
 * { trainings, sets, volume, avgVolume, prs, lastPrMachine, machines } für 'YYYY-MM'.
 * trainings = Tage mit Sätzen oder Tagesart, avgVolume = Volumen je Training (ganzzahlig, 0 ohne Trainings),
 * prs = Rekord-Sätze des Monats, lastPrMachine = Name der Maschine des jüngsten Rekords, machines = verschiedene Maschinen.
 */
export function monthStats(ym) {
  return memoed('ms:' + ym, () => {
    const base = monthSummary(ym);
    const sets = state.sets.filter((s) => (s.date || '').startsWith(ym));
    let prs = 0, lastPr = null;
    for (const s of sets) {
      if (!isPR(s)) continue;
      prs++;
      if (!lastPr || s.date > lastPr.date || (s.date === lastPr.date && (s.ts || 0) >= (lastPr.ts || 0))) lastPr = s;
    }
    const m = lastPr ? getMachine(lastPr.machineId) : null;
    return {
      trainings: base.trainings, sets: base.sets, volume: base.volume,
      avgVolume: base.trainings ? Math.round(base.volume / base.trainings) : 0,
      prs, lastPrMachine: m ? m.name : null, machines: new Set(sets.map((s) => s.machineId)).size,
    };
  });
}

// ---------- Muskelgruppen ----------
/** Sätze je Gruppe für Tage in [from, to] – ein Satz zählt je Gruppe seiner Maschine genau einmal (groupsOf). */
function groupSetsBetween(from, to) {
  const out = Object.fromEntries(MUSCLE_GROUPS.map((g) => [g.id, 0]));
  for (const s of state.sets) {
    if (s.date < from || s.date > to) continue;
    for (const g of groupsOf(getMachine(s.machineId))) if (g in out) out[g]++;
  }
  return out;
}
/** { [groupId]: Sätze dieser Woche } für alle MUSCLE_GROUPS (Cardio über die Kategorie, Dex-Chip-Zähler). */
export function weekGroupSets(today = todayStr()) {
  return memoed('wgs:' + today, () => { const days = weekDays(today); return groupSetsBetween(days[0], days[6]); });
}
/** Hauptgruppe einer Maschine: meiste Muskeln, Gleichstand → zuerst genannte Gruppe (muscles[0]); Cardio über Kategorie; ohne Muskeln null. */
export function mainGroup(m) {
  if (!m) return null;
  if (isCardio(m)) return 'cardio';
  const count = new Map();   // Einfüge-Reihenfolge = Reihenfolge in muscles[]
  for (const mu of m.muscles || []) { const g = groupOfMuscle(mu); if (g) count.set(g, (count.get(g) || 0) + 1); }
  let best = null;
  for (const [g, n] of count) if (!best || n > best.n) best = { g, n };
  return best ? best.g : null;
}

// ---------- Serie + Wochenziel: EIN Wortlaut je Zustand (Heute: Insight-Karte, Serie-Pille, Wochen-Kachel · Kalender: Wochenziel-Karte, Wochenkästchen) ----------
/** Wochenziel erreicht – Insight-Karte, Haken am Wochenkästchen, aria-labels */
export const WEEK_GOAL_REACHED = 'Wochenziel erreicht';
/** Serie als Wortlaut: streakText(3) → „3 Wochen in Folge“; unter 2 Wochen null (eine Woche ist noch keine Serie) */
export function streakText(n) {
  const k = Math.floor(Number(n) || 0);
  return k >= 2 ? `${fmtInt(k)} Wochen in Folge` : null;
}
/** Wochenziel als Wortlaut: erreicht (done ≥ goal > 0) → WEEK_GOAL_REACHED, sonst „3 von 4 Tagen“ (goal 1 → „0 von 1 Tag“) */
export function weekGoalText(done, goal) {
  const d = Math.max(0, Math.floor(Number(done) || 0)), g = Math.max(0, Math.floor(Number(goal) || 0));
  if (g > 0 && d >= g) return WEEK_GOAL_REACHED;
  return `${fmtInt(d)} von ${fmtInt(g)} ${g === 1 ? 'Tag' : 'Tagen'}`;
}

// ---------- Wochen-Insight ----------
/**
 * Eine ehrliche Zeile für Heute: { rule, text, href, group } | null (leere DB). Regeln in Reihenfolge:
 * 1 Rekord heute (href /dex/:id) · 2 Wochenziel erreicht (· n Wochen in Folge ab 2; /kalender) ·
 * 3 Gruppe ohne Satz diese Woche, aber mit Satz in 28 Tagen (group = Gruppen-ID, /dex; nicht wenn der Vorschlag sie nennt) ·
 * 4 Stand der Woche (/kalender).
 */
export function weekInsight(today = todayStr()) {
  return memoed('wi:' + today, () => {
    if (!state.sets.length && !state.workoutDays.some((d) => d.type)) return null;
    const pr = setsOn(today).filter(isPR).sort(byTs).pop();
    if (pr) {
      const m = getMachine(pr.machineId);
      // Körpergewicht/Cardio ohne Stufe (Gewicht 0 – Wdh.-Rekord, stats.machineStats) nennt die Wdh. bzw. Minuten statt „0 kg“
      const value = Number(pr.weight) > 0 ? fmtKg(pr.weight) : `${fmtInt(pr.reps)} ${isCardio(m) ? 'min' : 'Wdh.'}`;
      return { rule: 1, text: `Rekord heute: ${truncate(m ? m.name : 'Maschine', 20)} ${value}`, href: '/dex/' + pr.machineId, group: null };
    }
    if (isWeekComplete(today)) {
      const streak = streakText(weekStreak());
      return { rule: 2, text: streak ? `${WEEK_GOAL_REACHED} · ${streak}` : WEEK_GOAL_REACHED, href: '/kalender', group: null };
    }
    const week = weekGroupSets(today), month = groupSetsBetween(addDays(today, -27), today);
    const sug = suggestNextType(today); const covered = sug ? TYPE_GROUPS[sug.type] || [] : [];
    const g = MUSCLE_GROUPS.filter((x) => x.id !== 'cardio' && !week[x.id] && month[x.id] > 0 && !covered.includes(x.id))
      .sort((a, b) => month[b.id] - month[a.id])[0];   // die meistgenutzte fehlende Gruppe zuerst
    if (g) return { rule: 3, text: 'Diese Woche noch nicht: ' + g.label, href: '/dex', group: g.id };
    const n = weekTrainedCount(today), goal = weekGoal();
    return { rule: 4, text: goal - n === 1 ? `${n} von ${goal} Trainings – eins fehlt noch` : `${n} von ${goal} diese Woche`, href: '/kalender', group: null };
  });
}

// ---------- Protein-Hinweis ----------
/**
 * { remaining, food, grams, protein } | null (kein Ziel, < 10 g offen, oder ab 22 Uhr wenn `date` der Tag von `now` ist).
 * remaining = Ziel − angezeigte Tagessumme (stats.daySums rechnet mit den gerundeten Zeilenwerten) – „Noch 62 g“ passt zu Hero und Kacheln.
 * Kandidaten: 10–95 g Protein/100 g; Rang: Häufigkeit in den Einträgen der letzten 30 Tage, dann zuletzt benutzt.
 * grams = Rest/p100·100 auf 10 g gerundet, 50–400 g. Ohne Kandidaten food/grams/protein = null.
 */
export function proteinHint(date = todayStr(), now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const late = date === localDateStr(d) && d.getHours() >= 22;
  return memoed(`ph:${date}:${late ? 1 : 0}`, () => {
    const goal = Number((getSettings().goals || {}).protein) || 0;
    if (!goal || late) return null;
    const remaining = round1(goal - daySums(date).protein);
    if (remaining < 10) return null;
    const from = addDays(date, -29); const freq = new Map();
    for (const e of state.foodEntries) if (e.foodId && e.date >= from && e.date <= date) freq.set(e.foodId, (freq.get(e.foodId) || 0) + 1);
    const p100 = (f) => Number((f.per100 || {}).protein) || 0;
    const food = state.foods.filter((f) => p100(f) >= 10 && p100(f) <= 95)
      .sort((a, b) => (freq.get(b.id) || 0) - (freq.get(a.id) || 0) || (b.lastUsed || 0) - (a.lastUsed || 0) || (b.uses || 0) - (a.uses || 0) || String(a.name).localeCompare(String(b.name), 'de'))[0] || null;
    if (!food) return { remaining, food: null, grams: null, protein: null };
    const grams = clamp(Math.round((remaining / p100(food)) * 100 / 10) * 10, 50, 400);
    return { remaining, food, grams, protein: round1((p100(food) * grams) / 100) };
  });
}

// ---------- Level ----------
const ETA_MIN_SESSIONS = 3;   // darunter ist der Schnitt Rauschen – keine Prognose
/**
 * { level, xpMissing, sessionsEta } | null (Maschine fehlt). sessionsEta = ⌈fehlende XP / Ø XP der letzten 5 ABGESCHLOSSENEN Sessions⌉ (vor `today`):
 * die laufende Einheit von heute steckt schon in den XP (xpMissing), drückt aber nicht den Schnitt. null unter 3 abgeschlossenen Sessions.
 */
export function levelEta(machineId, today = todayStr()) {
  return memoed(`eta:${machineId}:${today}`, () => {
    if (!getMachine(machineId)) return null;
    const st = machineStats(machineId);
    const xpMissing = Math.max(1, st.level.next - st.xp);
    const done = st.sessions.filter((se) => se.date < today);
    if (done.length < ETA_MIN_SESSIONS) return { level: st.level.level, xpMissing, sessionsEta: null };
    const last = done.slice(-5);
    const avg = last.reduce((a, se) => a + se.sets.reduce((b, s) => b + setXP(s), 0), 0) / last.length;
    return { level: st.level.level, xpMissing, sessionsEta: avg > 0 ? Math.ceil(xpMissing / avg) : null };
  });
}
