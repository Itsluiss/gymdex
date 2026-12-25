// GymDex – Kalender (SPEC §7, Redesign-Spec §3.6, Twist §9): Kopf „KALENDER“ mit Monatswechsel ‹ Dezember 2026 › (header nav, wie ‹ Heute › auf Essen),
// Wochenziel-Karte, Monatsraster mit Limetten-Trainingstagen (Nachbarmonats-Tage gedimmt in der ersten/letzten Zeile), Monatsbilanz als 2×2 Stat-Kacheln
// direkt auf dem Grund (Overline „DIESER MONAT“), Chart „Trainingstage pro Woche“ (chartHead, dasselbe Wort wie die Profil-Einstellung).
// Tippen auf einen Tag öffnet das Tag-Sheet (components/daySheet.js).
// Farben nur über Bausteine/Tokens: Limette = trainiert / Ziel erreicht, Türkis = heute / aktuelle Woche / Glow.

import * as store from '../core/store.js';
import { el, page, header, chartHead, sectionTitle, caption, label, button, iconRing, statTile, subValue, svgBars, glow, onVisible } from '../core/ui.js';
import { today, parseDay, monthGrid, weekDays, fmtMonthTitle, fmtDay, weekNumber, WEEKDAYS_SHORT, MONTHS } from '../core/dates.js';
import { TRAINING_TYPES, typeCode, typeLabel } from '../core/constants.js';
import { fmtInt, fmtVolumeParts } from '../core/format.js';
import { inferType, weekTrainedCount, weekGoal, isWeekComplete, weekStreak, weeksBars, isPR } from '../core/stats.js';
import { monthStats, streakText, WEEK_GOAL_REACHED } from '../core/insights.js';
import { openDaySheet } from '../components/daySheet.js';

const EMPTY_HINT = 'Tippe auf einen Tag, um dein Training einzutragen – oder logg einfach einen Satz, dann wird der Tag automatisch grün.';
const SWIPE_MIN_PX = 56;
const CHART_WEEKS = 12;       // Fenster des Wochen-Charts …
const CHART_MIN_WEEKS = 4;    // … ab der ersten Woche mit Training, mindestens 4 Säulen
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const p2 = (n) => String(n).padStart(2, '0');

// Legende als ruhiges Raster: Spaltenzahl aus der geschätzten Breite je Eintrag („PU Push 3“, 11 px: Kürzel ≈ 8 px, Wort ≈ 6,2 px, Zahl ≈ 7 px je Zeichen,
// 2 × 4 px Lücke – eher zu breit geschätzt) für die Karten-Innenbreite breiter (375 px → 303 px) und schmaler Telefone (≤ 360 px; 320 px → 248 px);
// calendar.css wählt per Media Query (--cols / --cols-sm). Spaltenlücke breit 16 px, schmal 10 px (LEGEND_GAP_SM = column-gap in calendar.css ≤ 360 px):
// bei 320 px stehen so „PU Push 3 · PL Pull 4 · BE Beine 3“ über „GK Ganzkörper 1 · CA Cardio 2“ (geschätzt 243 von 244 px, die Schätzung ist eher zu
// breit) statt 2 + 2 + 1. Wenige Zeilen, volle letzte Zeile, nie ein einzelnes Element allein in der letzten Zeile, solange es sich vermeiden lässt;
// passt nichts nebeneinander, steht die Legende einspaltig.
const LEGEND_W = 300, LEGEND_W_SM = 244, LEGEND_GAP = 16, LEGEND_GAP_SM = 10;
const legendWidth = (x) => x.code.length * 8 + 4 + x.label.length * 6.2 + 4 + String(x.n).length * 7;
function legendCols(items, avail, gap = LEGEND_GAP) {
  const w = items.map(legendWidth);
  const n = w.length;
  let best = 1, bestScore = Infinity;
  for (let c = Math.min(n, 4); c >= 2; c--) {
    let total = (c - 1) * gap;
    for (let j = 0; j < c; j++) total += Math.max(...w.filter((_, i) => i % c === j));
    if (total > avail) continue;
    const rows = Math.ceil(n / c), last = n - (rows - 1) * c;
    const score = rows * 10 + (c - last) + (rows > 1 && last === 1 ? 100 : 0);
    if (score < bestScore) { best = c; bestScore = score; }
  }
  return best;
}

