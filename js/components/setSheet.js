// GymDex – Satz-Sheet (SPEC §2.3): das eine Formular für Sätze. Öffnet sich aus Scanner, Dex, Heute und Kalender.
// Sätze/Maschinen werden NUR über core/workout.js geschrieben (einzige Ausnahmen: Schrittweite und Kartenbild
// direkt am Maschinen-Objekt, weil workout.js dafür keine Funktion hat – siehe Bericht).

import * as store from '../core/store.js';
import { el, clear, append, button, iconButton, morph, haptic, openSheet, toast, stepper, chips, thumb, listRow } from '../core/ui.js';
import { logSet, undoLogSet, deleteSet, restoreSet, updateSet, findMachineByName } from '../core/workout.js';
import { machineStats, prefillFor, lastSessionBefore } from '../core/stats.js';
import { fmtSet, fmtNum, fmtInt, fmtDuration } from '../core/format.js';
import { today, fmtDay, diffDays, weekdayIndex, WEEKDAYS_SHORT } from '../core/dates.js';
import { MUSCLES, CATEGORIES, STANDARD_MACHINES, LIMITS, nameNorm } from '../core/constants.js';
import { openMachinePicker, fixSheetClose } from './machinePicker.js';

const STATUS_TEXT = { recognized: 'Erkannt', unsure: 'Unsicher – stimmt das?', new: 'Neue Maschine', manual: 'Manuell', recognizing: 'Erkenne…' };
const CONFIDENCE_OK = 0.7;
const REST_MAX_MS = 30 * 60 * 1000;   // Pausenzähler nur, solange der letzte Satz < 30 min her ist
const MORPH_MS = 1200;
const CTX_MAX_SETS = 6;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isDateKey = (s) => DATE_RE.test(String(s || ''));
const cleanMuscles = (list) => (Array.isArray(list) ? list.filter((m) => MUSCLES.includes(m)) : []);
const cleanCategory = (c) => (CATEGORIES.includes(c) ? c : 'Maschine');
const stdByName = (name) => { const n = nameNorm(name); return n ? STANDARD_MACHINES.find((s) => nameNorm(s.name) === n) || null : null; };
/** Satz-Text; Cardio (should): Stufe/Minuten statt kg/Wdh. */
function fmtSetFor(machine, weight, reps, long = false) {
  if (machine && machine.category === 'Cardio') return long ? `Stufe ${fmtNum(weight, 0)} · ${fmtInt(reps)} Min.` : `St. ${fmtNum(weight, 0)} · ${fmtInt(reps)} min`;
  return fmtSet(weight, reps, long);
}
/** „(Mo)“ innerhalb der letzten 7 Tage, sonst „(12. Dez.)“ */
function relLabel(key) {
  const n = diffDays(key, today());
  return n >= 0 && n < 7 ? WEEKDAYS_SHORT[weekdayIndex(key)] : fmtDay(key, { weekday: false });
}

/**
 * Satz-Sheet öffnen. Siehe DEV.md für die Parameter. Rückgabe: Sheet-Handle + setRecognition(aiResult|null, {caption}).
 * setRecognition(null) → Wähler mit Foto (caption Standard „KI nicht erreichbar – wähle selbst“, caption:null = ohne Hinweis).
 */
