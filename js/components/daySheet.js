// GymDex – Tag-Sheet (SPEC §7, Redesign-Spec §3.6/§3.9): Trainingsart je Tag (Chips Limette = Fakt), Kennzahl-Leiste des Trainings (Volumen · Sätze ·
// Maschinen), Sätze des Tages nach Maschine, Essen-Zeile, Notiz-Feld. Wird vom Kalender und von der Datumsleiste (Heute) geöffnet. Schreibt Tage NUR über
// core/workout.js.

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, openSheet, chips, listRow, thumb, button, toast, caption, overline, label, icon, machineMeta, dayMeta } from '../core/ui.js';
import { today, isToday, fmtDay, dayKey } from '../core/dates.js';
import { TRAINING_TYPES } from '../core/constants.js';
import { fmtInt, fmtKcal, fmtMacro, fmtVolumeParts, ELLIPSIS } from '../core/format.js';
import { dayByMachine, daySummary, daySums, inferType, machineLine } from '../core/stats.js';
import { setDayType, markDayType, restoreDay, setDayNote } from '../core/workout.js';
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

/**
 * Kennzahl-Leiste des Trainings (calendar.css .daysheet-figs, EINE Fläche wie die Nährwert-Leiste im Mahlzeit-Sheet): Zahl 28/900 mit kleiner Einheit,
 * darunter das Versal-Label – „6.780 kg / VOLUMEN · 13 / SÄTZE · 6 / MASCHINEN“. sum = stats.daySummary. Volumen nach der Tagesregel (format.fmtVolumeParts
 * ohne Tonnen-Zwang wie stats.dayMetaParts: kg bis 9.999, ab 10 t in t); ohne Volumen (nur Körpergewicht/Cardio) nur Sätze · Maschinen.
 */
function figures(sum) {
  const cell = (num, unit, name) => el('div', { class: 'daysheet-fig' },
    el('span', { class: 'daysheet-fig-num tnum' }, num, unit ? el('span', { class: 'stat-unit' }, unit) : null),
    label(name));
  const vol = sum.volume > 0 ? fmtVolumeParts(sum.volume) : null;
  return el('div', { class: 'daysheet-figs' },
    vol ? cell(vol.value, vol.unit, 'Volumen') : null,
    cell(fmtInt(sum.sets), null, sum.sets === 1 ? 'Satz' : 'Sätze'),
    cell(fmtInt(sum.machines), null, sum.machines === 1 ? 'Maschine' : 'Maschinen'));
}

/** Notiz schreiben; eine leere Notiz an einem Tag ohne Typ und ohne Sätze lässt keinen leeren Datensatz zurück. */
function putNote(date, note) {
  setDayNote(date, note);
  if (!note) { const d = store.dayOf(date); if (d && !d.type && !store.setsOn(date).length) setDayType(date, null); }
}

