// GymDex – Dex: die Sammlung aller Maschinen als Karten (SPEC §3).
// Kopf mit Zähler + Suche, Filter-Chips (Muskelgruppen) + Sortier-Chip, 2-spaltiges Kartenraster, Leerzustände.
import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, qs, debounce, page, header, icon, iconButton, button, chips, openSheet, emptyState } from '../core/ui.js';
import { machineStats, SORTS, sortMachines, filterMachines, totalSessions } from '../core/stats.js';
import { MUSCLE_GROUPS } from '../core/constants.js';
import { today, diffDays, fmtRel, DAY_MS } from '../core/dates.js';
import { fmtSet, fmtKg, fmtInt, fmtNum } from '../core/format.js';
import { openSetSheet } from '../components/setSheet.js';

// Kurzform für den Sortier-Chip („Sortieren: Zuletzt“) + Erklärung im Sortier-Sheet
const SORT_SHORT = { recent: 'Zuletzt', sessions: 'Häufigste', heaviest: 'Schwerste', neglected: 'Lange nicht', name: 'Name' };
const SORT_SUB = {
  recent: 'Letztes Training zuerst',
  sessions: 'Meiste Trainings zuerst',
  heaviest: 'Höchstes Rekord-Gewicht zuerst',
  neglected: 'Ältestes Training zuerst, ungenutzte zuletzt',
  name: 'A bis Z',
};
const TAG_DAYS = 7; // „PR“ / „Neu“ bleiben 7 Tage sichtbar

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

function currentSort() {
  const s = store.getSettings().dexSort;
  return SORTS.some((x) => x.id === s) ? s : 'recent';
}
function currentFilter() {
  const f = store.getSettings().dexFilter;
  return f === 'all' || MUSCLE_GROUPS.some((g) => g.id === f) ? f : 'all';
}
function subtitleText() {
  return `${plural(store.state.machines.length, 'Maschine', 'Maschinen')} · ${plural(totalSessions(), 'Training', 'Trainings')}`;
}

/** Zweite Kartenzeile – hängt von der Sortierung ab (SPEC §3.4). strong = gedämpft-kräftig (vernachlässigt). Cardio: Stufe/Minuten statt kg. */
function subLine(st, sortId, m) {
  const cardio = !!m && m.category === 'Cardio';
  switch (sortId) {
    case 'sessions':
      return { text: st.sessionCount ? plural(st.sessionCount, 'Training', 'Trainings') : 'Noch kein Satz', strong: false };
    case 'heaviest':
      return { text: st.bestSet ? `PR ${cardio ? `Stufe ${fmtNum(st.bestSet.weight, 0)} · ${fmtInt(st.bestSet.reps)} Min.` : fmtSet(st.bestSet.weight, st.bestSet.reps, true)}` : 'Noch kein Satz', strong: false };
    case 'name':
      return { text: st.bestSet ? `Lv ${st.level.level} · ${cardio ? `Stufe ${fmtNum(st.bestSet.weight, 0)}` : `PR ${fmtKg(st.bestSet.weight)}`}` : `Lv ${st.level.level} · noch kein Satz`, strong: false };
    case 'neglected':
    default:
      return st.lastDate ? { text: fmtRel(st.lastDate), strong: st.neglected } : { text: 'Noch kein Satz', strong: false };
  }
}

