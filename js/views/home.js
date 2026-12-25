// GymDex – View „Heute“ (Redesign-Spec §3.1, Twist §2/§12): Datumsleiste · Insight-Karte · Trainings-Hero · 2×2-Kacheln · Essen ·
// Hinweis-Gruppe (Gewicht-Zeile + Hinweise als Zeilen EINER leisen Karte, Essen bleibt die einzige große Karte darunter). Jede Zahl steht genau
// einmal da: Wochenzähler nur im Ring des Heros, Körpergewicht nur in der Kachel GEWICHT (in der Hinweis-Gruppe nur „Schon gewogen?“ · „Wie zuletzt“
// ohne zweite Zahl, solange heute nichts eingetragen ist; die Eingabe öffnet als Sheet),
// Kalorien/Protein nur in den Kacheln (der Essen-Kopf nennt nur einen offenen Rest „355 kcal übrig“; im Ziel-Korridor und darüber spricht die Kachel:
// Limette-Balken + Glyphe in Limette-Tinte bzw. „+200 KCAL ÜBER“), ein heutiger Rekord nur einmal (PR-Tag im Hero ODER Rekord-Karte), das Wochenziel
// nur im Ring (Limetten-Scheibe, poppt beim Erreichen – keine Karte darüber), die Serie nur als Pille im Kopf. Der Trainings-Hero ist die EINZIGE
// Negativ-Fläche. Trainierte Tage der Datumsleiste tragen ihr Kürzel in Limette-Tinte (keine Tönung), die Gewicht-Bestätigung einen neutralen Haken.
// Hierarchie: HEUTE (Display 52) › Trainingsart = Kartenüberschrift (Kachelzahl 40/34) › „Maschine scannen“ = die EINE Türkis-Fläche des Screens;
// die Trainingsart wählt man über Eyebrow + Wort („Automatisch erkannt ▾ / PULL“), die Info-Zeile darunter ist reine Information.
// Jede Karte loggt in 1–3 Tipps. Rendert bei jeder Store-Änderung und beim Zurückkehren neu.
// Farbregel: Limette nur für trainiert/erreicht/Rekord, Türkis für Aktion/Fortschritt – beides kommt aus den Bausteinen in ui.js/app.css.

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, clear, page, header, cardTitle, caption, button, iconButton, icon, chips, statTile, subValue, subUnit, overSub, machineMeta, dayMeta, ring, iconRing, dateStrip, label, listRow, thumb, toast, glow, countTo, onVisible, openSheet } from '../core/ui.js';
import { weekTrainedCount, weekGoal, weekStreak, isTrainedDay, isPR, inferType, dayByMachine, daySummary, daySums, goalState, recentFoods, weightTrend, bodyGoal } from '../core/stats.js';
import { suggestNextType, weekInsight, streakText, weekGoalText, WEEK_GOAL_REACHED } from '../core/insights.js';
import { markDayType, restoreDay } from '../core/workout.js';
import { readdRecent } from '../core/nutrition.js';
import { toastAdded, foodGlyph, foodImage } from '../components/amountSheet.js';
import { aiStatus } from '../core/ai.js';
import { today, weekDays, isFuture, parseDay, addDays, fmtDay, WEEKDAYS_SHORT } from '../core/dates.js';
import { fmtInt, fmtVolumeParts, fmtMacroNum, fmtBodyNum, fmtBodyKg, fmtBodyDelta, fmtWhen, recentLabel } from '../core/format.js';
import { TRAINING_TYPES, MUSCLE_GROUPS, typeLabel, typeCode, INSTALL_STEPS, autoMeal } from '../core/constants.js';
import { weightEntry, saveWeight, weightReference, weightDeltaText, weightAction } from '../components/weightEntry.js';
import { openSetSheet } from '../components/setSheet.js';
import { fmtSetFor } from '../components/setFeedback.js';
import { openMachinePicker } from '../components/machinePicker.js';
import { openDaySheet } from '../components/daySheet.js';

const MAX_ROWS = 3;                          // Maschinenzeilen im Trainings-Hero (Zustand B)
const MAX_SUGGEST = 3;                       // Maschinenzeilen des Vorschlags (Zustand A); im Kompakt-Modus zeigt home.css nur 2
const WEEK_T_FROM = 1000;                    // Kachel WOCHE ab 1 t in Tonnen (weekVolumes)
const INSTALL_AGAIN_MS = 7 * 86400000;       // Install-Hinweis nach „Verstanden“ frühestens nach 7 Tagen wieder (settings.dismissed.installAt)
const WEIGHT_UNDO_MS = 5000;                 // so lange steht „✓ Gewicht gespeichert · Rückgängig“ in der Gewicht-Zeile (wie die Toast-Dauer mit Aktion)
const POP_MS = 700;                          // Wochenring „poppt“ beim Erreichen – hält über direkt folgende Renderläufe (ein Satz = mehrere Store-Events)
const HINT_RING = 32;                        // Icon-Ring der Hinweis-Zeilen (Glyphe 16) – Einzug der Haarlinie 32 + 12 = 44 px (home.css .card.home-hints)

// ---------- kleine Helfer ----------
/** Letzter Trainingstag vor `t` samt Tagesart – Unterzeile ohne Vorschlag („ZULETZT GESTERN · CARDIO“ unter „LOS GEHT’S“) */
function lastTraining(t) {
  let last = null;
  for (const d of store.trainedDates()) if (d < t && (!last || d > last)) last = d;
  if (!last) return null;
  const day = store.dayOf(last);
  return { date: last, type: day && day.type ? day.type : null };
}
/** Letzter Tag vor `t` mit der Tagesart `type` (markiert oder aus den Sätzen erkannt – dieselbe Zuordnung wie insights.suggestNextType) oder null.
 *  Unterzeile des Vorschlags: unter „BEINE“ steht „ZULETZT 18. DEZ.“ – der Grund des Vorschlags, nicht das gestrige Pull (das zeigt der Tagesstreifen) */
function lastOfType(type, t) {
  let last = null;
  for (const d of store.trainedDates()) {
    if (d >= t || (last && d <= last)) continue;
    const day = store.dayOf(d);
    if (((day && day.type) || inferType(d)) === type) last = d;
  }
  return last;
}

/** Trainingsvolumen (kg × Wdh.) der Woche von `anyDay` */
function weekVolume(anyDay) {
  return weekDays(anyDay).reduce((a, d) => a + daySummary(d).volume, 0);
}
/** Volumen dieser Woche und der Vorwoche in EINER Einheit für die Kachel WOCHE („15,3 t“ · „VORWOCHE 10,7“): ab 1 t in Tonnen mit einer
 *  Nachkommastelle, darunter in kg („850 kg“) – „7.450 kg“ passt zweispaltig nicht in die 40-px-Kachelzahl (statTile setzte .is-long und senkte die
 *  ganze Reihe auf 34), „7,5 t“ passt; dieselbe Schwelle wie der Schnitt je Training im Kalender. Woche und Vorwoche dürfen eine gemeinsame Einheit
 *  erzwingen (format.fmtVolumeParts tons) – das Tagesvolumen in der Info-Zeile des Heros behält seine eigene (ui.dayMeta: „6.220 kg VOLUMEN“). */
function weekVolumes(t) {
  const vol = weekVolume(t), prevVol = weekVolume(addDays(t, -7));
  return { vol, prevVol, tons: Math.round(Math.max(vol, prevVol)) >= WEEK_T_FROM };
}