/**
 * Tag-Sheet öffnen (Sheet half, damit das Kästchen im Kalender bzw. der Tag der Datumsleiste sichtbar bleibt; auf niedrigen Bildschirmen ≤ 700 px misst
 * es sich am Inhalt – mindestens halb, oben bleiben 220 px frei (das Kalender-Kästchen der ersten Zeile wird dabei verdeckt) –, damit die Kennzahl-Leiste nie an der Fußkante endet: calendar.css).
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

  const handle = openSheet({
    title: fmtDay(date) + (isToday(date) ? ' · Heute' : ''),
    size: 'half',
    content: body,
    footer: future ? null : button(isToday(date) ? 'Satz loggen' : 'Satz nachtragen', { kind: 'primary', icon: 'plus', full: true, onClick: addSet }),   // Hauptaktion = Türkis wie in jedem Sheet-Fuß
    className: 'daysheet-sheet',
    onClose: () => { closed = true; clearTimeout(closeTimer); if (off) off(); flushNote(); },
  });

  function changed() {
    try { onChange && onChange(); } catch (e) { console.error('[daySheet] onChange', e); }
  }

  // ---------- Trainingsart ----------
  // Anderer Chip → diese Art fest. Gewählter Chip noch einmal: ohne Sätze bzw. fest gesetzt → Markierung weg (mit Sätzen erkennt der Tag sich wieder selbst),
  // automatisch erkannt → festhalten. Bestätigung aus EINER Quelle mit den Tagesart-Chips auf Heute (workout.markDayType: Eyebrow „Tag markiert“ /
  // „Automatisch erkannt“ + Art, sonst „Nicht trainiert“), bei laufender Pause in der Pille als Titel + Unterzeile – kein 190-px-Satz als Pillentitel
  function onChip(id, prev, state) {
    const unmark = id === prev && (!state.hasSets || state.source === 'manual');
    const r = markDayType(date, unmark ? null : id);
    toast({ eyebrow: r.eyebrow, text: r.text, actionLabel: 'Rückgängig', onAction: () => restoreDay(date, r.prevCopy) });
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

    // 1) Trainiert: Chips (Einzelauswahl; gewählt = Limette, weil Fakt „trainiert“ – chips({ accent: true })) als Umbruch-Reihe (chips({ fit })): alle sieben
    //    Arten stehen ganz im Bild, auch die gewählte – bei 375 px „Push · Pull · Beine · Oberkörper“ über „Ganzkörper · Cardio · Andere“, die Chips füllen
    //    jede Zeile randbündig; nichts läuft hinter den Rand, kein Scrollen in einem Sheet, das nur diese eine Frage stellt (320 px: 3 + 2 + 2).
    //    Automatisch erkannt steht in der Overline („TRAINIERT · AUTOMATISCH ERKANNT“, dieselben Worte wie das Eyebrow auf Heute) statt als „auto“ am Chip:
    //    der Zusatz machte einen Chip ≈ 33 px breiter – bei 375 px rutschte dann „Andere“ allein in eine dritte Zeile
    if (future) {
      parts.push(caption('Dieser Tag liegt noch in der Zukunft.'));
    } else {
      const items = TRAINING_TYPES.map((t) => ({ id: t.id, label: t.label }));
      const row = chips({ items, value: state.type, accent: true, fit: true, onChange: (id, prev) => onChip(id, prev, state) });
      parts.push(overline(state.type && state.source === 'auto' ? 'Trainiert · automatisch erkannt' : 'Trainiert', row.el));
    }

    // 2) Sätze des Tages nach Maschine. Ab 2 Maschinen führt die Kennzahl-Leiste (figures: „6.780 kg / VOLUMEN“, Sätze, Maschinen) die Liste – die einzige
    //    Zahl des Tages steht groß statt als 11-px-Zeile; 8 px darunter (.stack) die Zeilen, keine Overline dazwischen (die Labels der Leiste sind der Kopf).
    //    Bei EINER Maschine zeigt ihre Zeile Sätze und Volumen selbst → keine Leiste, nur die Overline „TRAINING“ (ui.dayMeta, rowsShowVolume), keine Zahl
    //    doppelt. Zeile je Maschine = ui.machineMeta wie auf Heute: „2 Sätze · bester 72,5 × 8“, mit Rekord „2 Sätze · [PR] 172,5 × 8“ (der Rekord steht
    //    genau einmal, kein Tag am Namen, kein „bester“), Körpergewicht „bester 12 Wdh.“, Cardio „Stufe 8“ mit „20 min“; Volumen rechts
    if (state.hasSets) {
      const sum = daySummary(date);
      const rows = dayByMachine(date).map((g) => {
        const line = machineLine(g);
        return listRow({
          thumb: thumb(g.machine ? g.machine.thumb : null, { size: 44 }),
          title: g.machine ? g.machine.name : 'Unbekannte Maschine',
          meta: machineMeta(line),
          right: line.right,
          onClick: g.machine ? () => { handle.close(); navigate('/dex/' + g.machineId); } : null,
        });
      });
      const list = el('div', { class: 'list daysheet-list' }, rows);
      parts.push(sum.machines >= 2 ? el('div', { class: 'stack' }, figures(sum), list) : overline(dayMeta(sum, { rowsShowVolume: true }), list));
    }

    // 3) Essen des Tages: eine Zeile im Rhythmus der Maschinenzeilen (44-px-Kachel mit Besteck · „Essen“ · Protein · Kalorien rechts), nicht tippbar;
    //    Summen aus den angezeigten Eintragswerten (stats.daySums), Protein nach der EINEN Makro-Rundung (format.fmtMacro: „105 g“, „6,8 g“)
    const food = daySums(date);
    if (food.count > 0) {
      const tile = el('div', { class: 'thumb thumb-placeholder', style: { width: '44px', height: '44px', borderRadius: '12px' }, 'aria-hidden': 'true' }, icon('utensils', { size: 22 }));
      parts.push(el('div', { class: 'list daysheet-food' },
        listRow({ thumb: tile, title: 'Essen', meta: `${fmtMacro(food.protein)} Protein`, right: fmtKcal(food.kcal) })));
    }

    // 4) Notiz als .field (speichert beim Verlassen des Felds); ein ungespeicherter Entwurf überlebt den Neuaufbau
    if (future) noteInput = null;
    else {
      const stored = (state.day && state.day.note) || '';
      const draft = noteInput && noteInput.value !== noteInitial ? noteInput.value : null;
      noteInitial = stored;
      noteInput = el('input', {
        class: 'field daysheet-note', type: 'text', placeholder: 'Notiz hinzufügen' + ELLIPSIS, value: draft !== null ? draft : stored,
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
