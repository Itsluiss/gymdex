// Kern-Logik ohne Browser prüfen: node tools/test-core.mjs
import { state } from '../js/core/store.js';
import * as store from '../js/core/store.js';
import { e1RM, machineStats, inferType, weekStreak, weekTrainedCount, badges, prefillFor, recentFoods, daySums, weightTrend, levelFromXP, sortMachines, totals, weeksBars } from '../js/core/stats.js';
import { logSet, undoLogSet, deleteSet, setDayType, syncDayType } from '../js/core/workout.js';
import { addEntry, saveFood, suggestGoals, readdRecent, addMealEntry } from '../js/core/nutrition.js';
import { weekKey, addDays, startOfWeek, monthGrid, fmtDay, fmtRel, today, weekDays, diffDays } from '../js/core/dates.js';
import { fmtKg, fmtVolume, fmtSet, fmtPct, fmtInt, parseNum, compactSets } from '../js/core/format.js';
import { nameNorm, autoMeal, VERSION } from '../js/core/constants.js';
import { normalizeProduct, macrosFor } from '../js/core/off.js';
// Blöcke insights/workout/stats/store (append-only, siehe unten)
import { suggestNextType, progressionFor, weightForecast, monthStats, weekInsight, proteinHint, weekGroupSets, mainGroup, levelEta } from '../js/core/insights.js';
import { restRemaining, restRestorable, createMachine } from '../js/core/workout.js';
import { sessionMinutes, daySummary, dayByMachine, monthSummary, liftVolume } from '../js/core/stats.js';
import { DEFAULT_SETTINGS } from '../js/core/store.js';
import { parseDay } from '../js/core/dates.js';
import { round1 } from '../js/core/format.js';

let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fails++; console.log('FAIL', msg, '→', JSON.stringify(a), 'erwartet', JSON.stringify(b)); } else console.log('ok  ', msg); };
const approx = (a, b, msg, tol = 0.01) => { const ok = Math.abs(a - b) <= tol; if (!ok) { fails++; console.log('FAIL', msg, '→', a, 'erwartet', b); } else console.log('ok  ', msg); };

state.persistError = 'test'; // kein IndexedDB in Node
state.ready = true;

// ---- Datum / Format ----
eq(weekKey('2026-12-28'), '2026-W53', 'ISO-Woche 28.12.2026');
eq(weekKey('2027-01-03'), '2026-W53', 'ISO-Woche 3.1.2027');
eq(weekKey('2027-01-04'), '2027-W01', 'ISO-Woche 4.1.2027');
eq(startOfWeek('2026-12-23'), '2026-12-21', 'Montag der Woche');
eq(weekDays('2026-12-23')[6], '2026-12-27', 'Sonntag der Woche');
eq(monthGrid(2026, 11).length, 35, 'Dezember 2026 = 5 Zeilen');
eq(monthGrid(2026, 11)[1], '2026-12-01', 'Dezember beginnt Dienstag → 1 Leerzelle');
eq(fmtDay('2026-12-23'), 'Mi, 23. Dez.', 'fmtDay');
eq(fmtDay('2025-12-23'), 'Di, 23. Dez. 2025', 'fmtDay Vorjahr');
eq(fmtRel(addDays(today(), -1)), 'gestern', 'fmtRel gestern');
eq(fmtRel(addDays(today(), -21)), 'vor 3 Wochen', 'fmtRel Wochen');
eq(diffDays('2026-12-01', '2026-12-23'), 22, 'diffDays');
eq(fmtKg(82.45), '82,5 kg', 'fmtKg');
eq(fmtVolume(18200), '18,2 t', 'fmtVolume t');
eq(fmtVolume(7450), '7.450 kg', 'fmtVolume kg');
eq(fmtSet(80, 10), `80${String.fromCharCode(0x202f)}×${String.fromCharCode(0x202f)}10`, 'fmtSet kurz (schmale geschützte Leerzeichen um ×)');
eq(fmtSet(0, 12, true), 'Körpergewicht × 12', 'fmtSet KG');
eq(fmtSet(0, 12), '12 Wdh.', 'fmtSet KG kurz: „12 Wdh.“ statt „– × 12“');
eq(compactSets('Gespeichert · Körpergewicht × 12'), 'Gespeichert · 12 Wdh.', 'compactSets Körpergewicht');
eq(compactSets('Geändert · 70 kg × 8 · auf Mi'), `Geändert · 70${String.fromCharCode(0x202f)}×${String.fromCharCode(0x202f)}8 · auf Mi`, 'compactSets kg');
eq(fmtPct(0.042), '+4 %', 'fmtPct');
eq(fmtInt(12400), '12.400', 'fmtInt');
eq(parseNum('82,5'), 82.5, 'parseNum Komma');
eq(nameNorm('  Brust-Presse  Groß '), 'brust-presse gross', 'nameNorm');
eq(autoMeal(new Date(2026, 0, 1, 10, 59)), 'breakfast', 'autoMeal 10:59');
eq(autoMeal(new Date(2026, 0, 1, 0, 40)), 'snack', 'autoMeal 00:40 = Spätsnack');
eq(autoMeal(new Date(2026, 0, 1, 4, 0)), 'breakfast', 'autoMeal 04:00');
eq(autoMeal(new Date(2026, 0, 1, 14, 30)), 'snack', 'autoMeal 14:30');
eq(autoMeal(new Date(2026, 0, 1, 20, 0)), 'dinner', 'autoMeal 20:00');

