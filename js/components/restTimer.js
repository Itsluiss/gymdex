// GymDex – Pausen-Timer (Twist §1): stille Pille nach jedem gespeicherten Satz, Kapsel „+ Satz“ = derselbe Satz noch einmal mit 1 Tipp. Besitz: scan.
// Zustand nur über Zeitstempel (iOS friert Timer ein): localStorage['gymdex.rest'] = { machineId, setId, weight, reps, startTs, endTs }.
// DOM (Grundstil in app.css „Pausen-Pille“, Ergänzungen in scan.css) – wie eine iOS-Live-Activity: Ring mit Maschinenbild · Zeit · Maschine + Satz · EIN
// Steuerelement (+ leises ×):
//   .rest-pill[.in|.rest-done|.no-pulse|.is-confirm|.is-accent|.hidden] > span.rest-pill-dial (svg.rest-pill-ring – ui.ring 36 px, läuft mit der Restzeit leer,
//   Offset per JS je Sekunde, keine Keyframes – + span.rest-pill-thumb: Bild der Pausen-Maschine, 24 px rund, mittig im Ring) · span.icon-ring.accent.rest-pill-check
//   (nur in .rest-done statt des Rings) · span.icon-ring.rest-pill-confirm-icon (nur in .is-confirm)
//   · .rest-pill-text > .rest-pill-time („1:12“ – die Restzeit ist die Hierarchiespitze) + .rest-pill-sub (.rest-pill-machine „Latzug“ · .rest-pill-sep · .rest-pill-set
//   „70 × 8“ = was der Knopf speichert; der Name kürzt per Ellipse, der Satz nie, ≤ 340 px steht nur der Satz – scan.css)
//   · .rest-pill-msg > .rest-pill-msg-title + .rest-pill-msg-sub (nur in .is-confirm) · button.rest-pill-again (Kapsel „+ Satz“, Türkis; aria-label „Satz
//   80 kg × 8 nochmal speichern“) · button.rest-pill-undo („Rückgängig“, nur in .is-confirm) · button.icon-btn.rest-pill-close (ohne Fläche).
// Bestätigung IN der Pille (confirm – öffentlich: setFeedback.afterSave reicht es als notify herein, app.js leitet per ui.setToastRouter jede Bestätigung
//   aller Ansichten hierher): statt eines Toasts ÜBER der Pille morpht die Pille 4 s zu „✓ Gespeichert / Satz 5 · 67,5 × 8 · Rückgängig“ (Rekord, Level,
//   Abzeichen: Limette-Variante .is-accent) und zeigt danach wieder die Restzeit bzw. „Weiter!“ – auch die abgelaufene Pille morpht, so bleiben es höchstens
//   zwei schwebende Ebenen (Pille + Tab-Leiste). Unter einem Sheet wartet die Bestätigung, bis es schließt (solange frisch); wo die Pille auch danach verborgen
//   bliebe (Scanner, fremdes Dex-Detail, „Weiter!“ außerhalb des Trainings), lehnt confirm ab → der Aufrufer zeigt den Toast.
// Ablauf → .rest-done („Weiter!“: die Fläche bleibt neutral wie während der Pause, nur der Haken-Ring ist Limette und pulst 3× – „+ Satz“ bleibt die Türkis-
// Aktion; wiederhergestellt bereits abgelaufen → .no-pulse), bleibt bis Tipp/Wisch/nächster Satz/3 min.
// Versteckt (.hidden) solange ui.sheetCount() > 0, in body[data-view="scan"] (dort zeigt scan.js eine eigene Kapsel über subscribe/current/openCurrent), im
// Dex-Detail einer anderen Maschine und – abgelaufen – außerhalb von Heute/Dex/Dex-Detail (Sheets melden sich per document-Event 'gymdex:sheet');
// body.rest-visible nur, wenn die Pille wirklich zu sehen ist (hebt den Toast über --lift in app.css).
// Stopp bei store-Event { store: 'sets', type: 'remove', key === setId } (Rückgängig/Löschen), bei type 'clear' | 'import' und wenn die Maschine gelöscht wird.
// Import-Richtung: setSheet → restTimer → (workout, ui, setFeedback, store, router); nie umgekehrt – darum meldet setSheet.js seinen Öffner per
// registerSheetOpener(fn) an (Tipp auf die Pille → openSetSheet({ machineId })); ohne Öffner führt der Tipp ins Dex-Detail.
// Exporte: mount, start, stop, isActive, remainingMs, totalMs (Ring im Fuß des Satz-Sheets), confirm (öffentliche Bestätigungs-API, s. dort), registerSheetOpener
// + für die Scanner-Kapsel subscribe(fn) (Start, Sekunden-Tick, Ablauf, Stopp), current() und openCurrent() (= Tipp auf die Pille).

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, icon, ring, iconRing, iconButton, thumb, sheetCount, toast } from '../core/ui.js';
import { logSet, restRemaining, restRestorable } from '../core/workout.js';
import { snapshotBefore, afterSave, fmtSetFor } from './setFeedback.js';
import { fmtDuration } from '../core/format.js';
import { today } from '../core/dates.js';

