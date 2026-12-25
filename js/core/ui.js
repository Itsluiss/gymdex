// GymDex – UI-Bausteine (Design-System). Views bauen NUR mit diesen Bausteinen und den Klassen aus css/app.css.
// Namen wie in SPEC.md §0.2: header/card, openSheet, toast, confirmDialog, stepper, openNumPad, chips, segmented,
// goalBar, statTile, listRow, thumb, svgLine, svgBars, emptyState, button, haptic.
// Redesign (Türkis = Aktion, Limette = erledigt): glow, label, ring, iconRing, dateStrip, micButton, countTo, setLoading, sparkline;
// erweiterte Optionen: header({ nav }), statTile({ unit, icon, hero, reached, progress }), goalBar({ pill }), svgLine({ area, overlays }),
// button({ kind: 'ghost' }), toast({ kind: 'record', eyebrow, sub, className, afterSheet }), icon(name, { fill }) mit <name>Fill-Varianten (Tab-Leiste).
// Runde 3: chartHead, overline, stepper({ fixed, unitInline, head }), chips({ fit }), segmented().setDisabled(), statTile({ long }) + automatisches .is-long,
// svgLine({ yLabels, bubble }), svgBars({ yLabels, goalDodge }), Icon 'user'; Toast misst --toast-h/--scan-bottom-h; Sheet-Body läuft unten weich aus.
// Runde 4: setToastRouter (Bestätigungen in die Pausen-Pille), stepperTiles (Wert-Kacheln), statTile({ iconSize }), svgLine({ areaFadeFrom, areaFadeEnd }),
// Icons 'contrast' (Erscheinungsbild) und 'scale' neu (Waage breiter als hoch).
// Runde 5: header({ large }) mit kompakter Leiste beim Scrollen (.header-compact), toastRouteChanged (stehende Bestätigung → Pausen-Pille beim Routenwechsel),
// goalBar({ state, kind }) + statTile({ state }) nach stats.goalState ('over' = neutral), subValue/overSub (Einheiten-Regel der Unterzeilen), machineMeta
// (Maschinenzeile mit PR-Tag), chips: gewählter Chip wird beim Einhängen/set() in den sichtbaren Bereich gerollt, Icons 'plusSquare' und 'download' (Pfeil in die Schale).
// Runde 6: dayMeta (Tageskopf mit kleiner Einheit aus stats.dayMetaParts), toast({ pillText }) + Satz in der Pille immer kompakt (format.compactSets),
// stepper({ size: 'xl' }) (.stepper-xl, Zahl 60 wie der Gewicht-Hero), Wert-Kacheln mit --fs-value 52.
// Runde 7: subUnit → span.sub-unit (Einheit läuft versal mit der Zeile: „VON 2.400 KCAL“), statTile misst .is-long nach dem Layout (data-fit="auto",
// fitTiles) und färbt bei erreicht + Balken die Glyphe (.stat-icon.is-reached) statt eines zweiten ✓-Rings, svgLine({ midGrid }), svgBars({ xLabels: 'all',
// xFormat }), compactBar exportiert + header({ compactTarget, compactTitle }), morph({ icon }), plainText liest data-pill und Knoten-Listen.
// Runde 8: Toast über einer Negativ-Kachel → .toast.on-hero (watchToastHero, auch beim Scrollen), statTile erreicht mit Glyphe = Glyphe in Limette-Tinte
// (+ .pop) statt ✓-Ring, iconRing-Haken 0,7 × size, listRow misst --row-indent auch bei Größenwechsel (.row[data-indent="auto"]), Hantel leichter + 'dumbbellFill'.

import { getSettings } from './store.js';
import { back as routerBack } from './router.js';
import { fmtNum, fmtNumFixed, parseNum, clamp, fmtOver, compactSets } from './format.js';
import { goalState, machineLine, dayMetaParts } from './stats.js';

// ---------- DOM ----------
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'readOnly', 'tabIndex', 'inert', 'hidden', 'indeterminate', 'muted', 'autoplay', 'playsInline', 'srcObject', 'textContent']);
/** el('div', {class:'x', onClick: fn, 'aria-label':'…'}, child, [children]) */
export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class' || k === 'className') node.className = v;
      else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sv === null || sv === undefined) continue; if (sk.startsWith('--')) node.style.setProperty(sk, String(sv)); else node.style[sk] = sv; } } // auch Custom Properties (--pct, --glow-x)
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

// ---------- Icons (24×24, currentColor; Strich 2 bis 22 px, 1.75 darüber; Aktions-Glyphen 2.25, Haken 2.5) ----------
// <name>Fill = gefüllte Variante für icon(name, { fill: true }) (aktiver Tab); ohne eigene Variante werden die Pfade des Icons gefüllt (Stern).
const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
  homeFill: '<path d="M4 11.2 12 4.3l8 6.9V19a1.5 1.5 0 0 1-1.5 1.5h-3.8v-5.6H9.3v5.6H5.5A1.5 1.5 0 0 1 4 19z"/>',
  // Hantel leicht (Runde 8): zwei Scheiben 4 × 10 + Endstücke als Striche + Griff – optisch 10–11 von 24 hoch wie Haus/Kalender (vorher vier Kästen
  // à 11 hoch, am Tab die schwerste Glyphe); gefüllt = volle Scheiben, Griff und Endstücke bleiben offene Striche
  dumbbell: '<rect x="4" y="7" width="4" height="10" rx="1.5"/><rect x="16" y="7" width="4" height="10" rx="1.5"/><path d="M8 12h8M2.5 10v4M21.5 10v4"/>',
  dumbbellFill: '<rect x="4" y="7" width="4" height="10" rx="1.5"/><rect x="16" y="7" width="4" height="10" rx="1.5"/><path d="M8 12h8M2.5 10v4M21.5 10v4" fill="none"/>',
  camera: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>',
  utensils: '<path d="M7 3v18M5 3v5a2 2 0 0 0 4 0V3"/><path d="M17 3v18M17 3c-2.6 1.2-3.6 4.2-3.6 6.8 0 1.6.9 3.2 3.6 3.2"/>',
  utensilsFill: '<path d="M5.5 3v5.5a2.5 2.5 0 0 0 5 0V3z"/><path d="M8 10.5V21"/><path d="M17 3c-2.8 1.3-3.9 4.4-3.9 7 0 1.8 1 3.4 3.9 3.4z"/><path d="M17 13v8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  calendarFill: '<path d="M3.5 8V7.5A2.5 2.5 0 0 1 6 5h12a2.5 2.5 0 0 1 2.5 2.5V8z"/><path d="M3.5 11.5h17V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18z"/><path d="M8 3v4M16 3v4"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h5M15 17h5"/><circle cx="16" cy="7" r="2.2"/><circle cx="12" cy="17" r="2.2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.9-4 3.9-6.2 7.5-6.2s6.6 2.2 7.5 6.2"/>',   // Profil (Kopf-Knopf Heute/Essen) statt Schieberegler
  userFill: '<circle cx="12" cy="8" r="4.2"/><path d="M4 21c.5-4.6 3.8-7.2 8-7.2s7.5 2.6 8 7.2z"/>',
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
  scale: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M7.5 11.5a4.5 4.5 0 0 1 9 0"/><path d="M12 11.5l2.2-2.6"/>',   // Personenwaage: breiter als hoch, Skala + schräger Zeiger (nicht wie „share“/„upload“)
  barcode: '<path d="M3 5v14M7 5v14M10 5v14M13.5 5v14M17 5v14M21 5v14"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>',
  edit: '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17z"/>',
  flash: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  download: '<path d="M12 3v12M8 11l4 4 4-4M5 11v9h14v-9"/>',   // Pfeil hinein in die offene Schale = Gegenstück zu „share“ (Importieren; iOS square.and.arrow.down)
  upload: '<path d="M12 15V4M7 9l5-5 5 5M4 20h16"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9"/>',
  plusSquare: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',   // „Zum Home-Bildschirm“ / Installieren (Symbol im Safari-Teilen-Menü)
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
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',   // Erscheinungsbild (Hell/Dunkel): halb gefüllter Kreis – das Auge bleibt die Passwort-Glyphe
  clipboard: '<rect x="6" y="4.5" width="12" height="16.5" rx="2"/><path d="M9 4.5h6v3H9z"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  backspace: '<path d="M8 5h12v14H8l-5-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.5M3.5 12h.5M3.5 18h.5"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6"/>',
  photo: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>',
  // Redesign: Sprachnotiz, Tastatur-Fallback, Essen
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  micOff: '<path d="M4 4l16 16"/><path d="M9 9.5V11a3 3 0 0 0 4.6 2.6M15 11V6a3 3 0 0 0-5.3-1.9"/><path d="M5.5 11a6.5 6.5 0 0 0 10.6 5.1M18.5 11c0 1-.2 1.9-.6 2.7M12 17.5V21M8.5 21h7"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.5M9.5 10h.5M13 10h.5M16.5 10h.5M6 14h.5M9.5 14h5M17.5 14h.5"/>',
  fire: '<path d="M12 3c1.2 3.2 4.3 4.6 5.4 8.3A5.6 5.6 0 0 1 12 20a5.6 5.6 0 0 1-5.5-6.6c.3-1.7 1.3-3 2.6-3.9.2 1.4.9 2.5 2 3.1-.7-2.8-.2-6.4.9-9.6z"/>',
  bowl: '<path d="M3.5 12.5h17a8.5 6.5 0 0 1-17 0z"/><path d="M9.5 20.5h5M14.5 12.5l4.2-7"/><circle cx="19.3" cy="4.2" r="1.6"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
};
export const ICON_NAMES = Object.keys(ICONS).filter((n) => !n.endsWith('Fill'));
// Aktions-Glyphen (Plus/Minus/×/Chevrons/Pfeile) haben überall EINE Strichstärke 2.25, der Haken 2.5 – gleich kräftig in Stepper, Sheet-Kopf, Zeilen,
// Pillen und Knöpfen. icon() entscheidet für diese Glyphen allein (eine stroke-Angabe des Aufrufers gilt dort nicht); winzige Glyphen (< 13 px) bekommen
// einen Mindeststrich von 1,2 px, damit sie nicht zerfasern (Abzeichen-Pfeil 10 px).
const ACTION_GLYPHS = new Set(['plus', 'minus', 'x', 'chevronLeft', 'chevronRight', 'chevronDown', 'chevronUp', 'arrowUp', 'arrowDown', 'arrowRight']);
const FIXED_STROKE = { check: 2.5 };
function strokeFor(name, size, stroke) {
  const fixed = FIXED_STROKE[name] || (ACTION_GLYPHS.has(name) ? 2.25 : 0);
  if (fixed) return Math.max(fixed, Math.round((1.2 * 24 / Math.max(1, Number(size) || 24)) * 100) / 100);
  return stroke === null || stroke === undefined ? (size <= 22 ? 2 : 1.75) : stroke;
}
/** SVG-Icon (Strichgrafik). fill=true zeichnet gefüllt (eigene <name>Fill-Pfade, sonst die Linienpfade, z. B. Stern aktiv). Strich: Aktions-Glyphen 2.25 und Haken 2.5
 *  immer (Angabe wird ignoriert), sonst stroke bzw. ohne Angabe 2 bis 22 px, darüber 1.75. */
export function icon(name, { size = 24, stroke = null, className = '', fill = false } = {}) {
  const sw = strokeFor(name, size, stroke);
  const d = (fill && ICONS[name + 'Fill']) || ICONS[name] || ICONS.dot;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', fill ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', sw);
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
 * Glow hinter dem Kopfbereich (nur Heute/Dex/Essen/Kalender, genau einer, statisch): .page.has-glow[.glow-accent].
 * kind 'cta' = Türkis, 'accent' = Limette (nur Dex). x/y = Position als Zahl (px) oder CSS-Länge ('calc(100% - 240px)') → --glow-x/--glow-y.
 */
export function glow(pageEl, kind = 'cta', { x = null, y = null } = {}) {
  if (!pageEl) return pageEl;
  pageEl.classList.add('has-glow');
  pageEl.classList.toggle('glow-accent', kind === 'accent');
  const len = (v) => (typeof v === 'number' ? v + 'px' : String(v));
  if (x !== null && x !== undefined) pageEl.style.setProperty('--glow-x', len(x));
  if (y !== null && y !== undefined) pageEl.style.setProperty('--glow-y', len(y));
  return pageEl;
}
/** Versal-Label (11 px, .label): Kachel-Label, Kopf-Unterzeile, Sektions-Overline. Nie für Nutzertext. */
export function label(text, className = '') { return el('span', { class: 'label' + (className ? ' ' + className : '') }, text); }
/**
 * Kopfzeile. back = Beschriftung des vorherigen Screens (z. B. 'Dex') → Zurück-Knopf. large = Display-Titel (Versalien).
 * large ohne Angabe: groß, solange es keinen Zurück-Knopf gibt (wie bisher). back + large: true → Display-Titel UNTER einer 44-px-Zurück-Zeile
 * (.header-large.has-back, iOS Large Title; Kopf-Knöpfe rechts in der Zurück-Zeile). Im großen Kopf ist die Unterzeile ein eigenes Kind von <header>
 * (volle Breite unter Titel und Knöpfen, s. app.css), im kleinen bleibt sie in .header-titles.
 * nav = { onPrev, onNext, prevLabel, nextLabel, nextDisabled, prevDisabled } → Unterzeile wird .header-sub.header-nav mit ‹ Text › (Tag-/Monatswechsel).
 * Großer Kopf: zusätzlich die kompakte Leiste .header-compact (letztes Kind des <header>, position: fixed) – Titel 17/700 mittig und ggf. „‹ Zurück“; sie blendet
 * ein, sobald der Display-Titel unter ihr verschwunden ist (IntersectionObserver, s. compactBar). Signatur und Rückgabe (<header>) unverändert.
 * compactTarget (Knoten oder () => Knoten, beim Start aufgelöst) → die Leiste auch zum KLEINEN Kopf, sie blendet ein, sobald DIESER Knoten unter ihr
 * verschwunden ist (z. B. der Maschinenname unter dem Foto); compactTitle = Text der Leiste (Standard title).
 */
