// GymDex – Hinzufügen-Sheet (SPEC §6.3 Suchen / §6.5 Schnell, Vertrag in DEV.md).
// Suchen: eigene Lebensmittel sofort (Name/Marke), ★ Favorit, Schnell-Hinzufügen mit letzter Menge, Internet-Suche
// (Open Food Facts) nur auf Tipp, eigenes Lebensmittel anlegen. Schnell: kcal/Protein-Stepper (+ KH/Fett), optional Foto-Schätzung.
// Schreibt Essen NUR über nutrition.js.

import * as store from '../core/store.js';
import { el, clear, button, iconButton, icon, stepper, chips, segmented, listRow, openSheet, debounce, morph } from '../core/ui.js';
import { saveFood, toggleFavorite, addEntry } from '../core/nutrition.js';
import { searchFoods } from '../core/off.js';
import { fmtInt } from '../core/format.js';
import { today } from '../core/dates.js';
import { MEALS, autoMeal, nameNorm, LIMITS } from '../core/constants.js';
import { aiStatus, estimateMeal } from '../core/ai.js';
import { fileToDataURL } from '../core/img.js';
import { openAmountSheet, toastAdded, fmtAmount, per100Short, foodImage, fixSheetClose } from './amountSheet.js';

const OFFLINE_MSG = 'Keine Verbindung – eigene Lebensmittel werden weiterhin gefunden';

/**
 * Hinzufügen-Sheet öffnen (Sheet full). segment: 'search' | 'quick'. onSaved(entry) nach jedem Eintrag über das Menge-Sheet
 * bzw. den Schnell-Eintrag; das Sheet schließt sich danach. Schnell-Hinzufügen in der Liste lässt das Sheet offen (mehrere nacheinander).
 */
