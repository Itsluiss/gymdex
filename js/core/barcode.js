// GymDex – Barcode-Scanner (EAN/UPC) mit ZXing (vendor/zxing-browser.min.js, lazy geladen).
// Der Kamera-Stream kommt aus camera.js; hier wird nur vom <video> dekodiert.

let zxingPromise = null;
function loadZXing() {
  if (globalThis.ZXingBrowser) return Promise.resolve(globalThis.ZXingBrowser);
  if (zxingPromise) return zxingPromise;
  zxingPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing-browser.min.js';
    s.async = true;
    s.onload = () => (globalThis.ZXingBrowser ? resolve(globalThis.ZXingBrowser) : reject(new Error('ZXing nicht geladen')));
    s.onerror = () => { zxingPromise = null; reject(new Error('ZXing konnte nicht geladen werden')); };
    document.head.appendChild(s);
  });
  return zxingPromise;
}

const EAN_UPC = /^\d{8}$|^\d{12,14}$/;
function makeReader(Z) {
  const reader = new Z.BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 400 });
  try {
    const F = Z.BarcodeFormat;
    if (F) reader.possibleFormats = [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E].filter((x) => x !== undefined);
  } catch { /* ohne Hint-Einschränkung weiter */ }
  return reader;
}

/**
 * Live-Scan vom <video>. Ein Code gilt nach 2 gleichen Lesungen hintereinander; derselbe Code wird 2 s lang nicht erneut gemeldet.
 * onCode(code) wird aufgerufen. Rückgabe: { stop(), pause(), resume(), paused }
 */
export async function startBarcodeScan(videoEl, { onCode, onError = null } = {}) {
  const Z = await loadZXing();
  const reader = makeReader(Z);
  let last = null, lastTs = 0, candidate = null, candidateCount = 0;
  const state = { paused: false, stopped: false, controls: null };
  const handle = (result) => {
    if (!result || state.paused || state.stopped) return;
    const text = String(result.getText ? result.getText() : result.text || '').trim();
    if (!EAN_UPC.test(text)) return;
    const now = Date.now();
    if (text === last && now - lastTs < 2000) return;
    if (text === candidate) candidateCount++; else { candidate = text; candidateCount = 1; }
    if (candidateCount < 2) return;
    last = text; lastTs = now; candidate = null; candidateCount = 0;
    try { onCode(text); } catch (e) { console.error('[barcode] onCode', e); }
  };
  const cb = (result, err) => {
    if (result) handle(result);
    else if (err && onError && !(err.name && /NotFoundException|ChecksumException|FormatException/.test(err.name || String(err)))) onError(err);
  };
  try {
    state.controls = await reader.decodeFromVideoElement(videoEl, cb);
  } catch (e) {
    // Ausweich: eigenen Stream übergeben
    const stream = videoEl.srcObject;
    if (!stream) throw e;
    state.controls = await reader.decodeFromStream(stream, videoEl, cb);
  }
  return {
    get paused() { return state.paused; },
    pause() { state.paused = true; },
    resume() { state.paused = false; candidate = null; candidateCount = 0; },
    stop() {
      state.stopped = true;
      try { state.controls && state.controls.stop(); } catch { /* egal */ }
    },
  };
}

/** Einzelnes Bild (DataURL) dekodieren. Rückgabe: Code oder null. */
export async function decodeImage(dataURL) {
  try {
    const Z = await loadZXing();
    const reader = makeReader(Z);
    const result = await reader.decodeFromImageUrl(dataURL);
    const text = result ? String(result.getText()) : '';
    return EAN_UPC.test(text) ? text : null;
  } catch { return null; }
}

export const isValidBarcode = (code) => EAN_UPC.test(String(code || '').replace(/\D/g, ''));
