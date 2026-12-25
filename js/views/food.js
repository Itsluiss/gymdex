// GymDex – View „Essen“ (Redesign-Spec §3.5 + Twist 7, Route #/essen): Hero-Kachel kcal („Kalorien“ + Flamme wie auf Heute, im Zielkorridor in
// Limette-Tinte; stummer Zielbalken), Makro-Spalten „80 g · VON 160 G“; Zustand von Zahl, Unterzeile und Balken nach EINER Regel (stats.goalState wie die
// Heute-Kacheln), Farbe und Text sagen dasselbe: „VON 2.400 · 355 KCAL ÜBRIG“ · im Korridor 95–105 % „VON 2.400 · IM ZIEL“ (Limette-Balken + Flamme
// in Limette-Tinte, keine Differenz) · „VON 2.400 · +90 KCAL ÜBER“, KH/Fett „+44 G ÜBER“ (ui.subValue/overSub: die Einheit läuft versal mit) über neutralem Balken.
// Aktionen Foto · Barcode · Suche, darunter EINE Hinweiskarte (.card.insight): am ganz leeren Tag mit Einträgen am Vortag „Wie gestern
// essen?“ (1 Tipp übernimmt alles), sonst der Protein-Hinweis. Abschnitt „ZULETZT“ (sectionTitle) mit Chips im Aufbau des Heute-Chips
// (format.recentLabel: „Banane 120 g“, Gericht „Vollkornbrot ≈ 445 kcal“ mit rundem Foto) + „Schnell“, eine Karte je Mahlzeit MIT Einträgen (Kopf:
// Kartentitel 20/700 über der Caption „420 kcal · 24 g Protein“ – dieselbe Schreibweise wie die Zeilen; Zeile: Bild bzw. Glyphe der Lebensmittelgruppe
// · Name bis 2 Zeilen + Menge · „158 kcal“ über „28 g Protein“). „≈“ steht NUR an einem einzelnen KI-geschätzten Wert (Zeile, Zuletzt-Chip, Toast eines
// Eintrags), nie an einer Summe (Kopf, Tag, „Wie gestern“). Zahlen = format.js-Regel (Makros ab 10 g ganzzahlig, darunter 1 Nachkomma), jede Summe ist
// die Summe der ANGEZEIGTEN Werte (sumShown, stats.daySums): Kopf = Σ Zeilen, Hero = Σ Einträge.
// Leere Mahlzeiten: Abschnitt „WEITERE MAHLZEITEN“ (ganz leerer Tag „MAHLZEITEN“) über EINER Karte mit einzeiligen Zeilen Name · Plus-Ring (52 px, kein
// Platzhalter: viermal „Noch nichts“ las sich wie eine leere Tabelle – den Leerstand hört nur VoiceOver); nur wo der Vortag etwas bietet, steht unter dem
// Namen der Chip „↻ Wie gestern · 640 kcal“ (34 px, eine Aktion, kein Etikett). Solange die Karte „Wie gestern essen?“ steht, gibt es die Chips nicht
// (EIN Einstieg je Screen – sonst stünde dasselbe Angebot zweimal untereinander).
// Türkis nur für Foto und das Plus der laufenden Mahlzeit (autoMeal, nur heute) – alle anderen Plus-Ringe neutral.
// Kopf ‹ Heute › (header nav) + Profil-Knopf + Tag-Wischen auf der Hero-Karte. Jede Änderung → Toast mit Rückgängig.
// Schreibt Essen NUR über nutrition.js; Einträge mit items[] öffnet das Menge-Sheet im Mahlzeit-Sheet (Delegation in amountSheet.js).

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, page, header, button, iconButton, icon, goalBar, listRow, toast, sectionTitle, iconRing, countTo, glow, onVisible, subValue, overSub } from '../core/ui.js';
import { daySums, recentFoods, goalState } from '../core/stats.js';
import { removeEntry, copyEntries, readdRecent } from '../core/nutrition.js';
import { proteinHint } from '../core/insights.js';
import { fmtInt, fmtMacro, fmtMacroNum, roundMacro, sumShown, shortName, recentLabel, APPROX } from '../core/format.js';
import { today, addDays, fmtDay } from '../core/dates.js';
import { MEALS, mealLabel, autoMeal } from '../core/constants.js';
import { openAmountSheet, toastAdded, toastDeleted, toastList, fmtAmount, foodImage, foodGlyph } from '../components/amountSheet.js';
import { openAddFoodSheet } from '../components/addFoodSheet.js';

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
/** Balkenbreite als Inline-Style (reduced-motion-fest, Spec §5.1) */
const pct = (value, goal) => (goal > 0 ? Math.min(100, (value / goal) * 100).toFixed(1) + '%' : '0%');
/** Mahlzeit eines Eintrags (unbekannte IDs → Snacks) */
const mealOf = (e) => (MEALS.some((m) => m.id === e.meal) ? e.meal : 'snack');
/** KI-Mahlzeit (ein Eintrag mit Bestandteilen, Redesign §4.4) */
const hasItems = (e) => Array.isArray(e.items) && e.items.length > 0;
/** KI-Schätzung (Foto/Notiz) – „≈“ steht nur an ihrem EIGENEN Wert (Zeile, Zuletzt-Chip, Toast dieses Eintrags), nie an einer Summe */
const isEstimate = (e) => !!e && e.source === 'ai';
/** Summe der ANGEZEIGTEN Werte (format.sumShown: kcal je Eintrag ganzzahlig) – ein Kopf ist die Summe seiner Zeilen: „890 kcal“, „+890 kcal“; ohne „≈“
 *  wie die Hero-Zahl (eine Summe ist ein Tageswert, keine Schätzung) */