export function openSetSheet({
  machineId = null, newMachine = null, photo = null, thumb: thumbURL = null, aiImage = null,
  date = today(), status = 'manual', alternatives = [], onSaved = null, onClose = null,
} = {}) {
  // ---------- Zustand ----------
  const st = {
    machineId: machineId && store.machine(machineId) ? machineId : null,
    newMachine: { name: '', muscles: [], category: 'Maschine' },
    snapshot: null,                 // zuletzt bekannte Maschinendaten (falls die Maschine per Rückgängig verschwindet)
    photo: photo || null, thumb: thumbURL || null, aiImage: aiImage || null,
    date: isDateKey(date) && date <= today() ? date : today(),
    status: status === 'recognizing' ? 'recognizing' : 'manual',
    alternatives: Array.isArray(alternatives) ? alternatives.filter((a) => a && (a.matchId || a.name)) : [],
    showAlts: false,
    chosen: false,                  // Nutzer hat selbst gewählt → späte KI-Antwort wird ignoriert
    editingId: null, editBackup: null,
    newStepKg: null, savedTs: 0,
  };
  if (newMachine) st.newMachine = { name: String(newMachine.name || '').trim(), muscles: cleanMuscles(newMachine.muscles), category: cleanCategory(newMachine.category) };
  if (st.status !== 'recognizing') {
    if (st.machineId) {
      st.status = ['recognized', 'unsure', 'manual'].includes(status) ? status : 'manual';
      st.showAlts = st.status === 'unsure' && st.alternatives.length > 0;
    } else if (newMachine) st.status = 'new';
  }
  let closed = false, morphing = false, wStep = null, rStep = null, timer = 0, off = null;

  // ---------- DOM ----------
  const root = el('div', { class: 'sset' });
  const headEl = el('div', { class: 'sset-head' });
  const altEl = el('div', { class: 'sset-alts', hidden: true });
  const newEl = el('div', { class: 'sset-new stack', hidden: true });
  const ctxEl = el('div', { class: 'sset-context', hidden: true });
  const stepEl = el('div', { class: 'sset-steppers' });
  const setsEl = el('div', { class: 'sset-sets', hidden: true });
  root.append(headEl, altEl, newEl, ctxEl, stepEl, setsEl);
  const dupEl = el('div', { class: 'sset-dup', hidden: true });
  const nameInput = el('input', {
    class: 'text-input-inline sset-name-input', type: 'text', placeholder: 'Name der Maschine', inputmode: 'text', autocomplete: 'off',
    autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name der Maschine',
    onInput: (e) => { st.newMachine.name = e.target.value; updateDup(); },
    onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  });
  const primary = button('Satz speichern', { kind: 'primary', full: true, size: 'lg', onClick: onPrimary });
  const counter = el('div', { class: 'sset-counter' });
  const footer = el('div', { class: 'sset-foot' }, primary,
    el('div', { class: 'sset-footer-row' }, button('Fertig', { kind: 'text', onClick: () => handle.close() }), counter));
  const handle = openSheet({ size: 'auto', content: root, footer, showClose: false, className: 'sset-sheet', onClose: cleanup });

  // ---------- Hilfen ----------
  const currentMachine = () => (st.machineId ? store.machine(st.machineId) : null);
  const isCardio = () => { const m = currentMachine(); return m ? m.category === 'Cardio' : st.newMachine.category === 'Cardio'; };
  const daySets = () => (st.machineId ? store.setsFor(st.machineId).filter((s) => s.date === st.date).sort((a, b) => (a.ts || 0) - (b.ts || 0)) : []);
  const defaultValues = () => (isCardio() ? { weight: 5, reps: 20 } : { weight: 20, reps: 10 });
  function setValues(v) { if (!wStep || !rStep || !v) return; wStep.set(v.weight, { silent: true }); rStep.set(v.reps, { silent: true }); }
  function applyPrefill() {
    if (!st.machineId) { setValues(defaultValues()); return; }
    const p = prefillFor(st.machineId, st.date);
    setValues(p.source === 'default' ? defaultValues() : p);
  }
  function snapshot() {
    const m = currentMachine();
    if (m) st.snapshot = { name: m.name, muscles: (m.muscles || []).slice(), category: m.category || 'Maschine' };
  }
  /** Maschine verschwunden (z. B. Rückgängig der Anlage) → zurück in „Neue Maschine“ mit den letzten Daten */
  function ensureMachine() {
    if (!st.machineId || store.machine(st.machineId)) return false;
    const src = st.snapshot || {};
    st.machineId = null; st.status = 'new'; st.showAlts = false;
    st.newMachine = { name: String(src.name || ''), muscles: cleanMuscles(src.muscles), category: cleanCategory(src.category) };
    exitEdit(false);
    buildSteppers();
    return true;
  }

  // ---------- Stepper ----------
  function buildSteppers(values = null) {
    const m = currentMachine();
    const cardio = isCardio();
    const globalStep = Number(store.getSettings().stepKg) || 2.5;
    const step = cardio ? 1 : Number((m && m.stepKg) || st.newStepKg || globalStep) || 2.5;
    const cur = values || (wStep && rStep ? { weight: wStep.get(), reps: rStep.get() } : defaultValues());
    const disabled = st.status === 'recognizing';
    wStep = stepper({
      value: cur.weight, step, min: LIMITS.weight.min, max: LIMITS.weight.max, decimals: cardio ? 0 : 1, unit: cardio ? '' : 'kg',
      zeroLabel: cardio ? null : 'Körpergewicht', stepOptions: cardio ? null : [1, 2.5, 5], size: 'md', title: cardio ? 'Stufe' : 'Gewicht', disabled, onStepChange: saveStep,
    });
    rStep = stepper({
      value: cur.reps, step: cardio ? 5 : 1, min: LIMITS.reps.min, max: LIMITS.reps.max, decimals: 0, unit: cardio ? 'Min.' : 'Wdh.',
      size: 'md', title: cardio ? 'Minuten' : 'Wiederholungen', disabled,
    });
    clear(stepEl);
    stepEl.append(
      el('div', { class: 'sset-stepper' }, el('div', { class: 'stepper-label' }, cardio ? 'Stufe' : 'Gewicht'), wStep.el),
      el('div', { class: 'sset-stepper' }, el('div', { class: 'stepper-label' }, cardio ? 'Minuten' : 'Wdh.'), rStep.el));
  }
  /** Schrittweite: an der Maschine speichern; vor der Anlage gemerkt und mit angelegt */
  function saveStep(s) {
    const m = currentMachine();
    if (m) { m.stepKg = s; store.put('machines', m); } else st.newStepKg = s;
  }

  // ---------- Aufbau ----------
  function render() {
    root.classList.toggle('recognizing', st.status === 'recognizing');
    renderHead(); renderAlts(); renderNew(); renderContext(); renderSets(); updatePrimary(); updateCounter();
  }
  function renderHead() {
    clear(headEl);
    const m = currentMachine();
    const img = st.thumb || (m && m.thumb) || null;
    let nameNode;
    if (st.status === 'recognizing') nameNode = el('div', { class: 'sset-name' }, el('span', { class: 'shimmer sset-shimmer' }, 'Erkenne Maschine…'));
    else if (st.status === 'new') { nameInput.value = st.newMachine.name; nameNode = nameInput; }
    else nameNode = el('div', { class: 'sset-name' }, m ? m.name : 'Maschine wählen');
    const statusEl = el('div', { class: 'sset-status' },
      el('span', null, STATUS_TEXT[st.status] || 'Manuell'),
      st.date !== today() ? el('span', null, ` · für ${fmtDay(st.date)}`) : null);
    const changeBtn = button(st.status === 'recognizing' ? 'Selbst wählen' : 'Ändern', { kind: 'text', size: 'sm', onClick: () => openPicker() });
    const actions = el('div', { class: 'sset-head-actions' }, changeBtn, st.status === 'recognizing' ? null : iconButton('more', { label: 'Mehr', onClick: openMenu }));
    headEl.append(thumb(img, { size: 44, radius: 10 }), el('div', { class: 'sset-head-text' }, nameNode, statusEl, st.status === 'new' ? dupEl : null), actions);
    updateDup();
  }
  function updateDup() {
    if (st.status !== 'new') { dupEl.hidden = true; return; }
    const ex = findMachineByName(st.newMachine.name);
    dupEl.hidden = !ex;
    if (ex) dupEl.textContent = `„${ex.name}“ gibt es schon – der Satz landet dort.`;
  }
  function renderAlts() {
    clear(altEl);
    const show = st.showAlts && st.alternatives.length > 0 && st.status !== 'recognizing';
    altEl.hidden = !show;
    if (!show) return;
    altEl.append(chips({ items: altItems(), value: currentAltValue(), scroll: true, onChange: onAltPick }).el);
  }
  function renderNew() {
    clear(newEl);
    const show = st.status === 'new';
    newEl.hidden = !show;
    if (!show) return;
    const muscleChips = chips({ items: MUSCLES.map((x) => ({ id: x, label: x })), value: st.newMachine.muscles, multi: true, scroll: false, onChange: (ids) => { st.newMachine.muscles = ids; } });
    const catChips = chips({
      items: CATEGORIES.map((x) => ({ id: x, label: x })), value: st.newMachine.category, scroll: true,
      onChange: (id) => { const was = isCardio(); st.newMachine.category = id; if (isCardio() !== was) buildSteppers(defaultValues()); },
    });
    newEl.append(el('div', { class: 'field-label' }, 'Muskeln'), muscleChips.el, el('div', { class: 'field-label' }, 'Kategorie'), catChips.el);
  }
  /** „Letztes Mal (Mo): 80×8 · 80×8“ + „Rekord 85 kg × 6“ – Tipp kopiert die Werte in die Stepper */
  function renderContext() {
    clear(ctxEl);
    const m = currentMachine();
    if (!m || st.status === 'recognizing') { ctxEl.hidden = true; return; }
    const parts = [];
    const last = lastSessionBefore(m.id, st.date);
    if (last) {
      parts.push(el('span', null, `Letztes Mal (${relLabel(last.date)}):`));
      const shown = last.sets.slice(0, CTX_MAX_SETS);
      for (const s of shown) parts.push(el('button', { class: 'sset-ctx-set', type: 'button', onClick: () => setValues(s) }, fmtSetFor(m, s.weight, s.reps)));
      if (last.sets.length > shown.length) parts.push(el('span', null, `+${last.sets.length - shown.length}`));
    }
    const stats = machineStats(m.id);
    const best = stats.bestSet;
    if (best && Number(best.weight) > 0 && stats.sessionCount >= 2) {
      parts.push(el('button', { class: 'sset-ctx-pr', type: 'button', onClick: () => setValues(best) }, `Rekord ${fmtSetFor(m, best.weight, best.reps, true)}`));
    }
    ctxEl.hidden = parts.length === 0;
    append(ctxEl, parts);
  }
  /** Heutige Sätze dieser Maschine als Chips (neuester rechts); Tipp → Bearbeiten */
  function renderSets() {
    clear(setsEl);
    const m = currentMachine();
    const sets = m ? daySets() : [];
    setsEl.hidden = sets.length === 0;
    if (!sets.length) return;
    for (const s of sets) {
      setsEl.append(el('button', { class: 'chip', type: 'button', 'aria-pressed': String(st.editingId === s.id), onClick: () => toggleEdit(s) }, el('span', null, fmtSetFor(m, s.weight, s.reps))));
    }
    if (st.editingId) {
      setsEl.append(el('div', { class: 'sset-edit-actions' },
        button('Löschen', { kind: 'text', size: 'sm', onClick: () => { const s = store.get('sets', st.editingId); exitEdit(false); if (s) removeSet(s); } }),
        button('Abbrechen', { kind: 'text', size: 'sm', onClick: () => exitEdit(true) })));
    }
  }
  function updatePrimary() {
    if (morphing || closed) return;
    const label = st.status === 'recognizing' ? 'Erkenne…' : st.editingId ? `Satz ${editIndex()} ändern` : 'Satz speichern';
    clear(primary);
    primary.append(el('span', null, label));
    primary.disabled = st.status === 'recognizing';
  }
  function lastSetTs() { const sets = daySets(); return sets.length ? sets[sets.length - 1].ts || 0 : 0; }
  function updateCounter() {
    if (closed) return;
    let text = `Satz ${daySets().length + 1}`;
    const ts = lastSetTs();
    const age = ts ? Date.now() - ts : Infinity;
    if (ts && age < REST_MAX_MS && (st.date === today() || st.savedTs)) text += ` · vor ${fmtDuration(age / 1000)}`;
    counter.textContent = text;
  }

  // ---------- Bearbeiten ----------
  function toggleEdit(s) {
    if (st.editingId === s.id) { exitEdit(true); return; }
    if (!st.editingId) st.editBackup = { weight: wStep.get(), reps: rStep.get() };
    st.editingId = s.id;
    setValues(s);
    renderSets(); updatePrimary();
  }
  function exitEdit(restore) {
    if (!st.editingId) return;
    st.editingId = null;
    if (restore && st.editBackup) setValues(st.editBackup);
    st.editBackup = null;
    renderSets(); updatePrimary();
  }
  function editIndex() { const i = daySets().findIndex((s) => s.id === st.editingId); return i >= 0 ? i + 1 : 0; }
  function removeSet(s) {
    const removed = deleteSet(s.id);
    if (!removed) return;
    toast({ text: `Gelöscht · ${fmtSetFor(currentMachine(), removed.weight, removed.reps, true)}`, actionLabel: 'Rückgängig', onAction: () => restoreSet(removed) });
  }

  // ---------- Speichern ----------
  function onPrimary() {
    if (closed || morphing || st.status === 'recognizing') return;
    const weight = wStep.get(), reps = rStep.get();
    const m = currentMachine();
    if (st.editingId) {
      const id = st.editingId;
      const old = updateSet(id, { weight, reps });
      exitEdit(false);
      if (old) {
        toast({ text: `Geändert · ${fmtSetFor(m, weight, reps, true)}`, actionLabel: 'Rückgängig', onAction: () => updateSet(id, { weight: old.weight, reps: old.reps }) });
        doMorph('Geändert');
      }
      return;
    }
    if (!m && st.status !== 'new') { openPicker(); return; }
    const args = { date: st.date, weight, reps, photo: st.photo, thumb: st.thumb };
    if (m) args.machineId = m.id;
    else args.newMachine = { name: st.newMachine.name.trim(), muscles: st.newMachine.muscles.slice(), category: st.newMachine.category, stepKg: st.newStepKg };
    let res;
    try { res = logSet(args); } catch (e) { console.error('[setSheet] logSet', e); toast('Speichern fehlgeschlagen'); return; }
    const mach = res.machine;
    if (!m) { st.machineId = mach.id; st.status = 'manual'; st.showAlts = false; }
    snapshot();
    const long = fmtSetFor(mach, res.set.weight, res.set.reps, true);
    doMorph(res.isPR ? `Neuer Rekord · ${long}` : res.levelUp ? `Gespeichert · Level ${res.level}` : `Gespeichert · ${long}`, res.isPR);
    haptic();
    toast({ text: `Gespeichert · ${mach.name} ${long}`, actionLabel: 'Rückgängig', onAction: () => undoSave(res) });
    queueBadgeToasts(res.newBadges);
    st.savedTs = Date.now();
    if (onSaved) { try { onSaved(res); } catch (e) { console.error('[setSheet] onSaved', e); } }
    render();
  }
  function doMorph(text, pr = false) {
    morphing = true;
    morph(primary, text, { ms: MORPH_MS });
    if (pr) { primary.classList.add('sset-pr'); setTimeout(() => primary.classList.remove('sset-pr'), 400); }
    setTimeout(() => { morphing = false; updatePrimary(); }, MORPH_MS + 50);
  }
  function undoSave(res) {
    undoLogSet(res);
    if (!closed) { ensureMachine(); render(); }
  }
  /** Abzeichen-Toasts erst nach dem Rückgängig-Toast (ein Toast ersetzt den anderen) */
  function queueBadgeToasts(list) {
    (list || []).forEach((b, i) => setTimeout(() => toast({ text: `Abzeichen: ${b.label}`, ms: 4000 }), 5200 + i * 4300));
  }

  // ---------- Maschine wechseln ----------
  function switchToMachine(id, newStatus, { keepAlts = false } = {}) {
    if (!store.machine(id)) return;
    st.machineId = id; st.status = newStatus; st.showAlts = keepAlts || newStatus === 'unsure';
    snapshot(); exitEdit(false);
    buildSteppers(); applyPrefill(); render();
  }
  function switchToNew(nm, { keepAlts = false } = {}) {
    const name = String((nm && nm.name) || '').trim();
    const existing = name ? findMachineByName(name) : null;
    if (existing) { switchToMachine(existing.id, 'manual', { keepAlts }); return; }
    let muscles = cleanMuscles(nm && nm.muscles);
    let category = cleanCategory(nm && nm.category);
    const std = stdByName(name);
    if (std && !muscles.length) { muscles = std.muscles.slice(); if (!(nm && nm.category)) category = std.category; }
    st.machineId = null; st.status = 'new'; st.showAlts = keepAlts;
    st.newMachine = { name, muscles, category };
    exitEdit(false);
    buildSteppers(defaultValues()); render();
  }
  function altItems() {
    const items = []; const seen = new Set();
    const add = (id, label) => { const k = nameNorm(label); if (!label || seen.has(k)) return; seen.add(k); items.push({ id, label }); };
    const cur = currentMachine();
    if (cur) add('m:' + cur.id, cur.name); else if (st.newMachine.name) add('n:' + nameNorm(st.newMachine.name), st.newMachine.name);
    for (const a of st.alternatives) {
      if (items.length >= 3) break;
      const m = a.matchId ? store.machine(a.matchId) : (a.name ? findMachineByName(a.name) : null);
      if (m) add('m:' + m.id, m.name); else if (a.name) add('n:' + nameNorm(a.name), a.name);
    }
    items.push({ id: 'other', label: 'Andere…' });
    return items;
  }
  const currentAltValue = () => { const cur = currentMachine(); return cur ? 'm:' + cur.id : 'n:' + nameNorm(st.newMachine.name); };
  function onAltPick(id) {
    if (id === 'other') { openPicker(); return; }
    if (id === currentAltValue()) return;
    st.chosen = true;
    if (id.startsWith('m:')) { switchToMachine(id.slice(2), 'unsure', { keepAlts: true }); return; }
    const norm = id.slice(2);
    const a = st.alternatives.find((x) => x.name && nameNorm(x.name) === norm);
    if (a) switchToNew({ name: a.name }, { keepAlts: true });
  }
  function openPicker(captionText = null) {
    st.chosen = true;
    let picked = false;
    const p = openMachinePicker({
      photo: st.photo, alternatives: st.alternatives, caption: captionText || null,
      onPick: (r) => { picked = true; applyPick(r); },
    });
    const abandoned = () => !picked && !closed && !currentMachine() && st.status !== 'new';   // ohne Maschine ergibt das Sheet keinen Sinn
    if (p && p.closed && typeof p.closed.then === 'function') p.closed.then(() => { if (abandoned()) handle.close(); });
    else if (!p && abandoned()) handle.close();
  }
  function applyPick(r) {
    if (closed || !r) return;
    if (r.machineId && store.machine(r.machineId)) switchToMachine(r.machineId, 'manual');
    else if (r.newMachine) switchToNew(r.newMachine);
  }
  /** KI-Ergebnis einordnen (SPEC §2.2). Späte Antworten nach eigener Wahl werden ignoriert. */
  function setRecognition(result, opts = {}) {
    if (closed || st.chosen || st.status !== 'recognizing') return;
    const name = String((result && result.name) || '').trim();
    if (!result || (!result.matchId && !name)) {
      const fallback = result ? 'Keine Maschine erkannt – wähle selbst' : 'KI nicht erreichbar – wähle selbst';
      openPicker(opts.caption !== undefined ? opts.caption : fallback);
      return;
    }
    st.alternatives = Array.isArray(result.alternatives) ? result.alternatives.filter((a) => a && (a.matchId || a.name)) : [];
    const match = result.matchId ? store.machine(result.matchId) : null;
    if (match) {
      if ((Number(result.confidence) || 0) >= CONFIDENCE_OK) { switchToMachine(match.id, 'recognized'); return; }
      // Unsicher: der Treffer bleibt als Chip wählbar, auch wenn der Nutzer erst eine Alternative antippt
      st.alternatives = [{ matchId: match.id, name: match.name }, ...st.alternatives.filter((a) => a.matchId !== match.id)];
      switchToMachine(match.id, 'unsure');
      return;
    }
    const existing = findMachineByName(name);
    if (existing) { switchToMachine(existing.id, 'recognized'); return; }
    switchToNew({ name, muscles: result.muscles, category: result.category });
  }

  // ---------- ··· Menü ----------
  function openMenu() {
    const m = currentMachine();
    const rows = [];
    if (st.photo && m && m.photo && m.photo !== st.photo) {
      rows.push(listRow({ title: 'Als Kartenbild verwenden', meta: 'Das neue Foto wird die Karte im Dex', chevron: false, onClick: () => { menu.close(); useAsCardImage(); } }));
    }
    const dateInput = el('input', {
      type: 'date', value: st.date, max: today(), 'aria-label': 'Datum',
      onChange: (e) => { const v = e.target.value; if (isDateKey(v) && v <= today()) { menu.close(); changeDate(v); } },
    });
    rows.push(listRow({ title: 'Datum ändern', meta: st.date === today() ? 'Heute' : fmtDay(st.date), right: dateInput }));
    const last = daySets().slice(-1)[0];
    if (last) rows.push(listRow({ title: 'Letzten Satz löschen', meta: fmtSetFor(m, last.weight, last.reps), chevron: false, onClick: () => { menu.close(); removeSet(last); } }));
    const menu = openSheet({ title: m ? m.name : (st.newMachine.name || 'Neue Maschine'), size: 'auto', content: el('div', { class: 'list sset-menu' }, rows) });
    fixSheetClose(menu);
  }
  function useAsCardImage() {
    const m = currentMachine();
    if (!m || !st.photo) return;
    const old = { photo: m.photo, thumb: m.thumb };
    m.photo = st.photo; m.thumb = st.thumb || m.thumb;
    store.put('machines', m);
    toast({ text: 'Kartenbild aktualisiert', actionLabel: 'Rückgängig', onAction: () => { const mm = store.machine(m.id); if (mm) { mm.photo = old.photo; mm.thumb = old.thumb; store.put('machines', mm); } } });
    if (!closed) renderHead();
  }
  function changeDate(v) { st.date = v; exitEdit(false); applyPrefill(); render(); }

  // ---------- Lebenszyklus ----------
  function cleanup() {
    closed = true;
    clearInterval(timer);
    if (off) off();
    if (onClose) { try { onClose(); } catch (e) { console.error('[setSheet] onClose', e); } }
  }

  snapshot();
  buildSteppers(defaultValues());
  applyPrefill();
  render();
  timer = setInterval(updateCounter, 1000);
  off = store.onStores(['sets', 'machines'], () => {
    if (closed) return;
    const changed = ensureMachine();
    if (st.editingId && !store.get('sets', st.editingId)) exitEdit(false);
    if (changed) render(); else { renderContext(); renderSets(); updatePrimary(); updateCounter(); }
  });
  // Ohne Maschine (und ohne neue Maschine) gleich den Wähler zeigen
  if (st.status === 'manual' && !st.machineId) requestAnimationFrame(() => { if (!closed) openPicker(); });

  return Object.assign(handle, { setRecognition });
}
