// GymDex – „Maschine wählen“ (SPEC §2.4, Redesign §3.9): Foto-Frage, KI-Alternativen (Chips), Suche (.field), Zuletzt-Kacheln im Stat-Kachel-Look
// (erst ab RECENT_FROM Maschinen – bei wenigen stünde jede doppelt da), danach alle Maschinen nach Muskelgruppe (ein Overline je Gruppe, listRow) – jede
// GENAU EINMAL unter ihrer Hauptgruppe (insights.mainGroup, dieselbe Gruppe wie die Farbe der Dex-Karte); Nebenmuskeln findet die Suche.
// Standardliste („+ Neue Maschine“) mit eigenem Namen. Legt selbst nichts an – meldet {machineId} oder {newMachine} an onPick.

import * as store from '../core/store.js';
import { el, clear, button, chips, thumb, listRow, openSheet, caption, icon } from '../core/ui.js';
import { machineStats, sortMachines, filterMachines, sessionMinutes } from '../core/stats.js';
import { mainGroup } from '../core/insights.js';
import { findMachineByName } from '../core/workout.js';
import { fmtSet, fmtNum, fmtInt, fmtMinutes, fmtWhen, ELLIPSIS } from '../core/format.js';
import { MUSCLE_GROUPS, STANDARD_MACHINES, nameNorm } from '../core/constants.js';

const RECENT_MAX = 6;
const RECENT_FROM = 8;   // „ZULETZT“ erst ab 8 Maschinen: darunter passt die ganze Liste auf einen Blick, die Kacheln wiederholten nur ihre Zeilen
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de');

/** Zeilen-Meta wie die Dex-Karte, MIT Wann: „Level 4 · 70 × 8 · heute“ = bester Satz der LETZTEN Einheit (kompakt wie jede Zeile, in der der Satz neben
 *  anderem steht – format.fmtSet). Das „heute“ / „vor 3 Tagen“ zeigt, dass es die letzte Einheit ist und nicht der Rekord (den nennt der Kopf des
 *  Satz-Sheets „Level 5 · Rekord 170 kg × 8“). Körpergewicht „12 Wdh.“, Cardio „Stufe 8 · 20 min“ (Minuten der Einheit; ohne Stufe „20 min“), ohne Sätze „Level 1 · noch kein Satz“ */
