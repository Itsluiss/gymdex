// GymDex – Gewichtseingabe (SPEC §1.5 / §8.5). Wird von der Heute-Karte und vom Gewicht-Screen geteilt.
// Stepper ±0,1 kg (30–300), speichert 1,2 s nach der letzten Änderung über store.putWeight (ein Eintrag je Tag),
// Toast „Gewicht 82,1 kg gespeichert · Rückgängig“, Textknopf „Gleich wie zuletzt“ (1 Tipp), wenn der Tag noch leer ist.

import * as store from '../core/store.js';
import { el, stepper, toast } from '../core/ui.js';
import { fmtKg } from '../core/format.js';
import { today } from '../core/dates.js';
import { LIMITS } from '../core/constants.js';

const SAVE_DELAY_MS = 1200;
const DEFAULT_KG = 80;

/** Vorlage-Eintrag für ein Datum: nächster Eintrag davor, sonst der nächste danach (für heute = der letzte Eintrag). */
function referenceEntry(date) {
  const ws = store.state.weights || []; // nach Datum aufsteigend sortiert
  let before = null;
  let after = null;
  for (const w of ws) {
    if (w.date < date) before = w;
    else if (w.date > date && !after) after = w;
  }
  return before || after || null;
}

/**
 * weightEntry({ date, compact, onSaved }) → { el, setDate(date), destroy(), getDate() }
 * compact = true → mittlerer Stepper (Heute-Karte), sonst groß (Gewicht-Screen).
 */
export function weightEntry({ date = today(), compact = false, onSaved = null } = {}) {
  let cur = date || today();
  let timer = null;
  let pendingValue = null;
  let destroyed = false;

  const prefill = () => {
    const e = store.weightOn(cur);
    if (e) return e.kg;
    const ref = referenceEntry(cur);
    return ref ? ref.kg : DEFAULT_KG;
  };

  const step = stepper({
    value: prefill(), step: 0.1, min: LIMITS.bodyKg.min, max: LIMITS.bodyKg.max, decimals: 1, unit: 'kg',
    size: compact ? 'md' : 'lg', title: 'Körpergewicht',
    onChange: (v) => schedule(v),
  });
  const status = el('div', { class: 'wentry-status caption', 'aria-live': 'polite' });
  const sameBtn = el('button', { class: 'btn btn-text btn-sm wentry-same', type: 'button', onClick: () => onSame() });
  const root = el('div', { class: 'wentry' + (compact ? ' wentry-compact' : '') },
    step.el,
    el('div', { class: 'wentry-foot' }, status, sameBtn));

  function schedule(v) {
    pendingValue = v;
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  }
  /** Ausstehende Änderung sofort speichern (Datumswechsel, Verlassen der Seite). */
  function flush() {
    clearTimeout(timer); timer = null;
    if (pendingValue === null) return;
    const v = pendingValue; pendingValue = null;
    save(v);
  }
  function save(v) {
    const d = cur;
    const kg = Math.round((Number(v) || 0) * 10) / 10;
    if (!Number.isFinite(kg) || kg < LIMITS.bodyKg.min || kg > LIMITS.bodyKg.max) { refresh(false); return; }
    const existing = store.weightOn(d);
    if (existing && Math.abs(existing.kg - kg) < 0.05) { refresh(false); return; } // unverändert – nichts zu tun
    const { entry, previous } = store.putWeight(d, kg);
    refresh(true);
    toast({
      text: `Gewicht ${fmtKg(entry.kg)} gespeichert`,
      actionLabel: 'Rückgängig',
      onAction: () => {
        // Rückgängig: alten Wert zurück oder den neuen Eintrag entfernen (SPEC §0.4)
        if (previous !== null && previous !== undefined) store.putWeight(d, previous);
        else store.remove('weights', entry.id);
      },
    });
    if (typeof onSaved === 'function') {
      try { onSaved(entry); } catch (err) { console.error('[weightEntry] onSaved', err); }
    }
  }
  /** „Gleich wie zuletzt“: letzten Wert ohne Stepper-Tipp als Eintrag des Tages übernehmen. */
  function onSame() {
    if (store.weightOn(cur)) return;
    const ref = referenceEntry(cur);
    pendingValue = null; clearTimeout(timer); timer = null;
    const v = ref ? ref.kg : step.get();
    step.set(v, { silent: true });
    save(v);
  }
  /** Statuszeile + Knopf an den Speicherstand anpassen. justSaved → Einblend-Animation erneut abspielen. */
  function refresh(justSaved) {
    const e = store.weightOn(cur);
    const ref = referenceEntry(cur);
    if (e) {
      status.textContent = cur === today() ? 'Heute gespeichert ✓' : 'Gespeichert ✓';
      if (justSaved) { status.classList.remove('saved'); void status.offsetWidth; }
      status.classList.add('saved');
    } else {
      status.textContent = 'Noch nicht eingetragen';
      status.classList.remove('saved');
    }
    sameBtn.hidden = !!e;
    sameBtn.textContent = ref ? 'Gleich wie zuletzt' : 'Speichern';
  }

  // Auf Änderungen von außen reagieren (Rückgängig, Löschen im Verlauf, Import) – nicht während einer laufenden Eingabe
  const off = store.onStores(['weights'], () => {
    if (destroyed) return;
    if (pendingValue === null) step.set(prefill(), { silent: true });
    refresh(false);
  });
  // App wechselt in den Hintergrund: iOS pausiert Timer und kann die App beenden → ausstehende Änderung sofort speichern
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  refresh(false);

  return {
    el: root,
    getDate: () => cur,
    setDate(d) {
      if (!d || d === cur) return;
      flush();
      cur = d;
      step.set(prefill(), { silent: true });
      refresh(false);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      off();
      document.removeEventListener('visibilitychange', onHide);
      flush();
    },
  };
}
