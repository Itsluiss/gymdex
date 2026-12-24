// GymDex – UI-Bausteine (Design-System). Views bauen NUR mit diesen Bausteinen und den Klassen aus css/app.css.
// Namen wie in SPEC.md §0.2: header/card, openSheet, toast, confirmDialog, stepper, openNumPad, chips, segmented,
// goalBar, statTile, listRow, thumb, svgLine, svgBars, emptyState, button, haptic.

import { getSettings } from './store.js';
import { back as routerBack } from './router.js';
import { fmtNum, parseNum, clamp } from './format.js';

// ---------- DOM ----------
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'readOnly', 'tabIndex', 'inert', 'hidden', 'indeterminate', 'muted', 'autoplay', 'playsInline', 'srcObject', 'textContent']);
/** el('div', {class:'x', onClick: fn, 'aria-label':'…'}, child, [children]) */
export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class' || k === 'className') node.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'ref') v(node);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROPS.has(k)) node[k] = v;
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  } else if (props !== null && props !== undefined) children.unshift(props);
  return append(node, children);
}
export function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}
export function clear(node) { node.replaceChildren(); return node; }
export const qs = (sel, root = document) => root.querySelector(sel);
export function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
/** Beim Zurückkehren in die App (visibilitychange → visible) fn aufrufen. Gibt Abmelde-Funktion zurück. */
export function onVisible(fn) {
  const h = () => { if (document.visibilityState === 'visible') fn(); };
  document.addEventListener('visibilitychange', h);
  return () => document.removeEventListener('visibilitychange', h);
}

// ---------- Icons (24×24, Strich 1.75, currentColor) ----------
const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
  dumbbell: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  camera: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>',
  utensils: '<path d="M7 3v18M5 3v5a2 2 0 0 0 4 0V3"/><path d="M17 3v18M17 3c-2.6 1.2-3.6 4.2-3.6 6.8 0 1.6.9 3.2 3.6 3.2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h5M15 17h5"/><circle cx="16" cy="7" r="2.2"/><circle cx="12" cy="17" r="2.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  chevronDown: '<path d="M5 9l7 7 7-7"/>',
  chevronUp: '<path d="M5 15l7-7 7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
  trash: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/>',
  scale: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8.5 9.5a5 5 0 0 1 7 0M12 7v3.5"/>',
  barcode: '<path d="M3 5v14M7 5v14M10 5v14M13.5 5v14M17 5v14M21 5v14"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>',
  edit: '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17z"/>',
  flash: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5M4 20h16"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  sort: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 4l3 3M13 7l3 3"/>',
  sparkle: '<path d="M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M4 4l16 16M10.6 6.3A10 10 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.4 7.6A16 16 0 0 0 2.5 12s3.5 6 9.5 6c1.3 0 2.5-.3 3.6-.7"/>',
  clipboard: '<rect x="6" y="4.5" width="12" height="16.5" rx="2"/><path d="M9 4.5h6v3H9z"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  backspace: '<path d="M8 5h12v14H8l-5-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.5M3.5 12h.5M3.5 18h.5"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6"/>',
  photo: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>',
};
export const ICON_NAMES = Object.keys(ICONS);
/** SVG-Icon (Strichgrafik). fill=true zeichnet gefüllt (z. B. Stern aktiv). */
export function icon(name, { size = 24, stroke = 1.75, className = '', fill = false } = {}) {
  const d = ICONS[name] || ICONS.dot;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', fill ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', stroke);
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon'); if (className) svg.classList.add(...className.split(' ').filter(Boolean));
  svg.innerHTML = d;
  return svg;
}

// ---------- Seite / Header / Card ----------
/** Seiten-Container mit Innenabstand und Platz für die Tab-Leiste */
export function page(...children) { return el('div', { class: 'page' }, ...children); }
/**
 * Kopfzeile. back = Beschriftung des vorherigen Screens (z. B. 'Dex') → Zurück-Knopf. large = 34-px-Titel.
 */
export function header({ title, subtitle = null, back = null, onBack = null, right = null, large = true } = {}) {
  const left = back !== null
    ? el('button', { class: 'back-btn', type: 'button', onClick: onBack || (() => routerBack()) }, icon('chevronLeft', { size: 22 }), el('span', null, back))
    : null;
  return el('header', { class: 'header ' + (large && back === null ? 'header-large' : 'header-small') },
    left,
    el('div', { class: 'header-titles' }, el('h1', { class: 'header-title' }, title), subtitle ? el('div', { class: 'header-sub' }, subtitle) : null),
    right ? el('div', { class: 'header-right' }, right) : null);
}
export function card(...children) { return el('div', { class: 'card' }, ...children); }
/** Kartentitel-Zeile: Titel links, optional rechts ein Element (Text-Button o. ä.) */
export function cardTitle(title, right = null, { onClick = null } = {}) {
  return el('div', { class: 'card-title-row' + (onClick ? ' tappable' : ''), onClick }, el('h2', { class: 'card-title' }, title), right ? el('div', { class: 'card-title-right' }, right) : null);
}
export function sectionTitle(text, right = null) {
  return el('div', { class: 'section-title-row' }, el('h2', { class: 'section-title' }, text), right ? el('div', null, right) : null);
}
export const muted = (text, cls = '') => el('div', { class: 'muted ' + cls }, text);
export const caption = (text, cls = '') => el('div', { class: 'caption ' + cls }, text);

