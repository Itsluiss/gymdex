// GymDex – Gewichtseingabe (SPEC §1.5 / §8.5, Redesign §5.3). Wird vom Gewicht-Screen und vom Gewicht-Sheet auf Heute geteilt.
// Stepper ±0,1 kg (30–300) mit fester Nachkommastelle und der Einheit an der Zahl („81,1 kg“, stepper({ fixed, unitInline })).
// Automatisch (Gewicht-Screen): speichert 1,2 s nach der letzten Änderung über store.putWeight (ein Eintrag je Tag); Bestätigung inline – Statuszeile
// „✓ Heute gespeichert“ (Limetten-Haken = erledigt) + 5 s lang „Rückgängig“ an der Stelle von „Wie zuletzt“, kein schwebender Toast für den
// heutigen Wert; Nachtrag (anderer Tag) oder Speichern beim Verlassen: Toast „NACHGETRAGEN · MI, 23. DEZ. · 81,1 kg · Rückgängig“.
// manual (Sheet auf Heute): speichert nicht selbst – „Speichern“ im Sheet-Fuß liest value() und schreibt per saveWeight; unter der Zahl steht live
// die Änderung zum letzten Eintrag („+0,3 kg seit gestern“ · „Unverändert seit gestern“) – die Bestätigung zeigt danach die Heute-Zeile.
// Die Aktion „letzten Wert übernehmen“ heißt überall gleich: „Wie zuletzt“ (Heute-Zeile, Gewicht-Screen); die Statuszeile beschreibt, sie heißt nie so.
// Sie und ihr „Rückgängig“ haben überall EINE Form: die graue Pille weightAction (.btn-secondary.btn-sm) in fester Breite an fester Stelle.
// Geteilte Helfer für Heute: saveWeight (Speichern + Rückgängig), weightReference (letzter Eintrag davor), weightDeltaText, weightAction.
// Körpergewicht-Formate kommen aus core/format.js (fmtBody*), die Ziel-Rechnung aus core/stats.js (bodyGoal).

import * as store from '../core/store.js';
import { el, clear, stepper, toast, iconRing } from '../core/ui.js';
import { today, fmtDay } from '../core/dates.js';
import { fmtBodyKg, fmtBodyDelta, fmtWhen } from '../core/format.js';
import { LIMITS } from '../core/constants.js';
// Übergang: Importe der Körpergewicht-Formate und der Ziel-Rechnung aus diesem Modul bleiben gültig – die einzige Quelle ist der Kern (keine Kopie hier)
export { fmtBodyNum, fmtBodyKg, fmtBodyDelta } from '../core/format.js';
export { bodyGoal } from '../core/stats.js';

const SAVE_DELAY_MS = 1200;
const UNDO_MS = 5000;          // so lange steht „Rückgängig“ in der Statuszeile (wie die Toast-Dauer mit Aktion)
const JUST_MS = 600;           // > --dur-slow (320 ms): danach endet die Speichern-Animation (.just)
const DEFAULT_KG = 80;
const ACT_WORDS = ['Wie zuletzt', 'Rückgängig', 'Speichern'];   // alle Wörter der Pille weightAction – die breiteste Fassung bestimmt die Breite

/**
 * Pille für „Wie zuletzt“ (ohne früheren Eintrag „Speichern“) und ihr „Rückgängig“: .btn-secondary.btn-sm wie die Zweitknöpfe auf Heute – auf Heute UND
 * auf Gewicht dieselbe Form. Alle Wörter liegen im selben Rasterfeld, sichtbar ist nur `text` (home.css .wentry-act): Form, Farbe und Breite bleiben beim
 * Wechsel gleich, die Zeile springt nicht. → button; setWeightAction(btn, text) wechselt das Wort.
 */
export function weightAction(text, { onClick = null, className = '' } = {}) {
  const btn = el('button', { class: 'btn btn-secondary btn-sm wentry-act' + (className ? ' ' + className : ''), type: 'button', onClick },
    ACT_WORDS.map((w) => el('span', { class: 'wentry-act-word' }, w)));
  setWeightAction(btn, text);
  return btn;
}
export function setWeightAction(btn, text) {
  for (const w of Array.from(btn.children)) {
    const on = w.textContent === text;
    w.classList.toggle('is-ghost', !on);
    if (on) w.removeAttribute('aria-hidden'); else w.setAttribute('aria-hidden', 'true');   // nur das sichtbare Wort ist der Name des Knopfs
  }
}