// ---- e1RM / Level ----
approx(e1RM({ weight: 100, reps: 5 }), 116.67, 'Epley 100×5');
eq(e1RM({ weight: 100, reps: 12 }), null, 'Epley > 10 Wdh. = null');
eq(levelFromXP(1600).level, 5, 'Level 5 bei 1600 XP');
eq(levelFromXP(99).level, 1, 'Level 1 bei 99 XP');
eq(levelFromXP(100).level, 2, 'Level 2 bei 100 XP');
approx(levelFromXP(2900).progress, (2900 - 2500) / (3600 - 2500), 'Fortschritt Level 6');

// ---- Sätze, PR, Tagesart ----
const d0 = addDays(today(), -14), d1 = addDays(today(), -7), d2 = today();
const r1 = logSet({ newMachine: { name: 'Brustpresse', muscles: ['Brust', 'Trizeps'], category: 'Maschine' }, date: d0, weight: 80, reps: 8 });
eq(r1.createdMachine, true, 'Maschine angelegt');
eq(r1.isPR, false, 'erste Session = kein PR');
const m = r1.machine;
logSet({ machineId: m.id, date: d0, weight: 80, reps: 8 });
eq(store.dayOf(d0).type, 'push', 'Tagesart auto = push');
logSet({ machineId: m.id, date: d1, weight: 82.5, reps: 8 });
const r3 = logSet({ machineId: m.id, date: d1, weight: 85, reps: 6 });
eq(r3.isPR, true, 'PR bei 85 kg');
const st = machineStats(m.id);
eq(st.sessionCount, 2, 'Sessions');
eq(st.bestSet.weight, 85, 'Rekord 85');
approx(st.e1RM, 104.5, 'bestes e1RM 82,5×8 ≈ 104,5', 0.1);
eq(prefillFor(m.id, d2), { weight: 82.5, reps: 8, source: 'last' }, 'Vorbelegung = erster Satz der letzten Session');
const r4 = logSet({ machineId: m.id, date: d2, weight: 85, reps: 7 });
eq(r4.isPR, true, 'PR per e1RM (85×7 > 85×6)');
eq(prefillFor(m.id, d2), { weight: 85, reps: 7, source: 'today' }, 'Vorbelegung heute');
const beinpresse = logSet({ newMachine: { name: 'Beinpresse', muscles: ['Quadrizeps', 'Gesäß', 'Beinbeuger'], category: 'Maschine' }, date: d2, weight: 150, reps: 10 });
eq(inferType(d2), 'full', 'push+legs = Ganzkörper');
logSet({ machineId: beinpresse.machine.id, date: d2, weight: 150, reps: 10 });
logSet({ machineId: beinpresse.machine.id, date: d2, weight: 150, reps: 10 });
eq(inferType(d2), 'legs', '3× Beine vs 1× Push = Beine (≥60 %)');
eq(store.dayOf(d2).type, 'legs', 'Tagesart nachgezogen');
const prev = setDayType(d2, 'push');
eq(store.dayOf(d2).typeSource, 'manual', 'manuell gesetzt');
logSet({ machineId: beinpresse.machine.id, date: d2, weight: 150, reps: 10 });
eq(store.dayOf(d2).type, 'push', 'manuell bleibt');
const undoRes = logSet({ newMachine: { name: 'Latzug', muscles: ['Latissimus'], category: 'Kabelzug' }, date: addDays(today(), -1), weight: 50, reps: 10 });
eq(!!store.dayOf(addDays(today(), -1)), true, 'Tag angelegt');
undoLogSet(undoRes);
eq(store.machine(undoRes.machine.id), null, 'Rückgängig löscht neue Maschine');
eq(store.dayOf(addDays(today(), -1)), null, 'Rückgängig löscht auto-Tag');
eq(weekTrainedCount(today()) >= 1, true, 'diese Woche ≥ 1 Tag');
eq(sortMachines(state.machines, 'heaviest')[0].name, 'Beinpresse', 'Sortierung schwerste');
eq(sortMachines(state.machines, 'sessions')[0].name, 'Brustpresse', 'Sortierung häufigste');
eq(badges().find((b) => b.id === 'm1').unlocked, true, 'Abzeichen Erste Maschine');
eq(badges().find((b) => b.id === 'pr1').unlocked, true, 'Abzeichen Erster Rekord');
eq(totals().prs, 3, '3 Rekorde (82,5 · 85×6 · 85×7)');
eq(weeksBars(12).length, 12, '12 Wochen');

// Wochenserie: 4 Wochen je 4 Tage füllen
for (let w = 1; w <= 4; w++) for (let i = 0; i < 4; i++) setDayType(addDays(startOfWeek(today()), -7 * w + i), 'push');
eq(weekStreak() >= 4, true, 'Wochenserie ≥ 4');