// ---------- Buttons ----------
/** kind: primary (Tinte) · secondary · text · danger · icon */
export function button(label, { kind = 'primary', icon: ic = null, onClick = null, full = false, size = '', className = '', disabled = false, type = 'button', id = null } = {}) {
  return el('button', { class: `btn btn-${kind}${full ? ' btn-full' : ''}${size ? ' btn-' + size : ''}${className ? ' ' + className : ''}`, type, onClick, disabled, id },
    ic ? icon(ic, { size: 20 }) : null, label ? el('span', null, label) : null);
}
export function iconButton(name, { label = '', onClick = null, className = '', size = 22, fill = false } = {}) {
  return el('button', { class: 'icon-btn' + (className ? ' ' + className : ''), type: 'button', 'aria-label': label, title: label, onClick }, icon(name, { size, fill }));
}
/** Primärknopf für ~1,2 s in Grün mit ✓ + Text verwandeln (Erfolgsbestätigung) */
export function morph(btn, text, { ms = 1200, iconName = 'check' } = {}) {
  if (!btn) return;
  const oldHtml = btn.innerHTML; const oldDisabled = btn.disabled;
  btn.classList.add('morph'); btn.disabled = true;
  clear(btn); btn.append(icon(iconName, { size: 20 }), el('span', null, text));
  setTimeout(() => { btn.classList.remove('morph'); btn.innerHTML = oldHtml; btn.disabled = oldDisabled; }, ms);
}

// ---------- Haptik ----------
let hapticLabel = null;
export function haptic() {
  if (getSettings().haptics === false) return;
  try {
    if (!hapticLabel) {
      const input = el('input', { type: 'checkbox', tabIndex: -1, 'aria-hidden': 'true' });
      input.setAttribute('switch', '');
      hapticLabel = el('label', { class: 'haptic-switch', 'aria-hidden': 'true' }, input);
      document.body.append(hapticLabel);
    }
    hapticLabel.click();
  } catch { /* egal */ }
  try { navigator.vibrate && navigator.vibrate(10); } catch { /* egal */ }
}

// ---------- Sheet ----------
const sheetStack = [];
function layerEl() { return document.getElementById('layer') || document.body; }
// Hintergrund sperren: inert + body position:fixed (iOS ignoriert overflow:hidden fürs Touch-Scrollen), Scrollposition merken.
// lockY = Re-Entry-Guard: Sheet über Sheet / Dialog über Sheet darf die gemerkte Position nicht mit 0 überschreiben.
let lockY = null;
function appInert(on) {
  const app = document.getElementById('app'); if (app) app.inert = on;
  const b = document.body;
  if (on) { if (lockY === null) { lockY = window.scrollY; b.style.top = -lockY + 'px'; b.classList.add('sheet-open'); } }
  else if (lockY !== null) { const y = lockY; lockY = null; b.classList.remove('sheet-open'); b.style.top = ''; window.scrollTo(0, y); }
}
// iOS-Tastatur: nur der visualViewport schrumpft, der Layout-Viewport nicht → --kb (verdeckte Höhe) hebt offene Sheets an (.sheet bottom/max-height).
// Läuft nur, solange ein Sheet offen ist; ohne visualViewport passiert nichts. Bei Pinch-Zoom (scale > 1) bleibt --kb 0.
let kbOff = null;
function watchKeyboard(on) {
  const vv = window.visualViewport;
  if (!vv) return;
  if (on) {
    if (kbOff) return;
    const upd = () => { const kb = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); document.documentElement.style.setProperty('--kb', kb + 'px'); };
    vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd);
    kbOff = () => { vv.removeEventListener('resize', upd); vv.removeEventListener('scroll', upd); document.documentElement.style.setProperty('--kb', '0px'); };
    upd();
  } else if (kbOff) { kbOff(); kbOff = null; }
}
/**
 * Bottom-Sheet. size: 'auto' | 'half' | 'full'. Rückgabe: { el, body, footer, setTitle, setFooter, close(result), closed: Promise }
 * Ein Sheet über einem Sheet versteckt das untere und bringt es beim Schließen zurück.
 */
