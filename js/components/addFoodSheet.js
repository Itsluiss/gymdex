// GymDex – Hinzufügen-Sheet (SPEC §6.3 Suchen / §6.5 Schnell, Redesign §3.9, Vertrag in DEV.md).
// Kopf: „Foto schätzen“ (schließt das Sheet, öffnet den Scanner im Essen-Modus → Mahlzeit-Sheet). Suchen: eigene Lebensmittel sofort
// (Name + Marke in der Titelzeile, Meta „63 kcal · 11 g Protein“ – die Basis steht EINMAL in der Overline der Liste „DEINE LEBENSMITTEL · JE 100 G“,
// links bei den Werten statt rechts über den Portions-Knöpfen; Kopf + Liste als Overline-Gruppe; JEDE Zeile mit 40-px-Kachel vorn wie die Mahlzeit-Zeilen
// auf „Essen“: Produktbild, sonst die Glyphe der Lebensmittelgruppe (amountSheet.foodGlyph) – bis 360 px entfällt die Glyphen-Spalte einer Liste ganz ohne
// Produktbilder (food.css .no-img), Namen auf einer Kante), rechts eine feste Spalte ★ Favorit · Schnell-Hinzufügen mit letzter Menge (88 px, mittig),
// Internet-Suche (Open Food Facts) nur auf Tipp, eigenes Lebensmittel
// anlegen. Schnell: Overline-Gruppen „KALORIEN“/„PROTEIN“ mit Steppern „500 kcal“/„30 g“ (Einheit an der Zahl, + KH/Fett), Primärknopf mit Ziel und
// Ergebnis „Zu Mittag hinzufügen · 500 kcal“ (bis 360 px „Hinzufügen · 500 kcal“) wie im Menge- und Mahlzeit-Sheet – folgt kcal-Stepper und
// Mahlzeit-Chips –, `prefill` aus dem Mahlzeit-Sheet („Selbst eintragen“, Redesign §4.2.8); die frühere Datei-Foto-Schätzung im
// Schnell-Segment entfällt (estimateMeal nutzt nur noch das Mahlzeit-Sheet). Schreibt Essen NUR über nutrition.js.

import * as store from '../core/store.js';
import { navigate } from '../core/router.js';
import { el, clear, button, iconButton, icon, stepper, chips, segmented, listRow, openSheet, debounce, morph, label, overline, subUnit } from '../core/ui.js';
import { saveFood, toggleFavorite, addEntry, updateEntry } from '../core/nutrition.js';
import { searchFoods } from '../core/off.js';
import { fmtInt, ELLIPSIS } from '../core/format.js';
import { today } from '../core/dates.js';
import { MEALS, autoMeal, nameNorm, LIMITS } from '../core/constants.js';
import { openAmountSheet, toastAdded, fmtAmount, per100Short, foodImage, foodGlyph, fixSheetClose, setCtaLabel } from './amountSheet.js';

const OFFLINE_MSG = 'Keine Verbindung – eigene Lebensmittel werden weiterhin gefunden';
/** Basis der Nährwerte einer Liste als Knoten: „je 100 g“ · „je 100 ml“ · gemischt „je 100 g/ml“ (die Einheit zeigt dann die „+ 250 ml“-Pille) – die Einheit
 *  als ui.subUnit: in der Versal-Overline läuft sie versal mit wie jede Einheit einer Versal-Zeile („JE 100 G“, Referenz 2 „OF 2 130 KCAL“) */
function basisParts(list) {
  const units = new Set(list.map((f) => ((f && f.unit) === 'ml' ? 'ml' : 'g')));
  return ['je 100 ', subUnit(units.size > 1 ? 'g/ml' : units.has('ml') ? 'ml' : 'g')];
}
/** Sektionskopf-Inhalt (erstes Kind einer .overline-group): EINE Overline „DEINE LEBENSMITTEL · JE 100 G“ – die Basis gehört zu den Werten in der Meta-Zeile
 *  links, nicht als rechter Spaltenkopf über die Portions-Knöpfe „+ 120 g“ */
