// GymDex – Hash-Router. Routen: #/name/param1/param2
// Eine View ist { name, title, tab?, render(root, params, route) -> cleanup | Promise<cleanup> }

const views = new Map();
const changeListeners = new Set();
let root = null;
let current = null; // { name, params, cleanup }
let renderToken = 0;
let depth = 0; // interne Navigationstiefe für back()
let defaultRoute = 'home';

export function registerView(def) {
  if (!def || !def.name || typeof def.render !== 'function') throw new Error('Ungültige View');
  views.set(def.name, def);
}
export function getView(name) { return views.get(name) || null; }
export function allViews() { return Array.from(views.values()); }

export function parse(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
  return { name: parts[0] || defaultRoute, params: parts.slice(1).map((p) => { try { return decodeURIComponent(p); } catch { return p; } }) };
}
export function pathFor(name, ...params) {
  return '/' + [name, ...params.filter((p) => p !== undefined && p !== null).map(encodeURIComponent)].join('/');
}
export function navigate(path, { replace = false } = {}) {
  const h = '#' + (path.startsWith('/') ? path : '/' + path);
  if (h === location.hash) { handle(); return; }
  if (replace) location.replace(h); else { depth++; location.hash = h; }
}
/** Zurück – wenn es innerhalb der App eine Vorgeschichte gibt, sonst zur Fallback-Route. */
export function back(fallback = '/' + defaultRoute) {
  if (depth > 0) { depth = Math.max(0, depth - 1); history.back(); }
  else navigate(fallback, { replace: true });
}
export function currentRoute() { return current ? { name: current.name, params: current.params } : null; }
export function onChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); }

async function handle() {
  const { name, params } = parse(location.hash);
  // Regel (DEV.md): eine Route mit Parameter landet in der View `<name>Detail`, wenn es sie gibt (dex/:id → dexDetail)
  const detail = params.length > 0 ? views.get(name + 'Detail') : null;
  const def = detail || views.get(name) || views.get(defaultRoute);
  if (!def) return;
  const token = ++renderToken;
  if (current && current.cleanup) { try { current.cleanup(); } catch (e) { console.error('[router] cleanup', e); } }
  current = { name: def.name, params, cleanup: null };
  root.innerHTML = '';
  root.scrollTop = 0;
  window.scrollTo(0, 0);
  document.body.dataset.view = def.name;
  for (const fn of changeListeners) { try { fn({ name: def.name, params, def }); } catch (e) { console.error(e); } }
  let cleanup = null;
  try {
    cleanup = await def.render(root, params, { name: def.name, params });
  } catch (e) {
    console.error('[router] render', def.name, e);
    root.innerHTML = `<div class="page"><div class="card"><strong>Fehler in dieser Ansicht</strong><p class="muted">${String(e && e.message || e)}</p></div></div>`;
  }
  if (token !== renderToken) { if (typeof cleanup === 'function') { try { cleanup(); } catch { /* egal */ } } return; }
  current.cleanup = typeof cleanup === 'function' ? cleanup : null;
}

export function start(rootEl, { defaultRoute: def = 'home' } = {}) {
  root = rootEl;
  defaultRoute = def;
  window.addEventListener('hashchange', handle);
  if (!location.hash) location.replace('#/' + defaultRoute);
  handle();
}