const KEY = 'gymdex.rest';
const DONE_KEEP_MS = 3 * 60 * 1000;    // abgelaufene Pille bleibt höchstens 3 min (danach lag sie nur noch über dem Inhalt)
const AGAIN_LOCK_MS = 300;             // Doppeltipp-Sperre „+ Satz“
const CONFIRM_MS = 4000;               // Bestätigung in der Pille (Rekord/Abzeichen geben ihr eigenes ms mit)
const CONFIRM_PENDING_MS = 10000;      // unter einem Sheet zurückgestellt: verfällt wie ein zurückgestellter Toast (ui.js)
const UNDO_ARM_MS = 450;               // „Rückgängig“ steht dort, wo eben „+ Satz“ war – ein Doppeltipp darf den neuen Satz nicht gleich zurücknehmen
const SWIPE_PX = 28;                   // Wisch nach unten = verwerfen
const TAP_SLOP_PX = 8;
const TRAIN_VIEWS = new Set(['heute', 'dex', 'dexDetail']);   // nur hier bleibt eine abgelaufene Pille („Weiter!“) stehen – wie app.css

let pill = null, ringH = null, checkEl = null, timeEl = null, setEl = null, againBtn = null;
let thumbEl = null, thumbSrc = null, machineEl = null;   // Maschinenbild im Ring, Name in Zeile 2
let confirmIcon = null, msgTitle = null, msgSub = null, undoBtn = null;
const listeners = new Set();   // subscribe (Scanner-Kapsel)
let saved = null;          // { machineId, setId, weight, reps, startTs, endTs } | null
let timer = 0, lastAgain = 0, mounted = false, doneShown = false, swiped = false;
let shown = null, pending = null, confirmTimer = 0;   // Bestätigung: gerade sichtbar / wartet unter einem Sheet
let opener = null;         // ({ machineId }) => void, aus setSheet.js