/** Größenstufe des Hero-Worts nach Länge in ZWEI Stufen: ≤ 5 Zeichen 40 px = Kachelzahl („PULL“, „BEINE“), ab 6 → .l 34 px („CARDIO“, „GANZKÖRPER“ –
 *  vorher 28 px und damit kleiner als die Kachelzahlen darunter); schmale Telefone folgen den Tokens (home.css) */
function wordSize(word) {
  return String(word || '').length <= 5 ? '' : ' l';
}

/** Heutiger Rekord-Satz (gleiche Wahl wie insights.weekInsight Regel 1: der jüngste PR-Satz des Tages) oder null */
function todaysRecord(t) {
  let best = null;
  for (const s of store.setsOn(t)) if (isPR(s) && (!best || (s.ts || 0) >= (best.ts || 0))) best = s;
  return best;
}

/** Kachel-Unterzeile „−0,3 KG IN 7 TAGEN“: Differenz mit der Einheit versal in der Zeile (ui.subUnit, wie „−1,0 KG IN 30 TAGEN“ auf Gewicht). Bei ≤ 360 px
 *  entfällt die Einheit (.home-sub-unit, home.css) – die Versal-Zeile bleibt in der schmalen Kachel einzeilig, „81,1 kg“ steht direkt darüber */
function deltaSub(delta, tail) {
  return [fmtBodyDelta(delta).replace(/\s*kg$/, ''), el('span', { class: 'home-sub-unit' }, ' ', subUnit('kg')), ' ', tail];
}

/** Textaktion (.text-link, Türkis) mit 44-px-Trefferfläche (::after) bei kompakter Optik; ink → in Tinte (Nebenaktion im Hero: Türkis trägt dort nur „Maschine scannen“) */
function textLink(text, onClick, { chevron = false, className = '', ink = false } = {}) {
  return el('button', { class: 'text-link home-textlink' + (ink ? ' is-ink' : '') + (className ? ' ' + className : ''), type: 'button', onClick },
    text, chevron ? icon('chevronRight', { size: 16 }) : null);
}

/** Kartentitel-Chevron („Essen ›“): die ganze Titelzeile ist tippbar (ui.cardTitle onClick) */
const titleChevron = () => icon('chevronRight', { size: 18, className: 'home-card-chev' });

/** Maschine wählen → Satz-Sheet (manueller Pfad ohne Foto) */
function pickMachine(date) {
  openMachinePicker({
    onPick: (r) => {
      if (!r) return;
      openSetSheet({ machineId: r.machineId || null, newMachine: r.newMachine || null, date, status: r.newMachine ? 'new' : 'manual' });
    },
  });
}

/** Zuletzt-Zeile der Essen-Karte → sofort eintragen (1 Tipp) + Rückgängig (toastAdded aus amountSheet, wie die Zuletzt-Chips auf Essen) */
function addRecent(item, date) {
  const entry = readdRecent(item, { date, meal: autoMeal(new Date()) });
  if (entry) toastAdded(entry);
}

function isStandalone() {
  try {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  } catch { return false; }
}

/** Install-Hinweis fällig? Nicht installiert ∧ (nie weggetippt ∨ „Verstanden“ liegt > 7 Tage zurück) */
function installDue() {
  if (isStandalone()) return false;
  const dis = store.getSettings().dismissed || {};
  if (!dis.install) return true;
  const at = Number(dis.installAt) || 0;
  return at > 0 && Date.now() - at > INSTALL_AGAIN_MS;
}
function dismissHint(key) {
  const patch = { [key]: true };
  if (key === 'install') patch.installAt = Date.now();   // 7-Tage-Wiedervorlage (settings.dismissed.installAt, Default null in store.js)
  store.saveSettings({ dismissed: patch });
}

/** Install-Schritte (Icon-Ring 36 mit Glyphe in Tinte · ein Satz je Schritt) – derselbe Baustein wie das Install-Sheet in den Einstellungen, Quelle constants.INSTALL_STEPS */
const installStep = (s) => el('div', { class: 'home-install-step', role: 'listitem', 'aria-label': `Schritt ${s.n}: ${s.text}` },
  iconRing(s.icon, { size: 36 }), el('span', { class: 'home-install-text', 'aria-hidden': 'true' }, s.text));
const installSteps = () => el('div', { class: 'home-install-steps', role: 'list' }, INSTALL_STEPS.map(installStep));

/** Install-Sheet zum Hinweis („So geht’s“): 3 Schritte · EIN Satz (15/400) · mit Daten der Weg zu Export/Import. „Verstanden“ blendet den Hinweis 7 Tage aus. */
function openInstallSheet({ hasData = false } = {}) {
  const sheet = openSheet({
    title: 'Als App installieren',
    content: el('div', { class: 'stack-lg' },
      installSteps(),
      el('div', { class: 'stack home-install-note' },
        el('p', { class: 'secondary home-install-sentence' }, hasData
          ? 'Nur als App bleiben deine Daten dauerhaft – Einträge aus Safari nimmst du per Export mit.'
          : 'Als App bleiben Daten und Kamera-Freigabe erhalten – am besten zuerst installieren, dann eintragen.'),
        hasData ? textLink('Zu Export/Import', () => { sheet.close(); navigate('/einstellungen'); }, { chevron: true }) : null)),
    footer: button('Verstanden', { kind: 'primary', full: true, onClick: () => { sheet.close(); dismissHint('install'); } }),
  });
  return sheet;
}

/** Text einer Hinweis-Zeile: Titel 15/600 + EINE Unterzeile (Knoten) – Typo aus dem Kern (.insight-text), Gewicht 600 und Umbruch setzt home.css */
const hintText = (title, sub) => el('span', { class: 'insight-text' }, el('span', { class: 'insight-title' }, title), sub);

/** Hinweis als Zeile der Hinweis-Gruppe (hintGroup), im Aufbau der Gewicht-Zeile: Icon-Ring 32 (Glyphe in Tinte) · Titel 15/600 + Textlink 13/600
 *  („So geht’s ›“) · × als leiser 28-px-Ring (settings.dismissed[key], 44-px-Trefferfläche). Die ganze Zeile ist tippbar, × liegt darüber. */
function hintRow(key, iconName, title, action) {
  const close = el('button', {
    class: 'icon-ring home-hint-close', type: 'button', 'aria-label': 'Hinweis ausblenden', title: 'Hinweis ausblenden', onClick: () => dismissHint(key),
  }, icon('x', { size: 14 }));
  return el('div', { class: 'home-hint-row home-hint' },
    el('button', { class: 'home-hint-main home-hint-body', type: 'button', onClick: action.onClick },
      iconRing(iconName, { size: HINT_RING }),
      hintText(title, el('span', { class: 'text-link home-hint-link' }, action.label, icon('chevronRight', { size: 14 })))),
    close);
}

/** Hinweis-Gruppe unter der Essen-Karte (Referenz 1: EINE Hauptkarte, darunter leisere Zeilen; iOS inset-grouped): Gewicht-Zeile und Hinweise als Zeilen
 *  EINER Karte im Takt der Profil-Listen (.card.settings-list: Polster 4 px, Zeilen 56 px, Haarlinie ab der Textkante) statt gleich lauter Einzelkarten.
 *  Eine Zeile bleibt eine einzeilige Gruppe, ohne Zeile entfällt die Karte. */
