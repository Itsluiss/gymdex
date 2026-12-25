// GymDex – Satz-Sheet (SPEC §2.3, Redesign §3.9): das eine Formular für Sätze. Öffnet sich aus Scanner, Dex, Heute, Kalender und Pausen-Pille.
// Sätze/Maschinen werden NUR über core/workout.js geschrieben (einzige Ausnahmen: Schrittweite und Kartenbild
// direkt am Maschinen-Objekt, weil workout.js dafür keine Funktion hat – siehe Bericht).
// Twist §3: Progressions-Chip „↑ 82,5 × 8“ (insights.progressionFor) als erste Kontext-Gruppe „VORSCHLAG“ – heute schon geschafft (progressionFor.reached)
// → „✓ 82,5 × 8“ (neutraler Chip, nur der Haken in Limette; „geschafft“ steht im aria-label – so bleibt der Chip gleich breit) · Twist §4: Rückmeldung über
// setFeedback (Pillen-Bestätigung bzw. Rekord-Karte) · Twist §1: nach jedem heutigen Satz startet die Pausen-Pille (restTimer), die Fußzeile zeigt die Kapsel
// „◔ 1:12“ (Ring + Restzeit wie die Pille), solange sie läuft.
// Aufbau (Runde 4, Referenz 2): Kopf Thumb · Name ⌄ (Tipp = andere Maschine) · Unterzeile „Level 3 · Rekord 65 kg × 8“ (≤ 360 px und wo sie nicht passt
// „Level 3 · PR 65 × 8“; der Wert wird nie gekürzt; KI-Zustände als .tag) · ··· · „Fertig“ (iOS) → Kontext-Gruppen (Overline über gleich hohen Chips; der
// übernommene Vorschlag trägt eine zarte Türkis-Fläche) → zwei Wert-Kacheln (ui.stepperTiles: die Zahl über die volle Kachelbreite in EINER Größe für jede
// Maschine, − und + als Kapseln darunter) → Sätze des Tages (EINE waagerechte Reihe gefüllter Satz-Pillen wie im Dex-Detail; DER Rekord-Satz in Limette)
// → Fuß „Satz 3 speichern“ + Statuszeile (immer da – kein Springen beim ersten Satz; die Kapsel steht mittig, „Rückgängig“ kommt und geht bündig an der
// rechten Kante, ohne dass sie rückt).
// EIN Erfolgsmoment je Speichern, abgestuft: der Fuß-Morph – Rekord und Level-Aufstieg zweizeilig wie die „Good Job“-Karte der Referenz (Anlass als Versal-
// Overline über dem Ergebnis): Pokal „NEUER REKORD / 72,5 kg × 8“ (+ Level „NEUER REKORD · LEVEL 6 / 72,5 kg × 8“), Pfeil „GESPEICHERT · 70 × 8 /
// Level 6 erreicht“, beide im Ring auf Limette-Verlauf mit ruhigem Glow (scan.css .sset-pr); ein normaler Satz flach und einzeilig „✓ Gespeichert · 70 kg × 8“ /
// „✓ Geändert · …“ (Körpergewicht überall „12 Wdh.“ wie Kopf und Chips – morphSet). Danach steht in der Statuszeile für alle Fälle dasselbe – „◔ 1:30“ + 5 s
// „Rückgängig“. Der Rekord bleibt als Zustand (Kopfzeile, gefüllter Satz-Chip mit PR), nicht als zweite Meldung.

import * as store from '../core/store.js';
import { el, clear, append, button, iconButton, morph, openSheet, toast, stepper, stepperTiles, chips, thumb, listRow, icon, iconRing, overline, ring } from '../core/ui.js';
import { logSet, undoLogSet, deleteSet, restoreSet, updateSet, findMachineByName } from '../core/workout.js';
import { machineStats, prefillFor, lastSessionBefore } from '../core/stats.js';
import { progressionFor } from '../core/insights.js';
import { fmtSet, fmtNum, fmtInt, fmtMinutes, fmtDuration, fmtWhen, ELLIPSIS } from '../core/format.js';
import { today, fmtDayTitle } from '../core/dates.js';
import { MUSCLES, CATEGORIES, STANDARD_MACHINES, LIMITS, nameNorm } from '../core/constants.js';
import { openMachinePicker, fixSheetClose } from './machinePicker.js';
import * as restTimer from './restTimer.js';
import { snapshotBefore, afterSave, fmtSetFor, eyebrowFor } from './setFeedback.js';