// ---------- Speicher ----------
function load() {
  try { const raw = localStorage.getItem(KEY); const o = raw ? JSON.parse(raw) : null; return o && typeof o === 'object' ? o : null; } catch { return null; }
}
function persist(o) {
  try { if (o) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch { /* egal */ }
}
function emit() {
  for (const fn of [...listeners]) { try { fn(); } catch (e) { console.error('[restTimer] Abo', e); } }
}

/** setSheet.js meldet openSetSheet an (Tipp auf die Pille). */
export function registerSheetOpener(fn) { opener = typeof fn === 'function' ? fn : null; }

// ---------- DOM ----------
function build() {
  if (pill) return;
  ringH = ring({ value: 1, max: 1, size: 36, stroke: 3, text: null, className: 'rest-pill-ring', ariaLabel: 'Pause' });
  thumbEl = el('span', { class: 'rest-pill-thumb', 'aria-hidden': 'true' });   // Bild der Pausen-Maschine mittig im Countdown-Ring: Kontext ohne Textbreite (auch bei 320 px)
  const dial = el('span', { class: 'rest-pill-dial' }, ringH.el, thumbEl);
  checkEl = iconRing('check', { size: 36, kind: 'accent', className: 'rest-pill-check' });   // abgelaufen: Limette-Haken statt des Rings – die Fläche bleibt neutral
  confirmIcon = iconRing('check', { size: 36, kind: 'accent', className: 'rest-pill-confirm-icon' });   // Bestätigung: Haken in Limette (= erledigt)
  timeEl = el('span', { class: 'rest-pill-time' });
  machineEl = el('span', { class: 'rest-pill-machine' });
  setEl = el('span', { class: 'rest-pill-set' });
  const subEl = el('span', { class: 'rest-pill-sub' }, machineEl, el('span', { class: 'rest-pill-sep', 'aria-hidden': 'true' }, '·'), setEl);
  msgTitle = el('span', { class: 'rest-pill-msg-title' });
  msgSub = el('span', { class: 'rest-pill-msg-sub' });
  // die Sekunde tickt still (Pille aria-live="off"), die Bestätigung wird angesagt
  const msgEl = el('div', { class: 'rest-pill-msg tnum', 'aria-live': 'polite', 'aria-atomic': 'true' }, msgTitle, msgSub);
  // beschriftete Kapsel statt rundem Plus: ein nacktes Plus neben dem Countdown läse sich als „Pause verlängern“ – „+ Satz“ sagt, was gespeichert wird
  againBtn = el('button', { class: 'rest-pill-again', type: 'button', onClick: (e) => { e.stopPropagation(); again(); } }, icon('plus', { size: 18 }), el('span', null, 'Satz'));
  undoBtn = el('button', { class: 'rest-pill-undo', type: 'button', onClick: (e) => { e.stopPropagation(); undoConfirm(); } }, 'Rückgängig');
  const closeBtn = iconButton('x', { label: 'Pause ausblenden', className: 'rest-pill-close', size: 18, onClick: (e) => { e.stopPropagation(); stop(); } });
  // aria-live="off": die Sekunde tickt sichtbar, nicht hörbar – VoiceOver würde sonst jede Sekunde ansagen; Zustand + Maschine stehen im aria-label
  pill = el('div', { class: 'rest-pill hidden', role: 'status', 'aria-live': 'off' },
    dial, checkEl, confirmIcon, el('div', { class: 'rest-pill-text tnum' }, timeEl, subEl), msgEl, againBtn, undoBtn, closeBtn);   // touch-action: none steht in app.css (.rest-pill)
  pill.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    if (swiped) { swiped = false; return; }
    onTap();
  });
  attachSwipe(pill);
  (document.getElementById('layer') || document.body).append(pill);
}
/** Wisch nach unten verwirft die Pille; ein kurzer Tipp bleibt ein Tipp */
function attachSwipe(node) {
  let y0 = 0, dy = 0, drag = false;
  node.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    y0 = e.clientY; dy = 0; drag = true; node.style.transition = 'none';
    try { node.setPointerCapture(e.pointerId); } catch { /* egal */ }
  });
  node.addEventListener('pointermove', (e) => { if (!drag) return; dy = Math.max(0, e.clientY - y0); node.style.transform = `translateY(${dy}px)`; });
  const end = () => {
    if (!drag) return; drag = false;
    node.style.transition = ''; node.style.transform = '';
    swiped = dy > TAP_SLOP_PX;
    if (dy > SWIPE_PX) stop();
    setTimeout(() => { swiped = false; }, 60);
  };
  node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
}

// ---------- Anzeige ----------
function render() {
  if (!pill || !saved) return;
  const m = store.machine(saved.machineId);
  machineEl.textContent = m ? m.name : '';
  machineEl.title = m ? m.name : '';
  setEl.textContent = fmtSetFor(m, saved.weight, saved.reps);   // „80 × 8“ (U+202F), Körpergewicht „12 Wdh.“, Cardio „St. 8 · 20 min“
  const src = (m && m.thumb) || null;
  if (src !== thumbSrc || !thumbEl.firstChild) { thumbSrc = src; thumbEl.replaceChildren(thumb(src, { size: 24, radius: 12 })); }   // rund; ohne Bild die Hantel
  const label = `Satz ${fmtSetFor(m, saved.weight, saved.reps, true)} nochmal speichern`;   // enthält das sichtbare „Satz“ (Sprachsteuerung)
  againBtn.setAttribute('aria-label', label); againBtn.title = label;
  updateAria(m);
}
/** Zustand + Maschine als Name der Pille für VoiceOver (die Zeit tickt still) */
function updateAria(m = saved ? store.machine(saved.machineId) : null) {
  if (!pill) return;
  pill.setAttribute('aria-label', (doneShown ? 'Pause vorbei' : 'Pause') + (m ? ` · ${m.name}` : ''));
}
function setDone({ pulse = true } = {}) {
  endConfirm(); pending = null;   // „Weiter!“ ist jetzt wichtiger als die Bestätigung
  doneShown = true;
  timeEl.textContent = 'Weiter!';
  pill.classList.toggle('no-pulse', !pulse);   // wiederhergestellt → ohne Pulse (die drei Pulse sitzen am Haken-Ring, scan.css)
  pill.classList.add('rest-done');
  updateAria();
}
function clearDone() {
  doneShown = false;
  pill.classList.remove('rest-done', 'no-pulse');
  updateAria();
}
/** Bleibt die Pille auch ohne offenes Sheet verborgen? Ohne Pause, im Scanner, im Dex-Detail einer ANDEREN Maschine (dort ist „Satz loggen“ (.float-cta)
 *  die Aktion – die Pille speichert für die Pausen-Maschine) und – abgelaufen – außerhalb des Trainingskontexts */
