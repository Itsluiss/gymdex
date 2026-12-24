// GymDex – View „Gewicht“ (SPEC §8): aktueller Stand, Trend-Chart (30/90/365 Tage), Eintragen mit Datum, Verlauf.

import * as store from '../core/store.js';
import { back } from '../core/router.js';
import { el, clear, page, header, card, cardTitle, caption, button, segmented, svgLine, listRow, toast, emptyState, onVisible } from '../core/ui.js';
import { weightTrend, weightAverageSeries } from '../core/stats.js';
import { fmtKg, fmtKgDelta, fmtNum } from '../core/format.js';
import { today, addDays, diffDays, fmtDay, fmtDayTitle } from '../core/dates.js';
import { weightEntry } from '../components/weightEntry.js';

const RANGES = [
  { id: 30, label: '30 Tage' },
  { id: 90, label: '90 Tage' },
  { id: 365, label: '1 Jahr' },
];
const HISTORY_PREVIEW = 60;

export default {
  name: 'gewicht',
  title: 'Gewicht',
  render(root) {
    let range = 30;
    let selectedDate = today();
    let renderedToday = today();  // Tag des letzten Renderns – Datumswechsel bei fortgesetzter App (iOS lädt nicht neu)
    let showAll = false;
    let entryCardEl = null;
    let entryTitleEl = null;
    let dateInput = null;
    const entry = weightEntry({ date: selectedDate, compact: false });

    // ----- aktueller Stand -----
    function currentCard() {
      const tr = weightTrend();
      const ws = store.state.weights || [];
      if (!tr.count || !tr.latest) {
        return card(emptyState({ icon: 'scale', title: 'Noch kein Eintrag', text: 'Trag unten dein Gewicht ein – ab 2 Einträgen siehst du hier den Trend.' }));
      }
      const parts = [];
      if (tr.delta7 !== null) parts.push(`${fmtKgDelta(tr.delta7)} in 7 Tagen`);
      if (tr.delta30 !== null) parts.push(`${fmtKgDelta(tr.delta30)} in 30 Tagen`);
      if (!parts.length && ws.length >= 2) parts.push(`${fmtKgDelta(tr.latest.kg - ws[0].kg)} seit ${fmtDay(ws[0].date, { weekday: false })}`);
      return el('div', { class: 'card weight-current' },
        el('div', { class: 'hstack between' },
          el('div', { class: 'big-number tnum' }, fmtKg(tr.latest.kg)),
          el('div', { class: 'caption' }, fmtDayTitle(tr.latest.date))),
        tr.avg7 !== null && ws.length >= 2 ? el('div', { class: 'muted tnum weight-avg' }, `Ø 7 Tage ${fmtKg(tr.avg7)}`) : null,
        parts.length ? el('div', { class: 'caption tnum' }, parts.join(' · ')) : null);
    }

    // ----- Chart -----
    function chartCard(t) {
      const ws = store.state.weights || [];
      const from = addDays(t, -(range - 1));
      const inRange = ws.filter((w) => w.date >= from);
      const avg = weightAverageSeries(ws).filter((p) => p.date >= from);
      const X = (d) => diffDays(from, d);
      const main = avg.map((p) => ({ x: X(p.date), y: p.kg, label: fmtDay(p.date, { weekday: false }) }));
      const raw = inRange.map((w) => ({ x: X(w.date), y: w.kg }));

      let yMin = null, yMax = null, goal = null, goalNote = null;
      const target = Number(store.getSettings().targetKg) || 0;
      if (raw.length) {
        let lo = Math.min(...raw.map((p) => p.y));
        let hi = Math.max(...raw.map((p) => p.y));
        if (target > 0) {
          if (target >= lo - 3 && target <= hi + 3) { goal = target; lo = Math.min(lo, target); hi = Math.max(hi, target); }
          else goalNote = `Ziel ${fmtKg(target)} · noch ${fmtKgDelta(target - raw[raw.length - 1].y)}`;
        }
        yMin = lo - 1; yMax = hi + 1;
      }
      const seg = segmented({ items: RANGES, value: range, onChange: (v) => { range = v; render(); } });
      const chart = svgLine(main, {
        w: 320, h: 150, yMin, yMax,
        yFormat: (v) => fmtNum(v, 1),
        xLabels: main.length >= 2 ? [main[0].label, main[main.length - 1].label] : null,
        goal, goalLabel: 'Ziel',
        secondary: raw,
        emptyText: ws.length < 2 ? 'Ab 2 Einträgen siehst du den Trend.' : 'Keine zwei Einträge in diesem Zeitraum.',
        dots: main.length <= 31,
        tooltip: (p) => `${p.label} · ${fmtKg(p.y)}`,
        className: 'weight-chart',
      });
      return el('div', { class: 'card weight-chart-card' },
        cardTitle('Verlauf'),
        seg.el,
        chart,
        main.length >= 2 ? el('div', { class: 'micro weight-legend' }, 'Linie = 7-Tage-Schnitt · Punkte = einzelne Einträge') : null,
        goalNote ? caption(goalNote, 'tnum') : null);
    }

    // ----- Eintragen -----
    function entryTitle(t) { return selectedDate === t ? 'Heute eintragen' : `Nachtragen · ${fmtDay(selectedDate)}`; }
    function setSelectedDate(d, t) {
      if (!d || d > t) { if (dateInput) dateInput.value = selectedDate; return; }
      selectedDate = d;
      if (dateInput && dateInput.value !== d) dateInput.value = d;
      entry.setDate(d);
      if (entryTitleEl) entryTitleEl.textContent = entryTitle(t);
    }
    function entryCard(t) {
      dateInput = el('input', { type: 'date', class: 'weight-date', value: selectedDate, max: t, 'aria-label': 'Datum', onChange: (e) => setSelectedDate(e.target.value, t) });
      entryTitleEl = el('h2', { class: 'card-title' }, entryTitle(t));
      entryCardEl = el('div', { class: 'card weight-entry' },
        el('div', { class: 'card-title-row' }, entryTitleEl, el('div', { class: 'card-title-right' }, dateInput)),
        entry.el);
      return entryCardEl;
    }

    // ----- Verlauf -----
    function deleteEntry(w) {
      const removed = store.remove('weights', w.id);
      if (!removed) return;
      toast({ text: `Gelöscht · ${fmtDay(removed.date)} · ${fmtKg(removed.kg)}`, actionLabel: 'Rückgängig', onAction: () => store.put('weights', removed) });
    }
    function historyCard(t) {
      const ws = (store.state.weights || []).slice().reverse(); // neueste zuerst
      if (!ws.length) return null;
      const shown = showAll ? ws : ws.slice(0, HISTORY_PREVIEW);
      const rows = shown.map((w, i) => {
        const prev = ws[i + 1] || null;
        const right = el('div', { class: 'weight-hist-right' },
          el('div', { class: 'tnum' }, fmtKg(w.kg)),
          prev ? el('div', { class: 'micro tnum' }, fmtKgDelta(w.kg - prev.kg)) : null);
        return listRow({
          title: fmtDay(w.date),
          right,
          chevron: false,
          onClick: () => {
            setSelectedDate(w.date, t);
            if (entryCardEl) entryCardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
          onDelete: () => deleteEntry(w),
        });
      });
      return el('div', { class: 'card weight-hist' },
        cardTitle('Alle Einträge', el('span', { class: 'caption tnum' }, `${ws.length} ${ws.length === 1 ? 'Eintrag' : 'Einträge'}`)),
        el('div', { class: 'list' }, rows),
        ws.length > shown.length ? button(`Alle ${ws.length} anzeigen`, { kind: 'text', size: 'sm', onClick: () => { showAll = true; render(); } }) : null);
    }

    // ----- Seite -----
    function render() {
      const y = window.scrollY;
      const t = today();
      if (selectedDate === renderedToday && t !== renderedToday) selectedDate = t; // „Heute“ war gewählt → neuer Tag, kein Nachtrag auf gestern
      renderedToday = t;
      if (selectedDate > t) selectedDate = t;
      if (entry.getDate() !== selectedDate) entry.setDate(selectedDate);
      clear(root);
      root.append(page(
        header({ title: 'Gewicht', back: 'Heute', onBack: () => back('/heute') }),
        currentCard(),
        chartCard(t),
        entryCard(t),
        historyCard(t),
      ));
      window.scrollTo(0, y);
    }

    render();
    const off = store.onStores(['weights', 'settings'], () => render());
    const offVisible = onVisible(() => { if (today() !== renderedToday) render(); });
    const tick = setInterval(() => { if (today() !== renderedToday) render(); }, 60000); // Datumswechsel bei offener App

    return () => {
      off();
      offVisible();
      clearInterval(tick);
      entry.destroy();
    };
  },
};