/** Eine Dex-Karte: Foto 4:5, Name, Sortier-Zeile, Level-Balken, „+“ für einen Satz. */
function machineCard(m, sortId) {
  const st = machineStats(m.id);
  const isNew = !!m.createdAt && Date.now() - m.createdAt <= TAG_DAYS * DAY_MS;
  const recentPR = !!st.lastPRDate && diffDays(st.lastPRDate, today()) <= TAG_DAYS;
  const src = m.thumb || m.photo || null;
  const photo = src
    ? el('img', { class: 'photo-card', src, alt: '', loading: 'lazy', decoding: 'async' })
    : el('div', { class: 'photo-card dex-card-placeholder' }, icon('dumbbell', { size: 36 }));
  const sub = subLine(st, sortId, m);
  const open = () => router.navigate('/dex/' + m.id);
  const plus = el('button', {
    class: 'dex-card-plus', type: 'button', 'aria-label': `Satz loggen: ${m.name}`, title: 'Satz loggen',
    onClick: (e) => { e.stopPropagation(); openSetSheet({ machineId: m.id }); },
  }, icon('plus', { size: 18, stroke: 2 }));
  return el('div', {
    class: 'card flush dex-card', role: 'button', tabIndex: 0, 'aria-label': m.name,
    onClick: open,
    // nur Tasten auf der Karte selbst – Enter/Leertaste auf dem „+“-Knopf gehören dem Knopf
    onKeydown: (e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
  },
  photo,
  el('div', { class: 'dex-card-body' },
    el('div', { class: 'dex-card-text' },
      el('div', { class: 'dex-card-name' },
        st.trainedToday ? el('span', { class: 'dot-accent dex-card-dot', title: 'Heute trainiert' }) : null,
        el('span', { class: 'dex-card-name-text' }, m.name),
        recentPR ? el('span', { class: 'tag accent' }, 'PR') : null,
        isNew ? el('span', { class: 'tag' }, 'Neu') : null),
      el('div', { class: 'dex-card-sub ' + (sub.strong ? 'muted-strong' : 'muted') }, sub.text)),
    plus),
  el('div', { class: 'track level-bar dex-card-level', title: `Level ${st.level.level}` },
    el('div', { class: 'fill accent', style: { width: (st.level.progress * 100).toFixed(1) + '%' } })));
}

/** Sortier-Sheet: 5 Radio-Zeilen, Auswahl wird in settings.dexSort gespeichert. */
function openSortSheet() {
  const cur = currentSort();
  let h = null;
  const rows = SORTS.map((s) => el('button', {
    class: 'dex-radio', type: 'button', role: 'radio', 'aria-checked': String(s.id === cur),
    onClick: () => { store.saveSettings({ dexSort: s.id }); if (h) h.close(); },
  },
  el('span', { class: 'dex-radio-text' }, el('span', { class: 'dex-radio-label' }, s.label), el('span', { class: 'dex-radio-sub' }, SORT_SUB[s.id] || '')),
  s.id === cur ? icon('check', { size: 22 }) : el('span', { class: 'dex-radio-spacer' })));
  h = openSheet({ title: 'Sortieren', size: 'auto', content: el('div', { class: 'dex-radios', role: 'radiogroup', 'aria-label': 'Sortierung' }, ...rows) });
  return h;
}

export default {
  name: 'dex',
  title: 'Dex',
  render(root) {
    let query = '';

    // ---- Suche (eingeklappt; Fokus erst nach Tipp auf die Lupe) ----
    const searchInput = el('input', {
      type: 'search', class: 'dex-search-input', placeholder: 'Maschine suchen…', inputmode: 'search', enterkeyhint: 'search',
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Maschine suchen',
      onInput: debounce(() => { query = searchInput.value; renderGrid(); }, 120),
      onKeydown: (e) => { if (e.key === 'Enter') searchInput.blur(); else if (e.key === 'Escape') closeSearch(); },
    });
    const searchRow = el('div', { class: 'dex-search', hidden: true }, searchInput, iconButton('x', { label: 'Suche schließen', onClick: () => closeSearch() }));
    function closeSearch() {
      searchRow.hidden = true;
      searchInput.value = '';
      if (query) { query = ''; renderGrid(); }
    }
    function toggleSearch() {
      if (searchRow.hidden) { searchRow.hidden = false; searchInput.focus(); } else closeSearch();
    }

    // ---- Kopf ----
    const hdr = header({ title: 'Dex', subtitle: subtitleText(), right: iconButton('search', { label: 'Maschine suchen', onClick: toggleSearch }), large: true });
    const subEl = qs('.header-sub', hdr);

    // ---- Filter-Chips + Sortier-Chip ----
    const filterChips = chips({
      items: [{ id: 'all', label: 'Alle' }, ...MUSCLE_GROUPS.map((g) => ({ id: g.id, label: g.label }))],
      value: currentFilter(),
      onChange: (id) => { if (id !== currentFilter()) store.saveSettings({ dexFilter: id }); },
    });
    const sortLabel = el('span');
    const sortBtn = el('button', { class: 'chip chip-action dex-sort', type: 'button', 'aria-haspopup': 'dialog', onClick: openSortSheet }, icon('sort', { size: 16 }), sortLabel);
    const toolbar = el('div', { class: 'dex-toolbar' }, filterChips.el, sortBtn);

    // ---- Raster ----
    const gridHost = el('div', { class: 'dex-grid-host' });
    root.append(page(hdr, searchRow, toolbar, gridHost));

    function renderGrid() {
      const sortId = currentSort();
      const filterId = currentFilter();
      filterChips.set(filterId);
      sortLabel.textContent = 'Sortieren: ' + (SORT_SHORT[sortId] || 'Zuletzt');
      if (subEl) subEl.textContent = subtitleText();
      clear(gridHost);

      const all = store.state.machines;
      if (!all.length) {
        toolbar.hidden = true;
        searchRow.hidden = true;
        searchInput.value = ''; query = '';
        gridHost.append(emptyState({
          icon: 'camera', dashed: true,
          title: 'Erste Maschine scannen',
          text: 'Foto machen, Reps eintragen – fertig.',
          action: { label: 'Scannen', icon: 'camera', onClick: () => router.navigate('/scan/maschine') },
        }));
        return;
      }
      toolbar.hidden = false;

      const list = sortMachines(filterMachines(all, filterId, query), sortId);
      if (!list.length) {
        const q = query.trim();
        gridHost.append(el('div', { class: 'dex-empty-filter' },
          el('div', null, q ? `Keine Maschine für „${q}“.` : 'Keine Maschine in dieser Gruppe.'),
          q
            ? button('Suche löschen', { kind: 'text', onClick: () => closeSearch() })
            : filterId !== 'all' ? button('Alle anzeigen', { kind: 'text', onClick: () => store.saveSettings({ dexFilter: 'all' }) }) : null));
        return;
      }
      gridHost.append(el('div', { class: 'dex-grid' }, ...list.map((m) => machineCard(m, sortId))));
    }

    renderGrid();
    const off = store.onStores(['machines', 'sets', 'settings'], () => {
      const y = window.scrollY;
      renderGrid();
      window.scrollTo(0, y);
    });
    return () => { off(); };
  },
};
