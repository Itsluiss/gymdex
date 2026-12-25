// GymDex – Dex: die Sammlung aller Maschinen als getönte Karten (Redesign-Spec §3.2, Twist §6).
// Kopf: Display-Titel, Zähler-Zeile „7 MASCHINEN · DEX-LEVEL 4“ (gefiltert „2 MASCHINEN · 12 SÄTZE DIESE WOCHE“), rechts Sortieren + Lupe als Kopf-Knöpfe;
// darunter Filter-Chips (Muskelgruppen, nur der Name – wie die Filter der Referenz) über die volle Breite, eine Spalte Verlaufskarten je Hauptgruppe,
// Leerzustände. Glow türkis oben links hinter dem Titel wie Heute/Kalender.
// Karte wie die Bildkarten der Referenz: links Pille „LEVEL 4“ + höchstens EIN Tag (PR vor NEU) · Name 24/900 · Meta „82,5 × 8 · heute“ (einzeilig, Satz kompakt) · Level-Balken;
// rechts das Foto als Anschnitt bis zum Kartenrand (ohne Foto eine große Hantel als Wasserzeichen), unten rechts der einzige Kreis „+“ (Satz loggen,
// Tap-Budget SPEC §0.12/§2.5). Die übrige Karte öffnet das Detail. Keine Sparkline, kein e1RM auf der Karte (steht im Detail).
// „Wann“ über format.fmtWhen (heute · gestern · vor 3 Tagen · 16. Dez.) – dieselbe Leiter wie Heute und das Detail; Minuten über format.fmtMinutes („25 min“).
import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, qs, debounce, page, header, icon, iconButton, button, chips, openSheet, emptyState, glow, onVisible } from '../core/ui.js';
import { machineStats, SORTS, sortMachines, filterMachines, totals, sessionMinutes } from '../core/stats.js';
import { weekGroupSets, mainGroup } from '../core/insights.js';
import { MUSCLE_GROUPS } from '../core/constants.js';
import { today, diffDays, DAY_MS } from '../core/dates.js';
import { fmtSet, fmtInt, fmtNum, fmtWhen, fmtMinutes, ELLIPSIS } from '../core/format.js';
import { openSetSheet } from '../components/setSheet.js';

// Kurzform für den Sortier-Knopf im Kopf (aria-label/title „Sortieren · Zuletzt“) + Erklärung im Sortier-Sheet
const SORT_SHORT = { recent: 'Zuletzt', sessions: 'Häufigste', heaviest: 'Schwerste', neglected: 'Lange nicht', name: 'Name' };
const SORT_SUB = {
  recent: 'Letztes Training zuerst',
  sessions: 'Meiste Trainings zuerst',
  heaviest: 'Höchstes Rekord-Gewicht zuerst',
  neglected: 'Ältestes Training zuerst, ungenutzte zuletzt',
  name: 'A bis Z',
};
const NEW_DAYS = 7;  // „Neu“ bleibt 7 Tage nach dem Anlegen sichtbar
const PR_DAYS = 2;   // „PR“ nur, wenn der Rekord im LETZTEN Training lag und höchstens 2 Tage alt ist – mit 7 Tagen trug bei regelmäßiger Progression fast jede Karte das Abzeichen

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

function currentSort() {
  const s = store.getSettings().dexSort;
  return SORTS.some((x) => x.id === s) ? s : 'recent';
}
function currentFilter() {
  const f = store.getSettings().dexFilter;
  return f === 'all' || MUSCLE_GROUPS.some((g) => g.id === f) ? f : 'all';
}
const GROUP_LABEL = Object.fromEntries(MUSCLE_GROUPS.map((g) => [g.id, g.label]));   // nur fürs aria-label – sichtbar trägt die Kartenfarbe die Gruppe

