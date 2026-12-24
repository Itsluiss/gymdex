// GymDex – View „Einstellungen“ (SPEC §9): Ziele · Eingabe · KI-Erkennung · Darstellung · Daten · App.
// Eine gruppierte Liste (eine Karte je Gruppe), keine Unter-Assistenten. Werte aus NumPad/Sheet/Datei → Toast mit „Rückgängig“.
// Schalter und Segmente zeigen ihren Zustand selbst und sind mit einem Tipp umkehrbar – dafür kein Toast.

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import {
  el, clear, page, header, card, cardTitle, caption, button, iconButton, icon, settingRow, toggle, segmented, stepper,
  openSheet, openNumPad, confirmDialog, toast, morph,
} from '../core/ui.js';
import { suggestGoals } from '../core/nutrition.js';
import { aiStatus, testKey } from '../core/ai.js';
import { fmtNum, fmtInt, fmtKg, fmtKcal, fmtG } from '../core/format.js';
import { dayKey, today, fmtDay, fmtRel } from '../core/dates.js';
import { LIMITS, nameNorm } from '../core/constants.js';

const VERSION_LABEL = '1.0';          // APP_VERSION aus app.js darf hier nicht importiert werden
const BACKUP_REMINDER_DAYS = 30;
const BACKUP_REMINDER_DAYS_TAB = 5;   // nicht installiert (Safari-Tab): iOS löscht Daten nach 7 Tagen ohne Besuch → früher erinnern
const DAY_MS = 86400000;
const KEY_SAVE_DELAY = 400;           // ms nach dem letzten Tastendruck wird der Key gespeichert
const MAX_IMPORT_VERSION = 1;

const GOAL_FIELDS = [
  { id: 'kcal', label: 'Kalorien', unit: 'kcal', max: 10000, fmt: (v) => fmtKcal(v) },
  { id: 'protein', label: 'Protein', unit: 'g', max: 1000, fmt: (v) => fmtG(v) },
  { id: 'carbs', label: 'Kohlenhydrate', unit: 'g', max: 1500, fmt: (v) => fmtG(v) },
  { id: 'fat', label: 'Fett', unit: 'g', max: 1000, fmt: (v) => fmtG(v) },
];
const MODES = [{ id: 'cut', label: 'Abnehmen' }, { id: 'maintain', label: 'Halten' }, { id: 'bulk', label: 'Aufbauen' }];
const THEMES = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Hell' }, { id: 'dark', label: 'Dunkel' }];
const STEPS = [{ id: '1', label: '1 kg' }, { id: '2.5', label: '2,5 kg' }, { id: '5', label: '5 kg' }];
const WEEK_GOALS = [2, 3, 4, 5, 6].map((n) => ({ id: String(n), label: String(n) }));
const PROVIDERS = [{ id: 'gemini', label: 'Gemini (gratis)' }, { id: 'anthropic', label: 'Claude' }];
const PROVIDER_INFO = {
  gemini: { keyField: 'geminiKey', keyLabel: 'Gemini API-Key', placeholder: 'AIza…', linkLabel: 'Key in Google AI Studio erstellen', url: 'https://aistudio.google.com/apikey' },
  anthropic: { keyField: 'anthropicKey', keyLabel: 'Claude API-Key', placeholder: 'sk-ant-…', linkLabel: 'Key bei Anthropic erstellen', url: 'https://platform.claude.com' },
};
const AI_VENDOR = { gemini: 'Google', anthropic: 'Anthropic' };
const aiCaption = (provider) => `Fotos gehen nur zur Erkennung an ${AI_VENDOR[provider] || 'den KI-Anbieter'} und werden sonst nur auf diesem Gerät gespeichert. Ohne Key wählst du die Maschine selbst.`;

/** Sitzungszustand – überlebt Neuaufbauten der View, nicht den Neustart der App. */
const session = { withPhotos: true, exportSize: null, test: null, exporting: false };

// ---------- Kleine Helfer ----------
const cloneGoals = (g) => (g && typeof g === 'object' ? { ...g } : null);
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const providerOf = (ai) => (ai && ai.provider === 'anthropic' ? 'anthropic' : 'gemini');
const currentKey = (keyField) => String(((store.getSettings() || {}).ai || {})[keyField] || '');

