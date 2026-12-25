// GymDex – View „Einstellungen“ (SPEC §9, Redesign-Spec §3.8 „Profil“): Körperwerte · Ziele · Eingabe · KI · Darstellung · Daten · App.
// Wie PROFILE in Referenz 2: oben Negativ-Kacheln direkt auf dem Grund (Gewicht · Start · Ziel), darunter die Ziel-Kacheln, dann Gruppen wie in den
// iOS-Einstellungen (Overline über der Karte, Fußnote darunter). Werte aus NumPad/Sheet/Datei → Toast mit „Rückgängig“.
// Schalter und Segmente zeigen ihren Zustand selbst und sind mit einem Tipp umkehrbar – dafür kein Toast.
// Display-Titel „PROFIL“ unter einer Zurück-Zeile (header({ back, large: true }), iOS Large Title); die View heißt weiter „Einstellungen“ (#/einstellungen).

import * as store from '../core/store.js';
import { navigate, back, prevTitle } from '../core/router.js';
import {
  el, clear, page, header, sectionTitle, caption, button, iconButton, icon, iconRing, statTile, settingRow, toggle, segmented, stepper,
  openSheet, openNumPad, confirmDialog, toast, morph, setLoading, subUnit, subValue,
} from '../core/ui.js';
import { suggestGoals } from '../core/nutrition.js';
import { aiStatus, testKey } from '../core/ai.js';
import { totalSessions, bodyGoal } from '../core/stats.js';
import { fmtNum, fmtNumFixed, fmtInt, fmtKcal, fmtG, fmtDuration, fmtBodyNum, fmtBodyKg, fmtWhen, APPROX, ELLIPSIS } from '../core/format.js';
import { dayKey, today, parseDay, fmtDay, MONTHS_SHORT } from '../core/dates.js';
import { LIMITS, nameNorm, INSTALL_STEPS, VERSION } from '../core/constants.js';

const VERSION_LABEL = VERSION;        // eine Quelle für app.js (APP_VERSION) und die Zeile „Version“
const BACKUP_REMINDER_DAYS = 30;
const BACKUP_REMINDER_DAYS_TAB = 5;   // nicht installiert (Safari-Tab): iOS löscht Daten nach 7 Tagen ohne Besuch → früher erinnern
const DAY_MS = 86400000;
const KEY_SAVE_DELAY = 400;           // ms nach dem letzten Tastendruck wird der Key gespeichert
const MAX_IMPORT_VERSION = 1;

// tile = Kachel-Label (App-Text, Versalien per .label; nie gleich der Einheit), label = Name im NumPad-Titel und in Toasts.
// unitBelow: Einheit in der Versal-Unterzeile statt an der Zahl („2.400“ / „KCAL PRO TAG“ wie „750 / OF 2 130 KCAL“ in Referenz 2) – „2.400 kcal“ an
// der Zahl füllte die 130 px Innenbreite fast ganz (in 40/900 ≈ 136 px: .is-long). Die Zahlstufe der Ziel-Kacheln folgt den Körperwerten (settings.css)
const GOAL_FIELDS = [
  { id: 'kcal', label: 'Kalorien', tile: 'Kalorien', unit: 'kcal', unitBelow: true, max: 10000, fmt: (v) => fmtKcal(v) },
  { id: 'protein', label: 'Protein', tile: 'Protein', unit: 'g', max: 1000, fmt: (v) => fmtG(v) },
  { id: 'carbs', label: 'Kohlenhydrate', tile: 'KH', unit: 'g', max: 1500, fmt: (v) => fmtG(v) },
  { id: 'fat', label: 'Fett', tile: 'Fett', unit: 'g', max: 1000, fmt: (v) => fmtG(v) },
];
const MODES = [{ id: 'cut', label: 'Abnehmen' }, { id: 'maintain', label: 'Halten' }, { id: 'bulk', label: 'Aufbauen' }];
// Erscheinungsbild: sub = Unterzeile der Zeile je Auswahl (immer eine, damit die Zeile beim Umschalten nicht springt)
const THEMES = [{ id: 'system', label: 'System', sub: 'Folgt dem iPhone' }, { id: 'light', label: 'Hell', sub: 'Immer hell' }, { id: 'dark', label: 'Dunkel', sub: 'Immer dunkel' }];
const STEPS = [{ id: '1', label: '1 kg' }, { id: '2.5', label: '2,5 kg' }, { id: '5', label: '5 kg' }];
const WEEK_GOALS = [2, 3, 4, 5, 6].map((n) => ({ id: String(n), label: String(n) }));
// Pause nach Satz (Twist §1): 60 · 90 · 120 · 180 Sekunden · Aus (0) → settings.restSec, Standard 90; Segmente als „1:30“ wie der Countdown der Pausen-Pille
const REST_VALUES = [60, 90, 120, 180];
const REST_OPTIONS = [...REST_VALUES.map((n) => ({ id: String(n), label: fmtDuration(n), spoken: `${n} Sekunden` })), { id: '0', label: 'Aus', spoken: 'Aus' }];
const PROVIDERS = [{ id: 'gemini', label: 'Gemini (gratis)' }, { id: 'anthropic', label: 'Claude' }];
const PROVIDER_INFO = {
  gemini: { keyField: 'geminiKey', keyLabel: 'Gemini API-Key', placeholder: 'AIza…', linkLabel: 'Key in Google AI Studio erstellen', url: 'https://aistudio.google.com/apikey' },
  anthropic: { keyField: 'anthropicKey', keyLabel: 'Claude API-Key', placeholder: 'sk-ant-…', linkLabel: 'Key bei Anthropic erstellen', url: 'https://platform.claude.com' },
};
const AI_VENDOR = { gemini: 'Google', anthropic: 'Anthropic' };
// Datenschutz-Hinweis (Redesign §4.8): Fotos UND Sprachnotizen (als Text) gehen an den Anbieter; der Satz „Ohne Key …“ nur, solange kein Key eingetragen ist
const aiCaption = (provider, configured) => `Fotos und Sprachnotizen (als Text) gehen nur zur Erkennung an ${AI_VENDOR[provider] || 'den KI-Anbieter'} und werden sonst nur auf diesem Gerät gespeichert.`
  + (configured ? '' : ' Ohne Key wählst du Maschinen selbst und trägst Mahlzeiten von Hand ein.');