function hiddenByView() {
  const view = document.body.dataset.view;
  const route = router.currentRoute();
  const foreignDetail = view === 'dexDetail' && !!saved && !!route && route.params[0] !== saved.machineId;
  return !saved || view === 'scan' || foreignDetail || (doneShown && !TRAIN_VIEWS.has(view));
}
/** Sichtbarkeit: versteckt unter Sheets und wo hiddenByView() gilt; body.rest-visible nur, wenn die Pille wirklich zu sehen ist */
function updateVisibility() {
  if (!pill) return;
  const hide = hiddenByView() || sheetCount() > 0;
  if (hide) { pill.classList.add('hidden'); pill.classList.remove('in'); if (shown) endConfirm(); }
  else if (pill.classList.contains('hidden')) { pill.classList.remove('hidden'); void pill.offsetWidth; pill.classList.add('in'); }
  else pill.classList.add('in');
  document.body.classList.toggle('rest-visible', !hide);
  // zurückgestellte Bestätigung (Satz im Sheet gespeichert): erscheint, sobald die Pille wieder zu sehen ist – nur solange frisch
  if (!hide && pending) { const c = pending; pending = null; if (Date.now() - c.ts <= c.maxAgeMs) showConfirm(c); }
}

// ---------- Bestätigung in der Pille ----------
/** Morph in die Bestätigung: Haken-Ring (Limette) + Titel/Unterzeile + „Rückgängig“ statt Ring/Zeit/„+ Satz“/×; nach c.ms wieder die Restzeit bzw. „Weiter!“
 *  (eine normale Bestätigung bleibt neutral, nur Rekord/Level/Abzeichen sind Limette-Verlauf mit Glow – .is-accent) */
function showConfirm(c) {
  if (!pill) return;
  shown = c; c.shownAt = Date.now();
  // Glyphe nach der Regel von ui.iconRing: Haken 0,7 × 36 = 25 wie der Haken von „Weiter!“ direkt davor (sonst schrumpfte er beim Morph), Pokal/Pfeil/Stern 18
  confirmIcon.replaceChildren(iconRing(c.icon || 'check', { size: 36 }).firstChild);
  pill.classList.remove('is-confirm', 'rest-done'); void pill.offsetWidth;   // Morph neu anstoßen, wenn eine Bestätigung die vorige ablöst
  pill.classList.add('is-confirm');
  pill.classList.toggle('is-accent', c.kind === 'accent');
  msgTitle.textContent = c.title || 'Gespeichert';   // nach dem Einblenden setzen: die Live-Region sagt sichtbaren Text an
  msgSub.textContent = c.sub || ''; msgSub.hidden = !c.sub;
  undoBtn.hidden = typeof c.onUndo !== 'function';
  clearTimeout(confirmTimer);
  confirmTimer = setTimeout(endConfirm, Math.max(1500, Number(c.ms) || CONFIRM_MS));
}
function endConfirm() {
  clearTimeout(confirmTimer); confirmTimer = 0;
  const had = !!shown;
  shown = null;
  if (!pill) return;
  pill.classList.remove('is-confirm', 'is-accent');
  // abgelaufene Pause: zurück zu „Weiter!“ – ohne die drei Pulse noch einmal (die gab es beim Ablauf)
  if (had && doneShown && !pill.classList.contains('rest-done')) pill.classList.add('no-pulse', 'rest-done');
}
function undoConfirm() {
  const c = shown;
  if (!c || Date.now() - (c.shownAt || 0) < UNDO_ARM_MS) return;
  endConfirm();
  if (typeof c.onUndo === 'function') { try { c.onUndo(); } catch (e) { console.error('[restTimer] Rückgängig', e); } }   // entfernt den Satz → sets-remove → stop()
}
/** Sekunden-Tick: Restzeit aus Zeitstempeln (holt nach dem Hintergrund auf), Ring läuft mit der Restzeit leer (wie ein iOS-Timer), Ablauf → Limette-Haken
 *  „Weiter!“, nach 3 min weg; meldet jeden Tick an die Abonnenten (Scanner-Kapsel) */
