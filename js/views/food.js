// GymDex – View „Essen“ (SPEC §5, Route #/essen): Tagesansicht mit Zielen, Scannen/Suchen/Schnell, Zuletzt-Chips (1 Tipp),
// Mahlzeiten in fester Reihenfolge, „Wie gestern“. Jede Änderung → Toast mit Rückgängig. Schreibt Essen NUR über nutrition.js.

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, page, header, card, button, iconButton, icon, goalBar, listRow, toast, caption, muted, onVisible } from '../core/ui.js';
import { daySums, recentFoods } from '../core/stats.js';
import { removeEntry, copyEntries, readdRecent } from '../core/nutrition.js';
import { fmtInt, fmtNum, truncate } from '../core/format.js';
import { today, addDays, fmtDayTitle } from '../core/dates.js';
import { MEALS, autoMeal } from '../core/constants.js';
import { openAmountSheet, toastAdded, toastDeleted, fmtAmount } from '../components/amountSheet.js';
import { openAddFoodSheet } from '../components/addFoodSheet.js';

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const pct = (value, goal) => (goal > 0 ? Math.min(100, (value / goal) * 100).toFixed(1) + '%' : '0%');
/** Mahlzeit eines Eintrags (unbekannte IDs → Snacks) */
const mealOf = (e) => (MEALS.some((m) => m.id === e.meal) ? e.meal : 'snack');
function sumOf(list) {
  const s = { kcal: 0, protein: 0 };
  for (const e of list) { s.kcal += Number(e.kcal) || 0; s.protein += Number(e.protein) || 0; }
  return s;
}
/** Wisch nach links/rechts auf einem Element (Tag wechseln) */
function attachDaySwipe(node, onLeft, onRight) {
  let sx = 0, sy = 0, active = false;
  node.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; sx = e.clientX; sy = e.clientY; active = true; });
  node.addEventListener('pointerup', (e) => {
    if (!active) return; active = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) (dx < 0 ? onLeft : onRight)();
  });
  node.addEventListener('pointercancel', () => { active = false; });
}

