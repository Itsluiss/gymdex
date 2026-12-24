// GymDex – Start: Store laden, Views registrieren, Tab-Leiste, Theme, Service Worker.
import * as store from './core/store.js';
import * as router from './core/router.js';
import { el, icon, toast, closeAllSheets, sheetCount } from './core/ui.js';
import { today } from './core/dates.js';
import heute from './views/home.js';
import scan from './views/scan.js';
import dex from './views/dex.js';
import dexDetail from './views/dexDetail.js';
import essen from './views/food.js';
import kalender from './views/calendar.js';
import gewicht from './views/weight.js';
import einstellungen from './views/settings.js';

export const APP_VERSION = '1.0.0';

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
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', dark ? '#000000' : '#f5f5f7');
}

let lastTabRoute = 'heute';
function buildTabbar() {
  const nav = document.getElementById('tabbar');
  nav.replaceChildren();
  for (const t of TABS) {
    const btn = el('button', {
      class: 'tab' + (t.raised ? ' tab-scan' : ''), type: 'button', dataset: { route: t.route }, 'aria-label': t.label,
      onClick: () => {
        if (t.raised) { router.navigate('/scan/' + (lastTabRoute === 'essen' ? 'barcode' : 'maschine')); return; }
        router.navigate('/' + t.route);
      },
    },
    t.raised ? el('span', { class: 'tab-circle' }, icon(t.icon, { size: 26, stroke: 2 })) : icon(t.icon, { size: 24 }),
    el('span', { class: 'tab-label' }, t.label),
    t.route === 'heute' ? el('span', { class: 'tab-dot', id: 'tab-dot-heute', hidden: true }) : null);
    nav.append(btn);
  }
}
function highlightTab(routeName) {
  for (const btn of document.querySelectorAll('.tab')) {
    const t = TABS.find((x) => x.route === btn.dataset.route);
    const active = t && (t.route === routeName || (t.also || []).includes(routeName));
    if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  }
  if (TABS.some((t) => t.route === routeName && !t.raised)) lastTabRoute = routeName;
}
function updateHeuteDot() {
  const dot = document.getElementById('tab-dot-heute');
  if (dot) dot.hidden = store.setsOn(today()).length === 0;
}

async function boot() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  await store.init();
  if (store.state.persistError) { console.warn('Speichern nicht möglich:', store.state.persistError); toast({ text: 'Speichern nicht möglich – Eingaben gehen beim Schließen verloren', ms: 10000 }); }
  store.on('error', (e) => toast(e.message || 'Fehler beim Speichern'));
  store.on('change', (e) => { if (e.store === 'settings') applyTheme(); if (e.store === 'sets' || e.store === 'all') updateHeuteDot(); });

  for (const v of [heute, scan, dex, dexDetail, essen, kalender, gewicht, einstellungen]) router.registerView(v);
  buildTabbar();
  router.onChange(({ name }) => highlightTab(name));
  // Sheets gehören zur Ansicht: bei Routenwechsel (Zurück-Geste, Verlauf) alle offenen Sheets schließen
  router.onChange(() => { if (sheetCount() > 0) closeAllSheets(); });
  router.start(document.getElementById('view'), { defaultRoute: 'heute' });
  updateHeuteDot();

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