const listHeadParts = (title, list) => [label(list.length ? [`${title} · `, ...basisParts(list)] : title, 'overline')];
/** Bild-Kachel vorn in JEDER Zeile (wie die Mahlzeit-Zeilen auf „Essen“, Referenz 1: Liste mit Bildern): 40 px, --surface-2, Radius 12 (.food-thumb) mit dem
 *  Produktbild, sonst – auch nach einem Ladefehler – der Glyphe seiner Lebensmittelgruppe (amountSheet.foodGlyph, 20 px; ohne Gruppe der Anfangsbuchstabe).
 *  Eine Liste ganz ohne Produktbilder trägt .no-img: bis 360 px blendet food.css dort die Glyphen-Spalte aus – neben ★ und „+ 250 g“ blieben Name und
 *  „372 kcal · 14 g Protein“ sonst nur 94 px (320 px). Treffer aus dem Internet haben rechts nur den Chevron und behalten die Kachel immer. */
const listHasImages = (list) => list.some((f) => f && f.imageUrl);
const rowGlyph = (f) => foodGlyph(f, { size: 40, className: 'food-thumb', phClass: 'food-thumb food-thumb-ph' });
const rowThumb = (f) => (f && f.imageUrl ? foodImage(f.imageUrl, 'food-thumb', null, 40, () => rowGlyph(f)) : rowGlyph(f));

/**
 * Hinzufügen-Sheet öffnen (Sheet full). segment: 'search' | 'quick'. onSaved(entry) nach jedem Eintrag über das Menge-Sheet
 * bzw. den Schnell-Eintrag; das Sheet schließt sich danach. Schnell-Hinzufügen in der Liste lässt das Sheet offen (mehrere nacheinander).
 * prefill = { name, kcal, protein, carbs, fat, grams, photoThumb } (alle optional) belegt das Schnell-Segment vor (Mahlzeit-Sheet „Selbst eintragen“).
 */
export function openAddFoodSheet({ date = null, meal = null, segment = 'search', onSaved = null, prefill = null } = {}) {
  const ctx = { date: date || today(), meal: meal && MEALS.some((m) => m.id === meal) ? meal : null, onSaved };
  let seg = segment === 'quick' ? 'quick' : 'search';
  const h = openSheet({ title: 'Essen hinzufügen', size: 'full', className: 'food-add' });
  fixSheetClose(h);
  const done = (entry) => {
    try { ctx.onSaved && ctx.onSaved(entry); } catch (e) { console.error('[addFoodSheet] onSaved', e); }
    // Erst nach dem darüber liegenden Menge-Sheet schließen: so ist beim letzten Schließen sheetCount() 0
    // (der Scanner hängt sein resume() an h.closed) und der Fokus-Zustand (inert) wird sauber aufgehoben.
    queueMicrotask(() => h.close('saved'));
  };
  // „Foto schätzen“ (Redesign §3.9): Sheet schließen, Scanner im Essen-Modus am Zieltag (+ Mahlzeit) öffnen → Mahlzeit-Sheet
  const photoBtn = button('Foto schätzen', {
    kind: 'secondary', full: true, icon: 'camera', className: 'food-photo-btn',
    onClick: () => { const target = '/scan/essen/' + ctx.date + (ctx.meal ? '/' + ctx.meal : ''); h.close('photo'); navigate(target); },
  });
  const segCtl = segmented({ items: [{ id: 'search', label: 'Suchen' }, { id: 'quick', label: 'Schnell' }], value: seg, onChange: (id) => { seg = id; show(); } });
  const search = buildSearch(ctx, done);
  const quick = buildQuick(ctx, done, prefill);
  h.setContent(el('div', { class: 'food-add-body' }, photoBtn, segCtl.el, search.el, quick.el));
  function show() {
    search.el.hidden = seg !== 'search';
    quick.el.hidden = seg !== 'quick';
    h.setFooter(seg === 'search' ? search.footer : quick.footer);
  }
  show();
  if (seg === 'search') setTimeout(() => search.focus(), 320); // einzige erlaubte Autofokus-Stelle (SPEC §0.3)
  h.closed.then(() => { search.destroy(); quick.destroy(); });
  return h;
}