// ---- Essen ----
const p = normalizeProduct({ code: '123', product_name_de: 'Skyr', brands: 'Arla, Foo', nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 }, serving_size: '150 g', quantity: '450 g' });
eq(p.servingG, 150, 'OFF Portion');
eq(p.packageG, 450, 'OFF Packung');
eq(p.brand, 'Arla', 'OFF Marke');
eq(macrosFor(p.per100, 300), { kcal: 189, protein: 33, carbs: 12, fat: 0.6 }, 'Makros 300 g');
const food = saveFood(p);
const e1 = addEntry({ food, grams: 300, date: d2, meal: 'breakfast' });
eq(e1.kcal, 189, 'Eintrag kcal');
eq(store.food(food.id).lastGrams, 300, 'lastGrams');
addEntry({ name: 'Döner', kcal: 850, protein: 40, date: d2 });
eq(daySums(d2).kcal, 1039, 'Tagessumme');
const rec = recentFoods(5);
eq(rec.length, 2, 'Zuletzt 2');
const e3 = readdRecent(rec.find((r) => r.foodId), { date: d2 });
eq(e3.grams, 300, 'Zuletzt-Chip mit letzter Menge');
{ // KI-Mahlzeit erneut eintragen = ganze Kopie (Teile, KI-Quelle, Foto), nicht flacher Schnell-Eintrag
  const dm = addDays(today(), -30);
  const meal1 = addMealEntry({ items: [{ name: 'Brot', grams: 90, kcal: 220, protein: 8, carbs: 40, fat: 2.5 }, { name: 'Apfel', grams: 150, kcal: 78, protein: 0.5, carbs: 18, fat: 0.3 }], name: 'Brot mit Apfel', photoThumb: 'data:image/jpeg;base64,AA', date: dm, meal: 'snack' });
  const recMeal = recentFoods(5).find((r) => r.name === 'Brot mit Apfel');
  const e4 = readdRecent(recMeal, { date: dm, meal: 'lunch' });
  eq([e4.source, e4.items.length, e4.photoThumb, e4.kcal, e4.meal, e4.id !== meal1.id, e4.items !== meal1.items], ['ai', 2, 'data:image/jpeg;base64,AA', 298, 'lunch', true, true], 'Zuletzt-Mahlzeit: Kopie mit Teilen, KI-Quelle und Foto');
  store.remove('foodEntries', e4.id); store.remove('foodEntries', meal1.id);
}
eq(suggestGoals(80, 'cut'), { kcal: 2100, protein: 160, carbs: 235, fat: 58 }, 'Zielvorschlag');

// ---- Gewicht ----
for (let i = 9; i >= 0; i--) store.putWeight(addDays(today(), -i), 83 - i * 0.1);
const wt = weightTrend();
eq(wt.count, 10, '10 Gewichte');
approx(wt.delta7, 0.5, 'Delta 7 Tage (Ø7 heute − Ø7 vor 7 Tagen)', 0.11);
store.putWeight(today(), 90);
eq(state.weights.filter((w) => w.date === today()).length, 1, 'ein Eintrag je Tag');

// === insights: Vorbereitung ===
// localStorage-Ersatz, damit saveSettings in Node still bleibt; resetAll leert alle Stores und meldet eine Änderung (Memo-Caches von stats/insights leeren)
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
function resetAll() {
  for (const k of ['machines', 'sets', 'workoutDays', 'foods', 'foodEntries', 'weights']) state[k].length = 0;
  store.saveSettings({ goals: null, weekGoal: 4, targetKg: null, stepKg: 2.5 });
}
const T = today();
const D = (n) => addDays(T, n);
const tsOf = (date, k = 0) => parseDay(date).getTime() + 6 * 3600000 + k * 60000;   // 06:00 + k Minuten: eindeutig und chronologisch
const mk = (name, muscles, category = 'Maschine') => createMachine({ name, muscles, category }).machine;
const log = (machine, date, weight, reps, k = 0) => logSet({ machineId: machine.id, date, weight, reps, ts: tsOf(date, k) });