function hintGroup(rows) {
  const list = rows.filter(Boolean);
  return list.length ? el('div', { class: 'card home-hints' }, list) : null;
}

/** Install-Karte (Twist „Kleinigkeiten“): nicht installiert ∧ keine Daten → erste Karte mit den 3 Schritten aus constants.INSTALL_STEPS */
function installCard() {
  return el('div', { class: 'card tight home-install' },
    cardTitle('Als App installieren'),
    installSteps(),
    caption('Erst installieren, dann eintragen – Safari und die App speichern getrennt.'),
    button('Verstanden', { kind: 'secondary', size: 'sm', onClick: () => dismissHint('install') }));
}

/** Insight in Titel + Unterzeile teilen: Regel 3 aus der Gruppe („Beine“ · „Diese Woche noch nicht trainiert“), sonst am ersten „: “ bzw. „ · “ */
function insightParts(ins) {
  if (ins.rule === 3) {
    const g = MUSCLE_GROUPS.find((x) => x.id === ins.group);
    if (g) return [g.label, 'Diese Woche noch nicht trainiert'];
  }
  const text = String(ins.text || '');
  const m = /^(.*?)(?::\s|\s·\s)(.+)$/.exec(text);
  return m ? [m[1], m[2]] : [text, null];
}

// ---------- View ----------
export default {
  name: 'heute',
  title: 'Heute',
  render(root) {
    let typeRowOpen = false;      // Chip-Zeile der Trainingsarten offen? (Tipp auf Eyebrow + Wort im Hero, beide Zustände)
    let renderedDay = null;
    let lastKg = null;            // zuletzt gezeigte Werte → countTo nach dem Speichern (Spec §5.3), nur bei Änderung
    let lastKcal = null;
    let prevReached = null;       // { kcal, protein, kg, vol } des letzten Renderns – die Kachel-Glyphe „poppt“ nur beim Erreichen, nicht bei jedem Neuaufbau
    const tilePopUntil = {};      // key → Zeitpunkt, bis zu dem die .pop über direkt folgende Renderläufe hält (wie ringPopUntil)
    let disposed = false;         // View verlassen → keine Nachzügler-Renderläufe (Zuklapp-Animation, Bestätigungs-Timer) in den geteilten #view-Container
    let weightDone = null;        // { date, revert, timer, fresh } – „✓ Gespeichert · Rückgängig“ in der Gewicht-Zeile nach „Wie zuletzt“ oder dem Sheet
    let weightSheet = null;       // offenes Sheet „Gewicht eintragen“ (ein Routenwechsel schließt es über app.js → onClose räumt auf)
    let ringWas = null;           // Wochenring beim letzten Rendern erreicht? → Scheibe „poppt“ nur beim Erreichen
    let ringPopUntil = 0;         // … und hält die .pop über direkt folgende Renderläufe (ein Satz = sets- + workoutDays-Event)
    // Datumsleiste lebt über alle Renderläufe: update() lässt einen neu trainierten Tag einmal „poppen“ und hält die .pop ~700 ms
    // über direkt folgende Renderläufe (ein Satz löst sets- und workoutDays-Events aus) – Merker liegt in ui.dateStrip.
    const dayData = (t) => weekDays(t).map((d, i) => {
      const day = store.dayOf(d);
      return { date: d, weekday: WEEKDAYS_SHORT[i], num: parseDay(d).getDate(), code: typeCode(day && day.type) || null, trained: isTrainedDay(d), today: d === t, future: isFuture(d) };
    });
    const strip = dateStrip({ days: dayData(today()), onSelect: (d) => openDaySheet(d.date) });
    strip.el.classList.add('home-datestrip');   // Aussehen ganz aus app.css (trainiert = Kürzel in Limette-Tinte, Zukunft = Umriss, heute = Außenring); Zukunft ohne Dimmen

    // ----- 2: Wochenleiste (der Wochenzähler steht nur im Ring des Heros – keine zweite Zeile „2 VON 4 DIESE WOCHE“) -----
    function weekBlock(t) {
      strip.update(dayData(t));
      return strip.el;
    }

    // ----- Twist §12: Insight-Karte nur mit Mehrwert, den der Screen sonst nicht zeigt (Rekord → Dex-Detail · fehlende Gruppe → Dex-Filter) -----
    // Kern-Baustein .card.insight (Icon-Ring 36 · .insight-text · Chevron). heroIds = Maschinen, die als Zeile im Trainings-Hero stehen.
    // EINE Aussage je Fläche (Referenz 2): das Wochenziel trägt allein der Ring des Heros – erreicht als Limetten-Scheibe „4/4“, die beim Erreichen poppt –,
    // die Serie die Pille im Kopf (insights.streakText). Regel 2 („Wochenziel erreicht“) und Regel 4 („2 von 4 diese Woche“) werden darum nie zur Karte;
    // ein Rekord, der schon als Zeile mit PR-Tag im Hero steht, auch nicht (Regel 3 liefert der Kern dann nicht).
    function insightCard(t, heroIds) {
      const ins = weekInsight(t);
      if (!ins) return null;
      if (ins.rule === 1) return recordCard(t, heroIds);
      if (ins.rule !== 3) return null;
      const [title, sub] = insightParts(ins);
      const go = () => {
        if (ins.group) { store.saveSettings({ dexFilter: ins.group }); navigate('/dex'); }
        else navigate(ins.href || '/dex');
      };
      return el('button', { class: 'card insight', type: 'button', onClick: go },
        iconRing('dumbbell', { size: 36 }),
        el('span', { class: 'insight-text' },
          el('span', { class: 'insight-title' }, title),
          sub ? el('span', { class: 'insight-sub tnum' }, sub) : null),
        icon('chevronRight', { size: 18, className: 'insight-chev' }));
    }
    /** Regel 1 „Rekord heute“: nur, wenn die Rekord-Maschine NICHT schon als Zeile mit PR-Tag im Hero steht. Die Zahl führt (wie die Rekord-Karte nach dem Satz):
     *  REKORD HEUTE (Limette) · „67,5 kg × 8“ 17/700 · Maschinenname 13/400 */
    function recordCard(t, heroIds) {
      const pr = todaysRecord(t);
      if (!pr || heroIds.has(pr.machineId)) return null;
      const m = store.machine(pr.machineId);
      return el('button', { class: 'card insight home-record', type: 'button', onClick: () => navigate('/dex/' + pr.machineId) },
        iconRing('trophy', { size: 36, kind: 'accent' }),   // Rekord = Limette
        el('span', { class: 'insight-text' },
          label('Rekord heute', 'accent-text'),
          el('span', { class: 'insight-title tnum home-record-value' }, fmtSetFor(m, pr.weight, pr.reps, true)),   // Cardio „Stufe 8 · 25 min“, Körpergewicht „Körpergewicht × 12“
          el('span', { class: 'insight-sub' }, m ? m.name : 'Maschine')),
        icon('chevronRight', { size: 18, className: 'insight-chev' }));
    }

    // ----- 3: Trainings-Hero -----
    function onTypeChip(id) {
      const t = today();
      const day = store.dayOf(t);
      typeRowOpen = false;
      // Den markierten Chip erneut tippen hebt die Markierung auf (ohne Sätze „Nicht trainiert“, mit Sätzen erkennt der Tag sich wieder selbst) – sonst
      // wird die Art fest. EINE Bestätigung mit dem Tag-Sheet (workout.markDayType): Eyebrow „TAG MARKIERT“ / „AUTOMATISCH ERKANNT“ + Art, in der
      // Pausen-Pille Titel + Unterzeile
      const unmark = !!(day && day.type === id && day.typeSource === 'manual');
      const r = markDayType(t, unmark ? null : id);
      toast({ eyebrow: r.eyebrow, text: r.text, actionLabel: 'Rückgängig', onAction: () => restoreDay(t, r.prevCopy) });
    }
    /** 7 Trainingsarten als Fakt-Chips (Limette = markiert); suggested → .chip-suggested (türkiser Umriss, nicht gefüllt) */
    function typeChips(value, suggested = null) {
      const c = chips({ items: TRAINING_TYPES.map((x) => ({ id: x.id, label: x.label })), value, accent: true, className: 'home-type-chips', onChange: onTypeChip });
      if (suggested) { const b = c.button(suggested); if (b) b.classList.add('chip-suggested'); }
      return c.el;
    }
    /** Maschinenzeile in Zustand B: Thumb 44 · Name allein (nie vom Tag gekürzt) · EINE Aussage aus ui.machineMeta wie im Tag-Sheet („2 Sätze · bester
     *  72,5 × 8“ · „1 Satz · 70 × 8“ · Cardio „1 Satz · Stufe 8“; mit Rekord steht das PR-Tag an der Stelle von „bester“ direkt vor dem schwersten
     *  Rekord-Satz: „2 Sätze · PR 72,5 × 8“, Körpergewicht „PR 12 Wdh.“) · rechts neutraler Plus-Ring 32 (Glyphe in Tinte, 44-px-Trefferfläche) → Satz-Sheet
     *  statt des Volumens (das steht summiert in der Info-Zeile). Den zuletzt geloggten Satz zeigt die Pausen-Pille. Türkis trägt im Hero nur
     *  „Maschine scannen“ – drei türkise Ringe daneben würden mit ihr konkurrieren. */
    function machineRow(g, t) {
      const m = g.machine;
      return listRow({
        thumb: thumb(m && m.thumb ? m.thumb : null, { size: 44 }),
        title: m ? m.name : 'Unbekannte Maschine',
        meta: machineMeta(g),
        right: m ? rowPlus(g.machineId, m.name, t) : null,
        onClick: m ? () => navigate('/dex/' + g.machineId) : null,
        chevron: false,
      });
    }
    /** Plus-Ring der Maschinenzeilen (beide Zustände): neutral 32 px, 44-px-Trefferfläche → Satz-Sheet; die Zeile selbst führt ins Dex-Detail */
    function rowPlus(machineId, name, t) {
      return el('button', {
        class: 'icon-ring home-row-plus', type: 'button', 'aria-label': `Satz loggen · ${name}`,
        onClick: (e) => { e.stopPropagation(); openSetSheet({ machineId, date: t }); },
      }, icon('plus', { size: 16 }));
    }
    /** Vorschlagszeile in Zustand A – derselbe Aufbau wie die Zeilen in Zustand B (Referenz 1 „Program“: Foto · Name · Satz · Kreis), damit der Hero beim
     *  ersten Satz nicht die Form wechselt: Thumb 44 · Name · „Letztes Mal 172,5 × 8“ (erster Satz der letzten Einheit = Vorbelegung des Satz-Sheets,
     *  insights.suggestNextType; das Datum steht einmal in der Info-Zeile „ZULETZT 18. DEZ.“ darüber) · Plus → Satz-Sheet; die Zeile → Dex-Detail */
    function suggestRow(s, t) {
      const m = store.machine(s.id);
      const name = (m && m.name) || s.name || 'Maschine';
      return listRow({
        thumb: thumb(m && m.thumb ? m.thumb : null, { size: 44 }),
        title: name,
        meta: `Letztes Mal ${fmtSetFor(m, s.weight, s.reps)}`,   // „172,5 × 8“ · Körpergewicht „12 Wdh.“ · Cardio „St. 8 · 25 min“
        right: rowPlus(s.id, name, t),
        onClick: () => navigate('/dex/' + s.id),
        chevron: false,
      });
    }
    /** Wochenring oben rechts (einzige Stelle mit „2/4“) mit Versal-Label „WOCHE“ darunter – tippbar → Kalender. Erreicht → gefüllte Limetten-Scheibe
     *  mit der Zahl in --on-accent (home.css; ein olivgrüner Strich auf der hellen Kachel las sich nicht als „geschafft“), die beim Erreichen einmal poppt */
    function weekRing(t) {
      const count = weekTrainedCount(t), goal = weekGoal();
      const reached = count >= goal;
      if (reached && ringWas === false) ringPopUntil = Date.now() + POP_MS;
      ringWas = reached;
      const pop = reached && Date.now() < ringPopUntil;
      const wk = ring({ value: count, max: goal, size: 48, stroke: 5, text: `${count}/${goal}`, reached, className: pop ? 'pop' : '' });
      wk.el.setAttribute('aria-hidden', 'true');
      // Wortlaut aus dem Kern (insights.weekGoalText / WEEK_GOAL_REACHED): „Diese Woche 3 von 4 Tagen trainiert“ · „Wochenziel erreicht, 5 Trainingstage diese Woche“
      const said = reached ? `${WEEK_GOAL_REACHED}, ${fmtInt(count)} ${count === 1 ? 'Trainingstag' : 'Trainingstage'} diese Woche`
        : `Diese Woche ${weekGoalText(count, goal)} trainiert`;
      return el('button', {
        class: 'home-train-ring' + (reached ? ' is-reached' : ''), type: 'button', onClick: () => navigate('/kalender'),
        'aria-label': `${said} – Kalender öffnen`,
      },
        wk.el, el('span', { class: 'label home-train-ring-label', 'aria-hidden': 'true' }, 'Woche'));
    }
    /** Trainingsarten auf-/zuklappen; der Fokus bleibt nach dem Neuaufbau auf dem Kopf-Knopf (Tastatur, Switch Control) */
    function toggleTypes(e) {
      const refocus = !!(e && e.currentTarget && document.activeElement === e.currentTarget);
      typeRowOpen = !typeRowOpen;
      render();
      if (refocus) { const b = root.querySelector('.home-train-pick'); if (b) b.focus(); }
    }
    /** Kopf: Eyebrow (13/600) mit Chevron + EIN ultrafettes Versal-Wort (Kachelzahl 40/900, Größe nach Wortlänge) als EIN Knopf – wie „Today ▾“ in Referenz 2:
     *  Tipp klappt die Trainingsarten auf/zu (statt eines türkisen „Ändern“). Darunter die Info-Zeile – reine Information, kein Link. Wochenring rechts;
     *  das Wort läuft nie unter den Ring. */
    function trainHead(t, { eyebrow, word, meta = null }) {
      return el('div', { class: 'home-train-head' },
        el('div', { class: 'home-train-titles' },
          el('button', {
            class: 'home-train-pick', type: 'button', 'aria-expanded': String(typeRowOpen),
            'aria-label': `${eyebrow}: ${word} – Trainingsart wählen`, onClick: toggleTypes,
          },
            el('span', { class: 'eyebrow home-train-eyebrow' }, el('span', { class: 'ellipsis' }, eyebrow), icon(typeRowOpen ? 'chevronUp' : 'chevronDown', { size: 14 })),
            el('span', { class: 'home-train-type' + wordSize(word) }, el('span', { class: 'home-train-word' }, word))),
          meta ? label(meta, 'tnum home-train-meta') : null),
        weekRing(t));
    }
    function trainingCard(t) {
      const day = store.dayOf(t);
      const sets = store.setsOn(t);
      const type = day && day.type ? day.type : null;
      // Fuß beider Zustände: EINE türkise Primäraktion, „Maschine wählen“ als Textknopf in Tinte darunter (Vorschau: Knopf + Textzeile statt zweier Pillen)
      const footer = el('div', { class: 'home-actions' },
        button('Maschine scannen', { kind: 'primary', icon: 'camera', full: true, onClick: () => navigate('/scan/maschine') }),
        button('Maschine wählen', { kind: 'text', full: true, className: 'btn-ink home-pick', onClick: () => pickMachine(t) }));

      if (!type && !sets.length) {
        // Zustand A – noch nichts heute: Vorschlag (Twist §2) als großes Wort, nie automatisch gesetzt; Trainingsarten erst nach Tipp auf Eyebrow/Wort.
        // Die Unterzeile redet über dasselbe wie das Wort – wann diese Art zuletzt dran war (unter „BEINE“: „ZULETZT 18. DEZ.“, noch nie: „NOCH NIE
        // TRAINIERT“); ohne Vorschlag das letzte Training („ZULETZT GESTERN · CARDIO“). EINE Wann-Leiter (format.fmtWhen)
        const sug = suggestNextType(t);
        const eyebrow = sug ? (sug.reason === 'always' ? 'Wie immer' : 'Heute dran') : 'Training';
        const word = sug ? typeLabel(sug.type) : 'Los geht’s';
        let subText;
        if (sug) {
          const lastSame = lastOfType(sug.type, t);
          subText = lastSame ? `Zuletzt ${fmtWhen(lastSame, { ref: t })}` : 'Noch nie trainiert';
        } else {
          const last = lastTraining(t);
          subText = last ? `Zuletzt ${fmtWhen(last.date, { ref: t })}${last.type ? ' · ' + typeLabel(last.type) : ''}` : 'Noch kein Training';
        }
        // Vorschlag: die Maschinen der letzten Einheit dieser Art als Zeilen wie in Zustand B (statt Text-Chips in einer Scroll-Reihe, die schon bei zwei
        // Vorschlägen in die Randmaske lief) – kompakt nur zwei (home.css), damit „Maschine scannen“ über dem schwebenden Stapel bleibt
        let row = null;
        if (typeRowOpen) row = typeChips(null, sug && sug.reason !== 'always' ? sug.type : null);
        else if (sug && sug.machines && sug.machines.length) {
          row = el('div', { class: 'list home-rows home-suggest' }, sug.machines.slice(0, MAX_SUGGEST).map((s) => suggestRow(s, t)));
        }
        return el('div', { class: 'card hero home-train' },
          trainHead(t, { eyebrow, word, meta: subText }),
          row,
          footer);
      }
      // Zustand B – Tag markiert und/oder Sätze vorhanden. Eyebrow sagt, woher die Tagesart kommt („Automatisch erkannt“ / „Tag markiert“), die Info-Zeile
      // nennt nur, was die Zeilen darunter nicht zeigen: das Tagesvolumen nach der Kern-Regel (ui.dayMeta – „6.220 kg VOLUMEN“ wie im Tag-Sheet, ab 10 t in t;
      // nie in der Einheit der Wochenkachel), ohne Volumen „3 SÄTZE“ – die Sätze stehen je Maschine in den Zeilen
      const sum = daySummary(t);
      const groups = dayByMachine(t);
      const eyebrow = !type ? 'Heute' : day && day.typeSource === 'auto' ? 'Automatisch erkannt' : 'Tag markiert';
      return el('div', { class: 'card hero home-train' },
        trainHead(t, { eyebrow, word: type ? typeLabel(type) : 'Training', meta: sets.length ? dayMeta(sum) : 'Noch kein Satz' }),
        typeRowOpen ? typeChips(type) : null,
        groups.length ? el('div', { class: 'list home-rows' }, groups.slice(0, MAX_ROWS).map((g) => machineRow(g, t))) : null,
        groups.length > MAX_ROWS ? textLink(`Alle ${groups.length} anzeigen`, () => openDaySheet(t), { chevron: true, ink: true, className: 'home-rows-more' }) : null,
        footer);
    }

    // ----- 4: 2×2-Kacheln KALORIEN · PROTEIN · GEWICHT · WOCHE (Trainingsvolumen) – alle vier in derselben Fläche und mit demselben Aufbau (Referenz 2
    // DIARY): Label + Icon · Zahl · eine Versal-Unterzeile · Balken, die ganze Reihe in der 40-px-Kachelzahl. Der Trainings-Hero ist die einzige Negativ-
    // Fläche, ein erreichtes Ziel zeigen Limetten-Balken und die Glyphe in Limette-Tinte (kein zweiter ✓-Ring, Kern-Regel „Zustand = Balken + Tinte“),
    // „drüber“ ein voller neutraler Balken. Einheiten-Regel wie Vorschau und Referenz 2 („48 g / VON 160 G“, „OF 2 130 KCAL“): die Versal-Unterzeile eines
    // Ziels nennt die Einheit immer – KALORIEN „750 / VON 2.400 KCAL“ (die Zahl allein), PROTEIN „96 g / VON 160 G“ (die Zahl trägt sie zusätzlich, Platz
    // ist da); GEWICHT und WOCHE tragen sie an der Zahl („81,1 kg“ · „15,3 t“) und nennen Bezugswerte ohne zweite Einheit („ZIEL 78,0“, „VORWOCHE 10,7“),
    // Differenzen mit versaler Einheit in der Zeile („+200 KCAL ÜBER“, „−0,3 KG IN 7 TAGEN“, ui.subUnit) -----
    function statsGrid(t, wk) {
      const s = store.getSettings();
      const goals = s.goals && typeof s.goals === 'object' ? s.goals : null;
      const kcalGoal = goals ? Number(goals.kcal) || 0 : 0;
      const proteinGoal = goals ? Number(goals.protein) || 0 : 0;
      const sums = daySums(t);
      const tr = weightTrend();
      const ws = store.state.weights || [];
      const toGoals = () => navigate('/einstellungen');

      // KALORIEN: „2.045“ ohne Einheit an der Zahl, Unterzeile „VON 2.400 KCAL“ (ui.subValue, Einheit versal mit der Zeile) – so passt auch eine
      // vierstellige Zahl zweispaltig in 40 px (ui.statTile schätzt „2.045“ auf 2,65 em < 3,25) und die Reihe bleibt den ganzen Tag auf der Stufe der
      // Kachelzahl. Ohne Ziel fehlt die Unterzeile mit der Einheit: dann „2.045 kcal“ an der Zahl und long (die ganze Reihe 34 px, springt nicht beim ersten
      // Eintrag um). Zustand nach stats.goalState (EINE Regel mit Essen): erreicht (Limette-Balken + Flamme in Limette-Tinte) nur im Korridor 95–105 %;
      // darüber voller neutraler Balken und die Unterzeile „+200 KCAL ÜBER“ (ui.overSub, wie die Makros auf Essen) – Überessen wird nicht gelobt, aber auch
      // nicht rot. PROTEIN ist ein Mindestziel: erreicht ab 100 %, nie „drüber“. Zählt nach einem neuen Eintrag hoch (countTo), nur wenn sich der Wert geändert hat
      const kcalState = goalState(sums.kcal, kcalGoal, 'kcal');
      const proteinState = goalState(sums.protein, proteinGoal, 'protein');
      const kcalVal = el('span', null, fmtInt(sums.kcal));
      if (lastKcal !== null && lastKcal !== sums.kcal) countTo(kcalVal, sums.kcal, { from: lastKcal, format: (v) => fmtInt(v) });
      lastKcal = sums.kcal;

      // GEWICHT: Wert (immer eine Nachkommastelle) wie die anderen drei Kacheln: Icon · mit Zielgewicht der Weg vom Start zum Ziel als Balken
      // (Türkis, erreicht = Limette-Balken + Waage in Limette-Tinte; dieselbe Rechnung wie die ZIEL-Kachel auf Gewicht) und „ZIEL 78,0“, ohne Ziel das 7-Tage-Delta.
      // Der Verlauf selbst steht auf Gewicht (Tipp) – eine 52-px-Sparkline las sich hier nur als Fleck. Zählt nach dem Speichern hoch.
      const bg = bodyGoal();
      let kgVal = '–';
      let weightSub = 'Eintragen';
      if (tr.latest) {
        kgVal = el('span', null, fmtBodyNum(tr.latest.kg));
        if (lastKg !== null && lastKg !== tr.latest.kg) countTo(kgVal, tr.latest.kg, { from: lastKg, format: fmtBodyNum });
        weightSub = bg.target ? (bg.reached ? 'Ziel erreicht' : `Ziel ${fmtBodyNum(bg.target)}`)
          : tr.delta7 !== null ? deltaSub(tr.delta7, 'in 7 Tagen')
            : ws.length >= 2 ? deltaSub(tr.latest.kg - ws[0].kg, 'gesamt') : fmtWhen(tr.latest.date, { cap: true });   // ein Eintrag: „HEUTE“ / „VOR 3 TAGEN“
      }
      lastKg = tr.latest ? tr.latest.kg : null;

      // WOCHE: Trainingsvolumen der Woche bis heute; Balken gegen die Vorwoche (Türkis), übertroffen = Limette. Das Label nennt die Woche (die Info-Zeile des
      // Heros nennt das VOLUMEN des Tages – ein Wort, zwei Größen las sich wie dieselbe Zahl), Einheit + Hantel sagen, was gezählt wird. Beide Werte in
      // DERSELBEN Einheit (weekVolumes: ab 1 t in t); „VORWOCHE 10,7“ ist ein Bezugswert ohne zweite Einheit, ohne Vorwoche heißt die Unterzeile „VOLUMEN“.
      // Montag früh „0 t“ statt „0,0 t“ (wie „0 g“ daneben); ein erster leichter Satz in einer Tonnen-Woche zeigt „0,1 t“, nie „0,0 t“ trotz Training
      const { vol, prevVol, tons } = wk;
      const vp = vol > 0 ? fmtVolumeParts(tons ? Math.max(vol, 50) : vol, { tons }) : { value: '0', unit: tons ? 't' : 'kg' };
      const pp = fmtVolumeParts(tons && prevVol > 0 ? Math.max(prevVol, 50) : prevVol, { tons });

      const reached = {
        kcal: kcalState === 'reached',
        protein: proteinState === 'reached',
        kg: !!(tr.latest && bg.reached),
        vol: prevVol > 0 && vol >= prevVol,
      };
      // Zustand = Limette-Balken + Glyphe in Limette-Tinte (Kern); den MOMENT des Erreichens zeigt die Glyphe mit EINEM Pop (.pop aus app.css), der wie der
      // Wochenring POP_MS über direkt folgende Renderläufe hält (ein Eintrag = mehrere Store-Events). Ein ✓-Ring des Kerns (nur ohne Glyphe)
      // poppt ebenso nur beim Erreichen, nicht bei jedem Neuaufbau. Erstes Rendern: schon erreichte Ziele nicht „feiern“.
      const was = prevReached || reached;
      prevReached = reached;
      const now = Date.now();
      const moment = (tile, key) => {
        if (reached[key] && !was[key]) tilePopUntil[key] = now + POP_MS;
        const fresh = reached[key] && now < (tilePopUntil[key] || 0);
        const glyph = tile.querySelector('.stat-icon.is-reached');
        if (glyph) glyph.classList.toggle('pop', fresh);   // ui.statTile gibt jeder erreichten Glyphe .pop mit – hier poppt sie nur im Moment des Erreichens
        const check = tile.querySelector('.stat-check');
        if (check && !fresh) check.style.animation = 'none';
        return tile;
      };

      const hasKcalGoal = kcalGoal > 0;
      const kcalSub = !hasKcalGoal ? 'Ziel festlegen'
        : kcalState === 'over' ? overSub(sums.kcal - kcalGoal, 'kcal')                    // „+145 KCAL ÜBER“
          : subValue(fmtInt(kcalGoal), 'kcal', null, { head: 'Von' });                    // „VON 2.400 KCAL“
      const kcalTile = moment(statTile({
        label: 'Kalorien', value: kcalVal, unit: hasKcalGoal ? null : 'kcal', long: hasKcalGoal ? null : true, icon: 'fire', sub: kcalSub,
        progress: hasKcalGoal ? sums.kcal / kcalGoal : null, state: kcalState, onClick: hasKcalGoal ? () => navigate('/essen') : toGoals,
      }), 'kcal');
      const proteinTile = moment(statTile({
        label: 'Protein', value: fmtMacroNum(sums.protein), unit: 'g', icon: 'bowl',
        sub: proteinGoal ? subValue(fmtInt(proteinGoal), 'g', null, { head: 'Von' }) : 'Ziel festlegen',   // „96 g · VON 160 G“ (Einheit versal mit der Zeile, wie „VON 2.400 KCAL“ daneben)
        progress: proteinGoal ? sums.protein / proteinGoal : null, state: proteinState, onClick: proteinGoal ? () => navigate('/essen') : toGoals,
      }), 'protein');
      const weightTile = moment(statTile({
        label: 'Gewicht', value: kgVal, unit: tr.latest ? 'kg' : null, sub: weightSub, icon: 'scale',
        progress: tr.latest ? bg.progress : null, reached: reached.kg, onClick: () => navigate('/gewicht'),
      }), 'kg');
      const volTile = moment(statTile({
        label: 'Woche', value: vp.value, unit: vp.unit, icon: 'dumbbell', sub: prevVol > 0 ? `Vorwoche ${pp.value}` : 'Volumen',
        progress: prevVol > 0 ? vol / prevVol : null, reached: reached.vol, onClick: () => navigate('/kalender'),
      }), 'vol');
      volTile.setAttribute('aria-label', `Volumen diese Woche ${vp.value} ${vp.unit}${prevVol > 0 ? `, Vorwoche ${pp.value} ${pp.unit}` : ''} – Kalender öffnen`);
      return el('div', { class: 'stat-grid home-stats' }, kcalTile, proteinTile, weightTile, volTile);
    }

    // ----- 5: Essen (Titel → Essen-Tab; rechts der Tagesrest „1.245 kcal übrig“ wie auf Essen – nur ein OFFENER Rest (stats.goalState 'open'): bei 0 kcal
    // wäre er das Ziel der Kachel noch einmal, im Korridor 95–105 % und darüber spricht die Kachel KALORIEN selbst (✓ bzw. „+200 kcal ÜBER“).
    // Aufbau wie der Trainings-Hero: Inhalt oben, Aktionen unten – der zuletzt gegessene Eintrag als Zeile im Aufbau der Essen-Liste (Foto bzw. Glyphe 44 ·
    // Name in bis zu zwei Zeilen wie auf Essen · „Zuletzt · ≈ 445 kcal“ · neutraler Plus-Ring; die ganze Zeile trägt mit 1 Tipp ein, Rückgängig im
    // Toast), darunter Foto · Barcode als zwei gleich breite neutrale Zweitknöpfe (Türkis trägt auf Heute nur „Maschine scannen“). Gegessene kcal/Protein
    // stehen in den Kacheln, KH/Fett und alle weiteren Zuletzt-Einträge auf Essen -----
    function foodCard(t) {
      const recent = recentFoods(1)[0] || null;
      const goals = store.getSettings().goals;
      const kcalGoal = goals && typeof goals === 'object' ? Number(goals.kcal) || 0 : 0;
      const eaten = daySums(t).kcal;
      const rest = kcalGoal > 0 && eaten > 0 && goalState(eaten, kcalGoal, 'kcal') === 'open'   // 'open' = unter 95 % → der Rest ist > 0
        ? el('span', { class: 'tnum home-food-rest' }, `${fmtInt(kcalGoal - eaten)} kcal übrig`) : null;   // Caption-Stil aus .card-title-right
      return el('div', { class: 'card tight home-food' },
        cardTitle('Essen', [rest, titleChevron()], { onClick: () => navigate('/essen') }),   // tippbar (role=button, Enter/Leertaste) aus ui.cardTitle
        recent ? recentRow(recent, t) : null,
        el('div', { class: 'home-food-actions' },
          button('Foto', { kind: 'secondary', size: 'sm', icon: 'camera', className: 'home-food-btn', onClick: () => navigate('/scan/essen') }),
          button('Barcode', { kind: 'secondary', size: 'sm', icon: 'barcode', className: 'home-food-btn', onClick: () => navigate('/scan/barcode') })));
    }
    /** Zuletzt-Zeile im Aufbau der Essen-Liste (food.js entryRow: ui.listRow, Bild 44 = Foto der Mahlzeit bzw. Produktbild, sonst und nach einem Ladefehler
     *  die Glyphe der Lebensmittelgruppe, amountSheet.foodGlyph) · voller Name in bis zu zwei Zeilen wie in der Essen-Liste (home.css; vorher kappte die
     *  Ellipse ihn mitten im Wort: „Vollkornbrot mit Hütten…“) · „Zuletzt · 120 g“ bzw. „Zuletzt · ≈ 445 kcal“ (format.recentLabel – derselbe Zusatz wie die
     *  Zuletzt-Chips auf Essen) · neutraler Plus-Ring wie in den Maschinenzeilen. Die ganze Zeile trägt den Eintrag mit 1 Tipp noch einmal ein (Rückgängig im Toast). */
    function recentRow(recent, t) {
      const rl = recentLabel(recent);
      const fullName = String(recent.name || '').replace(/\s+/g, ' ').trim() || 'Eintrag';
      const glyph = () => foodGlyph(recent);
      const src = recent.photoThumb || (recent.food && recent.food.imageUrl) || null;
      const row = listRow({
        thumb: src ? foodImage(src, 'thumb food-thumb-44', null, 44, glyph) : glyph(),
        title: fullName,
        meta: `Zuletzt · ${rl.sub}`,
        right: el('span', { class: 'icon-ring home-row-plus', 'aria-hidden': 'true' }, icon('plus', { size: 16 })),
        onClick: () => addRecent(recent, t),
        chevron: false,
        className: 'home-recent',
      });
      const inner = row.querySelector('.row-inner');
      if (inner) inner.setAttribute('aria-label', `${fullName} · ${rl.sub} noch einmal eintragen`);
      return el('div', { class: 'list' }, row);
    }

    // ----- 6: Gewicht – erste Zeile der Hinweis-Gruppe (hintGroup), nur solange heute nichts eingetragen ist: Waage · „Schon gewogen?“ / „Zuletzt gestern“
    // · „Wie zuletzt“ (übernimmt den letzten Wert – er steht schon in der Kachel GEWICHT, hier keine zweite Zahl). Tipp auf die Zeile → Sheet mit großem
    // Stepper und „Speichern“. Danach bestätigt die Zeile 5 s „✓ Gespeichert · +0,3 kg seit gestern · Rückgängig“ (kein Toast, Spec §5.3), während die
    // Kachel hochzählt, und klappt dann weich zu (collapseWeight). „Wie zuletzt“ und „Rückgängig“ sind EINE graue Pille in EINER Breite an derselben Stelle
    // (weightEntry.weightAction, dieselbe wie auf Gewicht) – die Zeile bleibt beim Wechsel ruhig -----
    function weightRow(t) {
      const e = store.weightOn(t);
      const done = weightDone && weightDone.date === t && e ? weightDone : null;
      if (e && !done) return null;
      if (done) {
        const pop = done.fresh; done.fresh = false;   // Haken poppt einmal, nicht bei jedem Neuaufbau in den 5 s
        const undoBtn = weightAction('Rückgängig', { className: 'home-weight-act', onClick: undoWeight });
        undoBtn.setAttribute('aria-label', `Rückgängig: ${fmtBodyKg(e.kg)} entfernen`);
        return el('div', { class: 'home-hint-row home-weight is-done', role: 'status' },
          // Neutraler Ring, Haken in Tinte (.home-saved-check, home.css): Speichern ist eine Bestätigung wie ein Toast, kein Erfolg – Limette-Haken tragen
          // die „Weiter!“-Pille und erreichte Ziele (ein Erfolgssignal je Moment)
          el('div', { class: 'home-hint-main' },
            iconRing('check', { size: HINT_RING, kind: 'neutral', className: 'home-saved-check' + (pop ? ' pop' : '') }),
            hintText('Gespeichert', el('span', { class: 'insight-sub tnum' }, weightDeltaText(e.kg, t)))),
          undoBtn);
      }
      const ref = weightReference(t);
      const open = el('button', {
        class: 'home-hint-main home-weight-open', type: 'button', onClick: () => openWeightSheet(t),
        'aria-label': ref ? `Schon gewogen? Zuletzt ${fmtWhen(ref.date)} ${fmtBodyKg(ref.kg)} – Gewicht eintragen` : 'Gewicht eintragen',   // beginnt mit dem sichtbaren Text
      },
        iconRing('scale', { size: HINT_RING }),
        hintText(ref ? 'Schon gewogen?' : 'Gewicht eintragen',   // kurz: steht neben „Wie zuletzt“ einzeilig (375 px)
          el('span', { class: 'insight-sub' }, ref ? `Zuletzt ${fmtWhen(ref.date)}` : 'Ab 2 Einträgen siehst du deinen Trend')),
        ref ? null : icon('chevronRight', { size: 18, className: 'insight-chev' }));
      let same = null;
      if (ref) {
        same = weightAction('Wie zuletzt', { className: 'home-weight-act', onClick: () => confirmWeight(t, ref.kg) });
        same.setAttribute('aria-label', `Wie zuletzt: ${fmtBodyKg(ref.kg)} eintragen`);
      }
      return el('div', { class: 'home-hint-row home-weight' }, open, same);
    }
    /** Sheet „Gewicht eintragen“: großer Stepper (weightEntry manual, Vorlage = letzter Wert) + live „+0,3 kg seit gestern“; „Speichern“ schließt erst das
     *  Sheet und schreibt dann – so sieht man Kachel-Hochzählen und Haken der Zeile, statt dass sie hinter dem Sheet ablaufen */
    function openWeightSheet(t) {
      if (weightSheet) return;   // Doppeltipp: kein zweites Sheet
      const input = weightEntry({ date: t, manual: true });
      weightSheet = openSheet({
        title: 'Gewicht eintragen',
        content: input.el,
        footer: button('Speichern', { kind: 'primary', full: true, onClick: () => { const kg = input.value(); weightSheet.close(); confirmWeight(t, kg); } }),
        onClose: () => { input.destroy(); weightSheet = null; },
      });
    }
    /** Speichern mit Bestätigung in der Zeile: weightDone steht VOR dem Store-Event – der Neuaufbau währenddessen zeigt schon „Gespeichert“ */
    function confirmWeight(t, kg) {
      if (weightDone) clearTimeout(weightDone.timer);
      weightDone = { date: t, revert: null, timer: null, fresh: true };
      const res = saveWeight(t, kg);
      if (!res) { weightDone = null; return; }   // ungültig/unverändert → kein Store-Event, die Zeile bleibt wie sie ist
      weightDone.revert = res.revert;
      const mine = weightDone;
      weightDone.timer = setTimeout(() => { if (weightDone !== mine) return; weightDone = null; collapseWeight(); }, WEIGHT_UNDO_MS);
    }
    function undoWeight() {
      const d = weightDone;
      if (!d) return;
      clearTimeout(d.timer);
      weightDone = null;
      if (d.revert) d.revert();   // Store-Event → Neuaufbau: die Frage-Zeile ist wieder da
    }
    /** Bestätigung abgelaufen → die Zeile in --dur-slow zuklappen (Höhe + Polster → 0, die Haarlinie der nächsten Zeile blendet mit aus, home.css), dann neu
     *  rendern. Ist sie die einzige Zeile der Gruppe, klappt die ganze Karte samt Abschnittsabstand davor zu (sonst bliebe kurz eine leere 8-px-Karte
     *  stehen). Reduzierte Bewegung → sofort */
    function collapseWeight() {
      if (disposed) return;
      const row = root.querySelector('.home-weight');
      const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!row || reduce || typeof row.animate !== 'function' || !store.weightOn(today())) { render(); return; }   // wieder leer → Frage-Zeile bleibt
      const group = row.parentNode;
      const alone = !!group && group.children.length === 1;
      const box = alone ? group : row;
      const cs = getComputedStyle(box);
      const gap = alone ? parseFloat(getComputedStyle(group.parentNode).rowGap) || 0 : 0;   // .page-Lücke vor der Karte fällt mit ihr weg
      const h0 = box.offsetHeight;   // vor .is-leaving messen (hebt die Mindesthöhe 56 der Zeile auf)
      box.classList.add('is-leaving');
      const anim = box.animate([
        { height: h0 + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: cs.marginTop || '0px', opacity: 1 },
        { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: (alone ? -gap : 0) + 'px', opacity: 0 },
      ], { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });   // = --dur-slow / --ease
      anim.onfinish = () => { if (!disposed) render(); };
    }

    // ----- 7: Hinweise (Install mit 7-Tage-Wiedervorlage · Ziele · KI, je einmal abweisbar) – Zeilen der Hinweis-Gruppe unter der Gewicht-Zeile, Details im
    // Sheet bzw. in den Einstellungen -----
    function hintRows({ hasData, installFirst }) {
      const s = store.getSettings();
      const dis = s.dismissed || {};
      const out = [];
      if (!installFirst && hasData && installDue()) {
        // Nur mit vorhandenen Daten sichtbar → das Sheet erklärt die Übernahme per Export/Import (Safari und App haben getrennte Speicher)
        out.push(hintRow('install', 'plusSquare', 'Als App installieren', { label: 'So geht’s', onClick: () => openInstallSheet({ hasData }) }));   // Symbol wie Profil-Zeile + Install-Schritt 2 („Zum Home-Bildschirm“)
      }
      if (!dis.goals && !s.goals) {
        out.push(hintRow('goals', 'target', 'Kalorien- und Proteinziel', { label: 'Festlegen', onClick: () => navigate('/einstellungen') }));
      }
      if (!dis.ai && !aiStatus().configured) {
        out.push(hintRow('ai', 'sparkle', 'Fotos automatisch erkennen', { label: 'KI einrichten', onClick: () => navigate('/einstellungen') }));
      }
      return out;
    }

    // ----- Seite -----
    function render() {
      const y = window.scrollY;
      const t = today();
      renderedDay = t;
      const st = store.state;
      const hasData = !!(st.sets.length || st.machines.length || st.foodEntries.length || st.weights.length || st.workoutDays.length);
      const installFirst = !hasData && installDue();
      const heroIds = new Set(dayByMachine(t).slice(0, MAX_ROWS).map((g) => g.machineId));   // Maschinenzeilen im Hero (Zustand B)
      const wk = weekVolumes(t);   // Woche + Vorwoche in EINER Einheit für die Kachel WOCHE
      const insight = insightCard(t, heroIds);
      const streak = streakText(weekStreak());   // „2 Wochen in Folge“ ab 2 Wochen, sonst null (Wortlaut aus dem Kern wie Kalender)
      const sub = el('span', { class: 'home-header-sub' },
        el('span', { class: 'tnum' }, fmtDay(t)),                                   // „DO, 24. DEZ.“ (Versalien per .header-sub)
        streak ? el('span', { class: 'pill accent' }, streak) : null);              // Serie = erreicht = Limette; an jedem Tag gleich (keine Zielkarte mehr)
      const gear = iconButton('user', { label: 'Profil', onClick: () => navigate('/einstellungen') });   // Profil-Knopf wie auf Essen (Kern: Icon „user“)
      const pg = page(
        header({ title: 'Heute', subtitle: sub, right: gear, large: true }),
        installFirst ? installCard() : null,
        weekBlock(t),
        insight,
        trainingCard(t),
        statsGrid(t, wk),
        foodCard(t),
        hintGroup([weightRow(t), ...hintRows({ hasData, installFirst })]),   // EINE leise Karte unter der Essen-Karte; ohne Zeile keine
      );
      glow(pg, 'cta', { x: '-90px', y: '-120px' });
      clear(root);
      root.append(pg);
      window.scrollTo(0, y);
    }

    render();
    const off = store.onStores(['sets', 'machines', 'workoutDays', 'foodEntries', 'foods', 'weights', 'settings'], () => render());
    const offVisible = onVisible(() => render());
    const tick = setInterval(() => { if (today() !== renderedDay) render(); }, 60000); // Datumswechsel bei offener App

    return () => {
      disposed = true;
      off();
      offVisible();
      clearInterval(tick);
      if (weightDone) clearTimeout(weightDone.timer);   // Eintrag bleibt; Rückgängig gibt es danach im Verlauf (Gewicht)
      weightDone = null;
    };
  },
};