export function header({ title, subtitle = null, back = null, onBack = null, right = null, large = null, nav = null, compactTarget = null, compactTitle = null } = {}) {
  const backBtn = () => el('button', { class: 'back-btn', type: 'button', onClick: onBack || (() => routerBack()) }, icon('chevronLeft', { size: 22 }), el('span', null, back));
  const left = back !== null ? backBtn() : null;
  const isLarge = large === null || large === undefined ? back === null : !!large;
  let sub = null;
  if (nav) {
    const chev = (name, lbl, onClick, disabled) => el('button', { class: 'header-chev', type: 'button', 'aria-label': lbl, onClick: onClick || null, disabled: !!disabled }, icon(name, { size: 20 }));
    sub = el('div', { class: 'header-sub header-nav' },
      chev('chevronLeft', nav.prevLabel || 'Zurück', nav.onPrev, nav.prevDisabled),
      el('span', { class: 'header-sub-text' }, subtitle),
      chev('chevronRight', nav.nextLabel || 'Weiter', nav.onNext, nav.nextDisabled));
  } else if (subtitle) sub = el('div', { class: 'header-sub' }, subtitle);
  const titleEl = el('h1', { class: 'header-title' + (isLarge ? ' display' : '') }, title);
  const hdr = el('header', { class: 'header ' + (isLarge ? 'header-large' + (left ? ' has-back' : '') : 'header-small') },
    left,
    el('div', { class: 'header-titles' }, titleEl, isLarge ? null : sub),
    isLarge ? sub : null,
    right ? el('div', { class: 'header-right' }, right) : null);
  if (isLarge || compactTarget) compactBar(hdr, compactTarget || titleEl, compactTitle !== null && compactTitle !== undefined ? compactTitle : title, back !== null ? backBtn() : null);
  return hdr;
}
/**
 * Kompakte Kopfleiste zum großen Titel (iOS Large Title → Inline-Titel): hängt als .header-compact am <header> (wird mit ihm entfernt) und blendet ein
 * (.is-shown), sobald der beobachtete Knoten (target: Display-Titel, Name unter dem Foto … – Knoten oder () => Knoten) ganz unter ihrer Unterkante liegt.
 * Beobachtet wird mit einem IntersectionObserver, dessen Wurzel oben um die gemessene Leistenhöhe (44 px + Safe-Area) beschnitten ist; hängt der Kopf nicht
 * mehr im Dokument (Neuaufbau, Routenwechsel), trennt er sich selbst. Ausgeblendet ist die Leiste inert (nicht fokussierbar, kein Doppel für VoiceOver);
 * ihr Titel ist immer aria-hidden (das <h1> bleibt die Überschrift). Ohne IntersectionObserver entfällt sie – der Kopf bleibt wie bisher.
 * Exportiert für Views mit eigenem Kopf: compactBar(hdr, target, title, { back, onBack, backEl, shown, onShow }) – back = Beschriftung des Zurück-Knopfs
 * (onBack Standard router.back), backEl = fertiger Knoten, shown = Anfangszustand (über einen Neuaufbau getragen), onShow(on) meldet Wechsel.
 * Der 4. Parameter darf wie bisher direkt der Zurück-Knoten sein. Rückgabe { el, disconnect } oder null (nichts gebaut).
 */
export function compactBar(hdr, target, title, opts = null) {
  const o = opts && typeof opts === 'object' && !(typeof Node !== 'undefined' && opts instanceof Node) ? opts : { backEl: opts };
  if (!hdr || !target || typeof IntersectionObserver !== 'function' || typeof requestAnimationFrame !== 'function') return null;
  const txt = plainText(title);
  if (!txt) return null;
  const hasBack = o.back !== null && o.back !== undefined && o.back !== '';
  const backEl = o.backEl || (hasBack ? el('button', { class: 'back-btn', type: 'button', onClick: o.onBack || (() => routerBack()) }, icon('chevronLeft', { size: 22 }), el('span', null, o.back)) : null);
  const bar = el('div', { class: 'header-compact' + (o.shown ? ' is-shown' : '') }, backEl, el('div', { class: 'header-compact-title', 'aria-hidden': 'true' }, txt));
  bar.inert = !o.shown;
  hdr.append(bar);
  let io = null, tries = 0, off = false;
  const show = (on, report = true) => {
    if (bar.classList.contains('is-shown') === on) return;
    bar.classList.toggle('is-shown', on); bar.inert = !on;
    if (report && typeof o.onShow === 'function') o.onShow(on);
  };
  const start = () => {
    if (off) return;
    const tgt = typeof target === 'function' ? target() : target;
    if (!hdr.isConnected || !tgt) { if (++tries < 10) requestAnimationFrame(start); return; }   // die View hängt den Kopf meist im selben Durchlauf ein
    const h = Math.max(44, Math.round(bar.getBoundingClientRect().height) || 0);
    io = new IntersectionObserver((entries) => {
      if (!hdr.isConnected) { io.disconnect(); show(false, false); return; }   // abgelöst: still, der Zustand gehört dem Nachfolger
      const e = entries[entries.length - 1];
      show(!e.isIntersecting && e.boundingClientRect.bottom <= h);
    }, { rootMargin: `-${h}px 0px 0px 0px`, threshold: 0 });
    io.observe(tgt);
  };
  if (hdr.isConnected) start(); else requestAnimationFrame(start);
  return { el: bar, disconnect: () => { off = true; if (io) io.disconnect(); io = null; } };
}
export function card(...children) { return el('div', { class: 'card' }, ...children); }
/** Kartentitel-Zeile: Titel links, optional rechts ein Element (Text-Button o. ä.) */
export function cardTitle(title, right = null, { onClick = null } = {}) {
  const act = typeof onClick === 'function' ? onClick : null;
  // tippbar → role=button, tabindex 0, Enter/Leertaste (Tastatur/Switch Control), sonst reine Überschriftenzeile
  return el('div', {
    class: 'card-title-row' + (act ? ' tappable' : ''), onClick: act,
    role: act ? 'button' : null, tabindex: act ? '0' : null,
    onKeydown: act ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(e); } } : null,
  }, el('h2', { class: 'card-title' }, title), right ? el('div', { class: 'card-title-right' }, right) : null);
}
export function sectionTitle(text, right = null) {
  return el('div', { class: 'section-title-row' }, el('h2', { class: 'section-title' }, text), right ? el('div', null, right) : null);
}
/** Overline-Gruppe in Karten/Sheets (.overline-group): Versal-Label 8 px über seinem Inhalt, 16 px Abstand zum Block davor (Seite: sectionTitle). */
export function overline(text, ...children) {
  return el('div', { class: 'overline-group' }, el('span', { class: 'label overline' }, text), ...children);
}
/** Chart-Kopf .chart-head: Titel (20/700) + optional Versal-Unterzeile (Zeitraum/Einheit, z. B. „Letzte 12 Wochen“) links, rechts ein Element (Trend-Pille). */
export function chartHead({ title, sub = null, right = null } = {}) {
  return el('div', { class: 'chart-head' },
    el('div', { class: 'chart-head-text' }, el('h2', { class: 'card-title' }, title), sub ? label(sub) : null),
    right ? el('div', { class: 'chart-head-right' }, right) : null);
}
export const muted = (text, cls = '') => el('div', { class: 'muted ' + cls }, text);
export const caption = (text, cls = '') => el('div', { class: 'caption ' + cls }, text);

// ---------- Buttons ----------
/**
 * kind: primary (Türkis) · secondary · ghost (nur Rahmen) · text (Türkis-Text) · destructive (Textknopf in Tinte für „Löschen“, Icon 18 px, z. B. icon: 'trash')
 * · danger (gefüllt Tinte, nur Bestätigungsdialoge). Gesperrt (disabled) wird primary eine neutrale Fläche (app.css), nicht abgedunkeltes Türkis.
 */
export function button(label, { kind = 'primary', icon: ic = null, onClick = null, full = false, size = '', className = '', disabled = false, type = 'button', id = null } = {}) {
  return el('button', { class: `btn btn-${kind}${full ? ' btn-full' : ''}${size ? ' btn-' + size : ''}${className ? ' ' + className : ''}`, type, onClick, disabled, id },
    ic ? icon(ic, { size: size === 'sm' || kind === 'destructive' ? 18 : 22 }) : null, label ? el('span', null, label) : null);
}
export function iconButton(name, { label = '', onClick = null, className = '', size = 20, fill = false } = {}) {
  return el('button', { class: 'icon-btn' + (className ? ' ' + className : ''), type: 'button', 'aria-label': label, title: label, onClick }, icon(name, { size, fill }));
}
/**
 * Primärknopf für ~1,2 s in Limette mit ✓ + Text verwandeln (Erfolgsbestätigung).
 * Morpht der Primärknopf im Fuß eines offenen Sheets, ist ER der Erfolgsmoment: Toasts, die währenddessen ausgelöst werden, warten bis zum Schließen des Sheets (s. toast()).
 * iconName = Glyphe (22 px) · icon = fertiger Knoten statt der Glyphe (z. B. iconRing(…) im großen Satz-Knopf) – kein nachträgliches Austauschen in der View.
 */
let footerMorphUntil = 0;
export function morph(btn, text, { ms = 1200, iconName = 'check', icon: lead = null } = {}) {
  if (!btn) return;
  if (sheetStack.length && btn.closest && btn.closest('.sheet-footer')) footerMorphUntil = Date.now() + ms;
  const oldHtml = btn.innerHTML; const oldDisabled = btn.disabled;
  btn.classList.add('morph'); btn.disabled = true;
  clear(btn); btn.append(lead && typeof lead === 'object' ? lead : icon(iconName, { size: 22 }), el('span', null, text));
  setTimeout(() => { btn.classList.remove('morph'); btn.innerHTML = oldHtml; btn.disabled = oldDisabled; }, ms);
}
/**
 * Ladezustand eines Knopfs: on → .is-loading + aria-busy + disabled, Label wird per CSS unsichtbar, .spinner mittig.
 * off → alles zurück (disabled wie vorher). Mehrfaches Aufrufen ist unschädlich.
 */
export function setLoading(btn, on = true) {
  if (!btn) return;
  const was = btn.classList.contains('is-loading');
  if (on) {
    if (!was) { btn.dataset.wasDisabled = btn.disabled ? '1' : '0'; btn.classList.add('is-loading'); btn.append(el('span', { class: 'spinner', 'aria-hidden': 'true' })); }
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
  } else if (was) {
    btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy');
    for (const s of Array.from(btn.children).filter((c) => c.classList.contains('spinner'))) s.remove();
    btn.disabled = btn.dataset.wasDisabled === '1'; delete btn.dataset.wasDisabled;
  }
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

// ---------- Escape (iPad-Tastatur, Desktop): schließt die OBERSTE Ebene – Dialog › NumPad › Sheet, wie Esc bei iOS-Modals ----------
// Jede Ebene meldet sich beim Öffnen an (pushEscape → Abmelde-Funktion); EIN keydown-Listener, nur solange etwas offen ist.
// fn() === false heißt „nicht zuständig“ (z. B. NumPad eines schon geschlossenen Sheets) → die Ebene darunter. Taste gehalten (repeat), IME-Eingabe
// oder schon behandelt (defaultPrevented) → nichts.
const escStack = [];
function onEscapeKey(e) {
  if ((e.key !== 'Escape' && e.key !== 'Esc') || e.defaultPrevented || e.isComposing || e.repeat) return;
  for (let i = escStack.length - 1; i >= 0; i--) {
    let handled = true;
    try { handled = escStack[i].fn() !== false; } catch (err) { console.error('[ui] Escape', err); }
    if (handled) { e.preventDefault(); return; }
  }
}
function pushEscape(fn) {
  const entry = { fn };
  escStack.push(entry);
  if (escStack.length === 1) document.addEventListener('keydown', onEscapeKey);
  return () => {
    const i = escStack.indexOf(entry); if (i >= 0) escStack.splice(i, 1);
    if (!escStack.length) document.removeEventListener('keydown', onEscapeKey);
  };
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
 * Escape schließt das oberste Sheet auf demselben Weg wie das × (inkl. onClose) – nicht bei closeOnBackdrop: false (Sperre) und nicht,
 * solange das Sheet aria-busy="true" trägt (handle.el.setAttribute('aria-busy', 'true') während es speichert).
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
  let offEscape = () => {};
  // Auslauf an der Fußkante: .sheet-body.is-scrollable, solange unten noch Inhalt folgt (Größe, Inhalt und Scrollen beobachtet, je Frame gebündelt)
  let fadeRaf = 0;
  const syncFade = () => { fadeRaf = 0; if (!isClosed) body.classList.toggle('is-scrollable', body.scrollHeight - body.clientHeight - body.scrollTop > 2); };
  const queueFade = () => { if (!fadeRaf && typeof requestAnimationFrame === 'function') fadeRaf = requestAnimationFrame(syncFade); };
  body.addEventListener('scroll', queueFade, { passive: true });
  const fadeRO = typeof ResizeObserver === 'function' ? new ResizeObserver(queueFade) : null;
  const fadeMO = typeof MutationObserver === 'function' ? new MutationObserver(queueFade) : null;
  if (fadeRO) fadeRO.observe(body);
  if (fadeMO) fadeMO.observe(body, { childList: true, subtree: true, characterData: true });
  queueFade();
  const handle = {
    el: panel, body, footer: foot, header: head, closed,
    setTitle(t) { titleEl.textContent = t; },
    setFooter(node) { clear(foot); if (node) { append(foot, [node]); foot.hidden = false; } else foot.hidden = true; },
    setContent(node) { clear(body); if (node) append(body, [node]); },
    hide() { panel.style.display = 'none'; backdrop.style.display = 'none'; },
    show() { panel.style.display = ''; backdrop.style.display = ''; },
    close(result) {
      if (isClosed) return; isClosed = true;
      offEscape();
      if (fadeRO) fadeRO.disconnect(); if (fadeMO) fadeMO.disconnect(); if (fadeRaf) cancelAnimationFrame(fadeRaf);
      const i = sheetStack.indexOf(handle); if (i >= 0) sheetStack.splice(i, 1);
      emitSheet(false);
      panel.style.transform = ''; panel.style.transition = '';
      panel.classList.remove('in'); backdrop.classList.remove('in'); panel.classList.add('out');
      setTimeout(() => { panel.remove(); backdrop.remove(); }, 260);
      const top = sheetStack[sheetStack.length - 1];
      if (top) top.show(); else { appInert(false); watchKeyboard(false); }
      try { onClose && onClose(result); } catch (e) { console.error('[sheet] onClose', e); }
      resolveClosed(result);
      if (!top) flushPendingToast();   // zurückgestellter Toast (afterSheet) erscheint, sobald kein Sheet mehr offen ist
    },
  };
  sheetStack.push(handle);
  offEscape = pushEscape(() => { if (closeOnBackdrop !== false && panel.getAttribute('aria-busy') !== 'true') handle.close(); });
  emitSheet(true);
  if (closeOnBackdrop) backdrop.addEventListener('click', () => handle.close());
  attachSwipeDown(panel, [grabber, head], () => handle.close());
  // Tastatur eingeblendet (≈300 ms): fokussiertes Feld im Sheet-Body sichtbar halten
  panel.addEventListener('focusin', (e) => { const t = e.target; if (!(t instanceof Element) || !t.matches('input, textarea')) return; setTimeout(() => { if (document.activeElement === t) t.scrollIntoView({ block: 'nearest' }); }, 300); });
  return handle;
}
export function closeAllSheets() { for (const s of sheetStack.slice().reverse()) s.close(); }
export const sheetCount = () => sheetStack.length;
/** Öffnen/Schließen eines Sheets als document-Event 'gymdex:sheet' { open: bool, count } – z. B. blendet restTimer die Pausen-Pille aus, solange count > 0 */
function emitSheet(open) {
  try { document.dispatchEvent(new CustomEvent('gymdex:sheet', { detail: { open, count: sheetStack.length } })); } catch { /* egal */ }
}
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
    let offEscape = () => {};
    let done = false;
    const finish = (v) => { if (done) return; done = true; offEscape(); backdrop.remove(); appInert(sheetStack.length > 0); resolve(v); }; // Escape = Abbrechen
    const dlg = el('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true' },
      el('div', { class: 'dialog-title' }, title),
      message ? el('div', { class: 'dialog-text' }, message) : null,
      el('div', { class: 'dialog-actions' },
        el('button', { class: 'dialog-btn', type: 'button', onClick: () => finish(false) }, cancelLabel),
        el('button', { class: 'dialog-btn' + (danger ? ' danger' : ' strong'), type: 'button', onClick: () => finish(true) }, okLabel)));
    backdrop.append(dlg);
    layer.append(backdrop);
    appInert(true);
    offEscape = pushEscape(() => finish(false));
    requestAnimationFrame(() => backdrop.classList.add('in'));
  });
}

