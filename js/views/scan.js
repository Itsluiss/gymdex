// GymDex – Scanner (SPEC §2.1, §2.2, §6.2; Redesign §3.4, §4.1/4.2/4.6/4.7): Vollbild-Kamera als Modal (Tab-Leiste blendet app.js aus).
// Drei Segmente: Maschine (Auslöser → Foto einfrieren → Satz-Sheet „Erkenne…“ → KI oder Wähler) · Barcode (EAN/UPC → Menge-Sheet)
// · Essen (Teller fotografieren + Sprach-/Textnotiz → Mahlzeit-Sheet). Routen: #/scan/maschine · #/scan/barcode/:date? · #/scan/essen/:date?/:meal?
// Ein Kamera-Stream; der Moduswechsel startet ihn nicht neu. iOS hat nur eine Medien-Sitzung: vor Diktat und Mahlzeit-Sheet stoppt die
// Kamera, das letzte Bild bleibt als .scan-frozen stehen, danach startet sie wieder.
// Laufende Pause (die Pausen-Pille ist im Scanner aus): eigene Glas-Kapsel über der Zuletzt-Reihe – genau dort sucht man in der Pause die nächste Maschine.

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, icon, button, iconButton, segmented, thumb, toast, haptic, openSheet, caption, sheetCount, micButton, emptyState, ring, iconRing } from '../core/ui.js';
import { isCameraSupported, startCamera, stopCamera, getStream, torchSupported, setTorch, captureAll, captureFrame } from '../core/camera.js';
import { startBarcodeScan, decodeImage, isValidBarcode } from '../core/barcode.js';
import { lookupBarcode } from '../core/off.js';
import { fileToDataURL } from '../core/img.js';
import { aiStatus, identifyMachine } from '../core/ai.js';
import { speechSupported, dictate } from '../core/speech.js';
import { dayByMachine, sortMachines, recentFoods } from '../core/stats.js';
import { saveFood, readdRecent } from '../core/nutrition.js';
import { fmtKcal, fmtGrams, fmtDuration, shortName, APPROX, ELLIPSIS } from '../core/format.js';
import { today } from '../core/dates.js';
import { MEALS } from '../core/constants.js';
import { openSetSheet } from '../components/setSheet.js';
import { openMachinePicker, fixSheetClose } from '../components/machinePicker.js';
import { openAmountSheet, toastAdded } from '../components/amountSheet.js';
import { openAddFoodSheet } from '../components/addFoodSheet.js';
import { openMealSheet } from '../components/mealSheet.js';
import * as restTimer from '../components/restTimer.js';

const RECENT_MACHINES = 4;
const RECENT_FOODS = 8;
const HINT_FADE_MS = 2000;
const HINT_FADE_ESSEN_MS = 4000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MODES = ['maschine', 'barcode', 'essen'];
const MODE_LABEL = { maschine: 'Maschine', barcode: 'Barcode', essen: 'Essen' };
const NOTE_PLACEHOLDER = `Sprachnotiz oder tippen${ELLIPSIS}`;   // geschütztes Leerzeichen vor „…“ (format.ELLIPSIS): bricht nie allein um
const CAM_STARTING = `Kamera startet noch${ELLIPSIS}`;
const validMeal = (id) => (MEALS.some((m) => m.id === id) ? id : null);
let fallbackToastShown = false;   // „Diktat über die Tastatur“ einmal pro Sitzung

const corners = () => ['tl', 'tr', 'bl', 'br'].map((c) => el('span', { class: 'scan-corner ' + c }));
/** Heute benutzte Maschinen zuerst, dann zuletzt genutzte – maximal n */
function recentMachines(n) {
  const out = []; const seen = new Set();
  for (const g of dayByMachine(today())) if (g.machine && !seen.has(g.machineId)) { seen.add(g.machineId); out.push(g.machine); }
  for (const m of sortMachines(store.state.machines, 'recent')) {
    if (out.length >= n) break;
    if (!seen.has(m.id)) { seen.add(m.id); out.push(m); }
  }
  return out.slice(0, n);
}
const foodUnit = (item) => (item.food && item.food.unit === 'ml' ? 'ml' : 'g');
/** Menge eines Zuletzt-Chips wie auf Heute/Essen: Lebensmittel „250 g“, Gericht ohne Lebensmittel (KI-Mahlzeit, Schnell-Eintrag) die kcal – geschätzt „≈ 445 kcal“ */
function recentAmount(it) {
  if (it.foodId && it.grams) return fmtGrams(it.grams, foodUnit(it));
  const est = !it.foodId && store.state.foodEntries.some((e) => e.ts === it.lastTs && !e.foodId && e.source === 'ai');
  return `${est ? APPROX : ''}${fmtKcal(it.kcal)}`;
}
const hasKcal = (p) => !!(p && p.per100 && p.per100.kcal !== null && p.per100.kcal !== undefined);
function callIf(handle, fn, arg) {
  if (handle && typeof handle[fn] === 'function') { try { handle[fn](arg); } catch (e) { console.error('[scan]', fn, e); } }
}
function stopTracks(s) {
  if (s && typeof s.getTracks === 'function') for (const t of s.getTracks()) { try { t.stop(); } catch { /* egal */ } }
}

