// GymDex – Start: Store laden, Views registrieren, Tab-Leiste, Theme, Service Worker.
import * as store from './core/store.js';
import * as router from './core/router.js';
import { el, icon, toast, closeAllSheets, sheetCount, setToastRouter, toastRouteChanged } from './core/ui.js';
import { VERSION } from './core/constants.js';
import heute from './views/home.js';
import scan from './views/scan.js';
import dex from './views/dex.js';
import dexDetail from './views/dexDetail.js';
import essen from './views/food.js';
import kalender from './views/calendar.js';
import gewicht from './views/weight.js';
import einstellungen from './views/settings.js';
import { mount as mountRestTimer, confirm as restConfirm } from './components/restTimer.js';

export const APP_VERSION = VERSION;   // Quelle: constants.js (Einstellungen zeigen dieselbe Konstante)

// also = Unterseiten des Tabs, NUR als Rückfall für einen Direkteinstieg (Link/Neustart auf #/einstellungen): sonst markiert eine Unterseite den Tab,
// aus dem sie geöffnet wurde (iOS-Push behält den Tab – Profil aus dem Kalender = Kalender aktiv).
const TABS = [
  { route: 'heute', label: 'Heute', icon: 'home', also: ['gewicht', 'einstellungen'] },
  { route: 'dex', label: 'Dex', icon: 'dumbbell', also: ['dexDetail'] },
  { route: 'scan', label: 'Scan', icon: 'camera', raised: true },
  { route: 'essen', label: 'Essen', icon: 'utensils' },
  { route: 'kalender', label: 'Kalender', icon: 'calendar' },
];

function applyTheme() {
  const t = store.getSettings().theme;
  const html = document.documentElement;
  if (t === 'light' || t === 'dark') html.dataset.theme = t; else delete html.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  // Statusleisten-Farbe = --bg (Redesign: fast Schwarz / helles Grau), gleiche Werte wie index.html
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', dark ? '#0a0a0b' : '#ededf1');
}

let lastTabRoute = 'heute';
let tabVisited = false;   // erst nach dem ersten echten Tab-Besuch ist lastTabRoute der „Herkunfts-Tab“ einer Unterseite
// Schwebende Pillen-Tab-Leiste: Icon-Tabs (Label nur für Screenreader, aktiv per aria-current), Scan-Kreis .tab-scan > .tab-circle.
// Kein Badge-Punkt mehr am Heute-Tab (las sich wie eine Benachrichtigung) – die Datumsleiste auf Heute zeigt den trainierten Tag.
// Je Tab Linien- (.tab-icon-line) und gefüllte Variante (.tab-icon-fill, Strich 2.25); app.css zeigt die gefüllte nur am aktiven Tab (kräftige Icons wie in der Referenz).
// Scan-Tab: vom Essen-Tab aus Essen-Foto (/scan/essen), sonst Maschine; Barcode bleibt über das Segment im Scanner erreichbar.
function buildTabbar() {
  const nav = document.getElementById('tabbar');
  nav.replaceChildren();
  for (const t of TABS) {
    const btn = el('button', {
      class: 'tab' + (t.raised ? ' tab-scan' : ''), type: 'button', dataset: { route: t.route }, 'aria-label': t.label,
      onClick: () => {
        if (t.raised) { router.navigate('/scan/' + (lastTabRoute === 'essen' ? 'essen' : 'maschine')); return; }
        router.navigate('/' + t.route);
      },
    },
    t.raised
      ? el('span', { class: 'tab-circle' }, icon(t.icon, { size: 26, stroke: 2.25 }))
      : [icon(t.icon, { size: 22, stroke: 2.25, className: 'tab-icon-line' }), icon(t.icon, { size: 22, stroke: 2.25, fill: true, className: 'tab-icon-fill' })],
    el('span', { class: 'tab-label sr-only' }, t.label));
    nav.append(btn);
  }
}
/** Aktiver Tab: ein Tab selbst · Unterseite (Gewicht, Profil, Maschine) → der Tab, aus dem sie geöffnet wurde · vor dem ersten Tab-Besuch die also-Liste */
function highlightTab(routeName) {
  const isTab = TABS.some((t) => t.route === routeName && !t.raised);
  if (isTab) { lastTabRoute = routeName; tabVisited = true; }
  const owner = isTab || routeName === 'scan' ? routeName
    : tabVisited ? lastTabRoute
      : ((TABS.find((t) => (t.also || []).includes(routeName)) || {}).route || null);
  for (const btn of document.querySelectorAll('.tab')) {
    if (btn.dataset.route === owner) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  }
}

async function boot() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  await store.init();
  applyTheme();   // nach init: gespeichertes „Hell“/„Dunkel“ gilt auch, wenn das System anders eingestellt ist
  if (store.state.persistError) { console.warn('Speichern nicht möglich:', store.state.persistError); toast({ text: 'Speichern nicht möglich – Eingaben gehen beim Schließen verloren', ms: 10000 }); }
  store.on('error', (e) => toast(e.message || 'Fehler beim Speichern'));
  store.on('change', (e) => { if (e.store === 'settings') applyTheme(); });

  for (const v of [heute, scan, dex, dexDetail, essen, kalender, gewicht, einstellungen]) router.registerView(v);
  buildTabbar();
  router.onChange(({ name }) => highlightTab(name));
  // Sheets gehören zur Ansicht: bei Routenwechsel (Zurück-Geste, Verlauf) alle offenen Sheets schließen
  router.onChange(() => { if (sheetCount() > 0) closeAllSheets(); });
  // Pausen-Pille (#layer) anlegen und ggf. aus localStorage wiederherstellen – ein Fehler darf den Start nicht blockieren.
  // Danach landen kurze Bestätigungen aller Ansichten bei sichtbarer Pille IN der Pille (höchstens zwei schwebende Ebenen: Tab-Leiste + eine Meldung);
  // confirm gibt null zurück (keine Pille sichtbar, Pause abgelaufen, Scanner) → normaler Toast. now: true = nie auf ein Sheet warten (das regelt toast()).
  try {
    mountRestTimer();
    setToastRouter((msg) => restConfirm({ ...msg, now: true }));
  } catch (e) { console.warn('[restTimer] mount', e); }
  // Nach dem Routenwechsel (Pille ist schon neu entschieden – restTimer hört vorher): eine stehende Bestätigung aus der alten Ansicht (z. B. „Gespeichert ·
  // Rückgängig“ aus dem Scanner) wandert mit Restzeit in die Pille statt über ihr stehen zu bleiben; reine Hinweise der alten Ansicht blenden aus.
  router.onChange(() => toastRouteChanged());
  router.start(document.getElementById('view'), { defaultRoute: 'heute' });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    // Neue Version: der neue SW übernimmt sofort (skipWaiting/claim), die Seite läuft aber mit den alten Modulen weiter → Hinweis statt stillem Mischstand.
    // hadSW verhindert den Hinweis bei der Erstinstallation; neu geladen wird nur auf Tipp (keine Reload-Schleife).
    let hadSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadSW) toast({ text: 'Neue Version geladen', actionLabel: 'Neu starten', onAction: () => location.reload(), ms: 10000 });
      hadSW = true;
    });
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  }
}
boot().catch((e) => {
  console.error(e);
  document.getElementById('view').innerHTML = `<div class="page"><div class="card"><strong>GymDex konnte nicht starten</strong><p class="muted">${String(e && e.message || e)}</p></div></div>`;
});
