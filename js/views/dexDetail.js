// GymDex – Maschinen-Detail (Redesign-Spec §3.3): Kopf nur „‹ Herkunft“ (meist „‹ Dex“) + „···“ (der Name steht einmal groß unter dem Foto; beim Scrollen
// blendet oben die kompakte Leiste „‹ Dex · Name“ ein wie auf den Tab-Screens), Hero-Foto 4:3 mit Kamera-Knopf (Foto ändern), Name 34/900 als Seitentitel
// (Inline-Umbenennen) + Tags, Level-Karte (Limetten-Verlauf, Ring, EINE Fortschrittszeile), 2×2 Stat-Kacheln direkt auf der Seite (REKORD · E1RM · TRAININGS ·
// BESTES VOLUMEN – die Rekorde stehen NUR hier, keine zweite Liste), Verlaufs-Chart mit Kern-Kopf „LETZTE 7 TRAININGS · kg“ + Trend-Pille (runde Achse mit
// drei beschrifteten Rasterlinien, Fläche, Rekord-Punkte Limette), Trainings-Verlauf (ein Block je Training, Sätze als Pillen, Rekorde mit der Marke „PR“,
// der aktuelle Rekord gefüllt – wie im Satz-Sheet → ändern/löschen),
// .float-cta „Satz loggen“ (einzige Aktion), ···-Menü (Umbenennen · Foto ändern · Muskeln & Kategorie · Schrittweite · Zusammenführen · Löschen).
// Formate aus dem Kern: „wann“ = format.fmtWhen, Minuten = fmtMinutes („30 min“), Volumen = fmtVolumeParts, „≈“ = APPROX, „…“ = ELLIPSIS.
import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, page, header, compactBar, card, cardTitle, caption, button, iconButton, icon, iconRing, openSheet, confirmDialog, toast, haptic, stepper, stepperTiles, chips, segmented, statTile, ring, settingRow, svgLine, chartHead, subUnit } from '../core/ui.js';
import { machineStats, sessionMinutes } from '../core/stats.js';
import { levelEta } from '../core/insights.js';
import { deleteSet, restoreSet, updateSet, deleteMachine, restoreMachine, mergeMachines, findMachineByName, createMachine, syncDayType } from '../core/workout.js';
import { MUSCLES, CATEGORIES, LIMITS, nameNorm, typeLabel } from '../core/constants.js';
import { today, fmtDay, fmtDayTitle, diffDays } from '../core/dates.js';
import { fmtSet, fmtKg, fmtInt, fmtVolume, fmtVolumeParts, fmtNum, fmtPct, fmtWhen, fmtMinutes, VOLUME_T_FROM, APPROX, ELLIPSIS } from '../core/format.js';
import { fileToDataURL } from '../core/img.js';
import { captureAll } from '../core/camera.js';
import { openSetSheet } from '../components/setSheet.js';
import { openMachinePicker } from '../components/machinePicker.js';

const STEP_OPTIONS = [1, 2.5, 5];
const METRICS = [{ id: 'weight', label: 'Gewicht' }, { id: 'e1rm', label: 'e1RM' }, { id: 'volume', label: 'Volumen' }];
const CARDIO_METRICS = [{ id: 'weight', label: 'Stufe' }, { id: 'minutes', label: 'Minuten' }];   // Cardio (should): weight = Stufe, reps = Minuten
const BODY_METRICS = [{ id: 'reps', label: 'Wdh.' }];   // nur Körpergewicht: Gewicht, e1RM und Volumen wären eine Nulllinie
const CHART_SESSIONS = 12;   // letzte 12 Trainings im Chart
const CHART_H = 150;         // Chart-Höhe (viewBox 320 × 150) wie der Gewichts-Verlauf – zwei Achsenabschnitte statt eines gestauchten Streifens
const HISTORY_PREVIEW = 5;   // Trainings im Verlauf, bevor „Alle anzeigen“ nötig ist
const PR_DAYS = 2;           // „erreicht“ der Rekord-Kacheln (Pokal Limette, ✓-Ring bei BESTES VOLUMEN/HÖCHSTE STUFE) wie das PR-Tag im Dex: im letzten Training, ≤ 2 Tage alt
const ETA_MAX = 10;          // Prognose „noch ≈ 5 Trainings“ nur bis 10 Trainings – weiter weg ist sie Rauschen

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
/** Absolutes Kurzdatum „22. Dez.“ (anderes Jahr „22. Dez. 2025“) – nur wo ein Bezugswort davorsteht („seit 11. Nov.“, „auf 22. Dez.“: „seit vor 3 Tagen“
 *  ginge nicht); jede „wann“-Angabe läuft über format.fmtWhen */
const shortDay = (d) => (d ? fmtDay(d, { weekday: false }) : null);
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && s <= today();
const isCardio = (mm) => !!mm && mm.category === 'Cardio';
/** Frisch = am Datum des letzten Trainings und höchstens PR_DAYS alt (gleiche Regel wie das PR-Tag der Dex-Karte) */
const isFresh = (st, date) => !!date && date === st.lastDate && diffDays(date, today()) <= PR_DAYS;
// Satz-Texte: Kraft = format.fmtSet (der EINE Satz-Formatierer), nur Cardio (Stufe/Minuten) und die Körpergewicht-Pille weichen ab. Stufe 0 ist ein Leerwert und entfällt.
/** lang (aria-label, Toasts): „65 kg × 8“ · „Körpergewicht × 12“ · Cardio „Stufe 8 · 30 min“ */
function setLong(mm, w, r) {
  if (isCardio(mm)) return [Number(w) > 0 ? `Stufe ${fmtNum(w, 0)}` : null, fmtMinutes(r)].filter(Boolean).join(' · ');
  return fmtSet(w, r, true);
}
/** Pille im Verlauf: „65 × 8“ (kg steht im Kopf) · Körpergewicht „12 Wdh.“ · Cardio „St. 8 · 30 min“ */
function setShort(mm, w, r) {
  if (isCardio(mm)) return [Number(w) > 0 ? `St. ${fmtNum(w, 0)}` : null, fmtMinutes(r)].filter(Boolean).join(' · ');
  return Number(w) > 0 ? fmtSet(w, r) : `${fmtInt(r)} Wdh.`;
}
/** Toast-Eyebrow „GEÄNDERT · Rudern sitzend“: App-Text in Versalien (.label), der Maschinenname (Nutzertext) in .no-caps – Aufbau wie setFeedback.eyebrowFor
 *  (dort kein Vertrags-Export laut DEV.md, darum hier als Einzeiler). Bei sichtbarer Pausen-Pille wird das Segment vor „ · “ ihr Titel (ui.setToastRouter). */
const eyebrowOf = (prefix, name) => el('span', null, `${prefix} · `, el('span', { class: 'no-caps' }, name || 'Maschine'));
/** „vorher …“ im Änderungs-Toast: nur der geänderte Wert – Gewicht „65 kg“ (0 → „Körpergewicht“) · Wdh. „7 Wdh.“ · Cardio „Stufe 6“ (0 → „ohne Stufe“) / „25 min“;
 *  beide geändert → der ganze Satz (setLong). mm = Maschine VOR der Änderung, b = Satz vorher, w/r = neue Werte. */