// ---------- Toast ----------
let toastTimer = null;
const TOAST_MS = 5000;                        // mit Aktion („Rückgängig“): 5 s
const TOAST_MS_PLAIN = 3000;                  // reine Meldung ohne Aktion: 3 s
const TOAST_MS_BY_KIND = { record: 5000 };   // Rekord-Karte (Twist §4): 5 s, danach ggf. Abzeichen-Toasts (Aufrufer staffelt)
const TOAST_PENDING_MAX_MS = 10000;           // zurückgestellter Toast verfällt, wenn das Sheet länger offen bleibt
let pendingToast = null;                      // { o, ts } – wartet auf das Schließen des letzten Sheets
let liveToast = null;                         // der gerade stehende Toast { t, o, kind, badgeText, rich, shownAt, ms, dismiss } – für toastRouteChanged
let toastWatchOff = null;                     // Beobachter der Scanner-Leiste, solange ein Toast im Scanner steht
let toastHeroOff = null;                      // Beobachter „Toast über einer Negativ-Kachel“ (watchToastHero), solange ein Toast steht
let toastHeroCheck = null;                    // dessen gebündelte Prüfung – toastRouteChanged ruft sie nach dem Rendern der neuen Ansicht
function flushPendingToast() {
  const p = pendingToast; pendingToast = null;
  if (!p) return;
  // Rekord-Karte nur, solange der Moment frisch ist (ihre eigene Anzeigedauer) – sonst hat ihn der Fuß-Morph im Sheet schon getragen
  const maxAge = p.o.kind === 'record' ? (Number(p.o.ms) || TOAST_MS_BY_KIND.record) : TOAST_PENDING_MAX_MS;
  if (Date.now() - p.ts <= maxAge) toast({ ...p.o, afterSheet: false });
}
/** Scanner (Vollbild, keine Tab-Pille): Abstand Unterkante → Oberkante der unteren Leiste (.scan-bottom) als --scan-bottom-h am Host,
 *  app.css stellt den Toast 12 px darüber – nie auf Zuletzt-Reihe, Auslöser, Mikrofon oder Notizfeld. Folgt der Leiste per ResizeObserver. */
function watchScanBottom(host) {
  if (toastWatchOff) { toastWatchOff(); toastWatchOff = null; }
  host.style.setProperty('--scan-bottom-h', '');   // leerer Wert entfernt die Eigenschaft (CSSOM)
  if (!document.body || document.body.dataset.view !== 'scan') return;
  const bar = document.querySelector('.scan-bottom');
  if (!bar) return;
  const box = bar.closest('.scan');
  const measure = () => {
    const r = bar.getBoundingClientRect();
    const bottom = box ? box.getBoundingClientRect().bottom : window.innerHeight;
    if (r.height > 0) host.style.setProperty('--scan-bottom-h', Math.max(0, Math.round(bottom - r.top)) + 'px');
  };
  measure();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  if (ro) ro.observe(bar);
  toastWatchOff = () => { if (ro) ro.disconnect(); };
}
/**
 * Toast über einer Negativ-Kachel (.card.hero/.stat-tile.hero der Ansicht bzw. des obersten Sheets) hätte dieselbe Fläche wie sie (dunkel Weiß auf Weiß,
 * hell Schwarz auf Schwarz) – dann trägt er .on-hero (app.css: Gegen-Fläche der Seite mit Tinte und Türkis-Text). Geprüft beim Zeigen, beim Scrollen (Capture:
 * auch in Sheets), bei Größen- und Sheet-Wechsel, je Frame gebündelt; senkrecht zählt die Lage des Hosts (ohne die 8-px-Einfahrt), mehr als 8 px Überdeckung.
 * Rückgabe: Abmelden (auch über toastHeroOff; ein neuer Beobachter ersetzt den alten).
 */
function watchToastHero(t, host) {
  if (toastHeroOff) toastHeroOff();
  let frame = 0, off = false;
  const check = () => {
    frame = 0;
    if (off || !t.isConnected) return;
    const top = sheetStack[sheetStack.length - 1];
    const scope = top ? top.el : document.getElementById('view');
    const hr = host.getBoundingClientRect(), tr = t.getBoundingClientRect();
    let over = false;
    if (scope && hr.height > 0) {
      for (const h of scope.querySelectorAll('.card.hero, .stat-tile.hero')) {
        const b = h.getBoundingClientRect();
        if (Math.min(b.bottom, hr.bottom) - Math.max(b.top, hr.top) > 8 && Math.min(b.right, tr.right) > Math.max(b.left, tr.left)) { over = true; break; }
      }
    }
    t.classList.toggle('on-hero', over);
  };
  const queue = () => { if (!frame && !off && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(check); };
  const stop = () => {
    if (off) return;
    off = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('scroll', queue, true); window.removeEventListener('resize', queue); document.removeEventListener('gymdex:sheet', queue);
    if (toastHeroOff === stop) { toastHeroOff = null; toastHeroCheck = null; }
  };
  window.addEventListener('scroll', queue, { capture: true, passive: true });
  window.addEventListener('resize', queue, { passive: true });
  document.addEventListener('gymdex:sheet', queue);
  toastHeroOff = stop; toastHeroCheck = queue;
  check();
  return stop;
}
// Router für Bestätigungen (setToastRouter): bei sichtbarer Pausen-Pille landen kurze Bestätigungen IN der Pille statt als zweite schwebende Ebene darüber
let toastRouter = null;
/**
 * setToastRouter(fn) – fn(msg) → { dismiss } | null, msg = { title, sub, kind: 'saved'|'accent', icon, onUndo, ms } (Form von restTimer.confirm; app.js registriert
 * confirm mit now: true). toast() fragt ihn zuerst, sobald die Meldung JETZT erschiene (nicht, solange sie auf ein Sheet wartet), und nur für Bestätigungen:
 * „Rückgängig“-Toasts und Toasts mit Eyebrow/Unterzeile ohne Aktion. Reine Hinweis-/Fehlertexte und Toasts mit anderer Aktion („Neu starten“) bleiben Toasts;
 * toast({ route: false }) schaltet das Routing ab, route: true erzwingt den Versuch. Abbildung: title = erster Teil der Eyebrow („Gelöscht“) bzw. des Texts vor „ · “,
 * sub = Text · Unterzeile (Kontext wie Maschinen-/Mahlzeitname entfällt – die Pille ist schmal), Rekord/Abzeichen → kind 'accent'. null → normaler Toast.
 * Sätze stehen in der Pille kompakt (format.fmtSet): toast({ pillText }) ersetzt den Text für die Pille, ohne pillText kürzt format.compactSets die
 * Langform („Geändert · 70 kg × 8“ → Titel „Geändert“, Unterzeile „70 × 8“). Rückgabe: der vorige Router.
 */
export function setToastRouter(fn) { const prev = toastRouter; toastRouter = typeof fn === 'function' ? fn : null; return prev; }
// Leerraum glätten, geschützte Leerzeichen (U+00A0 vor „…“, U+202F im Satz „70 × 8“) bleiben – die Pille zeigt dieselbe Schreibweise wie ihre eigene Zeile.
// Knoten mit data-pill (amountSheet.fitSub: die kurze Pillen-Fassung, auch nachdem der Toast die lange gemessen hat) geben diese Fassung statt textContent;
// Knoten-Listen (subValue, [Text, Knoten]) werden zusammengesetzt wie el() sie anhängt.
const plainRaw = (x) => (x === null || x === undefined || x === false || x === true ? '' : Array.isArray(x) ? x.map(plainRaw).join('')
  : typeof x === 'object' ? String((x.dataset && typeof x.dataset.pill === 'string' ? x.dataset.pill : x.textContent) || '') : String(x));
const plainText = (x) => plainRaw(x).replace(/[ \t\r\n\f\v]+/g, ' ').trim();
/** Sichtbaren Toast sofort ausblenden (ein neuer Toast oder eine Bestätigung in der Pille ersetzt ihn) */
function hideToasts() {
  const host = document.getElementById('toast');
  clearTimeout(toastTimer);
  liveToast = null;
  if (toastHeroOff) toastHeroOff();
  if (!host) return;
  for (const t of host.querySelectorAll('.toast')) {
    t.inert = true; t.classList.remove('in');
    setTimeout(() => { t.remove(); if (!host.childElementCount && toastWatchOff) { toastWatchOff(); toastWatchOff = null; } }, 200);   // wie dismiss() im Toast
  }
}
function routeToast(o, kind, badgeText) {
  if (!toastRouter || o.route === false) return null;
  const undo = o.actionLabel === 'Rückgängig' && typeof o.onAction === 'function';
  if (o.actionLabel && !undo) return null;   // andere Aktion passt nicht in die Pille (dort steht immer „Rückgängig“)
  if (!undo && !(o.eyebrow || o.sub || kind === 'record' || badgeText) && o.route !== true) return null;   // Hinweis/Fehler bleibt Toast
  const eyebrow = plainText(o.eyebrow), sub = compactSets(plainText(o.sub));
  const text = o.pillText !== undefined && o.pillText !== null ? plainText(o.pillText) : compactSets(plainText(o.text));   // Pille = Satz kompakt (fmtSet)
  let title = text, rest = [sub];
  if (eyebrow) { title = eyebrow.split(' · ')[0]; rest = [text, sub]; }
  else if (!sub && text.includes(' · ')) { const p = text.split(' · '); title = p.shift(); rest = [p.join(' · ')]; }
  if (badgeText) rest.push(badgeText);
  const accent = kind === 'record' || !!badgeText;
  let h = null;
  try {
    h = toastRouter({
      title, sub: rest.filter(Boolean).join(' · ') || null, kind: accent ? 'accent' : 'saved', icon: kind === 'record' ? 'trophy' : badgeText ? 'arrowUp' : 'check',
      onUndo: undo ? o.onAction : null, ms: o.ms || TOAST_MS_BY_KIND[kind] || (o.actionLabel ? TOAST_MS : TOAST_MS_PLAIN),
    });
  } catch (e) { console.warn('[ui] Toast-Router', e); h = null; }
  if (!h) return null;
  hideToasts();
  return { dismiss: () => { try { if (h.dismiss) h.dismiss(); } catch { /* egal */ } } };
}
/**
 * toast('Text') oder toast({ text, actionLabel: 'Rückgängig', onAction, ms, kind, eyebrow, sub, className, afterSheet, route, pillText }). Ein Toast ersetzt den vorigen.
 * Bestätigungen gehen bei sichtbarer Pausen-Pille in die Pille (setToastRouter; route: false verhindert das). pillText: Text für die Pille in Kompaktform
 * (text „Geändert · 70 kg × 8 · auf Mi“, pillText „Geändert · 70 × 8 · auf Mi“) – ohne Angabe kürzt format.compactSets die Langform selbst.
 * kind 'record' → .toast.toast-record (Limette): span.toast-eyebrow.label („REKORD · BRUSTPRESSE“) · span.toast-text („85 kg × 6“) ·
 * span.toast-sub.caption („+2,5 kg · e1RM 104 kg“, optional) · rechts button.toast-action. eyebrow/sub gehen auch ohne kind (Raster .toast-rich:
 * Eyebrow klein, Hauptzeile 17/800, Sub einzeilig) – für „GESPEICHERT · 65 kg × 8 · Maschinenname“ statt eines Satzes.
 * Dauer: ms, sonst 5 s mit Aktion, 3 s ohne. afterSheet: true → bei offenem Sheet erst nach dessen Schließen zeigen (nur der letzte wartet, verfällt nach 10 s);
 * ohne Angabe gilt das automatisch, solange der Fuß-Primärknopf eines offenen Sheets morpht (ein Erfolgsmoment, nicht zwei) – und für kind 'record'
 * bei JEDEM offenen Sheet: im Sheet tragen Fuß-Morph und neuer Chip den Rekord, die Karte erscheint beim Schließen nur, solange sie frisch ist (≤ ihre Dauer).
 * Stapel: die Höhe des sichtbaren Toasts steht als --toast-h am <html> (Boden-Verlauf deckt bis zu seiner Oberkante); im Scanner steht er über der Leiste.
 * Über einer Negativ-Kachel (Hero) trägt er .on-hero – Gegen-Fläche der Seite statt Weiß auf Weiß bzw. Schwarz auf Schwarz (watchToastHero, auch beim Scrollen).
 * Beim Ausblenden ist der Toast sofort inert (Aktion nicht doppelt auslösbar).
 * badge: 'Level 4 erreicht' oder { text, icon } → vierte Zeile span.toast-badge (Limette-Ring 18 px, Standard-Icon arrowUp, + Versal-Label), z. B. Rekord UND
 * Level-Aufstieg in einer Karte. className wird angehängt. Rückgabe: { dismiss }
 */
export function toast(textOrOpts, opts = {}) {
  const o = typeof textOrOpts === 'string' ? { text: textOrOpts, ...opts } : (textOrOpts || {});
  const kind = o.kind ? String(o.kind) : '';
  const badgeText = o.badge ? String(typeof o.badge === 'object' ? o.badge.text || '' : o.badge) : '';
  const badgeIcon = o.badge && typeof o.badge === 'object' && o.badge.icon ? o.badge.icon : 'arrowUp';
  const rich = !!(o.eyebrow || o.sub || badgeText);
  const wait = o.afterSheet !== undefined && o.afterSheet !== null ? !!o.afterSheet : (Date.now() < footerMorphUntil || (kind === 'record' && sheetStack.length > 0));
  if (wait && sheetStack.length > 0) {
    const p = { o, ts: Date.now() }; pendingToast = p;
    return { dismiss: () => { if (pendingToast === p) pendingToast = null; } };
  }
  const routed = routeToast(o, kind, badgeText);
  if (routed) return routed;
  let host = document.getElementById('toast');
  if (!host) { host = el('div', { id: 'toast', class: 'toast-host' }); layerEl().append(host); }
  clear(host);
  watchScanBottom(host);
  const t = el('div', { class: 'toast' + (kind ? ' toast-' + kind : '') + (rich ? ' toast-rich' : '') + (badgeText ? ' has-badge' : '') + (o.className ? ' ' + o.className : ''), role: 'status' },
    o.eyebrow ? el('span', { class: 'toast-eyebrow label' }, o.eyebrow) : null,
    el('span', { class: 'toast-text' }, o.text || ''),
    o.sub ? el('span', { class: 'toast-sub caption' }, o.sub) : null,
    badgeText ? el('span', { class: 'toast-badge' }, iconRing(badgeIcon, { size: 18, iconSize: 12, kind: 'accent' }), el('span', { class: 'label' }, badgeText)) : null);
  let gone = false;
  let stopHero = () => {};
  const dismiss = () => {
    if (gone) return; gone = true;
    stopHero();
    if (liveToast && liveToast.t === t) liveToast = null;
    t.inert = true; t.classList.remove('in');   // sofort nicht mehr tippbar (kein zweites Rückgängig während der 200-ms-Ausblendung)
    setTimeout(() => { t.remove(); if (!host.childElementCount && toastWatchOff) { toastWatchOff(); toastWatchOff = null; } }, 200);
  };
  if (o.actionLabel) t.append(el('button', { class: 'toast-action', type: 'button', onClick: () => { if (gone) return; try { o.onAction && o.onAction(); } finally { clearTimeout(toastTimer); dismiss(); } } }, o.actionLabel));
  host.append(t);
  if (t.offsetHeight > 0) document.documentElement.style.setProperty('--toast-h', t.offsetHeight + 'px');   // Boden-Verlauf deckt bis zur Oberkante (app.css)
  stopHero = watchToastHero(t, host);   // über einer Negativ-Kachel → .on-hero (vor dem Einblenden gesetzt, danach beim Scrollen)
  requestAnimationFrame(() => t.classList.add('in'));
  clearTimeout(toastTimer);
  const ms = o.ms || TOAST_MS_BY_KIND[kind] || (o.actionLabel ? TOAST_MS : TOAST_MS_PLAIN);
  toastTimer = setTimeout(dismiss, ms);
  liveToast = { t, o, kind, badgeText, rich, shownAt: Date.now(), ms, dismiss };
  return { dismiss };
}
/**
 * Routenwechsel (app.js registriert es nach der Pausen-Pille bei router.onChange): eine STEHENDE Bestätigung („Rückgängig“, Rekord, Eyebrow/Unterzeile)
 * wandert mit ihrer Restzeit in die Pausen-Pille, sobald die neue Ansicht die Pille zeigt (derselbe Weg wie toast() → setToastRouter; „Rückgängig“ bleibt) –
 * nie Toast und Pille mit demselben Satz übereinander (Scanner → Heute/Dex). Ein reiner Hinweis ohne Aktion in Standarddauer, der schon ≥ 1 s stand, gehört zur
 * alten Ansicht und blendet aus; frische Hinweise (eben vor dem Wechsel ausgelöst), verlängerte (ms > 3 s, z. B. Speicherfehler) und Toasts mit anderer Aktion
 * („Neu starten“) bleiben. Ein bleibender Toast richtet sich im Scanner an dessen Leiste aus.
 */
export function toastRouteChanged() {
  const lt = liveToast;
  if (!lt || !lt.t.isConnected) return;
  const age = Date.now() - lt.shownAt, left = lt.ms - age;
  if (left < 800) return;   // läuft ohnehin gleich aus
  if (routeToast({ ...lt.o, ms: left }, lt.kind, lt.badgeText)) return;   // routeToast blendet den Toast selbst aus (hideToasts)
  if (!lt.o.actionLabel && !lt.rich && lt.kind !== 'record' && (Number(lt.o.ms) || 0) <= TOAST_MS_PLAIN && age >= 1000) { clearTimeout(toastTimer); lt.dismiss(); return; }
  const host = document.getElementById('toast');
  if (host && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => { if (liveToast === lt) { watchScanBottom(host); if (toastHeroCheck) toastHeroCheck(); } }));   // nach dem Rendern der neuen Ansicht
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
    let offEscape = () => {};
    let done = false;
    const finish = (result) => { if (done) return; done = true; offEscape(); pad.remove(); cover.remove(); host.classList.remove('has-numpad'); resolve(result); }; // Escape = Abbrechen (null), Sheet bleibt offen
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
    offEscape = pushEscape(() => { const live = pad.isConnected; finish(null); return live; }); // Sheet darunter schon zu → nur aufräumen, Taste geht weiter
    render();
  });
}