export function openSheet({ title = '', size = 'auto', content = null, footer = null, onClose = null, showClose = true, className = '', closeOnBackdrop = true } = {}) {
  const layer = layerEl();
  const backdrop = el('div', { class: 'sheet-backdrop' });
  const panel = el('div', { class: `sheet sheet-${size}${className ? ' ' + className : ''}`, role: 'dialog', 'aria-modal': 'true' });
  const grabber = el('div', { class: 'sheet-grabber' }, el('span'));
  const titleEl = el('div', { class: 'sheet-title' }, title);
  const closeBtn = showClose ? iconButton('x', { label: 'Schließen', className: 'sheet-close', onClick: () => handle.close() }) : null;
  const head = el('div', { class: 'sheet-header' + (title || showClose ? '' : ' empty') }, titleEl, closeBtn);
  const body = el('div', { class: 'sheet-body' });
  const foot = el('div', { class: 'sheet-footer' });
  if (content) append(body, [content]);
  if (footer) append(foot, [footer]); else foot.hidden = true;
  panel.append(grabber, head, body, foot);
  const prev = sheetStack[sheetStack.length - 1];
  if (prev) prev.hide();
  layer.append(backdrop, panel);
  appInert(true);
  watchKeyboard(true);
  requestAnimationFrame(() => { backdrop.classList.add('in'); panel.classList.add('in'); });
  let resolveClosed; const closed = new Promise((r) => { resolveClosed = r; });
  let isClosed = false;
  const handle = {
    el: panel, body, footer: foot, header: head, closed,
    setTitle(t) { titleEl.textContent = t; },
    setFooter(node) { clear(foot); if (node) { append(foot, [node]); foot.hidden = false; } else foot.hidden = true; },
    setContent(node) { clear(body); if (node) append(body, [node]); },
    hide() { panel.style.display = 'none'; backdrop.style.display = 'none'; },
    show() { panel.style.display = ''; backdrop.style.display = ''; },
    close(result) {
      if (isClosed) return; isClosed = true;
      const i = sheetStack.indexOf(handle); if (i >= 0) sheetStack.splice(i, 1);
      panel.style.transform = ''; panel.style.transition = '';
      panel.classList.remove('in'); backdrop.classList.remove('in'); panel.classList.add('out');
      setTimeout(() => { panel.remove(); backdrop.remove(); }, 260);
      const top = sheetStack[sheetStack.length - 1];
      if (top) top.show(); else { appInert(false); watchKeyboard(false); }
      try { onClose && onClose(result); } catch (e) { console.error('[sheet] onClose', e); }
      resolveClosed(result);
    },
  };
  sheetStack.push(handle);
  if (closeOnBackdrop) backdrop.addEventListener('click', () => handle.close());
  attachSwipeDown(panel, [grabber, head], () => handle.close());
  // Tastatur eingeblendet (≈300 ms): fokussiertes Feld im Sheet-Body sichtbar halten
  panel.addEventListener('focusin', (e) => { const t = e.target; if (!(t instanceof Element) || !t.matches('input, textarea')) return; setTimeout(() => { if (document.activeElement === t) t.scrollIntoView({ block: 'nearest' }); }, 300); });
  return handle;
}
export function closeAllSheets() { for (const s of sheetStack.slice().reverse()) s.close(); }
export const sheetCount = () => sheetStack.length;
function attachSwipeDown(panel, handles, onDismiss) {
  let startY = 0, dy = 0, dragging = false;
  const down = (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, label')) return; startY = e.clientY; dy = 0; dragging = true; panel.style.transition = 'none'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* egal */ } };
  const move = (e) => { if (!dragging) return; dy = Math.max(0, e.clientY - startY); panel.style.transform = `translateY(${dy}px)`; };
  const up = () => { if (!dragging) return; dragging = false; panel.style.transition = ''; if (dy > 90) onDismiss(); else panel.style.transform = ''; };
  for (const h of handles) { h.addEventListener('pointerdown', down); h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up); }
}

// ---------- Dialog (nur die 4 Stellen aus SPEC §0.5) ----------
export function confirmDialog({ title, message = '', okLabel = 'OK', cancelLabel = 'Abbrechen', danger = false } = {}) {
  return new Promise((resolve) => {
    const layer = layerEl();
    const backdrop = el('div', { class: 'dialog-backdrop' });
    const finish = (v) => { backdrop.remove(); appInert(sheetStack.length > 0); resolve(v); };
    const dlg = el('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true' },
      el('div', { class: 'dialog-title' }, title),
      message ? el('div', { class: 'dialog-text' }, message) : null,
      el('div', { class: 'dialog-actions' },
        el('button', { class: 'dialog-btn', type: 'button', onClick: () => finish(false) }, cancelLabel),
        el('button', { class: 'dialog-btn' + (danger ? ' danger' : ' strong'), type: 'button', onClick: () => finish(true) }, okLabel)));
    backdrop.append(dlg);
    layer.append(backdrop);
    appInert(true);
    requestAnimationFrame(() => backdrop.classList.add('in'));
  });
}