function prevValue(mm, b, w, r) {
  const bw = Number(b.weight) || 0, br = Number(b.reps) || 0;
  const wChanged = w !== bw, rChanged = r !== br;
  if (wChanged && rChanged) return setLong(mm, bw, br);
  if (isCardio(mm)) return wChanged ? (bw > 0 ? `Stufe ${fmtNum(bw, 0)}` : 'ohne Stufe') : fmtMinutes(br);
  return wChanged ? (bw > 0 ? fmtKg(bw) : 'Körpergewicht') : `${fmtInt(br)} Wdh.`;
}
/** Unsichtbares Datumsfeld über einer Zeile: Touch öffnet den System-Picker selbst, mit Maus/Trackpad hilft showPicker() (wie weight.js) */
function openPicker(e) {
  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  const input = e.currentTarget;
  if (!fine || !input || typeof input.showPicker !== 'function') return;
  try { input.showPicker(); } catch { /* egal: Fokus bleibt, Tastatur geht */ }
}
/** Seitentitel: sehr lange Namen (≥ 20 Zeichen) oder lange Komposita (ein Wort ≥ 15, „Beinstreckmaschine“) eine Stufe kleiner (.long, 28 statt 34);
 *  Komposita trennen per Silbentrennung (.compound, lang="de") statt mitten im Wort – dieselbe Regel wie die Dex-Karten (dex.js nameClass) */
function nameClass(n) {
  const s = String(n || '');
  const longest = Math.max(0, ...s.split(/\s+/).map((w) => w.length));
  return (s.length >= 20 || longest >= 15 ? ' long' : '') + (longest >= 15 ? ' compound' : '');
}

// ---------- Chart: Reihen und runde Achse ----------
/** Chart-Reihen der Maschine: Kraft Gewicht · e1RM · Volumen; nur Körpergewicht (kein Satz mit Gewicht) die besten Wdh. je Training; Cardio Stufe · Minuten,
 *  ohne jede Stufe (Laufband) nur Minuten. Bei EINER Reihe entfällt der Umschalter. */
function metricsFor(mm, st) {
  const weighted = !!st.bestSet && Number(st.bestSet.weight) > 0;
  if (isCardio(mm)) return weighted ? CARDIO_METRICS : CARDIO_METRICS.filter((x) => x.id === 'minutes');
  return st.totalSets && !weighted ? BODY_METRICS : METRICS;
}
const bestReps = (se) => Math.max(0, ...se.sets.map((s) => Number(s.reps) || 0));
/**
 * Eine Chart-Reihe: val = Wert je Training · num = Achsenbeschriftung OHNE Einheit (sie steht einmal im Chart-Kopf, wie im Gewichts-Verlauf) · full = Blase und
 * Antippen MIT Einheit („72,5 kg“) · unit = Einheit für den Kopf (kg/t/min als .no-caps-Knoten, App-Wörter in Versalien) · step = kleinster Achsenschritt
 * (kg, Stufe und Wdh. ganzzahlig, Volumen in 100ern bzw. ganzen t, Minuten in 5ern). Volumen in EINER Einheit für die ganze Reihe (ab 10 t alles in t) –
 * fmtVolume wählt sie je Wert, Achse und Blase mischten sonst „8.500 kg“ und „11,2 t“.
 */
function metricDef(id, mm, series) {
  if (id === 'e1rm') return { val: (se) => se.bestE1RM, num: fmtInt, full: (v) => `${fmtInt(v)} kg`, unit: subUnit('kg'), step: 1 };
  if (id === 'volume') {
    const tons = Math.round(Math.max(0, ...series.map((se) => se.volume))) >= VOLUME_T_FROM;
    return { val: (se) => se.volume, num: tons ? (v) => fmtNum(v / 1000, 1) : fmtInt, full: (v) => fmtVolume(v, { tons }), unit: subUnit(tons ? 't' : 'kg'), step: tons ? 1000 : 100 };
  }
  if (id === 'minutes') return { val: sessionMinutes, num: fmtInt, full: fmtMinutes, unit: subUnit('min'), step: 5 };
  if (id === 'reps') return { val: bestReps, num: fmtInt, full: (v) => `${fmtInt(v)} Wdh.`, unit: 'Wdh.', step: 1 };
  if (isCardio(mm)) return { val: (se) => se.bestWeight, num: (v) => fmtNum(v, 0), full: (v) => `Stufe ${fmtNum(v, 0)}`, unit: 'Stufe', step: 1 };
  return { val: (se) => se.bestWeight, num: (v) => fmtNum(v, 1), full: fmtKg, unit: subUnit('kg'), step: 1 };
}
/**
 * Runde Achse wie im Gewichts-Verlauf und in Apple Health: Grund-, Mittel- und Oberlinie auf Vielfachen eines runden Schritts (1 · 2 · 5 × 10ⁿ, ≈ ein Sechstel
 * der Spanne, mindestens minStep), Grundlinie ≤ Tiefstwert (nie unter 0), Oberlinie ≥ Höchstwert – „50 · 65 · 80“ statt eines einzelnen „50 kg“.
 * Der Endwert steht in der Blase („80 kg“) und nie zusätzlich als Achsenzahl („80“ – kein Wert doppelt, und die Blase säße auf der Oberlinie): Grund- und
 * Oberlinie weichen ihm aus, auf der Mittellinie entfällt nur deren Beschriftung (showMid). Unter den gültigen Lagen (Grundlinie bis zwei Schritte tiefer, Hälfte bis einen
 * Schritt größer) gewinnt die engste – die Kurve füllt die Fläche –, bei Gleichstand die mit beschrifteter Mitte, dann die rundere („88 · 92 · 96“ statt
 * „89 · 93 · 97“), dann die höhere Grundlinie. Verglichen wird die Beschriftung (num): „95“ ist auch 94,8.
 */
function niceAxis(values, num, minStep = 1) {
  const min = Math.min(...values), max = Math.max(...values), last = values[values.length - 1];
  const raw = Math.max((max - min) / 6, minStep);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((f) => f * pow).find((x) => x >= raw * (1 - 1e-9));
  const same = (v) => num(v) === num(last);
  const round = (v) => (v % (10 * step) === 0 ? 3 : v % (5 * step) === 0 ? 2 : v % (2 * step) === 0 ? 1 : 0);
  const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };   // Stelle für Stelle, kleiner = besser
  const lo0 = Math.max(0, Math.floor(min / step + 1e-9) * step);
  let best = null;
  for (let k = 0; k < 3 && lo0 - k * step >= 0; k++) {
    const lo = lo0 - k * step;
    if (lo > 0 && same(lo)) continue;   // Endwert auf der Grundlinie (bei 0 unvermeidlich)
    const h0 = Math.max(step, Math.ceil((max - lo) / (2 * step) - 1e-9) * step);
    const half = same(lo + 2 * h0) ? h0 + step : h0;   // Endwert auf der Oberlinie → eine Stufe höher
    const c = { lo, hi: lo + 2 * half, mid: lo + half, showMid: !same(lo + half) };
    const score = [c.hi - c.lo, c.showMid ? 0 : 1, -(round(c.lo) + round(c.mid) + round(c.hi))];
    if (!best || cmp(score, best.score) < 0) best = { ...c, score };
  }
  return best ? { lo: best.lo, hi: best.hi, mid: best.mid, showMid: best.showMid } : { lo: lo0, hi: lo0 + 2 * step, mid: lo0 + step, showMid: true };
}