// === insights: suggestNextType ===
resetAll();
eq(suggestNextType(T), null, 'Vorschlag: keine Historie → null');
const sBp = mk('Brustpresse', ['Brust', 'Trizeps']), sSp = mk('Schulterpresse', ['Schultern', 'Trizeps']), sLz = mk('Latzug', ['Latissimus', 'Bizeps']), sLp = mk('Beinpresse', ['Quadrizeps', 'Gesäß', 'Beinbeuger']), sLb = mk('Laufband', [], 'Cardio');
log(sBp, D(-9), 80, 8); log(sBp, D(-9), 80, 8, 1); log(sSp, D(-9), 40, 10, 2);   // Push-Tag, Schulterpresse mit weniger Sätzen → hinten
log(sLz, D(-7), 60, 10);
log(sLp, D(-5), 150, 10); log(sLp, D(-5), 150, 10, 1); log(sLp, D(-5), 150, 10, 2);
let sug = suggestNextType(T);
eq([sug.type, sug.lastType, sug.lastDate, sug.reason], ['push', 'legs', D(-5), 'rotation'], 'Rotation legs → push');
eq(sug.machines, [{ id: sBp.id, name: 'Brustpresse', weight: 80, reps: 8 }, { id: sSp.id, name: 'Schulterpresse', weight: 40, reps: 10 }], 'Maschinen der letzten Push-Session: meiste Sätze zuerst, Werte wie prefillFor');
log(sLb, D(-3), 8, 20);
sug = suggestNextType(T);
eq([sug.type, sug.lastType, sug.lastDate], ['push', 'legs', D(-5)], 'Cardio-Tag wird übersprungen');
setDayType(D(-2), 'other');
eq(suggestNextType(T).type, 'push', 'Sonstiges wird übersprungen');
log(sBp, D(-1), 82.5, 8);
sug = suggestNextType(T);
eq([sug.type, sug.lastType, sug.reason], ['pull', 'push', 'rotation'], 'Rotation push → pull');
eq(sug.machines, [{ id: sLz.id, name: 'Latzug', weight: 60, reps: 10 }], 'Maschinen der letzten Pull-Session');
setDayType(T, 'push');
eq(suggestNextType(T), null, 'heute Tagesart gesetzt → null');
setDayType(T, null);
log(sLp, T, 150, 10);
eq(suggestNextType(T), null, 'heute schon Sätze → null');
resetAll();
for (const [n, t] of [[-20, 'legs'], [-18, 'pull'], [-16, 'legs'], [-14, 'pull'], [-12, 'legs']]) setDayType(D(n), t);
eq([suggestNextType(T).type, suggestNextType(T).reason, suggestNextType(T).machines], ['pull', 'pattern', []], 'Muster legs → pull (2 Übergänge) schlägt Rotation');
resetAll();
for (const [n, t] of [[-70, 'legs'], [-68, 'pull'], [-66, 'legs'], [-64, 'pull'], [-5, 'legs']]) setDayType(D(n), t);
eq([suggestNextType(T).type, suggestNextType(T).reason], ['push', 'rotation'], 'Übergänge älter als 8 Wochen zählen nicht');
resetAll();
setDayType(D(-5), 'upper'); setDayType(D(-3), 'legs');
eq(suggestNextType(T).type, 'upper', 'upper ↔ legs: nach Beine Oberkörper');
setDayType(D(-1), 'upper');
eq(suggestNextType(T).type, 'legs', 'upper ↔ legs: nach Oberkörper Beine');
resetAll();
setDayType(D(-3), 'full'); setDayType(D(-1), 'full');
eq([suggestNextType(T).type, suggestNextType(T).reason], ['full', 'always'], 'nur Ganzkörper → Ganzkörper (always)');
setDayType(D(-5), 'full');
eq(suggestNextType(T).reason, 'always', 'nur Ganzkörper bleibt always, auch mit ≥ 2 Übergängen');
resetAll();
setDayType(D(-3), 'cardio');
eq(suggestNextType(T), null, 'nur Cardio in der Historie → null');

// === insights: progressionFor ===
resetAll();
const pBp = mk('Brustpresse', ['Brust', 'Trizeps']);
log(pBp, D(-3), 80, 8); log(pBp, D(-3), 82.5, 6, 1);
eq(progressionFor(pBp.id, T), { same: { weight: 80, reps: 8 }, next: { weight: 82.5, reps: 8 }, reached: false }, 'Progression: bester Satz per e1RM (80×8) + 2,5 → 82,5');
pBp.stepKg = 5; store.put('machines', pBp);
eq(progressionFor(pBp.id, T).next, { weight: 85, reps: 8 }, 'machine.stepKg 5 überschreibt settings.stepKg');
pBp.stepKg = null; store.put('machines', pBp); store.saveSettings({ stepKg: 1 });
eq(progressionFor(pBp.id, T).next, { weight: 81, reps: 8 }, 'settings.stepKg 1 greift ohne Maschinen-Schritt');
store.saveSettings({ stepKg: 2.5 });
const pOdd = mk('Butterfly', ['Brust']); log(pOdd, D(-2), 81, 10);
eq(progressionFor(pOdd.id, T).next, { weight: 82.5, reps: 10 }, 'krummes Gewicht 81 → auf Schritt gerundet 80 + 2,5');
const pMax = mk('Beinpresse', ['Quadrizeps', 'Gesäß']); log(pMax, D(-2), 500, 10);
eq(progressionFor(pMax.id, T), { same: { weight: 500, reps: 10 }, next: { weight: 500, reps: 11 }, reached: false }, 'Deckel 500 → gleiches Gewicht, +1 Wdh.');
const pBw = mk('Klimmzug', ['Latissimus', 'Bizeps'], 'Körpergewicht'); log(pBw, D(-2), 0, 12);
eq(progressionFor(pBw.id, T), { same: { weight: 0, reps: 12 }, next: { weight: 0, reps: 13 }, reached: false }, 'Körpergewicht → +1 Wdh.');
const pBw2 = mk('Dips', ['Trizeps', 'Brust'], 'Körpergewicht'); log(pBw2, D(-2), 0, 100);
eq(progressionFor(pBw2.id, T).next, { weight: 0, reps: 100 }, 'Körpergewicht höchstens 100 Wdh.');
const pCar = mk('Laufband', [], 'Cardio'); log(pCar, D(-2), 8, 20);
eq(progressionFor(pCar.id, T), null, 'Cardio → null');
const pNew = mk('Neu', ['Brust']); log(pNew, T, 40, 10);
eq(progressionFor(pNew.id, T), null, 'ohne frühere Session → null');
eq(progressionFor('gibt-es-nicht', T), null, 'unbekannte Maschine → null');