function metaFor(m) {
  const s = machineStats(m.id);
  const last = s.sessions.length ? s.sessions[s.sessions.length - 1] : null;
  const b = last ? last.bestSet : null;
  if (!b) return `Level ${s.level.level} · noch kein Satz`;
  const setText = m.category === 'Cardio' ? [Number(b.weight) > 0 ? `Stufe ${fmtNum(b.weight, 0)}` : null, fmtMinutes(sessionMinutes(last))].filter(Boolean).join(' · ')   // Stufe 0 entfällt
    : Number(b.weight) > 0 ? fmtSet(b.weight, b.reps) : `${fmtInt(b.reps)} Wdh.`;
  return `Level ${s.level.level} · ${setText} · ${fmtWhen(last.date)}`;
}
function stdMatches(s, q) {
  const n = q.toLowerCase();
  return s.name.toLowerCase().includes(n) || s.muscles.some((m) => m.toLowerCase().includes(n)) || s.category.toLowerCase().includes(n);
}
const stdByName = (name) => { const n = nameNorm(name); return n ? STANDARD_MACHINES.find((s) => nameNorm(s.name) === n) || null : null; };
const stdGroup = (s) => mainGroup({ muscles: s.muscles, category: s.category });   // auch die Standardliste: jeder Name genau einmal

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
      el('div', { class: 'grow' }, el('div', { class: 'mpick-question title' }, title || 'Welche Maschine ist das?'), captionText ? caption(captionText) : null)));
  } else if (captionText) headParts.push(caption(captionText));

  const search = el('input', {
    class: 'field', type: 'search', placeholder: `Maschine suchen${ELLIPSIS}`, inputmode: 'search', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Maschine suchen',
    onInput: (e) => { query = e.target.value; renderList(); },
  });
  const searchWrap = el('div', { class: 'mpick-search' }, icon('search', { size: 20 }), search);   // Lupe wie im Essen-Sheet
  const own = el('input', {
    class: 'field', type: 'text', placeholder: `Eigener Name${ELLIPSIS}`, inputmode: 'text', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Eigener Name',
    onInput: (e) => { query = e.target.value; renderList(); },
    onKeydown: (e) => { if (e.key === 'Enter') submitOwn(); },
  });
  const ownRow = el('div', { class: 'mpick-own', hidden: true }, own, button('Weiter', { kind: 'secondary', size: 'sm', onClick: submitOwn }));
  const listEl = el('div', { class: 'mpick-list' });
  const root = el('div', { class: 'mpick' }, headParts, buildAlts(), searchWrap, ownRow, listEl);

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
    return el('div', { class: 'mpick-alts' }, el('div', { class: 'label' }, 'Vorschläge'), row.el);
  }

  // ---------- Listen ----------
  function resetQuery() { query = ''; search.value = ''; own.value = ''; }
  function renderAll() {
    const empty = available().length === 0;
    const std = standardMode || empty;
    searchWrap.hidden = std;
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
    // „ZULETZT“ nur, wenn die Liste lang ist (ab RECENT_FROM Maschinen) – bei 7 Maschinen stünde jede Kachel noch einmal als Zeile direkt darunter
    const recent = all.length >= RECENT_FROM ? sortMachines(all, 'recent').filter((m) => machineStats(m.id).lastDate).slice(0, RECENT_MAX) : [];
    if (recent.length) listEl.append(el('div', { class: 'mpick-section label' }, 'Zuletzt'), el('div', { class: 'mpick-grid' }, recent.map(tileFor)));
    // danach direkt die Gruppen (Brust, Rücken, …) – ein Overline je Abschnitt, kein leeres „Alle“ davor (Spec §2.3)
    for (const g of groupMachines(all)) listEl.append(el('div', { class: 'mpick-group label' }, g.label), el('div', { class: 'list' }, g.items.map(rowFor)));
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
      const items = list.filter((s) => stdGroup(s) === g.id);
      if (!items.length) continue;
      listEl.append(el('div', { class: 'mpick-group label' }, g.label), el('div', { class: 'list' }, items.map(stdRow)));
    }
    const rest = list.filter((s) => !stdGroup(s));
    if (rest.length) listEl.append(el('div', { class: 'mpick-group label' }, 'Sonstiges'), el('div', { class: 'list' }, rest.map(stdRow)));
  }
  /** Jede Maschine genau EINMAL – unter ihrer Hauptgruppe (insights.mainGroup: meiste Muskeln, bei Gleichstand der zuerst genannte; Cardio über die
   *  Kategorie) – Brustpresse steht unter BRUST, nicht noch einmal unter ARME. Ohne Gruppe unter „Sonstiges“; Nebenmuskeln findet die Suche (alle Muskeln). */
  function groupMachines(list) {
    const out = [];
    for (const g of MUSCLE_GROUPS) {
      const items = list.filter((m) => mainGroup(m) === g.id).sort(byName);
      if (items.length) out.push({ id: g.id, label: g.label, items });
    }
    const rest = list.filter((m) => !mainGroup(m)).sort(byName);
    if (rest.length) out.push({ id: 'other', label: 'Sonstiges', items: rest });
    return out;
  }
  function rowFor(m) {
    return listRow({ thumb: thumb(m.thumb, { size: 44, radius: 12 }), title: m.name, meta: metaFor(m), chevron: false, onClick: () => pickMachine(m) });
  }
  /** Zuletzt-Kachel im .stat-tile-Look (--surface-2, --radius-sm): Thumb 56 + Name */
  function tileFor(m) {
    return el('button', { class: 'mpick-tile', type: 'button', title: m.name, onClick: () => pickMachine(m) },
      thumb(m.thumb, { size: 56, radius: 16 }), el('span', { class: 'mpick-tile-name' }, m.name));
  }
  function stdRow(s) {
    return listRow({
      thumb: thumb(null, { size: 44, radius: 12 }), title: s.name, meta: s.muscles.length ? s.muscles.join(' · ') : s.category, chevron: false,
      onClick: () => pickNew({ name: s.name, muscles: s.muscles, category: s.category }),
    });
  }

  renderAll();
  off = store.onStores(['machines', 'sets'], () => { if (!done) renderList(); });
  return handle;
}