// ---------- Stepper ----------
const STEPPER_NBSP = String.fromCharCode(0xa0);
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
 * stepOptions z. B. [1, 2.5, 5] → tippbares Schritt-Tag „± 2,5“ neben der Einheit (div.stepper-foot = Einheit + button.stepper-step).
 * fixed: feste Nachkommastellen („82,0“ statt „82“, fmtNumFixed). unitInline: Einheit direkt an der Zahl IN der Zahl-Taste (span.stepper-value-num +
 * span.stepper-unit, „81,1 kg“) statt als Versal-Zeile darunter; zeroLabel steht dann als Zeile darunter. head: title als Eyebrow über der Zahl (.stepper-head).
 * size: 'sm' 24 · 'md' 34 · 'lg' 40 (Kachelzahl) · 'xl' 60 wie der Gewicht-Hero (.stepper-xl – die EINE Zahl eines fast leeren Sheets: Gewicht eintragen,
 * Menge; ≤ 360 px 44/40 über --fs-value-xl, Einheit 24 → 20).
 * Rückgabe: { el, get(), set(v,{silent}), setStep(s), getStep(), setDisabled(b) }
 */
export function stepper({ value = 0, step = 1, min = 0, max = 999, decimals = 1, unit = '', zeroLabel = null, stepOptions = null, onChange = null, onStepChange = null, size = 'lg', disabled = false, title = '', fixed = false, unitInline = false, head = false } = {}) {
  let v = Number(value) || 0; let st = step; let dis = disabled;
  const valueBtn = el('button', { class: 'stepper-value tnum', type: 'button' });
  const numEl = unitInline ? el('span', { class: 'stepper-value-num' }) : null;
  const inlineUnit = unitInline ? el('span', { class: 'stepper-unit' }) : null;
  if (unitInline) valueBtn.append(numEl, inlineUnit);
  const unitEl = el('div', { class: 'stepper-unit' });
  const stepEl = stepOptions ? el('button', { class: 'stepper-step tnum', type: 'button', onClick: () => { const i = stepOptions.indexOf(st); st = stepOptions[(i + 1) % stepOptions.length]; render(); onStepChange && onStepChange(st); } }) : null;
  const glyph = { size: size === 'sm' ? 18 : 20 }; // kräftige 20-px-Glyphe im 44-px-Kreis; Strich 2.25 setzt icon() für Aktions-Glyphen selbst
  const minus = el('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'weniger' }, icon('minus', glyph));
  const plus = el('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'mehr' }, icon('plus', glyph));
  const foot = stepEl ? el('div', { class: 'stepper-foot' }, unitEl, stepEl) : unitEl;
  const headEl = head && title ? el('div', { class: 'stepper-head' }, title) : null;
  const root = el('div', { class: `stepper stepper-${size}${unitInline ? ' unit-inline' : ''}` }, minus, el('div', { class: 'stepper-mid' }, headEl, valueBtn, foot), plus);
  const fmtStep = (s) => fmtNum(s, Number.isInteger(s) ? 0 : 1);
  const fmtValue = (x) => (fixed ? fmtNumFixed(x, decimals) : fmtNum(x, decimals));
  function render() {
    const txt = dis && v === null ? '–' : fmtValue(v);
    const zero = v === 0 && !!zeroLabel;
    if (unitInline) {
      numEl.textContent = txt;
      inlineUnit.textContent = zero ? '' : unit; inlineUnit.hidden = !inlineUnit.textContent;
      valueBtn.setAttribute('aria-label', inlineUnit.textContent ? `${txt} ${inlineUnit.textContent}` : txt);
      unitEl.textContent = zero ? zeroLabel : STEPPER_NBSP; unitEl.hidden = !zeroLabel;   // zeroLabel-Zeile behält ihre Höhe (kein Springen bei 0)
    } else {
      valueBtn.textContent = txt;
      unitEl.textContent = zero ? zeroLabel : unit;
    }
    if (stepEl) { stepEl.textContent = `± ${fmtStep(st)}`; stepEl.setAttribute('aria-label', `Schrittweite ± ${fmtStep(st)}${unit ? ' ' + unit : ''}, Tippen wechselt`); }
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
/**
 * Wert-Kacheln um ui.stepper (Satz-Sheet, „Satz ändern“; Referenz 2) – ersetzt die Kopien .sset-* (setSheet) und .dex-edit-* (dexDetail).
 * Je Kachel drei Zeilen (app.css): Kopf = Eyebrow-Titel + Schritt-Tag „± 2,5“ (aus der Einheitenzeile des Steppers umgehängt) · die Zahl über die volle
 * Kachelbreite · − und + als zwei Kapseln darunter; die Einheit steht nur im Titel. EINE Zahlgröße für jede Maschine (--fs-value 52, ≤ 360 px 40, auch bei 320 px –
 * die Zahl ist das Bild des Sheets): die Knöpfe nehmen der Zahl keinen Platz mehr. .is-long (eine Kachel ≥ longAt Zeichen, Gewicht „67,5“ → 4) und .is-xlong (ab xlongAt: „102,5“ → 5, Wdh. „100“ → 3) setzt sync weiter als
 * Zustandsklassen (Aufrufer dürfen sie lesen), sie verkleinern aber nichts mehr. items: [{ stepper, title: String | (wert) => String, longAt, xlongAt }] ·
 * stack: true → übereinander.
 * Beobachtet die Zahlen (MutationObserver), weil stepper sie auch still neu schreibt (Erkennung, Vorschlag, Ziffernblock): Titel (0 kg → „Körpergewicht“) und
 * Größe bleiben von selbst aktuell. DOM: .stepper-tiles[.stack|.is-long|.is-xlong] > .stepper-tile[role=group] > .stepper-tile-head (.stepper-tile-title.eyebrow
 * + .stepper-step) + .stepper. Rückgabe: { el, tiles, sync, destroy } (destroy trennt die Beobachter).
 */
export function stepperTiles(items, { stack = false, className = '' } = {}) {
  const box = el('div', { class: 'stepper-tiles' + (stack ? ' stack' : '') + (className ? ' ' + className : '') });
  const parts = (items || []).filter((it) => it && it.stepper && it.stepper.el).map((it) => {
    const title = el('span', { class: 'eyebrow stepper-tile-title' });
    const head = el('div', { class: 'stepper-tile-head' }, title);
    const stepTag = it.stepper.el.querySelector('.stepper-step');
    if (stepTag) head.append(stepTag);
    const tile = el('div', { class: 'stepper-tile', role: 'group' }, head, it.stepper.el);
    return { it, title, tile, valueEl: it.stepper.el.querySelector('.stepper-value') };
  });
  const sync = () => {
    let long = false, xlong = false;
    for (const p of parts) {
      const t = String((typeof p.it.title === 'function' ? p.it.title(p.it.stepper.get()) : p.it.title) || '');
      if (p.title.textContent !== t) { p.title.textContent = t; p.tile.setAttribute('aria-label', t); }
      const n = p.valueEl ? p.valueEl.textContent.trim().length : 0;
      if (n >= (Number(p.it.xlongAt) || Infinity)) xlong = true;
      else if (n >= (Number(p.it.longAt) || Infinity)) long = true;
    }
    box.classList.toggle('is-xlong', xlong);
    box.classList.toggle('is-long', long && !xlong);
  };
  const observers = typeof MutationObserver === 'function'
    ? parts.filter((p) => p.valueEl).map((p) => { const o = new MutationObserver(sync); o.observe(p.valueEl, { childList: true, characterData: true, subtree: true }); return o; })
    : [];
  box.append(...parts.map((p) => p.tile));
  sync();
  return { el: box, tiles: parts.map((p) => p.tile), sync, destroy: () => observers.forEach((o) => o.disconnect()) };
}

// ---------- Chips / Segmented ----------
/**
 * items: [{id, label, sub?, icon?}]. single: onChange(id, prevId) – auch wenn id === prevId (Abwahl entscheidet der Aufrufer).
 * multi: onChange(ids[], toggledId). fit: Umbruch-Reihe für Karten (.chips-wrap.chips-fit: Chips füllen jede Zeile, kein Rand-Überlauf; schlägt scroll).
 * Rückgabe: { el, get(), set(v), button(id) }
 */
export function chips({ items, value = null, onChange = null, multi = false, scroll = true, accent = false, fit = false, className = '' } = {}) {
  let val = multi ? new Set(value || []) : value;
  const root = el('div', { class: `chips ${fit ? 'chips-wrap chips-fit' : scroll ? 'chips-scroll' : 'chips-wrap'}${accent ? ' chips-accent' : ''}${className ? ' ' + className : ''}` });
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
  // Scroll-Reihe: der gewählte Chip steht nach dem Einhängen und nach set() sichtbar da (mittig gerollt) – nur, wenn er nicht schon ganz zu sehen ist
  // (Masken-Ränder 12/24 px, app.css .chips-scroll); kein scrollIntoView (das rollte auch Seite oder Sheet senkrecht)
  function reveal() {
    if (multi || fit || !scroll || val === null || val === undefined || !root.isConnected) return;
    const b = btns.get(val);
    if (!b || root.scrollWidth <= root.clientWidth + 1) return;
    const rr = root.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (rb.left >= rr.left + 12 && rb.right <= rr.right - 24) return;
    root.scrollLeft = Math.max(0, root.scrollLeft + (rb.left - rr.left) - (root.clientWidth - rb.width) / 2);
  }
  render();
  if (scroll && !fit && !multi && typeof requestAnimationFrame === 'function') {
    let tries = 0;
    const first = () => { if (root.isConnected) reveal(); else if (++tries < 5) requestAnimationFrame(first); };
    requestAnimationFrame(first);
  }
  return { el: root, get: () => (multi ? Array.from(val) : val), set(v) { val = multi ? new Set(v || []) : v; render(); reveal(); }, button: (id) => btns.get(id) };
}
/**
 * iOS-artiger Umschalter. items: [{id,label}]. Rückgabe: { el, get(), set(v), setDisabled(idOrIndex, on = true) } –
 * setDisabled(true/false) sperrt alle Segmente, setDisabled(id | Index, on) ein einzelnes (gesperrt = Deckung .4, nicht wählbar).
 */
export function segmented({ items, value = null, onChange = null, className = '' } = {}) {
  let val = value;
  const btns = new Map();
  const root = el('div', { class: 'segmented' + (className ? ' ' + className : ''), role: 'tablist' });
  for (const it of items) {
    const b = el('button', { class: 'segment', type: 'button', role: 'tab', onClick: () => { if (val === it.id) return; val = it.id; render(); onChange && onChange(val); } }, it.label);
    btns.set(it.id, b); root.append(b);
  }
  function render() { for (const [id, b] of btns) b.setAttribute('aria-selected', String(val === id)); }
  function setDisabled(idOrIndex, on = true) {
    if (typeof idOrIndex === 'boolean') { for (const b of btns.values()) b.disabled = idOrIndex; return; }
    const b = btns.get(idOrIndex) || (Number.isInteger(idOrIndex) ? Array.from(btns.values())[idOrIndex] : null);
    if (b) b.disabled = !!on;
  }
  render();
  return { el: root, get: () => val, set(v) { val = v; render(); }, setDisabled };
}

// ---------- Anzeigen ----------
/**
 * Zielbalken: Beschriftung links, „ist / ziel unit“ rechts; Füllung Türkis. Zustand nach EINER Regel (stats.goalState): state 'open' | 'reached' | 'over'
 * oder kind ('kcal' | 'protein' | 'carbs' | 'fat') → goalState(value, goal, kind). 'reached' → .goalbar.reached (Limette + ✓), 'over' → .goalbar.over (voller
 * Balken in --muted-strong, kein ✓, darunter „+90 kcal über“ in --muted-strong). Ohne state/kind wie bisher: accentWhenReached → Limette + ✓ ab 100 %,
 * „+x unit über“ sobald value > goal. pill → .goalbar.has-pill mit .goalbar-pill (Ist-Wert) am Füllende; Position über --pct. Ohne label entfällt die Zeile.
 */
export function goalBar({ label: lbl = null, value = 0, goal = 0, unit = 'g', decimals = 0, accentWhenReached = false, small = false, pill = false, state = null, kind = null } = {}) {
  const st = state === 'open' || state === 'reached' || state === 'over' ? state : kind ? goalState(value, goal, kind) : null;
  const reached = st ? st === 'reached' : goal > 0 && value >= goal && accentWhenReached;
  const isOver = st === 'over';
  const frac = isOver ? 1 : goal > 0 ? Math.min(1, value / goal) : 0;
  const over = goal > 0 && value > goal && (st ? isOver : true) ? value - goal : 0;
  const pct = (frac * 100).toFixed(1) + '%';
  const showRow = !(pill && !lbl);
  return el('div', {
    class: 'goalbar' + (reached ? ' reached' : '') + (isOver ? ' over' : '') + (small ? ' small' : '') + (pill ? ' has-pill' : ''), style: { '--pct': pct },
    role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(goal), 'aria-valuenow': String(value), 'aria-label': lbl ? String(lbl) : null,
  },
    showRow ? el('div', { class: 'goalbar-row' },
      el('span', { class: 'goalbar-label' }, lbl),
      el('span', { class: 'goalbar-nums tnum' }, `${fmtNum(value, decimals)} / ${fmtNum(goal, decimals)} ${unit}`, reached ? el('span', { class: 'goalbar-check' }, ' ✓') : null)) : null,
    pill ? el('span', { class: 'goalbar-pill tnum', style: { '--pct': pct } }, fmtNum(value, decimals) + (unit ? ' ' + unit : '')) : null,
    el('div', { class: 'goalbar-track' }, el('div', { class: 'goalbar-fill', style: { width: pct } })),
    over ? el('div', { class: 'goalbar-over caption' }, fmtOver(over, unit, decimals)) : null);
}
// Breite einer Kachelzahl in em (Systemschrift 900, −0,045 em): Ziffer/Buchstabe ≈ 0,58 · Punkt/Komma/Doppelpunkt/Leerraum ≈ 0,25 · Strich ≈ 0,5;
// Einheit (0,425 em, 700) je Zeichen ≈ 0,26 + Abstand (.stat-unit 0,25 em ≈ 0,11 em der Zahl). Über 3,25 em („2.400 kcal“, „1.240 min“) passt die Zahl
// zweispaltig bei 375 px nicht in 40 px. Die Schätzung ist nur der STARTWERT fürs erste Bild: nach dem Layout misst fitTiles die echte Zahlbreite
// (scrollWidth > clientWidth + 1) und setzt .is-long neu – „101,1 kg“ (3,2 em) bleibt so in voller Größe, statt die ganze Reihe auf 34 px zu ziehen.
const TILE_NARROW = new Set(['.', ',', ':', ';', ' ', String.fromCharCode(0xa0), String.fromCharCode(0x202f), String.fromCharCode(0x2009)]);
const TILE_DASH = new Set(['-', '–', '—', '−']);
const TILE_LONG_EM = 3.25;
const tileText = (v) => (v === null || v === undefined || v === false ? '' : typeof v === 'object' ? String(v.textContent || '') : String(v));
function tileValueEm(value, unit) {
  let em = 0;
  for (const ch of tileText(value)) em += TILE_NARROW.has(ch) ? 0.25 : TILE_DASH.has(ch) ? 0.5 : 0.58;
  const u = tileText(unit);
  return u ? em + 0.11 + u.length * 0.26 : em;
}
// Messung nach dem Layout (nur Kacheln mit data-fit="auto", also long: null): je Gruppe – zweispaltige .stat-grid (app.css verkleinert die GANZE Reihe,
// sobald eine Kachel .is-long trägt) bzw. die einzelne Kachel – erst alle automatischen Kacheln ohne .is-long, dann die Zahlbreite gelesen und gesetzt;
// alles im selben Frame vor dem Zeichnen (kein Flackern). Erzwungene Kacheln (long: true/false) bleiben; eine erzwungen lange Kachel macht die Reihe ohnehin
// klein. Dreispaltige Raster (.grid-3) bemessen ihre Views selbst. Noch nicht eingehängt bzw. ohne Breite (display: none) → bis zu 10 Frames später erneut,
// sonst bleibt die Schätzung. Neu gemessen wird nach dem Hochzählen (countTo) und bei Größenwechsel des Fensters (Drehen).
const tileFitQueue = new Set();
const tileFitTries = new WeakMap();
let tileFitFrame = 0;
let tileFitResize = false;
function queueTileFit(tile) {
  if (!tile || typeof requestAnimationFrame !== 'function') return;
  tileFitQueue.add(tile);
  if (!tileFitFrame) tileFitFrame = requestAnimationFrame(runTileFit);
  if (!tileFitResize && typeof window !== 'undefined' && window.addEventListener) {
    tileFitResize = true;
    let frame = 0;
    window.addEventListener('resize', () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; for (const t of document.querySelectorAll('.stat-tile[data-fit="auto"]')) { tileFitTries.delete(t); queueTileFit(t); } });
    });
  }
}
const tileFitGroup = (tile) => {
  const p = tile.parentElement;
  return p && p.classList.contains('stat-grid') ? p : tile;
};
function fitTileGroup(group) {
  if (group.classList.contains('grid-3')) return true;
  const tiles = group.classList.contains('stat-tile') ? [group] : Array.from(group.children).filter((c) => c.classList.contains('stat-tile'));
  const auto = tiles.filter((t) => t.getAttribute('data-fit') === 'auto');
  if (!auto.length || tiles.some((t) => t.getAttribute('data-fit') !== 'auto' && t.classList.contains('is-long'))) return true;
  const before = auto.map((t) => t.classList.contains('is-long'));
  for (const t of auto) t.classList.remove('is-long');
  let ok = true;
  const long = auto.map((t) => {
    const v = Array.from(t.children).find((c) => c.classList.contains('stat-value'));
    if (!v || !(v.clientWidth > 0)) { ok = false; return false; }
    return v.scrollWidth > v.clientWidth + 1;
  });
  auto.forEach((t, i) => t.classList.toggle('is-long', ok ? long[i] : before[i]));
  return ok;
}
function runTileFit() {
  tileFitFrame = 0;
  const items = Array.from(tileFitQueue);
  tileFitQueue.clear();
  const groups = new Set();
  const later = [];
  for (const t of items) { if (t.isConnected) groups.add(tileFitGroup(t)); else later.push(t); }
  for (const g of groups) {
    if (fitTileGroup(g)) continue;
    later.push(...(g.classList.contains('stat-tile') ? [g] : Array.from(g.children).filter((c) => c.getAttribute && c.getAttribute('data-fit') === 'auto')));
  }
  for (const t of later) {
    const n = (tileFitTries.get(t) || 0) + 1;
    if (n > 10) continue;
    tileFitTries.set(t, n);
    tileFitQueue.add(t);
  }
  if (tileFitQueue.size && !tileFitFrame) tileFitFrame = requestAnimationFrame(runTileFit);
}
/**
 * Stat-Kachel. onClick → <button>, sonst <div>. unit → span.stat-unit hinter dem Wert · icon → .stat-icon oben rechts ·
 * progress (0..1) → .stat-bar (Türkis) · hero → Negativ-Kachel (.stat-tile.hero) · reached → .stat-tile.reached ·
 * state ('open' | 'reached' | 'over', stats.goalState) schlägt reached: 'over' → .stat-tile.over (voller Balken und Unterzeile in --muted-strong, kein ✓) ·
 * sub = Text oder Knoten-Liste (ui.subValue/overSub: „+90 KCAL ÜBER“, Einheit versal mit der Zeile) · iconSize (22) = Größe von Glyphe bzw. Check-Ring oben rechts;
 * mit Icon oder Ring trägt die Kachel .has-mark (nur dann Platz rechts neben dem Label).
 * Erreicht = Limette EINMAL: mit Glyphe bleibt die Glyphe – mit oder ohne Balken – und wird --accent-text (.stat-icon.is-reached, poppt beim Erzeugen einmal
 * wie der Ring; der Balken ist dann Limette); kein ✓-Ring daneben oder an ihrer Stelle (der Pokal der REKORD-Kachel bleibt der Pokal). Nur eine Kachel ohne
 * Glyphe zeigt oben rechts den ✓-Ring (.stat-check).
 * long: null = automatisch → .stat-tile.is-long (data-fit="auto"): erstes Bild nach geschätzter Breite (Wert + Einheit > 3,25 em), danach gemessen (fitTiles);
 * die ganze Reihe (zweispaltige .stat-grid) wird dann eine Stufe kleiner (app.css). true/false erzwingt. Dreispaltige Raster (.grid-3) bemessen ihre Views selbst.
 */
export function statTile({ label: lbl, value, unit = null, sub = null, icon: ic = null, onClick = null, hero = false, reached = false, progress = null, className = '', long = null, iconSize = 22, state = null } = {}) {
  const st = state === 'open' || state === 'reached' || state === 'over' ? state : reached ? 'reached' : 'open';
  const isReached = st === 'reached', isOver = st === 'over';
  const hasBar = progress !== null && progress !== undefined && Number.isFinite(Number(progress));
  const frac = isOver ? 1 : hasBar ? clamp(Number(progress), 0, 1) : 0;
  const autoLong = long === null || long === undefined;
  const isLong = autoLong ? tileValueEm(value, unit) > TILE_LONG_EM : !!long;
  const ring = isReached && !ic;   // ✓-Ring nur ohne eigene Glyphe – sonst färbt sich die Glyphe (Limette-Tinte) und poppt
  const mark = ring ? iconRing('check', { size: iconSize, kind: 'accent', className: 'stat-check pop' }) : ic ? icon(ic, { size: iconSize, className: 'stat-icon' + (isReached ? ' is-reached pop' : '') }) : null;
  const tile = el(onClick ? 'button' : 'div', {
    class: 'stat-tile' + (onClick ? ' tappable' : '') + (hero ? ' hero' : '') + (isReached ? ' reached' : '') + (isOver ? ' over' : '') + (mark ? ' has-mark' : '') + (isLong ? ' is-long' : '') + (className ? ' ' + className : ''),
    type: onClick ? 'button' : null, onClick, 'data-fit': autoLong ? 'auto' : null,
  },
    el('div', { class: 'stat-label label' }, lbl),
    mark,
    el('div', { class: 'stat-value number-md tnum' }, value, unit ? el('span', { class: 'stat-unit' }, unit) : null),
    sub && !(Array.isArray(sub) && !sub.length) ? el('div', { class: 'stat-sub label' }, sub) : null,
    hasBar ? el('div', { class: 'stat-bar track', style: { '--progress': String(frac) } }, el('div', { class: 'fill' + (isReached ? ' accent' : isOver ? ' over' : ''), style: { width: (frac * 100).toFixed(1) + '%' } })) : null);
  if (autoLong) queueTileFit(tile);
  return tile;
}
/** Kacheln (oder alle .stat-tile[data-fit="auto"] unter root) nach dem nächsten Layout neu bemessen – für Views, die einen Kachelwert nachträglich ändern */
export function fitTiles(root = null) {
  if (typeof document === 'undefined') return;
  const r = root || document;
  const list = r.classList && r.classList.contains('stat-tile') ? [r] : Array.from(r.querySelectorAll('.stat-tile[data-fit="auto"]'));
  for (const t of list) { tileFitTries.delete(t); queueTileFit(t); }
}
/**
 * Wert mit Einheit für Versal-Unterzeilen (.stat-sub, .label, Kopf-Unterzeile) – EINE Einheiten-Regel (Referenz 2: „OF 2 130 KCAL“): klein steht eine Einheit
 * nur an der großen Zahl (.stat-unit); IN einer Versal-Zeile läuft sie versal und gesperrt wie die Zeile mit (span.sub-unit, kein Fall-Reset):
 * „VON 2.400 KCAL“, „355 KCAL ÜBRIG“, „+90 KCAL ÜBER“, „NOCH 3,1 KG“, „3,0 T JE TRAINING“, „−1,0 KG IN 30 TAGEN“. Bezugswerte, deren Einheit schon an der
 * großen Zahl steht, dürfen ohne Einheit bleiben („ZIEL 78,0“, „VORWOCHE 10,7“ – dafür reicht ein String). .no-caps bleibt Nutzertext vorbehalten.
 * subValue(num, unit, tail, { head }) → Knoten-Liste [head, num, span.sub-unit(unit), tail] mit Leerzeichen dazwischen (für statTile({ sub }), el(), append());
 * tail darf selbst Knoten enthalten (['je ', subUnit('kg')] → „2 G JE KG“).
 */
export function subValue(num, unit = '', tail = null, { head = null } = {}) {
  const out = [];
  if (head !== null && head !== undefined && head !== '') out.push(head, ' ');
  out.push(String(num));
  if (unit) out.push(' ', subUnit(unit));
  if (tail !== null && tail !== undefined && tail !== '') out.push(' ', tail);
  return out;
}
/** Einheit in einer Versal-Zeile: span.sub-unit – erbt Versalien und Sperrung der Zeile („KG“, „KCAL“, „T“); in Satzschreibung bleibt sie wie übergeben */
export const subUnit = (unit) => el('span', { class: 'sub-unit' }, unit);
/** Überschuss als Unterzeile in EINER Form: overSub(90, 'kcal') → „+90 KCAL ÜBER“ · overSub('44', 'g') (schon formatiert, z. B. fmtMacroNum) → „+44 G ÜBER“ */
export function overSub(n, unit = '', { digits = 0 } = {}) {
  const num = typeof n === 'string' ? n : fmtNum(Math.max(0, Number(n) || 0), digits);
  return subValue('+' + String(num).replace(/^\+/, ''), unit, 'über');
}
/**
 * Maschinenzeile eines Tages als Knoten (Heute-Hero, Tag-Sheet) aus stats.machineLine: „2 Sätze · bester 70 × 8“; mit Rekord steht das PR-Tag an der Stelle
 * von „bester“ direkt vor dem schwersten Rekord-Satz des Tages („2 Sätze · [PR] 172,5 × 8“) – der Rekord steht genau EINMAL in der Zeile (kein zweites
 * PR-Tag am Namen). Satz kompakt („172,5 × 8“, Zeile mit Satzzahl), long: true → „172,5 kg × 8“. g = dayByMachine-Gruppe oder ein machineLine-Ergebnis.
 * → Text (ohne Rekord) oder Knoten-Liste für listRow({ meta })
 */
export function machineMeta(g, { long = false } = {}) {
  const line = g && g.parts && typeof g.meta === 'string' ? g : machineLine(g, { long });
  const p = line.parts || {};
  if (!p.prValue) return line.meta;
  return [p.count, ' · ', el('span', { class: 'tag accent' }, 'PR'), ' ', p.prValue];
}
/**
 * Kopfzeile eines Tages als Knoten (Info-Zeile des Heute-Heros, Overline im Tag-Sheet) aus stats.dayMetaParts: „1.700 KG VOLUMEN“ – die Einheit läuft in
 * der Versal-Zeile mit (subValue → span.sub-unit), ohne Volumen Text („3 Sätze“), rowsShowVolume bei EINER Maschine „Training“. Ein Tagesvolumen hat überall
 * dieselbe Einheit (kg bis 9.999, ab 10 t in t – auch neben einer Wochenkachel in t: die Woche ist eine andere Größe). Text fürs aria-label: stats.dayMeta.
 * → Text oder Knoten-Liste (el()/overline()/append() nehmen beides)
 */
export function dayMeta(sum, { rowsShowVolume = false } = {}) {
  const p = dayMetaParts(sum, { rowsShowVolume });
  return p.text !== undefined ? p.text : subValue(p.value, p.unit, p.tail);
}
/** Quadratisches Bild (DataURL) oder Platzhalter mit Hantel. Radius ohne Angabe: 12 px (bis 55 px), sonst 16 px (--radius-xs/--radius-sm). */
export function thumb(src, { size = 40, radius = null, className = '' } = {}) {
  const rad = radius !== null && radius !== undefined ? radius : (size >= 56 ? 16 : 12);
  const style = { width: size + 'px', height: size + 'px', borderRadius: rad + 'px' };
  if (src) return el('img', { class: 'thumb' + (className ? ' ' + className : ''), src, alt: '', loading: 'lazy', decoding: 'async', style });
  return el('div', { class: 'thumb thumb-placeholder' + (className ? ' ' + className : ''), style }, icon('dumbbell', { size: Math.max(16, Math.round(size * 0.5)) }));
}
// Trennlinien-Einrückung der Zeilen mit führendem Bild (listRow → .row[data-indent="auto"]): nach dem Layout aus .row-text.offsetLeft und bei jedem
// Größenwechsel (Drehen, Breakpoints, die ein Thumb aus- oder einblenden – dann 0 = Linie über die volle Breite) für alle solchen Zeilen erneut.
// EIN Listener, je Frame gebündelt (wie die Kachel-Messung); nicht eingehängte oder versteckte Zeilen behalten ihren Wert.
let rowIndentResize = false;
function measureRowIndent(row) {
  const textEl = row.querySelector('.row-inner > .row-text');
  if (!textEl || !textEl.isConnected || textEl.offsetParent === null) return;
  row.style.setProperty('--row-indent', textEl.offsetLeft + 'px');
}
function watchRowIndents() {
  if (rowIndentResize || typeof window === 'undefined' || !window.addEventListener) return;
  rowIndentResize = true;
  let frame = 0;
  window.addEventListener('resize', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; for (const r of document.querySelectorAll('.row[data-indent="auto"]')) measureRowIndent(r); });
  });
}
/**
 * Listenzeile 56 px: thumb · Titel (+ tag) · meta · rechts Wert. onDelete → Wischen nach links löscht (ab 96 px) + Knopf „Löschen“.
 * Mit thumb beginnt die Trennlinie zur nächsten Zeile an der Textkante (--row-indent: sofort Thumb-Breite + 12 px, nach dem Layout und bei Größenwechsel
 * gemessen – .row[data-indent="auto"]).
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
  if (th && th.nodeType === 1) {
    // Trennlinie ab der Textkante: sofort aus der Inline-Breite (thumb/iconRing) + 12 px Abstand, nach dem Layout exakt (row-text.offsetLeft, z. B. 10 px
    // Abstand in .home-rows), bei Größenwechsel neu (watchRowIndents)
    const w0 = parseFloat((th.style && th.style.width) || '');
    if (w0 > 0) root.style.setProperty('--row-indent', (w0 + 12) + 'px');
    root.setAttribute('data-indent', 'auto');
    if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(() => measureRowIndent(root)); watchRowIndents(); }
  }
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
/** Leerzustand: Icon-Ring (Türkis) · Titel · Text · eine Primäraktion */
export function emptyState({ icon: ic = 'dumbbell', title, text = null, action = null, dashed = false } = {}) {
  return el('div', { class: 'empty' + (dashed ? ' dashed' : '') },
    ic ? iconRing(ic, { size: 56, kind: 'cta', className: 'empty-icon' }) : null,
    el('div', { class: 'empty-title' }, title),
    text ? el('div', { class: 'empty-text' }, text) : null,
    action ? button(action.label, { kind: action.kind || 'primary', icon: action.icon || null, onClick: action.onClick }) : null);
}
/** Einstellungs-/Listenzeile mit Beschriftung links und Wert/Steuerelement rechts. icon → iconRing links (.setting-icon). */
export function settingRow({ label, value = null, control = null, onClick = null, sub = null, icon: ic = null } = {}) {
  const keyAct = onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } } : null;
  return el('div', { class: 'setting-row' + (onClick ? ' tappable' : ''), onClick, role: onClick ? 'button' : null, tabindex: onClick ? '0' : null, onKeydown: keyAct },
    ic ? iconRing(ic, { size: 36, className: 'setting-icon' }) : null,
    el('div', { class: 'setting-text' }, el('div', { class: 'setting-label' }, label), sub ? el('div', { class: 'setting-sub' }, sub) : null),
    control || (value !== null ? el('div', { class: 'setting-value tnum' }, value, onClick ? icon('chevronRight', { size: 18, className: 'row-chev' }) : null) : null));
}
/** iOS-artiger Schalter */
export function toggle({ checked = false, onChange = null, label = '' } = {}) {
  const input = el('input', { type: 'checkbox', checked, 'aria-label': label, onChange: (e) => onChange && onChange(e.target.checked) });
  return el('label', { class: 'switch' }, input, el('span', { class: 'switch-track' }, el('span', { class: 'switch-knob' })));
}

