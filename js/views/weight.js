// GymDex – View „Gewicht“ (Redesign-Spec §3.7, Twist §8): Display-Titel unter der Zurück-Zeile · Hero (aktueller Wert + Trend) · START · ZIEL ·
// Trend-Chart mit Prognose (30/90/365 Tage) · Eintragen mit gestaltetem Datums-Knopf · die letzten 7 Einträge nach Monaten (alle im Sheet).
// Jede Zahl genau einmal: aktuell nur im Hero, 7-Tage-Schnitt nur als Marker „Ø 81,2 kg“ am Ende der Chart-Linie (die Linie IST der Schnitt; die Einheit
// trägt der Wert selbst – der Chart-Kopf sagt nur „7-TAGE-SCHNITT“). Körpergewichte immer mit einer Nachkommastelle (fmtBody* aus core/format.js).
// Kein Glow (Detail-Screen). Gewichte schreibt nur weightEntry (store.putWeight); Löschen mit Rückgängig.

import * as store from '../core/store.js';
import { back, prevTitle } from '../core/router.js';
import { el, clear, page, header, card, cardTitle, chartHead, overline, button, icon, segmented, svgLine, statTile, subValue, listRow, toast, emptyState, openNumPad, openSheet, countTo, onVisible } from '../core/ui.js';
import { weightTrend, weightAverageSeries, bodyGoal } from '../core/stats.js';
import { weightForecast } from '../core/insights.js';
import { fmtNum, fmtBodyNum, fmtBodyKg, fmtBodyDelta } from '../core/format.js';
import { today, addDays, diffDays, parseDay, fmtDay, fmtDayTitle, MONTHS, MONTHS_SHORT } from '../core/dates.js';
import { LIMITS } from '../core/constants.js';
import { weightEntry } from '../components/weightEntry.js';

const RANGES = [
  { id: 30, label: '30 Tage' },
  { id: 90, label: '90 Tage' },
  { id: 365, label: '1 Jahr' },
];
const FORECAST_DAYS = { 30: 7, 90: 21, 365: 60 };   // Prognose-Verlängerung ≈ 25 % der Spanne (Twist §8)
const HISTORY_PREVIEW = 7;                            // Einträge auf der Seite (eine Woche täglichen Wiegens); alle weiteren im Sheet

// Zurück-Zeile nennt die Herkunft – router.back() geht genau dorthin zurück: GEWICHT-Kachel auf Heute → „‹ Heute“, Körpergewicht im Profil → „‹ Profil“,
// aus dem Kalender → „‹ Kalender“. Die Herkunft hängt am Verlaufseintrag (router.prevTitle wie die Maschinen-Detailseite) und bleibt nach Zurück/Vor
// richtig; ohne Vorgeschichte (Start direkt auf #/gewicht) springt back('/heute') nach Heute → „‹ Heute“.
const BACK_TITLES = { einstellungen: 'Profil' };     // die View heißt „Einstellungen“, ihr Kopf zeigt „Profil“ (Spec §3.8)
const backLabel = () => prevTitle({ fallback: 'Heute', titles: BACK_TITLES });

/** Gewichtsdifferenz als Versal-Zeile, die Einheit läuft versal mit (ui.subValue → span.sub-unit): „−1,0 KG IN 30 TAGEN“ – wie die Kachel GEWICHT auf Heute */
function deltaLine(x, tail) {
  return subValue(fmtBodyDelta(x).replace(/\s*kg$/, ''), 'kg', tail);
}