function tick() {
  if (!saved || !pill) return;
  const now = Date.now();
  const total = Math.max(1, (Number(saved.endTs) || 0) - (Number(saved.startTs) || 0));
  const rem = restRemaining(saved, now);
  if (rem <= 0 && now >= Number(saved.endTs) + DONE_KEEP_MS) { stop(); return; }
  ringH.set(rem, total);
  if (rem > 0) {
    timeEl.textContent = fmtDuration(Math.ceil(rem / 1000));
    if (doneShown) clearDone();
  } else if (!doneShown) setDone({ pulse: true });
  updateVisibility();
  emit();
}
function startTick() { stopTick(); if (document.visibilityState !== 'hidden') timer = setInterval(tick, 1000); }
function stopTick() { clearInterval(timer); timer = 0; }

// ---------- Aktionen ----------
/** Tipp auf die Pille: Satz-Sheet der Maschine; eine abgelaufene Pille ist damit erledigt */
function onTap() {
  if (!saved) return;
  const machineId = saved.machineId;
  if (doneShown || restRemaining(saved, Date.now()) <= 0) stop();   // abgelaufen (auch zwischen zwei Ticks): der Tipp erledigt die Pause
  if (opener) { try { opener({ machineId }); return; } catch (e) { console.error('[restTimer] Satz-Sheet', e); } }
  router.navigate('/dex/' + machineId);
}
/** „+ Satz“: gleicher Satz ohne Foto, Rückmeldung als Bestätigung in der Pille (sonst Toast wie im Satz-Sheet), Timer startet neu */
function again() {
  const now = Date.now();
  if (!saved || now - lastAgain < AGAIN_LOCK_MS) return;
  lastAgain = now;
  const s = saved;
  const m = store.machine(s.machineId);
  if (!m) { stop(); return; }
  const before = snapshotBefore(m.id);
  let res;
  try { res = logSet({ machineId: m.id, date: today(), weight: s.weight, reps: s.reps }); }
  catch (e) { console.error('[restTimer] Nochmal', e); toast('Speichern fehlgeschlagen'); return; }
  start({ machineId: m.id, setId: res.set.id, weight: res.set.weight, reps: res.set.reps, durationSec: Number(store.getSettings().restSec) || 0 });
  afterSave(res, before, { notify: confirm });   // Bestätigung morpht in der Pille; Rückgängig entfernt den Satz → sets-remove-Event → Pille stoppt
}
function onStoreChange(e) {
  if (!saved || !e) return;
  if (e.type === 'clear' || e.type === 'import') { stop(); return; }
  if (e.store === 'sets' && e.type === 'remove' && e.key === saved.setId) { stop(); return; }
  if (e.store === 'machines' && e.type === 'remove' && e.key === saved.machineId) { stop(); return; }
  if (e.store === 'machines' && e.key === saved.machineId) render();   // umbenannt
}