// ---------- Redesign-Bausteine: Icon-Ring, Ring, Datumsleiste, Mikrofon, Hochzählen ----------
/** Runder Icon-Hintergrund span.icon-ring[.cta|.accent]: neutral = --surface-2/--muted, cta = Türkis, accent = Limette. Icon = size/2, der Haken 0,7 × size
 *  (18 → 13, 20 → 14, 22 → 15, 36 → 25 px – sein Pfad füllt nur 14 × 10 der 24er-Box, mit size/2 las er sich als Punkt). iconSize setzt die Größe fest. */
export function iconRing(name, { size = 36, kind = 'neutral', iconSize = null, stroke = 2, className = '' } = {}) {
  const isz = iconSize || Math.round(size * (name === 'check' ? 0.7 : 0.5));
  return el('span', { class: 'icon-ring' + (kind === 'cta' || kind === 'accent' ? ' ' + kind : '') + (className ? ' ' + className : ''), style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' },
    icon(name, { size: isz, stroke }));
}
/**
 * Fortschrittsring (SVG .ring): Track .ring-track (--surface-2), Füllung .ring-fill (Türkis; .reached/.level → Limette, .on-grad → weiß), Mitteltext .ring-text.
 * value/max → Füllung 0..100 %. Rückgabe: { el, set(value, max, text), setReached(bool) }
 */
export function ring({ value = 0, max = 1, size = 56, stroke = 6, text = null, reached = false, className = '', ariaLabel = null } = {}) {
  const c = size / 2, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'ring' + (reached ? ' reached' : '') + (className ? ' ' + className : ''), role: 'img' });
  const track = svgEl('circle', { class: 'ring-track', cx: c, cy: c, r, fill: 'none', 'stroke-width': stroke, stroke: 'var(--surface-2)' });
  const fill = svgEl('circle', { class: 'ring-fill', cx: c, cy: c, r, fill: 'none', 'stroke-width': stroke, stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-dasharray': circ.toFixed(2), transform: `rotate(-90 ${c} ${c})` });
  const txt = svgEl('text', { class: 'ring-text tnum', x: c, y: c, dy: '0.36em', 'text-anchor': 'middle', fill: 'currentColor' });
  svg.append(track, fill, txt);
  let cur = { value, max, text };
  function set(v = cur.value, m = cur.max, t = cur.text) {
    cur = { value: v, max: m, text: t };
    const frac = m > 0 ? clamp((Number(v) || 0) / m, 0, 1) : 0;
    fill.setAttribute('stroke-dashoffset', (circ * (1 - frac)).toFixed(2));
    txt.textContent = t === null || t === undefined ? '' : String(t);
    svg.setAttribute('aria-label', ariaLabel || (t !== null && t !== undefined && t !== '' ? String(t) : `${fmtNum(v, 0)} von ${fmtNum(m, 0)}`));
  }
  set(value, max, text);
  return { el: svg, set, setReached(on) { svg.classList.toggle('reached', !!on); } };
}
/**
 * Wochenleiste .datestrip: 7 Tage. days: [{ date, weekday, num, code, trained, today, future }].
 * trained → neutrale Tagesfläche, Trainingscode (oder •) in Limette-Tinte (900) statt der Zahl, today → Türkis-Außenring mit Lücke, future → Umriss mit
 * gedämpfter Schrift, deaktiviert (app.css); beim update() bekommt ein neu trainierter Tag einmal .pop –
 * die .pop bleibt ~700 ms (Animationsdauer) über direkt folgende update()-Aufrufe erhalten (ein Satz löst sets- und workoutDays-Events = mehrere Renderläufe aus).
 * onSelect(day) bei Tipp (nicht für Zukunft). Rückgabe: { el, update(days) }
 */
export function dateStrip({ days = [], onSelect = null } = {}) {
  const root = el('div', { class: 'datestrip', role: 'group', 'aria-label': 'Woche' });
  const POP_MS = 700;
  let trainedBefore = null;
  const popUntil = new Map();   // date → Zeitpunkt, bis zu dem der Tag „poppt“
  const dayBtn = (d, pop) => el('button', {
    class: 'datestrip-day' + (d.trained ? ' trained' : '') + (d.today ? ' today' : '') + (d.future ? ' future' : '') + (pop ? ' pop' : ''),
    type: 'button', disabled: !!d.future, dataset: d.date ? { date: d.date } : null, 'aria-current': d.today ? 'date' : null,
    'aria-label': `${d.weekday || ''} ${d.num !== undefined && d.num !== null ? d.num : ''}`.trim() + (d.trained ? ' · trainiert' : '') + (d.today ? ' · heute' : ''),
    onClick: onSelect && !d.future ? () => onSelect(d) : null,
  },
    el('span', { class: 'label datestrip-wd' }, d.weekday || ''),
    el('span', { class: 'datestrip-num tnum' }, d.trained ? (d.code || '•') : (d.num !== undefined && d.num !== null ? String(d.num) : '')));
  function update(list) {
    const ts = Date.now();
    const now = new Set((list || []).filter((d) => d.trained).map((d) => d.date));
    if (trainedBefore) for (const d of now) if (!trainedBefore.has(d)) popUntil.set(d, ts + POP_MS);
    trainedBefore = now;
    for (const [d, until] of popUntil) if (until <= ts || !now.has(d)) popUntil.delete(d);
    root.replaceChildren(...(list || []).map((d) => dayBtn(d, popUntil.has(d.date))));
  }
  update(days);
  return { el: root, update };
}
/**
 * Mikrofon-Knopf .mic-btn (nur UI, keine Aufnahme-Logik). state: 'idle' | 'listening' (Türkis + zwei .mic-pulse-Ringe) | 'off' (versteckt).
 * onToggle(state) beim Tippen – der Aufrufer setzt danach set('listening') / set('idle'). aria-pressed spiegelt listening. Rückgabe: { el, set(state), get() }
 */
export function micButton({ onToggle = null, label: lbl = 'Sprachnotiz' } = {}) {
  let state = 'idle';
  const btn = el('button', { class: 'mic-btn', type: 'button', 'aria-label': lbl, title: lbl, 'aria-pressed': 'false', onClick: () => onToggle && onToggle(state) }, icon('mic', { size: 22, stroke: 2 }));
  function set(s) {
    state = s === 'listening' || s === 'off' ? s : 'idle';
    const listening = state === 'listening';
    btn.classList.toggle('listening', listening);
    btn.setAttribute('aria-pressed', String(listening));
    btn.hidden = state === 'off';
    for (const p of Array.from(btn.children).filter((c) => c.classList.contains('mic-pulse'))) p.remove();
    if (listening) btn.append(el('span', { class: 'mic-pulse', 'aria-hidden': 'true' }), el('span', { class: 'mic-pulse', 'aria-hidden': 'true' }));
  }
  return { el: btn, set, get: () => state };
}
/**
 * Zahl hochzählen (ease-out über requestAnimationFrame). from: Startwert – ohne Angabe der zuletzt per countTo gesetzte Wert des Elements, sonst sofort to.
 * format(v) → Text (Standard fmtNum(v, 0)). Bei prefers-reduced-motion oder verstecktem Tab (document.hidden) sofort format(to).
 * Sicherung: iOS pausiert rAF im Hintergrund/als PWA beim App-Wechsel – nach ms + 50 ms steht der Zielwert in jedem Fall da (setTimeout-Wächter).
 * Rückgabe: cancel() (springt ans Ziel).
 */
const countRuns = new WeakMap();   // target → { raf, timer }
export function countTo(target, to, { from = null, ms = 400, format = (v) => fmtNum(v, 0) } = {}) {
  if (!target) return () => {};
  const end = Number(to) || 0;
  const prev = target.dataset && target.dataset.countValue !== undefined ? Number(target.dataset.countValue) : NaN;
  const start = from !== null && from !== undefined ? (Number(from) || 0) : (Number.isFinite(prev) ? prev : end);
  const stop = () => { const run = countRuns.get(target); if (!run) return false; if (run.raf) cancelAnimationFrame(run.raf); clearTimeout(run.timer); countRuns.delete(target); return true; };
  stop();
  const done = () => {
    target.textContent = format(end); if (target.dataset) target.dataset.countValue = String(end);
    const tile = target.closest ? target.closest('.stat-tile[data-fit="auto"]') : null;   // Kachelzahl: Endwert neu bemessen (statTile, .is-long)
    if (tile) queueTileFit(tile);
  };
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hidden = typeof document !== 'undefined' && document.hidden;
  if (reduce || hidden || !(ms > 0) || start === end || typeof requestAnimationFrame !== 'function') { done(); return () => {}; }
  const run = { raf: 0, timer: 0 };
  let t0 = null;
  const step = (now) => {
    if (countRuns.get(target) !== run) return;
    if (t0 === null) t0 = now;
    const t = Math.min(1, (now - t0) / ms); const e = 1 - Math.pow(1 - t, 3);
    if (t < 1) { target.textContent = format(start + (end - start) * e); run.raf = requestAnimationFrame(step); }
    else { stop(); done(); }
  };
  run.timer = setTimeout(() => { if (countRuns.get(target) === run) { stop(); done(); } }, ms + 50);
  countRuns.set(target, run);
  run.raf = requestAnimationFrame(step);
  return () => { if (countRuns.get(target) === run && stop()) done(); };
}

// ---------- Charts (SVG, ohne Bibliothek) ----------
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v); return n; }
// Verlaufsfläche: <linearGradient> je Chart (eindeutige id), Farbe aus CSS (.chart-grad-top/-bottom = --cta .38 → 0) – Fläche wie in der Vorschau statt flacher 16 %
let chartGradSeq = 0;
function areaGradient(svg) {
  const id = 'gdx-area-' + (++chartGradSeq);
  const grad = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svgEl('stop', { offset: 0, class: 'chart-grad-top', 'stop-color': 'currentColor', 'stop-opacity': 0.38 }), svgEl('stop', { offset: 1, class: 'chart-grad-bottom', 'stop-color': 'currentColor', 'stop-opacity': 0 }));
  const defs = svgEl('defs'); defs.append(grad); svg.append(defs);
  return `fill:url(#${id})`;
}
// Blase (Pille 22 px, Tinte-Kachel) für Marker/Tooltip: Breite aus der Zeichenzahl (11 px/700 ≈ 6,6 px je Zeichen, s. .chart-bubble-text)
const BUBBLE_H = 22;
const BUBBLE_TIP = 5;   // Zeiger (Dreieck) zwischen Körper und Punkt bzw. Säule – die Spitze sitzt immer genau über ihrem Wert
const bubbleWidth = (text) => Math.max(32, String(text).length * 6.6 + 16);
/** Knoten einer Blase: Körper rect.chart-bubble · Zeiger path.chart-bubble.chart-bubble-tip · Text text.chart-bubble-text */
function bubbleNodes(hidden = false) {
  const style = hidden ? 'display:none' : null;
  return {
    bg: svgEl('rect', { class: 'chart-bubble', rx: BUBBLE_H / 2, ry: BUBBLE_H / 2, height: BUBBLE_H, style }),
    tip: svgEl('path', { class: 'chart-bubble chart-bubble-tip', style }),
    text: svgEl('text', { class: 'chart-bubble-text', 'text-anchor': 'middle', style }),
  };
}
/**
 * Blase setzen: Spitze genau bei (cx, tipY); der Körper bleibt im SVG (0 … w) und rückt am Rand bündig an die Spitze (rechts endet er am Punkt),
 * statt zentriert geklemmt von seinem Wert wegzurutschen. above=false → Körper unter der Spitze (Zeiger nach oben). Rückgabe: Kasten des Körpers.
 */