/** 820 KB · 1,2 MB · 38 MB */
function fmtBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) return `${fmtNum(Math.max(1, Math.round(b / 1024)), 0)} KB`;
  const mb = b / (1024 * 1024);
  return `${fmtNum(mb, mb < 10 ? 1 : 0)} MB`;
}
/** heute · gestern · 3. Dez. */
function fmtBackupDate(ts) {
  const key = dayKey(new Date(ts));
  if (key === today()) return 'heute';
  const rel = fmtRel(key);
  return rel === 'gestern' ? rel : fmtDay(key, { weekday: false });
}
function isStandalone() {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  } catch { return false; }
}
function stepId(v) {
  const n = Number(v);
  return STEPS.some((s) => Number(s.id) === n) ? String(n) : '2.5';
}
function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error || new Error('Lesen fehlgeschlagen'));
    r.readAsText(file);
  });
}
function canShareFile(file) {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch { return false; }
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name, rel: 'noopener' });
  document.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 30000);
}
/** Zeile mit Schalter – die ganze Zeile ist tippbar (Trefferfläche ≥ 44 pt, SPEC §0.10), nicht nur der 31 px hohe Schalter. */
function toggleRow({ label, sub = null, checked, onChange }) {
  const sw = toggle({ checked, label, onChange });
  return settingRow({ label, sub, control: sw, onClick: (e) => { if (!sw.contains(e.target)) sw.querySelector('input').click(); } });
}

// ---------- Backup bauen / prüfen ----------
/** Export ohne KI-Schlüssel; ohne Fotos werden photo/thumb der Maschinen entfernt. Verändert den Store nicht. */
function buildExport(withPhotos) {
  const data = store.exportJSON();
  const out = { ...data, withPhotos: !!withPhotos };
  out.settings = JSON.parse(JSON.stringify(data.settings || {}));
  if (out.settings.ai) { delete out.settings.ai.geminiKey; delete out.settings.ai.anthropicKey; }
  if (!withPhotos) out.machines = (data.machines || []).map((m) => ({ ...m, photo: null, thumb: null }));
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  return { blob, name: `gymdex-${today()}.json` };
}
/** null = ok, sonst deutsche Fehlermeldung */
function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Keine GymDex-Sicherung';
  if (data.app !== 'gymdex') return 'Keine GymDex-Sicherung';
  const v = Number(data.version);
  if (Number.isFinite(v) && v > MAX_IMPORT_VERSION) return 'Datei stammt aus einer neueren Version';
  for (const k of Object.keys(store.STORES)) {
    if (data[k] === undefined || data[k] === null) continue;
    if (!Array.isArray(data[k]) || data[k].some((x) => !x || typeof x !== 'object')) return 'Datei ist beschädigt';
  }
  if (data.settings !== undefined && data.settings !== null && (typeof data.settings !== 'object' || Array.isArray(data.settings))) return 'Datei ist beschädigt';
  return null;
}
/**
 * Zusammenführen vorbereiten (SPEC §9.6) – gibt eine Kopie der Datei-Daten zurück:
 * · Maschinen mit gleicher nameNorm wie eine lokale Maschine gehen in diese auf (Sätze umgehängt, Datei-Name als Alias),
 * · lokale Fotos bleiben erhalten, wenn die Datei ohne Fotos exportiert wurde,
 * · Gewichte gelten je Datum (gleiches Datum → lokaler Eintrag wird aktualisiert, kein Doppel).
 */