// ---------- Öffentlich ----------
/** Einmal nach store.init() (app.js): Pille anlegen, gespeicherte Pause wiederherstellen, Store/Router/Sichtbarkeit abonnieren */
export function mount() {
  if (mounted) return;
  mounted = true;
  build();
  store.on('change', onStoreChange);
  router.onChange(() => updateVisibility());   // body[data-view] ist beim Aufruf schon gesetzt
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopTick();
    else if (saved) { tick(); startTick(); }
  });
  // ui.openSheet meldet Öffnen/Schließen als 'gymdex:sheet' → Pille sofort aus-/einblenden
  document.addEventListener('gymdex:sheet', () => { if (saved) updateVisibility(); });
  // Fallback (z. B. Dialoge, fremde Overlays): nach jedem Tipp kurz nachprüfen (sonst erst im Sekunden-Tick)
  document.addEventListener('click', () => { if (saved) setTimeout(updateVisibility, 60); }, true);
  const s = load();
  if (s && restRestorable(s, Date.now())) {
    saved = s;
    render();
    if (restRemaining(s, Date.now()) <= 0) setDone({ pulse: false });
    tick(); startTick();
  } else persist(null);
}
/** Nach logSet: Pause starten (durationSec ≤ 0 = aus → eine alte Pille verschwindet, der neue Satz beendet sie) */
export function start({ machineId = null, setId = null, weight = 0, reps = 0, durationSec = 0 } = {}) {
  const dur = Number(durationSec);
  if (!machineId || !setId || !(dur > 0)) { if (saved) stop(); return; }
  build();
  const startTs = Date.now();
  saved = { machineId, setId, weight: Number(weight) || 0, reps: Number(reps) || 0, startTs, endTs: startTs + Math.round(dur * 1000) };
  persist(saved);
  endConfirm(); pending = null;   // eine Bestätigung gehört zum vorigen Satz – die des neuen kommt gleich per confirm()
  clearDone();
  pill.style.transform = '';
  render();
  tick(); startTick();
}
export function stop() {
  saved = null; doneShown = false; pending = null;
  endConfirm();
  persist(null);
  stopTick();
  if (pill) { pill.classList.add('hidden'); pill.classList.remove('in', 'rest-done', 'no-pulse'); pill.style.transform = ''; }
  document.body.classList.remove('rest-visible');
  emit();
}
/**
 * Öffentliche API – kurze Bestätigung IN der Pille statt eines Toasts darüber: confirm({ title, sub, kind: 'saved'|'accent', icon ('check'), onUndo,
 * ms (4 s), maxAgeMs (10 s), now }). Aufrufer: setFeedback.afterSave (notify) und – über ui.setToastRouter, registriert in app.js mit now: true – jede
 * Bestätigung jeder Ansicht; Titel kurz halten („Gespeichert“, „Gelöscht“), Toasts, die nie in die Pille gehören, mit route: false.
 * Pille sichtbar (Pause läuft ODER „Weiter!“) → sofort morphen; unter einem Sheet → sobald es schließt, solange jünger als maxAgeMs (now: true → nur sofort).
 * Rückgabe { dismiss } oder null, wenn keine Pille zu sehen ist bzw. auch nach dem Sheet keine erschiene (Scanner, fremdes Dex-Detail …) → der Aufrufer zeigt den Toast.
 */
export function confirm({ title = 'Gespeichert', sub = null, kind = 'saved', icon: iconName = 'check', onUndo = null, ms = CONFIRM_MS, maxAgeMs = CONFIRM_PENDING_MS, now = false } = {}) {
  if (!saved || !pill) return null;
  if (document.body.dataset.view === 'scan') return null;   // im Scanner gibt es keine Pille – dort steht der Toast über der Kamera-Leiste
  updateVisibility();   // frisch entscheiden: ein Sheet/eine Route kann sich eben geändert haben (der Klick-Nachtest kommt erst nach 60 ms)
  const c = { title, sub, kind, icon: iconName, onUndo, ms, maxAgeMs: Number(maxAgeMs) || CONFIRM_PENDING_MS, ts: Date.now() };
  if (!pill.classList.contains('hidden')) showConfirm(c);
  else if (now || hiddenByView()) return null;   // auch nach dem Sheet bliebe die Pille verborgen → nie eine Bestätigung, die niemand sieht
  else { endConfirm(); pending = c; }
  return { dismiss: () => { if (pending === c) pending = null; if (shown === c) endConfirm(); } };
}
export function isActive() { return !!saved; }
export function remainingMs() { return saved ? restRemaining(saved, Date.now()) : 0; }
/** Gesamtdauer der laufenden Pause in ms (0 ohne Pause) – setSheet zeichnet damit denselben leerlaufenden Ring wie die Pille */
export function totalMs() { return saved ? Math.max(1, (Number(saved.endTs) || 0) - (Number(saved.startTs) || 0)) : 0; }
/** Abo für Anzeigen außerhalb der Pille (Scanner-Kapsel, scan.js – die Pille ist dort aus): fn() bei Start, jedem Sekunden-Tick, Ablauf und Stopp.
 *  Rückgabe: Abmelden. Der Tick läuft nur, solange die Seite sichtbar ist (danach holt er per Zeitstempel auf). */
export function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
/** Laufende Pause für fremde Anzeigen: { machineId, weight, reps, remainingMs, totalMs, done } oder null (keine Pause) */
export function current() {
  if (!saved) return null;
  const rem = Math.max(0, restRemaining(saved, Date.now()));
  return { machineId: saved.machineId, weight: saved.weight, reps: saved.reps, remainingMs: rem, totalMs: totalMs(), done: rem <= 0 };
}
/** Tipp auf eine fremde Anzeige (Scanner-Kapsel) = Tipp auf die Pille: Satz-Sheet der Pausen-Maschine; abgelaufen ist die Pause damit erledigt */
export function openCurrent() { onTap(); }
