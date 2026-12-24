// GymDex – Scanner (SPEC §2.1, §2.2, §6.2): Vollbild-Kamera als Modal (Tab-Leiste blendet app.js aus).
// Maschine: Auslöser → Foto einfrieren → Satz-Sheet „Erkenne…“ → KI oder Wähler. Barcode: EAN/UPC → Menge-Sheet.
// Ein Kamera-Stream; der Moduswechsel startet ihn nicht neu.

import * as store from '../core/store.js';
import * as router from '../core/router.js';
import { el, clear, icon, button, iconButton, segmented, thumb, toast, haptic, openSheet, caption, sheetCount } from '../core/ui.js';
import { isCameraSupported, startCamera, stopCamera, getStream, torchSupported, setTorch, captureAll } from '../core/camera.js';
import { startBarcodeScan, decodeImage, isValidBarcode } from '../core/barcode.js';
import { lookupBarcode } from '../core/off.js';
import { fileToDataURL } from '../core/img.js';
import { aiStatus, identifyMachine } from '../core/ai.js';
import { dayByMachine, sortMachines, recentFoods } from '../core/stats.js';
import { saveFood, readdRecent, removeEntry } from '../core/nutrition.js';
import { fmtInt, fmtKcal, truncate } from '../core/format.js';
import { today } from '../core/dates.js';
import { openSetSheet } from '../components/setSheet.js';
import { openMachinePicker, fixSheetClose } from '../components/machinePicker.js';
import { openAmountSheet } from '../components/amountSheet.js';
import { openAddFoodSheet } from '../components/addFoodSheet.js';

