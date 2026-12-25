// GymDex – Rückmeldung nach dem Speichern eines Satzes (Twist §4 Rekord-Moment): Haptik, Toast bzw. Rekord-Karte, Abzeichen-Queue, Rückgängig.
// Gemeinsam genutzt von setSheet.js und restTimer.js („+ Satz“). Besitz: scan. Import-Richtung: (setSheet, restTimer) → setFeedback → (ui, stats, workout, format) –
// die Pausen-Pille kennt setFeedback nicht: wer eine Pille hat, reicht restTimer.confirm als notify herein (Bestätigung IN der Pille statt Toast darüber).
//
// snapshotBefore(machineId) → { bestSet, bestE1RM }   VOR logSet aus stats.machineStats merken (Kopien; neue/unbekannte Maschine → null-Werte).
// afterSave(res, before, { onUndo, notify }) → { dismiss, undo }   res = logSet-Ergebnis. haptic() (Rekord: doppelt) ·
//   notify(msg) → { dismiss } | null übernimmt die Bestätigung (restTimer.confirm: Morph in der Pausen-Pille, msg = { kind 'saved'|'accent', icon, title, sub,
//   onUndo, ms, maxAgeMs }; Sätze in sub immer kompakt „67,5 × 8“ wie die Pillenzeile); null → Toast wie bisher (mit pillText = Kurzform, falls er später
//   über ui.setToastRouter doch in der Pille landet):
//   res.isPR → einmal je Maschine und Tag die Rekord-Karte ui.toast({ kind: 'record', eyebrow: „REKORD · <Maschine>“ (Name in span.no-caps, nie Versalien),
//   text „85 kg × 6“, sub „+2,5 kg · e1RM 104 kg“ (e1RM nur wenn verbessert; reiner e1RM-Rekord → text „e1RM 104 kg“, sub „+3 kg“; mehr Wdh. ohne e1RM –
//   Körpergewicht → „12 Wdh.“ / „+2 Wdh.“, über 10 Wdh. → „80 kg × 12“ / „+2 Wdh.“, Cardio gleiche Stufe → „+5 min“), „Rückgängig“, 5 s);
//   sonst die dreizeilige Karte (.toast-rich): eyebrow „GESPEICHERT · <Maschine>“, text „65 kg × 8“, sub „Satz 3“ (+ „· 22. Dez.“ bei Nachtrag,
//   + „· Rekord“ für weitere Rekorde derselben Maschine am selben Tag), „Rückgängig“ (onUndo || undoLogSet(res)) · danach queueBadgeToasts(res.newBadges).
//   Level-Aufstieg (res.levelUp) → vierte Zeile badge „Level 4 erreicht“ (Limette-Ring) in derselben Karte – Rekord + Level = EINE Karte, kein zweiter Toast.
//   Rückgängig gibt den Tag für eine neue Rekord-Karte frei und streicht die noch ausstehenden Abzeichen-Meldungen dieses Satzes.
//   Rückgabe: dismiss() zieht Toast/Pillen-Bestätigung zurück, undo() = dismiss + Rückgängig (für „Rückgängig“ im Satz-Sheet – kein zweites „Rückgängig“ danach).
// eyebrowFor(prefix, name)                                  Eyebrow-Knoten „PREFIX · Name“ (Name = Nutzertext in .no-caps) – auch für „Geändert“/„Gelöscht“ im Satz-Sheet.
// queueBadgeToasts(list, { startMs = 5200, gapMs = 4300, notify })   „Abzeichen: …“ gestaffelt nach der Bestätigung (in der Pille, wenn sie gerade zu sehen ist).
// fmtSetFor(machine, weight, reps, long)                    = format.fmtSet („65 × 8“ mit schmalen Leerzeichen bzw. „65 kg × 8“); Körpergewicht kurz „12 Wdh.“
//                                                           (lang „Körpergewicht × 12“), Cardio Stufe/Minuten statt kg/Wdh. – gemeinsam für setSheet und restTimer.

import { el, haptic, toast } from '../core/ui.js';
import { machineStats, e1RM } from '../core/stats.js';
import { undoLogSet } from '../core/workout.js';
import { fmtSet, fmtNum, fmtInt, fmtKgDelta, fmtMinutes, compactSets } from '../core/format.js';
import { today, fmtDay } from '../core/dates.js';

