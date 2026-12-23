// GymDex – Open Food Facts (kostenlos, kein Schlüssel). Liefert Lebensmittel im Food-Format von store.js:
// { barcode, name, brand, per100:{kcal,protein,carbs,fat}, servingG, packageG, unit:'g'|'ml', imageUrl, quantity, source:'off' }

const BASE = 'https://de.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_de,generic_name,generic_name_de,brands,nutriments,serving_size,serving_quantity,quantity,product_quantity,product_quantity_unit,image_small_url,image_front_small_url';

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function round1(n) { return n === null ? null : Math.round(n * 10) / 10; }

function parseServing(p) {
  const q = num(p.serving_quantity);
  if (q && q > 0) return Math.round(q);
  const m = /([\d.,]+)\s*(g|ml)/i.exec(p.serving_size || '');
  if (m) { const n = num(m[1]); if (n && n > 0) return Math.round(n); }
  return null;
}
/** Packungsgröße in g/ml + Einheit aus quantity ("500 g", "1 l", "330 ml") */
function parsePackage(p) {
  const q = num(p.product_quantity);
  const unitRaw = String(p.product_quantity_unit || '').toLowerCase();
  const text = String(p.quantity || '').toLowerCase();
  const isMl = /\b(ml|cl|l)\b/.test(unitRaw) || /\d\s*(ml|cl|l)\b/.test(text);
  if (q && q > 0) return { packageG: Math.round(q), unit: isMl ? 'ml' : 'g' };
  const m = /([\d.,]+)\s*(kg|g|ml|cl|l)\b/.exec(text);
  if (!m) return { packageG: null, unit: isMl ? 'ml' : 'g' };
  let n = num(m[1]); const u = m[2];
  if (n === null) return { packageG: null, unit: isMl ? 'ml' : 'g' };
  if (u === 'kg' || u === 'l') n *= 1000;
  if (u === 'cl') n *= 10;
  return { packageG: Math.round(n), unit: u === 'kg' || u === 'g' ? 'g' : 'ml' };
}

/** Marke: "Arla, Foo" → "Arla"; der neue Suchdienst liefert ["xx:k-classic"] → "k-classic" */
function brandOf(b) {
  const first = Array.isArray(b) ? b[0] : String(b || '').split(',')[0];
  return String(first || '').replace(/^[a-z]{2}:/, '').trim();
}

export function normalizeProduct(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null) { const kj = num(n['energy-kj_100g']) ?? num(n.energy_100g); if (kj !== null) kcal = kj / 4.184; }
  const per100 = {
    kcal: kcal === null ? null : Math.round(kcal),
    protein: round1(num(n.proteins_100g)),
    carbs: round1(num(n.carbohydrates_100g)),
    fat: round1(num(n.fat_100g)),
  };
  const name = (p.product_name_de || p.product_name || p.generic_name_de || p.generic_name || '').trim();
  if (!name && per100.kcal === null) return null;
  const pack = parsePackage(p);
  return {
    barcode: p.code || null,
    name: name || 'Unbekanntes Produkt',
    brand: brandOf(p.brands),
    per100,
    servingG: parseServing(p),
    packageG: pack.packageG,
    unit: pack.unit,
    quantity: p.quantity || '',
    imageUrl: p.image_front_small_url || p.image_small_url || null,
    source: 'off',
  };
}

async function fetchOnce(url, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null; // OFF: unbekannter Code
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}
// OFF antwortet unter Last gern mit 503/429 → einmal kurz warten und erneut versuchen (nicht bei Timeout).
async function fetchJSON(url, timeoutMs = 9000) {
  try {
    return await fetchOnce(url, timeoutMs);
  } catch (e) {
    const retry = (e && (e.status === 429 || e.status >= 500)) || (e && e.name === 'TypeError');
    if (!retry) throw e;
    await new Promise((r) => setTimeout(r, 900));
    return fetchOnce(url, timeoutMs);
  }
}

/** Barcode nachschlagen. null = nicht gefunden. Wirft bei Netzfehler/Timeout. */
export async function lookupBarcode(code, { timeoutMs = 6000 } = {}) {
  const clean = String(code || '').replace(/\D/g, '');
  if (!clean) return null;
  const data = await fetchJSON(`${BASE}/api/v2/product/${clean}.json?fields=${FIELDS}&lc=de`, timeoutMs);
  if (!data || data.status === 0 || !data.product) return null;
  return normalizeProduct(data.product);
}

/** Volltextsuche (max. 20 Treffer mit kcal). Wirft bei Netzfehler.
 *  Hauptweg: der neue OFF-Suchdienst (search.openfoodfacts.org, nach Relevanz sortiert, stabil).
 *  Ausweich: das alte cgi/search.pl (antwortet unter Last oft mit 503). */
const SEARCH = 'https://search.openfoodfacts.org/search';
export async function searchFoods(query, { page = 1, pageSize = 20, timeoutMs = 9000 } = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  let list = null;
  try {
    const data = await fetchJSON(`${SEARCH}?q=${encodeURIComponent(q)}&langs=de&page=${page}&page_size=${pageSize}&fields=${FIELDS}`, timeoutMs);
    if (data && Array.isArray(data.hits)) list = data.hits;
  } catch { list = null; }
  if (!list) {
    const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page=${page}&page_size=${pageSize}&fields=${FIELDS}&lc=de`;
    const data = await fetchJSON(url, timeoutMs);
    list = (data && data.products) || [];
  }
  return list.map(normalizeProduct).filter((p) => p && p.per100.kcal !== null);
}

/** Nährwerte für eine Menge (g/ml) aus per100. kcal ganzzahlig, Rest 1 Nachkommastelle. */
export function macrosFor(per100, grams) {
  const f = (Number(grams) || 0) / 100;
  const r1 = (v) => (v === null || v === undefined ? 0 : Math.round(v * f * 10) / 10);
  return {
    kcal: Math.round((per100.kcal || 0) * f),
    protein: r1(per100.protein),
    carbs: r1(per100.carbs),
    fat: r1(per100.fat),
  };
}