// === insights: weightForecast ===
resetAll();
eq(weightForecast(T), null, 'Prognose ohne Gewichte → null');
for (let i = 27; i >= 0; i--) store.putWeight(D(-i), round1(85 - 0.1 * (27 - i)));
let wf = weightForecast(T);
eq([wf.perWeek, wf.n, wf.spanDays, wf.startDate, wf.startKg], [-0.7, 28, 27, T, 82.6], '−0,1 kg/Tag über 28 Tage → −0,7 kg/Woche, Start = Ø7 am letzten Tag');
eq([wf.targetKg, wf.weeksToGoal, wf.reachDate, wf.text], [null, null, null, 'Trend −0,7 kg/Woche'], 'ohne Ziel nur Trend');
store.saveSettings({ targetKg: 80.6 });
wf = weightForecast(T);
eq([wf.weeksToGoal, wf.reachDate, wf.text], [3, D(20), 'Ziel 80,6 kg voraussichtlich in 3 Wochen'], 'Ziel 2 kg tiefer → 3 Wochen');
store.saveSettings({ targetKg: 90 });
eq([weightForecast(T).weeksToGoal, weightForecast(T).text], [null, 'Trend −0,7 kg/Woche'], 'Ziel gegen den Trend → nur Trend');
store.saveSettings({ targetKg: 42.6 });
eq([weightForecast(T).weeksToGoal, weightForecast(T).text], [null, 'Trend −0,7 kg/Woche'], '> 52 Wochen → nur Trend');
resetAll();
for (const n of [-20, -15, -10, -5, 0]) store.putWeight(D(n), 80);
eq(weightForecast(T), null, 'n < 6 (und 14-Tage-Fallback n < 5) → null');
resetAll();
for (const n of [-8, -6, -4, -2, 0]) store.putWeight(D(n), 80 + n * 0.1);
wf = weightForecast(T);
eq([wf !== null, wf && wf.n, wf && wf.perWeek], [true, 5, 0.7], '14-Tage-Fallback mit n ≥ 5');
resetAll();
for (let i = 19; i >= 0; i--) store.putWeight(D(-i), 80);
eq([weightForecast(T).perWeek, weightForecast(T).text], [0, 'Stabil · ±0,0 kg/Woche'], 'konstantes Gewicht → Stabil');

// === insights: monthStats ===
resetAll();
const mBp = mk('Brustpresse', ['Brust', 'Trizeps']), mLp = mk('Beinpresse', ['Quadrizeps', 'Gesäß', 'Beinbeuger']);
log(mBp, '2026-03-02', 80, 8); log(mBp, '2026-03-02', 80, 8, 1);
log(mBp, '2026-03-05', 82.5, 8); log(mBp, '2026-03-05', 85, 6, 1); log(mLp, '2026-03-05', 150, 10, 2);
log(mLp, '2026-03-09', 165, 10);
setDayType('2026-03-12', 'cardio');
eq(monthStats('2026-03'), { trainings: 4, sets: 6, volume: 5600, avgVolume: 1400, prs: 3, lastPrMachine: 'Beinpresse', machines: 2 }, 'Monats-Kacheln: Trainings/Sätze/Volumen/Ø/Rekorde/Maschinen');
eq(monthStats('2026-02'), { trainings: 0, sets: 0, volume: 0, avgVolume: 0, prs: 0, lastPrMachine: null, machines: 0 }, 'leerer Monat');

// === insights: weekInsight ===
resetAll();
const W = '2026-03-19';   // Donnerstag, Woche 16.–22.03. (fest, damit die Wochenlogik nicht vom Testtag abhängt)
eq(weekInsight(W), null, 'Insight: leere DB → null');
setDayType('2026-03-16', 'push'); setDayType('2026-03-17', 'pull');
eq(weekInsight(W), { rule: 4, text: '2 von 4 diese Woche', href: '/kalender', group: null }, 'Regel 4: Stand der Woche');
setDayType('2026-03-18', 'legs');
eq(weekInsight(W).text, '3 von 4 Trainings – eins fehlt noch', 'Regel 4: eins fehlt noch');
const wLp = mk('Beinpresse', ['Quadrizeps', 'Gesäß', 'Beinbeuger']);
log(wLp, '2026-03-09', 150, 10);
eq(suggestNextType(W).type, 'push', 'Vorschlag nennt Push (Beine nicht betroffen)');
eq(weekInsight(W), { rule: 3, text: 'Diese Woche noch nicht: Beine', href: '/dex', group: 'legs' }, 'Regel 3: Gruppe fehlt diese Woche, in 28 Tagen trainiert');
setDayType('2026-03-18', 'pull');   // letzter Typ pull → Vorschlag legs → Regel 3 unterdrückt
eq(suggestNextType(W).type, 'legs', 'Vorschlag nennt Beine');
eq(weekInsight(W).rule, 4, 'Regel 3 unterdrückt, wenn der Vorschlag dieselbe Gruppe nennt');
setDayType('2026-03-19', 'push');
eq(weekInsight(W), { rule: 2, text: 'Wochenziel erreicht', href: '/kalender', group: null }, 'Regel 2: Wochenziel erreicht (Serie < 2)');
log(wLp, W, 160, 10);
eq(weekInsight(W), { rule: 1, text: 'Rekord heute: Beinpresse 160 kg', href: '/dex/' + wLp.id, group: null }, 'Regel 1: Rekord heute vor allem anderen');
resetAll();
for (let w = 0; w <= 2; w++) for (let i = 0; i < 4; i++) setDayType(addDays(startOfWeek(T), -7 * w + i), 'push');
eq(weekInsight(T).text, 'Wochenziel erreicht · 3 Wochen in Folge', 'Regel 2 mit Serie (aktuelle + 2 Wochen)');