const kcalSum = (list, sign = '') => `${sign}${fmtInt(sumShown(list, 'kcal'))} kcal`;
/** Wert EINES Eintrags: „158 kcal“, KI-Schätzung „≈ 445 kcal“; sign (z. B. „+“) nur ohne „≈“ – „≈ +445“ liest sich wie Rauschen */
const kcalOne = (e, sign = '') => `${isEstimate(e) ? APPROX : sign}${fmtInt(sumShown([e], 'kcal'))} kcal`;
/** Text-Link als Knopf (.text-link: 15 px/600 Türkis) mit 44 px Trefferfläche, Text bündig mit der Kartenkante */
const textLink = (text, onClick, className = '') => el('button', { class: 'text-link food-text-link' + (className ? ' ' + className : ''), type: 'button', onClick }, text);
/** Bild eines Eintrags: Foto der KI-Mahlzeit, sonst das Produktbild des Lebensmittels (oder null) */
function entryImage(e) {
  if (e.photoThumb) return e.photoThumb;
  const f = e.foodId ? store.food(e.foodId) : null;
  return (f && f.imageUrl) || null;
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
    // zuletzt gezeigter Stand: countTo nur bei Wertänderung am selben Tag (Spec §5.1); reached = erreichte Ziele – der Haken „poppt“ nur, wenn ein Ziel
    // am selben Tag NEU erreicht wird (Spec §5.3 einmalig; erstes Bild, Tageswechsel und jedes weitere Neuzeichnen bleiben ruhig)
    let shown = { date: null, kcal: null, reached: null };
    const pg = page();
    glow(pg, 'cta', { x: '60px', y: '-140px' }); // einziger Glow des Screens (Spec §3.5)
    root.append(pg);

    const goGoals = () => router.navigate('/einstellungen');
    const goPrev = () => { date = addDays(date, -1); render(); };
    const goNext = () => { if (date < today()) { date = addDays(date, 1); render(); } };
    const openAdd = (opts = {}) => openAddFoodSheet({ date, ...opts });
    const openPhoto = () => router.navigate('/scan/essen/' + date);   // Essen-Modus des Scanners am angezeigten Tag (§4.1)
    const openScan = () => router.navigate('/scan/barcode/' + date);
    /** „gestern“ nur, wenn der Vortag wirklich gestern ist – für ältere Tage „Vortag“ (Kopie kommt immer vom Tag davor) */
    const prevIsYesterday = () => date === today();
    /** Einträge vom Vortag (ganz oder je Mahlzeit) auf den gewählten Tag kopieren – Rückgängig entfernt die Kopien */
    const copyFromYesterday = (meal = null) => {
      const copies = copyEntries(addDays(date, -1), date, meal);
      if (!copies.length) return;
      // dreizeilig wie toastAdded: „ÜBERNOMMEN · MITTAG“ · „+640 kcal“ (Summe ohne „≈“; EIN KI-Eintrag „≈ 445 kcal“ wie seine Zeile) · ganze Namen mit der
      // Anzahl im Satz („Skyr natur, Banane und 4 weitere“, amountSheet.toastList) – kein Abbruch mitten im Wort, keine Lücke vor einer Meta
      toast({
        eyebrow: meal ? `Übernommen · ${mealLabel(meal)}` : prevIsYesterday() ? 'Gestern übernommen' : 'Vortag übernommen',
        text: copies.length === 1 ? kcalOne(copies[0], '+') : kcalSum(copies, '+'),
        sub: toastList(copies),
        actionLabel: 'Rückgängig', onAction: () => copies.forEach((c) => removeEntry(c.id)),
      });
    };

    // ----- Kopf: ESSEN · ‹ HEUTE › · Profil (derselbe Kopf-Knopf wie auf Heute – Ziele liegen im Profil /einstellungen) -----
    function buildHeader() {
      const t = today();
      const sub = date === t ? 'Heute' : el('span', { class: 'tnum' }, fmtDay(date)); // .header-sub setzt Versalien („MI, 23. DEZ.“)
      return header({
        title: 'Essen', subtitle: sub, large: true,
        nav: { onPrev: goPrev, onNext: goNext, prevLabel: 'Vortag', nextLabel: 'Nächster Tag', nextDisabled: date >= t },
        right: iconButton('user', { label: 'Profil und Ziele', onClick: goGoals }),
      });
    }

    // ----- Hero: „Kalorien“ (Eyebrow) + Flamme oben rechts (wie die Kalorien-Kachel auf Heute, Referenz 2) · Zahl über „VON 2.400 · 1.650 KCAL ÜBRIG“
    //       (eng zusammen: .stack-xs; vor dem ersten Eintrag nur „VON 2.400“ – sonst stünde dieselbe Zahl zweimal) · stummer Zielbalken (die Zahl steht
    //       genau einmal) · Makro-Spalten „80 g“ über „VON 160 G“ -----
    // Eyebrow in Satzschreibung über jeder großen Zahl wie die Kacheln auf Heute (.eyebrow, Referenz 2) – Versalien nur in der Unterzeile, kein Versal-Sandwich
    const eyebrow = (text) => el('span', { class: 'eyebrow' }, text);
    /** Makro-Spalte, Zustand nach stats.goalState (EINE Regel mit Heute): Protein am Ziel = „erreicht“ (Limette-Balken + Check-Ring – die Spalte hat keine
     *  Glyphe, die die Tinte tragen könnte); KH/Fett ÜBER dem Ziel = „+44 G ÜBER“ (Form von ui.overSub wie „+90 KCAL ÜBER“ im Hero) über einem vollen Balken in
     *  --muted-strong – sichtbar, aber nie Warnfarbe (nichts rot). Die Unterzeile nennt nur das Ziel bzw. den Überschuss: „VON 250 · +44 G ÜBER“ passt in eine
     *  Drittel-Spalte nicht (320 px: 75 px). pop = neu erreicht. */
    function macroColumn({ key, name, value, goal, pop = false }) {
      const shownVal = roundMacro(value); // verglichen wird der angezeigte Wert
      const state = goalState(shownVal, goal, key);
      const reached = state === 'reached', over = state === 'over';
      return el('div', { class: 'food-macro' + (reached ? ' reached' : '') + (over ? ' is-over' : ''), dataset: { macro: key } },
        el('div', { class: 'food-macro-head' }, eyebrow(name), reached ? iconRing('check', { size: 18, kind: 'accent', className: pop ? 'pop' : '' }) : null),
        el('div', { class: 'number-md tnum food-macro-val' }, fmtMacroNum(value), el('span', { class: 'stat-unit' }, 'g')),
        // Bezugswert mit versaler Einheit „VON 160 G“ wie die PROTEIN-Kachel auf Heute (ui.subValue), die Differenz mit „G“ in der Form von ui.overSub; „über“ als eigene Spanne – bis 340 px
        // nur für VoiceOver (food.css), dort sagt der volle neutrale Balken „über“ und „+117 G“ passt in die Drittel-Spalte
        goal > 0 ? el('div', { class: 'label tnum food-macro-sub' }, over ? subValue(`+${fmtMacroNum(shownVal - goal)}`, 'g', el('span', { class: 'food-macro-word' }, 'über')) : subValue(fmtInt(goal), 'g', null, { head: 'von' })) : null,
        goal > 0 ? el('div', { class: 'track food-macro-bar' }, el('div', { class: 'fill' + (reached ? ' accent' : over ? ' over' : ''), style: { width: over ? '100%' : pct(shownVal, goal) } })) : null);
    }
    function buildHero(settings, s) {
      const goals = settings.goals || {};
      const gk = num(goals.kcal), gp = num(goals.protein), gc = num(goals.carbs), gf = num(goals.fat);
      const showCF = settings.showCarbsFat !== false;
      const c = el('div', { class: 'card hero food-summary' });
      // EIN Zustand je Ziel (stats.goalState): kcal erreicht im Korridor 95–105 % (Limette-Balken + Flamme in Limette-Tinte), darüber 'over' (voller neutraler Balken)
      const kcalState = goalState(s.kcal, gk, 'kcal');
      const now = { kcal: kcalState === 'reached', protein: goalState(roundMacro(s.protein), gp, 'protein') === 'reached' };
      const before = shown.date === date && shown.reached ? shown.reached : now; // erstes Bild/Tageswechsel: schon erreichte Ziele nicht „feiern“
      // Hero-Zahl: zählt hoch, wenn sich der Wert am selben Tag ändert (Mahlzeit hinzugefügt); Tageswechsel → sofort
      const numEl = el('span', { class: 'number-xl tnum food-hero-num' });
      const from = shown.date === date && shown.kcal !== null ? shown.kcal : s.kcal;
      countTo(numEl, s.kcal, { from, ms: 400, format: (v) => fmtInt(v) });
      shown = { date, kcal: s.kcal, reached: now };
      const main = el('div', { class: 'stack-xs' }, el('div', { class: 'food-hero-top' }, numEl, el('span', { class: 'stat-unit' }, 'kcal')));
      // Flamme oben rechts wie die Kalorien-Kachel auf Heute (.stat-icon: 22 px in --muted). Im Korridor dieselbe Glyphe in Limette-Tinte (.is-reached; auf der
      // Kachel --accent-on-tile) – den Zustand trägt der Limette-Balken, kein zweiter ✓-Ring daneben (app.css Stat-Kacheln: „Zustand = Balken + Tinte“); am
      // selben Tag NEU erreicht → kurzer pop der Flamme als einmaliger Moment (Spec §5.3)
      const mark = icon('fire', { size: 22, className: 'stat-icon' + (now.kcal ? ' is-reached' + (before.kcal ? '' : ' pop') : '') });
      c.append(eyebrow('Kalorien'), mark, main);
      if (gk) {
        const rem = gk - s.kcal;
        // Zusatz nach dem Zustand (stats.goalState), nicht nach dem Vorzeichen des Rests – Farbe und Text sagen dasselbe: 'open' „VON 2.400 · 355 KCAL ÜBRIG“
        // · 'reached' (Korridor 95–105 %, Limette-Balken) „VON 2.400 · IM ZIEL“ ohne Differenz – auch knapp darüber kein „ÜBER“, knapp darunter kein „ÜBRIG“ ·
        // 'over' „VON 2.400 · +145 KCAL ÜBER“. 0 kcal: nur „VON 2.400“ („übrig“ wäre wieder das Ziel). Einheit als ui.subUnit (läuft versal mit wie bei
        // „+44 G ÜBER“); --muted-strong nur im Zustand 'over' (.is-over, nichts rot)
        const tail = s.kcal <= 0 ? null
          : kcalState === 'over' ? overSub(-rem, 'kcal')
            : kcalState === 'reached' ? 'im Ziel'
              : rem > 0 ? subValue(fmtInt(rem), 'kcal', 'übrig') : null;
        main.append(el('div', { class: 'label tnum food-hero-sub' + (kcalState === 'over' ? ' is-over' : '') }, `von ${fmtInt(gk)}`, tail ? [' · ', tail] : null));
        c.append(goalBar({ label: 'Kalorien', value: s.kcal, goal: gk, unit: 'kcal', decimals: 0, pill: false, state: kcalState })); // stumm: food.css blendet .goalbar-row aus (Hero-Zahl + Unterzeile reichen), label nur für VoiceOver (aria-label)
      } else if (!gp && !gc && !gf) {
        main.append(el('div', { class: 'label food-hero-sub' }, 'Noch kein Ziel'));
        c.append(textLink('Ziele festlegen', goGoals, 'food-hero-link'));
      }
      const cols = [{ key: 'protein', name: 'Protein', value: s.protein, goal: gp, pop: now.protein && !before.protein }];
      if (showCF) cols.push({ key: 'carbs', name: 'KH', value: s.carbs, goal: gc }, { key: 'fat', name: 'Fett', value: s.fat, goal: gf });
      c.append(el('div', { class: 'food-macros' + (cols.length === 1 ? ' single' : '') }, ...cols.map(macroColumn)));
      attachDaySwipe(c, goNext, goPrev);
      return c;
    }

    // ----- Protein-Hinweis (Twist 7) als Kern-Hinweiskarte (.card.insight): Schale (= PROTEIN-Kachel auf Heute; die Flamme heißt Kalorien)
    //       · „Noch 55 g Protein“ · „z. B. 400 g Skyr natur = 44 g Protein“ (eindeutig: kein „+44 g“ hinter „400 g“, das wie mehr Skyr klingt) · ›
    //       → Menge-Sheet mit Startmenge. Deckt die Portion den Rest, steht nur „z. B. 310 g Skyr natur“ – sonst stünde dieselbe Zahl zweimal in der Karte.
    //       Die Unterzeile kürzt nur das Lebensmittel, „ = 44 g Protein“ bleibt immer sichtbar (food.css .food-tip-*) -----
    function buildInsight() {
      if (date !== today()) return null;   // „Noch …“ gilt nur für den laufenden Tag
      const h = proteinHint(date);
      if (!h) return null;
      const lead = `Noch ${fmtMacro(h.remaining)} Protein`;
      const ring = () => iconRing('bowl', { size: 36 });
      const text = (...sub) => el('span', { class: 'insight-text' }, el('span', { class: 'insight-title tnum' }, lead), el('span', { class: 'insight-sub tnum food-tip-sub' }, ...sub));
      if (!h.food) return el('div', { class: 'card insight' }, ring(), text('bis zum Tagesziel'));
      const amount = fmtAmount(h.grams, h.food.unit);
      const gain = `${fmtMacro(h.protein)} Protein`;
      const covers = roundMacro(h.protein) >= roundMacro(h.remaining) - 1; // ±1 g Rundung: die Portion schließt die Lücke
      return el('button', {
        class: 'card insight', type: 'button', 'aria-label': `${lead} – z. B. ${amount} ${h.food.name} eintragen, ${gain}`,
        onClick: () => openAmountSheet({ food: h.food, grams: h.grams, date, meal: autoMeal(new Date()) }),
      }, ring(),
      text(el('span', { class: 'food-tip-what' }, `z. B. ${amount} ${shortName(h.food.name, { max: 22 })}`), covers ? null : el('span', { class: 'food-tip-gain' }, ` = ${gain}`)), // ganze Wörter
      icon('chevronRight', { size: 18, className: 'insight-chev' }));
    }

    // ----- Ganz leerer Tag, am Vortag gegessen: „Wie gestern essen?“ als Aktion statt Etikett (.card.insight, die ganze Karte ist der Knopf wie beim
    //       Protein-Hinweis) – ↻-Schale · „5 Einträge · 1.600 kcal“ · rechts der Plus-Ring (= hinzufügen, wie jede Mahlzeit; neutral, Türkis bleibt bei
    //       Foto + laufender Mahlzeit). Ein Tipp übernimmt alles, der Toast bietet Rückgängig. Ersetzt an diesem Tag den Protein-Hinweis (eine Karte). -----
    function buildCopyDay(prev) {
      const n = prev.length;
      const title = prevIsYesterday() ? 'Wie gestern essen?' : 'Wie am Vortag?';
      const sub = `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} · ${kcalSum(prev)}`; // Summe ohne „≈“ (wie die Hero-Zahl, die sie gleich wird)
      const what = `${n === 1 ? 'Den Eintrag' : `Alle ${n} Einträge`} ${prevIsYesterday() ? 'von gestern' : 'vom Vortag'}`;
      return el('button', {
        class: 'card insight food-copy-day', type: 'button', onClick: () => copyFromYesterday(null),
        'aria-label': `${title} ${what} übernehmen, ${kcalSum(prev)}`, // beginnt mit dem sichtbaren Titel (WCAG 2.5.3, Sprachsteuerung „Tippe Wie gestern essen“)
      }, iconRing('refresh', { size: 36 }),
      el('span', { class: 'insight-text' }, el('span', { class: 'insight-title' }, title), el('span', { class: 'insight-sub tnum' }, sub)),
      iconRing('plus', { size: 32, className: 'food-copy-plus' }));
    }

    // ----- Aktionen: Foto · Barcode · Suche (Benennung wie auf Heute und im Scanner; „Schnell“ lebt als Chip in der Zuletzt-Reihe und als Segment im Sheet) -----
    function buildActions() {
      return el('div', { class: 'food-actions' },
        button('Foto', { kind: 'primary', icon: 'camera', onClick: openPhoto }),
        button('Barcode', { kind: 'secondary', icon: 'barcode', onClick: openScan }),
        button('Suche', { kind: 'secondary', icon: 'search', onClick: () => openAdd({ segment: 'search' }) }));
    }

    // ----- Zuletzt: Abschnittstitel „ZULETZT“ (wie jede Overline auf der Seite) über der Chip-Reihe · 1 Tipp = eingetragen · Aufbau wie der Chip auf
    //       Heute (format.recentLabel): Name aus ganzen Wörtern (Tinte 15/600) + Menge als .chip-sub (13/600): Lebensmittel „Banane 120 g“, Gerichte ohne
    //       Lebensmittel (KI-Mahlzeit, Schnell-Eintrag) der Kern ohne Auslassung „Vollkornbrot ≈ 445 kcal“ (ein „…“ vor den kcal las sich wie abgeschnitten;
    //       Foto und kcal zeigen das Gericht), mit Foto als rundes 20-px-Bild vorn (img.chip-photo) · Chip „Schnell“ am Ende. Rückgabe: [Titel | null, Reihe] -----
    function buildRecent() {
      const items = recentFoods(10);
      const row = el('div', { class: 'chips chips-scroll food-recent', role: 'group', 'aria-label': 'Zuletzt' });
      for (const it of items) {
        const lab = recentLabel(it);
        const full = it.name || 'Eintrag';
        row.append(el('button', {
          class: 'chip food-chip', type: 'button', title: full, 'aria-label': `${full} ${lab.sub} hinzufügen`,
          onClick: () => { const entry = readdRecent(it, { date, meal: autoMeal(new Date()) }); toastAdded(entry); },
        }, it.favorite ? icon('star', { size: 14, fill: true }) : null,
        lab.photo ? el('img', { class: 'chip-photo', src: lab.photo, alt: '', decoding: 'async' }) : null,
        el('span', { class: 'food-chip-name' }, lab.name),
        el('span', { class: 'chip-sub food-chip-amt tnum' }, lab.sub)));
      }
      // „Schnell“ als neutraler Chip mit Blitz (Tinte) – Türkis bleibt auf diesem Screen Foto + dem Plus der laufenden Mahlzeit vorbehalten
      row.append(el('button', { class: 'chip food-chip-quick', type: 'button', onClick: () => openAdd({ segment: 'quick' }) }, icon('flash', { size: 16 }), el('span', null, 'Schnell')));
      return [items.length ? sectionTitle('Zuletzt') : null, row];
    }

    // ----- Mahlzeiten -----
    /** Links die Menge: „250 g“ · KI-Mahlzeit „3 Teile · 340 g“ · Schnell-Eintrag ohne Menge: keine Meta-Zeile */
    function entryMeta(e, food) {
      if (hasItems(e)) { const n = e.items.length; return `${n} ${n === 1 ? 'Teil' : 'Teile'}` + (e.grams ? ` · ${fmtAmount(e.grams, 'g')}` : ''); }
      return e.grams ? fmtAmount(e.grams, (food && food.unit) || 'g') : null;
    }
    /** Rechts die Nährwert-Spalte: „158 kcal“ (Tinte) über „28 g Protein“ (format.fmtMacro: ab 10 g ganzzahlig, darunter „1,3 g“ – dieselbe Zahl wie im
     *  Menge-Sheet) – kcal stehen in jeder Zeile an derselben Kante („≈ 445 kcal“ nur bei KI-Schätzung) */
    function entryNums(e) {
      return el('span', { class: 'food-row-nums' },
        el('span', { class: 'food-row-kcal' }, kcalOne(e)),
        el('span', { class: 'food-row-p' }, `${fmtMacro(e.protein)} Protein`));
    }
    /** Zeile: Bild · Name bis 2 Zeilen + Menge · Nährwert-Spalte. Vorn steht in JEDER Zeile der 44-px-Platz (Referenz 1: Liste mit Bildern): das Foto bzw.
     *  Produktbild, sonst (auch nach einem Ladefehler) die Glyphe seiner Lebensmittelgruppe (amountSheet.foodGlyph: Obst, Milchprodukt, Brot, Fleisch …,
     *  auch für KI-Schätzungen; ohne erkennbare Gruppe Funken – nie das Mikrofon, das gehört an den Aufnahmeknopf) – zeigt, was es ist, und hält alle
     *  Karten auf einer Textkante. */
    function entryRow(e) {
      const food = e.foodId ? store.food(e.foodId) : null;
      const title = el('span', null, e.name || 'Eintrag', e.brand ? el('span', { class: 'food-row-brand' }, e.brand) : null);
      const src = entryImage(e);
      const glyph = () => foodGlyph(e);
      return listRow({
        thumb: src ? foodImage(src, 'thumb food-thumb-44', null, 44, glyph) : glyph(),
        title, meta: entryMeta(e, food), right: entryNums(e), chevron: false, className: 'food-entry',
        onClick: () => openAmountSheet({ entry: e }),   // Einträge mit items → Mahlzeit-Sheet (Delegation im Menge-Sheet)
        onDelete: () => { const removed = removeEntry(e.id); if (removed) toastDeleted(removed); },
      });
    }
    /** Plus-Ring 32 px (44 px Trefferfläche, bündig an der Textkante) → Hinzufügen-Sheet mit vorgewählter Mahlzeit. Türkis NUR für die laufende
     *  Mahlzeit (activeMeal) – alle anderen neutral (--surface-2, Glyphe in Tinte): je Karte höchstens eine Akzent-Aktion. */
    let activeMeal = null;
    const addButton = (m) => {
      const on = m.id === activeMeal;
      return el('button', { class: 'food-meal-add' + (on ? ' is-active' : ''), type: 'button', 'aria-label': `Zu ${m.label} hinzufügen`, onClick: () => openAdd({ meal: m.id }) },
        iconRing('plus', { kind: on ? 'cta' : 'neutral', size: 32 })); // Strich 2.25 setzt icon() für Aktions-Glyphen selbst
    };
    /** Karte einer Mahlzeit MIT Einträgen: Kartentitel (.card-title 20/700 wie „Verlauf“, „Trainings“) über der Summe als leise Caption „420 kcal · 24 g Protein“
     *  (13/600 --muted-strong, food.css) – Summe der angezeigten Zeilenwerte ohne „≈“, in DERSELBEN Schreibweise wie die Zeilen darunter („28 g Protein“),
     *  nicht als Versal-Label (sonst stünde dieselbe Größe in einer Karte zweimal verschieden da) · Plus-Ring, darunter die Zeilen */
    function buildMeal(m, list) {
      const head = el('div', { class: 'food-meal-head' },
        el('div', { class: 'food-meal-titles' },
          el('h2', { class: 'card-title food-meal-name' }, m.label),
          el('div', { class: 'food-meal-sum tnum' }, `${fmtInt(sumShown(list, 'kcal'))} kcal · ${fmtMacro(sumShown(list, 'protein'))} Protein`)),
        addButton(m));
      return el('div', { class: 'card food-meal' }, head,
        el('div', { class: 'list food-meal-list' }, ...list.map((e) => entryRow(e))));
    }
    /** „↻ Wie gestern · 640 kcal“: Chip (34 px, 44 px Trefferfläche) = eine Aktion – keine Etikett-Pille; die kcal als .chip-sub wie jeder Chip-Zusatz.
     *  Name für VoiceOver/Sprachsteuerung beginnt mit dem sichtbaren Text („Wie gestern – Frühstück übernehmen, 640 kcal“). */
    function copyChip(m, prev) {
      const word = prevIsYesterday() ? 'Wie gestern' : 'Wie am Vortag';
      const kcal = kcalSum(prev); // Summe ohne „≈“
      return el('button', { class: 'chip food-copy-chip', type: 'button', 'aria-label': `${word} – ${m.label} übernehmen, ${kcal}`, onClick: () => copyFromYesterday(m.id) },
        icon('refresh', { size: 16 }), el('span', { class: 'food-copy-word' }, word), el('span', { class: 'chip-sub' }, kcal));
    }
    /** Alle leeren Mahlzeiten in EINER Karte statt drei fast leerer Karten; je Mahlzeit EINE Zeile Name · Plus-Ring (iOS-Leerzustand: eine Aussage, eine
     *  Aktion – das türkise Plus der laufenden Mahlzeit ist der eine Hinweis), darunter nur der Chip „Wie gestern“, wenn der Vortag für diese Mahlzeit
     *  etwas bietet. Den Leerstand („Noch nichts“, an Vortagen „Nichts eingetragen“) hört nur VoiceOver zwischen Name und Plus (.sr-only) – sichtbar stand er
     *  viermal untereinander. Davor der Abschnittstitel wie jede Overline der Seite: „MAHLZEITEN“ (ganz leerer Tag) bzw. „WEITERE MAHLZEITEN“. copy: false
     *  (die Karte „Wie gestern essen?“ steht schon darüber) → keine „Wie gestern“-Chips, die Karte ist der EINE Einstieg. Rückgabe: [Titel, Karte] */
    function buildRestMeals(meals, yesterdays, allEmpty, copy = true) {
      const none = date === today() ? 'Noch nichts' : 'Nichts eingetragen'; // „noch“ nur am laufenden Tag
      const rows = meals.map((m) => {
        const prev = copy ? yesterdays.filter((e) => mealOf(e) === m.id) : [];
        return el('div', { class: 'food-meal-row' + (prev.length ? ' has-copy' : '') },
          el('h3', { class: 'food-meal-row-name' }, m.label), // unter dem Abschnittstitel (h2) – im VoiceOver-Rotor eine Ebene tiefer
          prev.length ? copyChip(m, prev) : el('span', { class: 'sr-only' }, none),
          addButton(m));
      });
      return [sectionTitle(allEmpty ? 'Mahlzeiten' : 'Weitere Mahlzeiten'), el('div', { class: 'card food-meal food-meals-rest' }, ...rows)];
    }

    function build() {
      const settings = store.getSettings();
      const s = daySums(date);
      const entries = store.entriesOn(date).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
      const yesterdays = store.entriesOn(addDays(date, -1)).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
      activeMeal = date === today() ? autoMeal(new Date()) : null; // die laufende Mahlzeit bekommt das einzige türkise Plus (Vortage: keins)
      // EINE Hinweiskarte unter den Aktionen: am ganz leeren Tag mit Einträgen am Vortag „Wie gestern essen?“ (schnellste Aktion), sonst der Protein-Hinweis.
      // Solange diese Karte steht, tragen die leeren Mahlzeiten keine „Wie gestern“-Chips (ein Angebot, ein Einstieg); ab dem ersten Eintrag kommen sie zurück
      const copyDay = !entries.length && yesterdays.length > 0;
      const tip = copyDay ? buildCopyDay(yesterdays) : buildInsight();
      const parts = [buildHeader(), buildHero(settings, s), buildActions(), tip, ...buildRecent()];
      const rest = [];
      for (const m of MEALS) {
        const list = entries.filter((e) => mealOf(e) === m.id);
        if (list.length) parts.push(buildMeal(m, list)); else rest.push(m);
      }
      if (rest.length) parts.push(...buildRestMeals(rest, yesterdays, rest.length === MEALS.length, !copyDay));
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
