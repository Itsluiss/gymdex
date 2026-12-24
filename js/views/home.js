// GymDex – View „Heute“ (SPEC §1): Wochenstreifen · Training · Essen · Gewicht · Ersteinrichtungs-Hinweise.
// Alles auf einen Blick, jede Karte loggt in 1–3 Tipps. Rendert bei jeder Store-Änderung und beim Zurückkehren neu.

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, clear, page, header, card, cardTitle, caption, button, iconButton, icon, chips, goalBar, listRow, thumb, toast, onVisible } from '../core/ui.js';
import { weekTrainedCount, weekGoal, weekStreak, isTrainedDay, dayByMachine, daySummary, daySums, recentFoods, weightTrend, weightAverageSeries } from '../core/stats.js';
import { setDayType, restoreDay } from '../core/workout.js';
import { readdRecent, removeEntry } from '../core/nutrition.js';
import { aiStatus } from '../core/ai.js';
import { today, weekDays, isFuture, parseDay, addDays, diffDays, fmtDay, WEEKDAYS_SHORT } from '../core/dates.js';
import { fmtKg, fmtKgDelta, fmtInt, fmtKcal, fmtG, fmtVolume, fmtSet, truncate } from '../core/format.js';
import { TRAINING_TYPES, typeLabel, typeCode } from '../core/constants.js';
import { weightEntry } from '../components/weightEntry.js';
import { openSetSheet } from '../components/setSheet.js';
import { openMachinePicker } from '../components/machinePicker.js';
import { openDaySheet } from '../components/daySheet.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------- kleine Helfer ----------
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

/** Mini-Linie 96×40 ohne Achsen/Labels (ui.svgLine reserviert 40 px für y-Labels und wäre hier unbrauchbar). */
function sparkline(points, { w = 96, h = 40 } = {}) {
  const pts = (points || []).filter((p) => p && Number.isFinite(p.y));
  if (pts.length < 2) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 0.4) { const m = (hi + lo) / 2; lo = m - 0.2; hi = m + 0.2; } // fast flach → etwas Luft
  const pad = 2;
  const X = (x) => (x1 === x0 ? w / 2 : pad + ((x - x0) / (x1 - x0)) * (w - 2 * pad));
  const Y = (y) => pad + (1 - (y - lo) / (hi - lo)) * (h - 2 * pad);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', String(w)); svg.setAttribute('height', String(h));
  svg.setAttribute('class', 'chart sparkline');
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Gewichtsverlauf der letzten 30 Tage');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' '));
  path.setAttribute('class', 'chart-path');
  svg.append(path);
  return svg;
}

/** Maschine wählen → Satz-Sheet (manueller Pfad ohne Foto) */
function pickMachine(date) {
  openMachinePicker({
    onPick: (r) => {
      if (!r) return;
      openSetSheet({ machineId: r.machineId || null, newMachine: r.newMachine || null, date, status: r.newMachine ? 'new' : 'manual' });
    },
  });
}

/** Zuletzt-Chip → sofort eintragen (1 Tipp) + Rückgängig */
function addRecent(item, date) {
  const entry = readdRecent(item, { date });
  if (!entry) return;
  const amount = item.grams ? ' ' + fmtG(item.grams) : '';
  toast({ text: `${item.name}${amount} hinzugefügt`, actionLabel: 'Rückgängig', onAction: () => removeEntry(entry.id) });
}

function recentLabel(item) {
  const amount = item.grams ? fmtG(item.grams) : fmtKcal(item.kcal);
  return `${truncate(item.name || 'Eintrag', 16)} ${amount}`;
}

function hintCard(key, title, text, action = null) {
  const close = iconButton('x', { label: 'Hinweis ausblenden', size: 20, onClick: () => store.saveSettings({ dismissed: { [key]: true } }) });
  return el('div', { class: 'card home-hint' },
    cardTitle(title, close),
    el('div', { class: 'home-hint-text' }, text),
    action ? el('button', { class: 'btn btn-text btn-sm home-link home-hint-action', type: 'button', onClick: () => navigate(action.to) }, action.label, icon('chevronRight', { size: 16 })) : null);
}

