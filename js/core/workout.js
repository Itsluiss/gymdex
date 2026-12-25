// GymDex – Trainings-Logik: Satz speichern/ändern/löschen inkl. Maschine anlegen, Kartenbild, Tagesart, Rekord/Level/Abzeichen.
// Alle Views loggen Sätze NUR über diese Funktionen.

import * as store from './store.js';
import { machineStats, inferType, unlockedBadgeIds, badges } from './stats.js';
import { nameNorm, typeLabel } from './constants.js';
import { round1, clamp } from './format.js';
import { LIMITS } from './constants.js';

export function findMachineByName(name) {
  const n = nameNorm(name);
  if (!n) return null;
  return store.state.machines.find((m) => (m.nameNorm || nameNorm(m.name)) === n) || null;
}

/** Maschine anlegen (oder vorhandene mit gleichem Namen zurückgeben). photo/thumb = DataURLs oder null. */
export function createMachine({ name, muscles = [], category = 'Maschine', stepKg = null, photo = null, thumb = null }) {
  const clean = String(name || '').trim() || 'Unbenannte Maschine';
  const existing = findMachineByName(clean);
  if (existing) {
    if (photo && !existing.photo) { existing.photo = photo; existing.thumb = thumb; store.put('machines', existing); }
    return { machine: existing, created: false };
  }
  const machine = store.put('machines', { name: clean, nameNorm: nameNorm(clean), muscles: muscles.slice(), category, stepKg, photo, thumb, aliases: [] });
  return { machine, created: true };
}

/** Tagesart nachziehen: auto-Typ aus Sätzen; ohne Sätze wird ein auto-Tag entfernt (Notiz bleibt mit type:null). */
export function syncDayType(date) {
  const day = store.dayOf(date);
  const hasSets = store.setsOn(date).length > 0;
  if (!hasSets) {
    if (day && day.typeSource !== 'manual') {
      if (day.note) { day.type = null; store.put('workoutDays', day); } else store.remove('workoutDays', date);
    }
    return store.dayOf(date);
  }
  if (!day) return store.put('workoutDays', { date, type: inferType(date), typeSource: 'auto', note: '' });
  if (day.typeSource !== 'manual' || !day.type) { day.type = inferType(date); day.typeSource = 'auto'; store.put('workoutDays', day); }
  return day;
}

/** Trainingsart manuell setzen. typeId null = Markierung entfernen (bei Sätzen → zurück auf auto). Gibt den vorherigen Tag (Kopie) für Rückgängig zurück. */
export function setDayType(date, typeId) {
  const prev = store.dayOf(date);
  const prevCopy = prev ? { ...prev } : null;
  if (typeId) {
    store.put('workoutDays', { date, type: typeId, typeSource: 'manual', note: prev ? prev.note || '' : '' });
  } else if (store.setsOn(date).length) {
    store.put('workoutDays', { date, type: inferType(date), typeSource: 'auto', note: prev ? prev.note || '' : '' });
  } else if (prev && prev.note) {
    store.put('workoutDays', { ...prev, type: null, typeSource: 'auto' });
  } else if (prev) {
    store.remove('workoutDays', date);
  }
  return prevCopy;
}
/**
 * Tagesart setzen UND die EINE Bestätigung dazu (Heute: Tagesart-Chips, Tag-Sheet: Chips) – markDayType(date, id) → { eyebrow, text, prevCopy }:
 * Art ('push' …) → „Tag markiert“ + Art · 'auto' | 'none' | null → Markierung weg: mit Sätzen erkennt der Tag sich selbst („Automatisch erkannt“ + Art,
 * ohne erkennbare Art nur „Automatisch erkannt“), ohne Sätze „Nicht trainiert“ (diese beiden ohne Eyebrow, eyebrow: null). prevCopy → restoreDay(date, prevCopy)
 * für „Rückgängig“. Anzeige: toast({ eyebrow, text, actionLabel: 'Rückgängig', … }) – in der Pausen-Pille Titel = Eyebrow, Unterzeile = Art.
 */
export function markDayType(date, id) {
  const manual = id && id !== 'auto' && id !== 'none' ? id : null;
  const prevCopy = setDayType(date, manual);
  if (manual) return { eyebrow: 'Tag markiert', text: typeLabel(manual) || 'Training', prevCopy };
  if (!store.setsOn(date).length) return { eyebrow: null, text: 'Nicht trainiert', prevCopy };
  const t = (store.dayOf(date) || {}).type;
  const label = t ? typeLabel(t) : '';
  return label ? { eyebrow: 'Automatisch erkannt', text: label, prevCopy } : { eyebrow: null, text: 'Automatisch erkannt', prevCopy };
}
export function restoreDay(date, prevCopy) {
  if (prevCopy) store.put('workoutDays', prevCopy); else store.remove('workoutDays', date);
  syncDayType(date);
}
export function setDayNote(date, note) {
  const day = store.dayOf(date);
  const n = String(note || '').trim();
  if (day) {
    // leere Notiz + keine Markierung + keine Sätze → Datensatz ganz entfernen (sonst bleibt ein leerer Tag zurück)
    if (!n && !day.type && store.setsOn(date).length === 0) { store.remove('workoutDays', date); return; }
    day.note = n; store.put('workoutDays', day);
  } else if (n) store.put('workoutDays', { date, type: null, typeSource: 'auto', note: n });
}

