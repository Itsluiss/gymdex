// GymDex – Maschinen-Detail (SPEC §4): Hero-Foto, Name (Inline-Umbenennen), Level, Statistik-Kacheln, Trend,
// Verlaufs-Chart, Rekorde, Satz-Historie (ändern/löschen), feste Leiste „Satz loggen“, ···-Menü
// (Umbenennen · Foto ändern · Muskeln & Kategorie · Schrittweite · Zusammenführen · Löschen).
import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, page, header, card, cardTitle, caption, button, iconButton, icon, openSheet, confirmDialog, toast, stepper, chips, segmented, statTile, listRow, settingRow, svgLine } from '../core/ui.js';
import { machineStats } from '../core/stats.js';
import { deleteSet, restoreSet, updateSet, deleteMachine, restoreMachine, mergeMachines, findMachineByName, createMachine, syncDayType } from '../core/workout.js';
import { MUSCLES, CATEGORIES, LIMITS, nameNorm, typeLabel } from '../core/constants.js';
import { today, fmtDay, fmtRel } from '../core/dates.js';
import { fmtSet, fmtKg, fmtInt, fmtVolume, fmtNum } from '../core/format.js';
import { fileToDataURL } from '../core/img.js';
import { captureAll } from '../core/camera.js';
import { openSetSheet } from '../components/setSheet.js';
import { openMachinePicker } from '../components/machinePicker.js';

const STEP_OPTIONS = [1, 2.5, 5];
const METRICS = [{ id: 'weight', label: 'Gewicht' }, { id: 'e1rm', label: 'e1RM' }, { id: 'volume', label: 'Volumen' }];
const CARDIO_METRICS = [{ id: 'weight', label: 'Stufe' }, { id: 'minutes', label: 'Minuten' }];   // Cardio (should): weight = Stufe, reps = Minuten
const CHART_SESSIONS = 12;   // letzte 12 Trainings im Chart
const HISTORY_PREVIEW = 8;   // Trainings in der Historie, bevor „Alle anzeigen“ nötig ist

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const shortDay = (d) => (d ? fmtDay(d, { weekday: false }) : null);
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && s <= today();
const isCardio = (mm) => !!mm && mm.category === 'Cardio';
/** Satz-Text; Cardio: Stufe/Minuten statt kg/Wdh. – gleiche Darstellung wie im Satz-Sheet */
function fmtSetFor(mm, weight, reps, long = false) {
  if (isCardio(mm)) return long ? `Stufe ${fmtNum(weight, 0)} · ${fmtInt(reps)} Min.` : `St. ${fmtNum(weight, 0)} · ${fmtInt(reps)} min`;
  return fmtSet(weight, reps, long);
}
const sessionMinutes = (se) => se.sets.reduce((a, s) => a + (Number(s.reps) || 0), 0);