const RECORD_MS = 5000;
const BADGE_MS = 4000;
const HAPTIC_GAP_MS = 120;
const recordShownFor = new Set();   // 'machineId|date' – Rekord-Karte höchstens einmal je Maschine und Tag

const isCardio = (m) => !!m && m.category === 'Cardio';

/** Satz-Text = format.fmtSet: kurz „65 × 8“ (U+202F um ×), lang „65 kg × 8“; Körpergewicht kurz „12 Wdh.“ wie Dex, Heute, Wähler und die Satz-Chips (= fmtSet
 *  kompakt seit Runde 8b), lang „Körpergewicht × 12“; Cardio: Stufe/Minuten statt kg/Wdh. – „Stufe 8 · 20 min“
 *  / kurz „St. 8 · 20 min“ (format.fmtMinutes: „min“ wie überall in der App, nie „Min.“) */
export function fmtSetFor(machine, weight, reps, long = false) {
  if (isCardio(machine)) return [Number(weight) > 0 ? `${long ? 'Stufe' : 'St.'} ${fmtNum(weight, 0)}` : null, fmtMinutes(reps)].filter(Boolean).join(' · ');   // Stufe 0 = Laufband ohne Stufe → „25 min“ (wie Dex)
  if (!long && !(Number(weight) > 0)) return `${fmtInt(reps)} Wdh.`;
  return fmtSet(weight, reps, long);
}
/** Eyebrow „GESPEICHERT · Rudern sitzend“: App-Text in Versalien (.label), der Maschinenname (Nutzertext) in .no-caps */
export function eyebrowFor(prefix, name) {
  return el('span', null, `${prefix} · `, el('span', { class: 'no-caps' }, name || 'Maschine'));
}
/** Nummer des Satzes an dieser Maschine am Satz-Tag (Memo ist nach logSet frisch); 0 = unbekannt */
function setNumber(m, set) {
  try { return m && m.id ? machineStats(m.id).sets.filter((s) => s.date === set.date).length : 0; } catch { return 0; }
}
/** Unterzeile „Satz 3“ + „· 22. Dez.“ bei Nachtrag + weitere Teile */
function subFor(m, set, extra = []) {
  const parts = [];
  const n = setNumber(m, set);
  if (n) parts.push(`Satz ${n}`);
  if (set.date && set.date !== today()) parts.push(fmtDay(set.date, { weekday: false }));
  parts.push(...extra.filter(Boolean));
  return parts.length ? parts.join(' · ') : null;
}
/** notify sicher aufrufen: { dismiss } bei Übernahme, sonst null (→ Toast) */
function tryNotify(notify, msg) {
  if (typeof notify !== 'function') return null;
  try { const h = notify(msg); return h && typeof h.dismiss === 'function' ? h : null; } catch (e) { console.warn('[setFeedback] notify', e); return null; }
}

/** Stand VOR dem Speichern: { bestSet, bestE1RM } aus machineStats (Kopien; neue/unbekannte Maschine → null-Werte) */
export function snapshotBefore(machineId) {
  const empty = { bestSet: null, bestE1RM: { value: null, date: null, set: null } };
  if (!machineId) return empty;
  try {
    const st = machineStats(machineId);
    return { bestSet: st.bestSet ? { ...st.bestSet } : null, bestE1RM: st.bestE1RM ? { ...st.bestE1RM } : empty.bestE1RM };
  } catch (e) { console.warn('[setFeedback] snapshotBefore', e); return empty; }
}

/** Ohne Schnappschuss: ist der Satz JETZT der beste Satz / das beste e1RM der Maschine? (Memo ist nach dem Speichern frisch) */
function recordNow(m, set) {
  try {
    const st = machineStats(m.id);
    return { weight: !!(st.bestSet && st.bestSet.id === set.id), e1rm: !!(st.bestE1RM && st.bestE1RM.set && st.bestE1RM.set.id === set.id) };
  } catch { return { weight: true, e1rm: false }; }
}

