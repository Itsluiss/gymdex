// GymDex – Tag-Sheet (SPEC §7): Trainingsart je Tag, Sätze des Tages nach Maschine, Essen-Zeile, Notiz.
// Wird vom Kalender und vom Wochenstreifen (Heute) geöffnet. Schreibt Tage NUR über core/workout.js.

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, openSheet, chips, listRow, thumb, button, toast, caption } from '../core/ui.js';
import { today, isToday, fmtDay, dayKey } from '../core/dates.js';
import { TRAINING_TYPES, typeLabel } from '../core/constants.js';
import { fmtSet, fmtVolume, fmtKcal, fmtG, fmtInt } from '../core/format.js';
import { dayByMachine, daySummary, daySums, inferType } from '../core/stats.js';
import { setDayType, restoreDay, setDayNote } from '../core/workout.js';
import { openMachinePicker } from './machinePicker.js';
import { openSetSheet } from './setSheet.js';

const AUTO_CLOSE_MS = 600;   // Sheet schließt sich nach einem Chip-Tipp, wenn der Tag keine Sätze hat
const NOTE_MAX = 200;

/** Wirksame Trainingsart eines Tages: gesetzter Typ, sonst aus den Sätzen abgeleitet. */
function dayState(date) {
  const day = store.dayOf(date);
  const sets = store.setsOn(date);
  const hasSets = sets.length > 0;
  if (day && day.type) return { day, hasSets, type: day.type, source: day.typeSource === 'manual' ? 'manual' : 'auto' };
  if (hasSets) return { day, hasSets, type: inferType(date), source: 'auto' };
  return { day, hasSets, type: null, source: null };
}

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

/** Notiz schreiben; eine leere Notiz an einem Tag ohne Typ und ohne Sätze lässt keinen leeren Datensatz zurück. */
function putNote(date, note) {
  setDayNote(date, note);
  if (!note) { const d = store.dayOf(date); if (d && !d.type && !store.setsOn(date).length) setDayType(date, null); }
}

/**
 * Tag-Sheet öffnen (Sheet half, damit das Kästchen im Kalender sichtbar bleibt).
 * onChange() wird nach jeder Änderung (Typ, Notiz, Satz) aufgerufen. Rückgabe: Sheet-Handle.
 */