// === insights: proteinHint ===
resetAll();
const PD = '2026-03-19', noon = new Date(2026, 2, 19, 12, 0), late = new Date(2026, 2, 19, 22, 0);
eq(proteinHint(PD, noon), null, 'Protein-Hinweis ohne Ziel → null');
store.saveSettings({ goals: { kcal: 2400, protein: 160, carbs: 250, fat: 70 } });
const fSkyr = saveFood({ name: 'Skyr', per100: { kcal: 63, protein: 11, carbs: 4, fat: 0.2 } });
const fHae = saveFood({ name: 'Hähnchen', per100: { kcal: 110, protein: 23, carbs: 0, fat: 1.5 } });
const fWhey = saveFood({ name: 'Whey', per100: { kcal: 380, protein: 96, carbs: 5, fat: 3 } });
saveFood({ name: 'Reis', per100: { kcal: 130, protein: 3, carbs: 28, fat: 0.3 } });
for (let i = 1; i <= 3; i++) addEntry({ food: fWhey, grams: 30, date: addDays(PD, -i), ts: tsOf(addDays(PD, -i)) });
addEntry({ food: fSkyr, grams: 300, date: addDays(PD, -1), ts: tsOf(addDays(PD, -1), 1) });
addEntry({ food: fHae, grams: 200, date: addDays(PD, -2), ts: tsOf(addDays(PD, -2), 1) });
addEntry({ food: fHae, grams: 200, date: addDays(PD, -5), ts: tsOf(addDays(PD, -5), 1) });
let ph = proteinHint(PD, noon);
eq([ph.remaining, ph.food.name, ph.grams, ph.protein], [160, 'Hähnchen', 400, 92], 'häufigstes Lebensmittel mit 10–95 g (Whey 96 g raus), Clamp 400 g');
addEntry({ name: 'Mittag', protein: 98, kcal: 600, date: PD, ts: tsOf(PD, 2) });
ph = proteinHint(PD, noon);
eq([ph.remaining, ph.grams, ph.protein], [62, 270, 62.1], 'Rest 62 g → 270 g Hähnchen (auf 10 g gerundet)');
eq(proteinHint(PD, late), null, 'ab 22 Uhr am selben Tag → null');
eq(proteinHint(addDays(PD, -1), late) !== null, true, 'vergangener Tag auch nach 22 Uhr');
addEntry({ name: 'Snack', protein: 52, kcal: 200, date: PD, ts: tsOf(PD, 3) });
ph = proteinHint(PD, noon);
eq([ph.remaining, ph.grams, ph.protein], [10, 50, 11.5], 'Rest 10 g → Clamp 50 g');
addEntry({ name: 'Riegel', protein: 1, kcal: 50, date: PD, ts: tsOf(PD, 4) });
eq(proteinHint(PD, noon), null, 'Rest < 10 g → null');
store.remove('foods', fSkyr.id); store.remove('foods', fHae.id);
eq(proteinHint('2026-03-20', noon), { remaining: 160, food: null, grams: null, protein: null }, 'ohne Kandidaten nur der Rest');

// === insights: weekGroupSets ===
resetAll();
const gKh = mk('Kreuzheben', ['Unterer Rücken', 'Gesäß', 'Beinbeuger'], 'Freihantel'), gLb = mk('Laufband', [], 'Cardio');
log(gKh, T, 100, 5);
log(gKh, addDays(startOfWeek(T), -1), 100, 5);   // Vorwoche zählt nicht
eq(weekGroupSets(T), { chest: 0, back: 1, shoulders: 0, arms: 0, legs: 1, core: 0, cardio: 0 }, 'Satz mit Muskeln aus zwei Gruppen zählt je Gruppe einmal');
log(gLb, T, 8, 20);
eq(weekGroupSets(T).cardio, 1, 'Cardio-Maschine zählt für Gruppe cardio');

// === insights: mainGroup ===
eq(mainGroup({ muscles: ['Brust', 'Trizeps', 'Schultern'] }), 'chest', 'Gleichstand → Gruppe von muscles[0]');
eq(mainGroup({ muscles: ['Latissimus', 'Bizeps', 'Oberer Rücken'] }), 'back', 'meiste Muskeln gewinnen');
eq(mainGroup({ muscles: ['Bizeps', 'Brust', 'Quadrizeps', 'Gesäß', 'Trizeps'] }), 'arms', 'Gleichstand 2:2 → zuerst genannte Gruppe');
eq(mainGroup({ category: 'Cardio', muscles: [] }), 'cardio', 'Cardio über Kategorie');
eq(mainGroup({ muscles: [] }), null, 'ohne Muskeln → null');
eq(mainGroup(null), null, 'null → null');