function layoutBubble(b, text, cx, tipY, { w, above = true }) {
  const bw = bubbleWidth(text), r = BUBBLE_H / 2;
  let x = cx - bw / 2;
  if (x + bw > w) x = Math.min(w, cx + r + BUBBLE_TIP) - bw;   // rechter Rand: rechtsbündig, Zeiger am Ende der Geraden
  else if (x < 0) x = Math.max(0, cx - r - BUBBLE_TIP);       // linker Rand: linksbündig
  x = clamp(x, 0, Math.max(0, w - bw));
  const y = above ? tipY - BUBBLE_TIP - BUBBLE_H : tipY + BUBBLE_TIP;
  const base = above ? y + BUBBLE_H - 0.5 : y + 0.5;            // Basis knapp im Körper (keine Haarfuge)
  const lo = x + r, hi = Math.max(lo, x + bw - r - 2 * BUBBLE_TIP); // Basis nur im geraden Teil der Pille
  const b0 = clamp(cx - BUBBLE_TIP, lo, hi);
  b.text.textContent = text;
  b.bg.setAttribute('x', x.toFixed(1)); b.bg.setAttribute('y', y.toFixed(1)); b.bg.setAttribute('width', bw.toFixed(1));
  b.tip.setAttribute('d', `M${b0.toFixed(1)} ${base.toFixed(1)} L${(b0 + 2 * BUBBLE_TIP).toFixed(1)} ${base.toFixed(1)} L${cx.toFixed(1)} ${tipY.toFixed(1)} Z`);
  b.text.setAttribute('x', (x + bw / 2).toFixed(1)); b.text.setAttribute('y', (y + 15).toFixed(1));
  return { x, y, w: bw, h: BUBBLE_H };
}
// Überdeckt die Blase das rechtsbündige Ziel-Label (Ruhezustand; beim Antippen egal)? mode 'left' (Standard): Label an den linken Rand der Ziel-Linie
// (mit Kartenrand-Halo .chart-goal-label lesbar über Spuren); mode 'hide': Label ausblenden + data-goal-label="hidden" am <svg> – die View nennt das Ziel
// dann im Chart-Kopf (chartHead sub, z. B. „Ziel 4 Tage“). Rückgabe: true bei Kollision.
function dodgeGoalLabel(label, box, { padL, w, padR, mode = 'left', svg = null }) {
  if (!label || !box) return false;
  const y = Number(label.getAttribute('y')); const lw = String(label.textContent).length * 6.5;
  const hit = box.x < w - padR && box.x + box.w > w - padR - lw && box.y < y + 2 && box.y + box.h > y - 12;
  if (!hit) return false;
  if (mode === 'hide') { label.style.display = 'none'; if (svg) svg.setAttribute('data-goal-label', 'hidden'); }
  else { label.setAttribute('x', padL + 4); label.setAttribute('text-anchor', 'start'); }
  return true;
}
/**
 * Linienchart. points: [{x:number, y:number, label?:string}] (x aufsteigend, z. B. Index oder Zeitstempel).
 * secondary: zweite, gedämpfte Reihe (z. B. Rohwerte unter dem Schnitt). goal: gestrichelte Linie. highlight: Set/Array von Indizes → gefüllter Punkt.
 * area: Verlaufsfläche unter der Linie (<path class="chart-area is-grad">, Türkis .38 → 0). Weniger als 2 Punkte → Text emptyText.
 * overlays: [{ points: [{x, y}], className, endDot, area }] → je eine Zusatzlinie <path class="chart-overlay <className>"> ohne Punkte (z. B. 'chart-forecast' = Prognose,
 * gestrichelt); ihre Punkte gehen in die x/y-Domain ein, damit eine Verlängerung nach rechts sichtbar wird (kein xMax nötig). Overlays mit < 2 Punkten werden nicht gezeichnet.
 * endDot: true → hohler Punkt (<circle class="chart-dot chart-overlay-end">, Türkis) am letzten Overlay-Punkt (Gewichts-Prognose erreicht das Ziel, Twist §8).
 * area: true → Verlaufsfläche mit halber Deckung unter der Zusatzlinie (.chart-area.is-grad.chart-overlay-area) – Prognose-Auslauf ohne harte Kante.
 * marker (Standard true; Alias bubble): Ring (.chart-ring) + Wert-Blase mit Zeiger 12 px über dem LETZTEN Punkt – padT wächst, bis sie dort Platz hat;
 * Tippen/Ziehen zeigt den nächsten Punkt (mit Hilfslinie und tooltip-/Label-Text), nach 1,2 s kehrt der Marker zum letzten Punkt zurück.
 * marker: (p, i) => Text bestimmt den Ruhetext (Standard yFormat(p.y)); marker: false = nur beim Antippen. Kein Platz über dem Punkt → Blase darunter.
 * yLabels: 'minmax' (Standard, Höchst- + Tiefstwert links, padL 40) · 'min' (nur der Tiefstwert an der Grundlinie, die Blase trägt den Endwert) ·
 * 'none' (keine y-Beschriftung, padL 8). Ein y-Label mit dem Text der Ruhe-Blase oder näher als 12 px an ihr wird ausgeblendet (kein Wert doppelt).
 * goalDodge: 'left' | 'hide' (s. dodgeGoalLabel).
 * areaFadeFrom: 'end' (oder true) | x-Wert → die Fläche (area) läuft als EIN Pfad unter der ersten Zusatzlinie weiter, die am Linienende ansetzt (Prognose), und
 * blendet per Maske nach rechts aus: Deckung 1 bis areaFadeFrom, areaFadeEnd (0,12) am rechten Ende – keine Stufe am letzten Messpunkt (ersetzt weight.js fadeForecastArea).
 * midGrid: false (Standard) | true | Text | { label: null } → mittlere Rasterlinie (.chart-grid) mit Beschriftung yFormat(Mitte) bzw. dem Text, { label: null } =
 * nur die Linie; entfällt neben der Ziel-Linie (≤ 12 % der Spanne). Ersetzt addMidGrid in dexDetail.js und weight.js (gleiche Knoten, gleiche Reihenfolge).
 */