// ---------- Toast ----------
let toastTimer = null;
/** toast('Text') oder toast({text, actionLabel:'Rückgängig', onAction, ms}) */
export function toast(textOrOpts, opts = {}) {
  const o = typeof textOrOpts === 'string' ? { text: textOrOpts, ...opts } : (textOrOpts || {});
  let host = document.getElementById('toast');
  if (!host) { host = el('div', { id: 'toast', class: 'toast-host' }); layerEl().append(host); }
  clear(host);
  const t = el('div', { class: 'toast', role: 'status' }, el('span', { class: 'toast-text' }, o.text || ''));
  const dismiss = () => { t.classList.remove('in'); setTimeout(() => t.remove(), 200); };
  if (o.actionLabel) t.append(el('button', { class: 'toast-action', type: 'button', onClick: () => { try { o.onAction && o.onAction(); } finally { clearTimeout(toastTimer); dismiss(); } } }, o.actionLabel));
  host.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(dismiss, o.ms || 5000);
  return { dismiss };
}

// ---------- NumPad ----------
/** Ziffernblock im Sheet (oder unten im Fenster). Promise<number|null> (null = abgebrochen). */
export function openNumPad({ value = 0, decimals = 1, min = 0, max = 99999, unit = '', title = '' } = {}) {
  return new Promise((resolve) => {
    const top = sheetStack[sheetStack.length - 1];
    const host = top ? top.el : layerEl();
    let str = '';
    const display = el('div', { class: 'numpad-value tnum placeholder' });
    const render = () => { display.textContent = str === '' ? fmtNum(value, decimals) : str.replace('.', ','); display.classList.toggle('placeholder', str === ''); };
    const finish = (result) => { pad.remove(); cover.remove(); host.classList.remove('has-numpad'); resolve(result); };
    const press = (k) => {
      if (k === 'done') { const n = str === '' ? value : parseNum(str); finish(n === null ? value : clamp(n, min, max)); return; }
      if (k === 'back') { str = str.slice(0, -1); return render(); }
      if (k === ',') { if (decimals === 0 || str.includes('.')) return; str = (str === '' ? '0' : str) + '.'; return render(); }
      if (str.replace('.', '').length >= 6) return;
      if (str.includes('.') && str.split('.')[1].length >= decimals) return;
      if (str === '0') str = '';
      str += k; render();
    };
    const key = (k) => el('button', { class: 'numpad-key' + (k === 'done' ? ' numpad-done' : '') + (k === 'back' ? ' numpad-back' : ''), type: 'button', 'aria-label': k === 'back' ? 'Zeichen löschen' : null, onClick: () => press(k) },
      k === 'back' ? icon('backspace', { size: 24 }) : k === 'done' ? 'Fertig' : k);
    const pad = el('div', { class: 'numpad' },
      el('div', { class: 'numpad-head' }, title ? el('div', { class: 'numpad-title' }, title) : null, el('div', { class: 'numpad-display' }, display, unit ? el('span', { class: 'numpad-unit' }, unit) : null)),
      el('div', { class: 'numpad-grid' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'].map(key)),
      key('done'));
    const cover = el('div', { class: 'numpad-cover', onClick: () => finish(null) });
    host.classList.add('has-numpad');
    host.append(cover, pad);
    render();
  });
}

// ---------- Stepper ----------
function holdRepeat(btn, fn) {
  let timer = null, interval = null, count = 0, fired = false;
  const stop = () => { clearTimeout(timer); clearInterval(interval); timer = interval = null; };
  btn.addEventListener('pointerdown', (e) => {
    if (btn.disabled) return;
    fired = false; count = 0;
    try { btn.setPointerCapture(e.pointerId); } catch { /* egal */ }
    timer = setTimeout(() => {
      fired = true; fn(); count = 1;
      interval = setInterval(() => { fn(); count++; if (count === 6) { clearInterval(interval); interval = setInterval(fn, 60); } }, 120);
    }, 300);
  });
  btn.addEventListener('pointerup', stop); btn.addEventListener('pointercancel', stop); btn.addEventListener('pointerleave', stop);
  btn.addEventListener('click', () => { if (fired) { fired = false; return; } fn(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
/**
 * − Wert + mit Einheit; Tipp auf den Wert öffnet den NumPad; Halten wiederholt.
 * stepOptions z. B. [1, 2.5, 5] → tippbare Schrittweite unter dem Wert.
 * Rückgabe: { el, get(), set(v,{silent}), setStep(s), getStep(), setDisabled(b) }
 */
export function stepper({ value = 0, step = 1, min = 0, max = 999, decimals = 1, unit = '', zeroLabel = null, stepOptions = null, onChange = null, onStepChange = null, size = 'lg', disabled = false, title = '' } = {}) {
  let v = Number(value) || 0; let st = step; let dis = disabled;
  const valueBtn = el('button', { class: 'stepper-value tnum', type: 'button' });
  const unitEl = el('div', { class: 'stepper-unit' });
  const stepEl = stepOptions ? el('button', { class: 'stepper-step', type: 'button', onClick: () => { const i = stepOptions.indexOf(st); st = stepOptions[(i + 1) % stepOptions.length]; render(); onStepChange && onStepChange(st); } }) : null;
  const minus = el('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'weniger' }, icon('minus'));
  const plus = el('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'mehr' }, icon('plus'));
  const root = el('div', { class: `stepper stepper-${size}` }, minus, el('div', { class: 'stepper-mid' }, valueBtn, unitEl, stepEl), plus);
  function render() {
    valueBtn.textContent = dis && v === null ? '–' : fmtNum(v, decimals);
    unitEl.textContent = v === 0 && zeroLabel ? zeroLabel : unit;
    if (stepEl) stepEl.textContent = `± ${fmtNum(st, 1)}${unit ? ' ' + unit : ''}`;
    minus.disabled = dis || v <= min; plus.disabled = dis || v >= max; valueBtn.disabled = dis;
    root.classList.toggle('disabled', dis);
  }
  function set(nv, { silent = false } = {}) {
    const nv2 = Math.round(clamp(Number(nv) || 0, min, max) * 100) / 100;
    const changed = nv2 !== v; v = nv2;
    render();
    if (!silent && changed && onChange) onChange(v);
  }
  holdRepeat(minus, () => set(v - st));
  holdRepeat(plus, () => set(v + st));
  valueBtn.addEventListener('click', async () => { const r = await openNumPad({ value: v, decimals, min, max, unit, title }); if (r !== null) set(r); });
  render();
  return { el: root, get: () => v, set, setStep(s) { st = s; render(); }, getStep: () => st, setDisabled(d) { dis = d; render(); } };
}

// ---------- Chips / Segmented ----------
/**
 * items: [{id, label, sub?, icon?}]. single: onChange(id, prevId) – auch wenn id === prevId (Abwahl entscheidet der Aufrufer).
 * multi: onChange(ids[], toggledId). Rückgabe: { el, get(), set(v), button(id) }
 */
export function chips({ items, value = null, onChange = null, multi = false, scroll = true, accent = false, className = '' } = {}) {
  let val = multi ? new Set(value || []) : value;
  const root = el('div', { class: `chips ${scroll ? 'chips-scroll' : 'chips-wrap'}${accent ? ' chips-accent' : ''}${className ? ' ' + className : ''}` });
  const btns = new Map();
  for (const it of items) {
    const b = el('button', { class: 'chip', type: 'button', onClick: () => toggle(it.id) }, it.icon ? icon(it.icon, { size: 16 }) : null, el('span', null, it.label), it.sub ? el('span', { class: 'chip-sub' }, it.sub) : null);
    btns.set(it.id, b); root.append(b);
  }
  function render() { for (const [id, b] of btns) b.setAttribute('aria-pressed', String(multi ? val.has(id) : val === id)); }
  function toggle(id) {
    if (multi) { if (val.has(id)) val.delete(id); else val.add(id); render(); onChange && onChange(Array.from(val), id); }
    else { const prev = val; val = id; render(); onChange && onChange(id, prev); }
  }
  render();
  return { el: root, get: () => (multi ? Array.from(val) : val), set(v) { val = multi ? new Set(v || []) : v; render(); }, button: (id) => btns.get(id) };
}
/** iOS-artiger Umschalter. items: [{id,label}] */
export function segmented({ items, value = null, onChange = null, className = '' } = {}) {
  let val = value;
  const btns = new Map();
  const root = el('div', { class: 'segmented' + (className ? ' ' + className : ''), role: 'tablist' });
  for (const it of items) {
    const b = el('button', { class: 'segment', type: 'button', role: 'tab', onClick: () => { if (val === it.id) return; val = it.id; render(); onChange && onChange(val); } }, it.label);
    btns.set(it.id, b); root.append(b);
  }
  function render() { for (const [id, b] of btns) b.setAttribute('aria-selected', String(val === id)); }
  render();
  return { el: root, get: () => val, set(v) { val = v; render(); } };
}

// ---------- Anzeigen ----------
/** Zielbalken: Beschriftung links, „ist / ziel unit“ rechts. accentWhenReached → grün + ✓ bei 100 %. */
export function goalBar({ label, value = 0, goal = 0, unit = 'g', decimals = 0, accentWhenReached = false, small = false } = {}) {
  const reached = goal > 0 && value >= goal;
  const frac = goal > 0 ? Math.min(1, value / goal) : 0;
  const over = goal > 0 && value > goal ? value - goal : 0;
  return el('div', { class: 'goalbar' + (reached && accentWhenReached ? ' reached' : '') + (small ? ' small' : '') },
    el('div', { class: 'goalbar-row' },
      el('span', { class: 'goalbar-label' }, label),
      el('span', { class: 'goalbar-nums tnum' }, `${fmtNum(value, decimals)} / ${fmtNum(goal, decimals)} ${unit}`, reached && accentWhenReached ? el('span', { class: 'goalbar-check' }, ' ✓') : null)),
    el('div', { class: 'goalbar-track' }, el('div', { class: 'goalbar-fill', style: { width: (frac * 100).toFixed(1) + '%' } })),
    over ? el('div', { class: 'goalbar-over caption' }, `+${fmtNum(over, decimals)} über`) : null);
}
export function statTile({ label, value, sub = null, onClick = null } = {}) {
  return el('div', { class: 'stat-tile' + (onClick ? ' tappable' : ''), onClick }, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-value tnum' }, value), sub ? el('div', { class: 'stat-sub' }, sub) : null);
}
/** Quadratisches Bild (DataURL) oder Platzhalter mit Hantel */
export function thumb(src, { size = 40, radius = 10, className = '' } = {}) {
  const style = { width: size + 'px', height: size + 'px', borderRadius: radius + 'px' };
  if (src) return el('img', { class: 'thumb' + (className ? ' ' + className : ''), src, alt: '', loading: 'lazy', decoding: 'async', style });
  return el('div', { class: 'thumb thumb-placeholder' + (className ? ' ' + className : ''), style }, icon('dumbbell', { size: Math.max(16, Math.round(size * 0.5)) }));
}
/**
 * Listenzeile 56 px: thumb · Titel (+ tag) · meta · rechts Wert. onDelete → Wischen nach links löscht (ab 96 px) + Knopf „Löschen“.
 */
export function listRow({ thumb: th = null, title, meta = null, right = null, tag = null, onClick = null, onDelete = null, className = '', chevron = null } = {}) {
  let swiped = false;
  const inner = el('div', {
    class: 'row-inner', onClick: onClick ? (e) => { if (swiped) return; onClick(e); } : null,
    role: onClick ? 'button' : null, tabindex: onClick ? '0' : null,
    onKeydown: onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!swiped) onClick(e); } } : null,
  },
    th,
    el('div', { class: 'row-text' },
      el('div', { class: 'row-title' }, el('span', { class: 'row-title-text' }, title), tag ? el('span', { class: 'tag accent' }, tag) : null),
      meta ? el('div', { class: 'row-meta' }, meta) : null),
    right !== null && right !== undefined ? el('div', { class: 'row-right tnum' }, right) : null,
    (chevron === null ? !!onClick : chevron) ? icon('chevronRight', { size: 18, className: 'row-chev' }) : null);
  const root = el('div', { class: 'row' + (onClick ? ' tappable' : '') + (className ? ' ' + className : '') }, inner);
  if (onDelete) {
    const del = el('button', { class: 'row-delete', type: 'button', onClick: () => onDelete() }, 'Löschen');
    root.prepend(del);
    let sx = 0, sy = 0, dx = 0, dragging = false, decided = false, open = false;
    inner.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; sx = e.clientX; sy = e.clientY; dx = 0; dragging = true; decided = false; inner.style.transition = 'none'; });
    inner.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const mx = e.clientX - sx, my = e.clientY - sy;
      if (!decided) { if (Math.abs(mx) < 6 && Math.abs(my) < 6) return; decided = true; if (Math.abs(my) > Math.abs(mx)) { dragging = false; return; } try { inner.setPointerCapture(e.pointerId); } catch { /* egal */ } }
      dx = Math.min(0, mx + (open ? -88 : 0));
      inner.style.transform = `translateX(${dx}px)`;
      root.classList.toggle('swiping', true);
    });
    const end = () => {
      if (!dragging) return; dragging = false; inner.style.transition = '';
      if (dx < -96) { inner.style.transform = ''; root.classList.remove('swiping'); open = false; onDelete(); return; }
      if (dx < -40) { open = true; inner.style.transform = 'translateX(-88px)'; swiped = true; setTimeout(() => { swiped = false; }, 50); }
      else { open = false; inner.style.transform = ''; root.classList.remove('swiping'); if (decided) { swiped = true; setTimeout(() => { swiped = false; }, 50); } }
    };
    inner.addEventListener('pointerup', end); inner.addEventListener('pointercancel', end);
  }
  return root;
}
export function emptyState({ icon: ic = 'dumbbell', title, text = null, action = null, dashed = false } = {}) {
  return el('div', { class: 'empty' + (dashed ? ' dashed' : '') },
    ic ? icon(ic, { size: 32, className: 'empty-icon' }) : null,
    el('div', { class: 'empty-title' }, title),
    text ? el('div', { class: 'empty-text' }, text) : null,
    action ? button(action.label, { kind: action.kind || 'primary', icon: action.icon || null, onClick: action.onClick }) : null);
}
/** Einstellungs-/Listenzeile mit Beschriftung links und Wert/Steuerelement rechts */
export function settingRow({ label, value = null, control = null, onClick = null, sub = null } = {}) {
  const keyAct = onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } } : null;
  return el('div', { class: 'setting-row' + (onClick ? ' tappable' : ''), onClick, role: onClick ? 'button' : null, tabindex: onClick ? '0' : null, onKeydown: keyAct },
    el('div', { class: 'setting-text' }, el('div', { class: 'setting-label' }, label), sub ? el('div', { class: 'setting-sub' }, sub) : null),
    control || (value !== null ? el('div', { class: 'setting-value tnum' }, value, onClick ? icon('chevronRight', { size: 18, className: 'row-chev' }) : null) : null));
}
/** iOS-artiger Schalter */
export function toggle({ checked = false, onChange = null, label = '' } = {}) {
  const input = el('input', { type: 'checkbox', checked, 'aria-label': label, onChange: (e) => onChange && onChange(e.target.checked) });
  return el('label', { class: 'switch' }, input, el('span', { class: 'switch-track' }, el('span', { class: 'switch-knob' })));
}