function prepareMerge(data) {
  const out = { ...data };
  const idMap = new Map();                                   // Maschinen-ID der Datei → lokale ID
  const machines = [];
  for (const m of data.machines || []) {
    if (!m) continue;
    if (!m.id) { machines.push(m); continue; }
    let local = store.machine(m.id);
    if (!local) {
      const norm = m.nameNorm || nameNorm(m.name);
      local = norm ? store.state.machines.find((x) => (x.nameNorm || nameNorm(x.name)) === norm) || null : null;
      if (local) idMap.set(m.id, local.id);
    }
    if (!local) { machines.push(m); continue; }
    if (idMap.has(m.id)) {
      const aliases = [...(local.aliases || []), m.name, ...(m.aliases || [])].filter((a) => a && a !== local.name);
      machines.push({ ...local, photo: local.photo || m.photo || null, thumb: local.photo ? local.thumb : m.thumb || null, aliases: Array.from(new Set(aliases)) });
    } else {
      machines.push(!m.photo && local.photo ? { ...m, photo: local.photo, thumb: local.thumb } : m);
    }
  }
  out.machines = machines;
  if (idMap.size) out.sets = (data.sets || []).map((s) => (s && idMap.has(s.machineId) ? { ...s, machineId: idMap.get(s.machineId) } : s));
  const localWeights = new Map(store.state.weights.map((w) => [w.date, w.id]));
  out.weights = (data.weights || []).map((w) => (w && w.date && localWeights.has(w.date) && localWeights.get(w.date) !== w.id ? { ...w, id: localWeights.get(w.date) } : w));
  return out;
}
/** Erinnerung: letztes Backup älter als 30 Tage (im Browser-Tab: 5 Tage) – oder nie gesichert, obwohl die ältesten Daten so alt sind. */
function backupDue(lastBackupAt) {
  const st = store.state;
  const rows = [...st.sets, ...st.foodEntries, ...st.weights];
  if (!rows.length && !st.machines.length) return false;
  const days = isStandalone() ? BACKUP_REMINDER_DAYS : BACKUP_REMINDER_DAYS_TAB;
  if (lastBackupAt) return Date.now() - lastBackupAt > days * DAY_MS;
  let oldest = Infinity;
  for (const r of rows) { const t = Number(r.createdAt || r.ts); if (t > 0 && t < oldest) oldest = t; }
  return Number.isFinite(oldest) && Date.now() - oldest > days * DAY_MS;
}