function isStandalone() {
  try {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  } catch { return false; }
}

// ---------- View ----------
export default {
  name: 'heute',
  title: 'Heute',
  render(root) {
    let typeRowOpen = false;      // Chip-Zeile „ändern“ in Zustand B offen?
    let trainedBefore = null;     // trainierte Tage der Woche beim letzten Rendern (für die Pop-Animation)
    let renderedDay = null;
    const entry = weightEntry({ compact: true });

    // ----- Karte 1: Wochenstreifen -----
    function weekCard(t, days, trainedNow, pop) {
      const boxes = days.map((d, i) => {
        const trained = trainedNow.has(d);
        const future = isFuture(d);
        const day = store.dayOf(d);
        const text = trained ? (typeCode(day && day.type) || '•') : String(parseDay(d).getDate());
        const box = el('button', {
          class: 'daybox' + (trained ? ' trained' : '') + (d === t ? ' today' : '') + (future ? ' future' : '') + (pop.has(d) ? ' pop' : ''),
          type: 'button', disabled: future,
          'aria-label': fmtDay(d) + (trained ? ' · trainiert' : ''),
          onClick: () => openDaySheet(d),
        }, text);
        return el('div', { class: 'home-day' }, el('span', { class: 'home-day-label' + (d === t ? ' today' : '') }, WEEKDAYS_SHORT[i]), box);
      });
      const count = weekTrainedCount(t);
      const goal = weekGoal();
      const streak = weekStreak();
      const text = `${count} von ${goal} diese Woche` + (streak >= 2 ? ` · ${streak} Wochen in Folge` : '');
      const cap = el('button', { class: 'home-week-caption caption', type: 'button', onClick: () => navigate('/kalender') }, text, icon('chevronRight', { size: 14 }));
      return el('div', { class: 'card tight home-week' }, el('div', { class: 'home-week-boxes' }, boxes), cap);
    }

    // ----- Karte 2: Training -----
    function onTypeChip(id) {
      const t = today();
      const day = store.dayOf(t);
      const current = day && day.type ? day.type : null;
      typeRowOpen = false;
      let prevCopy;
      let text;
      if (current === id && day && day.typeSource === 'manual') {
        // gewählten Chip erneut tippen: ohne Sätze → Markierung weg, mit Sätzen → zurück auf auto
        prevCopy = setDayType(t, null);
        const after = store.dayOf(t);
        text = after && after.type ? `Automatisch: ${typeLabel(after.type)}` : 'Nicht trainiert';
      } else {
        prevCopy = setDayType(t, id);
        text = `Tag markiert: ${typeLabel(id)}`;
      }
      toast({ text, actionLabel: 'Rückgängig', onAction: () => restoreDay(t, prevCopy) });
    }
    function typeChips(value) {
      return chips({ items: TRAINING_TYPES.map((x) => ({ id: x.id, label: x.label })), value, accent: true, className: 'home-type-chips', onChange: onTypeChip }).el;
    }
    function trainingCard(t) {
      const day = store.dayOf(t);
      const sets = store.setsOn(t);
      const type = day && day.type ? day.type : null;
      const footer = el('div', { class: 'stack home-actions' },
        button('Maschine scannen', { kind: 'primary', icon: 'camera', full: true, onClick: () => navigate('/scan/maschine') }),
        button('Maschine wählen', { kind: 'text', full: true, onClick: () => pickMachine(t) }));

      if (!type && !sets.length) {
        // Zustand A – noch nichts heute
        return card(cardTitle('Training'), el('div', { class: 'muted' }, 'Noch nicht trainiert'), typeChips(null), footer);
      }
      // Zustand B – Tag markiert und/oder Sätze vorhanden
      const titleNode = el('span', { class: 'home-train-title' },
        `Heute · ${type ? typeLabel(type) : 'Training'}`,
        day && day.typeSource === 'auto' && type ? el('span', { class: 'micro home-auto' }, 'auto') : null);
      const changeBtn = el('button', { class: 'btn btn-text btn-sm home-link', type: 'button', onClick: () => { typeRowOpen = !typeRowOpen; render(); } }, typeRowOpen ? 'fertig' : 'ändern');
      const sum = daySummary(t);
      const rows = dayByMachine(t).map((g) => {
        const m = g.machine;
        return listRow({
          thumb: thumb(m && m.thumb ? m.thumb : null, { size: 40 }),
          title: m ? m.name : 'Unbekannte Maschine',
          meta: g.sets.map((s) => fmtSet(s.weight, s.reps)).join(' · '),
          tag: g.hasPR ? '↑ PR' : null,
          right: m ? button('+ Satz', { kind: 'secondary', size: 'sm', onClick: (e) => { e.stopPropagation(); openSetSheet({ machineId: g.machineId, date: t }); } }) : null,
          onClick: m ? () => navigate('/dex/' + g.machineId) : null,
          chevron: false,
        });
      });
      return card(
        cardTitle(titleNode, changeBtn),
        typeRowOpen ? typeChips(type) : null,
        sets.length ? el('div', { class: 'home-stats tnum' }, `${plural(sum.sets, 'Satz', 'Sätze')} · ${plural(sum.machines, 'Maschine', 'Maschinen')}` + (sum.volume > 0 ? ` · ${fmtVolume(sum.volume)}` : '')) : null,
        rows.length ? el('div', { class: 'list home-rows' }, rows) : null,
        footer);
    }

    // ----- Karte 3: Essen -----
    function foodCard(t) {
      const s = store.getSettings();
      const goals = s.goals && typeof s.goals === 'object' ? s.goals : null;
      const sums = daySums(t);
      const kcalGoal = goals ? Number(goals.kcal) || 0 : 0;
      const proteinGoal = goals ? Number(goals.protein) || 0 : 0;
      const showCF = s.showCarbsFat !== false;

      let right = null;
      if (kcalGoal > 0) {
        const rem = Math.round(kcalGoal - sums.kcal);
        right = rem >= 0
          ? el('span', { class: 'home-kcal tnum' }, `${fmtInt(rem)} kcal übrig`)
          : el('span', { class: 'home-kcal tnum over' }, `${fmtInt(-rem)} kcal über`);
      } else if (goals) {
        right = el('span', { class: 'home-kcal tnum' }, fmtKcal(sums.kcal));
      }
      const titleNode = el('span', { class: 'home-train-title' }, 'Essen', icon('chevronRight', { size: 16, className: 'home-title-chev' }));
      const parts = [cardTitle(titleNode, right, { onClick: () => navigate('/essen') })];

      if (goals && (kcalGoal > 0 || proteinGoal > 0)) {
        if (proteinGoal > 0) parts.push(goalBar({ label: 'Protein', value: sums.protein, goal: proteinGoal, unit: 'g', decimals: 0, accentWhenReached: true }));
        else parts.push(el('div', { class: 'caption tnum' }, `${fmtG(sums.protein)} Protein`));
        if (showCF) parts.push(el('div', { class: 'micro tnum' }, `KH ${fmtG(sums.carbs)} · Fett ${fmtG(sums.fat)}`));
      } else {
        let text = `${fmtKcal(sums.kcal)} · ${fmtG(sums.protein)} Protein`;
        if (showCF) text += ` · ${fmtG(sums.carbs)} KH · ${fmtG(sums.fat)} Fett`;
        parts.push(el('div', { class: 'hstack between home-nogoals' },
          el('div', { class: 'caption tnum grow' }, text),
          el('button', { class: 'btn btn-text btn-sm home-link', type: 'button', onClick: () => navigate('/einstellungen') }, 'Ziele festlegen', icon('chevronRight', { size: 16 }))));
      }

      const recent = recentFoods(5);
      parts.push(el('div', { class: 'chips chips-scroll home-chips' },
        ...recent.map((item) => el('button', { class: 'chip', type: 'button', title: item.name, onClick: () => addRecent(item, t) }, el('span', { class: 'ellipsis' }, recentLabel(item)))),
        el('button', { class: 'chip chip-action', type: 'button', onClick: () => navigate('/scan/barcode') }, icon('barcode', { size: 16 }), el('span', null, 'Barcode'))));
      return card(...parts);
    }

    // ----- Karte 4: Gewicht -----
    function weightCard(t) {
      const ws = store.state.weights || [];
      const n = ws.length;
      const tr = weightTrend();
      const title = cardTitle('Gewicht', el('button', { class: 'btn btn-text btn-sm home-link', type: 'button', onClick: () => navigate('/gewicht') }, 'Verlauf', icon('chevronRight', { size: 16 })));
      let top;
      if (!n || !tr.latest) {
        top = caption('Trag dein Gewicht ein – ab 2 Einträgen siehst du den Trend.');
      } else {
        let trendText = null;
        if (n >= 2) {
          trendText = tr.delta7 !== null
            ? `${fmtKgDelta(tr.delta7)} in 7 Tagen`
            : `${fmtKgDelta(tr.latest.kg - ws[0].kg)} seit ${fmtDay(ws[0].date, { weekday: false })}`;
        }
        const from = addDays(t, -29);
        const series = n >= 2 ? weightAverageSeries(ws).filter((p) => p.date >= from).map((p) => ({ x: diffDays(from, p.date), y: p.kg })) : [];
        const spark = sparkline(series);
        top = el('div', { class: 'hstack between home-weight-top' },
          el('div', { class: 'grow' },
            el('div', { class: 'mid-number tnum' }, fmtKg(tr.latest.kg)),
            trendText ? el('div', { class: 'caption tnum' }, trendText) : null),
          spark);
      }
      return card(title, top, entry.el);
    }

    // ----- Karte 5: Ersteinrichtung -----
    function hintCards() {
      const s = store.getSettings();
      const dis = s.dismissed || {};
      const out = [];
      if (!dis.install && !isStandalone()) {
        out.push(hintCard('install', 'Zum Home-Bildschirm hinzufügen', 'Teilen → „Zum Home-Bildschirm“. Zuerst installieren, dann eintragen – Safari und die App haben getrennte Speicher, und im Safari-Tab löscht iOS deine Daten nach 7 Tagen ohne Besuch. Vorhandenes überträgst du per Einstellungen → Exportieren/Importieren, nur den KI-Key trägst du in der App neu ein.'));
      }
      if (!dis.goals && !s.goals) {
        out.push(hintCard('goals', 'Ziele festlegen', 'Kalorien und Protein pro Tag einmal eintragen – dann siehst du hier, was heute noch übrig ist.', { label: 'Ziele festlegen', to: '/einstellungen' }));
      }
      if (!dis.ai && !aiStatus().configured) {
        out.push(hintCard('ai', 'KI-Erkennung einrichten (optional)', 'Mit einem eigenen Gemini-Key erkennt GymDex die Maschine auf deinem Foto. Ohne Key wählst du sie selbst – geht genauso schnell.', { label: 'Einrichten', to: '/einstellungen' }));
      }
      return out;
    }

    // ----- Seite -----
    function render() {
      const y = window.scrollY;
      const t = today();
      renderedDay = t;
      if (entry.getDate() !== t) entry.setDate(t); // Datumswechsel bei offener App: Gewicht gehört zum neuen Tag
      const days = weekDays(t);
      const trainedNow = new Set(days.filter((d) => isTrainedDay(d)));
      const pop = new Set(trainedBefore ? Array.from(trainedNow).filter((d) => !trainedBefore.has(d)) : []);
      trainedBefore = trainedNow;
      const gear = iconButton('settings', { label: 'Einstellungen', onClick: () => navigate('/einstellungen') });
      clear(root);
      root.append(page(
        header({ title: 'Heute', subtitle: fmtDay(t), right: gear, large: true }),
        weekCard(t, days, trainedNow, pop),
        trainingCard(t),
        foodCard(t),
        weightCard(t),
        ...hintCards(),
      ));
      window.scrollTo(0, y);
    }

    render();
    const off = store.onStores(['sets', 'machines', 'workoutDays', 'foodEntries', 'foods', 'weights', 'settings'], () => render());
    const offVisible = onVisible(() => render());
    const tick = setInterval(() => { if (today() !== renderedDay) render(); }, 60000); // Datumswechsel bei offener App

    return () => {
      off();
      offVisible();
      clearInterval(tick);
      entry.destroy();
    };
  },
};
