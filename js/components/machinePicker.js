// GymDex – „Maschine wählen“ (SPEC §2.4): Foto-Frage, KI-Alternativen, Suche, Zuletzt-Kacheln, Alle nach Muskelgruppe,
// Standardliste („+ Neue Maschine“) mit eigenem Namen. Legt selbst nichts an – meldet {machineId} oder {newMachine} an onPick.

import * as store from '../core/store.js';
import { el, clear, button, chips, thumb, listRow, openSheet, caption } from '../core/ui.js';
import { machineStats, sortMachines, filterMachines } from '../core/stats.js';
import { findMachineByName } from '../core/workout.js';
import { fmtSet, fmtNum, fmtInt } from '../core/format.js';
import { MUSCLE_GROUPS, STANDARD_MACHINES, groupsOf, nameNorm } from '../core/constants.js';

const RECENT_MAX = 6;
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de');

/** Zeilen-Meta „Lv 4 · 80×10“ (letzter Satz), ohne Sätze „Lv 1 · noch kein Satz“ */
function metaFor(m) {
  const s = machineStats(m.id);
  const last = s.sets.length ? s.sets[s.sets.length - 1] : null;
  let setText = 'noch kein Satz';
  if (last) setText = m.category === 'Cardio' ? `St. ${fmtNum(last.weight, 0)} · ${fmtInt(last.reps)} min` : fmtSet(last.weight, last.reps);
  return `Lv ${s.level.level} · ${setText}`;
}
function stdMatches(s, q) {
  const n = q.toLowerCase();
  return s.name.toLowerCase().includes(n) || s.muscles.some((m) => m.toLowerCase().includes(n)) || s.category.toLowerCase().includes(n);
}
const stdByName = (name) => { const n = nameNorm(name); return n ? STANDARD_MACHINES.find((s) => nameNorm(s.name) === n) || null : null; };
const stdGroupIds = (s) => groupsOf({ muscles: s.muscles, category: s.category });

/**
 * Core-Lücke (ui.js attachSwipeDown): die Sheet-Kopfzeile fängt den Zeiger per setPointerCapture ein, aktuelle Browser
 * schicken den Klick dann an die Kopfzeile statt an das ×. Ein kurzer Tipp auf × schließt das Sheet trotzdem
 * (close() ist idempotent – kommt der Klick doch an, passiert nichts doppelt). Für alle Sheets dieses Bereichs mit ×.
 */
export function fixSheetClose(h) {
  const btn = h && h.el ? h.el.querySelector('.sheet-close') : null;
  const head = btn ? btn.parentNode : null;
  if (!btn || !head) return;
  let armed = false, x = 0, y = 0;
  btn.addEventListener('pointerdown', (e) => { armed = true; x = e.clientX; y = e.clientY; });
  head.addEventListener('pointerup', (e) => {
    if (!armed) return; armed = false;
    if (Math.abs(e.clientX - x) < 12 && Math.abs(e.clientY - y) < 12) h.close();
  });
  head.addEventListener('pointercancel', () => { armed = false; });
}

/**
 * Sheet (full) zum Wählen einer Maschine. onPick({machineId}) oder onPick({newMachine:{name,muscles,category}}) –
 * das Sheet schließt sich vorher selbst. caption = einzeilige Notiz unter der Frage (z. B. „KI nicht erreichbar – wähle selbst“).
 */