/** Haupt- und Unterzeile der Rekord-Karte aus Satz und Schnappschuss. Mehr Wdh. beim bisherigen Höchstgewicht ohne messbares e1RM – Körpergewicht (0 kg) oder
 *  über 10 Wdh. (Epley rechnet nur bis 10) – zeigt das Delta in Wdh. („12 Wdh.“ / „+2 Wdh.“), Cardio auf gleicher Stufe in Minuten („+5 min“) */
function recordDetails(m, set, before) {
  const w = Number(set.weight) || 0, r = Number(set.reps) || 0;
  const long = fmtSetFor(m, w, r, w > 0 || isCardio(m));   // Körpergewicht kompakt „14 Wdh.“ wie der Fuß-Morph – „Körpergewicht × 14“ verlor bei 320 px die Zahl
  const bestBefore = before && before.bestSet ? Number(before.bestSet.weight) || 0 : null;
  const repsBefore = before && before.bestSet ? Number(before.bestSet.reps) || 0 : 0;
  const moreReps = bestBefore !== null && w === bestBefore && r > repsBefore ? r - repsBefore : 0;   // gleiches Höchstgewicht (auch 0 kg), mehr Wdh. bzw. Minuten
  const eBeforeRaw = before && before.bestE1RM ? before.bestE1RM.value : null;
  const eBefore = eBeforeRaw === null || eBeforeRaw === undefined ? null : Number(eBeforeRaw);
  const e = e1RM(set);
  const now = before ? null : recordNow(m, set);
  const weightUp = bestBefore === null ? (now ? now.weight : true) : w > bestBefore;
  const e1rmUp = e !== null && (eBefore === null ? (now ? now.e1rm : false) : e > eBefore);
  if (isCardio(m)) {
    const d = bestBefore !== null ? w - bestBefore : 0;
    return { text: long, sub: d > 0 ? `+${fmtNum(d, 0)} ${d === 1 ? 'Stufe' : 'Stufen'}` : moreReps ? `+${fmtMinutes(moreReps)}` : null };
  }
  if (weightUp || !e1rmUp) {
    // Gewichtsrekord (oder nicht eindeutig): der Satz ist die Hauptzeile, Delta (kg bzw. Wdh.) und ggf. neues e1RM darunter
    const parts = [];
    if (bestBefore !== null && bestBefore > 0 && w > bestBefore) parts.push(fmtKgDelta(w - bestBefore));
    else if (moreReps) parts.push(`+${fmtInt(moreReps)} Wdh.`);
    if (e1rmUp && e !== null) parts.push(`e1RM ${fmtNum(e, 0)} kg`);
    return { text: long, sub: parts.length ? parts.join(' · ') : null };
  }
  // reiner e1RM-Rekord (mehr Wiederholungen bei gleichem Gewicht)
  return { text: `e1RM ${fmtNum(e, 0)} kg`, sub: eBefore !== null && eBefore > 0 ? fmtKgDelta(e - eBefore) : long };
}

/**
 * Nach logSet: Haptik (Rekord doppelt), Bestätigung in der Pausen-Pille (notify) bzw. Rekord-Karte/Toast mit Rückgängig, Abzeichen.
 * before = snapshotBefore(machineId) von VOR dem Speichern (oder null) · onUndo ersetzt undoLogSet(res) · notify = restTimer.confirm (oder null).
 * Rückgabe { dismiss, undo } (s. Kopf).
 */