// ---------- Charts (SVG, ohne Bibliothek) ----------
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v); return n; }
/**
 * Linienchart. points: [{x:number, y:number, label?:string}] (x aufsteigend, z. B. Index oder Zeitstempel).
 * secondary: zweite, gedämpfte Reihe (z. B. Rohwerte unter dem Schnitt). goal: gestrichelte Linie. highlight: Set/Array von Indizes → gefüllter Punkt.
 * Weniger als 2 Punkte → Text emptyText.
 */
export function svgLine(points, { w = 320, h = 120, yMin = null, yMax = null, yFormat = (v) => fmtNum(v, 1), xLabels = null, goal = null, goalLabel = null, secondary = null, highlight = null, emptyText = 'Noch zu wenig Daten', dots = true, tooltip = null, className = '' } = {}) {
  const pts = (points || []).filter((p) => p && Number.isFinite(p.y));
  if (pts.length < 2) return el('div', { class: 'chart-empty' }, emptyText);
  const padL = 40, padR = 10, padT = 10, padB = xLabels === false ? 6 : 20;
  const all = pts.concat(secondary || []);
  let lo = yMin !== null ? yMin : Math.min(...all.map((p) => p.y), goal !== null ? goal : Infinity);
  let hi = yMax !== null ? yMax : Math.max(...all.map((p) => p.y), goal !== null ? goal : -Infinity);
  if (hi === lo) { hi += 1; lo -= 1; }
  const xs = all.map((p) => p.x); const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const X = (x) => (x1 === x0 ? padL : padL + ((x - x0) / (x1 - x0)) * (w - padL - padR));
  const Y = (y) => padT + (1 - (y - lo) / (hi - lo)) * (h - padT - padB);
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'chart chart-line' + (className ? ' ' + className : ''), role: 'img' });
  // Grundlinie + 2 y-Labels
  svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(lo), y2: Y(lo), class: 'chart-axis' }));
  const yl1 = svgEl('text', { x: padL - 6, y: Y(hi) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl1.textContent = yFormat(hi);
  const yl0 = svgEl('text', { x: padL - 6, y: Y(lo) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl0.textContent = yFormat(lo);
  svg.append(yl1, yl0);
  if (goal !== null && Number.isFinite(goal) && goal >= lo && goal <= hi) { // nur im sichtbaren Bereich
    svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(goal), y2: Y(goal), class: 'chart-goal' }));
    if (goalLabel) { const t = svgEl('text', { x: w - padR, y: Y(goal) - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = goalLabel; svg.append(t); }
  }
  const pathOf = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  if (secondary && secondary.length) {
    svg.append(svgEl('path', { d: pathOf(secondary), class: 'chart-secondary' }));
    for (const p of secondary) svg.append(svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 2, class: 'chart-secondary-dot' }));
  }
  svg.append(svgEl('path', { d: pathOf(pts), class: 'chart-path' }));
  const hl = new Set(highlight ? Array.from(highlight) : []);
  if (dots) pts.forEach((p, i) => svg.append(svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 3, class: 'chart-dot' + (hl.has(i) ? ' filled' : '') })));
  if (xLabels !== false) {
    const first = Array.isArray(xLabels) ? xLabels[0] : pts[0].label; const last = Array.isArray(xLabels) ? xLabels[1] : pts[pts.length - 1].label;
    if (first) { const t = svgEl('text', { x: padL, y: h - 4, class: 'chart-label' }); t.textContent = first; svg.append(t); }
    if (last) { const t = svgEl('text', { x: w - padR, y: h - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = last; svg.append(t); }
  }
  // Hover/Touch: nächster Punkt → Linie + Blase
  const cross = svgEl('line', { class: 'chart-cross', y1: padT, y2: Y(lo), x1: 0, x2: 0, style: 'display:none' });
  const ring = svgEl('circle', { r: 5.5, class: 'chart-ring', style: 'display:none' });
  const bubbleBg = svgEl('rect', { class: 'chart-bubble', rx: 6, ry: 6, height: 20, style: 'display:none' });
  const bubble = svgEl('text', { class: 'chart-bubble-text', 'text-anchor': 'middle', style: 'display:none' });
  const hit = svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: 'transparent' });
  svg.append(cross, ring, bubbleBg, bubble, hit);
  const show = (clientX) => {
    const r = svg.getBoundingClientRect(); const px = ((clientX - r.left) / r.width) * w;
    let best = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.abs(X(p.x) - px); if (d < bd) { bd = d; best = i; } });
    const p = pts[best]; const cx = X(p.x), cy = Y(p.y);
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); ring.setAttribute('cx', cx); ring.setAttribute('cy', cy);
    const text = tooltip ? tooltip(p, best) : (p.label ? `${p.label} · ${yFormat(p.y)}` : yFormat(p.y));
    bubble.textContent = text;
    const bw = Math.max(40, text.length * 6.6 + 14); let bx = clamp(cx, padL + bw / 2, w - padR - bw / 2);
    const by = Math.max(2, cy - 30);
    bubbleBg.setAttribute('x', bx - bw / 2); bubbleBg.setAttribute('y', by); bubbleBg.setAttribute('width', bw);
    bubble.setAttribute('x', bx); bubble.setAttribute('y', by + 14);
    for (const n of [cross, ring, bubbleBg, bubble]) n.style.display = '';
  };
  const hide = () => { for (const n of [cross, ring, bubbleBg, bubble]) n.style.display = 'none'; };
  hit.addEventListener('pointerdown', (e) => show(e.clientX));
  hit.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) show(e.clientX); });
  hit.addEventListener('pointerleave', hide); hit.addEventListener('pointerup', () => setTimeout(hide, 1200));
  return svg;
}
/**
 * Säulen. values: [{v:number, label?:string, accent?:boolean, outline?:boolean}]. goal → gestrichelte Linie.
 */