// === insights: levelEta ===
resetAll();
const eBp = mk('Brustpresse', ['Brust', 'Trizeps']);
eq(levelEta(eBp.id), { level: 1, xpMissing: 100, sessionsEta: null }, 'ohne Sessions nur XP');
log(eBp, D(-6), 80, 8); log(eBp, D(-6), 80, 8, 1);   // 2 × 64 XP
eq(levelEta(eBp.id), { level: 2, xpMissing: 272, sessionsEta: null }, '128 XP → Level 2, noch 272 XP (Prognose erst ab 3 abgeschlossenen Trainings)');
log(eBp, D(-4), 80, 8); log(eBp, D(-4), 80, 8, 1); log(eBp, D(-2), 80, 8); log(eBp, D(-2), 80, 8, 1);
eq(levelEta(eBp.id), { level: 2, xpMissing: 16, sessionsEta: 1 }, '384 XP → noch 16 XP ≈ 1 Training');
eq(levelEta('gibt-es-nicht'), null, 'unbekannte Maschine → null');

// === stats: sessionMinutes ===
eq(sessionMinutes({ sets: [{ reps: 20 }, { reps: 15 }] }), 35, 'Cardio-Minuten = Summe der Wdh.');
eq(sessionMinutes(null), 0, 'sessionMinutes ohne Session → 0');

// === store: restSec ===
eq(DEFAULT_SETTINGS.restSec, 90, 'Default Pause 90 s');
globalThis.localStorage.getItem = () => JSON.stringify({ weekGoal: 3, ai: { provider: 'anthropic' } });   // Bestandsdaten ohne restSec
const warn = console.warn; console.warn = () => {};   // erwartete Warnung „IndexedDB nicht verfügbar“ unterdrücken
await store.init();
console.warn = warn;
eq([state.settings.restSec, state.settings.weekGoal, state.settings.ai.provider, state.settings.ai.geminiKey], [90, 3, 'anthropic', ''], 'Deep-Merge beim Laden: Bestandsdaten bekommen restSec 90');
globalThis.localStorage.getItem = () => null;
store.saveSettings({ restSec: 0 });
eq(state.settings.restSec, 0, 'Pause aus (0) bleibt 0');
store.saveSettings({ restSec: 90, weekGoal: 4 });

// === workout: rest ===
resetAll();
const rM = mk('Latzug', ['Latissimus', 'Bizeps']);
const rRes = log(rM, T, 60, 10);
const rSaved = { machineId: rM.id, setId: rRes.set.id, weight: 60, reps: 10, startTs: 1000000, endTs: 1090000 };
eq(restRemaining(rSaved, 1000000), 90000, 'Rest zu Beginn = 90 s');
eq(restRemaining(rSaved, 1030000), 60000, 'Rest nach 30 s = 60 s');
eq(restRemaining(rSaved, 1200000), 0, 'nach Ablauf 0');
eq(restRemaining(null), 0, 'null → 0');
eq(restRemaining({}), 0, 'ohne endTs → 0');
eq(restRestorable(rSaved, 1090000 + 5 * 60000), true, 'Restore < endTs + 10 min');
eq(restRestorable(rSaved, 1090000 + 10 * 60000 - 1), true, 'Restore knapp vor 10 min');
eq(restRestorable(rSaved, 1090000 + 10 * 60000), false, 'kein Restore ab endTs + 10 min');
eq(restRestorable({ ...rSaved, machineId: 'gibt-es-nicht' }, 1100000), false, 'kein Restore ohne Maschine');
eq(restRestorable(null, 1100000), false, 'null → false');
deleteSet(rRes.set.id);
eq(restRestorable(rSaved, 1100000), false, 'kein Restore nach Satz-Löschung');

// === constants/store: Versions-Konstante, Install-Wiedervorlage (settings.dismissed.installAt) ===
eq(/^\d+\.\d+\.\d+$/.test(VERSION), true, 'VERSION hat die Form x.y.z');
eq(DEFAULT_SETTINGS.dismissed.installAt, null, 'dismissed.installAt Standard null');
store.saveSettings({ dismissed: { install: true, installAt: 123 } });
eq(state.settings.dismissed.installAt, 123, 'installAt per Deep-Merge gesetzt');
eq(state.settings.dismissed.goals, false, 'Deep-Merge lässt die übrigen dismissed-Schlüssel stehen');
store.saveSettings({ dismissed: { install: false, installAt: null } });

// === stats: Memo leert sich beim Datumswechsel (trainedToday/daysSince/neglected hängen von heute ab, iOS lädt die App nicht neu) ===
resetAll();
const dM = mk('Butterfly', ['Brust']);
log(dM, T, 40, 12);
eq(machineStats(dM.id).trainedToday, true, 'heute trainiert');
eq(machineStats(dM.id).daysSince, 0, 'daysSince heute = 0');
{
  const RealDate = Date;
  const SHIFT_MS = 86400000;   // „morgen“ ohne zu warten
  class ShiftedDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(RealDate.now() + SHIFT_MS); else super(...a); }
    static now() { return RealDate.now() + SHIFT_MS; }
  }
  globalThis.Date = ShiftedDate;
  try {
    eq(machineStats(dM.id).trainedToday, false, 'Memo nach Datumswechsel geleert: nicht mehr „heute“');
    eq(machineStats(dM.id).daysSince, 1, 'daysSince nach Datumswechsel = 1');
  } finally { globalThis.Date = RealDate; }
}
eq(machineStats(dM.id).trainedToday, true, 'zurück am echten Tag: wieder heute');