export default {
  name: 'scan',
  title: 'Scan',
  render(root, params = []) {
    let mode = MODES.includes(params[0]) ? params[0] : 'maschine';
    // Optionaler Zieltag (Essen-Tab mit anderem Tag): #/scan/barcode/2026-12-22 · #/scan/essen/2026-12-22/mittag
    let targetDate = DATE_RE.test(params[1] || '') && params[1] <= today() ? params[1] : today();
    const targetMeal = validMeal(params[2]);   // Essen-Modus: Mahlzeit aus der Route (sonst wählt das Sheet nach Uhrzeit)
    const openedTs = Date.now();  // Zähler: Essen-Einträge des Zieltags, die seit dem Öffnen dazukamen (Rückgängig zählt zurück)
    let destroyed = false;
    let camState = 'starting';   // 'starting' | 'ok' | 'denied' | 'missing' | 'busy' (Kamera gerade belegt)
    let camToken = 0;
    let liveStream = null;       // der Stream, der gerade am <video> hängt (Sicherheitsnetz gegen verspätete Starts)
    let scanner = null, scannerStarting = null;
    let torchOn = false, busy = false, hintTimer = 0;
    let busyTries = 0;           // automatische Neustarts nach „Kamera belegt“ (begrenzt, sonst Dauerschleife bei FaceTime & Co.)
    let note = '', noteBefore = '', interim = '', dict = null;   // Essen: Sprach-/Textnotiz (bleibt erhalten, bis die View schließt)
    let dictHold = false, sheetHold = false;                   // Kamera absichtlich aus: Diktat bzw. Mahlzeit-Sheet (iOS: eine Medien-Sitzung)

    // ---------- DOM ----------
    const video = el('video', { class: 'scan-video', playsInline: true, muted: true, autoplay: true });
    video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
    const frozen = el('img', { class: 'scan-frozen', alt: '', hidden: true });
    const brackets = el('div', { class: 'scan-brackets' }, corners());
    const reticle = el('div', { class: 'scan-reticle', hidden: true }, corners());
    const hint = el('div', { class: 'scan-hint' });
    const fallback = el('div', { class: 'card scan-fallback', hidden: true });
    const stage = el('div', { class: 'scan-stage' }, brackets, reticle, hint, fallback);

    const seg = segmented({ items: MODES.map((id) => ({ id, label: MODE_LABEL[id] })), value: mode, onChange: setMode, className: 'scan-seg' });
    // Modusnamen stehen immer ganz (nie „Masc…“): jedes Segment ist mindestens so breit wie sein Name im FETTEN (gewählten) Schnitt – data-label trägt den
    // Namen für die Breitenreserve in scan.css, so rückt beim Wechsel kein Segment
    for (const b of seg.el.querySelectorAll('.segment')) b.dataset.label = b.textContent;
    const torchBtn = iconButton('flash', { label: 'Licht', className: 'translucent', onClick: toggleTorch });
    torchBtn.setAttribute('aria-pressed', 'false');
    const top = el('div', { class: 'scan-top' },
      iconButton('x', { label: 'Schließen', className: 'translucent', onClick: close }), seg.el, el('div', { class: 'scan-top-right' }, torchBtn));
    /** Licht-Knopf nur mit Taschenlampe; .no-torch gibt der Modus-Leiste bei ≤ 340 px dessen Spalte (scan.css) – statt 52 px leer daneben */
    function showTorch(on) { torchBtn.hidden = !on; top.classList.toggle('no-torch', !on); }
    showTorch(false);

    // Maschine + Essen: Auslöser mittig, links „Aus Fotos“, rechts „Maschine wählen“ (im Essen-Modus nur Platzhalter)
    const recentEl = el('div', { class: 'scan-recent', hidden: true });
    // Pause (nur Maschinen-Modus – sie gehört zum Training): Kapsel Ring 20 · „Pause“ · „1:18“, abgelaufen Limette-Haken · „Weiter!“; reine Anzeige ohne
    // „+ Satz“/× – ein Tipp öffnet das Satz-Sheet der Pausen-Maschine (restTimer.openCurrent = Tipp auf die Pille)
    const restRing = ring({ value: 1, max: 1, size: 20, stroke: 2.5, className: 'scan-rest-ring' });
    restRing.el.setAttribute('aria-hidden', 'true');
    const restCheck = iconRing('check', { size: 20, kind: 'accent', className: 'scan-rest-check' });   // Haken 14 = 0,7 × 20 (Kern-Regel, Strich fest 2,5)
    const restLabel = el('span', { class: 'scan-rest-label' }, 'Pause');
    const restTime = el('span', { class: 'scan-rest-time tnum' });
    const restEl = el('button', { class: 'scan-rest', type: 'button', hidden: true, onClick: () => restTimer.openCurrent() }, restRing.el, restCheck, restLabel, restTime);
    const fileInput = el('input', { type: 'file', accept: 'image/*', hidden: true, onChange: onFile });
    const captureInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: onFile });
    const shutter = el('button', { class: 'scan-shutter', type: 'button', 'aria-label': 'Foto aufnehmen', onClick: shoot });
    const fileBtn = iconButton('image', { label: 'Aus Fotos', className: 'translucent lg', size: 22, onClick: () => fileInput.click() });
    const pickBtn = iconButton('list', { label: 'Maschine wählen', className: 'translucent lg', size: 22, onClick: pickWithoutPhoto });
    const controls = el('div', { class: 'scan-controls' }, el('div', { class: 'scan-controls-side' }, fileBtn), shutter, el('div', { class: 'scan-controls-side' }, pickBtn));
    // Essen: Notizzeile – Mikrofon · Text (Tipp öffnet das Feld) · „Nur Notiz“ sobald etwas da ist
    const mic = micButton({ onToggle: toggleDictation, label: 'Sprachnotiz' });
    const noteText = el('button', { class: 'scan-note-text is-placeholder', type: 'button', onClick: openNoteInput }, NOTE_PLACEHOLDER);   // aria-label setzt renderNote()
    const noteInput = el('input', {
      class: 'scan-note-input', type: 'text', hidden: true, placeholder: NOTE_PLACEHOLDER, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
      'aria-label': 'Sprachnotiz', onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); noteInput.blur(); } }, onBlur: commitNoteInput,
    });
    const onlyNoteBtn = button('Nur Notiz', { kind: 'secondary', size: 'sm', className: 'scan-note-only', onClick: () => openMeal(null) });
    onlyNoteBtn.hidden = true;
    const noteRow = el('div', { class: 'scan-note', hidden: true }, mic.el, el('div', { class: 'scan-note-field' }, noteText, noteInput), onlyNoteBtn);
    const panelM = el('div', { class: 'scan-bottom-panel' }, restEl, recentEl, noteRow, controls);
    // Barcode-Modus
    const counterEl = el('div', { class: 'scan-counter' });
    const chipsEl = el('div', { class: 'chips chips-scroll scan-chips', hidden: true });
    const controlsB = el('div', { class: 'scan-controls scan-controls-b' },
      el('button', { class: 'scan-side', type: 'button', onClick: openCodeEntry }, icon('barcode', { size: 20 }), el('span', null, 'Code eingeben')),
      el('button', { class: 'scan-side', type: 'button', onClick: openSearch }, icon('search', { size: 20 }), el('span', null, 'Suchen')));
    const panelB = el('div', { class: 'scan-bottom-panel', hidden: true }, counterEl, chipsEl, controlsB);
    const bottom = el('div', { class: 'scan-bottom' }, panelM, panelB, fileInput, captureInput);

    const scanEl = el('div', { class: 'scan' }, video, frozen, top, stage, bottom);   // .no-cam (renderFallback): fester Anker der Ersatzkarte
    root.append(scanEl);

    // ---------- Kamera ----------
    async function startCam() {
      if (destroyed || dictHold || sheetHold) return;   // Kamera absichtlich aus (Diktat / Mahlzeit-Sheet) – startet danach über releaseCamera()
      if (!isCameraSupported()) { camState = 'missing'; renderMode(); return; }
      const token = ++camToken;
      camState = 'starting'; renderMode();
      try {
        const stream = await startCamera(video);
        if (destroyed || token !== camToken) {
          // verspätet (View weg oder inzwischen neu gestartet): diesen Stream freigeben, einen laufenden wieder anhängen
          stopTracks(stream);
          if (!destroyed) reattachVideo();
          return;
        }
        liveStream = stream;
        camState = 'ok'; busyTries = 0;
        torchOn = false; showTorch(torchSupported()); torchBtn.setAttribute('aria-pressed', 'false');
        renderMode();
        if (mode === 'barcode') startScanner();
      } catch (e) {
        if (destroyed || token !== camToken) return;
        const name = (e && e.name) || '';
        const denied = name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError';
        // iOS meldet eine belegte Kamera (FaceTime/PiP, Rückkehr aus dem Hintergrund) als NotReadable/Abort – ist keine fehlende Kamera
        const camBusy = name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError';
        camState = denied ? 'denied' : camBusy ? 'busy' : 'missing';
        console.warn('[scan] Kamera', name, e && e.message);
        renderMode();
        if (camBusy && busyTries++ < 3) setTimeout(() => { if (!destroyed && camState === 'busy' && document.visibilityState !== 'hidden') startCam(); }, 1000);
      }
    }
    function stopAll() {
      stopScanner(); stopCamera();
      // Sicherheitsnetz: camera.js kennt nur den zuletzt gestarteten Stream – unseren laufenden auf jeden Fall beenden
      stopTracks(liveStream); stopTracks(video.srcObject);
      liveStream = null; video.srcObject = null;
    }
    /** ZXing kann beim Stoppen das srcObject lösen (und ein verspäteter Start es überschreiben) – laufenden Stream wieder anhängen */
    function reattachVideo() {
      const s = [getStream(), liveStream].find((x) => x && x.active);
      if (s && video.srcObject !== s) { video.srcObject = s; video.play().catch(() => {}); }
    }
    async function toggleTorch() {
      torchOn = !torchOn;
      const ok = await setTorch(torchOn);
      if (!ok) torchOn = false;
      torchBtn.setAttribute('aria-pressed', String(torchOn));
    }

    // ---------- Barcode-Scanner ----------
    function startScanner() {
      if (destroyed || scanner || scannerStarting || mode !== 'barcode' || camState !== 'ok') return;
      scannerStarting = startBarcodeScan(video, { onCode, onError: (e) => console.warn('[scan] Barcode', e && e.message) })
        .then((s) => {
          if (destroyed || mode !== 'barcode' || camState !== 'ok') { try { s.stop(); } catch { /* egal */ } reattachVideo(); return; }
          scanner = s;
          if (sheetCount() > 0) s.pause();
        })
        .catch((e) => { console.warn('[scan] ZXing', e); if (!destroyed) toast('Barcode-Scanner nicht verfügbar – Code eingeben'); })
        .finally(() => { scannerStarting = null; });
    }
    function stopScanner() {
      if (scanner) { try { scanner.stop(); } catch { /* egal */ } scanner = null; }
      if (!destroyed) reattachVideo();
    }
    const pauseScan = () => { if (scanner) scanner.pause(); };
    const resumeScan = () => { if (scanner && !destroyed && sheetCount() === 0) scanner.resume(); };

    function onCode(code) {
      if (destroyed || sheetCount() > 0 || (scanner && scanner.paused)) return;
      reticle.classList.remove('flash'); void reticle.offsetWidth; reticle.classList.add('flash');
      haptic();
      handleCode(code);
    }
    /** Lokal bekannt → Menge-Sheet sofort; sonst Sheet mit „Lade Produkt…“ und Open Food Facts */
    function handleCode(code) {
      const clean = String(code || '').replace(/\D/g, '');
      if (!isValidBarcode(clean)) { toast('Ungültiger Barcode'); return; }
      pauseScan();
      const common = { date: targetDate, onSaved: noteAdded, onClose: resumeScan };
      let h = null;
      try {
        const local = store.foodByBarcode(clean);
        if (local) h = openAmountSheet({ food: local, ...common });
        else {
          h = openAmountSheet({ loading: true, barcode: clean, ...common });
          if (h) {
            lookupBarcode(clean)
              .then((p) => {
                if (!p) { callIf(h, 'setManual', 'Nicht gefunden – Werte eingeben'); return; }
                // ohne kcal nicht speichern: das Menge-Sheet wechselt dann in den manuellen Modus mit Name/Marke vorbelegt
                callIf(h, 'setFood', hasKcal(p) ? saveFood(p) : p);
              })
              .catch((e) => {
                const notFound = /HTTP 404/.test(String((e && e.message) || ''));   // OFF meldet unbekannte Codes als 404
                callIf(h, 'setManual', notFound ? 'Nicht gefunden – Werte eingeben' : 'Keine Verbindung – Werte eingeben');
              });
          }
        }
      } catch (e) { console.error('[scan] Menge-Sheet', e); }
      if (!h) resumeScan();
    }
    /** Zähler: seit dem Öffnen am Zieltag dazugekommene Einträge, die noch im Store sind (auch Schnell-Hinzufügen aus der Suche) */
    function noteAdded() { updateCounter(); }
    function addedCount() {
      return store.state.foodEntries.filter((e) => e.date === targetDate && (e.ts || 0) >= openedTs).length;
    }
    function updateCounter() {
      const n = addedCount();
      counterEl.textContent = n ? `${n} hinzugefügt · Nächstes Produkt${ELLIPSIS}` : (camState === 'ok' ? 'Barcode in den Rahmen halten' : '');
    }
    /** Zuletzt-Chips wie auf Heute/Essen: Name aus ganzen Wörtern (Gericht auf den Kern) + Menge als .chip-sub */
    function renderFoodChips() {
      clear(chipsEl);
      const items = recentFoods(RECENT_FOODS);
      chipsEl.hidden = items.length === 0;
      for (const it of items) {
        const amount = recentAmount(it);
        chipsEl.append(el('button', { class: 'chip', type: 'button', 'aria-label': `${it.name || 'Eintrag'} ${amount} hinzufügen`, onClick: () => readd(it) },
          el('span', null, shortName(it.name || 'Eintrag', { dish: !it.foodId })), el('span', { class: 'chip-sub tnum' }, amount)));
      }
    }
    /** Ein Tipp = eingetragen; Bestätigung wie überall beim Essen (amountSheet.toastAdded: „HINZUGEFÜGT · MITTAG“ · „+158 kcal“ · Name · Menge, Rückgängig) */
    function readd(it) {
      let entry = null;
      try { entry = readdRecent(it, { date: targetDate }); } catch (e) { console.error('[scan] Zuletzt', e); }
      if (!entry) { toast('Konnte nicht hinzufügen'); return; }
      toastAdded(entry);
      noteAdded(entry);
    }
    /** Eigenes Eingabe-Sheet: der NumPad des Design-Systems fasst nur 6 Ziffern (EAN braucht 8–13) */
    function openCodeEntry() {
      pauseScan();
      const input = el('input', {
        class: 'scan-code-input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', placeholder: '4008400401425', autocomplete: 'off',
        enterkeyhint: 'search', 'aria-label': 'Barcode', onKeydown: (e) => { if (e.key === 'Enter') submit(); },
      });
      const hintEl = caption('Die Ziffern unter dem Strichcode (8 oder 13 Stellen).');
      // „Suchen“ neben dem Feld statt im Footer: der iOS-Ziffernblock hat keine Return-Taste und verdeckt den Footer
      const h = openSheet({
        title: 'Barcode eingeben', size: 'auto', onClose: resumeScan,
        content: el('div', { class: 'stack' }, el('div', { class: 'scan-code-row' }, input, button('Suchen', { kind: 'primary', size: 'sm', onClick: submit })), hintEl),
      });
      fixSheetClose(h);
      function submit() {
        const code = input.value.replace(/\D/g, '');
        if (!isValidBarcode(code)) { hintEl.textContent = 'Bitte 8 oder 12–14 Ziffern eingeben.'; input.focus(); return; }
        h.close();
        handleCode(code);
      }
    }
    function openSearch() {
      pauseScan();
      let h = null;
      try { h = openAddFoodSheet({ date: targetDate, segment: 'search', onSaved: noteAdded }); } catch (e) { console.error('[scan] Suchen', e); }
      if (h && h.closed && typeof h.closed.then === 'function') h.closed.then(resumeScan); else resumeScan();
    }

    // ---------- Maschine ----------
    function freeze(src) { frozen.src = src; frozen.hidden = false; }
    function unfreeze() { frozen.hidden = true; }
    /** Foto-Set → Satz-Sheet „Erkenne…“ → KI (wenn bereit) oder Wähler */
    function startRecognition(imgs) {
      if (destroyed || !imgs) return;
      freeze(imgs.photo);
      let h = null;
      try { h = openSetSheet({ status: 'recognizing', photo: imgs.photo, thumb: imgs.thumb, aiImage: imgs.aiImage, date: today(), onClose: unfreeze }); }
      catch (e) { console.error('[scan] Satz-Sheet', e); }
      if (!h || typeof h.setRecognition !== 'function') { unfreeze(); return; }
      const ai = aiStatus();
      if (!ai.ready) {
        // Kein Key / KI aus → Wähler ohne Hinweis (bewusste Einstellung); nur offline bekommt eine Zeile
        h.setRecognition(null, { caption: ai.enabled && ai.configured ? 'Offline – wähle selbst' : null });
        return;
      }
      identifyMachine(imgs.aiImage, store.state.machines)
        .then((r) => h.setRecognition(r))
        .catch((e) => { console.warn('[scan] KI', e && e.message); h.setRecognition(null); });
    }
    /** Auslöser: Maschine → Erkennung, Essen → Mahlzeit-Sheet (Standbild bleibt stehen, Kamera stoppt) */
    async function shoot() {
      if (busy || destroyed || sheetHold) return;
      if (dict) { dict.stop(); return; }   // Diktat zuerst beenden – die Kamera kommt danach zurück
      if (camState !== 'ok') { if (camState === 'starting') toast(CAM_STARTING); else captureInput.click(); return; }
      if (!video.videoWidth) { toast(CAM_STARTING); return; }
      busy = true; shutter.disabled = true;
      haptic();   // Auslöser-Rückmeldung (Spec §4.2.1) – sofort beim Tipp, in beiden Foto-Modi
      try {
        const imgs = await captureAll(video);
        if (destroyed) return;
        if (mode === 'essen') openMeal(imgs); else startRecognition(imgs);
      }
      catch (e) { console.error('[scan] Foto', e); toast('Foto fehlgeschlagen'); }
      finally { busy = false; shutter.disabled = false; }
    }
    /** „Aus Fotos“ / Fallback-Aufnahme: gleiche Pipeline wie der Auslöser; im Barcode-Modus wird das Bild dekodiert */
    async function onFile(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const dataURL = await fileToDataURL(file, { max: mode === 'barcode' ? 1600 : 1024, quality: 0.82 });   // Barcode: mehr Auflösung für kleine Codes
        if (destroyed) return;
        if (mode === 'barcode') {
          const code = await decodeImage(dataURL);
          if (destroyed) return;
          if (code) { haptic(); handleCode(code); } else toast('Kein Barcode erkannt – Code eingeben');
          return;
        }
        const imgs = await captureAll(dataURL);
        if (destroyed) return;
        if (mode === 'essen') openMeal(imgs); else startRecognition(imgs);
      } catch (err) { console.error('[scan] Datei', err); toast('Bild konnte nicht gelesen werden'); }
    }
    function pickWithoutPhoto() {
      openMachinePicker({
        onPick: (r) => {
          if (!r) return;
          openSetSheet({ machineId: r.machineId || null, newMachine: r.newMachine || null, status: r.machineId ? 'manual' : 'new', date: today() });
        },
      });
    }
    /** Pausen-Kapsel aus restTimer.current(): je Sekunde (restTimer.subscribe), beim Moduswechsel und beim Öffnen. .scan.has-rest hält in der
     *  Kamera-Ersatzansicht die Reserve der Bühne um die Kapsel größer – solange die Pause läuft in JEDEM Modus, sonst spränge die Karte beim
     *  Segmentwechsel (scan.css) */
    function renderRest() {
      if (destroyed) return;
      const r = restTimer.current();
      const show = !!r && mode === 'maschine';
      restEl.hidden = !show;
      scanEl.classList.toggle('has-rest', !!r);
      if (!show) return;
      const m = store.machine(r.machineId);
      const name = m ? m.name : 'Maschine';
      const done = !!r.done;
      if (restEl.classList.contains('is-done') !== done) restEl.classList.toggle('is-done', done);   // nur beim Wechsel: die Haken-Pulse starten einmal
      const time = done ? '' : fmtDuration(Math.ceil(r.remainingMs / 1000));
      const lbl = done ? 'Weiter!' : 'Pause';
      if (restLabel.textContent !== lbl) restLabel.textContent = lbl;
      if (restTime.textContent !== time) restTime.textContent = time;
      restTime.hidden = done;
      if (!done) restRing.set(r.remainingMs, Math.max(r.remainingMs, r.totalMs));
      restEl.setAttribute('aria-label', done ? `Pause vorbei · ${name}, Satz eintragen` : `Pause ${time} · ${name}, Satz eintragen`);
    }
    function renderRecent() {
      clear(recentEl);
      const list = recentMachines(RECENT_MACHINES);
      recentEl.hidden = list.length === 0 || mode === 'essen';
      for (const m of list) {
        recentEl.append(el('button', { class: 'scan-recent-item', type: 'button', title: m.name, onClick: () => openSetSheet({ machineId: m.id, status: 'manual', date: today() }) },
          thumb(m.thumb, { size: 56, radius: 16 }), el('span', { class: 'scan-recent-name' }, m.name)));   // Radius wie die Zuletzt-Kacheln im Wähler
      }
    }

    // ---------- Essen (Redesign §4.1/4.2/4.6) ----------
    /** Kamera absichtlich anhalten (iOS: eine Medien-Sitzung für Mikrofon bzw. Sheet); optional das letzte Bild als Standbild behalten */
    function holdCamera(keepFrame) {
      if (keepFrame && camState === 'ok' && video.videoWidth && frozen.hidden) {
        try { freeze(captureFrame(video, { max: 720, quality: 0.7 })); } catch { /* egal */ }
      }
      camToken++;
      stopAll();
      if (camState === 'ok') camState = 'starting';
      renderMode();
    }
    /** Kamera nach Diktat/Sheet wieder starten, sobald nichts mehr dagegen spricht */
    function releaseCamera() {
      if (destroyed || dictHold || sheetHold || document.visibilityState === 'hidden') return;
      unfreeze();
      startCam();
    }
    /** Mahlzeit-Sheet mit Foto und/oder Notiz; die Notiz bleibt im Scanner erhalten, falls das Sheet ohne Speichern schließt */
    function openMeal(image) {
      if (destroyed || sheetHold) return;
      if (dict) { try { dict.abort(); } catch { /* egal */ } }
      sheetHold = true;
      holdCamera(!image);
      if (image && image.photo) freeze(image.photo);
      let h = null;
      try {
        h = openMealSheet({
          image, note, date: targetDate, meal: targetMeal,
          onSaved: () => { if (!destroyed) router.back('/essen'); },
          onClose: () => { sheetHold = false; releaseCamera(); },
        });
      } catch (e) { console.error('[scan] Mahlzeit-Sheet', e); }
      if (!h) { sheetHold = false; toast('Mahlzeit-Sheet nicht verfügbar'); releaseCamera(); }
    }
    /** Diktat im Scanner (§4.6): Kamera stoppt vorher, Standbild bleibt; Fehler → Tastatur-Fallback, no-speech leise zurück */
    function toggleDictation(state) {
      if (state === 'listening') { if (dict) dict.stop(); return; }
      if (dict || destroyed || sheetHold) return;
      if (!speechSupported()) { mic.set('off'); keyboardFallback(); return; }
      haptic();
      noteBefore = note; interim = '';
      dictHold = true;
      holdCamera(true);
      mic.set('listening'); renderNote();
      dict = dictate({
        onInterim: (t) => { interim = t; renderNote(); },
        onFinal: (t) => { note = (note + ' ' + t).trim(); if (!noteInput.hidden) noteInput.value = note; },
        onEnd: () => {
          dict = null; interim = ''; dictHold = false;
          if (mic.get() !== 'off') mic.set('idle');
          renderNote();
          releaseCamera();
        },
        onError: (code) => {
          if (code === 'no-speech' || code === 'aborted' || code === 'busy') return;   // leise zurück auf idle (onEnd folgt)
          if (code !== 'silent') mic.set('off');   // unsupported / not-allowed / audio-capture / network → Knopf weg, Tastatur bleibt
          keyboardFallback();
        },
      });
    }
    function keyboardFallback() {
      showNoteInput();
      if (!fallbackToastShown) { fallbackToastShown = true; toast('Diktat über die Tastatur (Mikrofon-Taste)'); }
    }
    function openNoteInput() {
      if (dict) { dict.stop(); return; }   // Tipp während des Diktats beendet es; der Text landet in der Zeile
      showNoteInput();
    }
    function showNoteInput() {
      if (destroyed) return;
      noteInput.value = note; noteText.hidden = true; noteInput.hidden = false;
      try { noteInput.focus(); } catch { /* egal */ }
    }
    function commitNoteInput() {
      const v = noteInput.value.replace(/\s+/g, ' ').trim();
      noteInput.hidden = true; noteText.hidden = false;
      note = v;
      renderNote();
    }
    function renderNote() {
      const listening = mic.get() === 'listening';
      const text = listening ? (noteBefore + ' ' + interim).trim() : note;
      noteText.textContent = text || NOTE_PLACEHOLDER;
      noteText.classList.toggle('is-placeholder', !text);
      // VoiceOver: Zweck + aktueller Inhalt (Platzhalter bzw. Zwischenstand des Diktats) – ein fester Name würde den Text überdecken
      noteText.setAttribute('aria-label', `${listening ? 'Diktat beenden' : 'Notiz bearbeiten'} · ${text || NOTE_PLACEHOLDER}`);
      noteRow.classList.toggle('listening', listening);
      onlyNoteBtn.hidden = !note || listening;
    }

    // ---------- Modus / Darstellung ----------
    function setMode(m) {
      const next = MODES.includes(m) ? m : 'maschine';
      if (next !== mode) {
        if (dict) { try { dict.abort(); } catch { /* egal */ } }   // Essen-Segment verlassen beendet ein laufendes Diktat (Notiz bleibt)
        mode = next;
        try { history.replaceState(history.state, '', routeFor()); } catch { /* egal */ }   // URL ohne Neu-Render
      }
      seg.set(mode);
      renderRecent();
      renderMode();
      if (mode === 'barcode') startScanner(); else stopScanner();
    }
    /** #/scan/<modus>[/<datum>[/<mahlzeit>]] – Datum nur, wenn es nicht heute ist oder eine Mahlzeit folgt */
    function routeFor() {
      let p = '#/scan/' + mode;
      if (mode !== 'maschine' && (targetDate !== today() || (mode === 'essen' && targetMeal))) p += '/' + targetDate;
      if (mode === 'essen' && targetMeal) p += '/' + targetMeal;
      return p;
    }
    function showHint() {
      clearTimeout(hintTimer);
      const text = mode === 'maschine' ? 'Maschine fotografieren' : mode === 'essen' ? 'Teller ganz ins Bild · Sprachnotiz macht es genauer' : '';
      hint.textContent = text;
      hint.hidden = !text || camState !== 'ok';
      if (hint.hidden) return;
      hint.classList.remove('fade');
      hintTimer = setTimeout(() => hint.classList.add('fade'), mode === 'essen' ? HINT_FADE_ESSEN_MS : HINT_FADE_MS);
    }
    function renderMode() {
      const isB = mode === 'barcode', isE = mode === 'essen';
      const live = camState === 'ok' || camState === 'starting';
      video.hidden = !live;
      brackets.hidden = isB || !live;
      brackets.classList.toggle('ratio-43', isE);   // Essen: Teller im 4:3-Rahmen
      reticle.hidden = !isB || !live;
      panelM.hidden = isB; panelB.hidden = !isB;
      noteRow.hidden = !isE;                         // Notizzeile bleibt auch ohne Kamera (Nur-Notiz-Weg)
      pickBtn.hidden = isE;                          // Essen: rechts nur Platzhalter, Auslöser bleibt mittig
      controls.hidden = !live; controlsB.hidden = !live;
      showHint();
      renderFallback();
      updateCounter();
      renderRest();
    }
    /** Kamera verweigert/fehlt: Leerzustand der Spec (§3.4.5, §5.2 – Icon-Ring, Titel, Text, EINE Primäraktion) statt Fehlerdialog; die Wege ohne Kamera als Textknöpfe
     *  – Loggen ist nie blockiert (§4.7). Beide Foto-Modi gleich: „Foto aufnehmen“ (iOS öffnet per capture direkt die Kamera-App), darunter „Aus Fotos wählen“ und
     *  der Weg ohne Foto; je Modus gleich viele Textwege → gleich hohe Karte, die mit .scan.no-cam an derselben Stelle steht (kein Sprung beim Segmentwechsel) */
    function renderFallback() {
      clear(fallback);
      const show = camState === 'denied' || camState === 'missing' || camState === 'busy';
      fallback.hidden = !show;
      scanEl.classList.toggle('no-cam', show);
      if (!show) return;
      const nb = String.fromCharCode(160);   // geschützte Leerzeichen: der Pfad „Einstellungen → Safari → Kamera“ bricht nie mitten durch
      const text = camState === 'denied' ? `Erlauben unter Einstellungen${nb}→${nb}Safari${nb}→${nb}Kamera`
        : camState === 'busy' ? 'Kamera gerade belegt – gleich nochmal' : 'Keine Kamera gefunden – du kannst trotzdem alles eintragen.';
      const textBtn = (label, ic, onClick) => button(label, { kind: 'text', size: 'sm', icon: ic, onClick });
      let action, more;
      if (mode === 'maschine' || mode === 'essen') {
        action = { label: 'Foto aufnehmen', icon: 'camera', onClick: () => captureInput.click() };
        more = [textBtn('Aus Fotos wählen', 'image', () => fileInput.click()),
          mode === 'maschine' ? textBtn('Maschine wählen', 'list', pickWithoutPhoto) : textBtn('Nur mit Notiz schätzen', 'mic', () => openMeal(null))];
      } else {
        action = { label: 'Code eingeben', icon: 'barcode', onClick: openCodeEntry };
        more = [textBtn('Suchen', 'search', openSearch), textBtn('Barcode fotografieren', 'camera', () => captureInput.click())];
      }
      if (camState !== 'denied') more.push(textBtn('Erneut versuchen', 'refresh', () => startCam()));
      const empty = emptyState({ icon: 'camera', title: 'Kamera nicht verfügbar', text, action });
      empty.append(el('div', { class: 'scan-fallback-more' }, more));   // leise Textwege unter der Primäraktion (scan.css: Primäraktion volle Breite, Textwege untereinander)
      fallback.append(empty);
    }
    function close() { router.back(mode === 'maschine' ? '/heute' : '/essen'); }

    // ---------- Lebenszyklus ----------
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        camToken++;   // ein noch laufender Start wird beim Eintreffen verworfen
        stopAll();
        if (camState === 'ok') camState = 'starting';
      } else if (!destroyed) {
        // iOS setzt die PWA fort statt neu zu laden: ohne Routen-Datum zählt nach Mitternacht der neue Tag
        if (!DATE_RE.test(params[1] || '')) targetDate = today();
        startCam();   // bleibt aus, solange Diktat/Mahlzeit-Sheet die Kamera halten (speech.js bricht im Hintergrund ab → onEnd gibt frei)
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const off = store.onStores(['sets', 'machines', 'foods', 'foodEntries'], () => { if (destroyed) return; renderRecent(); renderFoodChips(); updateCounter(); });
    const offRest = restTimer.subscribe(renderRest);

    if (!speechSupported()) mic.set('off');   // Textfeld bleibt (iOS-Tastaturdiktat)
    renderRecent(); renderFoodChips(); renderNote(); renderMode();
    startCam();

    return () => {
      destroyed = true; camToken++;
      clearTimeout(hintTimer);
      document.removeEventListener('visibilitychange', onVis);
      off(); offRest();
      if (dict) { try { dict.abort(); } catch { /* egal */ } dict = null; }
      stopAll();
    };
  },
};