// ---------- Suchen ----------
function buildSearch(ctx, done) {
  let q = '';            // aktueller Suchtext (getrimmt)
  let order = null;      // Reihenfolge der lokalen Treffer (bleibt stabil, solange der Suchtext gleich ist)
  let onlineToken = 0;
  let online = { state: 'idle', items: [], msg: '' };
  let holdTimer = 0;     // während des Erfolgs-Morphs (+ 300 g) die Liste nicht neu aufbauen, sonst verschwindet der Haken sofort

  const input = el('input', { type: 'search', placeholder: `Lebensmittel suchen${ELLIPSIS}`, inputmode: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', 'aria-label': 'Lebensmittel suchen' });
  /** Suchtext übernehmen; true = hat sich geändert (Reihenfolge und Online-Zustand werden zurückgesetzt) */
  function setQuery(nq) {
    if (nq === q) return false;
    q = nq; order = null; online = { state: 'idle', items: [], msg: '' };
    return true;
  }
  input.addEventListener('input', debounce(() => { if (setQuery(input.value.trim())) { renderLocal(); renderOnline(); } }, 120));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runOnline(); } });

  // Treffer als Overline-Gruppen (Kopf 8 px über der Liste, 16 px zum Block davor – wie jede Overline in Sheets)
  const localHead = el('div', { class: 'food-list-head', hidden: true });
  const localList = el('div', { class: 'list food-results' });
  const onlineBtn = button('Im Internet suchen', { kind: 'secondary', full: true, icon: 'search', onClick: runOnline });
  const onlineBox = el('div', { class: 'overline-group food-online', hidden: true });
  const root = el('div', { class: 'food-panel' }, el('div', { class: 'food-search' }, icon('search', { size: 20 }), input),
    el('div', { class: 'overline-group food-local' }, localHead, localList), onlineBtn, onlineBox);
  const footer = button('Eigenes Lebensmittel anlegen', { kind: 'text', full: true, icon: 'plus', onClick: () => openAmountSheet({ manual: true, date: ctx.date, meal: ctx.meal, onSaved: done }) });

  const rank = (f, nq) => { const n = nameNorm(f.name); return n.startsWith(nq) ? 0 : n.includes(nq) ? 1 : 2; };
  function localMatches() {
    const nq = nameNorm(q);
    let list = store.state.foods.filter((f) => f && f.name);
    if (nq) list = list.filter((f) => nameNorm(f.name).includes(nq) || nameNorm(f.brand || '').includes(nq) || (f.barcode && String(f.barcode).includes(nq)));
    list.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (b.lastUsed || 0) - (a.lastUsed || 0) || a.name.localeCompare(b.name, 'de'));
    if (nq) list.sort((a, b) => rank(a, nq) - rank(b, nq)); // stabil: innerhalb gleicher Stufe bleibt die Reihenfolge
    list = list.slice(0, nq ? 30 : 20);
    if (order) { const idx = new Map(order.map((id, i) => [id, i])); list.sort((a, b) => (idx.has(a.id) ? idx.get(a.id) : 1e9) - (idx.has(b.id) ? idx.get(b.id) : 1e9)); }
    else order = list.map((f) => f.id);
    return list;
  }
  /** Titelzeile: Name + Marke klein daneben (wie die Mahlzeit-Zeilen auf „Essen“) – die Meta-Zeile bleibt so für die Nährwerte frei */
  const titleOf = (f) => el('span', null, f.name, f.brand ? el('span', { class: 'food-row-brand' }, f.brand) : null);
  /** Store-Änderungen für `ms` nur vormerken; danach einmal neu aufbauen */
  function hold(ms) { clearTimeout(holdTimer); holdTimer = setTimeout(() => { holdTimer = 0; renderLocal(); }, ms); }
  function foodRow(f) {
    const grams = f.lastGrams || f.servingG || 100;
    const starLabel = () => (f.favorite ? 'Favorit entfernen' : 'Als Favorit markieren');
    const star = iconButton('star', {
      label: starLabel(), fill: !!f.favorite, className: 'food-star' + (f.favorite ? ' on' : ''),
      onClick: (e) => { e.stopPropagation(); toggleFavorite(f.id); paintStar(); },
    });
    // sofort umfärben – die Liste wird während eines laufenden Morphs nicht neu aufgebaut
    function paintStar() {
      star.classList.toggle('on', !!f.favorite);
      star.setAttribute('aria-label', starLabel()); star.title = starLabel();
      const svg = star.querySelector('svg'); if (svg) svg.setAttribute('fill', f.favorite ? 'currentColor' : 'none');
    }
    const add = el('button', {
      class: 'btn btn-secondary btn-sm food-quick-add tnum', type: 'button', 'aria-label': `${fmtAmount(grams, f.unit)} ${f.name} hinzufügen`,
      onClick: (e) => {
        e.stopPropagation();
        hold(950); // addEntry ändert lastGrams/lastUsed → 'foods'-Event; der Neuaufbau würde den Morph-Knopf sofort ersetzen
        const entry = addEntry({ food: f, grams, date: ctx.date, meal: ctx.meal || autoMeal(new Date()) });
        toastAdded(entry);
        morph(add, '', { ms: 900 });
      },
    }, `+ ${fmtAmount(grams, f.unit)}`);
    return listRow({
      thumb: rowThumb(f),
      title: titleOf(f), meta: per100Short(f, { basis: false }), right: el('div', { class: 'food-row-actions' }, star, add), chevron: false,
      onClick: () => openAmountSheet({ food: f, date: ctx.date, meal: ctx.meal, onSaved: done }),
    });
  }
  function renderLocal() {
    const list = localMatches();
    clear(localList);
    localHead.replaceChildren(...listHeadParts(q ? 'Deine Treffer' : 'Deine Lebensmittel', list)); // Sektions-Overline (.label) mit Basis „· JE 100 G“
    localHead.hidden = !list.length;
    if (!list.length) {
      localList.append(el('div', { class: 'food-status' }, q
        ? 'Nichts Eigenes gefunden – such im Internet oder leg es selbst an.'
        : 'Noch keine eigenen Lebensmittel. Tipp oben einen Namen für die Internet-Suche oder leg eins an.'));
    } else {
      for (const f of list) localList.append(foodRow(f));
    }
    localList.classList.toggle('no-img', !listHasImages(list)); // ohne ein Produktbild: Glyphen-Spalte bis 360 px aus (food.css)
    onlineBtn.hidden = q.length < 2; // erst ab 2 Zeichen – kein dauerhaft ausgegrauter Knopf unter der Liste
  }
  function onlineRow(p) {
    return listRow({
      thumb: rowThumb(p),
      title: titleOf(p), meta: per100Short(p, { basis: false }), chevron: true,
      onClick: () => { const f = saveFood(p); if (f) openAmountSheet({ food: f, date: ctx.date, meal: ctx.meal, onSaved: done }); },
    });
  }
  function renderOnline() {
    clear(onlineBox);
    if (online.state === 'loading') onlineBox.append(el('div', { class: 'food-status' }, el('span', { class: 'spinner' }), el('span', null, `Suche im Internet${ELLIPSIS}`)));
    else if (online.state === 'error' || (online.state === 'done' && !online.items.length)) onlineBox.append(el('div', { class: 'food-status' }, online.msg));
    else if (online.state === 'done') {
      onlineBox.append(el('div', { class: 'food-list-head' }, ...listHeadParts('Open Food Facts', online.items)), el('div', { class: 'list food-online-list' }, ...online.items.map(onlineRow)));
    }
    onlineBox.hidden = !onlineBox.childNodes.length; // leer (noch nicht gesucht): keine Lücke im Spaltenabstand
  }
  async function runOnline() {
    const query = input.value.trim();
    if (query.length < 2) { input.focus(); return; }
    if (setQuery(query)) renderLocal(); // Enter vor Ablauf der Eingabe-Verzögerung: lokale Treffer sofort nachziehen
    const token = ++onlineToken;
    online = { state: 'loading', items: [], msg: '' }; renderOnline();
    try {
      const items = await searchFoods(query);
      if (token !== onlineToken) return;
      online = { state: 'done', items, msg: items.length ? '' : 'Keine Treffer' };
    } catch (e) {
      if (token !== onlineToken) return;
      online = { state: 'error', items: [], msg: OFFLINE_MSG };
    }
    renderOnline();
  }

  const off = store.onStores(['foods'], () => { if (!holdTimer) renderLocal(); });
  renderLocal(); renderOnline();
  return {
    el: root, footer,
    focus: () => { try { input.focus({ preventScroll: true }); } catch { input.focus(); } },
    destroy: () => { off(); onlineToken++; clearTimeout(holdTimer); holdTimer = 0; },
  };
}