/**
 * Kopf-Unterzeile (Versalien per CSS). Alle: „12 Maschinen · Dex-Level 9“ (Level-Teil .accent-text) – die Trainingszahl steht auf Heute und im Kalender,
 * so bleibt die Zeile auch bei 320 px einzeilig. „Dex-Level“ = Gesamt-Level der Sammlung (stats.totals): ein eigenes Wort, weil die Karten direkt darunter
 * „LEVEL 4“ der einzelnen Maschine tragen (ein Begriff je Bedeutung). Gefiltert: Treffer der Gruppe + ihre Sätze dieser Woche („2 Maschinen · 12 Sätze diese Woche“,
 * Sätze-Teil Limette = erledigt; ohne Satz nur die Trefferzahl) – die Zahl, die früher als „Rücken · 12“ im Chip stand und dort wie eine
 * Trefferzahl wirkte.
 */
function subtitleNodes(filterId = 'all') {
  const all = store.state.machines;
  if (filterId === 'all') {
    return [`${plural(all.length, 'Maschine', 'Maschinen')} · `, el('span', { class: 'accent-text' }, `Dex-Level ${fmtInt(totals().level.level)}`)];
  }
  const count = plural(filterMachines(all, filterId, '').length, 'Maschine', 'Maschinen');
  const sets = weekGroupSets(today())[filterId] || 0;
  return sets ? [`${count} · `, el('span', { class: 'accent-text' }, `${plural(sets, 'Satz', 'Sätze')} diese Woche`)] : [count];
}

/** Satz-Teil der Meta-Zeile, kompakt wie jede Zeile mit Satz + Zusatz (format.fmtSet: Heute, Tag-Sheet und Pausen-Pille schreiben denselben Satz genauso):
 *  „82,5 × 8“ · long (aria-label der Karte) „82,5 kg × 8“ · Körpergewicht „12 Wdh.“ (statt „– × 12“ bzw. „Körpergewicht × 12“, das die Zeile sprengt) */
const setLead = (s, long = false) => (Number(s.weight) > 0 ? fmtSet(s.weight, s.reps, long) : `${fmtInt(s.reps)} Wdh.`);

/**
 * Meta-Zeile der Karte, EINE Zeile (kein e1RM – das steht im Detail): „82,5 × 8 · heute“ = bester Satz der letzten Session.
 * „Schwerste“ zeigt den Rekord-Satz „PR 100 × 5 · 3. Dez.“ (Datum des Rekords), „Häufigste“ die Trainingszahl „14 Trainings · gestern“.
 * Cardio: nur Minuten + wann („25 min · vor 6 Tagen“) – die Stufe steht im Detail und im Satz-Sheet (mit ihr kappte die Zeile bei 375–393 px am Datum);
 * „Schwerste“ sortiert Cardio nach der Stufe und zeigt darum sie („PR Stufe 12 · 3. Dez.“, ohne Stufe „PR 30 min“). Ohne Session: „Noch kein Satz“.
 * Rückgabe { nodes, text }: Wert-Teil + Datum aus format.fmtWhen (span.dex-card-when); die Zeile bricht nie um (gleich hohe Karten, css/dex.css),
 * im Notfall kürzt die Ellipse am Datum, nie am Satz.
 * Vernachlässigt (stats.neglected, ≥ 14 Tage) → .neglected: das Datum schwerer gesetzt (SPEC §11; mit fmtWhen steht dort ab 7 Tagen „3. Dez.“ statt „vor 3 Wochen“).
 * text = dieselbe Zeile als Klartext fürs aria-label der Karte, Satz lang („Rekord 100 kg × 5 · 3. Dez.“ – kompakt läse VoiceOver „100 mal 5“ ohne Einheit).
 */
