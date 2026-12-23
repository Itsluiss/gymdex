// GymDex – Bildhilfen: Foto verkleinern (JPEG-DataURL), Quadrat-Thumbnail, Base64 trennen.

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
    im.src = src;
  });
}

/** Datei (vom Kamera-Input) -> verkleinerte JPEG-DataURL. Längste Seite = max. */
export async function fileToDataURL(file, { max = 1024, quality = 0.82 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImage(url);
    return drawScaled(im, max, quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Bestehende DataURL weiter verkleinern. */
export async function resizeDataURL(dataURL, { max = 1024, quality = 0.82 } = {}) {
  const im = await loadImage(dataURL);
  return drawScaled(im, max, quality);
}

function drawScaled(im, max, quality) {
  const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
  const scale = Math.min(1, max / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(im, 0, 0, w, h);
  return c.toDataURL('image/jpeg', quality);
}

/** Quadratischer Ausschnitt (Mitte) als kleines JPEG – für Karten im Dex. */
export async function makeThumb(dataURL, size = 320, quality = 0.8) {
  const im = await loadImage(dataURL);
  const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
  const side = Math.min(w0, h0);
  const sx = Math.round((w0 - side) / 2), sy = Math.round((h0 - side) / 2);
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  c.getContext('2d').drawImage(im, sx, sy, side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', quality);
}

/** 'data:image/jpeg;base64,....' -> { mime, base64 } */
export function dataURLParts(dataURL) {
  const m = /^data:([^;,]+)?(?:;[^,]*)?,(.*)$/s.exec(dataURL || '');
  if (!m) return { mime: 'image/jpeg', base64: '' };
  return { mime: m[1] || 'image/jpeg', base64: m[2] };
}

/** Grobe Größe einer DataURL in KB (für Anzeige/Debug). */
export function dataURLKB(dataURL) {
  return Math.round(((dataURL || '').length * 3) / 4 / 1024);
}
