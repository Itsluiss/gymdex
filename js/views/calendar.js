// GymDex – Kalender (SPEC §7): Monatsraster mit grünen Trainingstagen, Wochenziel + Serie, Monatsbilanz,
// Chart „Gym-Tage pro Woche“. Tippen auf einen Tag öffnet das Tag-Sheet (components/daySheet.js).

import * as store from '../core/store.js';
import { el, page, header, card, cardTitle, caption, button, iconButton, icon, svgBars, onVisible } from '../core/ui.js';
import { today, parseDay, monthGrid, fmtMonthTitle, fmtDay, weekNumber, WEEKDAYS_SHORT, MONTHS } from '../core/dates.js';
import { TRAINING_TYPES, typeCode, typeLabel } from '../core/constants.js';
import { fmtInt, fmtVolume } from '../core/format.js';
import { inferType, weekTrainedCount, weekGoal, isWeekComplete, weekStreak, weeksBars, monthSummary } from '../core/stats.js';
import { openDaySheet } from '../components/daySheet.js';

const EMPTY_HINT = 'Tippe auf einen Tag, um dein Training einzutragen – oder logg einfach einen Satz, dann wird der Tag automatisch grün.';
const SWIPE_MIN_PX = 56;
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const p2 = (n) => String(n).padStart(2, '0');