// ---------- Schnell ----------
/** prefill (optional) aus dem Mahlzeit-Sheet: Name/Werte vorbelegt, Gramm und Foto-Thumb werden mit dem Eintrag gespeichert. Nie Auto-Save. */
function buildQuick(ctx, done, prefill = null) {
  const p = prefill && typeof prefill === 'object' ? prefill : {};
  const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const whole = (v) => (n(v) === null ? null : Math.round(n(v))); // Stepper laufen mit decimals 0 – Vorbelegung (round1 aus itemTotals) auf ganze Zahlen, sonst weicht der gespeicherte Wert von der Anzeige ab
  const prefilled = !!(p.name || n(p.kcal) !== null || n(p.protein) !== null || n(p.carbs) !== null || n(p.fat) !== null);
  const grams = n(p.grams) > 0 ? Math.round(n(p.grams)) : null;
  const photoThumb = typeof p.photoThumb === 'string' && p.photoThumb ? p.photoThumb : null;
  // Overline-Gruppen wie „MENGE“/„MAHLZEIT“ im Menge-Sheet (Label 8 px über dem Stepper, 16 px zum Block davor)
  const nameIn = el('input', { type: 'text', placeholder: 'Name (optional, z. B. Döner)', value: p.name ? String(p.name) : '', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name', onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  // Große Stepper: Einheit an der Zahl („500 kcal“, „30 g“); die kleinen KH/Fett-Stepper im Zwei-Spalten-Raster behalten sie darunter („g“, food.css)
  let footer = null; // Primärknopf (unten) – nennt Ziel und Ergebnis „Zu Mittag hinzufügen · 500 kcal“ und folgt kcal-Stepper und Mahlzeit-Chips
  let mealChips = null;
  const paintCta = () => setCtaLabel(footer, 'Hinzufügen', kcalSt.get(), { meal: mealChips ? mealChips.get() : null });
  const kcalSt = stepper({ value: whole(p.kcal) ?? 500, step: 50, min: 0, max: LIMITS.kcal.max, decimals: 0, unit: 'kcal', size: 'md', title: 'Kalorien', unitInline: true, onChange: paintCta });
  const protSt = stepper({ value: whole(p.protein) ?? 30, step: 5, min: 0, max: 500, decimals: 0, unit: 'g', size: 'md', title: 'Protein', unitInline: true });
  const carbSt = stepper({ value: whole(p.carbs) ?? 0, step: 5, min: 0, max: 1000, decimals: 0, unit: 'g', size: 'sm', title: 'Kohlenhydrate' });
  const fatSt = stepper({ value: whole(p.fat) ?? 0, step: 5, min: 0, max: 500, decimals: 0, unit: 'g', size: 'sm', title: 'Fett' });
  const more = el('div', { class: 'food-quick-grid', hidden: true }, overline('Kohlenhydrate', carbSt.el), overline('Fett', fatSt.el));
  const moreBtn = button('KH / Fett ergänzen', { kind: 'text', size: 'sm', icon: 'chevronDown', onClick: expand });
  function expand() { more.hidden = false; moreBtn.hidden = true; }
  if (n(p.carbs) || n(p.fat)) expand();
  mealChips = chips({ items: MEALS, value: ctx.meal || autoMeal(new Date()), onChange: paintCta });
  mealChips.el.setAttribute('role', 'group'); mealChips.el.setAttribute('aria-label', 'Mahlzeit');
  const mealPick = overline('Mahlzeit', mealChips.el); // „MAHLZEIT“ über den Chips wie im Menge-/Mahlzeit-Sheet
  mealPick.classList.add('food-meal-pick');
  // Kopfzeile: Foto-Thumb (falls aus dem Mahlzeit-Sheet) + Name; Hinweis nur bei Vorbelegung
  const head = el('div', { class: 'food-quick-head' }, photoThumb ? foodImage(photoThumb, 'thumb food-thumb-44', 'thumb thumb-placeholder food-thumb-44', 44) : null, nameIn);
  const note = prefilled ? el('div', { class: 'caption tnum' }, `Aus der Foto-Schätzung übernommen${grams ? ` · ca. ${fmtInt(grams)} g` : ''} – Werte prüfen, dann Hinzufügen.`) : null;

  const root = el('div', { class: 'food-panel', hidden: true }, head, note, overline('Kalorien', kcalSt.el), overline('Protein', protSt.el), moreBtn, more, mealPick);
  footer = button('Hinzufügen', {
    kind: 'primary', full: true,
    onClick: () => {
      const entry = addEntry({ name: nameIn.value, kcal: kcalSt.get(), protein: protSt.get(), carbs: carbSt.get(), fat: fatSt.get(), grams, date: ctx.date, meal: mealChips.get() });
      if (entry && photoThumb) updateEntry(entry.id, { photoThumb, source: 'manual' }); // Foto-Thumb bleibt am Eintrag (Liste zeigt es als Thumb)
      toastAdded(entry);
      done(entry);
    },
  });
  paintCta();
  return { el: root, footer, destroy: () => {} };
}