const RECENT_MACHINES = 4;
const RECENT_FOODS = 8;
const HINT_FADE_MS = 2000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
const amountText = (grams, kcal, unit) => (grams ? `${fmtInt(grams)} ${unit}` : fmtKcal(kcal));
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
    let mode = params[0] === 'barcode' ? 'barcode' : 'maschine';
    // Optionaler Zieltag (Essen-Tab mit anderem Tag): #/scan/barcode/2026-12-22
    let targetDate = DATE_RE.test(params[1] || '') && params[1] <= today() ? params[1] : today();
    const openedTs = Date.now();  // Zähler: Essen-Einträge des Zieltags, die seit dem Öffnen dazukamen (Rückgängig zählt zurück)
    let destroyed = false;
    let camState = 'starting';   // 'starting' | 'ok' | 'denied' | 'missing' | 'busy' (Kamera gerade belegt)
    let camToken = 0;
    let liveStream = null;       // der Stream, der gerade am <video> hängt (Sicherheitsnetz gegen verspätete Starts)
    let scanner = null, scannerStarting = null;
    let torchOn = false, busy = false, hintTimer = 0;
    let busyTries = 0;           // automatische Neustarts nach „Kamera belegt“ (begrenzt, sonst Dauerschleife bei FaceTime & Co.)

    // ---------- DOM ----------
    const video = el('video', { class: 'scan-video', playsInline: true, muted: true, autoplay: true });
    video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
    const frozen = el('img', { class: 'scan-frozen', alt: '', hidden: true });
    const brackets = el('div', { class: 'scan-brackets' }, corners());
    const reticle = el('div', { class: 'scan-reticle', hidden: true }, corners());
    const hint = el('div', { class: 'scan-hint' }, 'Maschine fotografieren');
    const fallback = el('div', { class: 'card scan-fallback', hidden: true });
    const stage = el('div', { class: 'scan-stage' }, brackets, reticle, hint, fallback);

    const seg = segmented({ items: [{ id: 'maschine', label: 'Maschine' }, { id: 'barcode', label: 'Barcode' }], value: mode, onChange: setMode });
    const torchBtn = iconButton('flash', { label: 'Licht', className: 'scan-icon-btn', onClick: toggleTorch });
    torchBtn.hidden = true; torchBtn.setAttribute('aria-pressed', 'false');
    const top = el('div', { class: 'scan-top' },
      iconButton('x', { label: 'Schließen', className: 'scan-icon-btn', onClick: close }), seg.el, el('div', null, torchBtn));

    // Maschine-Modus
    const recentEl = el('div', { class: 'scan-recent', hidden: true });
    const fileInput = el('input', { type: 'file', accept: 'image/*', hidden: true, onChange: onFile });
    const captureInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: onFile });
    const shutter = el('button', { class: 'scan-shutter', type: 'button', 'aria-label': 'Foto aufnehmen', onClick: shoot });
    const controlsM = el('div', { class: 'scan-controls' },
      el('button', { class: 'scan-side', type: 'button', onClick: pickWithoutPhoto }, icon('list', { size: 20 }), el('span', null, 'Ohne Foto')),
      shutter,
      el('button', { class: 'scan-side', type: 'button', onClick: () => fileInput.click() }, icon('image', { size: 20 }), el('span', null, 'Aus Fotos')));
    const panelM = el('div', { class: 'scan-bottom-panel' }, recentEl, controlsM);
    // Barcode-Modus
    const counterEl = el('div', { class: 'scan-counter' });
    const chipsEl = el('div', { class: 'chips chips-scroll scan-chips', hidden: true });
    const controlsB = el('div', { class: 'scan-controls scan-controls-b' },
      el('button', { class: 'scan-side', type: 'button', onClick: openCodeEntry }, icon('barcode', { size: 20 }), el('span', null, 'Code eingeben')),
      el('button', { class: 'scan-side', type: 'button', onClick: openSearch }, icon('search', { size: 20 }), el('span', null, 'Suchen')));
    const panelB = el('div', { class: 'scan-bottom-panel', hidden: true }, counterEl, chipsEl, controlsB);
    const bottom = el('div', { class: 'scan-bottom' }, panelM, panelB, fileInput, captureInput);

    root.append(el('div', { class: 'scan' }, video, frozen, top, stage, bottom));

    // ---------- Kamera ----------
    async function startCam() {
      if (destroyed) return;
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
        torchOn = false; torchBtn.hidden = !torchSupported(); torchBtn.setAttribute('aria-pressed', 'false');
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
      counterEl.textContent = n ? `${n} hinzugefügt · Nächstes Produkt…` : (camState === 'ok' ? 'Barcode in den Rahmen halten' : '');
    }
    function renderFoodChips() {
      clear(chipsEl);
      const items = recentFoods(RECENT_FOODS);
      chipsEl.hidden = items.length === 0;
      for (const it of items) {
        chipsEl.append(el('button', { class: 'chip', type: 'button', onClick: () => readd(it) },
          el('span', null, `${truncate(it.name, 16)} ${amountText(it.grams, it.kcal, foodUnit(it))}`)));
      }
    }
    function readd(it) {
      let entry = null;
      try { entry = readdRecent(it, { date: targetDate }); } catch (e) { console.error('[scan] Zuletzt', e); }
      if (!entry) { toast('Konnte nicht hinzufügen'); return; }
      toast({ text: `${entry.name} ${amountText(entry.grams, entry.kcal, foodUnit(it))} hinzugefügt`, actionLabel: 'Rückgängig', onAction: () => removeEntry(entry.id) });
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
    async function shoot() {
      if (busy || destroyed) return;
      if (camState !== 'ok') { if (camState === 'starting') toast('Kamera startet noch…'); else captureInput.click(); return; }
      if (!video.videoWidth) { toast('Kamera startet noch…'); return; }
      busy = true; shutter.disabled = true;
      try { startRecognition(await captureAll(video)); }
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
        startRecognition(await captureAll(dataURL));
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
    function renderRecent() {
      clear(recentEl);
      const list = recentMachines(RECENT_MACHINES);
      recentEl.hidden = list.length === 0;
      for (const m of list) {
        recentEl.append(el('button', { class: 'scan-recent-item', type: 'button', title: m.name, onClick: () => openSetSheet({ machineId: m.id, status: 'manual', date: today() }) },
          thumb(m.thumb, { size: 48, radius: 24 }), el('span', { class: 'scan-recent-name' }, m.name)));
      }
    }

    // ---------- Modus / Darstellung ----------
    function setMode(m) {
      const next = m === 'barcode' ? 'barcode' : 'maschine';
      if (next !== mode) {
        mode = next;
        const path = '#/scan/' + mode + (mode === 'barcode' && targetDate !== today() ? '/' + targetDate : '');
        try { history.replaceState(history.state, '', path); } catch { /* egal */ }   // URL ohne Neu-Render
      }
      seg.set(mode);
      renderMode();
      if (mode === 'barcode') startScanner(); else stopScanner();
    }
    function showHint() {
      clearTimeout(hintTimer);
      hint.hidden = mode !== 'maschine' || camState !== 'ok';
      if (hint.hidden) return;
      hint.classList.remove('fade');
      hintTimer = setTimeout(() => hint.classList.add('fade'), HINT_FADE_MS);
    }
    function renderMode() {
      const isB = mode === 'barcode';
      const live = camState === 'ok' || camState === 'starting';
      video.hidden = !live;
      brackets.hidden = isB || !live;
      reticle.hidden = !isB || !live;
      panelM.hidden = isB; panelB.hidden = !isB;
      controlsM.hidden = !live; controlsB.hidden = !live;
      showHint();
      renderFallback();
      updateCounter();
    }
    /** Kamera verweigert/fehlt: Karte mit Datei-Aufnahme + Wege ohne Kamera – Loggen ist nie blockiert */
    function renderFallback() {
      clear(fallback);
      const show = camState === 'denied' || camState === 'missing' || camState === 'busy';
      fallback.hidden = !show;
      if (!show) return;
      const text = camState === 'denied' ? 'Erlauben unter Einstellungen → Safari → Kamera'
        : camState === 'busy' ? 'Kamera gerade belegt – gleich nochmal' : 'Keine Kamera gefunden – du kannst trotzdem alles eintragen.';
      const rows = mode === 'maschine'
        ? [button('Foto aufnehmen', { kind: 'primary', icon: 'camera', full: true, onClick: () => captureInput.click() }),
          button('Ohne Foto', { kind: 'secondary', full: true, onClick: pickWithoutPhoto })]
        : [button('Code eingeben', { kind: 'primary', icon: 'barcode', full: true, onClick: openCodeEntry }),
          button('Suchen', { kind: 'secondary', icon: 'search', full: true, onClick: openSearch }),
          button('Barcode fotografieren', { kind: 'text', full: true, onClick: () => captureInput.click() })];
      if (camState !== 'denied') rows.push(button('Erneut versuchen', { kind: 'secondary', full: true, onClick: () => startCam() }));
      fallback.append(el('div', { class: 'semibold' }, 'Kamera nicht verfügbar'), caption(text), ...rows);
    }
    function close() { router.back(mode === 'barcode' ? '/essen' : '/heute'); }

    // ---------- Lebenszyklus ----------
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        camToken++;   // ein noch laufender Start wird beim Eintreffen verworfen
        stopAll();
        if (camState === 'ok') camState = 'starting';
      } else if (!destroyed) {
        // iOS setzt die PWA fort statt neu zu laden: ohne Routen-Datum zählt nach Mitternacht der neue Tag
        if (!DATE_RE.test(params[1] || '')) targetDate = today();
        startCam();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const off = store.onStores(['sets', 'machines', 'foods', 'foodEntries'], () => { if (destroyed) return; renderRecent(); renderFoodChips(); updateCounter(); });

    renderRecent(); renderFoodChips(); renderMode();
    startCam();

    return () => {
      destroyed = true; camToken++;
      clearTimeout(hintTimer);
      document.removeEventListener('visibilitychange', onVis);
      off();
      stopAll();
    };
  },
};