// === stats: Cardio (Stufe × Minuten) zählt nicht als kg-Volumen in Tages-/Monats-/Gesamt-Summen ===
resetAll();
{
  const vBp = mk('Brustpresse', ['Brust']), vLb = mk('Laufband', [], 'Cardio');
  log(vBp, T, 80, 10); log(vLb, T, 8, 20, 1);
  eq(daySummary(T).volume, 800, 'Tagesvolumen ohne Cardio');
  eq(daySummary(T).sets, 2, 'Cardio-Satz zählt als Satz');
  eq(dayByMachine(T).find((g) => g.machineId === vLb.id).volume, 0, 'Cardio-Gruppe ohne kg-Volumen');
  eq(monthSummary(T.slice(0, 7)).volume, 800, 'Monatsvolumen ohne Cardio');
  eq(totals().volume, 800, 'Gesamtvolumen ohne Cardio');
  eq(liftVolume({ machineId: vBp.id, weight: 80, reps: 10 }), 800, 'liftVolume Kraft = Gewicht × Wdh.');
}

// === stats: Rekord-Regel – beim Höchstgewicht mehr Wdh. als je zuvor ist ein PR (auch Körpergewicht 0 kg, auch über 10 Wdh.) ===
// recordId = erstes Vorkommen des Rekordwerts (bestSet: Gewicht × Wdh.) – auch wenn der Rekord noch aus Training 1 stammt (dann ohne PR-Marke)
resetAll();
{
  const kz = mk('Klimmzug', ['Latissimus'], 'Körpergewicht');
  eq(log(kz, D(-7), 0, 10).isPR, false, 'Körpergewicht: erste Session = Basis, kein PR');
  const kzRec = log(kz, D(-3), 0, 12);
  eq(kzRec.isPR, true, 'Körpergewicht 10 → 12 Wdh. = PR');
  eq(log(kz, D(-3), 0, 12, 1).isPR, false, 'gleiche Wdh. wie der Rekord = kein PR');
  eq(log(kz, D(-1), 0, 11).isPR, false, 'weniger Wdh. = kein PR');
  const kzSt = machineStats(kz.id);
  eq(kzSt.bestSet.id === kzRec.set.id, false, 'bestSet bei Gleichstand = der letzte gleiche Satz');
  eq(kzSt.recordId, kzRec.set.id, 'recordId = der PR-Satz, der den Rekord aufgestellt hat');

  const bp = mk('Brustpresse', ['Brust']);
  eq(log(bp, D(-7), 80, 10).isPR, false, 'erste Session bleibt ohne PR');
  eq(log(bp, D(-3), 80, 12).isPR, true, '80 × 12 nach 80 × 10 = PR (Epley rechnet nur bis 10 Wdh.)');
  eq(log(bp, D(-3), 70, 15, 1).isPR, false, 'leichter mit mehr Wdh. = kein PR');

  const lp = mk('Beinpresse', ['Quadrizeps']);
  const lpRec = log(lp, D(-7), 100, 5);
  log(lp, D(-7), 90, 8, 1);
  eq(log(lp, D(-3), 90, 8).isPR, false, 'unter dem Rekord aus Training 1 = kein PR');
  const lpSt = machineStats(lp.id);
  eq(lpSt.prIds.size, 0, 'Rekord aus Training 1: kein PR-Satz');
  eq(lpSt.recordId, lpRec.set.id, 'Rekord aus Training 1: recordId trotzdem gesetzt');
  eq(machineStats(mk('Rudern', ['Latissimus']).id).recordId, null, 'ohne Satz kein recordId');

  const dips = mk('Dips', ['Trizeps'], 'Körpergewicht');
  log(dips, D(-7), 0, 8);
  log(dips, T, 0, 10, 5);
  eq(weekInsight(T).text, 'Rekord heute: Dips 10 Wdh.', 'Insight Regel 1 bei Körpergewicht: Wdh. statt „0 kg“');
}

// === stats: Nachtrag VOR der ersten Session – die ganze erste Session (nach Datum) ist Basis, auch wenn sie erst später eingetragen wurde ===
resetAll();
{
  const dp = mk('Dips', ['Trizeps'], 'Körpergewicht');
  logSet({ machineId: dp.id, date: T, weight: 0, reps: 8, ts: tsOf(T, 0) });
  const back = logSet({ machineId: dp.id, date: D(-7), weight: 0, reps: 10, ts: tsOf(T, 1) });   // später eingetragen, früheres Datum
  eq(machineStats(dp.id).prIds.size, 0, 'Nachtrag vor der ersten Session: heutiger Satz kein PR (Körpergewicht)');
  eq((back.newBadges || []).length, 0, 'Nachtrag vor der ersten Session: kein „Erster Rekord“');
  eq(logSet({ machineId: dp.id, date: T, weight: 0, reps: 11, ts: tsOf(T, 2) }).isPR, true, 'danach 11 nach 10 Wdh. = PR');
  const nb = mk('Brustpresse', ['Brust']);
  logSet({ machineId: nb.id, date: T, weight: 80, reps: 8, ts: tsOf(T, 3) });
  logSet({ machineId: nb.id, date: D(-7), weight: 100, reps: 5, ts: tsOf(T, 4) });
  eq(machineStats(nb.id).prIds.size, 0, 'Nachtrag vor der ersten Session: mit Gewicht ebenso kein PR');
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