// Nur KI-/Anlage-Zustände bekommen ein Tag in der Kopf-Unterzeile; „Erkannt“/„Manuell“ beschreiben stattdessen die Maschine (Level · Rekord)
const STATUS_TAG = { recognizing: `Erkenne${ELLIPSIS}`, unsure: 'Unsicher', new: 'Neu' };   // „Neu“ statt „Neue Maschine“: daneben passt „Vorhandene wählen“ in die 175-px-Spalte (375 px)
const CONFIDENCE_OK = 0.7;
const REST_MAX_MS = 30 * 60 * 1000;   // Pausenzähler nur, solange der letzte Satz < 30 min her ist
const MORPH_MS = 1200;
const UNDO_MS = 5000;                 // „Rückgängig“ in der Statuszeile + Limette-Umriss am neuen/geänderten Satz-Chip (= RECORD_MS der Rekord-Karte)
const CTX_MAX_SETS = 6;
const POP_MS = 400;                   // .pop dauert --dur-slow (320 ms): solange behält der neue Satz-Chip die Klasse auch bei Neu-Rendern
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isDateKey = (s) => DATE_RE.test(String(s || ''));
const cleanMuscles = (list) => (Array.isArray(list) ? list.filter((m) => MUSCLES.includes(m)) : []);
const cleanCategory = (c) => (CATEGORIES.includes(c) ? c : 'Maschine');
const stdByName = (name) => { const n = nameNorm(name); return n ? STANDARD_MACHINES.find((s) => nameNorm(s.name) === n) || null : null; };
// Tipp auf die Pausen-Pille öffnet das Satz-Sheet der Maschine (restTimer darf setSheet nicht importieren → Anmeldung hier)
restTimer.registerSheetOpener((opts) => openSetSheet(opts));
/** Kontext-Gruppe: Overline (ui.overline, 8 px) über einer Reihe gleich hoher Chips */
function ctxGroup(title, items) {
  const g = overline(title, el('div', { class: 'sset-ctx-chips' }, items));
  g.classList.add('sset-ctx-group');
  return g;
}
/** Kopf-Unterzeile einer vorhandenen Maschine in Teilen: { level „Level 3“, long „Rekord 65 kg × 8“, short „PR 65 × 8“ } (Körpergewicht „Rekord 12 Wdh.“ /
 *  „PR 12 Wdh.“, Cardio „Höchste Stufe 8“ / „PR Stufe 8“, ohne Stufe „Rekord 25 min“ / „PR 25 min“, ohne Satz „noch kein Satz“) – null ohne Statistik */
function describe(m) {
  let s = null;
  try { s = machineStats(m.id); } catch (e) { console.warn('[setSheet] machineStats', e); }
  if (!s) return null;
  const b = s.bestSet;
  const [long, short] = !b ? ['noch kein Satz', 'noch kein Satz']
    : m.category === 'Cardio' ? (Number(b.weight) > 0 ? [`Höchste Stufe ${fmtNum(b.weight, 0)}`, `PR Stufe ${fmtNum(b.weight, 0)}`] : [`Rekord ${fmtMinutes(b.reps)}`, `PR ${fmtMinutes(b.reps)}`])
      : Number(b.weight) > 0 ? [`Rekord ${fmtSet(b.weight, b.reps, true)}`, `PR ${fmtSet(b.weight, b.reps)}`]
        : [`Rekord ${fmtInt(b.reps)} Wdh.`, `PR ${fmtInt(b.reps)} Wdh.`];
  return { level: `Level ${s.level.level}`, long, short };
}
/** Unterzeile „Level 3 · Rekord 65 kg × 8“ als Flex-Reihe Level · Trenner · Wert (scan.css): kürzen darf nur das Level, der Wert nie; die Kurzform
 *  „PR 65 × 8“ zeigt CSS ≤ 360 px und neben einem KI-Tag (.sset-sub.has-tag) – Lang- und Kurzform liegen beide im DOM, sichtbar (und vorgelesen) ist eine */
function subLine(d) {
  const best = d.long === d.short ? d.long : [el('span', { class: 'sset-sub-long' }, d.long), el('span', { class: 'sset-sub-short' }, d.short)];
  return el('span', { class: 'sset-sub-text tnum' },
    el('span', { class: 'sset-sub-level' }, d.level), el('span', { class: 'sset-sub-sep', 'aria-hidden': 'true' }, '·'), el('span', { class: 'sset-sub-best' }, best));
}
/** Pillen-Text „65 × 8“; Körpergewicht „12 Wdh.“, Cardio „St. 8 · 20 min“ (= fmtSetFor kompakt) */
const chipText = (m, s) => fmtSetFor(m, s.weight, s.reps);
/** Satz im Fuß-Morph: lang „70 kg × 8“ (Cardio „Stufe 8 · 20 min“); Körpergewicht wie Kopf („Rekord 12 Wdh.“) und Chips „12 Wdh.“ – die Kachel darüber heißt
 *  dann „Körpergewicht“, und „Gespeichert · Körpergewicht × 12“ passte nicht in den Knopf (Ellipse schon bei 375 px) */