export default {
  name: 'essen',
  title: 'Essen',
  render(root) {
    let date = today();          // gewählter Tag (Screen-Zustand)
    let renderedToday = today(); // Tagesdatum beim letzten Aufbau (Mitternachts-Reset)
    const pg = page();
    root.append(pg);

    const goGoals = () => router.navigate('/einstellungen');
    const goPrev = () => { date = addDays(date, -1); render(); };
    const goNext = () => { if (date < today()) { date = addDays(date, 1); render(); } };
    const openAdd = (segment, meal = null) => openAddFoodSheet({ date, meal, segment });
    const openScan = () => router.navigate(date === today() ? '/scan/barcode' : `/scan/barcode/${date}`);
    /** Einträge von gestern (ganz oder je Mahlzeit) auf den gewählten Tag kopieren – Rückgängig entfernt die Kopien */
    const copyFromYesterday = (meal = null) => {
      const copies = copyEntries(addDays(date, -1), date, meal);
      if (!copies.length) return;
      const n = copies.length;
      toast({ text: `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} übernommen`, actionLabel: 'Rückgängig', onAction: () => copies.forEach((c) => removeEntry(c.id)) });
    };

    // ----- Kopf: ‹ Heute › · Ziele -----
    function buildHeader() {
      const t = today();
      const isDate = date !== t && date !== addDays(t, -1);
      const prev = iconButton('chevronLeft', { label: 'Vortag', onClick: goPrev });
      const next = iconButton('chevronRight', { label: 'Nächster Tag', onClick: goNext });
      next.disabled = date >= t;
      const titleNode = el('span', { class: 'food-daynav' }, prev, el('span', { class: 'food-daytitle' + (isDate ? ' is-date' : '') }, fmtDayTitle(date)), next);
      return header({ title: titleNode, right: button('Ziele', { kind: 'text', onClick: goGoals }), large: true });
    }

    // ----- Zusammenfassung: kcal übrig · Protein · KH/Fett -----
    function buildSummary(settings) {
      const s = daySums(date);
      const goals = settings.goals || {};
      const gk = num(goals.kcal), gp = num(goals.protein), gc = num(goals.carbs), gf = num(goals.fat);
      const showCF = settings.showCarbsFat !== false;
      const c = card();
      c.classList.add('food-summary');
      if (!gk && !gp && !gc && !gf) {
        const parts = [`${fmtInt(s.kcal)} kcal`, `${fmtNum(s.protein, 0)} g Protein`];
        if (showCF) parts.push(`${fmtNum(s.carbs, 0)} g KH`, `${fmtNum(s.fat, 0)} g Fett`);
        c.append(el('div', { class: 'food-sums tnum' }, parts.join(' · ')),
          button('Ziele festlegen ›', { kind: 'text', className: 'food-link', onClick: goGoals }));
      } else {
        if (gk) {
          const rem = gk - s.kcal;
          c.append(el('div', { class: 'food-kcal-row' },
            el('span', { class: 'big-number tnum' }, fmtInt(Math.abs(rem))),
            el('span', { class: 'food-kcal-sub' }, rem >= 0 ? `kcal übrig von ${fmtInt(gk)}` : 'kcal über dem Ziel')),
          el('div', { class: 'track' }, el('div', { class: 'fill', style: { width: pct(s.kcal, gk) } })));
        } else {
          c.append(el('div', { class: 'food-sums tnum' }, `${fmtInt(s.kcal)} kcal`));
        }
        if (gp) c.append(el('div', { class: 'food-protein' }, goalBar({ label: 'Protein', value: s.protein, goal: gp, unit: 'g', decimals: 0, accentWhenReached: true })));
        else c.append(caption(`${fmtNum(s.protein, 0)} g Protein`, 'tnum'));
        if (showCF && (gc || gf)) {
          c.append(el('div', { class: 'food-macros' },
            gc ? goalBar({ label: 'Kohlenhydrate', value: s.carbs, goal: gc, unit: 'g', decimals: 0, small: true }) : el('div', { class: 'caption tnum' }, `KH ${fmtNum(s.carbs, 0)} g`),
            gf ? goalBar({ label: 'Fett', value: s.fat, goal: gf, unit: 'g', decimals: 0, small: true }) : el('div', { class: 'caption tnum' }, `Fett ${fmtNum(s.fat, 0)} g`)));
        }
      }
      attachDaySwipe(c, goNext, goPrev);
      return c;
    }

    // ----- Aktionen: Scannen · Suchen · Schnell -----
    function buildActions() {
      return el('div', { class: 'food-actions-wrap' },
        button('Scannen', { kind: 'primary', full: true, icon: 'barcode', onClick: openScan }),
        el('div', { class: 'food-actions' },
          button('Suchen', { kind: 'secondary', icon: 'search', onClick: () => openAdd('search') }),
          button('Schnell', { kind: 'secondary', icon: 'flash', onClick: () => openAdd('quick') })));
    }

    // ----- Zuletzt-Chips: 1 Tipp = eingetragen -----
    function buildRecent() {
      const items = recentFoods(10);
      if (!items.length) return null;
      const row = el('div', { class: 'chips chips-scroll food-recent' });
      for (const it of items) {
        const unit = (it.food && it.food.unit) || 'g';
        const label = `${truncate(it.name, 16)} ${it.grams ? fmtAmount(it.grams, unit) : `${fmtInt(it.kcal)} kcal`}`;
        row.append(el('button', {
          class: 'chip', type: 'button', 'aria-label': `${label} hinzufügen`,
          onClick: () => { const entry = readdRecent(it, { date, meal: autoMeal(new Date()) }); toastAdded(entry); },
        }, it.favorite ? icon('star', { size: 14, fill: true }) : null, el('span', null, label)));
      }
      return el('div', { class: 'food-recent-wrap' }, caption('Zuletzt'), row);
    }

    // ----- Mahlzeiten -----
    function entryRow(e) {
      const food = e.foodId ? store.food(e.foodId) : null;
      const unit = (food && food.unit) || 'g';
      const title = el('span', null, e.name || 'Eintrag', e.brand ? el('span', { class: 'food-row-brand' }, e.brand) : null);
      return listRow({
        title, meta: e.grams ? fmtAmount(e.grams, unit) : null,
        right: `${fmtInt(e.kcal)} kcal · ${fmtNum(e.protein, 0)} g P`, chevron: false,
        onClick: () => openAmountSheet({ entry: e }),
        onDelete: () => { const removed = removeEntry(e.id); if (removed) toastDeleted(removed); },
      });
    }
    function buildMeal(m, entries, yesterdays) {
      const list = entries.filter((e) => mealOf(e) === m.id);
      const yList = yesterdays.filter((e) => mealOf(e) === m.id);
      const s = sumOf(list);
      const head = el('div', { class: 'food-meal-head' },
        el('div', { class: 'food-meal-name' }, m.label),
        el('div', { class: 'food-meal-sum tnum' }, list.length ? `${fmtInt(s.kcal)} kcal · ${fmtNum(s.protein, 0)} g P` : '—'),
        !list.length && yList.length ? button('Wie gestern', { kind: 'text', size: 'sm', onClick: () => copyFromYesterday(m.id) }) : null,
        iconButton('plus', { label: `Zu ${m.label} hinzufügen`, onClick: () => openAdd('search', m.id) }));
      const c = card(head, list.length ? el('div', { class: 'list' }, ...list.map(entryRow)) : null);
      c.classList.add('food-meal', 'tight');
      return c;
    }

    function build() {
      const settings = store.getSettings();
      const entries = store.entriesOn(date).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
      const yesterdays = store.entriesOn(addDays(date, -1));
      const parts = [buildHeader(), buildSummary(settings), buildActions()];
      if (!entries.length) {
        parts.push(el('div', { class: 'food-empty-line' },
          muted('Noch nichts eingetragen.'),
          yesterdays.length ? button('Gestern komplett übernehmen', { kind: 'secondary', size: 'sm', onClick: () => copyFromYesterday(null) }) : null));
      }
      parts.push(buildRecent());
      for (const m of MEALS) parts.push(buildMeal(m, entries, yesterdays));
      return parts;
    }

    let raf = 0;
    function render() {
      renderedToday = today();
      const y = window.scrollY;
      clear(pg);
      pg.append(...build().filter(Boolean));
      window.scrollTo(0, y);
    }
    const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; render(); }); };

    const off = store.onStores(['foodEntries', 'foods', 'settings'], schedule);
    const offVisible = onVisible(() => { if (today() !== renderedToday) { date = today(); render(); } });
    render();
    return () => { off(); offVisible(); if (raf) cancelAnimationFrame(raf); };
  },
};