export function svgLine(points, { w = 320, h = 120, yMin = null, yMax = null, yFormat = (v) => fmtNum(v, 1), xLabels = null, goal = null, goalLabel = null, secondary = null, highlight = null, emptyText = 'Noch zu wenig Daten', dots = true, tooltip = null, className = '', area = false, overlays = null, marker = true, bubble = undefined, yLabels = 'minmax', goalDodge = 'left', areaFadeFrom = null, areaFadeEnd = 0.12, midGrid = false } = {}) {
  const pts = (points || []).filter((p) => p && Number.isFinite(p.y));
  if (pts.length < 2) return el('div', { class: 'chart-empty' }, emptyText);
  if (bubble !== undefined && bubble !== null) marker = bubble;
  const yMode = yLabels === true ? 'minmax' : yLabels === false ? 'none' : (yLabels === 'min' || yLabels === 'none' ? yLabels : 'minmax');
  const padL = yMode === 'none' ? 8 : 40, padR = 10, padB = xLabels === false ? 6 : 20;
  const ovs = (overlays || []).filter((o) => o && Array.isArray(o.points)).map((o) => ({ className: o.className || '', endDot: !!o.endDot, area: !!o.area, points: o.points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)) }));
  const all = pts.concat(secondary || [], ...ovs.map((o) => o.points));
  let lo = yMin !== null ? yMin : Math.min(...all.map((p) => p.y), goal !== null ? goal : Infinity);
  let hi = yMax !== null ? yMax : Math.max(...all.map((p) => p.y), goal !== null ? goal : -Infinity);
  if (hi === lo) { hi += 1; lo -= 1; }
  // Ruhe-Blase über dem letzten Punkt: oben nur so viel Rand, wie Körper + Zeiger (22 + 5 + 7 px Abstand zum Ring) dort brauchen
  const RING_GAP = 7; const need = BUBBLE_H + BUBBLE_TIP + RING_GAP + 2;
  let padT = 10;
  if (marker !== false) { const f = clamp((pts[pts.length - 1].y - lo) / (hi - lo), 0, 1); if (f > 0) padT = Math.max(10, Math.ceil((need - (1 - f) * (h - padB)) / f)); }
  const xs = all.map((p) => p.x); const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const X = (x) => (x1 === x0 ? padL : padL + ((x - x0) / (x1 - x0)) * (w - padL - padR));
  const Y = (y) => padT + (1 - (y - lo) / (hi - lo)) * (h - padT - padB);
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'chart chart-line' + (className ? ' ' + className : ''), role: 'img' });
  // Grundlinie + feine Oberlinie (.chart-grid) + y-Labels nach yLabels (DOM-Reihenfolge wie bisher: Oberlinie, [Mittellinie, Mittel-Label,] oberes Label, unteres Label)
  svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(lo), y2: Y(lo), class: 'chart-axis' }), svgEl('line', { x1: padL, x2: w - padR, y1: Y(hi), y2: Y(hi), class: 'chart-grid' }));
  const yTexts = [];
  // midGrid (Standard false): mittlere Rasterlinie zwischen Grund- und Oberlinie (3 runde Achsenwerte statt 2 krummer) – true → Beschriftung yFormat(Mitte),
  // Text/Zahl → diese Beschriftung, { label: null } → nur die Linie (z. B. wenn der Endwert auf ihr liegt und schon in der Blase steht). Entfällt ganz, wenn
  // die Ziel-Linie näher als 12 % der Spanne an der Mitte liegt. Das Mittel-Label zählt zu den y-Labels (blendet sich neben der Ruhe-Blase aus).
  const mid = (lo + hi) / 2;
  if (midGrid !== false && midGrid !== null && midGrid !== undefined && !(goal !== null && Number.isFinite(goal) && Math.abs(goal - mid) <= (hi - lo) * 0.12)) {
    svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(mid).toFixed(1), y2: Y(mid).toFixed(1), class: 'chart-grid' }));
    const midText = midGrid === true ? yFormat(mid) : typeof midGrid === 'object' ? midGrid.label : midGrid;
    if (yMode !== 'none' && midText !== null && midText !== undefined && midText !== false && midText !== '') {
      const ylm = svgEl('text', { x: padL - 6, y: (Y(mid) + 4).toFixed(1), class: 'chart-label', 'text-anchor': 'end' }); ylm.textContent = String(midText); yTexts.push(ylm);
    }
  }
  if (yMode === 'minmax') { const yl1 = svgEl('text', { x: padL - 6, y: Y(hi) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl1.textContent = yFormat(hi); yTexts.push(yl1); }
  if (yMode !== 'none') { const yl0 = svgEl('text', { x: padL - 6, y: Y(lo) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl0.textContent = yFormat(lo); yTexts.push(yl0); }
  if (yTexts.length) svg.append(...yTexts);
  let goalText = null;
  if (goal !== null && Number.isFinite(goal) && goal >= lo && goal <= hi) { // nur im sichtbaren Bereich
    svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(goal), y2: Y(goal), class: 'chart-goal' }));
    if (goalLabel) { goalText = svgEl('text', { x: w - padR, y: Y(goal) - 4, class: 'chart-label chart-goal-label', 'text-anchor': 'end' }); goalText.textContent = goalLabel; svg.append(goalText); }
  }
  const pathOf = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  let gradStyle = null;
  const gradFill = () => gradStyle || (gradStyle = areaGradient(svg));   // EIN Verlauf je Chart (Fläche + Prognose-Auslauf)
  if (secondary && secondary.length) {
    svg.append(svgEl('path', { d: pathOf(secondary), class: 'chart-secondary' }));
    for (const p of secondary) svg.append(svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 2, class: 'chart-secondary-dot' }));
  }
  let areaExt = null;   // Zusatzlinie, unter der die Hauptfläche weiterläuft (areaFadeFrom) – sie bekommt keine zweite, eigene Fläche
  if (area) {
    const lastX = pts[pts.length - 1].x;
    const fadeOn = areaFadeFrom !== null && areaFadeFrom !== undefined && areaFadeFrom !== false;
    // Auslauf: die Fläche folgt der ersten Zusatzlinie, die am Linienende ansetzt und nach rechts läuft (Prognose)
    const ext = fadeOn ? ovs.find((o) => o.points.length >= 2 && o.points[0].x >= lastX && o.points[o.points.length - 1].x > o.points[0].x) : null;
    areaExt = ext;
    const tail = ext ? ext.points : [];
    const xEnd = tail.length ? tail[tail.length - 1].x : lastX;
    const areaEl = svgEl('path', { d: `${pathOf(pts.concat(tail))} L${X(xEnd).toFixed(1)} ${Y(lo).toFixed(1)} L${X(pts[0].x).toFixed(1)} ${Y(lo).toFixed(1)} Z`, class: 'chart-area is-grad', style: gradFill() });
    if (fadeOn) {
      const gx0 = X(areaFadeFrom === true || areaFadeFrom === 'end' ? lastX : Number(areaFadeFrom)), gx1 = X(xEnd);
      if (Number.isFinite(gx0) && gx1 > gx0 + 1) {
        // Maske = Luminanz (Weiß = sichtbar), kein Oberflächen-Farbwert: die Fläche behält ihren Türkis-Verlauf
        const id = 'gdx-fade-' + (++chartGradSeq);
        const g = svgEl('linearGradient', { id: id + '-g', gradientUnits: 'userSpaceOnUse', x1: gx0.toFixed(1), y1: 0, x2: gx1.toFixed(1), y2: 0 });
        g.append(svgEl('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 1 }), svgEl('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': clamp(Number(areaFadeEnd) || 0, 0, 1) }));
        const mask = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: w, height: h });
        mask.append(svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: `url(#${id}-g)` }));
        const defs = svgEl('defs'); defs.append(g, mask); svg.append(defs);
        areaEl.setAttribute('mask', `url(#${id})`);
      }
    }
    svg.append(areaEl);
  }
  for (const o of ovs) {
    if (o.points.length < 2) continue;
    const f0 = o.points[0], f1 = o.points[o.points.length - 1];
    if (o.area && o !== areaExt) svg.append(svgEl('path', { d: `${pathOf(o.points)} L${X(f1.x).toFixed(1)} ${Y(lo).toFixed(1)} L${X(f0.x).toFixed(1)} ${Y(lo).toFixed(1)} Z`, class: 'chart-area is-grad chart-overlay-area', style: gradFill() }));
    svg.append(svgEl('path', { d: pathOf(o.points), class: 'chart-path chart-overlay' + (o.className ? ' ' + o.className : '') }));
    if (o.endDot) svg.append(svgEl('circle', { cx: X(f1.x).toFixed(1), cy: Y(f1.y).toFixed(1), r: 3.5, class: 'chart-dot chart-overlay-end' }));
  }
  svg.append(svgEl('path', { d: pathOf(pts), class: 'chart-path' }));
  const hl = new Set(highlight ? Array.from(highlight) : []);
  if (dots) pts.forEach((p, i) => svg.append(svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 3, class: 'chart-dot' + (hl.has(i) ? ' filled' : '') })));
  if (xLabels !== false) {
    const first = Array.isArray(xLabels) ? xLabels[0] : pts[0].label; const last = Array.isArray(xLabels) ? xLabels[1] : pts[pts.length - 1].label;
    if (first) { const t = svgEl('text', { x: padL, y: h - 4, class: 'chart-label' }); t.textContent = first; svg.append(t); }
    if (last) { const t = svgEl('text', { x: w - padR, y: h - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = last; svg.append(t); }
  }
  // Marker + Hover/Touch: Ruhe = Ring + Wert-Blase am letzten Punkt; Antippen = nächster Punkt mit Hilfslinie, nach 1,2 s zurück
  const cross = svgEl('line', { class: 'chart-cross', y1: padT, y2: Y(lo), x1: 0, x2: 0, style: 'display:none' });
  const ring = svgEl('circle', { r: 5, class: 'chart-ring', style: 'display:none' });
  const bub = bubbleNodes(true);
  const hit = svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: 'transparent' });
  svg.append(cross, ring, bub.bg, bub.tip, bub.text, hit);
  const lastIdx = pts.length - 1;
  const restText = (p, i) => (typeof marker === 'function' ? marker(p, i) : yFormat(p.y));
  const place = (i, text, withCross) => {
    const p = pts[i]; const cx = X(p.x), cy = Y(p.y);
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); ring.setAttribute('cx', cx); ring.setAttribute('cy', cy);
    ring.classList.toggle('filled', hl.has(i));
    const above = cy - RING_GAP - BUBBLE_TIP - BUBBLE_H >= -2;   // über dem Punkt, sonst darunter
    const box = layoutBubble(bub, text, cx, above ? cy - RING_GAP : cy + RING_GAP, { w, above });
    cross.style.display = withCross ? '' : 'none';
    for (const n of [ring, bub.bg, bub.tip, bub.text]) n.style.display = '';
    return box;
  };
  const rest = () => {
    if (marker === false) { for (const n of [cross, ring, bub.bg, bub.tip, bub.text]) n.style.display = 'none'; return null; }
    return place(lastIdx, String(restText(pts[lastIdx], lastIdx)), false);
  };
  let restTimer = 0;
  const show = (clientX) => {
    clearTimeout(restTimer);
    const r = svg.getBoundingClientRect(); const px = ((clientX - r.left) / r.width) * w;
    let best = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.abs(X(p.x) - px); if (d < bd) { bd = d; best = i; } });
    const p = pts[best];
    place(best, tooltip ? tooltip(p, best) : (p.label ? `${p.label} · ${yFormat(p.y)}` : yFormat(p.y)), true);
  };
  hit.addEventListener('pointerdown', (e) => show(e.clientX));
  hit.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) show(e.clientX); });
  hit.addEventListener('pointerleave', () => { clearTimeout(restTimer); rest(); });
  hit.addEventListener('pointerup', () => { clearTimeout(restTimer); restTimer = setTimeout(rest, 1200); });
  const restBox = rest();
  dodgeGoalLabel(goalText, restBox, { padL, w, padR, mode: goalDodge, svg });
  // Kein Wert doppelt: y-Label mit dem Text der Ruhe-Blase („67,5 kg“) oder näher als 12 px an ihr ausblenden (Knoten bleibt für Views, die ihn lesen)
  if (restBox) for (const t of yTexts) {
    const ty = Number(t.getAttribute('y')), tr = padL - 6, tw = String(t.textContent).length * 6.5;
    const near = restBox.x < tr + 12 && restBox.x + restBox.w > tr - tw - 12 && restBox.y < ty + 2 + 12 && restBox.y + restBox.h > ty - 11 - 12;
    if (t.textContent === bub.text.textContent || near) t.style.display = 'none';
  }
  return svg;
}
/**
 * Mini-Linie ohne Achsen/Labels/Punkte (svg.chart.sparkline, Linie --cta 1,75 px, area → Verlaufsfläche .chart-area.is-grad darunter): Gewichts-Karte auf Heute,
 * Dex-Karten (e1RM der letzten Sessions). points: [{x, y}]. Weniger als 2 gültige Punkte → null (Aufrufer lässt die Stelle leer).
 * Die Größe w × h steht als Inline-Stil am <svg> (überschreibt .chart { width: 100% }) – Views brauchen keine eigene Größenregel.
 */