export default {
  name: 'dexDetail',
  title: 'Maschine',
  render(root, params) {
    const id = params && params[0];
    if (!id || !store.machine(id)) { router.navigate('/dex', { replace: true }); return undefined; }

    let leaving = false;        // wir verlassen den Screen selbst (Löschen/Zusammenführen) → kein Auto-Redirect
    let metric = 'weight';      // Chart-Reihe (bleibt über Re-Renders erhalten)
    let historyAll = false;     // Historie komplett ausgeklappt?
    let nameWrap = null, nameBtn = null;

    const pageEl = page();
    pageEl.classList.add('dex-detail');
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

      const hdr = header({
        title: mm.name, back: 'Dex', onBack: () => router.back('/dex'), large: false,
        right: iconButton('more', { label: 'Mehr', onClick: openMenu }),
      });
      const hero = mm.photo
        ? el('img', { class: 'photo-hero', src: mm.photo, alt: '', decoding: 'async' })
        : el('div', { class: 'photo-hero dex-hero-placeholder' }, icon('dumbbell', { size: 48 }));

      // Titel: Name (Tipp → umbenennen) + Chips (Muskeln, Kategorie; Tipp → Sheet zum Ändern)
      nameBtn = el('button', { class: 'dex-name', type: 'button', title: 'Umbenennen', 'aria-label': `${mm.name} – umbenennen`, onClick: () => startRename() },
        el('span', null, mm.name), icon('edit', { size: 16 }));
      nameWrap = el('div', { class: 'dex-name-wrap' }, nameBtn);
      const chipEls = (mm.muscles || []).map((x) => el('span', { class: 'chip' }, x));
      if (mm.category) chipEls.push(el('span', { class: 'chip dex-chip-cat' }, mm.category));
      const chipRow = el('button', { class: 'chips chips-wrap dex-chips-ro', type: 'button', 'aria-label': 'Muskeln & Kategorie ändern', onClick: () => openMusclesSheet() },
        chipEls.length ? chipEls : el('span', { class: 'chip chip-action' }, 'Muskeln hinzufügen'));
      const titleBlock = el('div', { class: 'dex-title' }, nameWrap, chipRow);

      // Level (SPEC §10)
      const levelCard = card(el('div', { class: 'dex-level' },
        el('div', { class: 'dex-level-title' }, `Level ${lv.level}`),
        el('div', { class: 'track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(lv.progress * 100)) },
          el('div', { class: 'fill accent', style: { width: (lv.progress * 100).toFixed(1) + '%' } })),
        caption(`${fmtInt(lv.xp)} / ${fmtInt(lv.next)} XP · 1 XP je 10 kg bewegt`)));

      // 4 Kacheln + Trend (SPEC §4.5/4.6)
      const cardio = isCardio(mm);
      const tiles = el('div', { class: 'stat-grid' },
        statTile({ label: cardio ? 'Höchste Stufe' : 'Rekord', value: best ? fmtSetFor(mm, best.weight, best.reps, true) : '—', sub: best ? shortDay(best.date) : 'noch kein Satz' }),
        cardio
          ? statTile({ label: 'Minuten', value: hasSets ? fmtInt(st.totalReps) : '—', sub: 'gesamt' })
          : statTile({ label: 'e1RM', value: st.e1RM !== null ? `${fmtInt(st.e1RM)} kg` : '—', sub: st.e1RM !== null ? 'geschätzt' : 'ab 1–10 Wdh.' }),
        statTile({ label: 'Trainings', value: hasSets ? fmtInt(st.sessionCount) : '—', sub: st.lastDate ? `zuletzt ${fmtRel(st.lastDate)}` : 'noch keins' }),
        cardio
          ? statTile({ label: 'Ø Minuten', value: hasSets ? fmtInt(st.totalReps / st.sessionCount) : '—', sub: 'je Training' })
          : statTile({ label: 'Volumen', value: hasSets ? fmtVolume(st.totalVolume) : '—', sub: 'gesamt' }));
      const dir = st.trend.dir;
      const trendIcon = dir === 'up' ? 'arrowUp' : dir === 'down' ? 'arrowDown' : dir === 'flat' ? 'minus' : 'info';
      const trend = el('div', { class: 'dex-trend' }, icon(trendIcon, { size: 18 }), el('span', null, st.trend.text));
      const statsCard = card(tiles, trend);

      // Chart „Verlauf“ (SPEC §4.7)
      const metrics = cardio ? CARDIO_METRICS : METRICS;
      if (!metrics.some((x) => x.id === metric)) metric = metrics[0].id;
      const chartHost = el('div', { class: 'dex-chart' }, chartNode(st, mm));
      const seg = segmented({ items: metrics, value: metric, onChange: (v) => { metric = v; chartHost.replaceChildren(chartNode(st, mm)); } });
      const chartCard = card(
        cardTitle('Verlauf', st.sessionCount >= 2 ? caption(`letzte ${plural(Math.min(CHART_SESSIONS, st.sessionCount), 'Training', 'Trainings')}`) : null),
        hasSets ? seg.el : null,
        chartHost);

      // Rekorde (SPEC §4.8)
      let recordsCard = null;
      if (hasSets && cardio) {
        const longest = st.sessions.reduce((b, se) => (sessionMinutes(se) > sessionMinutes(b) ? se : b), st.sessions[0]);
        recordsCard = card(cardTitle('Rekorde'), el('div', { class: 'list dex-records' },
          listRow({ title: 'Höchste Stufe', meta: shortDay(best.date), right: fmtSetFor(mm, best.weight, best.reps, true), chevron: false }),
          listRow({ title: 'Längstes Training', meta: shortDay(longest.date), right: `${fmtInt(sessionMinutes(longest))} Min.`, chevron: false })));
      } else if (hasSets) {
        recordsCard = card(cardTitle('Rekorde'), el('div', { class: 'list dex-records' },
          listRow({ title: 'Schwerster Satz', meta: shortDay(best.date), right: fmtSet(best.weight, best.reps, true), chevron: false }),
          listRow({
            title: 'Bestes e1RM',
            meta: st.bestE1RM.value !== null ? shortDay(st.bestE1RM.date) : 'kein Satz mit 1–10 Wdh.',
            right: st.bestE1RM.value !== null ? `${fmtInt(st.bestE1RM.value)} kg` : '—', chevron: false,
          }),
          listRow({ title: 'Bestes Volumen (Training)', meta: shortDay(st.bestSessionVolume.date), right: fmtVolume(st.bestSessionVolume.value), chevron: false })));
      }

      // Historie (SPEC §4.9)
      const historyCard = hasSets ? historyNode(st, mm) : null;

      // Feste Leiste unten (SPEC §4.10)
      const bottom = el('div', { class: 'dex-bottom' }, el('div', { class: 'dex-bottom-inner' },
        button('Satz loggen', { kind: 'primary', icon: 'plus', onClick: () => openSetSheet({ machineId: id }) }),
        el('button', { class: 'dex-cam-btn', type: 'button', 'aria-label': 'Maschine scannen', title: 'Scannen', onClick: () => router.navigate('/scan/maschine') }, icon('camera', { size: 24 }))));

      pageEl.replaceChildren(...[hdr, hero, titleBlock, levelCard, statsCard, chartCard, recordsCard, historyCard, bottom].filter(Boolean));
    }

    /** Linienchart über die letzten 12 Trainings – bestes Gewicht / bestes e1RM / Volumen je Training, PR-Training = gefüllter Punkt. */
    function chartNode(st, mm) {
      if (!st.totalSets) return el('div', { class: 'chart-empty' }, 'Noch kein Satz. Tippe auf „Satz loggen“.');
      if (st.sessionCount < 2) return el('div', { class: 'chart-empty' }, 'Erstes Training gespeichert. Ab dem 2. siehst du hier deinen Verlauf.');
      let series = st.sessions.slice(-CHART_SESSIONS);
      let val, yFormat;
      if (metric === 'e1rm') { series = series.filter((se) => se.bestE1RM !== null); val = (se) => se.bestE1RM; yFormat = (v) => `${fmtInt(v)} kg`; }
      else if (metric === 'volume') { val = (se) => se.volume; yFormat = (v) => fmtVolume(v); }
      else if (metric === 'minutes') { val = sessionMinutes; yFormat = (v) => `${fmtInt(v)} min`; }
      else { val = (se) => se.bestWeight; yFormat = isCardio(mm) ? (v) => fmtNum(v, 0) : (v) => fmtKg(v); }
      const points = series.map((se, i) => ({ x: i, y: val(se), label: fmtDay(se.date, { weekday: false }) }));
      const highlight = series.map((se, i) => (se.sets.some((s) => st.prIds.has(s.id)) ? i : -1)).filter((i) => i >= 0);
      return svgLine(points, { yFormat, highlight, emptyText: 'Noch zu wenig Sätze mit 1–10 Wdh. für den e1RM-Verlauf.' });
    }

    /** Satz-Historie nach Datum gruppiert (neueste zuerst): Kopf „Fr, 19. Dez. · Push · 2.350 kg“, Zeile je Satz. */
    function historyNode(st, mm) {
      const sessions = st.sessions.slice().reverse();
      const shown = historyAll ? sessions : sessions.slice(0, HISTORY_PREVIEW);
      const groups = shown.map((se) => {
        const day = store.dayOf(se.date);
        const label = [fmtDay(se.date), day && day.type ? typeLabel(day.type) : null].filter(Boolean).join(' · ');
        const rows = se.sets.map((s, i) => listRow({
          title: fmtSetFor(mm, s.weight, s.reps, true),
          tag: st.prIds.has(s.id) ? 'PR' : null,
          right: `Satz ${i + 1}`, chevron: false,
          onClick: () => openEditSheet(s),
          onDelete: () => removeSet(s),
        }));
        return el('div', { class: 'dex-history-group' },
          el('div', { class: 'dex-history-head' }, el('span', { class: 'ellipsis' }, label), el('span', { class: 'tnum' }, isCardio(mm) ? `${fmtInt(sessionMinutes(se))} Min.` : fmtVolume(se.volume))),
          el('div', { class: 'list' }, ...rows));
      });
      const more = sessions.length > shown.length
        ? button(`Alle ${plural(sessions.length, 'Training', 'Trainings')} anzeigen`, { kind: 'text', full: true, onClick: () => { historyAll = true; redraw(); } })
        : null;
      return card(
        cardTitle('Sätze', caption(`${plural(st.totalSets, 'Satz', 'Sätze')} · ${plural(st.sessionCount, 'Training', 'Trainings')}`)),
        ...groups, more);
    }

    // ---------- Sätze ----------
    function removeSet(s) {
      const removed = deleteSet(s.id);
      if (!removed) return;
      toast({ text: `Gelöscht · ${fmtSetFor(m(), removed.weight, removed.reps, true)}`, actionLabel: 'Rückgängig', onAction: () => restoreSet(removed) });
    }

    /** Satz ändern: zwei Stepper, Datum, Maschine wechseln, Speichern / Löschen. */
    function openEditSheet(set0) {
      const set = store.get('sets', set0.id); if (!set) return;
      const mm = m(); if (!mm) return;
      let targetId = set.machineId;
      let pendingNew = null;
      const cardio = isCardio(mm);
      const wSt = stepper({
        value: set.weight, step: cardio ? 1 : stepKgOf(mm), min: LIMITS.weight.min, max: LIMITS.weight.max, decimals: cardio ? 0 : 1, unit: cardio ? '' : 'kg',
        zeroLabel: cardio ? null : 'Körpergewicht', stepOptions: cardio ? null : STEP_OPTIONS, size: 'md', title: cardio ? 'Stufe' : 'Gewicht',
        onStepChange: (s) => { const c = m(); if (c) { c.stepKg = s; store.put('machines', c); } },
      });
      const rSt = stepper({ value: set.reps, step: cardio ? 5 : 1, min: LIMITS.reps.min, max: LIMITS.reps.max, decimals: 0, unit: cardio ? 'Min.' : 'Wdh.', size: 'md', title: cardio ? 'Minuten' : 'Wiederholungen' });
      const dateInput = el('input', { type: 'date', value: set.date, max: today(), 'aria-label': 'Datum' });
      const machineValue = el('span', { class: 'ellipsis' }, (store.machine(set.machineId) || mm).name);
      const machineRow = settingRow({
        label: 'Maschine',
        control: el('span', { class: 'setting-value dex-edit-machine' }, machineValue, icon('chevronRight', { size: 18, className: 'row-chev' })),
        onClick: () => openMachinePicker({
          exclude: [targetId || set.machineId], title: 'Maschine ändern',
          onPick: (r) => {
            if (!r) return;
            if (r.machineId && store.machine(r.machineId)) { targetId = r.machineId; pendingNew = null; machineValue.textContent = store.machine(r.machineId).name; }
            else if (r.newMachine) { pendingNew = r.newMachine; targetId = null; machineValue.textContent = r.newMachine.name || 'Neue Maschine'; }
          },
        }),
      });
      const content = el('div', { class: 'stack-lg' },
        el('div', { class: 'dex-steppers' },
          el('div', { class: 'dex-stepper-col' }, el('div', { class: 'stepper-label' }, cardio ? 'Stufe' : 'Gewicht'), wSt.el),
          el('div', { class: 'dex-stepper-col' }, el('div', { class: 'stepper-label' }, cardio ? 'Minuten' : 'Wdh.'), rSt.el)),
        el('div', { class: 'field' }, el('div', { class: 'field-label' }, 'Datum'), dateInput),
        el('div', { class: 'list' }, machineRow));
      const h = openSheet({
        title: 'Satz ändern', size: 'auto', content,
        footer: el('div', { class: 'stack' },
          button('Speichern', { kind: 'primary', full: true, onClick: save }),
          button('Löschen', { kind: 'text', full: true, onClick: () => { h.close(); removeSet(set); } })),
      });
      function save() {
        const cur = store.get('sets', set.id); if (!cur) { h.close(); return; }
        let mid = targetId, createdId = null;
        if (pendingNew) {
          const cm = createMachine({ name: pendingNew.name, muscles: pendingNew.muscles || [], category: pendingNew.category || 'Maschine' });
          mid = cm.machine.id; if (cm.created) createdId = cm.machine.id;
        }
        if (!mid || !store.machine(mid)) mid = cur.machineId;
        const date = validDay(dateInput.value) ? dateInput.value : cur.date;
        const w = wSt.get(), r = rSt.get();
        const old = updateSet(cur.id, { weight: w, reps: r, date, machineId: mid });
        h.close();
        const target = store.machine(mid);
        toast({
          text: `Gespeichert · ${target ? target.name + ' ' : ''}${fmtSetFor(target, w, r, true)}`, actionLabel: 'Rückgängig',
          onAction: () => {
            if (old) updateSet(cur.id, { weight: old.weight, reps: old.reps, date: old.date, machineId: old.machineId });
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
        class: 'text-input-inline dex-rename', type: 'text', value: mm.name, autocomplete: 'off', autocapitalize: 'words',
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
        text: `Umbenannt in „${val}“`, actionLabel: 'Rückgängig',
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
      toast(`Zusammengeführt · ${plural(n, 'Satz', 'Sätze')} jetzt bei „${into.name}“`);
    }
    function pickMergeTarget() {
      if (store.state.machines.length < 2) { toast('Keine andere Maschine vorhanden.'); return; }
      openMachinePicker({
        exclude: [id], title: 'Zusammenführen mit…',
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
        toast({ text: `„${mm.name}“ gelöscht`, actionLabel: 'Rückgängig', onAction: () => restoreMachine(r) });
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
      toast(`„${mm.name}“ und ${plural(sets.length, 'Satz', 'Sätze')} gelöscht`);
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
              text: 'Gespeichert · Muskeln & Kategorie', actionLabel: 'Rückgängig',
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
        row('arrowRight', 'Zusammenführen mit…', () => { h.close(); pickMergeTarget(); }),
        el('div', { class: 'dex-menu-sep' }),
        row('trash', 'Löschen', () => { h.close(); askDelete(); }, 'dex-menu-danger'));
      h = openSheet({ title: mm.name, size: 'auto', content });
    }

    // ---------- Start + Store-Abo ----------
    draw();
    const off = store.onStores(['machines', 'sets', 'workoutDays', 'settings'], () => {
      if (leaving) return;
      if (!m()) { leaving = true; router.navigate('/dex', { replace: true }); return; }
      redraw();
    });
    return () => { leaving = true; off(); };
  },
};