/**
 * Satz speichern. Entweder machineId ODER newMachine {name, muscles, category, stepKg}.
 * photo/thumb (DataURLs) werden Kartenbild, wenn die Maschine noch keins hat (oder forcePhoto).
 * Rückgabe: { set, machine, createdMachine, isPR, levelUp, level, newBadges, firstSetOfDay }
 */
export function logSet({ machineId = null, newMachine = null, date = store.todayStr(), weight = 0, reps = 1, photo = null, thumb = null, forcePhoto = false, ts = Date.now() }) {
  const badgesBefore = unlockedBadgeIds();
  let machine = machineId ? store.machine(machineId) : null;
  let createdMachine = false;
  if (!machine) {
    const r = createMachine({ ...(newMachine || {}), photo, thumb });
    machine = r.machine; createdMachine = r.created;
  }
  const before = machineStats(machine.id);
  if (photo && (forcePhoto || !machine.photo)) { machine.photo = photo; machine.thumb = thumb || machine.thumb; store.put('machines', machine); }
  const firstSetOfDay = store.setsOn(date).length === 0;
  const set = store.put('sets', {
    machineId: machine.id, date, ts,
    weight: round1(clamp(Number(weight) || 0, LIMITS.weight.min, LIMITS.weight.max)),
    reps: Math.round(clamp(Number(reps) || 1, LIMITS.reps.min, LIMITS.reps.max)),
  });
  syncDayType(date);
  const after = machineStats(machine.id);
  const newBadges = badges().filter((b) => b.unlocked && !badgesBefore.has(b.id));
  return {
    set, machine, createdMachine,
    isPR: after.prIds.has(set.id),
    levelUp: after.level.level > before.level.level,
    level: after.level.level,
    newBadges, firstSetOfDay,
  };
}
/** Rückgängig für logSet */
export function undoLogSet(result) {
  if (!result || !result.set) return;
  store.remove('sets', result.set.id);
  if (result.createdMachine && store.setsFor(result.machine.id).length === 0) store.remove('machines', result.machine.id);
  syncDayType(result.set.date);
}
/** Satz löschen – gibt den Satz zurück (für Rückgängig via restoreSet) */
export function deleteSet(id) {
  const set = store.remove('sets', id);
  if (set) syncDayType(set.date);
  return set;
}
export function restoreSet(set) {
  if (!set) return;
  store.put('sets', set);
  syncDayType(set.date);
}
/** Satz ändern (Gewicht/Wdh./Datum/Maschine). Gibt Kopie des alten Satzes zurück. */
export function updateSet(id, patch) {
  const set = store.get('sets', id);
  if (!set) return null;
  const old = { ...set };
  if (patch.weight !== undefined) set.weight = round1(clamp(Number(patch.weight) || 0, LIMITS.weight.min, LIMITS.weight.max));
  if (patch.reps !== undefined) set.reps = Math.round(clamp(Number(patch.reps) || 1, LIMITS.reps.min, LIMITS.reps.max));
  if (patch.date) set.date = patch.date;
  if (patch.machineId) set.machineId = patch.machineId;
  store.put('sets', set);
  syncDayType(old.date);
  if (set.date !== old.date) syncDayType(set.date);
  return old;
}
/** Maschine löschen (mit Sätzen). Gibt {machine, sets} für Rückgängig zurück. */
export function deleteMachine(id) {
  const dates = new Set(store.setsFor(id).map((s) => s.date));
  const r = store.removeMachine(id);
  for (const d of dates) syncDayType(d);
  return r;
}
export function restoreMachine(r) {
  store.restoreMachine(r);
  for (const d of new Set((r.sets || []).map((s) => s.date))) syncDayType(d);
}
/** Zusammenführen: alle Sätze von fromId nach intoId; fromId wird gelöscht. */
export function mergeMachines(fromId, intoId) {
  const dates = new Set(store.setsFor(fromId).map((s) => s.date));
  store.mergeMachines(fromId, intoId);
  for (const d of dates) syncDayType(d);
}

// ---------- Pausen-Timer (reine Helfer, restTimer.js hält den Zustand in localStorage['gymdex.rest']) ----------
const REST_RESTORE_MS = 10 * 60 * 1000;   // nach Ablauf bleibt die Pille höchstens 10 min wiederherstellbar
/** Restzeit in ms (≥ 0) aus saved = {machineId, setId, weight, reps, startTs, endTs}; null/ungültig → 0 */
export function restRemaining(saved, now = Date.now()) {
  const end = Number(saved && saved.endTs);
  return Number.isFinite(end) ? Math.max(0, end - now) : 0;
}
/** Nach Neustart wiederherstellen? now < endTs + 10 min ∧ Satz existiert noch ∧ Maschine existiert */
export function restRestorable(saved, now = Date.now()) {
  if (!saved) return false;
  const end = Number(saved.endTs);
  if (!Number.isFinite(end) || now >= end + REST_RESTORE_MS) return false;
  return !!(saved.setId && store.get('sets', saved.setId) && saved.machineId && store.machine(saved.machineId));
}