function metaParts(st, m, sortId) {
  if (!st.sessionCount) return { nodes: ['Noch kein Satz'], text: 'Noch kein Satz' };
  const cardio = m.category === 'Cardio';
  const last = st.sessions[st.sessions.length - 1];
  const heaviest = sortId === 'heaviest' && !!st.bestSet;
  const ref = heaviest ? st.bestSet : last.bestSet;
  const pr = (long) => (heaviest ? (long ? 'Rekord ' : 'PR ') : '');
  let lead, leadLong;
  if (sortId === 'sessions') lead = leadLong = plural(st.sessionCount, 'Training', 'Trainings');
  else if (cardio) {
    const v = heaviest ? (Number(ref.weight) > 0 ? `Stufe ${fmtNum(ref.weight, 0)}` : fmtMinutes(ref.reps)) : fmtMinutes(sessionMinutes(last));
    lead = pr(false) + v; leadLong = pr(true) + v;
  } else { lead = pr(false) + setLead(ref); leadLong = pr(true) + setLead(ref, true); }
  const whenText = fmtWhen(heaviest ? ref.date : last.date);
  const when = el('span', { class: 'dex-card-when' + (!heaviest && st.neglected ? ' neglected' : '') }, whenText);
  return { nodes: [`${lead} · `, when], text: `${leadLong} · ${whenText}` };
}

/**
 * Kartenname: EINE Größe (24 px) für die ganze Liste. Nur sehr lange Namen (≥ 20 Zeichen) oder lange Komposita (ein Wort ≥ 15 Zeichen,
 * „Beinstreckmaschine“) werden .long (20 px); Komposita trennen zusätzlich per Silbentrennung (.compound, lang="de") statt mitten im Wort umzubrechen.
 */
function nameClass(n) {
  const longest = Math.max(0, ...String(n).split(/\s+/).map((w) => w.length));
  return (n.length >= 20 || longest >= 15 ? ' long' : '') + (longest >= 15 ? ' compound' : '');
}

/**
 * Eine Dex-Karte (Verlauf je Hauptgruppe – insights.mainGroup; Palette über data-group in css/dex.css, .grad-cta liefert weißen Balken + Scope-Tokens).
 * Aufbau wie die Bildkarten der Referenz: rechts das Foto als Anschnitt bis zum Kartenrand, links weich in den Verlauf ausgeblendet (ohne Foto: große
 * Hantel als Wasserzeichen); links die Textspalte – oben Pille „LEVEL 4“ (+ ein Tag), unten bündig Name, Meta und Level-Balken; unten rechts über dem
 * Foto das „+“ (32 px, einziger Kreis, in Kartentinte). Tag: PR (Limette, Rekord im letzten Training ≤ 2 Tage) vor NEU (gefüllt in Kartentinte, angelegt ≤ 7 Tage)
 * – nie beide; beide sind Flächen wie die Level-Pille, kein Umriss.
 * Ohne Gruppe: normale Karte, Level-Balken Limette.
 */