/** Sitzungszustand – überlebt Neuaufbauten der View, nicht den Neustart der App. */
const session = { withPhotos: true, exportSize: null, test: null, exporting: false };

// Zurück-Zeile: router.back() geht in der Verlaufsliste einen Schritt zurück → die Beschriftung nennt die View, von der man ins Profil kam
// (Profil-Knopf auf Heute → „‹ Heute“, Ziel-Knopf auf Essen → „‹ Essen“). router.prevTitle liest die Herkunft aus dem Verlaufseintrag (history.state.gdFrom):
// kommt man aus einer vom Profil geöffneten View zurück (Kachel → Gewicht → ‹), bleibt sie stehen. Ohne Vorgeschichte (Start direkt auf #/einstellungen)
// steht „‹ Heute“, und back('/heute') springt dorthin.
const backLabel = () => prevTitle({ fallback: 'Heute' });

// ---------- Kleine Helfer ----------
const cloneGoals = (g) => (g && typeof g === 'object' ? { ...g } : null);
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const providerOf = (ai) => (ai && ai.provider === 'anthropic' ? 'anthropic' : 'gemini');
const currentKey = (keyField) => String(((store.getSettings() || {}).ai || {})[keyField] || '');
/** Frühestes Satz-Datum ('YYYY-MM-DD') oder null – nicht einfach sets[0]: die Liste folgt dem Zeitstempel, nachgetragene Sätze haben ein früheres Datum */
function firstTrainingDate() {
  let min = null;
  for (const s of store.state.sets) if (s && typeof s.date === 'string' && s.date && (!min || s.date < min)) min = s.date;
  return min;
}

/** 820 KB · 1,2 MB · 38 MB */
function fmtBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) return `${fmtNum(Math.max(1, Math.round(b / 1024)), 0)} KB`;
  const mb = b / (1024 * 1024);
  return `${fmtNum(mb, mb < 10 ? 1 : 0)} MB`;
}
/** heute · gestern · vor 3 Tagen · 3. Dez. (format.fmtWhen – die EINE Datumsleiter der App) */
const fmtBackupDate = (ts) => fmtWhen(dayKey(new Date(ts)));
function isStandalone() {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  } catch { return false; }
}
function stepId(v) {
  const n = Number(v);
  return STEPS.some((s) => Number(s.id) === n) ? String(n) : '2.5';
}
/** restSec → Segment-ID: 0 (oder negativ) = Aus, fehlend = Standard 90, krumme Werte (Import) → nächste Stufe */
function restId(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '90';
  if (n <= 0) return '0';
  return String(REST_VALUES.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best), REST_VALUES[0]));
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
/** Zeile mit Schalter – die ganze Zeile ist tippbar (Trefferfläche ≥ 44 pt, SPEC §0.10), nicht nur der 31 px hohe Schalter. icon → iconRing links. */
function toggleRow({ label: lbl, sub = null, checked, onChange, icon: ic = null }) {
  const sw = toggle({ checked, label: lbl, onChange });
  return settingRow({ label: lbl, sub, icon: ic, control: sw, onClick: (e) => { if (!sw.contains(e.target)) sw.querySelector('input').click(); } });
}
/** Zeile mit breitem Steuerelement (Segment) UNTER der Beschriftung: Kopf = iconRing + Label/Unterzeile, darunter das Steuerelement in voller Breite. */
function stackRow({ label: lbl, sub = null, control, icon: ic = null }) {
  return el('div', { class: 'setting-row settings-row-stack' },
    el('div', { class: 'settings-row-head' },
      ic ? iconRing(ic, { size: 36, className: 'setting-icon' }) : null,
      el('div', { class: 'setting-text' }, el('div', { class: 'setting-label' }, lbl), sub ? el('div', { class: 'setting-sub' }, sub) : null)),
    control);
}