export function openMachinePicker({ photo = null, alternatives = [], exclude = [], title = null, caption: captionText = null, onPick = null } = {}) {
  const excl = new Set(Array.isArray(exclude) ? exclude : []);
  let query = '';
  let standardMode = false;
  let done = false;
  let off = null;

  const available = () => store.state.machines.filter((m) => !excl.has(m.id));

  // ---------- Kopf ----------
  const headParts = [];
  if (photo) {
    headParts.push(el('div', { class: 'mpick-head' },
      el('img', { class: 'mpick-photo', src: photo, alt: '' }),
      el('div', { class: 'grow' }, el('div', { class: 'mpick-question' }, title || 'Welche Maschine ist das?'), captionText ? caption(captionText) : null)));
  } else if (captionText) headParts.push(caption(captionText));

  const search = el('input', {
    type: 'search', placeholder: 'Maschine suchen…', inputmode: 'search', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Maschine suchen',
    onInput: (e) => { query = e.target.value; renderList(); },
  });
  const own = el('input', {
    type: 'text', placeholder: 'Eigener Name…', inputmode: 'text', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Eigener Name',
    onInput: (e) => { query = e.target.value; renderList(); },
    onKeydown: (e) => { if (e.key === 'Enter') submitOwn(); },
  });
  const ownRow = el('div', { class: 'mpick-own', hidden: true }, own, button('Weiter', { kind: 'secondary', size: 'sm', onClick: submitOwn }));
  const listEl = el('div', { class: 'mpick-list' });
  const root = el('div', { class: 'mpick' }, headParts, buildAlts(), search, ownRow, listEl);

  const handle = openSheet({
    title: photo ? '' : (title || 'Maschine wählen'), size: 'full', content: root, className: 'mpick-sheet',
    onClose: () => { if (off) off(); },
  });
  fixSheetClose(handle);

  // ---------- Auswahl ----------
  function pick(result) {
    if (done) return;
    done = true;
    handle.close();
    if (onPick) { try { onPick(result); } catch (e) { console.error('[machinePicker] onPick', e); } }
  }
  function pickMachine(m) { if (m) pick({ machineId: m.id }); }
  function pickNew({ name, muscles = [], category = null }) {
    const clean = String(name || '').trim();
    const existing = clean ? findMachineByName(clean) : null;
    if (existing && !excl.has(existing.id)) { pickMachine(existing); return; }   // Duplikat-Schutz: gleicher nameNorm = gleiche Maschine
    const std = stdByName(clean);
    pick({ newMachine: {
      name: clean || 'Unbenannte Maschine',
      muscles: muscles.length ? muscles.slice() : (std ? std.muscles.slice() : []),
      category: category || (std ? std.category : 'Maschine'),
    } });
  }
  function submitOwn() {
    const v = own.value.trim();
    if (!v) { own.focus(); return; }
    pickNew({ name: v });
  }

  // ---------- KI-Alternativen ----------
  function buildAlts() {
    const items = []; const seen = new Set(); const targets = new Map();
    for (const a of Array.isArray(alternatives) ? alternatives : []) {
      if (!a) continue;
      const m = a.matchId ? store.machine(a.matchId) : (a.name ? findMachineByName(a.name) : null);
      if (m && excl.has(m.id)) continue;
      const label = m ? m.name : String(a.name || '').trim();
      const key = nameNorm(label);
      if (!label || seen.has(key)) continue;
      seen.add(key);
      const id = 'alt' + items.length;
      items.push({ id, label });
      targets.set(id, m ? { machine: m } : { name: label });
    }
    if (!items.length) return null;
    const row = chips({ items, value: null, scroll: true, onChange: (id) => { const t = targets.get(id); if (!t) return; if (t.machine) pickMachine(t.machine); else pickNew({ name: t.name }); } });
    return el('div', { class: 'mpick-alts' }, el('div', { class: 'field-label' }, 'Vorschläge'), row.el);
  }

  // ---------- Listen ----------
  function resetQuery() { query = ''; search.value = ''; own.value = ''; }
  function renderAll() {
    const empty = available().length === 0;
    const std = standardMode || empty;
    search.hidden = std;
    ownRow.hidden = !std;
    if (empty) handle.setFooter(null);   // Leerzustand: Standardliste direkt, kein Umschalter nötig
    else if (std) handle.setFooter(button('Zurück zur Liste', { kind: 'text', icon: 'chevronLeft', full: true, onClick: () => { standardMode = false; resetQuery(); renderAll(); } }));
    else handle.setFooter(button('Neue Maschine', { kind: 'secondary', icon: 'plus', full: true, onClick: () => { standardMode = true; resetQuery(); renderAll(); } }));
    renderList();
  }
  function renderList() {
    clear(listEl);
    const all = available();
    const q = query.trim();
    if (standardMode || all.length === 0) { renderStandard(q); return; }
    if (q) {
      const hits = filterMachines(all, 'all', q).sort(byName);
      if (hits.length) listEl.append(el('div', { class: 'list' }, hits.map(rowFor)));
      else listEl.append(el('div', { class: 'mpick-empty' }, 'Keine Maschine gefunden.'));
      listEl.append(button(`„${q}“ neu anlegen`, { kind: 'secondary', icon: 'plus', full: true, onClick: () => pickNew({ name: q }) }));
      return;
    }
    const recent = sortMachines(all, 'recent').filter((m) => machineStats(m.id).lastDate).slice(0, RECENT_MAX);
    if (recent.length) listEl.append(el('div', { class: 'mpick-section' }, 'Zuletzt'), el('div', { class: 'mpick-grid' }, recent.map(tileFor)));
    listEl.append(el('div', { class: 'mpick-section' }, 'Alle'));
    for (const g of groupMachines(all)) listEl.append(el('div', { class: 'mpick-group' }, g.label), el('div', { class: 'list' }, g.items.map(rowFor)));
  }
  /** Standardliste minus bereits vorhandene Namen, nach Gruppen */
  function renderStandard(q) {
    const ownedNorm = new Set(store.state.machines.map((m) => m.nameNorm || nameNorm(m.name)));
    const list = STANDARD_MACHINES.filter((s) => !ownedNorm.has(nameNorm(s.name)) && (!q || stdMatches(s, q)));
    if (!list.length) {
      listEl.append(el('div', { class: 'mpick-empty' }, q ? `Kein Standardname passt – „Weiter“ legt „${q}“ an.` : 'Alle Standard-Maschinen sind schon angelegt – tipp einen eigenen Namen ein.'));
      return;
    }
    for (const g of MUSCLE_GROUPS) {
      const items = list.filter((s) => stdGroupIds(s).includes(g.id));
      if (!items.length) continue;
      listEl.append(el('div', { class: 'mpick-group' }, g.label), el('div', { class: 'list' }, items.map(stdRow)));
    }
  }
  /** Eine Maschine erscheint unter jeder ihrer Gruppen; ohne Gruppe unter „Sonstiges“ */
  function groupMachines(list) {
    const out = [];
    for (const g of MUSCLE_GROUPS) {
      const items = list.filter((m) => groupsOf(m).includes(g.id)).sort(byName);
      if (items.length) out.push({ id: g.id, label: g.label, items });
    }
    const rest = list.filter((m) => groupsOf(m).length === 0).sort(byName);
    if (rest.length) out.push({ id: 'other', label: 'Sonstiges', items: rest });
    return out;
  }
  function rowFor(m) {
    return listRow({ thumb: thumb(m.thumb, { size: 40, radius: 10 }), title: m.name, meta: metaFor(m), chevron: false, onClick: () => pickMachine(m) });
  }
  function tileFor(m) {
    return el('button', { class: 'mpick-tile', type: 'button', onClick: () => pickMachine(m) },
      thumb(m.thumb, { size: 48, radius: 12 }), el('span', { class: 'mpick-tile-name' }, m.name));
  }
  function stdRow(s) {
    return listRow({
      thumb: thumb(null, { size: 40, radius: 10 }), title: s.name, meta: s.muscles.length ? s.muscles.join(' · ') : s.category, chevron: false,
      onClick: () => pickNew({ name: s.name, muscles: s.muscles, category: s.category }),
    });
  }

  renderAll();
  off = store.onStores(['machines', 'sets'], () => { if (!done) renderList(); });
  return handle;
}