export default {
  name: 'kalender',
  title: 'Kalender',
  render(root) {
    const start = parseDay(today());
    let year = start.getFullYear();
    let month0 = start.getMonth();
    let renderedToday = today();
    let prevTrained = null;      // grüne Tage beim letzten Render (für die Pop-Animation neuer grüner Kästchen)
    let prevMonthKey = null;
    let raf = 0;
    let suppressClick = false;   // nach einem Monats-Wisch keinen Tag öffnen

    const container = el('div', { class: 'cal-body' });
    root.append(page(header({ title: 'Kalender', large: true, right: button('Heute', { kind: 'text', onClick: goToToday }) }), container));

    // ---------- Monat ----------
    function isCurrentMonth() {
      const t = parseDay(today());
      return year === t.getFullYear() && month0 === t.getMonth();
    }
    function shiftMonth(delta) {
      const d = new Date(year, month0 + delta, 1);
      const t = parseDay(today());
      if (d.getFullYear() > t.getFullYear() || (d.getFullYear() === t.getFullYear() && d.getMonth() > t.getMonth())) return;   // nicht in die Zukunft
      year = d.getFullYear(); month0 = d.getMonth();
      render();
    }
    function goToToday() {
      const t = parseDay(today());
      year = t.getFullYear(); month0 = t.getMonth();
      render();
      const box = container.querySelector('.cal-day.today');
      if (!box) return;
      box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
      try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* egal */ }
    }
    function schedule() {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; render(); });
    }

    // ---------- Aufbau ----------
    function render() {
      renderedToday = today();
      const y = window.scrollY;
      container.replaceChildren(...[weekCard(), monthCard(), summaryCard(), chartCard()].filter(Boolean));
      window.scrollTo(0, y);
    }

    /** „Diese Woche 3 von 4“ mit kleinen Zielkästchen, rechts „6 Wochen in Folge“ (ab 2). */
    function weekCard() {
      const count = weekTrainedCount(today());
      const goal = weekGoal();
      const streak = weekStreak();
      const boxes = el('div', { class: 'cal-goal-boxes', 'aria-hidden': 'true' },
        Array.from({ length: Math.min(goal, 7) }, (_, i) => el('span', { class: 'cal-goal-box' + (i < count ? ' filled' : '') })));
      return el('div', { class: 'card tight cal-week' },
        el('div', { class: 'hstack between' },
          el('div', { class: 'hstack cal-week-left' },
            el('span', { class: 'caption' }, 'Diese Woche'),
            el('span', { class: 'cal-week-count tnum semibold' }, `${count} von ${goal}`),
            boxes),
          streak >= 2 ? el('span', { class: 'cal-streak' }, `${streak} Wochen in Folge`) : null));
    }

    /** Monatsnavigation, Wochentage, Raster mit Wochen-Haken, Legende, Hinweis im Leerzustand. */
    function monthCard() {
      const t = today();
      const monthKey = `${year}-${p2(month0 + 1)}`;
      const cells = monthGrid(year, month0);
      const dayMap = new Map(store.state.workoutDays.map((d) => [d.date, d]));
      const setDates = new Set(store.state.sets.map((s) => s.date));
      const trainedNow = new Set();
      const canPop = prevTrained !== null && prevMonthKey === monthKey;

      const nextBtn = iconButton('chevronRight', { label: 'Nächster Monat', onClick: () => shiftMonth(1) });
      nextBtn.disabled = isCurrentMonth();
      const nav = el('div', { class: 'cal-month-nav' },
        iconButton('chevronLeft', { label: 'Voriger Monat', onClick: () => shiftMonth(-1) }),
        el('h2', { class: 'cal-month-title', 'aria-live': 'polite' }, fmtMonthTitle(year, month0)),
        nextBtn);

      const weekdays = el('div', { class: 'cal-weekdays', 'aria-hidden': 'true' }, WEEKDAYS_SHORT.map((w) => el('span', { class: 'cal-weekday' }, w)), el('span'));
      const grid = el('div', { class: 'cal-grid' });
      for (let i = 0; i < cells.length; i += 7) {
        const row = cells.slice(i, i + 7);
        for (const key of row) grid.append(key ? dayCell(key) : el('span', { class: 'cal-day-empty' }));
        const anyKey = row.find(Boolean);
        const complete = !!anyKey && isWeekComplete(anyKey);
        grid.append(el('span', { class: 'cal-week-check' + (complete ? ' done' : ''), title: complete ? 'Wochenziel erreicht' : null },
          complete ? icon('check', { size: 12, stroke: 3 }) : null));
      }

      function dayCell(key) {
        const day = dayMap.get(key);
        const hasSets = setDates.has(key);
        const type = day && day.type ? day.type : (hasSets ? inferType(key) : null);
        const trained = !!type || hasSets;
        const future = key > t;
        if (trained) trainedNow.add(key);
        const cls = ['daybox', 'daybox-lg', 'cal-day'];
        if (trained) cls.push('trained');
        if (key === t) cls.push('today');
        if (future) cls.push('future');
        if (trained && canPop && !prevTrained.has(key)) cls.push('pop');
        const num = el('span', { class: 'cal-day-num' }, String(Number(key.slice(8))));
        const mark = !trained ? null : type ? el('span', { class: 'cal-day-code' }, typeCode(type)) : el('span', { class: 'cal-day-dot' });
        return el('button', {
          class: cls.join(' '), type: 'button', disabled: future, dataset: { date: key },
          'aria-label': fmtDay(key) + (trained ? ' · ' + (type ? typeLabel(type) : 'trainiert') : ''),
          onClick: () => { if (suppressClick || future) return; openDaySheet(key); },
        }, num, mark);
      }

      const wrap = el('div', { class: 'cal-grid-wrap' }, weekdays, grid);
      attachSwipe(wrap);
      const legend = el('div', { class: 'cal-legend' }, TRAINING_TYPES.map((x, i) => [i ? ' · ' : null, el('b', null, x.code), ' ' + x.label]));
      const hint = !store.state.workoutDays.length && !store.state.sets.length ? el('div', { class: 'cal-empty-hint' }, EMPTY_HINT) : null;

      prevTrained = trainedNow;
      prevMonthKey = monthKey;
      return el('div', { class: 'card cal-card' }, nav, wrap, legend, hint);
    }

    /** „11 Trainings · 142 Sätze · 48,2 t“ + „Push 4 · Pull 4 · Beine 3“ – nur wenn der Monat etwas enthält. */
    function summaryCard() {
      const s = monthSummary(`${year}-${p2(month0 + 1)}`);
      if (!s.trainings && !s.sets) return null;
      const parts = [plural(s.trainings, 'Training', 'Trainings')];
      if (s.sets > 0) parts.push(plural(s.sets, 'Satz', 'Sätze'));
      if (s.volume > 0) parts.push(fmtVolume(s.volume));
      const types = TRAINING_TYPES.map((x) => ({ label: x.label, n: s.typeCounts[x.id] || 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
      const title = isCurrentMonth() ? 'Dieser Monat' : year === parseDay(today()).getFullYear() ? MONTHS[month0] : `${MONTHS[month0]} ${year}`;
      return card(
        cardTitle(title),
        el('div', { class: 'cal-summary tnum' }, parts.join(' · ')),
        types.length ? caption(types.map((x) => `${x.label} ${x.n}`).join(' · ')) : null);
    }

    /** Säulen der letzten 12 ISO-Wochen; erst ab 2 Wochen mit Daten. */
    function chartCard() {
      const bars = weeksBars(12);
      if (bars.filter((b) => b.count > 0).length < 2) return null;
      const goal = weekGoal();
      const values = bars.map((b) => ({ v: b.count, label: `KW ${weekNumber(b.weekStart)}`, accent: b.complete, outline: b.current }));
      return card(
        cardTitle('Gym-Tage pro Woche', el('span', null, 'letzte 12 Wochen')),
        svgBars(values, { max: 7, goal, goalLabel: `Ziel ${goal}`, yFormat: (v) => fmtInt(v) }));
    }

    /** Wischen nach links/rechts blättert den Monat (Chevrons bleiben der sichtbare Weg). */
    function attachSwipe(elm) {
      let x0 = 0, y0 = 0, pid = null;
      elm.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pid = e.pointerId; x0 = e.clientX; y0 = e.clientY;
      });
      elm.addEventListener('pointerup', (e) => {
        if (pid === null || e.pointerId !== pid) return;
        pid = null;
        const dx = e.clientX - x0, dy = e.clientY - y0;
        if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 350);
        shiftMonth(dx < 0 ? 1 : -1);
      });
      elm.addEventListener('pointercancel', () => { pid = null; });
    }

    render();
    const off = store.onStores(['sets', 'workoutDays', 'settings', 'machines'], schedule);
    const offVisible = onVisible(() => { if (today() !== renderedToday) schedule(); });   // Datumswechsel beim Zurückkehren
    return () => {
      off(); offVisible();
      if (raf) cancelAnimationFrame(raf);
    };
  },
};