// ---------- View ----------
function mount(root) {
  let quiet = false;                 // eigene Speicherung ohne Neuaufbau (Key-Eingabe)
  let destroyed = false;
  let flushKey = () => {};           // ausstehende Key-Speicherung sofort ausführen
  let refreshAiStatus = () => {};    // Statuszeile der KI-Karte aktualisieren

  const body = el('div', { class: 'settings-body' });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', class: 'settings-file-input', tabIndex: -1, 'aria-hidden': 'true' });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (f) handleImportFile(f);
  });
  root.append(page(header({ title: 'Einstellungen', back: 'Heute', onBack: () => router.back('/heute') }), body, fileInput));

  function quietSave(patch) {
    quiet = true;
    try { return store.saveSettings(patch); } finally { quiet = false; }
  }

  function render() {
    if (destroyed) return;
    flushKey();
    const y = window.scrollY;
    const s = store.getSettings();
    clear(body);
    body.append(goalsCard(s), inputCard(s), aiCard(s), themeCard(s), dataCard(s), appCard());
    window.scrollTo(0, y);
  }

  // ----- 1. Ziele -----
  function goalsCard(s) {
    const goals = s.goals;
    const rows = GOAL_FIELDS.map((f) => settingRow({
      label: f.label,
      value: goals && Number(goals[f.id]) > 0 ? f.fmt(goals[f.id]) : '–',
      onClick: () => editGoal(f),
    }));
    const weekSeg = segmented({
      items: WEEK_GOALS, value: WEEK_GOALS.some((w) => w.id === String(s.weekGoal)) ? String(s.weekGoal) : '4',
      onChange: (id) => store.saveSettings({ weekGoal: Number(id) }),
    });
    return card(
      cardTitle('Ziele'),
      goals ? null : caption('Noch keine Ziele – berechne einen Vorschlag oder trag sie direkt ein.'),
      el('div', { class: 'settings-rows' }, rows),
      button('Vorschlag berechnen', { kind: 'secondary', full: true, icon: 'sparkle', onClick: openSuggestSheet }),
      el('div', { class: 'settings-rows' },
        settingRow({ label: 'Zielgewicht', sub: 'optional', value: s.targetKg ? fmtKg(s.targetKg) : '–', onClick: editTargetKg }),
        el('div', { class: 'setting-row settings-row-stack' }, el('div', { class: 'setting-label' }, 'Trainingstage pro Woche'), weekSeg.el),
        toggleRow({ label: 'Kohlenhydrate & Fett anzeigen', checked: s.showCarbsFat !== false, onChange: (on) => store.saveSettings({ showCarbsFat: on }) })),
    );
  }

  async function editGoal(f) {
    const goalsBefore = store.getSettings().goals;
    const cur = goalsBefore ? Math.round(Number(goalsBefore[f.id]) || 0) : 0;
    const v = await openNumPad({ value: cur, decimals: 0, min: 0, max: f.max, unit: f.unit, title: `${f.label} pro Tag` });
    if (v === null) return;
    const next = Math.round(v);
    if (next === cur) return;
    const prev = cloneGoals(store.getSettings().goals);               // Stand nach dem NumPad, für „Rückgängig“
    const merged = { kcal: 0, protein: 0, carbs: 0, fat: 0, ...(prev || {}), [f.id]: next };
    const any = GOAL_FIELDS.some((g) => Number(merged[g.id]) > 0);
    store.saveSettings({ goals: any ? merged : null });               // letztes Ziel entfernt → wieder „keine Ziele“
    toast({
      text: next > 0 ? `${f.label}-Ziel: ${f.fmt(next)}` : `${f.label}-Ziel entfernt`,
      actionLabel: 'Rückgängig',
      onAction: () => store.saveSettings({ goals: prev }),
    });
  }

  async function editTargetKg() {
    const cur = Number(store.getSettings().targetKg) || 0;
    const v = await openNumPad({ value: cur, decimals: 1, min: 0, max: LIMITS.bodyKg.max, unit: 'kg', title: 'Zielgewicht (0 = keins)' });
    if (v === null) return;
    const next = v > 0 ? Math.round(Math.max(LIMITS.bodyKg.min, v) * 10) / 10 : null;
    if ((next || 0) === cur) return;
    const prev = Number(store.getSettings().targetKg) || null;
    store.saveSettings({ targetKg: next });
    toast({
      text: next ? `Zielgewicht ${fmtKg(next)}` : 'Zielgewicht entfernt',
      actionLabel: 'Rückgängig',
      onAction: () => store.saveSettings({ targetKg: prev }),
    });
  }

  /** Sheet „Vorschlag berechnen“: Körpergewicht + Ziel → Faustformel (nutrition.suggestGoals) */
  function openSuggestSheet() {
    const last = store.latestWeight();
    let kg = last && Number(last.kg) > 0 ? Number(last.kg) : 80;
    let mode = 'maintain';
    const lines = el('div', { class: 'settings-calc' });
    const draw = () => {
      const g = suggestGoals(kg, mode);
      const adj = mode === 'cut' ? ' −300' : mode === 'bulk' ? ' +300' : '';
      clear(lines);
      lines.append(
        calcRow('Kalorien', `30 kcal/kg${adj}`, fmtKcal(g.kcal)),
        calcRow('Protein', '2 g/kg', fmtG(g.protein)),
        calcRow('Fett', '25 % der Kalorien', fmtG(g.fat)),
        calcRow('Kohlenhydrate', 'Rest', fmtG(g.carbs)),
      );
    };
    const st = stepper({
      value: kg, step: 0.5, min: LIMITS.bodyKg.min, max: LIMITS.bodyKg.max, decimals: 1, unit: 'kg', size: 'md', title: 'Körpergewicht',
      onChange: (v) => { kg = v; draw(); },
    });
    const seg = segmented({ items: MODES, value: mode, onChange: (id) => { mode = id; draw(); } });
    draw();
    const apply = button('Übernehmen', {
      kind: 'primary', full: true,
      onClick: () => {
        const prev = cloneGoals(store.getSettings().goals);
        const g = suggestGoals(kg, mode);
        store.saveSettings({ goals: g });
        sheet.close();
        toast({
          text: `Ziele übernommen · ${fmtKcal(g.kcal)} · ${fmtG(g.protein)} Protein`,
          actionLabel: 'Rückgängig',
          onAction: () => store.saveSettings({ goals: prev }),
        });
      },
    });
    const sheet = openSheet({
      title: 'Vorschlag berechnen',
      size: 'auto',
      content: el('div', { class: 'stack-lg' },
        el('div', { class: 'field' },
          el('div', { class: 'field-label center' }, last ? `Körpergewicht · zuletzt ${fmtDay(last.date, { weekday: false })}` : 'Körpergewicht'),
          st.el),
        seg.el,
        lines,
        caption('Faustformel, kein Ernährungsrat.')),
      footer: apply,
    });
  }
  function calcRow(label, formula, value) {
    return el('div', { class: 'settings-calc-row' },
      el('span', { class: 'settings-calc-label' }, label),
      el('span', { class: 'settings-calc-formula' }, `${formula} =`),
      el('span', { class: 'settings-calc-value tnum' }, value));
  }

  // ----- 2. Eingabe -----
  function inputCard(s) {
    const stepSeg = segmented({
      items: STEPS, value: stepId(s.stepKg), className: 'settings-seg-inline',
      onChange: (id) => store.saveSettings({ stepKg: Number(id) }),
    });
    return card(
      cardTitle('Eingabe'),
      el('div', { class: 'settings-rows' },
        settingRow({ label: 'Gewichtsschritt', sub: 'Standard · je Maschine änderbar', control: stepSeg.el }),
        toggleRow({ label: 'Haptik', sub: 'Kurzes Tippen beim Speichern', checked: s.haptics !== false, onChange: (on) => store.saveSettings({ haptics: on }) })),
    );
  }

  // ----- 3. KI-Erkennung -----
  function aiCard(s) {
    const ai = s.ai || {};
    const provider = providerOf(ai);
    const info = PROVIDER_INFO[provider];
    const keyField = info.keyField;

    const provSeg = segmented({
      items: PROVIDERS, value: provider,
      onChange: (id) => { flushKey(); session.test = null; store.saveSettings({ ai: { provider: id } }); },
    });

    // Key-Feld: Passwortfeld, Anzeigen/Verbergen, Einfügen; Speichern verzögert nach der Eingabe (ohne Neuaufbau der Seite).
    let shown = false;
    const input = el('input', {
      type: 'password', value: ai[keyField] || '', placeholder: info.placeholder, class: 'settings-key-input',
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', inputmode: 'text', 'aria-label': info.keyLabel,
    });
    const eye = iconButton('eye', {
      label: 'Key anzeigen',
      onClick: () => {
        shown = !shown;
        input.type = shown ? 'text' : 'password';
        clear(eye); eye.append(icon(shown ? 'eyeOff' : 'eye', { size: 22 }));
        eye.setAttribute('aria-label', shown ? 'Key verbergen' : 'Key anzeigen');
      },
    });
    const pasteBtn = iconButton('clipboard', { label: 'Einfügen', onClick: pasteKey });

    let timer = null;
    const commit = () => {
      clearTimeout(timer); timer = null;
      const v = input.value.trim();
      if (currentKey(keyField) === v) return;
      quietSave({ ai: { [keyField]: v } });
      session.test = null;
      updateStatus();
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(commit, KEY_SAVE_DELAY); });
    input.addEventListener('blur', () => { if (timer) commit(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    flushKey = () => { if (timer) commit(); };

    async function pasteKey() {
      let text = '';
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') throw new Error('Zwischenablage nicht verfügbar');
        text = String((await navigator.clipboard.readText()) || '').trim();
      } catch {
        input.focus();
        toast('Einfügen nicht möglich – tippe ins Feld und wähle „Einfügen“');
        return;
      }
      if (!text) { toast('Zwischenablage ist leer'); return; }
      const prev = currentKey(keyField);
      if (text === prev) { toast('Dieser Key ist schon eingetragen'); return; }
      clearTimeout(timer); timer = null;
      input.value = text;
      commit();
      toast({
        text: 'Key eingefügt',
        actionLabel: 'Rückgängig',
        onAction: () => {
          session.test = null;
          if (input.isConnected) { quietSave({ ai: { [keyField]: prev } }); input.value = prev; updateStatus(); }
          else store.saveSettings({ ai: { [keyField]: prev } });    // Karte wurde inzwischen neu aufgebaut → regulär speichern (Neuaufbau zeigt den alten Key)
        },
      });
    }

    // Status + Testen
    const statusEl = el('span', { class: 'settings-status' });
    const testBtn = button('Testen', { kind: 'secondary', onClick: runTest });
    function statusText() {
      const st = aiStatus();
      if (!st.configured) return 'Nicht eingerichtet';
      const t = session.test;
      const tested = t && t.provider === provider && t.key === currentKey(keyField) ? t : null;
      if (tested && !tested.ok) return tested.message || 'Test fehlgeschlagen';
      if (!st.enabled) return 'Ausgeschaltet';
      if (!st.online) return 'Offline – Key gespeichert';
      return tested ? 'Aktiv · geprüft' : 'Aktiv';
    }
    function updateStatus() {
      statusEl.textContent = statusText();
      testBtn.disabled = !aiStatus().configured || testBtn.dataset.busy === '1';
    }
    async function runTest() {
      flushKey();
      if (!aiStatus().configured) { updateStatus(); return; }
      const key = currentKey(keyField);
      testBtn.dataset.busy = '1'; testBtn.disabled = true;
      statusEl.textContent = 'Prüfe…';
      let r;
      try { r = await testKey(); } catch (e) { r = { ok: false, message: (e && e.message) || 'Test fehlgeschlagen' }; }
      delete testBtn.dataset.busy;
      session.test = { provider, key, ok: !!r.ok, message: r.ok ? 'Aktiv' : (r.message || 'Test fehlgeschlagen') };
      if (!testBtn.isConnected) return;
      updateStatus();
      if (r.ok) morph(testBtn, 'Aktiv');
    }
    refreshAiStatus = updateStatus;
    updateStatus();

    return card(
      cardTitle('KI-Erkennung'),
      provSeg.el,
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, info.keyLabel),
        el('div', { class: 'settings-keyfield' }, input, eye, pasteBtn)),
      el('div', { class: 'settings-rows' },
        settingRow({ label: 'Status', sub: statusEl, control: testBtn }),
        toggleRow({ label: 'KI verwenden', sub: 'Maschine auf dem Foto erkennen', checked: ai.useAI !== false, onChange: (on) => { flushKey(); store.saveSettings({ ai: { useAI: on } }); } })),
      el('a', { class: 'text-link settings-link', href: info.url, target: '_blank', rel: 'noopener noreferrer' }, el('span', null, info.linkLabel), icon('arrowRight', { size: 18 })),
      caption(aiCaption(provider)),
    );
  }

  // ----- 4. Darstellung -----
  function themeCard(s) {
    const seg = segmented({
      items: THEMES, value: THEMES.some((t) => t.id === s.theme) ? s.theme : 'system',
      onChange: (id) => store.saveSettings({ theme: id }),
    });
    return card(cardTitle('Darstellung'), seg.el);
  }

  // ----- 5. Daten -----
  function dataCard(s) {
    const last = Number(s.lastBackupAt) || null;
    const exportBtn = button('Exportieren (JSON)', { kind: 'secondary', full: true, icon: 'share', onClick: () => doExport(exportBtn) });
    const importBtn = button('Importieren', { kind: 'secondary', full: true, icon: 'upload', onClick: () => fileInput.click() });
    const storageEl = caption('');
    storageEl.hidden = true;                                 // erst zeigen, wenn die Schätzung da ist (kein leerer Abstand)
    fillStorage(storageEl);
    const backupLine = last
      ? `Letztes Backup: ${fmtBackupDate(last)}${session.exportSize ? ` · ≈ ${fmtBytes(session.exportSize)}` : ''}`
      : 'Noch kein Backup';
    return card(
      cardTitle('Daten'),
      backupDue(last)
        ? settingRow({ label: 'Backup empfohlen', sub: last ? `Letztes Backup ${fmtRel(dayKey(new Date(last)))}` : 'Noch kein Backup – jetzt exportieren', value: '', onClick: () => doExport(exportBtn) })
        : null,
      el('div', { class: 'settings-rows' },
        toggleRow({ label: 'Fotos einbeziehen', sub: 'Backup wird deutlich größer', checked: session.withPhotos, onChange: (on) => { session.withPhotos = on; } })),
      exportBtn,
      importBtn,
      caption(backupLine),
      storageEl,
    );
  }

  async function fillStorage(node) {
    try {
      if (!navigator.storage || typeof navigator.storage.estimate !== 'function') return;
      const est = await navigator.storage.estimate();
      if (!node.isConnected || !est || !Number.isFinite(est.usage)) return;
      node.textContent = `${fmtBytes(est.usage)} belegt`;
      node.hidden = false;
    } catch { /* egal */ }
  }

  async function doExport(btn) {
    if (session.exporting) return;
    session.exporting = true;
    const label = btn ? btn.querySelector('span') : null;
    const oldLabel = label ? label.textContent : '';
    if (btn) { btn.disabled = true; if (label) label.textContent = 'Erstelle…'; }
    try {
      await nextFrame();
      const { blob, name } = buildExport(session.withPhotos);
      session.exportSize = blob.size;
      const file = new File([blob], name, { type: 'application/json' });
      let delivered = false;
      if (canShareFile(file)) {
        try { await navigator.share({ files: [file], title: 'GymDex-Backup' }); delivered = true; } catch (e) {
          if (e && e.name === 'AbortError') return;     // vom Nutzer abgebrochen – kein Backup
          console.warn('[settings] share', e);
        }
      }
      if (!delivered) {
        // iOS-Home-Bildschirm-App: der Download-Fallback speichert dort oft nichts → kein falsches „Backup erstellt“
        if (navigator.standalone === true) { toast('Teilen fehlgeschlagen – bitte noch einmal versuchen'); return; }
        downloadBlob(blob, name);
      }
      store.saveSettings({ lastBackupAt: Date.now() });
      toast(`Backup erstellt · ≈ ${fmtBytes(blob.size)}`);
    } catch (e) {
      console.error('[settings] export', e);
      toast('Export fehlgeschlagen');
    } finally {
      session.exporting = false;
      if (btn && btn.isConnected) { btn.disabled = false; if (label) label.textContent = oldLabel; }
    }
  }

  async function handleImportFile(file) {
    let data = null;
    try { data = JSON.parse(await readFileText(file)); } catch { toast('Datei konnte nicht gelesen werden'); return; }
    const err = validateBackup(data);
    if (err) { toast(err); return; }
    openImportSheet(data);
  }

  /** Vorschau-Sheet: Zahlen aus der Datei, dann Zusammenführen oder Ersetzen (Bestätigung §0.5/3). */
  function openImportSheet(data) {
    const n = (k) => (Array.isArray(data[k]) ? data[k].length : 0);
    const summary = [
      plural(n('machines'), 'Maschine', 'Maschinen'), plural(n('sets'), 'Satz', 'Sätze'),
      plural(n('foodEntries'), 'Essen-Eintrag', 'Essen-Einträge'), plural(n('weights'), 'Gewicht', 'Gewichte'),
    ].join(' · ');
    const created = data.exportedAt ? new Date(data.exportedAt) : null;
    const extra = [
      created && !Number.isNaN(created.getTime()) ? `Erstellt am ${fmtDay(dayKey(created), { weekday: false, year: true })}` : null,
      plural(n('foods'), 'Lebensmittel', 'Lebensmittel'),
      plural(n('workoutDays'), 'Kalendertag', 'Kalendertage'),
      (data.machines || []).some((m) => m && m.photo) ? 'mit Fotos' : 'ohne Fotos',
    ].filter(Boolean).join(' · ');

    let busy = false;
    const mergeBtn = button('Zusammenführen', { kind: 'primary', full: true, onClick: () => run(false) });
    const replaceBtn = button('Ersetzen', {
      kind: 'secondary', full: true,
      onClick: async () => {
        if (busy) return;
        const ok = await confirmDialog({ title: 'Daten ersetzen?', message: 'Alle vorhandenen Daten werden durch die Datei ersetzt.', okLabel: 'Ersetzen', danger: true });
        if (ok) run(true);
      },
    });
    const sheet = openSheet({
      title: 'Backup importieren',
      size: 'auto',
      content: el('div', { class: 'stack-lg' },
        el('div', { class: 'settings-summary tnum' }, summary),
        caption(extra, 'center'),
        caption('„Zusammenführen“ ergänzt deine Daten um die Datei – gleiche Einträge werden aktualisiert. „Ersetzen“ löscht vorher alles auf diesem Gerät.')),
      footer: el('div', { class: 'stack' }, mergeBtn, replaceBtn),
    });

    async function run(replace) {
      if (busy) return;
      busy = true;
      mergeBtn.disabled = true; replaceBtn.disabled = true;
      const lbl = (replace ? replaceBtn : mergeBtn).querySelector('span');
      if (lbl) lbl.textContent = 'Importiere…';
      const snapshot = JSON.parse(JSON.stringify(store.exportJSON()));   // für „Rückgängig“
      try {
        await store.importJSON(replace ? data : prepareMerge(data), { replace });
        sheet.close();
        toast({
          text: replace ? 'Backup eingespielt · alles ersetzt' : 'Backup zusammengeführt',
          actionLabel: 'Rückgängig',
          onAction: () => undoImport(snapshot),
        });
      } catch (e) {
        console.error('[settings] import', e);
        busy = false;
        mergeBtn.disabled = false; replaceBtn.disabled = false;
        if (lbl) lbl.textContent = replace ? 'Ersetzen' : 'Zusammenführen';
        toast('Import fehlgeschlagen');                                  // Details in der Konsole; keine englischen Fehlertexte in der UI
      }
    }
  }
  async function undoImport(snapshot) {
    try { await store.importJSON(snapshot, { replace: true }); toast('Import rückgängig gemacht'); } catch (e) {
      console.error('[settings] undo import', e);
      toast('Rückgängig nicht möglich');
    }
  }

  // ----- 6. App -----
  function appCard() {
    return card(
      cardTitle('App'),
      el('div', { class: 'settings-rows' },
        isStandalone() ? null : settingRow({ label: 'Zum Home-Bildschirm hinzufügen', sub: 'So geht’s', value: '', onClick: openInstallSheet }),
        settingRow({ label: 'Version', value: VERSION_LABEL })),
      button('Alle Daten löschen', { kind: 'danger', full: true, icon: 'trash', onClick: deleteAll }),
    );
  }

  function openInstallSheet() {
    const step = (num, text, ic) => el('div', { class: 'settings-step' },
      el('span', { class: 'settings-step-num' }, String(num)), el('span', { class: 'grow' }, text), icon(ic, { size: 20, className: 'muted' }));
    const sheet = openSheet({
      title: 'Zum Home-Bildschirm',
      size: 'auto',
      content: el('div', { class: 'stack-lg' },
        el('div', { class: 'settings-steps' },
          step(1, 'Öffne GymDex in Safari und tippe unten auf „Teilen“.', 'share'),
          step(2, 'Wähle „Zum Home-Bildschirm“.', 'plus'),
          step(3, 'Tippe oben rechts auf „Hinzufügen“.', 'check')),
        caption('Als App vom Home-Bildschirm bleiben Kamera-Freigabe und Daten dauerhaft erhalten – ohne Browserleiste.'),
        caption('Zuerst installieren, dann eintragen: Safari und die installierte App haben getrennte Speicher, und im Safari-Tab löscht iOS deine Daten nach 7 Tagen ohne Besuch. Vorhandenes überträgst du per Daten → Exportieren/Importieren – nur den KI-Key trägst du in der App neu ein.'),
        caption('Android (Chrome): Menü ⋮ → „App installieren“.')),
      footer: button('Verstanden', { kind: 'primary', full: true, onClick: () => sheet.close() }),
    });
  }

  async function deleteAll() {
    const ok = await confirmDialog({
      title: 'Wirklich alles löschen?',
      message: 'Maschinen, Sätze, Essen, Gewichte und Einstellungen werden von diesem Gerät entfernt.',
      okLabel: 'Alles löschen', danger: true,
    });
    if (!ok) return;
    destroyed = true;                                   // kein Neuaufbau mehr, die Seite wird gleich neu geladen
    try { await store.clearAll(); } catch (e) { console.error('[settings] clearAll', e); }
    // App-Hülle (Service-Worker-Cache) bleibt – sie enthält keine Nutzerdaten, und offline müsste das Neuladen sonst scheitern
    setTimeout(() => { location.hash = '#/heute'; location.reload(); }, 200);
  }

  // ----- Start / Aufräumen -----
  const off = store.onStores(['settings'], () => { if (!quiet) render(); });
  const onNet = () => refreshAiStatus();
  window.addEventListener('online', onNet);
  window.addEventListener('offline', onNet);
  render();

  return () => {
    off();
    flushKey();
    destroyed = true;
    window.removeEventListener('online', onNet);
    window.removeEventListener('offline', onNet);
  };
}

export default {
  name: 'einstellungen',
  title: 'Einstellungen',
  render(root) { return mount(root); },
};
