// GymDex – Sprachnotiz per Web Speech API (SpeechRecognition → Text, Redesign §4.6). Kein Audio-Upload: der Text geht erst
// als Teil des Prompts an die KI. Aufrufer (mealSheet, scan): vor dictate() die Kamera stoppen (iOS: eine Audio/Video-Sitzung),
// haptic(), Mikrofon auf 'listening'; nach onEnd Mikrofon 'idle', Kamera ggf. wieder starten, Nachschätzung auslösen.

const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
export const speechSupported = () => !!Recognition();

let active = null; // genau ein Diktat gleichzeitig

/** Browser-Fehlercode → unsere Codes. Unbekanntes zählt wie Netzfehler (Fallback: Mikrofon aus, Tastatur-Diktat). */
function mapError(code) {
  switch (code) {
    case 'not-allowed': case 'service-not-allowed': return 'not-allowed';
    case 'no-speech': return 'no-speech';
    case 'audio-capture': return 'audio-capture';
    case 'aborted': return 'aborted';
    case 'language-not-supported': return 'unsupported';
    default: return 'network';
  }
}

/**
 * Diktat starten → { stop(), abort() }. continuous: false, interimResults: true, maxAlternatives: 1.
 * onInterim(text) = laufender Text (fertige Sätze + Zwischenstand) · onFinal(text) = fertiger Satz (mit Leerzeichen an die Notiz anhängen)
 * onEnd(finalText) = genau einmal am Schluss, auch nach einem Fehler · onError(code) höchstens einmal,
 *   code ∈ 'unsupported' | 'not-allowed' | 'no-speech' | 'audio-capture' | 'network' | 'aborted' | 'busy' | 'silent'
 * startTimeoutMs ohne onaudiostart/onresult → abort() + onError('silent') (typisch Standalone-PWA) · maxMs → stop().
 * Eigene stop()/abort()-Aufrufe melden kein 'aborted'. Geht die App in den Hintergrund, wird abgebrochen (onEnd folgt, Text bis dahin bleibt).
 */
export function dictate({ lang = 'de-DE', onInterim, onFinal, onEnd, onError, startTimeoutMs = 4000, maxMs = 20000 } = {}) {
  const noop = () => {};
  const cb = { interim: onInterim || noop, final: onFinal || noop, end: onEnd || noop, error: onError || noop };
  // Sofort-Fehler asynchron melden, damit der Aufrufer sein Handle schon hat
  const fail = (code) => { setTimeout(() => { cb.error(code); cb.end(''); }, 0); return { stop: noop, abort: noop }; };
  const Ctor = Recognition();
  if (!Ctor) return fail('unsupported');
  if (active) return fail('busy');

  const rec = new Ctor();
  rec.lang = lang; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
  const doc = typeof document !== 'undefined' ? document : null;
  const finals = []; // fertige Sätze je Ergebnis-Index (Safari sendet Ergebnisse kumuliert)
  let finalText = '', ended = false, errored = false, gotSignal = false, ownAbort = false, startTimer = 0, maxTimer = 0, settleTimer = 0;

  const finish = () => {
    if (ended) return;
    ended = true;
    clearTimeout(startTimer); clearTimeout(maxTimer); clearTimeout(settleTimer);
    if (doc) doc.removeEventListener('visibilitychange', onHide);
    if (active === handle) active = null;
    cb.end(finalText);
  };
  const error = (code) => { if (errored || ended) return; errored = true; cb.error(code); };
  const signal = () => { gotSignal = true; clearTimeout(startTimer); };
  // Falls onend ausbleibt (Safari nach abort/stop): spätestens nach ms abschließen
  const settle = (ms) => { clearTimeout(settleTimer); settleTimer = setTimeout(finish, ms); };
  const onHide = () => { if (doc && doc.visibilityState === 'hidden') handle.abort(); };

  rec.onaudiostart = signal; rec.onsoundstart = signal; rec.onspeechstart = signal;
  rec.onresult = (ev) => {
    if (ended) return;
    signal();
    let interim = '';
    const results = (ev && ev.results) || [];
    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      const t = ((res && res[0] && res[0].transcript) || '').trim();
      if (res && res.isFinal) { if (finals[i] === undefined) { finals[i] = t; if (t) cb.final(t); } }
      else if (t) interim += (interim ? ' ' : '') + t;
    }
    finalText = finals.filter(Boolean).join(' ');
    cb.interim((finalText + ' ' + interim).trim());
  };
  rec.onerror = (ev) => {
    const code = (ev && ev.error) || 'network';
    if (code === 'aborted' && ownAbort) return;
    error(mapError(code));
  };
  rec.onend = finish;

  const handle = {
    stop() { if (ended) return; settle(3000); try { rec.stop(); } catch { finish(); } },
    abort() { if (ended) return; ownAbort = true; settle(1500); try { rec.abort(); } catch { finish(); } },
  };
  active = handle;
  if (doc) doc.addEventListener('visibilitychange', onHide);
  try { rec.start(); } catch (e) {
    active = null;
    if (doc) doc.removeEventListener('visibilitychange', onHide);
    return fail(e && e.name === 'InvalidStateError' ? 'busy' : 'unsupported');
  }
  if (startTimeoutMs > 0) startTimer = setTimeout(() => { if (!gotSignal && !ended) { error('silent'); handle.abort(); } }, startTimeoutMs);
  if (maxMs > 0) maxTimer = setTimeout(() => { if (!ended) handle.stop(); }, maxMs);
  return handle;
}
