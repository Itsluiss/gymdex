// GymDex Service Worker – App-Hülle offline (stale-while-revalidate), API-Aufrufe nur Netz.
// Bei jeder Veröffentlichung CACHE hochzählen.
const CACHE = 'gymdex-v10';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './css/home.css', './css/scan.css', './css/dex.css', './css/food.css', './css/meal.css', './css/calendar.css', './css/weight.css', './css/settings.css',
  './js/app.js',
  './js/core/store.js', './js/core/router.js', './js/core/ui.js', './js/core/format.js', './js/core/dates.js', './js/core/constants.js',
  './js/core/stats.js', './js/core/workout.js', './js/core/nutrition.js', './js/core/ai.js', './js/core/camera.js', './js/core/barcode.js', './js/core/img.js', './js/core/off.js', './js/core/speech.js', './js/core/insights.js',
  './js/views/home.js', './js/views/scan.js', './js/views/dex.js', './js/views/dexDetail.js', './js/views/food.js', './js/views/calendar.js', './js/views/weight.js', './js/views/settings.js',
  './js/components/setSheet.js', './js/components/machinePicker.js', './js/components/amountSheet.js', './js/components/addFoodSheet.js', './js/components/daySheet.js', './js/components/weightEntry.js',
  './js/components/mealSheet.js', './js/components/restTimer.js', './js/components/setFeedback.js', // fehlende Dateien brechen die Installation nicht (cache.add je Datei abgefangen)
  './vendor/zxing-browser.min.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' umgeht den HTTP-Cache (GitHub Pages max-age=600), sonst landen alte Dateien im neuen Cache
    await Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // KI/Open Food Facts: nur Netz
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      // Netz zuerst, aber max. 3 s: bei schlechtem Empfang liefert der Cache die Hülle; nur echte Seiten (ok + same-origin) als index.html einlagern
      const net = fetch(req);
      try {
        const res = await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
        if (res.ok && res.type === 'basic') { const c = await caches.open(CACHE); c.put('./index.html', res.clone()); }
        return res;
      } catch { return (await caches.match('./index.html')) || (await caches.match('./')) || net.catch(() => Response.error()); }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req, { cache: 'no-cache' }).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'clear-cache') caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))); });