/** START-Unterzeile: „24. Nov.“, aus einem anderen Jahr „Nov. 2025“ (einzeilig) */
function startSub(key) {
  const d = parseDay(key);
  return d.getFullYear() === parseDay(today()).getFullYear() ? fmtDay(key, { weekday: false }) : `${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
/** Monatskopf im Verlauf: „Dezember“, aus einem anderen Jahr „November 2025“ */
function monthLabel(key) {
  const d = parseDay(key);
  return MONTHS[d.getMonth()] + (d.getFullYear() === parseDay(today()).getFullYear() ? '' : ' ' + d.getFullYear());
}

/** Zielgewicht per Numpad setzen/ändern (0 = entfernen) – wie in den Einstellungen, mit Rückgängig */
async function editTargetKg() {
  const cur = Number(store.getSettings().targetKg) || 0;
  const v = await openNumPad({ value: cur, decimals: 1, min: 0, max: LIMITS.bodyKg.max, unit: 'kg', title: 'Zielgewicht (0 = keins)' });
  if (v === null) return;
  const next = v > 0 ? Math.round(Math.max(LIMITS.bodyKg.min, v) * 10) / 10 : null;
  if ((next || 0) === cur) return;
  const prev = cur || null;
  store.saveSettings({ targetKg: next });
  toast({ text: next ? `Zielgewicht ${fmtBodyKg(next)}` : 'Zielgewicht entfernt', actionLabel: 'Rückgängig', onAction: () => store.saveSettings({ targetKg: prev }) });
}

/** Prognose als eine Legenden-Zeile: gestricheltes Kürzel (= die Linie im Chart) + „Prognose: 78,0 kg in 11 Wochen“ */
function forecastLine(fc, withKey) {
  let text;
  if (fc.weeksToGoal !== null && fc.targetKg) text = `Prognose: ${fmtBodyKg(fc.targetKg)} in ${fc.weeksToGoal} ${fc.weeksToGoal === 1 ? 'Woche' : 'Wochen'}`;
  else if (Math.abs(fc.perWeek) >= 0.1) text = `Prognose: ${fmtBodyDelta(fc.perWeek)} pro Woche`;
  else text = 'Prognose: stabil';
  return el('div', { class: 'caption tnum weight-forecast' },
    withKey ? el('span', { class: 'weight-forecast-key', 'aria-hidden': 'true' }) : null,
    el('span', null, text));
}

/** Desktop (feiner Zeiger): Klick auf das unsichtbare Datumsfeld träfe nur ein Datumssegment → nativen Picker zeigen. iPhone: der Tipp öffnet das Rad selbst. */
function openPicker(e) {
  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  const input = e.currentTarget;
  if (!fine || !input || typeof input.showPicker !== 'function') return;
  try { input.showPicker(); } catch { /* egal: Fokus bleibt, Tastatur geht */ }
}

export default {
  name: 'gewicht',
  title: 'Gewicht',
  render(root) {
    let range = 30;
    let selectedDate = today();
    let renderedToday = today();  // Tag des letzten Renderns – Datumswechsel bei fortgesetzter App (iOS lädt nicht neu)
    let allSheet = null;          // offenes Sheet „Alle Einträge“ (Verlauf über HISTORY_PREVIEW hinaus)
    let lastKg = null;            // zuletzt gezeigter Hero-Wert → countTo nach dem Speichern (Spec §5.3)
    let entryCardEl = null;
    let entryTitleEl = null;
    let dateInput = null;
    let dateTextEl = null;
    const entry = weightEntry({ date: selectedDate, compact: false });

    // ----- Hero: aktueller Stand + eine Trend-Zeile (der 7-Tage-Schnitt steht als Marker am Ende der Chart-Linie) -----
    function heroCard() {
      const tr = weightTrend();
      const ws = store.state.weights || [];
      if (!tr.count || !tr.latest) {
        lastKg = null;
        return card(emptyState({ icon: 'scale', title: 'Noch kein Eintrag', text: 'Trag unten dein Gewicht ein – ab 2 Einträgen siehst du hier den Trend.' }));
      }
      let trend = null;   // EINE Trend-Aussage, die Einheit läuft versal mit der Zeile (ui.subValue): „−1,0 KG IN 30 TAGEN“
      if (tr.delta30 !== null) trend = deltaLine(tr.delta30, 'in 30 Tagen');
      else if (tr.delta7 !== null) trend = deltaLine(tr.delta7, 'in 7 Tagen');
      else if (ws.length >= 2) trend = deltaLine(tr.latest.kg - ws[0].kg, `seit ${fmtDay(ws[0].date, { weekday: false })}`);
      const kg = tr.latest.kg;
      const num = el('span', { class: 'number-xl tnum weight-hero-num' }, fmtBodyNum(kg));
      if (lastKg !== null && lastKg !== kg) countTo(num, kg, { from: lastKg, format: fmtBodyNum }); // gespeichert → Zahl zählt hoch
      lastKg = kg;
      // Eyebrow „Aktuell“ (der Display-Titel GEWICHT steht darüber) + Messtag rechts · Zahl 60/900 mit „kg“ (Größe aus app.css .number-xl + .stat-unit)
      // und die Trend-Zeile eng darunter (.stack-xs statt negativer Ränder)
      return el('div', { class: 'card hero weight-current' },
        el('div', { class: 'hstack between' }, el('span', { class: 'eyebrow' }, 'Aktuell'), el('span', { class: 'caption' }, fmtDayTitle(tr.latest.date))),
        el('div', { class: 'stack-xs' },
          el('div', { class: 'weight-current-row' }, num, el('span', { class: 'stat-unit' }, 'kg')),
          trend ? el('span', { class: 'label tnum' }, trend) : null));
    }

    // ----- START · ZIEL zweispaltig wie die Heute-Kacheln (Zahl 40/900, eine Versal-Unterzeile, Einheit nur an der Zahl). ZIEL mit Balken: Weg vom Start
    // zum Ziel (Türkis, erreicht = Limette) – dieselbe Rechnung wie die GEWICHT-Kachel auf Heute (stats.bodyGoal). Mit nur einem Eintrag bleibt nur ZIEL
    // (START wäre der Hero-Wert). -----
    function statsRow() {
      const g = bodyGoal();
      if (!g.latest) return null;
      const goalTile = statTile({
        label: 'Ziel', value: g.target ? fmtBodyNum(g.target) : '–', unit: g.target ? 'kg' : null,
        sub: g.target ? (g.reached ? 'Erreicht' : subValue(fmtBodyNum(Math.abs(g.target - g.latest.kg)), 'kg', null, { head: 'Noch' })) : 'Festlegen',   // „78,0 kg · NOCH 3,1 KG“ (Einheit versal mit der Zeile)
        progress: g.progress, reached: g.reached, onClick: editTargetKg,   // ohne Ziel: Tipp → Numpad setzt settings.targetKg; mit Ziel: ändern
      });
      if ((store.state.weights || []).length < 2) return el('div', { class: 'stat-grid weight-stats single' }, goalTile);
      return el('div', { class: 'stat-grid weight-stats' },
        statTile({ label: 'Start', value: fmtBodyNum(g.first.kg), unit: 'kg', sub: startSub(g.first.date) }),
        goalTile);
    }

    // ----- Chart: 7-Tage-Schnitt als Linie mit Fläche, Einträge als Punkte, Ziel, gestrichelte Prognose -----
    function chartCard(t) {
      const ws = store.state.weights || [];
      const from = addDays(t, -(range - 1));
      const inRange = ws.filter((w) => w.date >= from);
      const avg = weightAverageSeries(ws).filter((p) => p.date >= from);
      const X = (d) => diffDays(from, d);
      const main = avg.map((p) => ({ x: X(p.date), y: p.kg, label: fmtDay(p.date, { weekday: false }) }));
      const raw = inRange.map((w) => ({ x: X(w.date), y: w.kg }));
      const target = Number(store.getSettings().targetKg) || 0;

      // Twist §8: Prognose vom letzten 7-Tage-Mittel nach vorn (max. 25 % der Spanne); erreicht sie das Ziel vorher, endet sie dort
      const fc = main.length >= 2 ? weightForecast(t) : null;
      let overlays = null, endLabel = null, reachesGoal = false;
      if (fc && Number.isFinite(fc.startKg) && fc.startDate >= from) {
        let days = FORECAST_DAYS[range] || 7;
        let endKg = fc.startKg + fc.perDay * days;
        if (fc.reachDate && fc.targetKg && diffDays(fc.startDate, fc.reachDate) <= days) { days = Math.max(1, diffDays(fc.startDate, fc.reachDate)); endKg = fc.targetKg; reachesGoal = true; }
        const endDate = addDays(fc.startDate, days);
        // endDot: hohler Endpunkt (Twist §8) nur, wenn das Ziel innerhalb der gezeichneten Verlängerung erreicht wird
        overlays = [{ points: [{ x: X(fc.startDate), y: fc.startKg }, { x: X(endDate), y: Math.round(endKg * 10) / 10 }], className: 'chart-forecast', endDot: reachesGoal }];
        endLabel = fmtDay(endDate, { weekday: false });
      }

      // Ziel-Linie nur, wenn sie nah am Verlauf liegt; sonst steht das Ziel ohnehin in der ZIEL-Kachel (keine zusätzliche Textzeile).
      // Achse auf ganze kg mit gerader Spanne → drei ganzzahlige Werte (oben · Mitte · unten) statt „83,4 / 77“; die Mittellinie zeichnet ui.svgLine
      // ({ midGrid }) und lässt sie neben der Ziel-Linie weg (≤ 12 % der Spanne) – ihr Label blendet sich wie die anderen neben der Ruhe-Blase aus
      let yMin = null, yMax = null, goal = null;
      if (raw.length) {
        // Schnitt-Linie (kann am Fensteranfang Einträge von davor enthalten) und Prognose-Ende gehören in den sichtbaren Bereich
        const ys = raw.map((p) => p.y).concat(main.map((p) => p.y), overlays ? overlays[0].points.map((p) => p.y) : []);
        let lo = Math.min(...ys), hi = Math.max(...ys);
        if (target > 0 && target >= lo - 3 && target <= hi + 3) { goal = target; lo = Math.min(lo, target); hi = Math.max(hi, target); }
        yMin = Math.floor(lo - 0.5); yMax = Math.ceil(hi + 0.5);
        if ((yMax - yMin) % 2) yMax += 1;
      }
      const seg = segmented({ items: RANGES, value: range, onChange: (v) => { range = v; render(); } });
      const chart = svgLine(main, {
        w: 320, h: 150, yMin, yMax,
        yFormat: (v) => fmtNum(v, 0),
        midGrid: yMin !== null ? fmtNum((yMin + yMax) / 2, 0) : false,   // gerade Spanne → ganzzahlige Mitte („80“)
        xLabels: main.length >= 2 ? [main[0].label, endLabel || main[main.length - 1].label] : null,
        goal, goalLabel: 'Ziel',
        secondary: raw, overlays, area: true,
        areaFadeFrom: overlays ? 'end' : null,   // die Fläche läuft unter der Prognose als EIN Pfad weiter und blendet nach rechts aus (ui.svgLine, keine Stufe)
        emptyText: ws.length < 2 ? 'Ab 2 Einträgen siehst du den Trend.' : 'Keine zwei Einträge in diesem Zeitraum.',
        dots: false,   // die Linie ist der Schnitt; Punkte = echte Einträge (secondary), ohne Zickzacklinie (weight.css)
        marker: (p) => `Ø ${fmtBodyKg(p.y)}`,                 // Ruhe-Marker am Linienende = aktueller 7-Tage-Schnitt (einzige Stelle dafür), Einheit am Wert
        tooltip: (p) => `${p.label} · Ø ${fmtBodyKg(p.y)}`,
        className: 'weight-chart',
      });
      return el('div', { class: 'card weight-chart-card' },
        chartHead({ title: 'Verlauf', sub: main.length >= 2 ? '7-Tage-Schnitt' : null }),   // nur die Größe (Apple Health: die Legende nennt, was die Linie zeigt) – „kg“ tragen Marker und Tooltip am Wert
        seg.el,
        chart,
        fc && main.length >= 2 ? forecastLine(fc, !!overlays) : null);
    }

    // ----- Eintragen: Titel + Datums-Knopf („Heute“ / „Mi, 23. Dez.“), das native Datumsfeld liegt unsichtbar darüber -----
    function entryTitle(t) { return selectedDate === t ? 'Eintragen' : 'Nachtragen'; }
    function dateLabel(t) { return selectedDate === t ? 'Heute' : fmtDay(selectedDate); }
    function setSelectedDate(d, t) {
      if (!d || d > t) { if (dateInput) dateInput.value = selectedDate; return; }
      selectedDate = d;
      if (dateInput && dateInput.value !== d) dateInput.value = d;
      entry.setDate(d);
      if (entryTitleEl) entryTitleEl.textContent = entryTitle(t);
      if (dateTextEl) dateTextEl.textContent = dateLabel(t);
    }
    function entryCard(t) {
      dateInput = el('input', {
        type: 'date', class: 'weight-date-input', value: selectedDate, max: t, 'aria-label': 'Datum für den Eintrag wählen',
        onChange: (e) => setSelectedDate(e.target.value, t), onClick: openPicker,
      });
      dateTextEl = el('span', { class: 'weight-date-text' }, dateLabel(t));
      entryTitleEl = el('h2', { class: 'card-title' }, entryTitle(t));
      entryCardEl = el('div', { class: 'card weight-entry' },
        el('div', { class: 'card-title-row' }, entryTitleEl,
          el('div', { class: 'btn btn-sm btn-secondary weight-date-btn' }, icon('calendar', { size: 18 }), dateTextEl, dateInput)),
        entry.el);
      return entryCardEl;
    }

    // ----- Einträge: die letzten 7 nach Monaten (Overline „DEZEMBER“ · Datum zurückgenommen · Gewicht führt, immer eine Nachkommastelle → dezimalbündig).
    // „Alle n Einträge anzeigen“ öffnet den ganzen Verlauf im Sheet – die Seite endet nach einer Woche statt nach 60 Zeilen. Tipp = nachtragen/ändern, Wischen = löschen -----
    function deleteEntry(w) {
      const removed = store.remove('weights', w.id);
      if (!removed) return;
      toast({ text: `Gelöscht · ${fmtDay(removed.date)} · ${fmtBodyKg(removed.kg)}`, actionLabel: 'Rückgängig', onAction: () => store.put('weights', removed) });
    }
    /** Eintrag antippen → sein Datum in „Eintragen“ wählen und dorthin scrollen (aus dem Sheet: erst schließen) */
    function pickEntry(w, t) {
      if (allSheet) allSheet.close();
      setSelectedDate(w.date, t);
      if (entryCardEl && entryCardEl.scrollIntoView) entryCardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    /** Die ersten `count` Einträge (neueste zuerst) als Monatsgruppen overline(„DEZEMBER“, Liste); Delta je Zeile gegen den Eintrag davor im ganzen Verlauf */
    function historyGroups(ws, count, t) {
      const groups = [];
      let cur = null;
      ws.slice(0, count).forEach((w, i) => {
        const key = w.date.slice(0, 7);
        if (!cur || cur.key !== key) { cur = { key, title: monthLabel(w.date), rows: [] }; groups.push(cur); }
        const prev = ws[i + 1] || null;
        cur.rows.push(listRow({
          title: fmtDay(w.date),
          right: el('div', { class: 'weight-hist-right' },
            el('div', { class: 'tnum weight-hist-kg' }, fmtBodyKg(w.kg)),
            prev ? el('div', { class: 'micro tnum' }, fmtBodyDelta(w.kg - prev.kg)) : null),
          className: 'weight-hist-row',
          chevron: false,
          onClick: () => pickEntry(w, t),
          onDelete: () => deleteEntry(w),
        }));
      });
      return groups.map((g) => overline(g.title, el('div', { class: 'list' }, g.rows)));
    }
    /** Alle Einträge im Sheet (Monatsgruppen wie auf der Seite); folgt Löschen/Rückgängig, solange es offen ist, und schließt mit dem letzten Eintrag */
    function openAllEntries(t) {
      if (allSheet) return;   // Doppeltipp: kein zweites Sheet
      const list = () => (store.state.weights || []).slice().reverse();
      const all = list();
      let off = null;
      allSheet = openSheet({
        title: 'Alle Einträge', size: 'full', className: 'weight-all-sheet', content: historyGroups(all, all.length, t),
        onClose: () => { if (off) off(); off = null; allSheet = null; },
      });
      off = store.onStores(['weights'], () => {
        if (!allSheet) return;
        const now = list();
        if (!now.length) { allSheet.close(); return; }
        allSheet.setContent(historyGroups(now, now.length, t));
      });
    }
    function historyCard(t) {
      const ws = (store.state.weights || []).slice().reverse(); // neueste zuerst
      if (!ws.length) return null;
      return el('div', { class: 'card weight-hist' },
        cardTitle('Einträge'),
        historyGroups(ws, HISTORY_PREVIEW, t),
        ws.length > HISTORY_PREVIEW ? button(`Alle ${ws.length} Einträge anzeigen`, { kind: 'text', full: true, onClick: () => openAllEntries(t) }) : null);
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
        header({ title: 'Gewicht', back: backLabel(), onBack: () => back('/heute'), large: true }),   // Display-Titel GEWICHT unter der Zurück-Zeile („‹ Heute“ / „‹ Profil“)
        heroCard(),
        statsRow(),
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
      if (allSheet) allSheet.close();
      off();
      offVisible();
      clearInterval(tick);
      entry.destroy();
    };
  },
};