export function svgBars(values, { w = 320, h = 120, max = null, goal = null, goalLabel = null, emptyText = 'Noch zu wenig Daten', yFormat = (v) => fmtNum(v, 0), minPoints = 2, className = '' } = {}) {
  const vals = (values || []).map((d) => (typeof d === 'number' ? { v: d } : d));
  if (vals.length < minPoints) return el('div', { class: 'chart-empty' }, emptyText);
  const padL = 28, padR = 8, padT = 10, padB = 20;
  const top = Math.max(max !== null ? max : 0, goal !== null ? goal : 0, ...vals.map((d) => d.v), 1);
  const Y = (y) => padT + (1 - y / top) * (h - padT - padB);
  const slot = (w - padL - padR) / vals.length; const bw = Math.max(4, Math.min(28, slot * 0.6));
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'chart chart-bars' + (className ? ' ' + className : ''), role: 'img' });
  svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(0), y2: Y(0), class: 'chart-axis' }));
  const yl = svgEl('text', { x: padL - 6, y: Y(top) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl.textContent = yFormat(top);
  const y0 = svgEl('text', { x: padL - 6, y: Y(0) + 4, class: 'chart-label', 'text-anchor': 'end' }); y0.textContent = '0';
  svg.append(yl, y0);
  vals.forEach((d, i) => {
    const x = padL + slot * i + (slot - bw) / 2; const y = Y(d.v); const hh = Math.max(0, Y(0) - y);
    const r = svgEl('rect', { x, y: d.v > 0 ? y : Y(0) - 2, width: bw, height: d.v > 0 ? hh : 2, rx: 3, class: 'chart-bar' + (d.accent ? ' accent' : '') + (d.outline ? ' outline' : '') });
    const t = svgEl('title'); t.textContent = `${d.label ? d.label + ' · ' : ''}${yFormat(d.v)}`; r.append(t);
    svg.append(r);
  });
  if (goal !== null && Number.isFinite(goal)) {
    svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(goal), y2: Y(goal), class: 'chart-goal' }));
    if (goalLabel) { const t = svgEl('text', { x: w - padR, y: Y(goal) - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = goalLabel; svg.append(t); }
  }
  const first = vals[0].label, last = vals[vals.length - 1].label;
  if (first) { const t = svgEl('text', { x: padL, y: h - 4, class: 'chart-label' }); t.textContent = first; svg.append(t); }
  if (last) { const t = svgEl('text', { x: w - padR, y: h - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = last; svg.append(t); }
  return svg;
}