// ---------- Backup bauen / prüfen ----------
/** Export ohne KI-Schlüssel; ohne Fotos werden photo/thumb der Maschinen UND photoThumb der KI-Mahlzeiten entfernt (Redesign §4.4). Verändert den Store nicht. */
function buildExport(withPhotos) {
  const data = store.exportJSON();
  const out = { ...data, withPhotos: !!withPhotos };
  out.settings = JSON.parse(JSON.stringify(data.settings || {}));
  if (out.settings.ai) { delete out.settings.ai.geminiKey; delete out.settings.ai.anthropicKey; }
  if (!withPhotos) {
    out.machines = (data.machines || []).map((m) => ({ ...m, photo: null, thumb: null }));
    out.foodEntries = (data.foodEntries || []).map((e) => (e && e.photoThumb ? { ...e, photoThumb: null } : e));
  }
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
  // KI-Mahlzeiten: Datei ohne Fotos → lokales photoThumb desselben Eintrags behalten (wie die Maschinenfotos)
  out.foodEntries = (data.foodEntries || []).map((e) => {
    if (!e || e.photoThumb || !e.id) return e;
    const local = store.get('foodEntries', e.id);
    return local && local.photoThumb ? { ...e, photoThumb: local.photoThumb } : e;
  });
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

  const fileInput = el('input', { type: 'file', accept: '.json,application/json', class: 'settings-file-input', tabIndex: -1, 'aria-hidden': 'true' });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (f) handleImportFile(f);
  });
  // Kopf: „‹ Heute“ (bzw. die View, von der man kam) über dem Display-Titel „PROFIL“; Unterzeile = Fakten über dich wie „· MALE“ in der Referenz
  // („25 TRAININGS · SEIT NOV. 2026“) statt eines Inhaltsverzeichnisses – das Gewicht steht groß in den Kacheln darunter. Kein Glow (nur Tab-Screens).
  const facts = el('span', { class: 'tnum' });
  const hdr = header({ title: 'Profil', large: true, back: backLabel(), onBack: () => back('/heute'), subtitle: facts });
  // Blöcke direkt in der Seite (render() ersetzt alles nach dem Kopf): .page > .stat-grid > .stat-tile = --surface-on-bg aus app.css.
  // Das Datei-Feld (absolut positioniert, kein Flex-Element) steht davor und bleibt beim Neuaufbau im DOM.
  const pg = page(fileInput, hdr);
  root.append(pg);
  const factsRow = facts.parentNode;   // .header-sub – ohne Fakten (frische App) ganz ausgeblendet, kein leerer Abstand

  function updateFacts() {
    const parts = [];
    const n = totalSessions();
    if (n > 0) {
      parts.push(plural(n, 'Training', 'Trainings'));
      const first = firstTrainingDate();
      if (first) { const d = parseDay(first); parts.push(`seit ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`); }
    }
    facts.textContent = parts.join(' · ');
    if (factsRow) factsRow.hidden = !parts.length;
  }

  function quietSave(patch) {
    quiet = true;
    try { return store.saveSettings(patch); } finally { quiet = false; }
  }

  function render() {
    if (destroyed) return;
    flushKey();
    const y = window.scrollY;
    const s = store.getSettings();
    updateFacts();
    while (hdr.nextSibling) hdr.nextSibling.remove();   // Kopf (und Datei-Feld davor) bleiben stehen
    pg.append(bodyStats(s), ...goalsSection(s), ...inputSection(s), ...aiSection(s), ...themeSection(s), ...dataSection(s), ...appSection());
    window.scrollTo(0, y);
  }
  /** Gruppenkarte aus reinen Zeilen (.card.settings-list: Zeilen tragen den Abstand selbst, Haarlinien laufen durch) */
  const listCard = (...rows) => el('div', { class: 'card settings-list' }, el('div', { class: 'settings-rows' }, ...rows));
  /** Fußnote unter einer Gruppe (iOS-Einstellungen): .caption bündig mit der Textkante in der Karte */
  const footnote = (text, cls = '') => caption(text, 'settings-foot' + (cls ? ' ' + cls : ''));
  /** Karte + Fußnote als eine Gruppe (.stack: Fußnote 8 px unter der Karte statt negativer Ränder) */
  const withFoot = (cardEl, foot) => el('div', { class: 'stack' }, cardEl, foot);

  // ----- 0. Körperwerte wie PROFILE in Referenz 2 („186 CM · 77 KG · 70 KG“): Negativ-Kacheln direkt auf dem Grund, Einheit als Versal-Unterzeile -----
  // Ab 2 Einträgen AKTUELL · START · ZIEL (wie Start/Ziel im Gewicht-Screen), sonst GEWICHT · ZIEL. Gewicht/Start → Gewicht-Screen, Ziel → NumPad;
  // erreicht = stats.bodyGoal().reached (±0,3 kg, dieselbe Regel wie Heute und Gewicht) → Limetten-Haken. Leeres Ziel „FESTLEGEN“ wie überall.
  // Körpergewicht immer mit EINER Nachkommastelle (fmtBodyNum: „78,0“ wie im Gewicht-Screen). Lange Werte („102,4“) → .is-long.
  // Dreispaltig ≈ 72 px Innenbreite (320 px ≈ 61 px mit 12-px-Polster): die Einheit bleibt deshalb die Versal-Zeile – „81,1 kg“ an der Zahl passte nur
  // noch in 28 px statt 34 px, „102,4 kg“ und Kontextzeilen („NOCH 3,1 KG“ ≈ 75 px, „VOR 3 TAGEN“ ≈ 80 px) gar nicht; Datum und Restweg stehen einen Tipp
  // weiter auf Gewicht. Die Zahlstufe dieser Reihe gilt auch für die Ziel-Kacheln darunter (settings.css: nie größer als die Körperwerte).
  // Die Einheit ist ui.subUnit (span.sub-unit, läuft versal mit: „KG“ wie „77 / KG“ in Referenz 2) – dieselbe Auszeichnung wie jede Einheit einer Unterzeile.
  function bodyStats(s) {
    const ws = store.state.weights;
    const last = store.latestWeight();
    const cur = last && Number(last.kg) > 0 ? Number(last.kg) : 0;
    const start = ws.length >= 2 && Number(ws[0].kg) > 0 ? Number(ws[0].kg) : 0;
    const kg = Number(s.targetKg) || 0;
    const values = [cur ? fmtBodyNum(cur) : '–', start ? fmtBodyNum(start) : null, kg > 0 ? fmtBodyNum(kg) : '–'];
    const toWeight = () => navigate('/gewicht');
    const tiles = [
      statTile({ label: start ? 'Aktuell' : 'Gewicht', value: values[0], sub: cur ? subUnit('kg') : 'Eintragen', hero: true, onClick: toWeight }),
      start ? statTile({ label: 'Start', value: values[1], sub: subUnit('kg'), hero: true, onClick: toWeight }) : null,
      statTile({ label: 'Ziel', value: values[2], sub: kg > 0 ? subUnit('kg') : 'Festlegen', hero: true, reached: bodyGoal().reached, onClick: editTargetKg }),
    ].filter(Boolean);
    const long = values.some((v) => v && v.length >= 5);
    return el('div', { class: 'stat-grid settings-stats' + (tiles.length === 3 ? ' grid-3' : '') + (long ? ' is-long' : '') }, tiles);
  }

  // ----- 1. Ziele: Overline + 2×2 Kacheln KALORIEN · PROTEIN · KH · FETT direkt auf dem Grund (Tipp → NumPad); statt einer Anleitung „Zum Ändern antippen“
  // trägt jede Kachel oben rechts einen kleinen Stift (14 px, --muted, im .stat-icon-Platz wie die Glyphen der Heute-Kacheln).
  // Darunter eine Karte mit Trainingstagen, KH/Fett-Schalter und „Vorschlag berechnen ›“.
  // Unterzeile je Kachel eine eigene Kennzahl statt viermal „PRO TAG“: Kalorien „KCAL PRO TAG“ (die Einheit dieser Kachel, s. unitBelow) · Protein
  // „2,0 G PRO KG“ zum letzten Gewicht (immer eine Nachkommastelle; dasselbe „pro“ wie die Kalorien-Kachel daneben – „2,0 G/KG“ las sich in Versalien wie
  // ein Kürzel) · KH/Fett „42 % ENERGIE“ (Anteil am Kalorienziel, 4 bzw. 9 kcal je g). Einheiten laufen versal mit (ui.subUnit/subValue → span.sub-unit,
  // Einheiten-Regel der Unterzeilen): EINE Schreibweise in der ganzen Reihe wie „OF 2 130 KCAL“ in Referenz 2.
  function goalSub(id, v, kcal, bodyKg) {
    if (id === 'kcal') return [subUnit('kcal'), ' pro Tag'];
    if (id === 'protein') return bodyKg > 0 ? subValue(fmtNumFixed(v / bodyKg, 1), 'g', ['pro ', subUnit('kg')]) : null;
    if (kcal > 0) return `${fmtInt((v * (id === 'fat' ? 9 : 4) * 100) / kcal)} % Energie`;
    return null;
  }
  function goalsSection(s) {
    const goals = s.goals;
    const kcalGoal = goals ? Number(goals.kcal) || 0 : 0;
    const last = store.latestWeight();
    const bodyKg = last && Number(last.kg) > 0 ? Number(last.kg) : 0;
    const tiles = GOAL_FIELDS.map((f) => {
      const v = goals && Number(goals[f.id]) > 0 ? Math.round(Number(goals[f.id])) : 0;
      const tile = statTile({
        label: f.tile, value: v > 0 ? fmtInt(v) : '–', unit: v > 0 && !f.unitBelow ? f.unit : null, sub: v > 0 ? goalSub(f.id, v, kcalGoal, bodyKg) : 'Festlegen',
        onClick: () => editGoal(f),
      });
      // Stift in Kachel-Reihenfolge vor dem Wert (dort setzt statTile sein Icon); 14 px mit Strich 2,5 (≈ 1,5 px sichtbar), damit er nicht dünn wirkt
      tile.insertBefore(icon('edit', { size: 14, stroke: 2.5, className: 'stat-icon settings-edit' }), tile.querySelector('.stat-value'));
      return tile;
    });
    const weekSeg = segmented({
      items: WEEK_GOALS, value: WEEK_GOALS.some((w) => w.id === String(s.weekGoal)) ? String(s.weekGoal) : '4',
      onChange: (id) => store.saveSettings({ weekGoal: Number(id) }),
    });
    return [
      goals ? sectionTitle('Ziele') : el('div', { class: 'stack' }, sectionTitle('Ziele'),   // Hinweis 8 px unter der Overline (.stack statt negativem Rand)
        caption('Noch keine Ziele – tippe eine Kachel an oder lass dir einen Vorschlag berechnen.')),
      el('div', { class: 'stat-grid settings-goals' }, tiles),
      listCard(
        stackRow({ icon: 'calendar', label: 'Trainingstage pro Woche', control: weekSeg.el }),
        toggleRow({ icon: 'utensils', label: 'KH und Fett anzeigen', sub: 'Auf Essen', checked: s.showCarbsFat !== false, onChange: (on) => store.saveSettings({ showCarbsFat: on }) }),
        settingRow({ icon: 'sparkle', label: 'Vorschlag berechnen', sub: 'Aus deinem Körpergewicht', value: '', onClick: openSuggestSheet })),
    ].filter(Boolean);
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
    // „Kalorien-Ziel · 2.400 kcal“: bei laufender Pause landet die Bestätigung in der Pille – Titel = Teil vor „ · “ (kurz), der Wert wird Unterzeile
    toast({
      text: next > 0 ? `${f.label}-Ziel · ${f.fmt(next)}` : `${f.label}-Ziel entfernt`,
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
      text: next ? `Zielgewicht · ${fmtBodyKg(next)}` : 'Zielgewicht entfernt',   // „78,0 kg“ wie Kachel und Gewicht-Screen; Pille: Titel „Zielgewicht“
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
      content: el('div', { class: 'stack-lg settings-sheet-body' },
        el('div', { class: 'field' },
          el('div', { class: 'eyebrow center' }, last ? `Körpergewicht · Stand ${fmtWhen(last.date)}` : 'Körpergewicht'),   // „Stand gestern“ / „Stand 16. Dez.“ – Eyebrow wie die Feldtitel im Profil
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

  // ----- 2. Eingabe: Gewichtsschritt · Haptik · Pause nach Satz (Twist §1) – alle Zeilen mit iconRing, Unterzeilen einzeilig (≤ 32 Zeichen) -----
  function inputSection(s) {
    const stepSeg = segmented({ items: STEPS, value: stepId(s.stepKg), onChange: (id) => store.saveSettings({ stepKg: Number(id) }) });
    const restSeg = segmented({ items: REST_OPTIONS, value: restId(s.restSec), onChange: (id) => store.saveSettings({ restSec: Number(id) }) });
    Array.from(restSeg.el.children).forEach((b, i) => { if (REST_OPTIONS[i]) b.setAttribute('aria-label', REST_OPTIONS[i].spoken); });   // VoiceOver: „90 Sekunden“ statt „1:30“
    return [
      sectionTitle('Eingabe'),
      listCard(
        stackRow({ icon: 'dumbbell', label: 'Gewichtsschritt', sub: 'Standard · je Maschine änderbar', control: stepSeg.el }),
        toggleRow({ icon: 'wave', label: 'Haptik', sub: 'Kurzes Tippen beim Speichern', checked: s.haptics !== false, onChange: (on) => store.saveSettings({ haptics: on }) }),
        stackRow({ icon: 'clock', label: 'Pause nach Satz', sub: 'Stiller Countdown mit „+ Satz“', control: restSeg.el })),   // dasselbe Wort wie die Kapsel in der Pille
    ];
  }

  // ----- 3. KI-Erkennung: Karte mit Anbieter, Key-Feld, Status und Schalter; Datenschutz-Satz als Fußnote darunter -----
  function aiSection(s) {
    const ai = s.ai || {};
    const provider = providerOf(ai);
    const info = PROVIDER_INFO[provider];
    const keyField = info.keyField;

    const provSeg = segmented({
      items: PROVIDERS, value: provider,
      onChange: (id) => { flushKey(); session.test = null; store.saveSettings({ ai: { provider: id } }); },
    });

    // Key-Feld: EIN Feld in Systemschrift mit genau einem Knopf darin – leer „Einfügen“ (Zwischenablage), sonst das Auge (Anzeigen/Verbergen).
    // Speichern verzögert nach der Eingabe (ohne Neuaufbau der Seite).
    let shown = false;
    const input = el('input', {
      type: 'password', value: ai[keyField] || '', placeholder: info.placeholder, class: 'settings-key-input', id: 'settings-key',
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', inputmode: 'text', 'aria-label': info.keyLabel,
    });
    const eye = iconButton('eye', {
      label: 'Key anzeigen',
      onClick: () => {
        shown = !shown;
        input.type = shown ? 'text' : 'password';
        clear(eye); eye.append(icon(shown ? 'eyeOff' : 'eye', { size: 20 }));
        eye.setAttribute('aria-label', shown ? 'Key verbergen' : 'Key anzeigen');
        eye.setAttribute('title', shown ? 'Key verbergen' : 'Key anzeigen');
      },
    });
    const pasteBtn = el('button', { class: 'settings-key-paste', type: 'button', onClick: pasteKey }, 'Einfügen');
    const syncFieldButton = () => { const empty = !input.value; pasteBtn.hidden = !empty; eye.hidden = empty; };
    syncFieldButton();

    let timer = null;
    const commit = () => {
      clearTimeout(timer); timer = null;
      const v = input.value.trim();
      if (currentKey(keyField) === v) return;
      quietSave({ ai: { [keyField]: v } });
      session.test = null;
      updateStatus();
    };
    input.addEventListener('input', () => { syncFieldButton(); clearTimeout(timer); timer = setTimeout(commit, KEY_SAVE_DELAY); });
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
      syncFieldButton();
      commit();
      toast({
        text: 'Key eingefügt',
        actionLabel: 'Rückgängig',
        onAction: () => {
          session.test = null;
          if (input.isConnected) { quietSave({ ai: { [keyField]: prev } }); input.value = prev; syncFieldButton(); updateStatus(); }
          else store.saveSettings({ ai: { [keyField]: prev } });    // Karte wurde inzwischen neu aufgebaut → regulär speichern (Neuaufbau zeigt den alten Key)
        },
      });
    }

    // Statuszeile unter dem Feld: „Aktiv“ = Limetten-Tag (+ „Geprüft“), sonst ruhig als Punkt + Text („Nicht eingerichtet“, Fehler in --muted-strong).
    // Rechts genau eine Aktion: mit Key „Testen“ (.btn-sm, Spinner beim Prüfen, Morph bei Erfolg), ohne Key „Key holen ›“ (Link zum Anbieter).
    let busy = false;
    const stateTag = el('span', { class: 'tag accent settings-ai-tag' }, 'Aktiv');
    const stateDot = el('span', { class: 'settings-ai-dot', 'aria-hidden': 'true' });
    const stateText = el('span', { class: 'settings-ai-text' });
    const stateEl = el('div', { class: 'settings-ai-state', 'aria-live': 'polite' }, stateDot, stateTag, stateText);
    const testBtn = button('Testen', { kind: 'secondary', size: 'sm', onClick: runTest });
    const getKeyLink = el('a', { class: 'text-link settings-ai-get', href: info.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': info.linkLabel },
      el('span', null, 'Key holen'), icon('chevronRight', { size: 16 }));
    const privacyEl = footnote('');
    function statusInfo() {
      const st = aiStatus();
      if (busy) return { text: 'Prüfe' + ELLIPSIS };
      if (!st.configured) return { text: 'Nicht eingerichtet' };
      const t = session.test;
      const tested = t && t.provider === provider && t.key === currentKey(keyField) ? t : null;
      if (tested && !tested.ok) return { text: tested.message || 'Test fehlgeschlagen', strong: true };
      if (!st.enabled) return { text: 'KI ausgeschaltet' };
      if (!st.online) return { text: 'Offline · Key gespeichert' };
      return { active: true, text: tested ? 'Geprüft' : '' };
    }
    function updateStatus() {
      const i = statusInfo();
      const configured = aiStatus().configured;
      stateTag.hidden = !i.active;
      stateDot.hidden = !!i.active;
      stateText.textContent = i.text || '';
      stateText.hidden = !i.text;
      stateEl.classList.toggle('strong', !!i.strong);
      testBtn.hidden = !configured && !busy;
      getKeyLink.hidden = configured || busy;
      if (!busy) testBtn.disabled = !configured;
      privacyEl.textContent = aiCaption(provider, configured);
    }
    async function runTest() {
      flushKey();
      if (!aiStatus().configured) { updateStatus(); return; }
      const key = currentKey(keyField);
      busy = true; setLoading(testBtn, true); updateStatus();
      let r;
      try { r = await testKey(); } catch (e) { r = { ok: false, message: (e && e.message) || 'Test fehlgeschlagen' }; }
      busy = false;
      session.test = { provider, key, ok: !!r.ok, message: r.ok ? 'Aktiv' : (r.message || 'Test fehlgeschlagen') };
      if (!testBtn.isConnected) return;
      setLoading(testBtn, false);
      updateStatus();
      if (r.ok) morph(testBtn, 'Aktiv');
    }
    refreshAiStatus = updateStatus;
    updateStatus();

    // Anbieter-Segment mit eigener Feld-Überschrift wie das Key-Feld darunter („Anbieter“ · „Gemini API-Key“) – sonst steht ein nacktes Segment oben in der Karte.
    // Beschriftungen IN der Karte als Eyebrow (13/600 in Satzschreibung wie die Kachel-Labels): genau eine Versal-Ebene je Block – der Abschnittstitel darüber
    provSeg.el.setAttribute('aria-labelledby', 'settings-provider-label');
    return [
      sectionTitle('KI-Erkennung'),
      withFoot(el('div', { class: 'card settings-ai-card' },
        el('div', { class: 'field' }, el('div', { class: 'eyebrow', id: 'settings-provider-label' }, 'Anbieter'), provSeg.el),
        el('div', { class: 'field' },
          el('label', { class: 'eyebrow', for: 'settings-key' }, info.keyLabel),
          el('div', { class: 'settings-keyfield' }, input, pasteBtn, eye),
          el('div', { class: 'settings-ai-status' }, stateEl, testBtn, getKeyLink)),
        el('div', { class: 'settings-rows' },
          toggleRow({ icon: 'sparkle', label: 'KI verwenden', sub: 'Maschinen und Essen erkennen', checked: ai.useAI !== false, onChange: (on) => { flushKey(); store.saveSettings({ ai: { useAI: on } }); } }))),
      privacyEl),
    ];
  }

  // ----- 4. Darstellung: EINE Zeile „Erscheinungsbild“ wie „Gewichtsschritt“ (Icon-Ring, Titel, Unterzeile, Segment darunter) statt eines nackten Segments;
  // die Unterzeile sagt, was die Wahl bedeutet („Folgt dem iPhone“ / „Immer hell“ / „Immer dunkel“) – die Seite baut sich nach dem Speichern neu auf -----
  function themeSection(s) {
    const theme = THEMES.find((t) => t.id === s.theme) || THEMES[0];
    const seg = segmented({ items: THEMES, value: theme.id, onChange: (id) => store.saveSettings({ theme: id }) });
    return [sectionTitle('Darstellung'), listCard(stackRow({ icon: 'contrast', label: 'Erscheinungsbild', sub: theme.sub, control: seg.el }))];   // halb gefüllter Kreis – das Auge bleibt die Passwort-Glyphe des Key-Felds
  }

  // ----- 5. Daten: Fotos-Schalter, „Exportieren ›“ und „Importieren ›“ als Zeilen wie die übrigen Einstellungen (keine schweren Pillen);
  // ist ein Backup fällig, sagt es die Export-Zeile selbst (Unterzeile „Backup empfohlen“, Icon-Ring Türkis) statt einer zweiten Zeile mit derselben Aktion -----
  function dataSection(s) {
    const last = Number(s.lastBackupAt) || null;
    const due = backupDue(last);
    const exportRow = settingRow({ icon: 'share', label: 'Exportieren', sub: due ? 'Backup empfohlen' : 'Backup als Datei sichern', value: '', onClick: () => doExport(exportRow) });   // Datum steht in der Fußnote
    if (due) exportRow.classList.add('settings-due');
    const importRow = settingRow({ icon: 'download', label: 'Importieren', sub: 'Aus einer Backup-Datei', value: '', onClick: () => fileInput.click() });   // Pfeil in die Schale = Gegenstück zu Exportieren (Teilen)
    const storageEl = el('span', { hidden: true });          // „ · 38 MB belegt“ hängt an der Backup-Zeile, sobald die Schätzung da ist
    fillStorage(storageEl);
    const backupLine = last
      ? `Letztes Backup: ${fmtBackupDate(last)}${session.exportSize ? ` · ${APPROX}${fmtBytes(session.exportSize)}` : ''}`
      : 'Noch kein Backup';
    return [
      sectionTitle('Daten'),
      withFoot(listCard(
        toggleRow({ icon: 'image', label: 'Fotos einbeziehen', sub: 'Backup wird deutlich größer', checked: session.withPhotos, onChange: (on) => { session.withPhotos = on; } }),
        exportRow, importRow),
      footnote([backupLine, storageEl], 'tnum')),
    ];
  }

  async function fillStorage(node) {
    try {
      if (!navigator.storage || typeof navigator.storage.estimate !== 'function') return;
      const est = await navigator.storage.estimate();
      if (!node.isConnected || !est || !Number.isFinite(est.usage)) return;
      node.textContent = ` · ${fmtBytes(est.usage)} belegt`;
      node.hidden = false;
    } catch { /* egal */ }
  }

  /** row = Export-Zeile: während des Erstellens gedämpft und gesperrt (aria-disabled), Unterzeile „Erstelle …“ */
  async function doExport(row) {
    if (session.exporting) return;
    session.exporting = true;
    const sub = row ? row.querySelector('.setting-sub') : null;
    const oldSub = sub ? sub.textContent : '';
    if (row) { row.classList.add('is-busy'); row.setAttribute('aria-disabled', 'true'); if (sub) sub.textContent = 'Erstelle' + ELLIPSIS; }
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
      toast(`Backup erstellt · ${APPROX}${fmtBytes(blob.size)}`);
    } catch (e) {
      console.error('[settings] export', e);
      toast('Export fehlgeschlagen');
    } finally {
      session.exporting = false;
      if (row && row.isConnected) { row.classList.remove('is-busy'); row.removeAttribute('aria-disabled'); if (sub) sub.textContent = oldSub; }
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
      (data.machines || []).some((m) => m && m.photo) || (data.foodEntries || []).some((e) => e && e.photoThumb) ? 'mit Fotos' : 'ohne Fotos',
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
      content: el('div', { class: 'stack-lg settings-sheet-body' },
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
      if (lbl) lbl.textContent = 'Importiere' + ELLIPSIS;
      const snapshot = JSON.parse(JSON.stringify(store.exportJSON()));   // für „Rückgängig“
      try {
        await store.importJSON(replace ? data : prepareMerge(data), { replace });
        sheet.close();
        toast({
          text: replace ? 'Backup importiert · alles ersetzt' : 'Backup importiert · zusammengeführt',   // Pille: Titel „Backup importiert“, die Art als Unterzeile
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

  // ----- 6. App: „Als App installieren ›“ (gleicher Name wie der Hinweis auf Heute), Version; ganz unten „Alle Daten löschen“ als leiser Textknopf in Tinte
  // (.btn-destructive 15/600, zentriert, nie rot) – .btn-danger nur im Bestätigungsdialog -----
  function appSection() {
    return [
      sectionTitle('App'),
      listCard(
        isStandalone() ? null : settingRow({ icon: 'plusSquare', label: 'Als App installieren', sub: 'So geht’s', value: '', onClick: openInstallSheet }),   // Plus im Quadrat = „Zum Home-Bildschirm“ in Safari; das Teilen-Symbol gehört hier dem Export
        settingRow({ icon: 'info', label: 'Version', value: VERSION_LABEL })),
      button('Alle Daten löschen', { kind: 'destructive', icon: 'trash', className: 'settings-delete', onClick: deleteAll }),
    ];
  }

  function openInstallSheet() {
    // Schritte aus constants.INSTALL_STEPS (gleiche Quelle wie die Install-Karte auf Heute): je Schritt EIN Merkmal – das Symbol, das man in Safari antippt, im Icon-Ring links
    const step = (s) => el('div', { class: 'settings-step', role: 'listitem', 'aria-label': `Schritt ${s.n}: ${s.text}` },
      iconRing(s.icon, { size: 36 }), el('span', { class: 'grow', 'aria-hidden': 'true' }, s.text));
    // Sichtbar bleibt ein Satz; die Speicher-Details (getrennte Speicher, 7-Tage-Löschung, Übertragen) und Android liegen hinter „Mehr dazu“
    const more = el('div', { class: 'stack settings-install-more', hidden: true },
      caption('Safari und die installierte App haben getrennte Speicher, und im Safari-Tab löscht iOS deine Daten nach 7 Tagen ohne Besuch. Vorhandenes überträgst du per Daten → Exportieren/Importieren – nur den KI-Key trägst du in der App neu ein.'),
      caption('Android (Chrome): Menü ⋮ → „App installieren“.'));
    const moreBtn = button('Mehr dazu', { kind: 'text', size: 'sm', className: 'settings-more-btn', onClick: () => { more.hidden = false; moreBtn.hidden = true; } });
    const sheet = openSheet({
      title: 'Als App installieren',
      size: 'auto',
      content: el('div', { class: 'stack-lg settings-sheet-body' },
        el('div', { class: 'settings-steps', role: 'list' }, INSTALL_STEPS.map(step)),
        el('div', { class: 'stack settings-install-note' },
          caption('Als App bleiben Daten und Kamera-Freigabe erhalten – am besten zuerst installieren, dann eintragen.'),
          moreBtn, more)),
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
  const off = store.onStores(['settings', 'weights'], () => { if (!quiet) render(); });   // Gewichte: Körperwert-Kacheln + „g/kg“ der Protein-Kachel
  const offFacts = store.onStores(['sets'], () => { if (!destroyed) updateFacts(); });   // nur die Kopfzeile, kein Neuaufbau
  const onNet = () => refreshAiStatus();
  window.addEventListener('online', onNet);
  window.addEventListener('offline', onNet);
  render();

  return () => {
    off();
    offFacts();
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