function machineCard(m, sortId) {
  const st = machineStats(m.id);
  const lv = st.level;
  const group = mainGroup(m);
  const isNew = !!m.createdAt && Date.now() - m.createdAt <= NEW_DAYS * DAY_MS;
  const freshPR = !!st.lastPRDate && st.lastPRDate === st.lastDate && diffDays(st.lastPRDate, today()) <= PR_DAYS;
  const tag = freshPR ? el('span', { class: 'tag accent dex-card-tag' }, 'PR')
    : isNew ? el('span', { class: 'tag dex-card-tag dex-card-new' }, 'Neu') : null;
  const src = m.photo || m.thumb || null;   // Anschnitt ≈ 144 × 160 px: das 256er-Thumb wäre auf Retina weich, das Foto (1024) bleibt scharf
  const meta = metaParts(st, m, sortId);
  const levelText = `Level ${fmtInt(lv.level)}`;
  const open = () => router.navigate('/dex/' + m.id);
  const plus = el('button', {
    class: 'icon-btn dex-card-plus', type: 'button', 'aria-label': `Satz loggen: ${m.name}`, title: 'Satz loggen',
    onClick: (e) => { e.stopPropagation(); openSetSheet({ machineId: m.id }); },
  }, icon('plus', { size: 18 }));   // Strich setzt icon() für Aktions-Glyphen selbst (2.25)
  const visual = src
    ? el('img', { class: 'dex-card-photo', src, alt: '', loading: 'lazy', decoding: 'async' })
    : el('span', { class: 'dex-card-mark', 'aria-hidden': 'true' }, icon('dumbbell', { size: 112, stroke: 1.5 }));
  const ariaLabel = [m.name, group ? GROUP_LABEL[group] : null, levelText, freshPR ? 'Rekord im letzten Training' : isNew ? 'Neu' : null, meta.text].filter(Boolean).join(' · ');
  return el('div', {
    class: 'card dex-card' + (group ? ' grad-cta' : ''), dataset: group ? { group } : null,
    role: 'button', tabIndex: 0, 'aria-label': ariaLabel,
    onClick: open,
    // nur Tasten auf der Karte selbst – Enter/Leertaste auf dem „+“-Knopf gehören dem Knopf
    onKeydown: (e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
  },
  visual,
  el('div', { class: 'dex-card-text' },
    el('div', { class: 'dex-card-head' },
      el('span', { class: 'pill dex-card-pill' + (group ? ' on-grad-light' : '') }, levelText),   // on-grad-light (app.css): Tinte auf Weiß .18 – lesbar auf hellen Verläufen
      tag),
    el('div', { class: 'dex-card-name' + nameClass(m.name) }, m.name),
    el('div', { class: 'dex-card-meta' }, meta.nodes),
    el('div', {
      class: 'track dex-card-level', role: 'progressbar', 'aria-label': `${levelText} · Fortschritt bis Level ${fmtInt(lv.level + 1)}`,
      'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(lv.progress * 100)),
    }, el('div', { class: 'fill' + (group ? '' : ' accent'), style: { width: (lv.progress * 100).toFixed(1) + '%' } }))),
  plus);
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
  s.id === cur ? icon('check', { size: 22, className: 'dex-radio-check' }) : el('span', { class: 'dex-radio-spacer' })));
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
      type: 'search', class: 'field dex-search-input', placeholder: 'Maschine suchen' + ELLIPSIS, inputmode: 'search', enterkeyhint: 'search',
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Maschine suchen',
      onInput: debounce(() => { query = searchInput.value; renderList(); }, 120),
      onKeydown: (e) => { if (e.key === 'Enter') searchInput.blur(); else if (e.key === 'Escape') closeSearch(); },
    });
    const searchRow = el('div', { class: 'dex-search', hidden: true }, searchInput, iconButton('x', { label: 'Suche schließen', onClick: () => closeSearch() }));
    function closeSearch() {
      searchRow.hidden = true;
      searchInput.value = '';
      if (query) { query = ''; renderList(); }
    }
    function toggleSearch() {
      if (searchRow.hidden) { searchRow.hidden = false; searchInput.focus(); } else closeSearch();
    }

    // ---- Kopf: Display-Titel, Unterzeile „12 MASCHINEN · DEX-LEVEL 9“ (gefiltert: Treffer + Sätze der Woche), rechts Sortieren + Lupe ----
    // Sortieren ist ein Kopf-Knopf (kein Chip am Zeilenende): die Filter-Chips laufen bis zum Rand; weicht die Sortierung vom Standard ab,
    // markiert ein türkiser Punkt den Knopf (.is-custom, css/dex.css) – die Meta-Zeile der Karten zeigt dann die sortierte Größe.
    const sortBtn = iconButton('sort', { label: 'Sortieren', className: 'dex-sort-btn', onClick: () => openSortSheet() });
    sortBtn.setAttribute('aria-haspopup', 'dialog');
    const searchBtn = iconButton('search', { label: 'Maschine suchen', onClick: toggleSearch });
    const hdr = header({ title: 'Dex', subtitle: subtitleNodes(currentFilter()), right: [sortBtn, searchBtn], large: true });
    const subEl = qs('.header-sub', hdr);
    if (subEl) subEl.classList.add('label', 'tnum');

    // ---- Filter-Chips, volle Breite mit weichem Auslauf (.chips-scroll aus app.css): nur der Gruppenname wie die Filter der Referenz und der Vorschau ----
    // Der Wochen-Stand der Gruppe (Twist §6) steht nach dem Filtern im Kopf („2 MASCHINEN · 12 SÄTZE DIESE WOCHE“) und im aria-label des Chips.
    // Weder Zahl im Chip („Rücken · 12“ las sich neben „7 MASCHINEN“ wie eine Trefferzahl) noch Punkt: in einer normalen Trainingswoche stand der
    // Limette-Punkt an fast jedem Chip – ein Zeichen, das überall steht, sagt nichts mehr.
    const filterChips = chips({
      items: [{ id: 'all', label: 'Alle' }, ...MUSCLE_GROUPS.map((g) => ({ id: g.id, label: g.label }))],
      value: currentFilter(),
      onChange: (id) => { if (id !== currentFilter()) store.saveSettings({ dexFilter: id }); },
    });
    /** Wochen-Stand je Gruppe fürs aria-label (insights.weekGroupSets) – sichtbar steht er nach dem Filtern im Kopf */
    function updateChipLabels() {
      const week = weekGroupSets(today());
      for (const g of MUSCLE_GROUPS) {
        const b = filterChips.button(g.id); if (!b) continue;
        const n = week[g.id] || 0;
        b.setAttribute('aria-label', n ? `${g.label} · diese Woche ${plural(n, 'Satz', 'Sätze')}` : `${g.label} · diese Woche noch kein Satz`);
      }
    }
    const toolbar = el('div', { class: 'dex-toolbar' }, filterChips.el);

    // ---- Liste + Glow (Türkis oben links hinter dem Titel, dieselbe Ankerstelle wie Heute/Kalender – der einzige Glow dieses Screens).
    // Der frühere Limette-Glow rechts lag hinter den Karten und kippte auf Fast-Schwarz ins Oliv; die Gruppenfarben tragen die Karten selbst. ----
    const listHost = el('div', { class: 'dex-list-host' });
    const pageEl = page(hdr, searchRow, toolbar, listHost);
    glow(pageEl, 'cta', { x: '-90px', y: '-120px' });
    root.append(pageEl);

    function renderList() {
      const sortId = currentSort();
      const filterId = currentFilter();
      filterChips.set(filterId);
      updateChipLabels();
      const sortName = SORT_SHORT[sortId] || 'Zuletzt';
      sortBtn.setAttribute('aria-label', `Sortieren · ${sortName}`);
      sortBtn.setAttribute('title', `Sortieren · ${sortName}`);
      sortBtn.classList.toggle('is-custom', sortId !== 'recent');
      if (subEl) subEl.replaceChildren(...subtitleNodes(filterId));
      clear(listHost);

      const all = store.state.machines;
      // Leere Sammlung: nichts zu filtern, sortieren oder suchen – nur der Leerzustand mit „Scannen“
      sortBtn.hidden = !all.length;
      searchBtn.hidden = !all.length;
      if (!all.length) {
        toolbar.hidden = true;
        searchRow.hidden = true;
        searchInput.value = ''; query = '';
        listHost.append(emptyState({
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
        listHost.append(el('div', { class: 'dex-empty-filter' },
          el('div', null, q ? `Keine Maschine für „${q}“.` : 'Keine Maschine in dieser Gruppe.'),
          q
            ? button('Suche löschen', { kind: 'text', onClick: () => closeSearch() })
            : filterId !== 'all' ? button('Alle anzeigen', { kind: 'text', onClick: () => store.saveSettings({ dexFilter: 'all' }) }) : null));
        return;
      }
      listHost.append(el('div', { class: 'dex-list' }, ...list.map((m) => machineCard(m, sortId))));
    }
    const rerender = () => { const y = window.scrollY; renderList(); window.scrollTo(0, y); };

    renderList();
    const off = store.onStores(['machines', 'sets', 'settings'], rerender);
    const offVisible = onVisible(rerender);   // Zurück in die App: „heute“/„gestern“ und Wochen-Stand nach Datumswechsel auffrischen
    return () => { off(); offVisible(); };
  },
};