export default {
  name: 'kalender',
  title: 'Kalender',
  render(root) {
    const start = parseDay(today());
    let year = start.getFullYear();
    let month0 = start.getMonth();
    let renderedToday = today();
    let prevTrained = null;      // trainierte Tage beim letzten Render (für die Pop-Animation neuer Limetten-Kästchen)
    let prevComplete = null;     // komplette Wochen beim letzten Render (Wochen-Haken poppt, wenn er neu erscheint)
    let prevMonthKey = null;
    let raf = 0;
    let suppressClick = false;   // nach einem Monats-Wisch keinen Tag öffnen

    // Kopf einmal bauen: Monatswechsel als ‹ Text › unter dem Display-Titel; render() setzt nur Text und Sperre des ›-Pfeils (aria-live bleibt am selben Knoten).
    // „Heute“ rechts erscheint nur außerhalb des aktuellen Monats (wie im iOS-Kalender) – unsichtbar statt entfernt, damit der Kopf nicht springt
    const todayBtn = button('Heute', { kind: 'text', className: 'cal-today-btn', onClick: goToToday });
    const hdr = header({
      title: 'Kalender', large: true, subtitle: fmtMonthTitle(year, month0),
      nav: { onPrev: () => shiftMonth(-1), onNext: () => shiftMonth(1), prevLabel: 'Voriger Monat', nextLabel: 'Nächster Monat', nextDisabled: true },
      right: todayBtn,
    });
    const monthText = hdr.querySelector('.header-sub-text');
    const nextChev = hdr.querySelectorAll('.header-chev')[1] || null;
    if (monthText) monthText.setAttribute('aria-live', 'polite');
    // Blöcke direkt in der Seite (kein Wrapper): .page > .stat-grid > .stat-tile = --surface-on-bg aus app.css für die Monatsbilanz
    const pg = page(hdr);
    glow(pg, 'cta', { x: -90, y: -120 });   // einziger Glow der Seite: Türkis oben links
    root.append(pg);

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
      const hadFocus = document.activeElement === todayBtn;   // Tastatur/VoiceOver: der Knopf verschwindet gleich → Fokus auf den heutigen Tag
      const t = parseDay(today());
      year = t.getFullYear(); month0 = t.getMonth();
      render();
      const box = pg.querySelector('.cal-day.today');
      if (!box) return;
      box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
      if (hadFocus) try { box.focus({ preventScroll: true }); } catch { /* egal */ }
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
      const title = fmtMonthTitle(year, month0);
      if (monthText && monthText.textContent !== title) monthText.textContent = title;   // nur bei Wechsel → VoiceOver sagt den Monat einmal an
      const current = isCurrentMonth();
      if (nextChev) nextChev.disabled = current;
      todayBtn.classList.toggle('is-hidden', current);   // visibility: hidden → weder sicht- noch tippbar, nicht im VoiceOver-Baum
      while (hdr.nextSibling) hdr.nextSibling.remove();   // Kopf bleibt stehen (Fokus auf ‹ › bleibt beim Blättern erhalten)
      pg.append(...[weekCard(), monthCard(), ...statsSection(), chartCard()].filter(Boolean));
      window.scrollTo(0, y);
    }

    /**
     * Wochenziel wie die Referenz-Kacheln („48 % / COMPLETED“) in zwei Zeilen: oben Eyebrow „Diese Woche“ + ab 2 Wochen die Serien-Pille „2 WOCHEN IN FOLGE“
     * (bei 320 px ≈ 150 px neben „Diese Woche“ ≈ 75 px in 248 px), unten Kachelzahl „3“ (40/900 wie .stat-value) + Versal-Label „VON 4 TAGEN“ und rechts
     * die Zielkästchen (gefüllt = Limette). Wortlaut aus EINER Quelle mit Heute (insights.streakText, WEEK_GOAL_REACHED; „von 4 Tagen“ = Schwanz von
     * insights.weekGoalText „3 von 4 Tagen“, die Zahl davor steht groß).
     * Zeilen statt Spalten: die Pille teilt sich die Breite nur mit der Eyebrow, die Kästchen nur mit der Zahl – auch bei 320 px wird nichts gekappt.
     * Kein „ZIEL 4“ – Label + Kästchen sagen es schon.
     */
    function weekCard() {
      const count = weekTrainedCount(today());
      const goal = weekGoal();
      const streak = streakText(weekStreak());   // „2 Wochen in Folge“, unter 2 Wochen null
      const reached = count >= goal;
      const of = `von ${plural(goal, 'Tag', 'Tagen')}`;
      const boxes = el('div', { class: 'cal-goal-boxes', 'aria-hidden': 'true' },
        Array.from({ length: Math.min(goal, 7) }, (_, i) => el('span', { class: 'cal-goal-box' + (i < count ? ' filled' : '') })));
      const spoken = ['Diese Woche', `${fmtInt(count)} ${of}`, reached ? WEEK_GOAL_REACHED : null, streak].filter(Boolean).join(' · ');
      return el('div', { class: 'card cal-week' + (reached ? ' reached' : ''), role: 'group', 'aria-label': spoken },
        el('div', { class: 'cal-week-top' },
          label('Diese Woche', 'eyebrow'),
          streak ? el('span', { class: 'pill accent' }, streak) : null),
        el('div', { class: 'cal-week-row' },
          el('span', { class: 'number-lg cal-week-count' }, fmtInt(count)),
          label(of, 'cal-week-of'),
          boxes));
    }

    /**
     * Wochentage, Raster mit Wochen-Haken, Legende (nur Kürzel dieses Monats, mit Anzahl), Hinweis im Leerzustand. Der Monat steht im Kopf (‹ Dezember 2026 ›).
     * Erste/letzte Zeile zeigen die Tage des Nachbarmonats gedimmt (wie der iOS-Kalender): der Wochen-Haken zählt die ganze Woche (isWeekComplete) – so steht
     * jeder mitgezählte Trainingstag sichtbar in seiner Zeile (Mo, 30. Nov.: graue Zahl wie jeder Nachbarmonats-Tag, darunter „PU“ in voller Limette-Tinte vor
     * dem ✓ der ersten Dezember-Woche).
     */
    function monthCard() {
      const t = today();
      const monthKey = `${year}-${p2(month0 + 1)}`;
      const cells = monthGrid(year, month0);
      const dayMap = new Map(store.state.workoutDays.map((d) => [d.date, d]));
      const setDates = new Set(store.state.sets.map((s) => s.date));
      const trainedNow = new Set();
      const completeNow = new Set();
      const typeTally = new Map();   // Trainingsart → Tage dieses Monats, genau wie im Raster angezeigt (gesetzt oder aus den Sätzen abgeleitet)
      const canPop = prevTrained !== null && prevComplete !== null && prevMonthKey === monthKey;

      const weekdays = el('div', { class: 'cal-weekdays', 'aria-hidden': 'true' }, WEEKDAYS_SHORT.map((w) => el('span', { class: 'label cal-weekday' }, w)), el('span'));
      const grid = el('div', { class: 'cal-grid' });
      for (let i = 0; i < cells.length; i += 7) {
        const row = cells.slice(i, i + 7);
        const anyKey = row.find(Boolean);
        const week = anyKey ? weekDays(anyKey) : [];   // Mo…So dieser Zeile: die Lücken vor dem 1. und nach dem Letzten sind Tage des Nachbarmonats
        row.forEach((key, j) => grid.append(key ? dayCell(key) : week[j] ? dayCell(week[j], true) : el('span', { class: 'cal-day-empty' })));
        const complete = !!anyKey && isWeekComplete(anyKey);
        if (complete) completeNow.add(anyKey);
        const popCheck = complete && canPop && !prevComplete.has(anyKey);   // Wochenziel gerade erreicht → Haken poppt (Spec §5.3)
        grid.append(el('span', {
          class: 'cal-week-check' + (complete ? ' done' : ''), role: complete ? 'img' : null,
          'aria-label': complete ? WEEK_GOAL_REACHED : null, title: complete ? WEEK_GOAL_REACHED : null,
        }, complete ? iconRing('check', { size: 20, kind: 'accent', className: popCheck ? 'pop' : '' }) : null));
      }

      /** outside = Tag des Vor-/Folgemonats (erste/letzte Zeile): gedimmt (calendar.css .cal-day.outside), tippbar wie jeder vergangene Tag (öffnet sein
       *  Tag-Sheet, kein Monatswechsel), zählt nicht in der Legende – die nennt nur den Monat im Kopf */
      function dayCell(key, outside = false) {
        const day = dayMap.get(key);
        const hasSets = setDates.has(key);
        const type = day && day.type ? day.type : (hasSets ? inferType(key) : null);
        const trained = !!type || hasSets;
        const future = key > t;
        if (trained) trainedNow.add(key);
        if (type && !outside) typeTally.set(type, (typeTally.get(type) || 0) + 1);
        const cls = ['daybox', 'daybox-lg', 'cal-day'];
        if (outside) cls.push('outside');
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
      // Legende = Monatsbilanz der Tagesarten („PU Push 4 · PL Pull 3 …“), nur Kürzel, die im Raster stehen: Raster mit bündigen Spalten (legendCols) – passt
      // nicht alles in eine Zeile, stehen 2 × 2 bzw. 3 + 2 Einträge untereinander statt eines einzelnen in der zweiten Zeile (nie abgeschnitten, kein Scrollen)
      const present = TRAINING_TYPES.filter((x) => typeTally.has(x.id)).map((x) => ({ ...x, n: typeTally.get(x.id) }));
      const legend = present.length
        ? el('div', {
          class: 'cal-legend', role: 'list', 'aria-label': 'Trainingsarten in diesem Monat',
          style: { '--cols': legendCols(present, LEGEND_W), '--cols-sm': legendCols(present, LEGEND_W_SM, LEGEND_GAP_SM) },
        }, present.map((x) => el('span', { class: 'cal-legend-item', role: 'listitem', 'aria-label': `${x.label}: ${plural(x.n, 'Tag', 'Tage')}` },
          el('b', { class: 'cal-legend-code', 'aria-hidden': 'true' }, x.code),
          el('span', { 'aria-hidden': 'true' }, x.label),
          el('span', { class: 'cal-legend-n', 'aria-hidden': 'true' }, fmtInt(x.n)))))
        : null;
      const hint = !store.state.workoutDays.length && !store.state.sets.length ? caption(EMPTY_HINT, 'cal-empty-hint') : null;

      prevTrained = trainedNow;
      prevComplete = completeNow;
      prevMonthKey = monthKey;
      return el('div', { class: 'card cal-card' }, wrap, legend, hint);
    }

    /**
     * Monatsbilanz (Twist §9) wie DIARY in Referenz 2: Overline „DIESER MONAT“ + 2×2 Stat-Kacheln direkt auf dem Grund (keine Karte drumherum, Zahl 40/900,
     * Glyphe oben rechts wie die Kacheln auf Heute) – TRAININGS (Sätze) · VOLUMEN (je Training) · REKORDE (an n Maschinen) · MASCHINEN (von n);
     * nur wenn der Monat etwas enthält. Alle Unterzeilen sind App-Text in derselben Versal-Mikroschrift (Maschinennamen = Nutzertext stehen nie in Versalien),
     * einzeilig und so kurz, dass sie auch bei 320 px nicht gekappt werden: schmale Telefone (≤ 340 px, 102 px Innenbreite) zeigen Kurzformen – lange und
     * kurze Spanne wie .food-cta-long/-short (calendar.css .cal-long/.cal-short; das Leerzeichen am Rand des ausgeblendeten Teils fällt weg).
     */
    function statsSection() {
      const ym = `${year}-${p2(month0 + 1)}`;
      const s = monthStats(ym);
      if (!s.trainings && !s.sets) return [];
      // Volumen nach der EINEN Regel der App (format.fmtVolumeParts: ab 10 t in Tonnen, dort immer mit einer Nachkommastelle – „34,9 t“, „8.740 kg“).
      // Der Schnitt je Training trägt seine Einheit in der Versal-Zeile mit (ui.subValue → span.sub-unit, Einheiten-Regel der Unterzeilen wie „OF 2 130 KCAL“
      // in Referenz 2): „3,0 T JE TRAINING“. Ab 1 t in Tonnen mit einer Nachkommastelle, darunter in kg („850 KG JE TRAINING“): „2.913 KG JE TRAINING“
      // liefe bei 375 px über die 130 px Innenbreite der Kachel, „2,9 T“ passt einzeilig – die Einheit steht ja dabei.
      // ≤ 340 px Kurzform „Ø 3,0 T“ (wie „Ø 45 min“ im Dex-Detail): „12,4 T JE TRAINING“ / „850 KG JE TRAINING“ würden dort gekappt.
      // Rekorde „AN 6 MASCHINEN“, ≤ 340 px „6 MASCHINEN“: die lange Form füllt dort ≈ 101 von 102 px, eine zweistellige Zahl würde gekappt
      const vol = fmtVolumeParts(s.volume);
      const avg = fmtVolumeParts(s.avgVolume, { tons: Math.round(s.avgVolume) >= 1000 });
      const avgSub = s.trainings > 1 && s.avgVolume > 0
        ? subValue(avg.value, avg.unit, el('span', { class: 'cal-long' }, 'je Training'), { head: el('span', { class: 'cal-short' }, 'Ø') })
        : null;
      const prMachines = new Set(store.state.sets.filter((x) => (x.date || '').startsWith(ym) && isPR(x)).map((x) => x.machineId)).size;
      const prSub = prMachines > 0 ? [el('span', { class: 'cal-long' }, 'an '), plural(prMachines, 'Maschine', 'Maschinen')] : null;
      const title = isCurrentMonth() ? 'Dieser Monat' : year === parseDay(today()).getFullYear() ? MONTHS[month0] : `${MONTHS[month0]} ${year}`;
      const totalMachines = store.state.machines.length;
      return [
        sectionTitle(title),
        el('div', { class: 'stat-grid cal-stats' },
          statTile({ label: 'Trainings', value: fmtInt(s.trainings), icon: 'calendar', sub: plural(s.sets, 'Satz', 'Sätze') }),
          statTile({ label: 'Volumen', value: vol.value, unit: vol.unit, icon: 'dumbbell', sub: avgSub }),
          statTile({ label: 'Rekorde', value: fmtInt(s.prs), icon: 'trophy', sub: prSub }),
          statTile({ label: 'Maschinen', value: fmtInt(s.machines), icon: 'grid', sub: totalMachines > 0 ? `von ${fmtInt(totalMachines)}` : null })),
      ];
    }

    /**
     * Säulen der letzten ISO-Wochen (Pillen auf Spuren, svgBars ohne y-Achse: Blase und Ziel-Linie tragen die Zahlen); erst ab 2 Wochen mit Daten.
     * Fenster 12 Wochen, aber erst ab der ersten Woche mit Training (mindestens 4 Säulen): kein leerer Vorlauf über ein Drittel der Breite – eine Woche ohne
     * Training NACH dem Start bleibt als leere Spur stehen (das ist Information). Kopf = chartHead („Trainingstage pro Woche“ wie die Profil-Einstellung +
     * Versal-Label „LETZTE 8 WOCHEN“). Skala bis knapp über Ziel bzw. Spitze (höchstens 7 Tage) statt fix 7: die Säulen nutzen die Kartenhöhe, die Ziel-Linie
     * bleibt sichtbar. Blase über der laufenden Woche: „3 Tage“. Deckt sie das Ziel-Label, fällt es weg (goalDodge 'hide') und das Ziel steht im Kopf
     * („LETZTE 8 WOCHEN · ZIEL 4 TAGE“) – kein Label quer über den Spuren am linken Rand.
     * Unter JEDER Säule ihre Kalenderwoche als Zahl („45 … 52“, svgBars xLabels 'all' mit short) wie die Wochentage unter den Säulen in Referenz 1; die
     * laufende Woche steht in Tinte 700 (.chart-label.is-current). Bei 12 Säulen passen die zweistelligen Zahlen noch je Säule (≈ 13 von 21 px); Tooltip und
     * Säulen-Titel nennen weiter „KW 45“ (label).
     */
    function chartCard() {
      const all = weeksBars(CHART_WEEKS);
      if (all.filter((b) => b.count > 0).length < 2) return null;
      const bars = all.slice(Math.min(all.findIndex((b) => b.count > 0), all.length - CHART_MIN_WEEKS));
      const span = `Letzte ${bars.length} Wochen`;
      const goal = weekGoal();
      const top = Math.min(7, Math.max(goal + 1, ...bars.map((b) => b.count)));
      const values = bars.map((b) => {
        const kw = weekNumber(b.weekStart);
        return { v: b.count, label: `KW ${kw}`, short: String(kw), accent: b.complete, outline: b.current };
      });
      const chart = svgBars(values, {
        max: top, h: 132, goal, goalLabel: `Ziel ${goal}`, yFormat: (v) => fmtInt(v), bubble: (d) => plural(d.v, 'Tag', 'Tage'), goalDodge: 'hide', xLabels: 'all',
      });
      const goalInHead = chart.getAttribute('data-goal-label') === 'hidden';
      const cur = bars.find((b) => b.current);
      chart.setAttribute('aria-label', `Trainingstage der letzten ${bars.length} Wochen · Ziel ${plural(goal, 'Tag', 'Tage')}` + (cur ? ` · diese Woche ${fmtInt(cur.count)}` : ''));
      return el('div', { class: 'card cal-chart' },
        chartHead({ title: 'Trainingstage pro Woche', sub: goalInHead ? `${span} · Ziel ${plural(goal, 'Tag', 'Tage')}` : span }),
        chart);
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