const morphSet = (m, w, r) => fmtSetFor(m, w, r, Number(w) > 0 || (!!m && m.category === 'Cardio'));
/** Waagerechte Reihe gescrollt (scrollLeft > 0) → .is-scrolled: links der lange weiche Auslauf (scan.css) statt eines harten Schnitts mitten in einem Chip */
const markScrolled = (row) => { if (row) row.classList.toggle('is-scrolled', row.scrollLeft > 1); };
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    newStepKg: null,
    popId: null, popUntil: 0,       // Chip des gerade gespeicherten Satzes erscheint mit .pop (Spec §5.3); zeitbegrenzt, weil Store-Events zwischendurch rendern
    flash: null,                    // { setId, undo, dismiss, until } – UNDO_MS nach Speichern/Ändern: „Rückgängig“ im Fuß, Limette-Umriss am Chip
  };
  if (newMachine) st.newMachine = { name: String(newMachine.name || '').trim(), muscles: cleanMuscles(newMachine.muscles), category: cleanCategory(newMachine.category) };
  if (st.status !== 'recognizing') {
    if (st.machineId) {
      st.status = ['recognized', 'unsure', 'manual'].includes(status) ? status : 'manual';
      st.showAlts = st.status === 'unsure' && st.alternatives.length > 0;
    } else if (newMachine) st.status = 'new';
  }
  let closed = false, morphing = false, wStep = null, rStep = null, timer = 0, off = null, morphTimer = 0;
  let tiles = null;   // ui.stepperTiles (Titel folgen den Werten, EINE Zahlgröße – app.css)
  let sugg = null;    // Vorschlag-Chip { el, n, done, label } – zeigt, ob seine Werte gerade eingestellt sind (syncSuggestion)
  let ctxFor = null, setsFor = null;   // Maschine (bzw. Maschine|Tag) der Kontext- und der HEUTE-Reihe: eine andere beginnt neu statt am Scrollstand der vorigen

  // ---------- DOM ----------
  const root = el('div', { class: 'sset' });
  const headEl = el('div', { class: 'sset-head' });
  const altEl = el('div', { class: 'sset-alts', hidden: true });
  const newEl = el('div', { class: 'sset-new stack', hidden: true });
  const ctxEl = el('div', { class: 'sset-context', hidden: true, onScroll: () => markScrolled(ctxEl) });
  const stepEl = el('div', { class: 'sset-values' });   // hält die .stepper-tiles (neu gebaut je Maschine)
  const setsEl = el('div', { class: 'sset-sets', hidden: true });
  root.append(headEl, altEl, newEl, ctxEl, stepEl, setsEl);
  // Kopfbreite beobachten (fitSub): die Kopfzeile hängt nicht vom Inhalt ab – das Umschalten der Unterzeile löst keine neue Messung aus
  const headRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!closed) fitSub(); }) : null;
  if (headRO) headRO.observe(headEl);
  const dupEl = el('div', { class: 'sset-dup', hidden: true });
  const nameInput = el('input', {
    class: 'text-input-inline sset-name-input', type: 'text', placeholder: 'Name der Maschine', inputmode: 'text', autocomplete: 'off',
    autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name der Maschine',
    onInput: (e) => { st.newMachine.name = e.target.value; updateDup(); },
    onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  });
  const primary = button('Satz speichern', { kind: 'primary', full: true, size: 'lg', onClick: onPrimary });
  // Zeile unter dem Primärknopf (immer 40 px hoch, auch leer): laufende Pause als Kapsel (Ring 22 + „1:29“; „Pause“ nur für VoiceOver) · „Letzter Satz vor 2:10“
  // · „Nachtrag · Gestern“ – mittig im Raster (scan.css) · nach dem Speichern/Ändern 5 s „Rückgängig“ bündig an der rechten Kante – beim Rekord genauso
  // (gefeiert hat ihn der Morph darüber); kommt und geht es, rückt die Kapsel nicht · im Bearbeiten stattdessen Löschen/Abbrechen über die ganze Zeile
  const restRing = ring({ value: 0, max: 1, size: 22, stroke: 3, className: 'sset-rest-ring' });
  restRing.el.setAttribute('aria-hidden', 'true');
  const footText = el('span', { class: 'sset-foot-text' });
  const footTime = el('span', { class: 'sset-foot-time tnum' });
  const footStatus = el('div', { class: 'sset-foot-status' }, restRing.el, footText, footTime);
  const undoBtn = button('Rückgängig', { kind: 'text', size: 'sm', className: 'sset-undo', onClick: () => undoFlash() });
  undoBtn.hidden = true;
  const editActions = el('div', { class: 'sset-edit-actions', hidden: true },
    button('Löschen', { kind: 'destructive', icon: 'trash', size: 'sm', onClick: () => { const s = store.get('sets', st.editingId); exitEdit(false); if (s) removeSet(s); } }),
    button('Abbrechen', { kind: 'text', size: 'sm', onClick: () => exitEdit(true) }));
  const footRow = el('div', { class: 'sset-foot-row' }, footStatus, undoBtn, editActions);
  const footer = el('div', { class: 'sset-foot' }, primary, footRow);
  const handle = openSheet({ size: 'auto', content: root, footer, showClose: false, className: 'sset-sheet', onClose: cleanup });

  // ---------- Hilfen ----------
  const currentMachine = () => (st.machineId ? store.machine(st.machineId) : null);
  const isCardio = () => { const m = currentMachine(); return m ? m.category === 'Cardio' : st.newMachine.category === 'Cardio'; };
  const daySets = () => (st.machineId ? store.setsFor(st.machineId).filter((s) => s.date === st.date).sort((a, b) => (a.ts || 0) - (b.ts || 0)) : []);
  const defaultValues = () => (isCardio() ? { weight: 5, reps: 20 } : { weight: 20, reps: 10 });
  function setValues(v) {
    if (!wStep || !rStep || !v) return;
    wStep.set(v.weight, { silent: true }); rStep.set(v.reps, { silent: true });
    syncValues();
  }
  /** Nach jeder Wertänderung (Knopf, Ziffernblock, Chip): Kachel-Titel sofort (0 kg → „Körpergewicht“; stepperTiles beobachtet die Zahlen zusätzlich
   *  selbst) und der Vorschlag-Chip zeigt, ob er gerade eingestellt ist */
  function syncValues() {
    if (tiles) tiles.sync();
    syncSuggestion();
  }
  /** Vorschlag „↑ 172,5 × 8“ übernommen (Stepper = Vorschlag) → .is-applied: nach dem Tipp sieht man, dass er gilt (vorher verriet es nur die Zahl) */
  function syncSuggestion() {
    if (!sugg || !wStep || !rStep) return;
    const on = !sugg.done && Number(wStep.get()) === Number(sugg.n.weight) && Number(rStep.get()) === Number(sugg.n.reps);
    sugg.el.classList.toggle('is-applied', on);
    sugg.el.setAttribute('aria-label', `${sugg.done ? 'Vorschlag geschafft' : on ? 'Vorschlag übernommen' : 'Vorschlag übernehmen'}: ${sugg.label}`);
  }
  /** Vorbelegung (1. Satz vom letzten Mal bzw. Standard) – auch als Startwerte neuer Kacheln */
  function prefillValues() {
    if (!st.machineId) return defaultValues();
    const p = prefillFor(st.machineId, st.date);
    return p.source === 'default' ? defaultValues() : p;
  }
  function applyPrefill() { setValues(prefillValues()); }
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
  /** Zwei Wert-Kacheln (ui.stepperTiles, Referenz 2: Eyebrow oben links, die Zahl groß über die volle Breite, − und + als Kapseln darunter – EINE Zahlgröße
   *  für jede Maschine, sie springt nie). Der Titel trägt die Einheit („Gewicht · kg“, bei 0 „Körpergewicht“, „Wiederholungen“; Cardio „Stufe“ / „Minuten“),
   *  das Schrittweiten-Tag „± 2,5“ sitzt rechts daneben. */
  function buildSteppers(values = null) {
    const m = currentMachine();
    const cardio = isCardio();
    const globalStep = Number(store.getSettings().stepKg) || 2.5;
    const step = cardio ? 1 : Number((m && m.stepKg) || st.newStepKg || globalStep) || 2.5;
    const cur = values || (wStep && rStep ? { weight: wStep.get(), reps: rStep.get() } : defaultValues());
    const disabled = st.status === 'recognizing';
    wStep = stepper({
      value: cur.weight, step, min: LIMITS.weight.min, max: LIMITS.weight.max, decimals: cardio ? 0 : 1, unit: cardio ? 'Stufe' : 'kg',
      zeroLabel: cardio ? null : 'Körpergewicht', stepOptions: cardio ? null : [1, 2.5, 5], size: 'md', title: cardio ? 'Stufe' : 'Gewicht', disabled,
      onChange: syncValues, onStepChange: saveStep,
    });
    rStep = stepper({
      value: cur.reps, step: cardio ? 5 : 1, min: LIMITS.reps.min, max: LIMITS.reps.max, decimals: 0, unit: cardio ? 'min' : 'Wdh.',
      size: 'md', title: cardio ? 'Minuten' : 'Wiederholungen', disabled, onChange: syncValues,
    });
    if (tiles) tiles.destroy();
    tiles = stepperTiles([
      { stepper: wStep, title: (v) => (cardio ? 'Stufe' : v === 0 ? 'Körpergewicht' : 'Gewicht · kg') },
      { stepper: rStep, title: cardio ? 'Minuten' : 'Wiederholungen' },
    ], { className: 'sset-tiles' });
    clear(stepEl);
    stepEl.append(tiles.el);
    syncSuggestion();
  }
  /** Schrittweite: an der Maschine speichern; vor der Anlage gemerkt und mit angelegt */
  function saveStep(s) {
    const m = currentMachine();
    if (m) { m.stepKg = s; store.put('machines', m); } else st.newStepKg = s;
  }

  // ---------- Aufbau ----------
  function render() {
    root.classList.toggle('recognizing', st.status === 'recognizing');
    renderHead(); renderAlts(); renderNew(); renderContext(); renderSets(); updatePrimary(); updateFoot();
  }
  /** Kopf: Thumb · Name (Tipp = andere Maschine, ⌄) über der Unterzeile · ··· · „Fertig“ ganz rechts (iOS-Muster).
   *  Die Unterzeile beschreibt die Maschine („Level 3 · Rekord 65 kg × 8“, subLine); nur KI-/Anlage-Zustände zeigen ein .tag (ERKENNE… · UNSICHER · NEU). */
  function renderHead() {
    clear(headEl);
    const m = currentMachine();
    const img = st.thumb || (m && m.thumb) || null;
    let nameNode;
    if (st.status === 'recognizing') nameNode = el('div', { class: 'sset-name' }, el('span', { class: 'shimmer sset-shimmer' }, `Erkenne Maschine${ELLIPSIS}`));
    else if (st.status === 'new') { nameInput.value = st.newMachine.name; nameNode = nameInput; }
    else {
      nameNode = el('button', { class: 'sset-name sset-name-btn', type: 'button', 'aria-label': m ? `${m.name}, andere Maschine wählen` : 'Maschine wählen', onClick: () => openPicker() },
        el('span', { class: 'sset-name-text' }, m ? m.name : 'Maschine wählen'), icon('chevronDown', { size: 16 }));
    }
    const tagText = STATUS_TAG[st.status] || '';
    const desc = m && st.status !== 'recognizing' && st.status !== 'new' ? describe(m) : null;
    const subAction = st.status === 'recognizing' ? 'Selbst wählen' : st.status === 'new' ? 'Vorhandene wählen' : '';
    const sub = el('div', { class: 'sset-sub' + (tagText ? ' has-tag' : '') },   // neben dem Tag („UNSICHER“) nur der Wert in Kurzform (scan.css)
      tagText ? el('span', { class: 'tag' }, tagText) : null,
      desc ? subLine(desc) : null,
      subAction ? button(subAction, { kind: 'text', size: 'sm', className: 'sset-sub-btn', onClick: () => openPicker() }) : null);
    const actions = el('div', { class: 'sset-head-actions' },
      st.status === 'recognizing' ? null : iconButton('more', { label: 'Mehr', size: 18, onClick: openMenu }),
      button('Fertig', { kind: 'text', className: 'sset-done', onClick: () => handle.close() }));
    headEl.append(thumb(img, { size: 44, radius: 12 }), el('div', { class: 'sset-head-text' }, nameNode, sub, st.status === 'new' ? dupEl : null), actions);
    updateDup();
    fitSub();
  }
  /** Passt „Level 3 · Rekord 102,5 kg × 10“ nicht in die Textspalte (375 px mit dreistelligem Rekord, „Level 12“), steht die Kurzform „Level 3 · PR 102,5 × 10“
   *  (.is-tight, scan.css) – gemessen wie amountSheet.toastSub, statt das Level auf „Le…“ zu kürzen. ≤ 360 px gilt die Kurzform ohnehin (Medienregel) */
  function fitSub() {
    const t = headEl.querySelector('.sset-sub-text');
    const lvl = t && t.querySelector('.sset-sub-level');
    if (!lvl || !t.querySelector('.sset-sub-short')) return;
    t.classList.remove('is-tight');
    const over = (n) => n.scrollWidth > n.clientWidth + 1;
    if (t.clientWidth > 0 && (over(lvl) || over(t))) t.classList.add('is-tight');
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
  /** Kontext-Gruppen, jede mit Overline über gleich hohen Chips: „VORSCHLAG“ (↑ nächster Schritt, Twist §3 – Türkis-Umriss = Aktion)
   *  · „LETZTES MAL · GESTERN“ (Sätze der letzten Einheit). Tipp kopiert die Werte in die Stepper, speichert nichts. Der Rekord steht in der Kopf-Unterzeile. */
  function renderContext() {
    clear(ctxEl);
    sugg = null;
    const m = currentMachine();
    if (!m || st.status === 'recognizing') { ctxEl.hidden = true; return; }
    const groups = [];
    if (!isCardio()) {
      let prog = null;
      try { prog = progressionFor(m.id, st.date); } catch (e) { console.warn('[setSheet] progressionFor', e); }
      if (prog && prog.next) {
        const n = prog.next;   // Körpergewicht (0) → „9 Wdh.“
        // Ziel am Satz-Tag schon erreicht (progressionFor.reached: ein Satz ≥ Vorschlag) → „✓ 67,5 × 8“ statt eines veralteten „↑“ – neutraler Chip, nur der Haken
        // in Limette: ein Zustand, gefeiert hat ihn der Fuß-Morph. „geschafft“ steht nur im aria-label (syncSuggestion): der Chip bleibt so breit wie vorher,
        // „LETZTES MAL“ daneben rückt beim Speichern nicht. Der nächste Schritt gilt erst fürs nächste Training (gerechnet mit der Einheit davor)
        const done = !!prog.reached;
        const chip = el('button', { class: 'chip sset-chip sset-chip-up tnum' + (done ? ' is-done' : ''), type: 'button', onClick: () => setValues(n) },
          icon(done ? 'check' : 'arrowUp', { size: 16 }), el('span', null, chipText(m, n)));
        sugg = { el: chip, n, done, label: fmtSetFor(m, n.weight, n.reps, true) };   // aria-label + „übernommen“ setzt syncSuggestion
        groups.push(ctxGroup('Vorschlag', [chip]));
      }
    }
    const last = lastSessionBefore(m.id, st.date);
    if (last) {
      const shown = last.sets.slice(0, CTX_MAX_SETS);
      const items = shown.map((s) => el('button', {
        class: 'chip sset-chip tnum', type: 'button', 'aria-label': `Übernehmen: ${fmtSetFor(m, s.weight, s.reps, true)}`, onClick: () => setValues(s),
      }, el('span', null, chipText(m, s))));
      if (last.sets.length > shown.length) items.push(el('span', { class: 'sset-chip-more tnum' }, `+${last.sets.length - shown.length}`));
      groups.push(ctxGroup(`Letztes Mal · ${fmtWhen(last.date)}`, items));   // „LETZTES MAL · GESTERN“ / „· VOR 3 TAGEN“ / „· 16. DEZ.“ (Versalien per .label)
    }
    ctxEl.hidden = groups.length === 0;
    append(ctxEl, groups);
    if (ctxFor !== m.id) { ctxFor = m.id; ctxEl.scrollLeft = 0; }   // andere Maschine: „VORSCHLAG“ steht wieder vorn
    markScrolled(ctxEl);
    syncSuggestion();
  }
  /** Sätze des Tages als EINE waagerechte Reihe gefüllter Satz-Pillen unter „HEUTE“ (wie die Trainingsliste im Dex-Detail; neuester rechts, Marke „PR“) –
   *  nie eine zweite Zeile, das Sheet springt nicht. Limette gefüllt = DER Rekord-Satz (stats.machineStats.recordId, dieselbe Regel wie im Dex-Detail: das
   *  erste Vorkommen des Rekordwerts – steht der Rekord noch aus dem ersten Training, gefüllt ohne PR-Marke) – nie „eben gespeichert“: der neue/geänderte
   *  Satz erscheint mit pop und trägt UNDO_MS nur einen Limette-Strich (solange „Rückgängig“ steht). Tipp → Bearbeiten (gewählt = Türkis; Löschen/Abbrechen
   *  stehen dann im Fuß). */
  function renderSets() {
    const key = `${st.machineId}|${st.date}`;
    const prevRow = setsFor === key ? setsEl.querySelector('.sset-sets-chips') : null;   // andere Maschine/anderer Tag = erstes Zeichnen
    const prevLeft = prevRow ? prevRow.scrollLeft : null;
    setsFor = key;
    clear(setsEl);
    const m = currentMachine();
    const sets = m ? daySets() : [];
    setsEl.hidden = sets.length === 0;
    if (!sets.length) return;
    let ms = null;
    try { ms = machineStats(m.id); } catch (e) { console.warn('[setSheet] machineStats', e); }
    const recordId = ms ? ms.recordId : null;
    const row = el('div', { class: 'chips chips-scroll sset-sets-chips', onScroll: () => markScrolled(row) });
    const now = Date.now();
    let added = false;
    sets.forEach((s, i) => {
      const pop = s.id === st.popId && now < st.popUntil;
      const fresh = !!st.flash && st.flash.setId === s.id && now < st.flash.until;
      if (pop) added = true;
      const pr = !!ms && ms.prIds.has(s.id);
      const top = !!recordId && s.id === recordId;   // gefüllt auch ohne PR (Rekord aus Training 1); die Marke „PR“ nur an PR-Sätzen
      const editing = st.editingId === s.id;
      row.append(el('button', {
        class: 'chip sset-chip tnum' + (top && !editing ? ' accent' : fresh ? ' is-new' : '') + (pop ? ' pop' : ''), type: 'button', 'aria-pressed': String(editing),
        'aria-label': `Satz ${i + 1}: ${fmtSetFor(m, s.weight, s.reps, true)}${top ? ', aktueller Rekord' : pr ? ', Rekord' : ''}, bearbeiten`, onClick: () => toggleEdit(s),
      }, el('span', null, chipText(m, s)), pr ? el('span', { class: 'tag accent' }, 'PR') : null));
    });
    setsEl.append(overline(fmtDayTitle(st.date), row));
    // neuer Satz → die Reihe gleitet vom alten Stand ans Ende, wo der neue Chip mit pop erscheint (reduzierte Bewegung: sie springt); erstes Zeichnen → gleich
    // ans Ende, wo der neueste steht; sonst den Stand halten (Tipp auf einen älteren Chip = Bearbeiten). Gescrollt → .is-scrolled (weicher Auslauf links)
    const target = () => (added || prevLeft === null ? Math.max(0, row.scrollWidth - row.clientWidth) : prevLeft);
    const glide = added && prevLeft !== null && typeof row.scrollTo === 'function' && !reduceMotion();
    row.scrollLeft = glide ? prevLeft : target();
    markScrolled(row);
    requestAnimationFrame(() => {
      if (!row.isConnected) return;
      const to = target();
      if (glide && Math.abs(to - row.scrollLeft) > 1) row.scrollTo({ left: to, behavior: 'smooth' });
      else row.scrollLeft = to;
      markScrolled(row);
    });
  }
  /** „Satz 3 speichern“ (der Zähler steckt im Knopf), im Bearbeiten „Satz 2 ändern“, während der Erkennung gesperrt „Erkenne …“ */
  function updatePrimary() {
    if (morphing || closed) return;
    const text = st.status === 'recognizing' ? `Erkenne${ELLIPSIS}` : st.editingId ? `Satz ${editIndex()} ändern` : `Satz ${daySets().length + 1} speichern`;
    clear(primary);
    primary.append(el('span', null, text));
    primary.disabled = st.status === 'recognizing';
  }
  function lastSetTs() { const sets = daySets(); return sets.length ? sets[sets.length - 1].ts || 0 : 0; }
  /** Laufendes „Rückgängig“-Fenster nach dem Speichern/Ändern (null, wenn vorbei oder der Satz schon weg ist) */
  function activeFlash() {
    const f = st.flash;
    return f && Date.now() < f.until && store.get('sets', f.setId) ? f : null;
  }
  /** Fußzeile: Bearbeiten → Löschen/Abbrechen · Nachtrag → „Nachtrag · Gestern“ · Pausen-Pille läuft → Kapsel Ring + „1:29“ · sonst „Letzter Satz vor 2:10“
   *  (< 30 min) · UNDO_MS nach dem Speichern/Ändern zusätzlich „Rückgängig“ (eigene Rasterspalte rechts). EINE Zeile für normalen Satz und Rekord: den Rekord
   *  trägt allein der Morph darüber (keine zweite Rekord-Meldung, die Pause fehlt nie). Die Zeile behält immer ihre Höhe, die Kapsel ihre Lage. */
  function updateFoot() {
    if (closed) return;
    const editing = !!st.editingId;
    const f = activeFlash();
    if (st.flash && !f) { st.flash = null; renderSets(); }   // Fenster vorbei → der neue Satz-Chip wird wieder ein normaler
    let text = '', time = '', frac = -1;
    if (!editing) {
      const rest = restTimer.isActive() ? restTimer.remainingMs() : 0;
      const ts = lastSetTs();
      const age = ts ? Date.now() - ts : Infinity;
      if (st.date !== today()) text = `Nachtrag · ${fmtDayTitle(st.date)}`;
      else if (rest > 0) { text = 'Pause'; time = fmtDuration(Math.ceil(rest / 1000)); frac = rest / Math.max(rest, restTimer.totalMs()); }
      else if (ts && age < REST_MAX_MS) { text = 'Letzter Satz vor'; time = fmtDuration(age / 1000); }
    }
    if (footText.textContent !== text) footText.textContent = text;
    if (footTime.textContent !== time) footTime.textContent = time;
    footStatus.classList.toggle('has-ring', frac >= 0);
    footText.classList.toggle('sr-only', frac >= 0);   // Kapsel = Ring + Restzeit wie die Pille und die Timer-Kapsel der Referenz; „Pause“ hört VoiceOver
    if (frac >= 0) restRing.set(frac, 1);
    footStatus.hidden = editing || !text;
    undoBtn.hidden = editing || !f;
    editActions.hidden = !editing;
  }
  /** „Rückgängig“ im Fuß: nach dem Speichern derselbe Weg wie auf der Pille/dem Toast (setFeedback-Handle – zieht deren Bestätigung zurück, damit kein zweites
   *  „Rückgängig“ bleibt), nach dem Ändern der alte Stand */
  function undoFlash() {
    const f = activeFlash();
    st.flash = null;
    if (f && typeof f.undo === 'function') { try { f.undo(); } catch (e) { console.error('[setSheet] Rückgängig', e); } }
    if (!closed) { renderSets(); updateFoot(); }
  }

  // ---------- Bearbeiten ----------
  function toggleEdit(s) {
    if (st.editingId === s.id) { exitEdit(true); return; }
    if (!st.editingId) st.editBackup = { weight: wStep.get(), reps: rStep.get() };
    st.editingId = s.id;
    setValues(s);
    renderSets(); updatePrimary(); updateFoot();
  }
  function exitEdit(restore) {
    if (!st.editingId) return;
    st.editingId = null;
    if (restore && st.editBackup) setValues(st.editBackup);
    st.editBackup = null;
    renderSets(); updatePrimary(); updateFoot();
  }
  function editIndex() { const i = daySets().findIndex((s) => s.id === st.editingId); return i >= 0 ? i + 1 : 0; }
  function removeSet(s) {
    if (st.flash && st.flash.setId === s.id) { if (typeof st.flash.dismiss === 'function') st.flash.dismiss(); st.flash = null; }   // kein „Gespeichert · Rückgängig“ mehr für einen gelöschten Satz
    const removed = deleteSet(s.id);
    if (!removed) return;
    const m = currentMachine();
    toast({
      eyebrow: eyebrowFor('Gelöscht', m && m.name), text: fmtSetFor(m, removed.weight, removed.reps, true),
      pillText: fmtSetFor(m, removed.weight, removed.reps),   // in der Pausen-Pille kompakt wie ihre eigene Zeile („70 × 8“, Cardio „St. 8 · 20 min“)
      actionLabel: 'Rückgängig', onAction: () => restoreSet(removed),
    });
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
        // EIN Erfolgsmoment wie beim Speichern: Fuß-Morph „Geändert · 70 kg × 8“ + 5 s „Rückgängig“ im Fuß – kein Toast zusätzlich über dem Sheet
        st.flash = { setId: id, undo: () => updateSet(id, { weight: old.weight, reps: old.reps }), dismiss: null, until: Date.now() + UNDO_MS };
        doMorph(`Geändert · ${morphSet(m, weight, reps)}`);
        renderSets(); updateFoot();
      }
      return;
    }
    if (!m && st.status !== 'new') { openPicker(); return; }
    const args = { date: st.date, weight, reps, photo: st.photo, thumb: st.thumb };
    if (m) args.machineId = m.id;
    else args.newMachine = { name: st.newMachine.name.trim(), muscles: st.newMachine.muscles.slice(), category: st.newMachine.category, stepKg: st.newStepKg };
    const before = snapshotBefore(m ? m.id : null);   // Stand VOR dem Satz (Deltas der Rekord-Karte, Twist §4)
    let res;
    try { res = logSet(args); } catch (e) { console.error('[setSheet] logSet', e); toast('Speichern fehlgeschlagen'); return; }
    const mach = res.machine;
    st.popId = res.set.id; st.popUntil = Date.now() + POP_MS;   // neuer Satz-Chip erscheint mit pop (render() unten)
    if (!m) { st.machineId = mach.id; st.status = 'manual'; st.showAlts = false; }
    snapshot();
    const long = morphSet(mach, res.set.weight, res.set.reps);   // „72,5 kg × 8“, Körpergewicht „12 Wdh.“
    // abgestuft (Kopf): Rekord = Pokal, Level-Aufstieg = Pfeil, beide groß und zweizeilig – Anlass als Versal-Overline über dem Ergebnis, Verlauf + Glow;
    // ein normaler Satz bleibt der flache, einzeilige ✓-Morph
    if (res.isPR) doMorph({ kicker: res.levelUp ? `Neuer Rekord · Level ${res.level}` : 'Neuer Rekord', main: long }, { icon: 'trophy', big: true });
    else if (res.levelUp) doMorph({ kicker: `Gespeichert · ${chipText(mach, res.set)}`, main: `Level ${res.level} erreicht` }, { icon: 'arrowUp', big: true });   // Kontext kompakt („70 × 8“, „12 Wdh.“)
    else doMorph(`Gespeichert · ${long}`);
    // Pausen-Pille zuerst (sie nimmt die Bestätigung gleich entgegen), nur für heute – kein Nachtrag
    if (st.date === today()) {
      try { restTimer.start({ machineId: mach.id, setId: res.set.id, weight: res.set.weight, reps: res.set.reps, durationSec: Number(store.getSettings().restSec) || 0 }); }
      catch (e) { console.warn('[setSheet] restTimer', e); }
    }
    // Haptik + Bestätigung: in der Pausen-Pille, sobald das Sheet schließt (restTimer.confirm), ohne Pille als Toast bzw. Rekord-Karte; Abzeichen
    const fb = afterSave(res, before, { onUndo: () => undoSave(res), notify: restTimer.confirm });
    st.flash = { setId: res.set.id, undo: fb.undo, dismiss: fb.dismiss, until: Date.now() + UNDO_MS };
    if (onSaved) { try { onSaved(res); } catch (e) { console.error('[setSheet] onSaved', e); } }
    render();
  }
  /** Fuß-Morph (ui.morph, MORPH_MS) mit ✓ / Pokal / Pfeil. content = Text (EINE Zeile „Gespeichert · 70 kg × 8“) oder { kicker, main } für die großen Momente:
   *  zweizeilig, Versal-Overline „NEUER REKORD“ über dem Ergebnis „72,5 kg × 8“. big (Rekord, Level) → .sset-pr für die GANZE Morph-Dauer: Limette-Verlauf +
   *  statischer Glow (scan.css) – auch auf dem Standbild und bei reduzierter Bewegung ein anderer Moment als „Gespeichert“, nicht nur ein 300-ms-Pop */
  function doMorph(content, { icon: iconName = 'check', big = false } = {}) {
    morphing = false; updatePrimary();   // Folgelabel („Satz 4 speichern“) VOR dem Morph setzen: morph() stellt genau dieses danach wieder her – kein Aufblitzen der alten Nummer
    morphing = true;
    const label = typeof content === 'string' ? content   // ' ' dazwischen: im Flex-Stapel unsichtbar, im vorgelesenen Namen die Wortgrenze
      : [el('span', { class: 'sset-morph-kicker' }, content.kicker), ' ', el('span', { class: 'sset-morph-main tnum' }, content.main)];
    // ein normaler Satz trägt die nackte Glyphe, der große Moment sie im Ring (Tinte mit Limette-Glyphe wie die Rekord-Bestätigung der Pille) – als fertiger
    // Knoten an ui.morph (icon), nach MORPH_MS schreibt morph() den alten Inhalt zurück
    const lead = big ? iconRing(iconName, { size: 34, iconSize: 18, className: 'sset-morph-ring' }) : null;
    morph(primary, label, { ms: MORPH_MS, iconName, icon: lead });
    primary.classList.toggle('sset-pr', big);
    clearTimeout(morphTimer);
    morphTimer = setTimeout(() => { primary.classList.remove('sset-pr'); morphing = false; updatePrimary(); }, MORPH_MS + 50);
  }
  function undoSave(res) {
    undoLogSet(res);   // entfernt den Satz → sets-remove-Event stoppt auch die Pausen-Pille
    if (!closed) { ensureMachine(); render(); }
  }

  // ---------- Maschine wechseln ----------
  function switchToMachine(id, newStatus, { keepAlts = false } = {}) {
    if (!store.machine(id)) return;
    st.machineId = id; st.status = newStatus; st.showAlts = keepAlts || newStatus === 'unsure';
    st.flash = null;   // „Rückgängig“ im Fuß gehört zur vorigen Maschine
    snapshot(); exitEdit(false);
    buildSteppers(prefillValues()); render();   // Startwerte der neuen Maschine (nicht die der vorigen)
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
    st.flash = null;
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
    items.push({ id: 'other', label: `Andere${ELLIPSIS}` });   // öffnet den Wähler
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
    const ring36 = (name) => iconRing(name, { size: 36 });   // Icon-Ring wie settingRow
    rows.push(listRow({ thumb: ring36('dumbbell'), title: 'Andere Maschine wählen', chevron: false, onClick: () => { menu.close(); openPicker(); } }));
    if (st.photo && m && m.photo && m.photo !== st.photo) {
      rows.push(listRow({ thumb: ring36('image'), title: 'Als Kartenbild verwenden', meta: 'Das neue Foto wird die Karte im Dex', chevron: false, onClick: () => { menu.close(); useAsCardImage(); } }));
    }
    const dateInput = el('input', {
      type: 'date', value: st.date, max: today(), 'aria-label': 'Datum',
      onChange: (e) => { const v = e.target.value; if (isDateKey(v) && v <= today()) { menu.close(); changeDate(v); } },
    });
    rows.push(listRow({ thumb: ring36('calendar'), title: 'Datum ändern', meta: fmtDayTitle(st.date), right: dateInput }));
    const last = daySets().slice(-1)[0];
    if (last) rows.push(listRow({ thumb: ring36('trash'), title: 'Letzten Satz löschen', meta: fmtSetFor(m, last.weight, last.reps, true), chevron: false, onClick: () => { menu.close(); removeSet(last); } }));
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
  function changeDate(v) { st.date = v; st.flash = null; exitEdit(false); applyPrefill(); render(); }

  // ---------- Lebenszyklus ----------
  function cleanup() {
    closed = true;
    clearInterval(timer);
    if (off) off();
    if (tiles) { tiles.destroy(); tiles = null; }   // Beobachter der Wert-Kacheln trennen
    if (headRO) headRO.disconnect();
    if (onClose) { try { onClose(); } catch (e) { console.error('[setSheet] onClose', e); } }
  }

  snapshot();
  buildSteppers(prefillValues());
  render();
  timer = setInterval(updateFoot, 1000);
  off = store.onStores(['sets', 'machines'], () => {
    if (closed) return;
    const changed = ensureMachine();
    if (st.editingId && !store.get('sets', st.editingId)) exitEdit(false);
    if (changed) { render(); return; }
    if (st.status !== 'new') renderHead();   // Level/Rekord der Unterzeile (z. B. nach Rückgängig) – nie beim Anlegen, das Namensfeld verlöre sonst den Fokus
    renderContext(); renderSets(); updatePrimary(); updateFoot();
  });
  // Ohne Maschine (und ohne neue Maschine) gleich den Wähler zeigen
  if (st.status === 'manual' && !st.machineId) requestAnimationFrame(() => { if (!closed) openPicker(); });

  return Object.assign(handle, { setRecognition });
}