export function openDaySheet(date = today(), { onChange = null } = {}) {
  date = date instanceof Date ? dayKey(date) : String(date || today()).slice(0, 10);
  const future = date > today();
  const body = el('div', { class: 'daysheet stack-lg' });
  let off = null;
  let closed = false;
  let closeTimer = 0;
  let pendingRender = false;   // Store-Änderung kam, während in der Notiz getippt wurde
  let ownWrite = false;        // eigene Notiz-Änderung läuft gerade (kein Neuaufbau nötig)
  let noteInput = null;
  let noteInitial = '';        // gespeicherte Notiz, mit der das Feld aufgebaut wurde (ungleich → ungespeicherter Entwurf)
  let chipScroll = 0;          // Scrollposition der Chip-Reihe über Re-Renders hinweg behalten

  const handle = openSheet({
    title: fmtDay(date) + (isToday(date) ? ' · Heute' : ''),
    size: 'half',
    content: body,
    footer: future ? null : button(isToday(date) ? 'Satz' : 'Satz nachtragen', { kind: 'secondary', icon: 'plus', full: true, onClick: addSet }),
    className: 'daysheet-sheet',
    onClose: () => { closed = true; clearTimeout(closeTimer); if (off) off(); flushNote(); },
  });

  function changed() {
    try { onChange && onChange(); } catch (e) { console.error('[daySheet] onChange', e); }
  }

  // ---------- Trainingsart ----------
  function onChip(id, prev, state) {
    let text, prevCopy;
    if (id === prev) {
      if (!state.hasSets) { prevCopy = setDayType(date, null); text = 'Nicht trainiert'; }
      else if (state.source === 'manual') {
        prevCopy = setDayType(date, null);   // mit Sätzen → zurück auf automatisch
        const t = (store.dayOf(date) || {}).type;
        text = t ? `Automatisch: ${typeLabel(t)}` : 'Automatisch erkannt';
      } else { prevCopy = setDayType(date, id); text = `Tag markiert: ${typeLabel(id)}`; }   // auto → fest
    } else {
      prevCopy = setDayType(date, id);
      text = `Tag markiert: ${typeLabel(id)}`;
    }
    toast({ text, actionLabel: 'Rückgängig', onAction: () => restoreDay(date, prevCopy) });
    changed();
    if (!store.setsOn(date).length) {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => handle.close(), AUTO_CLOSE_MS);
    }
  }

  // ---------- Notiz ----------
  /** Eigene Schreibaktion: das Sheet wird nicht neu aufgebaut (Feld und Chips bleiben stehen), nur das Feld folgt dem Wert. */
  function writeNote(note) {
    ownWrite = true;
    try { putNote(date, note); } finally { ownWrite = false; }
    noteInitial = note;
    if (noteInput) noteInput.value = note;
  }
  function saveNote(raw) {
    const note = String(raw || '').trim().slice(0, NOTE_MAX);
    const day = store.dayOf(date);
    const prev = day ? day.note || '' : '';
    if (note !== prev) {
      writeNote(note);
      toast({ text: note ? 'Notiz gespeichert' : 'Notiz gelöscht', actionLabel: 'Rückgängig', onAction: () => (closed ? putNote(date, prev) : writeNote(prev)) });
      changed();
    } else if (noteInput) noteInput.value = note;
    if (pendingRender && !closed) render();
  }
  /** Ungespeicherten Text beim Schließen sichern – blur kommt nicht immer (z. B. Fokus-Verlust durch ein Sheet darüber). */
  function flushNote() { if (noteInput && !future) saveNote(noteInput.value); }

  // ---------- Satz nachtragen ----------
  function addSet() {
    clearTimeout(closeTimer);   // Sheet soll unter dem Wähler/Satz-Sheet offen bleiben
    openMachinePicker({
      onPick: (pick) => {
        if (!pick) return;
        openSetSheet({
          machineId: pick.machineId || null,
          newMachine: pick.newMachine || null,
          date,
          status: pick.newMachine ? 'new' : 'manual',
          onSaved: () => changed(),
        });
      },
    });
  }

  // ---------- Aufbau ----------
  function render() {
    pendingRender = false;
    const state = dayState(date);
    const parts = [];

    // 1) Trainiert: Chips (Einzelauswahl, grün = trainiert)
    if (future) {
      parts.push(caption('Dieser Tag liegt noch in der Zukunft.'));
    } else {
      const items = TRAINING_TYPES.map((t) => ({ id: t.id, label: t.label, sub: t.id === state.type && state.source === 'auto' ? 'auto' : null }));
      const row = chips({ items, value: state.type, accent: true, scroll: true, onChange: (id, prev) => onChip(id, prev, state) });
      row.el.addEventListener('scroll', () => { chipScroll = row.el.scrollLeft; }, { passive: true });
      parts.push(el('div', { class: 'stack daysheet-section' }, el('div', { class: 'daysheet-label' }, 'Trainiert:'), row.el));
      requestAnimationFrame(() => { if (chipScroll) row.el.scrollLeft = chipScroll; });
    }

    // 2) Sätze des Tages nach Maschine
    if (state.hasSets) {
      const sum = daySummary(date);
      const line = `${plural(sum.sets, 'Satz', 'Sätze')} · ${plural(sum.machines, 'Maschine', 'Maschinen')}` + (sum.volume > 0 ? ` · ${fmtVolume(sum.volume)}` : '');
      const rows = dayByMachine(date).map((g) => listRow({
        thumb: thumb(g.machine ? g.machine.thumb : null, { size: 40 }),
        title: g.machine ? g.machine.name : 'Unbekannte Maschine',
        meta: g.sets.map((s) => fmtSet(s.weight, s.reps)).join(' · '),
        right: g.volume > 0 ? fmtVolume(g.volume) : null,
        tag: g.hasPR ? 'PR' : null,
        onClick: g.machine ? () => { handle.close(); navigate('/dex/' + g.machineId); } : null,
      }));
      parts.push(el('div', { class: 'stack daysheet-section' }, el('div', { class: 'daysheet-label tnum' }, line), el('div', { class: 'list daysheet-list' }, rows)));
    }

    // 3) Essen des Tages
    const food = daySums(date);
    if (food.count > 0) parts.push(el('div', { class: 'daysheet-food tnum' }, `Essen: ${fmtKcal(food.kcal)} · ${fmtG(food.protein, 0)} Protein`));

    // 4) Notiz (speichert beim Verlassen des Felds); ein ungespeicherter Entwurf überlebt den Neuaufbau
    if (future) noteInput = null;
    else {
      const stored = (state.day && state.day.note) || '';
      const draft = noteInput && noteInput.value !== noteInitial ? noteInput.value : null;
      noteInitial = stored;
      noteInput = el('input', {
        class: 'text-input-inline daysheet-note', placeholder: 'Notiz hinzufügen…', value: draft !== null ? draft : stored,
        maxlength: NOTE_MAX, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Notiz',
        onBlur: (e) => saveNote(e.target.value),
        onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      });
      parts.push(noteInput);
    }

    body.replaceChildren(...parts);
  }

  render();
  off = store.onStores(['sets', 'workoutDays', 'foodEntries', 'machines'], () => {
    if (ownWrite) return;   // eigene Notiz-Änderung: sonst hat sich nichts geändert
    if (noteInput && document.activeElement === noteInput) { pendingRender = true; return; }   // Tippen nicht unterbrechen
    render();
  });
  return handle;
}
