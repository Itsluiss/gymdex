// Kern-Logik ohne Browser prüfen: node tools/test-core.mjs
import { state } from '../js/core/store.js';
import * as store from '../js/core/store.js';
import { e1RM, machineStats, inferType, weekStreak, weekTrainedCount, badges, prefillFor, recentFoods, daySums, weightTrend, levelFromXP, sortMachines, totals, weeksBars } from '../js/core/stats.js';
import { logSet, undoLogSet, deleteSet, setDayType, syncDayType } from '../js/core/workout.js';
import { addEntry, saveFood, suggestGoals, readdRecent } from '../js/core/nutrition.js';
import { weekKey, addDays, startOfWeek, monthGrid, fmtDay, fmtRel, today, weekDays, diffDays } from '../js/core/dates.js';
import { fmtKg, fmtVolume, fmtSet, fmtPct, fmtInt, parseNum } from '../js/core/format.js';
import { nameNorm, autoMeal } from '../js/core/constants.js';
import { normalizeProduct, macrosFor } from '../js/core/off.js';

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
eq(fmtSet(80, 10), '80×10', 'fmtSet kurz');
eq(fmtSet(0, 12, true), 'Körpergewicht × 12', 'fmtSet KG');
eq(fmtPct(0.042), '+4 %', 'fmtPct');
eq(fmtInt(12400), '12.400', 'fmtInt');
eq(parseNum('82,5'), 82.5, 'parseNum Komma');
eq(nameNorm('  Brust-Presse  Groß '), 'brust-presse gross', 'nameNorm');
eq(autoMeal(new Date(2026, 0, 1, 10, 59)), 'breakfast', 'autoMeal 10:59');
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
eq(suggestGoals(80, 'cut'), { kcal: 2100, protein: 160, carbs: 235, fat: 58 }, 'Zielvorschlag');

// ---- Gewicht ----
for (let i = 9; i >= 0; i--) store.putWeight(addDays(today(), -i), 83 - i * 0.1);
const wt = weightTrend();
eq(wt.count, 10, '10 Gewichte');
approx(wt.delta7, 0.5, 'Delta 7 Tage (Ø7 heute − Ø7 vor 7 Tagen)', 0.11);
store.putWeight(today(), 90);
eq(state.weights.filter((w) => w.date === today()).length, 1, 'ein Eintrag je Tag');

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
