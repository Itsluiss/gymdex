// GymDex – Kamera: ein Stream (Rückkamera), Standbild → DataURLs (photo 1024 / thumb 256 / aiImage 768).

import { resizeDataURL, makeThumb } from './img.js';

let stream = null;
let currentVideo = null;

export const isCameraSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

/** Stream starten und an <video> hängen. Wirft bei Verweigerung (NotAllowedError) oder fehlender Kamera. */
let startGen = 0; // Generation: ein später getUserMedia-Erfolg nach stop/neustart wird verworfen
export async function startCamera(videoEl, { facing = 'environment' } = {}) {
  stopCamera();
  if (!isCameraSupported()) throw new Error('Kamera nicht verfügbar');
  const constraints = { audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } };
  const my = ++startGen;
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    if (e && e.name === 'OverconstrainedError') s = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    else throw e;
  }
  if (my !== startGen) { // inzwischen neu gestartet oder gestoppt → späten Stream nicht übernehmen
    for (const t of s.getTracks()) { try { t.stop(); } catch { /* egal */ } }
    return s;
  }
  stream = s;
  currentVideo = videoEl;
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('autoplay', '');
  videoEl.muted = true;
  videoEl.srcObject = stream;
  try { await videoEl.play(); } catch { /* iOS braucht manchmal eine Geste; der Stream läuft trotzdem */ }
  return stream;
}
export function stopCamera() {
  if (stream) { for (const t of stream.getTracks()) { try { t.stop(); } catch { /* egal */ } } }
  if (currentVideo) { try { currentVideo.pause(); currentVideo.srcObject = null; } catch { /* egal */ } }
  stream = null; currentVideo = null; startGen++;
}
export const getStream = () => stream;
export const isRunning = () => !!(stream && stream.active);

export function torchSupported() {
  const track = stream && stream.getVideoTracks()[0];
  try { return !!(track && track.getCapabilities && track.getCapabilities().torch); } catch { return false; }
}
export async function setTorch(on) {
  const track = stream && stream.getVideoTracks()[0];
  if (!track) return false;
  try { await track.applyConstraints({ advanced: [{ torch: !!on }] }); return true; } catch { return false; }
}

/** Aktuelles Videobild als JPEG-DataURL (längste Seite = max) */
export function captureFrame(videoEl, { max = 1024, quality = 0.8 } = {}) {
  const vw = videoEl.videoWidth || 1280, vh = videoEl.videoHeight || 720;
  const scale = Math.min(1, max / Math.max(vw, vh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vw * scale)); c.height = Math.max(1, Math.round(vh * scale));
  c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
/** Alles auf einmal: { photo, thumb, aiImage } aus dem Video oder aus einer vorhandenen DataURL */
export async function captureAll(videoElOrDataURL) {
  const photo = typeof videoElOrDataURL === 'string' ? await resizeDataURL(videoElOrDataURL, { max: 1024, quality: 0.8 }) : captureFrame(videoElOrDataURL, { max: 1024, quality: 0.8 });
  const [thumb, aiImage] = await Promise.all([makeThumb(photo, 256, 0.7), resizeDataURL(photo, { max: 768, quality: 0.7 })]);
  return { photo, thumb, aiImage };
}