/** Letzter Eintrag VOR `date` (für heute = der jüngste Eintrag) oder null – Grundlage für „Wie zuletzt“ auf Heute und „+0,3 kg seit gestern“ */
export function weightReference(date = today()) {
  let before = null;
  for (const w of store.state.weights || []) if (w.date < date) before = w;   // nach Datum aufsteigend sortiert
  return before;
}
/** Vorlage-Eintrag für den Stepper: nächster Eintrag davor, sonst der nächste danach (für heute = der letzte Eintrag). */
function referenceEntry(date) {
  return weightReference(date) || (store.state.weights || []).find((w) => w.date > date) || null;
}

/**
 * Änderung gegenüber dem letzten Eintrag vor `date` (EINE Leiter mit format.fmtWhen): „+0,3 kg seit gestern“ · „−1,2 kg seit 3 Tagen“ ·
 * „+0,4 kg seit dem 16. Dez.“ · unverändert „Unverändert seit gestern“ / „Unverändert seit 3 Tagen“ / „Unverändert seit dem 16. Dez.“ (dieselbe
 * seit-Leiter; der Wert steht schon groß im Stepper bzw. in der Kachel – keine zweite Zahl) · ohne Vorgänger „Erster Eintrag“.
 */
export function weightDeltaText(kg, date = today()) {
  const ref = weightReference(date);
  if (!ref) return 'Erster Eintrag';
  const when = fmtWhen(ref.date, { ref: date });
  const isDate = /^\d/.test(when);
  const delta = Math.round(((Number(kg) || 0) - ref.kg) * 10) / 10;
  const since = isDate ? 'dem ' + when : when.replace(/^vor /, '');
  if (Math.abs(delta) < 0.05) return `Unverändert seit ${since}`;
  return `${fmtBodyDelta(delta)} seit ${since}`;
}

/**
 * Gewicht für `date` speichern (ein Eintrag je Tag, store.putWeight) → { entry, previous, revert } · null bei ungültigem oder unverändertem Wert.
 * revert() stellt den alten Wert wieder her bzw. entfernt den neuen Eintrag (SPEC §0.4). Das Store-Event kommt synchron während des Aufrufs.
 */
export function saveWeight(date, kg) {
  const v = Math.round((Number(kg) || 0) * 10) / 10;
  if (!Number.isFinite(v) || v < LIMITS.bodyKg.min || v > LIMITS.bodyKg.max) return null;
  const existing = store.weightOn(date);
  if (existing && Math.abs(existing.kg - v) < 0.05) return null;   // unverändert – nichts zu tun
  const { entry, previous } = store.putWeight(date, v);
  const revert = () => {
    if (previous !== null && previous !== undefined) store.putWeight(date, previous);
    else store.remove('weights', entry.id);
  };
  return { entry, previous, revert };
}

/**
 * weightEntry({ date, compact, manual, onSaved, onIdle }) → { el, setDate(date), destroy(), getDate(), isBusy(), value() }
 * compact = true → mittlerer Stepper, sonst groß (Gewicht-Screen lg, Sheet auf Heute xl). manual = true → kein Auto-Speichern: der Aufrufer liest value() und speichert
 * mit saveWeight, destroy() verwirft den Wert; Fuß = Änderung zum letzten Eintrag statt Statuszeile + „Wie zuletzt“.
 * isBusy() = Eingabe läuft, Speichern/Rückgängig gerade im Gange oder „Rückgängig“ steht noch in der Statuszeile (auch während des synchronen
 * Store-Events beim Speichern). onIdle() kommt, wenn danach nichts mehr aussteht (Rückgängig-Fenster abgelaufen oder Rückgängig getippt).
 */