export function openAddFoodSheet({ date = null, meal = null, segment = 'search', onSaved = null } = {}) {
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
  const segCtl = segmented({ items: [{ id: 'search', label: 'Suchen' }, { id: 'quick', label: 'Schnell' }], value: seg, onChange: (id) => { seg = id; show(); } });
  const search = buildSearch(ctx, done);
  const quick = buildQuick(ctx, done);
  h.setContent(el('div', { class: 'food-add-body' }, segCtl.el, search.el, quick.el));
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

  const input = el('input', { type: 'search', placeholder: 'Lebensmittel suchen…', inputmode: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', 'aria-label': 'Lebensmittel suchen' });
  /** Suchtext übernehmen; true = hat sich geändert (Reihenfolge und Online-Zustand werden zurückgesetzt) */
  function setQuery(nq) {
    if (nq === q) return false;
    q = nq; order = null; online = { state: 'idle', items: [], msg: '' };
    return true;
  }
  input.addEventListener('input', debounce(() => { if (setQuery(input.value.trim())) { renderLocal(); renderOnline(); } }, 120));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runOnline(); } });

  const localList = el('div', { class: 'list food-results' });
  const onlineBtn = button('Im Internet suchen', { kind: 'secondary', full: true, icon: 'search', onClick: runOnline });
  const onlineBox = el('div', { class: 'stack food-online' });
  const root = el('div', { class: 'food-panel' }, el('div', { class: 'food-search' }, icon('search', { size: 20 }), input), localList, onlineBtn, onlineBox);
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
  function metaLine(f) {
    const parts = [];
    if (f.brand) parts.push(f.brand);
    parts.push(per100Short(f));
    return parts.join(' · ');
  }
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
      thumb: foodImage(f.imageUrl, 'food-thumb', 'food-thumb food-thumb-ph', 40),
      title: f.name, meta: metaLine(f), right: el('div', { class: 'food-row-actions' }, star, add), chevron: false,
      onClick: () => openAmountSheet({ food: f, date: ctx.date, meal: ctx.meal, onSaved: done }),
    });
  }
  function renderLocal() {
    const list = localMatches();
    clear(localList);
    if (!list.length) {
      localList.append(el('div', { class: 'food-status' }, q
        ? 'Nichts Eigenes gefunden – such im Internet oder leg es selbst an.'
        : 'Noch keine eigenen Lebensmittel. Scanne einen Barcode, such im Internet oder leg eins an.'));
    } else {
      localList.append(el('div', { class: 'caption food-list-title' }, q ? 'Deine Treffer' : 'Deine Lebensmittel'));
      for (const f of list) localList.append(foodRow(f));
    }
    onlineBtn.disabled = q.length < 2;
  }
  function onlineRow(p) {
    return listRow({
      thumb: foodImage(p.imageUrl, 'food-thumb', 'food-thumb food-thumb-ph', 40),
      title: p.name, meta: metaLine(p), chevron: true,
      onClick: () => { const f = saveFood(p); if (f) openAmountSheet({ food: f, date: ctx.date, meal: ctx.meal, onSaved: done }); },
    });
  }
  function renderOnline() {
    clear(onlineBox);
    if (online.state === 'loading') onlineBox.append(el('div', { class: 'food-status' }, el('span', { class: 'spinner' }), el('span', null, 'Suche im Internet…')));
    else if (online.state === 'error' || (online.state === 'done' && !online.items.length)) onlineBox.append(el('div', { class: 'food-status' }, online.msg));
    else if (online.state === 'done') onlineBox.append(el('div', { class: 'caption food-list-title' }, 'Open Food Facts'), el('div', { class: 'list' }, ...online.items.map(onlineRow)));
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
function buildQuick(ctx, done) {
  const labeled = (label, node) => el('div', { class: 'field' }, el('div', { class: 'stepper-label' }, label), node);
  const nameIn = el('input', { type: 'text', placeholder: 'Name (optional, z. B. Döner)', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Name', onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  const kcalSt = stepper({ value: 500, step: 50, min: 0, max: LIMITS.kcal.max, decimals: 0, unit: 'kcal', size: 'md', title: 'Kalorien' });
  const protSt = stepper({ value: 30, step: 5, min: 0, max: 500, decimals: 0, unit: 'g', size: 'md', title: 'Protein' });
  const carbSt = stepper({ value: 0, step: 5, min: 0, max: 1000, decimals: 0, unit: 'g', size: 'sm', title: 'Kohlenhydrate' });
  const fatSt = stepper({ value: 0, step: 5, min: 0, max: 500, decimals: 0, unit: 'g', size: 'sm', title: 'Fett' });
  const more = el('div', { class: 'food-quick-grid', hidden: true }, labeled('Kohlenhydrate', carbSt.el), labeled('Fett', fatSt.el));
  const moreBtn = button('KH / Fett ergänzen', { kind: 'text', size: 'sm', icon: 'chevronDown', onClick: expand });
  function expand() { more.hidden = false; moreBtn.hidden = true; }
  const mealChips = chips({ items: MEALS, value: ctx.meal || autoMeal(new Date()) });
  const note = el('div', { class: 'food-status', hidden: true });

  let photoRow = null;
  if (aiStatus().ready) {
    const fileIn = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: (ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (f) estimate(f); } });
    const photoBtn = button('Foto schätzen', { kind: 'secondary', size: 'sm', icon: 'camera', onClick: () => fileIn.click() });
    photoRow = el('div', { class: 'hstack' }, photoBtn, fileIn);
    // Schätzung befüllt nur die Felder – gespeichert wird erst mit „Hinzufügen“ (SPEC §6.5)
    async function estimate(file) {
      photoBtn.disabled = true; note.hidden = false; note.replaceChildren(el('span', { class: 'spinner' }), el('span', null, 'Schätze…'));
      try {
        const url = await fileToDataURL(file, { max: 1024, quality: 0.85 });
        const r = await estimateMeal(url);
        if (!nameIn.value.trim() && r.name) nameIn.value = r.name;
        kcalSt.set(r.kcal, { silent: true }); protSt.set(r.protein, { silent: true });
        if (r.carbs || r.fat) { expand(); carbSt.set(r.carbs, { silent: true }); fatSt.set(r.fat, { silent: true }); }
        note.textContent = `Geschätzt für ca. ${fmtInt(r.grams)} g – Werte prüfen, dann Hinzufügen.`;
      } catch (e) {
        note.textContent = (e && e.message) || 'Schätzung nicht möglich.';
      }
      photoBtn.disabled = false;
    }
  }

  const root = el('div', { class: 'food-panel', hidden: true }, nameIn, photoRow, note, labeled('Kalorien', kcalSt.el), labeled('Protein', protSt.el), moreBtn, more, mealChips.el);
  const footer = button('Hinzufügen', {
    kind: 'primary', full: true,
    onClick: () => {
      const entry = addEntry({ name: nameIn.value, kcal: kcalSt.get(), protein: protSt.get(), carbs: carbSt.get(), fat: fatSt.get(), grams: null, date: ctx.date, meal: mealChips.get() });
      toastAdded(entry);
      done(entry);
    },
  });
  return { el: root, footer, destroy: () => {} };
}