export function sparkline(points, { w = 96, h = 40, area = true, className = '', ariaLabel = 'Verlauf' } = {}) {
  const pts = (points || []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 0.4) { const m = (hi + lo) / 2; lo = m - 0.2; hi = m + 0.2; } // fast flach → etwas Luft
  const pad = 2;
  const X = (x) => (x1 === x0 ? w / 2 : pad + ((x - x0) / (x1 - x0)) * (w - 2 * pad));
  const Y = (y) => pad + (1 - (y - lo) / (hi - lo)) * (h - 2 * pad);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, style: `width:${w}px;height:${h}px`, class: 'chart sparkline' + (className ? ' ' + className : ''), role: 'img', 'aria-label': ariaLabel });
  if (area) svg.append(svgEl('path', { d: `${d} L${X(pts[pts.length - 1].x).toFixed(1)} ${h} L${X(pts[0].x).toFixed(1)} ${h} Z`, class: 'chart-area is-grad', style: areaGradient(svg) }));
  svg.append(svgEl('path', { d, class: 'chart-path' }));
  return svg;
}
/**
 * Säulen als Pillen (Breite 6–12 px, rx = halbe Breite) auf je einer Spur (.chart-track) über die volle Höhe – Woche ohne Wert = nur Spur.
 * values: [{v:number, label?:string, accent?:boolean, outline?:boolean}]: vergangene Säule gedämpft, accent = Limette (Woche komplett),
 * outline = aktuelle Säule (Türkis gefüllt = läuft; mit accent Limette). goal → gestrichelte Linie mit goalLabel rechts darüber (.chart-goal-label, Halo).
 * bubble (Standard true): Wert-Blase über der outline-Säule (sonst der letzten), ihr Zeiger steht genau über der Säule, der Körper darf bis an den Rand;
 * bubble: (d, i) => Text bestimmt den Text (Standard yFormat(d.v)); false = keine.
 * yLabels: Höchstwert/0 links (padL 28). Standard: nur ohne Blase – mit Blase entfällt die y-Achse (padL = padR = 8), Blase und Ziel tragen die Zahlen.
 * goalDodge: 'left' (Standard) | 'hide' bei Kollision von Ziel-Label und Blase (s. dodgeGoalLabel; 'hide' setzt data-goal-label="hidden" am <svg>).
 * xLabels: Standard erste/letzte Beschriftung an den Rändern · 'all' (= 'each') → EINE je Säule, mittig darunter (11/600 --muted), Text xFormat(d, i)
 * (Standard d.short ?? d.label, z. B. { label: 'KW 45', short: '45' }); die aktuelle Säule (outline, sonst die letzte) in Tinte 700 (.chart-label.is-current).
 * Passen die Texte nicht in eine Säulenbreite, steht nur jede 2./3. … – immer gezählt ab der aktuellen Säule, die nie entfällt · false → keine.
 */
export function svgBars(values, { w = 320, h = 120, max = null, goal = null, goalLabel = null, emptyText = 'Noch zu wenig Daten', yFormat = (v) => fmtNum(v, 0), minPoints = 2, className = '', bubble = true, yLabels = null, goalDodge = 'left', xLabels = null, xFormat = null } = {}) {
  const vals = (values || []).map((d) => (typeof d === 'number' ? { v: d } : d)).map((d) => ({ ...d, v: Number.isFinite(Number(d.v)) ? Math.max(0, Number(d.v)) : 0 }));
  if (vals.length < minPoints) return el('div', { class: 'chart-empty' }, emptyText);
  const showY = yLabels === null || yLabels === undefined ? bubble === false : !!yLabels;
  const xMode = xLabels === 'all' || xLabels === 'each' ? 'all' : xLabels === false ? 'none' : 'ends';
  const padL = showY ? 28 : 8, padR = 8, padB = xMode === 'none' ? 6 : 20;
  const top = Math.max(max !== null ? max : 0, goal !== null ? goal : 0, ...vals.map((d) => d.v), 1);
  const slot = (w - padL - padR) / vals.length; const bw = clamp(slot * 0.45, 6, 12);
  // Blase über der aktuellen Säule: oben nur so viel zusätzlicher Rand, wie eine (fast) volle Säule für Körper + Zeiger + 2 px Luft braucht
  let bi = bubble === false ? -1 : vals.findIndex((d) => d.outline); if (bi < 0 && bubble !== false) bi = vals.length - 1;
  const BAR_GAP = 2; const need = BUBBLE_H + BUBBLE_TIP + BAR_GAP + 1; let padT = 10;
  if (bi >= 0) { const f = vals[bi].v / top; if (f > 0) padT = Math.max(10, Math.ceil((need - (1 - f) * (h - padB)) / f)); }
  const Y = (y) => padT + (1 - y / top) * (h - padT - padB);
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'chart chart-bars' + (className ? ' ' + className : ''), role: 'img' });
  if (showY) {
    const yl = svgEl('text', { x: padL - 6, y: Y(top) + 4, class: 'chart-label', 'text-anchor': 'end' }); yl.textContent = yFormat(top);
    const y0 = svgEl('text', { x: padL - 6, y: Y(0) + 4, class: 'chart-label', 'text-anchor': 'end' }); y0.textContent = '0';
    svg.append(yl, y0);
  }
  const trackH = Y(0) - Y(top);
  let bubbleAt = null;
  vals.forEach((d, i) => {
    const x = padL + slot * i + (slot - bw) / 2;
    const track = svgEl('rect', { x: x.toFixed(1), y: Y(top).toFixed(1), width: bw.toFixed(1), height: trackH.toFixed(1), rx: (bw / 2).toFixed(1), class: 'chart-track' });
    const hh = d.v > 0 ? Math.max(bw, Y(0) - Y(d.v)) : 0; // kleinster Wert = runder Punkt, nie ein Strich
    const tip = svgEl('title'); tip.textContent = `${d.label ? d.label + ' · ' : ''}${yFormat(d.v)}`;
    svg.append(track);
    if (hh > 0) {
      const r = svgEl('rect', { x: x.toFixed(1), y: (Y(0) - hh).toFixed(1), width: bw.toFixed(1), height: hh.toFixed(1), rx: (bw / 2).toFixed(1), class: 'chart-bar' + (d.accent ? ' accent' : '') + (d.outline ? ' outline' : '') });
      r.append(tip); svg.append(r);
    } else track.append(tip);
    if (i === bi && hh > 0) bubbleAt = { cx: x + bw / 2, top: Y(0) - hh }; // leere Woche: keine schwebende „0“
  });
  let goalText = null;
  if (goal !== null && Number.isFinite(goal)) {
    svg.append(svgEl('line', { x1: padL, x2: w - padR, y1: Y(goal), y2: Y(goal), class: 'chart-goal' }));
    if (goalLabel) { goalText = svgEl('text', { x: w - padR, y: Y(goal) - 4, class: 'chart-label chart-goal-label', 'text-anchor': 'end' }); goalText.textContent = goalLabel; svg.append(goalText); }
  }
  if (xMode === 'all') {
    let cur = vals.findIndex((d) => d.outline); if (cur < 0) cur = vals.length - 1;
    const fmtX = typeof xFormat === 'function' ? xFormat : (d) => (d.short !== null && d.short !== undefined ? d.short : d.label);
    const texts = vals.map((d, i) => { const s = fmtX(d, i); return s === null || s === undefined || s === false ? '' : String(s); });
    const widest = Math.max(0, ...texts.map((s) => s.length * 6.5));   // 11 px tabular ≈ 6,5 px je Zeichen (wie die y-Labels)
    let every = 1; while (every < vals.length && widest > slot * every - 4) every++;
    texts.forEach((s, i) => {
      if (!s || Math.abs(cur - i) % every) return;
      const t = svgEl('text', { x: (padL + slot * i + slot / 2).toFixed(1), y: h - 4, class: 'chart-label' + (i === cur ? ' is-current' : ''), 'text-anchor': 'middle' });
      t.textContent = s; svg.append(t);
    });
  } else if (xMode === 'ends') {
    const first = vals[0].label, last = vals[vals.length - 1].label;
    if (first) { const t = svgEl('text', { x: padL, y: h - 4, class: 'chart-label' }); t.textContent = first; svg.append(t); }
    if (last) { const t = svgEl('text', { x: w - padR, y: h - 4, class: 'chart-label', 'text-anchor': 'end' }); t.textContent = last; svg.append(t); }
  }
  if (bubbleAt) {
    const d = vals[bi]; const text = String(typeof bubble === 'function' ? bubble(d, bi) : yFormat(d.v));
    const b = bubbleNodes();
    svg.append(b.bg, b.tip, b.text);
    const box = layoutBubble(b, text, bubbleAt.cx, bubbleAt.top - BAR_GAP, { w });
    dodgeGoalLabel(goalText, box, { padL, w, padR, mode: goalDodge, svg });
  }
  return svg;
}