export default {
  name: 'dexDetail',
  title: 'Maschine',
  render(root, params) {
    const id = params && params[0];
    if (!id || !store.machine(id)) { router.navigate('/dex', { replace: true }); return undefined; }

    let leaving = false;        // wir verlassen den Screen selbst (Löschen/Zusammenführen) → kein Auto-Redirect
    let metric = 'weight';      // Chart-Reihe (bleibt über Re-Renders erhalten)
    let historyAll = false;     // Historie komplett ausgeklappt?
    let lastLevel = null;       // Level beim letzten Aufbau → Aufstieg erkennen (Zahl „pop“ + Haptik, Spec §5.3)
    const popped = new Set();   // Rekord-Kacheln, deren „erreicht“-Pop schon lief (Kachel + Rekord) → der Neuaufbau ploppt denselben Rekord nicht erneut
    let nameWrap = null, nameBtn = null;
    let navBar = null;          // kompakte Kopfleiste (ui.compactBar → { el, disconnect }; je Aufbau neu, beim Verlassen getrennt)
    let navShown = false;       // Leiste gerade sichtbar → der Neuaufbau (Store-Änderung beim Scrollen) übernimmt sie ohne Aufblenden

    const pageEl = page();
    pageEl.classList.add('dex-detail', 'has-float-cta');   // has-float-cta (app.css): Platz unten für die .float-cta + Boden-Verlauf
    root.append(pageEl);

    const m = () => store.machine(id);
    const stepKgOf = (mm) => Number(mm && mm.stepKg) || Number(store.getSettings().stepKg) || 2.5;
    const redraw = () => { const y = window.scrollY; draw(); window.scrollTo(0, y); };

    // ---------- Aufbau ----------
    function draw() {
      const mm = m(); if (!mm) return;
      const st = machineStats(id);
      const lv = st.level;
      const hasSets = st.totalSets > 0;
      const best = st.bestSet;

      const cardio = isCardio(mm);
      const levelUp = lastLevel !== null && lv.level > lastLevel;   // Level-Aufstieg seit dem letzten Aufbau
      lastLevel = lv.level;
      if (levelUp) haptic();

      // Kopf: „‹ Dex“ + „···“ (SPEC §4.1). Der Maschinenname bleibt als h1 für Screenreader im Kopf, sichtbar steht er nur einmal als .dex-name.
      // Zurück nennt wie ein iOS-Push die Herkunft (router.prevTitle): „‹ Heute“ aus einer Heute-Zeile, „‹ Kalender“ aus dem Tag-Sheet – router.back führt genau
      // dorthin; ohne Herkunft (Direkteinstieg, nach dem Zusammenführen) „‹ Dex“ (Fallback-Route)
      const backLabel = router.prevTitle({ fallback: 'Dex', titles: { einstellungen: 'Profil' } });
      const hdr = header({
        title: mm.name, back: backLabel, onBack: () => router.back('/dex'), large: false,
        right: iconButton('more', { label: 'Mehr', onClick: openMenu }),
      });
      const hdrTitle = hdr.querySelector('.header-title');
      if (hdrTitle) hdrTitle.classList.add('sr-only');
      // Hero: Foto 4:3 mit Kamera-Knopf unten rechts (Foto ändern – steht zusätzlich im ···-Menü); ohne Foto ist die ganze Fläche der Knopf „Foto hinzufügen“
      const hero = mm.photo
        ? el('div', { class: 'dex-hero' },
          el('img', { class: 'photo-hero', src: mm.photo, alt: '', decoding: 'async' }),
          iconButton('camera', { label: 'Foto ändern', className: 'translucent dex-hero-btn', size: 18, onClick: () => changePhoto() }))
        : el('button', { class: 'dex-hero-placeholder', type: 'button', onClick: () => changePhoto() },
          iconRing('camera', { size: 48, kind: 'cta' }), el('span', null, 'Foto hinzufügen'));

      // Titel: Name 34/900 als Seitentitel (lange Namen 28, nameClass; Tipp → umbenennen, Stift 18 im Verhältnis zur Schrift) + Tags (Muskeln, Kategorie;
      // Tipp → Sheet zum Ändern). Abstände und Trefferflächen: css/dex.css (.dex-title)
      nameBtn = el('button', { class: 'dex-name' + nameClass(mm.name), type: 'button', title: 'Umbenennen', 'aria-label': `${mm.name} – umbenennen`, onClick: () => startRename() },
        el('span', null, mm.name), icon('edit', { size: 18 }));
      nameWrap = el('div', { class: 'dex-name-wrap' }, nameBtn);
      // Zwei Gruppen wie Referenz 1 („Cardio“-Umriss neben gefüllten Elementen): Muskeln gefüllt (.dex-tags-mus, 6 px Lücke), dahinter 10 px die Kategorie als
      // reiner Umriss – bricht die Reihe um, beginnt die Kategorie bündig an der Textkante (kein Einzug durch einen Außenabstand). Das aria-label nennt den Inhalt
      // wie der Name („Rudern sitzend – umbenennen“): vorher las VoiceOver nur „Muskeln & Kategorie ändern“, die Tags selbst gar nicht.
      const muscles = mm.muscles || [];
      const muscleTags = muscles.map((x) => el('span', { class: 'tag' }, x));
      const catTag = mm.category ? el('span', { class: 'tag dex-tag-cat' }, mm.category) : null;
      const tagsText = [muscles.join(', '), mm.category].filter(Boolean).join(' · ');
      const tagRow = el('button', {
        class: 'dex-tags', type: 'button', 'aria-label': tagsText ? `${tagsText} – Muskeln & Kategorie ändern` : 'Muskeln & Kategorie hinzufügen', onClick: () => openMusclesSheet(),
      }, muscleTags.length || catTag
        ? [muscleTags.length ? el('span', { class: 'dex-tags-mus' }, muscleTags) : null, catTag]
        : el('span', { class: 'chip chip-action' }, 'Muskeln hinzufügen'));
      const titleBlock = el('div', { class: 'dex-title' }, nameWrap, tagRow);

      // Level-Karte = die EINE Verlaufskarte des Screens (.card.grad-accent aus app.css): Level ist Limette – als Fläche statt als olivfarbener Strich auf
      // der weißen Negativ-Kachel (Dunkelmodus), in Hell und Dunkel identisch. Aufbau wie die Dex-Karten: Pille „LEVEL“ (.pill.on-grad-light – kleine Labels
      // auf Verläufen nur als Pille, Spec §2) · Zahl 60/900 (.number-xl) · rechts Ring 64 mit XP-Prozent (Füllung in Kartentinte, css/dex.css) · darunter
      // EINE Fortschrittszeile 15/700 über die volle Breite: „Noch ≈ 5 Trainings bis Level 5“ (insights.levelEta, nur bis ETA_MAX), sonst „659 XP bis Level 5“;
      // die XP stehen dann im aria-label des Rings. levelEta mittelt nur ABGESCHLOSSENE Einheiten (die laufende von heute steckt in den fehlenden XP) –
      // die Prognose fällt mit den fehlenden XP, statt von der halben Einheit im Schnitt gebremst zu werden.
      const pct = Math.round(lv.progress * 100);
      const eta = levelEta(id);
      const missing = eta ? eta.xpMissing : Math.max(0, lv.next - lv.xp);
      const etaN = eta && eta.sessionsEta ? eta.sessionsEta : null;
      const nextLv = fmtInt(lv.level + 1);
      const xpText = `${fmtInt(missing)} XP bis Level ${nextLv}`;
      const etaText = etaN !== null && etaN <= ETA_MAX ? `Noch ${APPROX}${plural(etaN, 'Training', 'Trainings')} bis Level ${nextLv}` : null;
      const lvRing = ring({
        value: lv.progress, max: 1, size: 64, stroke: 6, text: `${pct} %`, className: 'level',
        ariaLabel: `Level ${fmtInt(lv.level)} · ${pct} % bis Level ${nextLv}${etaText ? ' · ' + xpText : ''}`,
      });
      const levelCard = el('div', { class: 'card grad-accent dex-level' },
        el('span', { class: 'pill on-grad-light dex-level-pill' }, 'Level'),
        el('div', { class: 'number-xl tnum dex-level-num' + (levelUp ? ' pop' : '') }, fmtInt(lv.level)),
        el('div', { class: 'dex-level-sub tnum' }, etaText || xpText),
        lvRing.el);

      // 2×2 Kacheln direkt auf der Seite (keine Karte drumherum: .page > .stat-grid > .stat-tile = --surface-on-bg aus app.css, kein Grau-in-Karte).
      // Sie tragen ALLE Rekorde – die frühere Rekorde-Liste wiederholte REKORD und E1RM wörtlich:
      // REKORD (schwerster Satz) / E1RM / TRAININGS / BESTES VOLUMEN (Volumen des stärksten Trainings – das Label nennt die Größe, sonst las sich „3.220 kg“ neben
      // „Rekord 70 kg“ wie ein Gewicht; die Gesamtmenge steht im Kopf der Trainings-Karte) – Cardio: HÖCHSTE STUFE / LÄNGSTE DAUER / TRAININGS / ZEIT GESAMT.
      // Versal-Zeilen kurz (≤ 129 px bei 375 px, keine Ellipse): ein „wann“ (fmtWhen) steht ALLEIN in der Zeile – „8 WDH. · VOR 3 TAGEN“ / „ZULETZT VOR 3 TAGEN“
      // kappten auf 375–393 px. Darum REKORD = „8 Wdh.“ (die Frische zeigt der Pokal), TRAININGS = „seit 11. Nov.“ (das letzte Training steht als erster Block
      // im Verlauf), BESTES VOLUMEN / HÖCHSTE STUFE / LÄNGSTE DAUER = „gestern“.
      // REKORD trägt den Pokal (--muted, wie „Rekorde“ im Kalender); ist der Rekord frisch, wird der Pokal Limette-Tinte und poppt (ui.statTile: erreicht MIT
      // Glyphe – dieselbe Form wie WOCHE auf Heute, kein ✓-Ring an seiner Stelle). Die langen Labels („Bestes Volumen“, „Höchste Stufe“) bleiben ohne Glyphe –
      // neben dem 28-px-Rand brächen sie bei 320 px um (css/dex.css); erreicht zeigen sie den ✓-Ring des Kerns (Kachel ohne Glyphe; bei 320 px steht das Label
      // dann zweizeilig, die Werte der Reihe bleiben auf einer Linie).
      // Frisch = der Satz, der den GEZEIGTEN Wert aufgestellt hat, ist ein PR aus dem letzten Training (≤ 2 Tage): Kraft der gefüllte Rekord-Satz der
      // Trainingsliste (stats.recordId – Kachel und Liste meinen denselben Satz), Cardio der erste Satz auf der höchsten Stufe. Nicht stats.lastPRDate: ein
      // reiner e1RM-PR (90 × 10 nach 100 × 5) ließ sonst die REKORD-Kachel mit dem alten 100-kg-Wert aufleuchten. Training 1 ist Basis (kein PR), es leuchtet nie.
      const freshRecord = (pick) => { const s = best ? st.sets.find(pick) : null; return s && st.prIds.has(s.id) && isFresh(st, s.date) ? s : null; };
      const recordSet = cardio ? freshRecord((s) => Number(s.weight) === Number(best.weight)) : freshRecord((s) => s.id === st.recordId);
      // „Erreicht“ poppt EINMAL je Rekord (Spec §5.3 „einmalig“, wie die Level-Zahl über lastLevel): jede Store-Änderung (Satz ändern, Schrittweite, Rückgängig)
      // baut die Kacheln neu – derselbe Rekord ploppte sonst jedes Mal wieder auf (.is-settled, css/dex.css). Schlüssel = Kachel + Rekord-Satz bzw. Trainingstag.
      const settle = (tile, key) => { if (key) { if (popped.has(key)) tile.classList.add('is-settled'); else popped.add(key); } return tile; };
      const sinceSub = hasSets ? `seit ${shortDay(st.sessions[0].date)}` : 'noch keins';
      const when = (d) => fmtWhen(d, { cap: true });   // Zeilenanfang (Versalien setzt .stat-sub)
      let tiles;
      if (cardio) {
        const totalMin = st.totalReps;
        const hours = totalMin >= 60;
        const longest = hasSets ? st.sessions.reduce((b, se) => (sessionMinutes(se) > sessionMinutes(b) ? se : b), st.sessions[0]) : null;
        const level = !!best && Number(best.weight) > 0;   // Stufe 0 = Leerwert (Laufband ohne Stufe) → „—“ statt einer 0
        tiles = [
          settle(statTile({
            label: 'Höchste Stufe', value: level ? fmtNum(best.weight, 0) : '—', sub: level ? when(best.date) : best ? 'ohne Stufe' : 'noch kein Satz', reached: level && !!recordSet,
          }), level && recordSet ? 'stufe:' + recordSet.id : null),
          statTile({ label: 'Längste Dauer', value: longest ? fmtInt(sessionMinutes(longest)) : '—', unit: longest ? 'min' : null, sub: longest ? when(longest.date) : 'je Training' }),
          statTile({ label: 'Trainings', value: hasSets ? fmtInt(st.sessionCount) : '—', sub: sinceSub }),
          statTile({
            label: 'Zeit gesamt', value: hasSets ? (hours ? fmtNum(totalMin / 60, 1) : fmtInt(totalMin)) : '—', unit: hasSets ? (hours ? 'h' : 'min') : null,
            sub: hasSets ? `Ø ${fmtMinutes(totalMin / st.sessionCount)}` : 'gesamt',   // Schnitt je Training statt „gesamt“ unter „Zeit gesamt“
          }),
        ];
      } else {
        const bsv = st.bestSessionVolume;
        const vol = bsv.value > 0 ? fmtVolumeParts(bsv.value) : null;
        const volFresh = !!vol && st.sessionCount >= 2 && isFresh(st, bsv.date);   // Volumen-Rekord im letzten Training (das erste Training ist nur die Basis)
        tiles = [
          // Einheit nur „kg“, die Wiederholungen stehen als lesbarer Satzteil in der Versal-Zeile („8 WDH.“): „127,5 kg × 12“ passt sonst nicht in die halbe Kachel
          !best
            ? statTile({ label: 'Rekord', value: '—', sub: 'noch kein Satz', icon: 'trophy' })
            : settle(best.weight > 0
              ? statTile({ label: 'Rekord', value: fmtNum(best.weight, 1), unit: 'kg', sub: `${fmtInt(best.reps)} Wdh.`, icon: 'trophy', reached: !!recordSet })
              : statTile({ label: 'Rekord', value: fmtInt(best.reps), unit: 'Wdh.', sub: when((st.sets.find((s) => s.id === st.recordId) || best).date), icon: 'trophy', reached: !!recordSet }),   // Datum = der gefüllte Rekord-Satz der Liste (recordId)
            recordSet ? 'rekord:' + recordSet.id : null),
          // ohne e1RM: „ab 1–10 Wdh.“ sagt, wann er kommt – nur mit Körpergewicht kommt er nie, dann „ohne Gewicht“ wie beim Volumen
          statTile({ label: 'e1RM', value: st.e1RM !== null ? fmtInt(st.e1RM) : '—', unit: st.e1RM !== null ? 'kg' : null, sub: st.e1RM !== null ? 'geschätzt' : hasSets && !(Number(best && best.weight) > 0) ? 'ohne Gewicht' : 'ab 1–10 Wdh.' }),
          statTile({ label: 'Trainings', value: hasSets ? fmtInt(st.sessionCount) : '—', sub: sinceSub }),
          settle(statTile({
            label: 'Bestes Volumen', value: vol ? vol.value : '—', unit: vol ? vol.unit : null,
            sub: vol ? when(bsv.date) : hasSets ? 'ohne Gewicht' : 'noch keins', reached: volFresh,
          }), volFresh ? 'volumen:' + bsv.date : null),
        ];
      }
      const statGrid = el('div', { class: 'stat-grid dex-stats' }, ...tiles);

      // Chart „Verlauf“ (SPEC §4.7): Kern-Kopf chartHead wie Kalender/Gewicht – Titel, darunter .label „LETZTE 7 TRAININGS · kg“ (die Einheit steht EINMAL hier,
      // die Achse trägt nur Zahlen – wie „7-TAGE-SCHNITT IN kg“ im Gewichts-Verlauf), rechts die Trend-Pille „↑ 35 %“ (erster → letzter Punkt der GEZEIGTEN
      // Reihe, wechselt mit dem Segment → der Kopf wird bei jedem Segmentwechsel neu gesetzt). Nur eine Reihe (Körpergewicht, Cardio ohne Stufe) → kein Umschalter.
      const metrics = metricsFor(mm, st);
      if (!metrics.some((x) => x.id === metric)) metric = metrics[0].id;
      const chartHost = el('div', { class: 'dex-chart' });
      let chartHeadEl = null;
      const paintChart = () => {
        const c = chartNode(st, mm);
        chartHost.replaceChildren(c.node);
        const head = chartHead({ title: 'Verlauf', sub: c.n >= 2 ? [`Letzte ${plural(c.n, 'Training', 'Trainings')}`, c.unit ? ' · ' : null, c.unit] : null, right: c.pill });
        if (chartHeadEl && chartHeadEl.parentNode) chartHeadEl.replaceWith(head);
        chartHeadEl = head;
      };
      const seg = segmented({ items: metrics, value: metric, onChange: (v) => { metric = v; paintChart(); } });
      paintChart();
      const chartCard = card(chartHeadEl, hasSets && metrics.length > 1 ? seg.el : null, chartHost);

      // Trainings-Verlauf (SPEC §4.9)
      const historyCard = hasSets ? historyNode(st, mm) : null;

      // Schwebende Aktion (.float-cta aus app.css): NUR „Satz loggen“ über die volle Breite, mit Türkis-Glow (--shadow-cta) – dexDetail ist ein Push-Screen
      // OHNE Tab-Leiste (app.css), der Knopf ist dort die einzige Türkis-Fläche unten und sitzt in Daumenhöhe über dem Home-Indikator.
      // Foto ändern sitzt am Foto und im ···-Menü.
      const floatCta = el('div', { class: 'float-cta' },
        button('Satz loggen', { kind: 'primary', icon: 'plus', onClick: () => openSetSheet({ machineId: id }) }));

      pageEl.replaceChildren(...[hdr, hero, titleBlock, levelCard, statGrid, chartCard, historyCard, floatCta].filter(Boolean));
      // Kompakte Kopfleiste wie auf den Tab-Screens (ui.compactBar, app.css .header-compact): sobald der Name unter ihr verschwunden ist, blendet oben die
      // 44-px-Leiste „‹ Dex · Rudern sitzend“ ein – ohne sie stand ab dem Foto nichts mehr oben. Nur Orientierung: „···“ bleibt im Kopf. Hängt am <header>
      // (wird mit ihm ersetzt); shown/onShow tragen den Zustand über den Neuaufbau – kein erneutes Aufblenden beim Speichern eines Satzes.
      if (navBar) navBar.disconnect();
      navBar = compactBar(hdr, nameWrap, mm.name, { back: backLabel, onBack: () => router.back('/dex'), shown: navShown, onShow: (on) => { navShown = on; } });
    }

    /**
     * Linienchart über die letzten 12 Trainings – bestes Gewicht / bestes e1RM / Volumen je Training (Körpergewicht: beste Wdh.; Cardio: Stufe / Minuten),
     * Rekord-Training = gefüllter Punkt (ein PR-Satz oder der aktuelle Rekord-Satz stats.recordId – auch aus Training 1, wie die gefüllte Pille im Verlauf).
     * Achse rund mit drei beschrifteten Rasterlinien (niceAxis: „50 · 65 · 80“, Zahlen ohne Einheit), die Blase am letzten Punkt und das Antippen MIT Einheit
     * („72,5 kg“, „11. Nov. · 50 kg“); 150 hoch wie der Gewichts-Verlauf.
     * Rückgabe { node, n, pill, unit }: n = gezeigte Punkte (Kopfzeile „LETZTE n TRAININGS“), pill = Trend-Pille oder null, unit = Einheit für den Kopf.
     */
    function chartNode(st, mm) {
      if (!st.totalSets) return { node: el('div', { class: 'chart-empty' }, 'Noch kein Satz. Tippe auf „Satz loggen“.'), n: 0, pill: null, unit: null };
      if (st.sessionCount < 2) return { node: el('div', { class: 'chart-empty' }, 'Erstes Training gespeichert. Ab dem 2. siehst du hier deinen Verlauf.'), n: 1, pill: null, unit: null };
      let series = st.sessions.slice(-CHART_SESSIONS);
      if (metric === 'e1rm') series = series.filter((se) => se.bestE1RM !== null);
      const md = metricDef(metric, mm, series);
      const points = series.map((se, i) => ({ x: i, y: md.val(se), label: fmtDay(se.date, { weekday: false }) }));
      const emptyText = 'Noch zu wenig Sätze mit 1–10 Wdh. für den e1RM-Verlauf.';
      if (points.length < 2) return { node: el('div', { class: 'chart-empty' }, emptyText), n: points.length, pill: null, unit: null };
      const highlight = series.map((se, i) => (se.sets.some((s) => st.prIds.has(s.id) || s.id === st.recordId) ? i : -1)).filter((i) => i >= 0);
      // Fläche Türkis, Rekord-Punkte Limette; Grund-/Ober-/Mittellinie auf runden Werten, keiner davon gleich dem Endwert in der Blase (kein Wert doppelt):
      // liegt der Endwert auf der Mitte, zeichnet svgLine dort nur die Linie ({ label: null })
      const ax = niceAxis(points.map((p) => p.y), md.num, md.step);
      const node = svgLine(points, {
        h: CHART_H, yMin: ax.lo, yMax: ax.hi, yLabels: 'minmax', yFormat: md.num, midGrid: ax.showMid ? md.num(ax.mid) : { label: null },
        marker: (p) => md.full(p.y), tooltip: (p) => `${p.label} · ${md.full(p.y)}`,
        highlight, area: true, emptyText,
      });
      // VoiceOver: das Bild (role img aus svgLine) bekommt einen Satz statt nichts – Reihe, erster und letzter Wert
      const first = points[0], last = points[points.length - 1];
      const seriesName = (metricsFor(mm, st).find((x) => x.id === metric) || { label: '' }).label;
      if (node.setAttribute) node.setAttribute('aria-label', `Verlauf ${seriesName}: ${md.full(first.y)} am ${first.label}, zuletzt ${md.full(last.y)} am ${last.label}`);
      return { node, n: points.length, pill: trendPill(points), unit: md.unit };
    }
    /**
     * Trend-Pille: Änderung vom ersten zum letzten gezeigten Punkt mit EINER Richtungsangabe – Pfeil + Betrag ohne Vorzeichen („↑ 35 %“, das aria-label
     * behält fmtPct „+35 %“). Aufwärts (≥ 2,5 %) = .pill.cta (Türkis = Fortschritt), abwärts neutral, dazwischen „Stabil“ ohne Zahl – nichts ist rot.
     */
    function trendPill(points) {
      const a = points[0].y, b = points[points.length - 1].y;
      if (!(a > 0) || !Number.isFinite(b)) return null;
      const d = (b - a) / a;
      const dir = d >= 0.025 ? 'up' : d <= -0.025 ? 'down' : 'flat';
      const word = dir === 'up' ? 'Aufwärts' : dir === 'down' ? 'Abwärts' : 'Stabil';
      return el('span', { class: 'pill tnum dex-trend-pill ' + (dir === 'up' ? 'cta' : dir), role: 'img', 'aria-label': `${word} · ${fmtPct(d)} in ${plural(points.length, 'Training', 'Trainings')}` },
        dir === 'flat' ? null : icon(dir === 'up' ? 'arrowUp' : 'arrowDown', { size: 14 }),
        dir === 'flat' ? 'Stabil' : `${Math.abs(Math.round(d * 100))} %`);
    }

    /**
     * Trainings-Verlauf (neueste zuerst): EIN Block je Training – Kopf „Heute · Pull“ + Volumen rechts, darunter alle Sätze als Pillen
     * „55 × 8“ in einer umbrechenden Reihe. Limette ist der Höhepunkt, kein Muster: voll gefüllt nur der AKTUELLE Rekord (stats.recordId); frühere
     * Tagesrekorde (prIds) bleiben neutrale Pillen mit der Marke „PR“ (.tag.accent) – dieselbe Darstellung wie die HEUTE-Reihe im Satz-Sheet, keine
     * Mischfarbe (css/dex.css .dex-set). Tipp auf eine Pille → Satz ändern (Löschen steht dort). Ein Block ≈ 80 px.
     */
    function historyNode(st, mm) {
      const cardio = isCardio(mm);
      const sessions = st.sessions.slice().reverse();
      const shown = historyAll ? sessions : sessions.slice(0, HISTORY_PREVIEW);
      // Der EINE gefüllte Rekord = der Satz, der den Wert der REKORD-Kachel (stats.bestSet: Gewicht × Wdh.) zuerst erreicht hat (stats.recordId, wie im
      // Satz-Sheet): nach Training 1 der PR-Satz dazu (Pille gefüllt + Marke in Tinte); steht der Rekord noch aus Training 1 (auch bei Körpergewicht: 0 kg × 15),
      // ist es dieser Satz, gefüllt OHNE Marke (Training 1 ist Basis, kein PR). So zeigt die Liste immer den Rekord, den die Kachel nennt.
      const recordId = st.recordId;
      const groups = shown.map((se) => {
        const day = store.dayOf(se.date);
        const type = day && day.type ? typeLabel(day.type) : null;
        const pills = se.sets.map((s, i) => {
          const pr = st.prIds.has(s.id);
          const top = s.id === recordId;
          return el('button', {
            class: 'dex-set' + (top ? ' is-record' : pr ? ' is-pr' : ''), type: 'button',
            'aria-label': `Satz ${i + 1}: ${setLong(mm, s.weight, s.reps)}${top ? ' · aktueller Rekord' : pr ? ' · Rekord' : ''} – ändern`,
            onClick: () => openEditSheet(s),
          }, el('span', null, setShort(mm, s.weight, s.reps)), pr ? el('span', { class: 'tag accent', 'aria-hidden': 'true' }, 'PR') : null);
        });
        return el('div', { class: 'dex-history-group' },
          el('div', { class: 'dex-history-head' },
            el('span', { class: 'dex-history-day' }, fmtDayTitle(se.date), type ? el('span', { class: 'dex-history-type' }, ` · ${type}`) : null),
            // Summe rechts: Minuten (Cardio) · Volumen · bei Körpergewicht (Volumen 0) die Wiederholungen statt „0 kg“
            el('span', { class: 'dex-history-sum tnum' }, cardio ? fmtMinutes(sessionMinutes(se))
              : se.volume > 0 ? fmtVolume(se.volume) : `${fmtInt(se.sets.reduce((n, s) => n + (Number(s.reps) || 0), 0))} Wdh.`)),
          el('div', { class: 'dex-sets' }, ...pills));
      });
      const more = sessions.length > shown.length
        ? button(`Alle ${plural(sessions.length, 'Training', 'Trainings')} anzeigen`, { kind: 'text', full: true, onClick: () => { historyAll = true; redraw(); } })
        : null;
      const total = !cardio && st.totalVolume > 0 ? ` · ${fmtVolume(st.totalVolume)}` : '';   // Gesamtvolumen (stand früher in der VOLUMEN-Kachel)
      return card(
        cardTitle('Trainings', caption(`${plural(st.totalSets, 'Satz', 'Sätze')}${total}`)),
        ...groups, more);
    }

    // ---------- Sätze ----------
    function removeSet(s) {
      const mm = m();
      const removed = deleteSet(s.id);
      if (!removed) return;
      // dreizeilige Karte wie im Satz-Sheet: „GELÖSCHT · Rudern sitzend“ · „65 kg × 8“ · Tag des Satzes; in der Pausen-Pille kompakt wie ihre eigene Zeile
      // (pillText = setShort: „Gelöscht“ · „65 × 8 · Heute“, Körpergewicht „12 Wdh.“, Cardio „St. 8 · 30 min“ – format.compactSets wäre nur der Rückfall)
      toast({
        eyebrow: eyebrowOf('Gelöscht', mm && mm.name), text: setLong(mm, removed.weight, removed.reps), pillText: setShort(mm, removed.weight, removed.reps),
        sub: fmtDayTitle(removed.date), actionLabel: 'Rückgängig', onAction: () => restoreSet(removed),
      });
    }

    /**
     * Satz ändern – dieselben Wert-Kacheln wie das Satz-Sheet (ui.stepperTiles: Kopf mit Eyebrow + Schritt-Tag, die Zahl über die volle Breite, − und +
     * darunter; EINE Zahlgröße für jede Maschine), darunter EIN Block mit zwei Zeilen „Datum  Heute ›“ (unsichtbares Datumsfeld über der Zeile, wie im
     * Gewicht-Screen) und „Maschine  Rudern sitzend ›“; Fuß Speichern / Löschen. Unverändert speichern = schließen ohne Toast. Beim Schließen trennt destroy() die
     * Beobachter der Kacheln. Die Rückmeldung „Geändert“/„Gelöscht“ ist ein ui.toast NACH dem Schließen: bei sichtbarer Pausen-Pille morpht sie in die Pille
     * (setToastRouter → restTimer.confirm), sonst steht sie als Toast über „Satz loggen“ – nie zwei schwebende Ebenen übereinander.
     */
    function openEditSheet(set0) {
      const set = store.get('sets', set0.id); if (!set) return;
      const mm = m(); if (!mm) return;
      let targetId = set.machineId;
      let pendingNew = null;
      let date = set.date;
      const cardio = isCardio(mm);
      const wSt = stepper({
        value: set.weight, step: cardio ? 1 : stepKgOf(mm), min: LIMITS.weight.min, max: LIMITS.weight.max, decimals: cardio ? 0 : 1, unit: cardio ? 'Stufe' : 'kg',
        zeroLabel: cardio ? null : 'Körpergewicht', stepOptions: cardio ? null : STEP_OPTIONS, size: 'md', title: cardio ? 'Stufe' : 'Gewicht',
        onStepChange: (s) => { const c = m(); if (c) { c.stepKg = s; store.put('machines', c); } },
      });
      const rSt = stepper({
        value: set.reps, step: cardio ? 5 : 1, min: LIMITS.reps.min, max: LIMITS.reps.max, decimals: 0, unit: cardio ? 'min' : 'Wdh.',
        size: 'md', title: cardio ? 'Minuten' : 'Wiederholungen',
      });
      // Kacheln wie im Satz-Sheet: der Kern setzt EINE Zahlgröße für jede Maschine (keine Längenschwellen mehr); den Titel hält sein Beobachter aktuell
      // (±, Ziffernblock, 0 kg → „Körpergewicht“)
      const tileBox = stepperTiles([
        { stepper: wSt, title: (v) => (cardio ? 'Stufe' : v === 0 ? 'Körpergewicht' : 'Gewicht · kg') },
        { stepper: rSt, title: cardio ? 'Minuten' : 'Wiederholungen' },
      ]);
      const dateText = el('span', { class: 'ellipsis' }, fmtDayTitle(date));
      const dateInput = el('input', {
        type: 'date', class: 'dex-edit-date-input', value: date, max: today(), 'aria-label': 'Datum ändern',
        onChange: (e) => { const v = e.target.value; if (validDay(v)) { date = v; dateText.textContent = fmtDayTitle(v); } else e.target.value = date; },
        onClick: openPicker,
      });
      const dateRow = settingRow({
        label: 'Datum',
        control: el('span', { class: 'setting-value dex-edit-value' }, dateText, icon('chevronRight', { size: 18, className: 'row-chev' })),
      });
      dateRow.classList.add('dex-edit-date');
      dateRow.append(dateInput);
      const machineValue = el('span', { class: 'ellipsis' }, (store.machine(set.machineId) || mm).name);
      const machineRow = settingRow({
        label: 'Maschine',
        control: el('span', { class: 'setting-value dex-edit-value' }, machineValue, icon('chevronRight', { size: 18, className: 'row-chev' })),
        onClick: () => openMachinePicker({
          exclude: [targetId || set.machineId], title: 'Maschine ändern',
          onPick: (r) => {
            if (!r) return;
            if (r.machineId && store.machine(r.machineId)) { targetId = r.machineId; pendingNew = null; machineValue.textContent = store.machine(r.machineId).name; }
            else if (r.newMachine) { pendingNew = r.newMachine; targetId = null; machineValue.textContent = r.newMachine.name || 'Neue Maschine'; }
          },
        }),
      });
      // Datum + Maschine als EIN Block unter den Kacheln (iOS-Inset-Grouped: dieselbe Fläche und Kante wie die Kacheln, css/dex.css .dex-edit-rows)
      const content = el('div', { class: 'stack-lg dex-edit' },
        tileBox.el,
        el('div', { class: 'list dex-edit-rows' }, dateRow, machineRow));
      const h = openSheet({
        title: 'Satz ändern', size: 'auto', content, onClose: () => tileBox.destroy(),
        footer: el('div', { class: 'stack' },
          button('Speichern', { kind: 'primary', full: true, onClick: save }),
          // Löschen in Tinte (kind 'destructive', app.css) – kein zweiter türkiser Knopf unter „Speichern“; seit dem Pillen-Verlauf der einzige Löschweg (mit Rückgängig)
          button('Löschen', { kind: 'destructive', icon: 'trash', full: true, onClick: () => { h.close(); removeSet(set); } })),
      });
      function save() {
        const cur = store.get('sets', set.id); if (!cur) { h.close(); return; }
        const before = { ...cur };   // updateSet ändert den Store-Datensatz selbst – Vorher-Werte für Vergleich und Toast hier festhalten
        let mid = targetId, createdId = null;
        if (pendingNew) {
          const cm = createMachine({ name: pendingNew.name, muscles: pendingNew.muscles || [], category: pendingNew.category || 'Maschine' });
          mid = cm.machine.id; if (cm.created) createdId = cm.machine.id;
        }
        if (!mid || !store.machine(mid)) mid = before.machineId;
        const day = validDay(date) ? date : before.date;
        const w = wSt.get(), r = rSt.get();
        const valuesChanged = w !== Number(before.weight) || r !== Number(before.reps);
        if (!valuesChanged && day === before.date && mid === before.machineId) { h.close(); return; }   // nichts geändert → nichts rückgängig zu machen
        const old = updateSet(before.id, { weight: w, reps: r, date: day, machineId: mid }) || before;
        h.close();
        const from = store.machine(before.machineId) || mm;
        const target = store.machine(mid) || from;
        const now = store.get('sets', before.id) || { weight: w, reps: r };
        // „GEÄNDERT · Rudern sitzend“ · „67,5 kg × 8“ · „vorher 65 kg · von Latzug · auf 22. Dez.“ – nur was sich geändert hat: „vorher“ nennt allein den
        // geänderten Wert (prevValue), „auf“ + absolutes Datum. Kurz, weil die Pausen-Pille Text · Unterzeile in EINER schmalen Zeile zeigt (setToastRouter);
        // dort steht der Satz kompakt (pillText = setShort: „Geändert“ · „67,5 × 8 · vorher 65 kg“)
        const sub = [
          valuesChanged ? `vorher ${prevValue(from, before, w, r)}` : null,
          mid !== before.machineId ? `von ${from.name}` : null,
          day !== before.date ? `auf ${shortDay(day)}` : null,
        ].filter(Boolean).join(' · ');
        toast({
          eyebrow: eyebrowOf('Geändert', target.name), text: setLong(target, now.weight, now.reps), pillText: setShort(target, now.weight, now.reps),
          sub: sub || null, actionLabel: 'Rückgängig',
          onAction: () => {
            updateSet(before.id, { weight: old.weight, reps: old.reps, date: old.date, machineId: old.machineId });
            // eine nur für diesen Satz angelegte Maschine wieder entfernen, wenn sie leer zurückbleibt
            if (createdId && store.machine(createdId) && !store.setsFor(createdId).length) deleteMachine(createdId);
          },
        });
      }
    }

    // ---------- Umbenennen ----------
    function startRename() {
      const mm = m(); if (!mm || !nameWrap) return;
      const input = el('input', {
        class: 'text-input-inline dex-rename' + (nameClass(mm.name).includes(' long') ? ' long' : ''), type: 'text', value: mm.name, autocomplete: 'off', autocapitalize: 'words',   // Feld in der Größe des Namens
        enterkeyhint: 'done', maxlength: '60', 'aria-label': 'Name der Maschine',
      });
      let done = false;
      const finish = (commit) => {
        if (done) return; done = true;
        const val = input.value.trim();
        if (nameWrap && nameBtn && input.parentNode === nameWrap) nameWrap.replaceChildren(nameBtn);
        if (commit && val && val !== mm.name) commitRename(val);
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(true));
      nameWrap.replaceChildren(input);
      input.focus(); input.select();
    }
    function commitRename(val) {
      const mm = m(); if (!mm) return;
      const other = findMachineByName(val);
      if (other && other.id !== mm.id) { showMergeHint(other); return; }
      const old = { name: mm.name, nameNorm: mm.nameNorm };
      mm.name = val; mm.nameNorm = nameNorm(val);
      store.put('machines', mm);
      toast({
        eyebrow: 'Umbenannt', text: val, sub: `vorher ${old.name}`, actionLabel: 'Rückgängig',
        onAction: () => { const c = m(); if (c) { c.name = old.name; c.nameNorm = old.nameNorm; store.put('machines', c); } },
      });
    }
    /** Neuer Name gehört schon einer anderen Maschine → Vorschlag „Zusammenführen?“ unter dem Namen. */
    function showMergeHint(other) {
      if (!nameWrap) return;
      const prev = nameWrap.querySelector('.dex-merge-hint'); if (prev) prev.remove();
      const hint = el('div', { class: 'dex-merge-hint' },
        el('span', { class: 'caption grow' }, `„${other.name}“ gibt es schon.`),
        button('Zusammenführen?', { kind: 'text', size: 'sm', onClick: () => { hint.remove(); askMerge(other); } }),
        iconButton('x', { label: 'Schließen', onClick: () => hint.remove() }));
      nameWrap.append(hint);
    }

    // ---------- Zusammenführen / Löschen ----------
    async function askMerge(into) {
      const mm = m(); if (!mm || !into || into.id === mm.id) return;
      const n = store.setsFor(mm.id).length;
      const ok = await confirmDialog({
        title: `„${mm.name}“ in „${into.name}“ zusammenführen?`,
        message: `${n === 1 ? '1 Satz wird' : `${fmtInt(n)} Sätze werden`} übernommen, die Karte „${mm.name}“ wird gelöscht.`,
        okLabel: 'Zusammenführen', cancelLabel: 'Abbrechen',
      });
      if (!ok || !m() || !store.machine(into.id)) return;
      leaving = true;
      mergeMachines(mm.id, into.id);
      router.navigate('/dex/' + into.id, { replace: true });
      toast({ eyebrow: eyebrowOf('Zusammengeführt', into.name), text: `${plural(n, 'Satz', 'Sätze')} übernommen`, sub: `von ${mm.name}` });
    }
    function pickMergeTarget() {
      if (store.state.machines.length < 2) { toast('Keine andere Maschine vorhanden.'); return; }
      openMachinePicker({
        exclude: [id], title: 'Zusammenführen mit' + ELLIPSIS,
        onPick: (r) => {
          if (r && r.machineId && store.machine(r.machineId)) askMerge(store.machine(r.machineId));
          else if (r && r.newMachine) toast('Zum Zusammenführen eine vorhandene Maschine wählen.');
        },
      });
    }
    async function askDelete() {
      const mm = m(); if (!mm) return;
      const sets = store.setsFor(id);
      if (!sets.length) {
        leaving = true;
        const r = deleteMachine(id);
        router.back('/dex');
        toast({ eyebrow: 'Gelöscht', text: mm.name, sub: 'Maschine ohne Sätze', actionLabel: 'Rückgängig', onAction: () => restoreMachine(r) });
        return;
      }
      const ok = await confirmDialog({
        title: `„${mm.name}“ und ${plural(sets.length, 'Satz', 'Sätze')} löschen?`,
        message: 'Das lässt sich nicht rückgängig machen.',
        okLabel: 'Löschen', cancelLabel: 'Abbrechen', danger: true,
      });
      if (!ok || !m()) return;
      leaving = true;
      deleteMachine(id);
      router.back('/dex');
      toast({ eyebrow: 'Gelöscht', text: mm.name, sub: `mit ${plural(sets.length, 'Satz', 'Sätzen')}` });
    }

    // ---------- Foto / Muskeln / Schrittweite ----------
    /** Kartenbild ersetzen: Datei-/Kamera-Auswahl → verkleinern → photo + thumb speichern (mit Rückgängig). */
    function changePhoto() {
      const input = el('input', { type: 'file', accept: 'image/*', class: 'dex-file', tabIndex: -1, 'aria-hidden': 'true' });
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) return;
        try {
          const dataURL = await fileToDataURL(file, { max: 1024, quality: 0.8 });
          const { photo, thumb } = await captureAll(dataURL);
          const cur = m(); if (!cur) return;
          const old = { photo: cur.photo || null, thumb: cur.thumb || null };
          cur.photo = photo; cur.thumb = thumb;
          store.put('machines', cur);
          toast({
            text: 'Foto geändert', actionLabel: 'Rückgängig',
            onAction: () => { const c = m(); if (c) { c.photo = old.photo; c.thumb = old.thumb; store.put('machines', c); } },
          });
        } catch (e) {
          console.warn('[dex] Foto', e);
          toast('Foto konnte nicht gelesen werden');
        }
      });
      input.addEventListener('cancel', () => input.remove());   // Auswahl abgebrochen → kein verwaistes Input im Body
      document.body.append(input);
      input.click();
    }
    function resyncDays(machineId) {
      for (const d of new Set(store.setsFor(machineId).map((s) => s.date))) syncDayType(d);
    }
    function openMusclesSheet() {
      const cur = m(); if (!cur) return;
      const mus = chips({ items: MUSCLES.map((x) => ({ id: x, label: x })), value: cur.muscles || [], multi: true, scroll: false });
      const cat = chips({ items: CATEGORIES.map((x) => ({ id: x, label: x })), value: CATEGORIES.includes(cur.category) ? cur.category : 'Maschine', scroll: false });
      const h = openSheet({
        title: 'Muskeln & Kategorie', size: 'auto',
        content: el('div', { class: 'stack-lg' },
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, 'Muskeln'), mus.el),
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, 'Kategorie'), cat.el)),
        footer: button('Speichern', {
          kind: 'primary', full: true,
          onClick: () => {
            const c = m(); if (!c) { h.close(); return; }
            const old = { muscles: (c.muscles || []).slice(), category: c.category };
            const picked = mus.get();
            c.muscles = MUSCLES.filter((x) => picked.includes(x));
            c.category = cat.get() || 'Maschine';
            store.put('machines', c);
            resyncDays(id);
            h.close();
            toast({
              // „GESPEICHERT · Brustpresse“ · „Brust, Trizeps“ · „Maschine“ – was jetzt gilt, statt der Überschrift des Sheets
              eyebrow: eyebrowOf('Gespeichert', c.name), text: c.muscles.length ? c.muscles.join(', ') : 'Ohne Muskeln', sub: c.category, actionLabel: 'Rückgängig',
              onAction: () => { const x = m(); if (x) { x.muscles = old.muscles; x.category = old.category; store.put('machines', x); resyncDays(id); } },
            });
          },
        }),
      });
    }

    // ---------- ···-Menü ----------
    function openMenu() {
      const mm = m(); if (!mm) return;
      let h = null;
      const row = (ic, label, onClick, cls = '') => el('button', { class: 'dex-menu-row' + (cls ? ' ' + cls : ''), type: 'button', onClick },
        icon(ic, { size: 22 }), el('span', { class: 'grow' }, label));
      const stepSeg = segmented({
        items: STEP_OPTIONS.map((v) => ({ id: String(v), label: `${fmtNum(v, 1)} kg` })),
        value: String(stepKgOf(mm)),
        onChange: (v) => { const c = m(); if (c) { c.stepKg = Number(v); store.put('machines', c); } },
      });
      const stepRow = el('div', { class: 'dex-menu-row dex-menu-static' }, icon('sort', { size: 22 }), el('span', { class: 'grow' }, 'Schrittweite'), stepSeg.el);
      const content = el('div', { class: 'dex-menu' },
        row('edit', 'Umbenennen', () => { h.close(); startRename(); }),
        row('camera', 'Foto ändern', () => { h.close(); changePhoto(); }),
        row('dumbbell', 'Muskeln & Kategorie ändern', () => { h.close(); openMusclesSheet(); }),
        stepRow,
        row('arrowRight', 'Zusammenführen mit' + ELLIPSIS, () => { h.close(); pickMergeTarget(); }),
        el('div', { class: 'dex-menu-sep' }),
        row('trash', 'Löschen', () => { h.close(); askDelete(); }, 'dex-menu-danger'));
      h = openSheet({ title: mm.name, size: 'auto', content });
    }

    // ---------- Start + Store-Abo ----------
    // Eine Änderung kommt selten allein: logSet meldet sets UND workoutDays, synchron hintereinander. Ohne Bündelung baute der Screen je Meldung neu auf, zu
    // sehen war nur der letzte Aufbau – und dem fehlte der Erfolgsmoment, den der erste schon verbraucht hatte (Level-Zahl „pop“ über lastLevel, Rekord-Pop über
    // popped). Wie Kalender und Essen (schedule) fasst ein Frame den Burst zu EINEM Neuaufbau zusammen, noch vor dem nächsten Bild.
    draw();
    let raf = 0;
    const off = store.onStores(['machines', 'sets', 'workoutDays', 'settings'], () => {
      if (leaving || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (leaving) return;
        if (!m()) { leaving = true; router.navigate('/dex', { replace: true }); return; }
        redraw();
      });
    });
    return () => { leaving = true; off(); if (raf) cancelAnimationFrame(raf); if (navBar) { navBar.disconnect(); navBar = null; } };
  },
};