export function weightEntry({ date = today(), compact = false, manual = false, onSaved = null, onIdle = null } = {}) {
  let cur = date || today();
  let timer = null;
  let pendingValue = null;
  let destroyed = false;
  let saving = false;           // true, solange store.putWeight/Rückgängig synchron Store-Events auslöst
  let undo = null;              // { date, fn } – Rückgängig in der Statuszeile nach dem Speichern von „heute“
  let undoTimer = null;
  let justTimer = null;
  let touched = false;          // manual: Stepper schon bewegt → Store-Änderungen setzen den Wert nicht mehr zurück

  const prefill = () => {
    const e = store.weightOn(cur);
    if (e) return e.kg;
    const ref = referenceEntry(cur);
    return ref ? ref.kg : DEFAULT_KG;
  };

  // „81,1 kg“: feste Nachkommastelle (82,0 statt 82) und die Einheit direkt an der Zahl wie in Kacheln und Hero – keine Versal-Zeile „KG“ darunter.
  // Größe: im Sheet auf Heute (manual) xl = 60/900 wie der Gewicht-Hero (.stepper-xl, schmale Telefone kleiner) – der Fokus des Sheets ist die größte
  // Zahl auf dem Screen; auf dem Gewicht-Screen lg, dort steht der 60-px-Hero schon über der Eingabe-Karte (zwei gleich große Zahlen konkurrierten)
  const step = stepper({
    value: prefill(), step: 0.1, min: LIMITS.bodyKg.min, max: LIMITS.bodyKg.max, decimals: 1, unit: 'kg', fixed: true, unitInline: true,
    size: compact ? 'md' : manual ? 'xl' : 'lg', title: 'Körpergewicht',
    onChange: (v) => { if (manual) { touched = true; refresh(false); } else schedule(v); },
  });
  const status = el('div', { class: 'wentry-status', 'aria-live': 'polite' });
  const sameBtn = weightAction('Wie zuletzt', { className: 'wentry-same', onClick: () => onAction() });   // dieselbe Pille wie die Gewicht-Zeile auf Heute
  const hint = el('div', { class: 'wentry-hint tnum', 'aria-live': 'polite' });   // manual: „+0,3 kg seit gestern“ unter der Zahl
  const root = el('div', { class: 'wentry' + (compact ? ' wentry-compact' : '') + (manual ? ' wentry-manual' : '') },
    step.el,
    manual ? hint : el('div', { class: 'wentry-foot' }, status, sameBtn));

  function schedule(v) {
    pendingValue = v;
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  }
  /** Ausstehende Änderung sofort speichern (Datumswechsel, Verlassen der Seite). viaToast → Bestätigung als Toast, weil die Statuszeile gleich etwas anderes zeigt. */
  function flush(viaToast = false) {
    clearTimeout(timer); timer = null;
    if (pendingValue === null) return;
    const v = pendingValue; pendingValue = null;
    save(v, viaToast === true);
  }
  function save(v, viaToast = false) {
    const d = cur;
    let res = null;
    settle(() => { res = saveWeight(d, v); });   // ungültig oder unverändert → null, nichts zu tun
    if (!res) { refresh(false); return; }
    const { entry, revert } = res;   // Rückgängig: alten Wert zurück oder den neuen Eintrag entfernen (SPEC §0.4)
    if (d === today() && !destroyed && !viaToast) {
      setUndo({ date: d, fn: revert });   // heute + Eingabe sichtbar: Bestätigung und Rückgängig inline (Redesign §5.3 „Toast nur bei Nachtrag“)
      refresh(true);
    } else {
      clearUndo();
      refresh(true);
      toast({ eyebrow: d === today() ? 'Gewicht gespeichert' : `Nachgetragen · ${fmtDay(d)}`, text: fmtBodyKg(entry.kg), actionLabel: 'Rückgängig', onAction: revert });
    }
    if (typeof onSaved === 'function') {
      try { onSaved(entry); } catch (err) { console.error('[weightEntry] onSaved', err); }
    }
  }
  /** Store-Änderung als „beschäftigt“ markiert ausführen: Zuhörer (Heute-Seite) sehen während des synchronen Events isBusy() === true. */
  function settle(fn) {
    saving = true;
    try { fn(); } finally { saving = false; }
  }
  /** Nichts steht mehr aus → onIdle (Heute klappt die Karte zu, sobald der Tag einen Eintrag hat). */
  function notifyIdle() {
    if (destroyed || typeof onIdle !== 'function') return;
    try { onIdle(); } catch (err) { console.error('[weightEntry] onIdle', err); }
  }
  /** Rückgängig-Knopf für UNDO_MS in der Statuszeile anbieten (ersetzt den Toast für den heutigen Wert). */
  function setUndo(u) {
    clearTimeout(undoTimer);
    undo = u;
    undoTimer = setTimeout(() => {
      undoTimer = null; undo = null;
      if (destroyed) return;
      refresh(false);
      if (pendingValue === null) notifyIdle();
    }, UNDO_MS);
  }
  function clearUndo() { clearTimeout(undoTimer); undoTimer = null; undo = null; }
  /** Knopf rechts in der Statuszeile: „Rückgängig“ (kurz nach dem Speichern) oder „Wie zuletzt“ / „Speichern“ (Tag leer). */
  function onAction() {
    if (undo && undo.date === cur) {
      const fn = undo.fn;
      pendingValue = null; clearTimeout(timer); timer = null;   // eine noch laufende Eingabe nicht nach dem Rückgängig speichern
      clearUndo();
      settle(fn);   // store-Event → Stepper + Statuszeile (refresh)
      notifyIdle();
      return;
    }
    onSame();
  }
  /** „Wie zuletzt“: letzten Wert ohne Stepper-Tipp als Eintrag des Tages übernehmen. */
  function onSame() {
    if (store.weightOn(cur)) return;
    const ref = referenceEntry(cur);
    pendingValue = null; clearTimeout(timer); timer = null;
    const v = ref ? ref.kg : step.get();
    step.set(v, { silent: true });
    save(v);
  }
  /** Statuszeile + Knopf an den Speicherstand anpassen. justSaved → Einblend-Animation erneut abspielen. manual: nur die Änderungszeile. */
  function refresh(justSaved) {
    if (manual) { hint.textContent = weightDeltaText(step.get(), cur); return; }
    const e = store.weightOn(cur);
    const ref = referenceEntry(cur);
    if (undo && (undo.date !== cur || !e)) clearUndo();   // Tag gewechselt oder Eintrag weg (Löschen im Verlauf, Import) → kein Rückgängig mehr
    const text = e ? (cur === today() ? 'Heute gespeichert' : 'Gespeichert') : 'Noch nicht eingetragen';
    if (status.dataset.text !== text) {   // nur bei neuer Aussage neu aufbauen
      clear(status);
      if (e) status.append(iconRing('check', { size: 20, kind: 'accent', className: 'wentry-check' }));   // Haken 0,7 × 20 = 14 und Strich 2.5 setzt der Kern (ui.iconRing/icon)
      status.append(el('span', null, text));
      status.dataset.text = text;
    }
    status.classList.toggle('saved', !!e);
    // Einblenden + Haken-Pop nur direkt nach dem Speichern; .just fällt danach weg, sonst spielte die Animation bei jedem
    // Neuaufbau der Heute-Seite erneut (entry.el wird dort in die neue Karte umgehängt)
    clearTimeout(justTimer);
    if (justSaved && e) {
      status.classList.remove('just'); void status.offsetWidth; status.classList.add('just');
      justTimer = setTimeout(() => status.classList.remove('just'), JUST_MS);
    } else status.classList.remove('just');
    const showUndo = !!(undo && e);
    sameBtn.hidden = !!e && !showUndo;
    setWeightAction(sameBtn, showUndo ? 'Rückgängig' : ref ? 'Wie zuletzt' : 'Speichern');   // derselbe Name und dieselbe Pille wie auf Heute
    if (!showUndo && ref) sameBtn.setAttribute('aria-label', `Wie zuletzt: ${fmtBodyKg(ref.kg)} eintragen`);   // VoiceOver hört den Wert, sichtbar steht er im Stepper
    else sameBtn.removeAttribute('aria-label');
  }

  // Auf Änderungen von außen reagieren (Rückgängig, Löschen im Verlauf, Import) – nicht während einer laufenden Eingabe
  const off = store.onStores(['weights'], () => {
    if (destroyed) return;
    if (pendingValue === null && !touched) step.set(prefill(), { silent: true });
    refresh(false);
  });
  // App wechselt in den Hintergrund: iOS pausiert Timer und kann die App beenden → ausstehende Änderung sofort speichern
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  refresh(false);

  return {
    el: root,
    getDate: () => cur,
    isBusy: () => saving || pendingValue !== null || !!undo,
    /** Aktueller Stepper-Wert (manual: der Aufrufer speichert ihn mit saveWeight, z. B. nach dem Schließen des Sheets) */
    value: () => step.get(),
    setDate(d) {
      if (!d || d === cur) return;
      flush(true);
      clearUndo();
      cur = d;
      touched = false;
      step.set(prefill(), { silent: true });
      refresh(false);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;           // vor flush(): ein jetzt noch gespeicherter Wert bekommt den Toast (die Statuszeile ist gleich weg)
      off();
      document.removeEventListener('visibilitychange', onHide);
      flush();
      clearUndo();
      clearTimeout(justTimer);
    },
  };
}