export function afterSave(res, before = null, { onUndo = null, notify = null } = {}) {
  if (!res || !res.set) return { dismiss() {}, undo() {} };
  const m = res.machine || {};
  const set = res.set;
  const name = m.name || 'Maschine';
  const long = fmtSetFor(m, set.weight, set.reps, true);
  const short = fmtSetFor(m, set.weight, set.reps);
  const key = `${m.id || ''}|${set.date || ''}`;
  let badgeTimers = [];
  let undone = false;
  const undo = () => {
    if (undone) return; undone = true;
    recordShownFor.delete(key);   // nach Rückgängig darf der nächste Rekord wieder als Karte erscheinen
    badgeTimers.forEach(clearTimeout); badgeTimers = [];   // Abzeichen dieses Satzes nicht mehr melden
    if (typeof onUndo === 'function') onUndo(); else undoLogSet(res);
  };
  const badge = res.levelUp && res.level ? `Level ${res.level} erreicht` : null;   // Level-Aufstieg als Abzeichen-Zeile derselben Karte
  const n = setNumber(m, set);
  const late = set.date && set.date !== today() ? fmtDay(set.date, { weekday: false }) : null;   // Nachtrag: Datum mit in die Unterzeile
  const savedSub = [n ? `Satz ${n}` : null, late, short].filter(Boolean).join(' · ');   // Pille: „Satz 5 · 67,5 × 8“ (Zeile 2, kurz – passt neben „Rückgängig“)
  const pillMsg = (o) => tryNotify(notify, { onUndo: undo, ...o });
  haptic();
  let h = null;
  if (res.isPR) {
    setTimeout(haptic, HAPTIC_GAP_MS);
    if (!recordShownFor.has(key)) {
      recordShownFor.add(key);
      const d = recordDetails(m, set, before);
      // Pille: Satz kompakt wie ihre eigene Zeile („77,5 × 8 · +2,5 kg · e1RM 104 kg“, Körpergewicht „12 Wdh. · +2 Wdh.“ – fmtSetFor kurz bzw.
      // format.compactSets), die Karte behält die Langform
      const pillSub = [d.text === long ? short : d.text, d.sub].filter(Boolean).map(compactSets).join(' · ');
      h = pillMsg({ kind: 'accent', icon: 'trophy', title: badge ? `Rekord · Level ${res.level}` : 'Neuer Rekord', sub: pillSub, ms: RECORD_MS, maxAgeMs: RECORD_MS })
        // Eyebrow als Knoten: „REKORD · “ in Versalien, der Maschinenname (Nutzertext) in .no-caps
        || toast({ kind: 'record', eyebrow: eyebrowFor('Rekord', name), text: d.text, sub: d.sub, badge, actionLabel: 'Rückgängig', onAction: undo, ms: RECORD_MS });
    } else {
      h = pillMsg(badge ? { kind: 'accent', icon: 'arrowUp', title: badge, sub: `${savedSub} · Rekord` } : { title: 'Gespeichert', sub: `${savedSub} · Rekord` })
        || toast({ eyebrow: eyebrowFor('Gespeichert', name), text: long, pillText: short, sub: subFor(m, set, ['Rekord']), badge, actionLabel: 'Rückgängig', onAction: undo });
    }
  } else {
    // Pille: „Gespeichert“ / „Satz 5 · 67,5 × 8“ · Toast: dreizeilige Karte (Eyebrow Versalien + Name, Satz groß, Unterzeile klein) wie die Hero-Kacheln;
    // landet der Toast später doch in der Pille (ui.setToastRouter, z. B. nach dem Sheet), steht dort die Kurzform (pillText – Cardio „St. 8 · 20 min“)
    h = pillMsg(badge ? { kind: 'accent', icon: 'arrowUp', title: badge, sub: savedSub } : { title: 'Gespeichert', sub: savedSub })
      || toast({ eyebrow: eyebrowFor('Gespeichert', name), text: long, pillText: short, sub: subFor(m, set), badge, actionLabel: 'Rückgängig', onAction: undo });
  }
  badgeTimers = queueBadgeToasts(res.newBadges, { notify });
  const dismiss = () => { try { if (h && h.dismiss) h.dismiss(); } catch { /* egal */ } };
  return { dismiss, undo: () => { dismiss(); undo(); } };
}

/** Abzeichen gestaffelt nach der Bestätigung (5 s): in der Pausen-Pille, wenn sie gerade zu sehen ist (notify mit now), sonst als Toast. Rückgabe: Timer-IDs */
export function queueBadgeToasts(list, { startMs = 5200, gapMs = 4300, notify = null } = {}) {
  return (list || []).map((b, i) => setTimeout(() => {
    if (tryNotify(notify, { kind: 'accent', icon: 'star', title: 'Neues Abzeichen', sub: b.label, ms: BADGE_MS, now: true })) return;
    toast({ text: `Abzeichen: ${b.label}`, ms: BADGE_MS });
  }, startMs + i * gapMs));
}
