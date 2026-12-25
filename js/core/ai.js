// GymDex – KI-Erkennung (Bild → JSON). Standard: Gemini (eigener Key, Gratis-Kontingent). Optional: Anthropic (Claude).
// Schlüssel liegen nur in den Einstellungen auf dem Gerät. Bilder werden nie gespeichert oder geloggt.

import { getSettings } from './store.js';
import { dataURLParts } from './img.js';
import { MUSCLES, CATEGORIES, STANDARD_MACHINES } from './constants.js';
import { round1, clamp, truncate } from './format.js';
import { itemTotals } from './nutrition.js';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
const ANTHROPIC_MODEL = 'claude-haiku-5-5';

export class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const MESSAGES = {
  nokey: 'Kein KI-Schlüssel hinterlegt',
  off: 'KI-Erkennung ist ausgeschaltet',
  offline: 'Keine Verbindung',
  auth: 'Schlüssel ungültig',
  quota: 'Kontingent erschöpft – später nochmal',
  timeout: 'KI antwortet nicht (Zeitüberschreitung)',
  parse: 'KI-Antwort unlesbar',
  http: 'KI-Dienst nicht erreichbar',
};

export function aiStatus() {
  const ai = getSettings().ai || {};
  const provider = ai.provider === 'anthropic' ? 'anthropic' : 'gemini';
  const key = provider === 'anthropic' ? ai.anthropicKey : ai.geminiKey;
  const enabled = ai.useAI !== false;
  const configured = !!(key && key.trim());
  const online = navigator.onLine !== false;
  return { provider, enabled, configured, online, ready: enabled && configured && online };
}

function extractJSON(text) {
  if (!text) throw new AIError('parse', MESSAGES.parse);
  let t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch { /* weiter */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* weiter */ } }
  throw new AIError('parse', MESSAGES.parse);
}

async function withTimeout(fn, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fn(ctrl.signal); } catch (e) {
    if (e && e.name === 'AbortError') throw new AIError('timeout', MESSAGES.timeout);
    throw e;
  } finally { clearTimeout(t); }
}

async function geminiCall({ prompt, image, key, timeoutMs, maxTokens, json = true }) {
  const parts = [];
  if (image) { const { mime, base64 } = dataURLParts(image); parts.push({ inline_data: { mime_type: mime, data: base64 } }); }
  parts.push({ text: prompt });
  const pref = (getSettings().ai || {}).model;
  const models = pref ? [pref, ...GEMINI_MODELS.filter((m) => m !== pref)] : GEMINI_MODELS;
  let lastErr = null;
  for (const model of models) {
    try {
      return await withTimeout(async (signal) => {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { response_mime_type: 'application/json' } : {}),
              // 2.5-Modelle: Denken aus – die Denk-Tokens zählen sonst in maxOutputTokens (leere Antwort, 5–15 s); 2.0-flash lehnt das Feld ab (400)
              ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
        });
        if (res.status === 400 || res.status === 401 || res.status === 403) throw new AIError('auth', MESSAGES.auth);
        if (res.status === 429) throw new AIError('quota', MESSAGES.quota);
        if (res.status === 404) throw new AIError('model', 'Modell ' + model + ' nicht verfügbar');
        if (!res.ok) throw new AIError('http', MESSAGES.http + ' (' + res.status + ')');
        const data = await res.json();
        const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
        return json ? extractJSON(text) : text;
      }, timeoutMs);
    } catch (e) {
      lastErr = e;
      if (e instanceof AIError && (e.code === 'model' || e.code === 'quota' || e.code === 'parse')) continue; // nächstes Modell probieren (parse = leere Antwort)
      throw e;
    }
  }
  throw lastErr || new AIError('http', MESSAGES.http);
}

async function anthropicCall({ prompt, image, key, timeoutMs, maxTokens, json = true }) {
  const content = [];
  if (image) { const { mime, base64 } = dataURLParts(image); content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: base64 } }); }
  content.push({ type: 'text', text: prompt });
  const model = (getSettings().ai || {}).model || ANTHROPIC_MODEL;
  return withTimeout(async (signal) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content }] }),
    });
    if (res.status === 401 || res.status === 403) throw new AIError('auth', MESSAGES.auth);
    if (res.status === 429) throw new AIError('quota', MESSAGES.quota);
    if (!res.ok) throw new AIError('http', MESSAGES.http + ' (' + res.status + ')');
    const data = await res.json();
    const text = (data.content || []).map((c) => c.text || '').join('');
    return json ? extractJSON(text) : text;
  }, timeoutMs);
}

/** Gemeinsamer Aufruf. image = DataURL (JPEG, ~768 px). Wirft AIError. */
export async function vision({ prompt, image, timeoutMs = 8000, maxTokens = 600, json = true, ignoreOff = false }) {
  const st = aiStatus();
  if (!st.enabled && !ignoreOff) throw new AIError('off', MESSAGES.off);
  if (!st.configured) throw new AIError('nokey', MESSAGES.nokey);
  if (!st.online) throw new AIError('offline', MESSAGES.offline);
  const ai = getSettings().ai;
  try {
    if (st.provider === 'anthropic') return await anthropicCall({ prompt, image, key: ai.anthropicKey.trim(), timeoutMs, maxTokens, json });
    return await geminiCall({ prompt, image, key: ai.geminiKey.trim(), timeoutMs, maxTokens, json });
  } catch (e) {
    if (e instanceof AIError) throw e;
    throw new AIError('offline', MESSAGES.offline);
  }
}

const STD_NAMES = STANDARD_MACHINES.map((m) => m.name);

/**
 * Maschine erkennen. known = [{id, name, muscles, category}].
 * Rückgabe: { matchId|null, name, category, muscles[], confidence, alternatives:[{matchId|null,name}] }
 */
export async function identifyMachine(imageDataURL, known = []) {
  const knownList = known.map((m) => ({ id: m.id, name: m.name, muscles: m.muscles || [], category: m.category || 'Maschine' }));
  const prompt = `You identify gym equipment from one photo.
Known machines of this user (JSON): ${JSON.stringify(knownList)}
If the photo shows one of them, return its id as matchId (confidence 0-1). Otherwise matchId=null and propose a short German name as used in German gyms (prefer exactly one of these names when it fits: ${STD_NAMES.join(', ')}), the trained muscles (choose only from: ${MUSCLES.join(', ')}), and the category (one of: ${CATEGORIES.join(', ')}). Also list up to 3 alternatives (known ids or new names), most likely first. If the photo shows no gym equipment, set name_de to "" and confidence to 0.
Return only JSON: {"matchId": string|null, "name_de": string, "category": string, "muscles": string[], "confidence": number, "alternatives": [{"matchId": string|null, "name_de": string}]}`;
  const r = await vision({ prompt, image: imageDataURL, timeoutMs: 9000, maxTokens: 800 });
  const knownIds = new Set(knownList.map((k) => k.id));
  const matchId = r.matchId && knownIds.has(r.matchId) ? r.matchId : null;
  const muscles = Array.isArray(r.muscles) ? r.muscles.filter((m) => MUSCLES.includes(m)) : [];
  const category = CATEGORIES.includes(r.category) ? r.category : 'Maschine';
  const alternatives = (Array.isArray(r.alternatives) ? r.alternatives : [])
    .map((a) => ({ matchId: a && a.matchId && knownIds.has(a.matchId) ? a.matchId : null, name: String((a && (a.name_de || a.name)) || '').trim() }))
    .filter((a) => a.matchId || a.name).slice(0, 3);
  return {
    matchId,
    name: String(r.name_de || r.name || '').trim(),
    category, muscles,
    confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)),
    alternatives,
  };
}

// ---------- Mahlzeit: Foto und/oder Notiz → Bestandteile (Redesign §4.5) ----------
const MEAL_MAX_ITEMS = 12;
/** Text säubern: Whitespace zusammenziehen, auf max Zeichen kürzen (hart). Nicht-Text → ''. */
const cleanText = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max).trimEnd() : '');

/** Prompt-Kern (englische Anweisung, deutsche Ausgabe); Platzhalter werden ersetzt. Gemini und Anthropic bekommen denselben Text. Export nur zum Testen. */
export function mealPrompt({ image = null, note = '', previous = [], answers = [], recentFoods = [] } = {}) {
  const recent = (Array.isArray(recentFoods) ? recentFoods : []).map((r) => cleanText(typeof r === 'string' ? r : r && r.name, 40)).filter(Boolean).slice(0, 20);
  const prev = (Array.isArray(previous) ? previous : []).filter((i) => i && i.name).slice(0, MEAL_MAX_ITEMS)
    .map((i) => ({ name: cleanText(i.name, 40), grams: Math.round(Number(i.grams) || 0), kcal: Math.round(Number(i.kcal) || 0), protein: round1(i.protein), carbs: round1(i.carbs), fat: round1(i.fat), edited: !!i.edited }));
  const ans = (Array.isArray(answers) ? answers : []).filter((a) => a && a.q).slice(0, 6).map((a) => ({ q: cleanText(a.q, 80), a: cleanText(a.a, 40) }));
  const noteText = cleanText(note, 600).replace(/"/g, "'");
  return `You estimate the nutrition of ONE meal for a German calorie tracker.
Inputs: an optional photo, an optional user note, an optional previous estimate, optional answers, and the user's recent food names.
Rules:
- The user note is the highest-priority source: it overrides what the photo seems to show (counts, sizes, brands, "light", toppings, oil, sugar).${image ? '' : '\n- No photo is attached: estimate from the user note alone.'}
- Use realistic German portion sizes. grams and kcal are integers; protein/carbs/fat have at most 1 decimal; kcal must be consistent with 4*protein + 4*carbs + 9*fat (±15 %).
- Split the meal into 1–12 components (items). Prefer the user's recent food names exactly when they match: ${recent.length ? JSON.stringify(recent) : 'none'}.
- If a previous estimate is given, keep every item marked edited=true with its name and grams unchanged and only re-estimate the others; add or remove items only when the note or answers require it. Previous: ${prev.length ? JSON.stringify(prev) : 'none'}
- Answers to earlier questions: ${ans.length ? JSON.stringify(ans) : 'none'}
- Ask at most ONE short German question (max 80 characters) ONLY if the answer would change kcal by more than 20 % (e.g. oil used, drink size, sugar in coffee), with 2–4 short options; otherwise question=null and options=[].
- If there is no food in the photo and the note is empty: name="", items=[], confidence=0.
- confidence is 0–1 for the overall estimate; each item has its own confidence.
User note: "${noteText}"
Return ONLY JSON matching exactly:
{"name": string (short German dish name, max 40 characters),
 "items": [{"name": string, "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number, "confidence": number}],
 "confidence": number, "question": string|null, "options": string[]}`;
}

/**
 * Deterministische Nachbearbeitung der KI-Antwort (pur, testbar): Zahlen ≥ 0, Gramm 1–5000, Bestandteile ohne Namen raus, max. 12,
 * kcal je Bestandteil gegen 4·P + 4·KH + 9·F geprüft (Abweichung > 50 % → kcal = round(kcalCalc)), Konfidenzen 0–1 (fehlend je Bestandteil → Gesamtwert),
 * question ≤ 80 Zeichen (leer → null, dann options = []), options ≤ 4 × 24 Zeichen (ohne Dubletten), name ≤ 40.
 * Rückgabe { name, items, confidence, question, options } + Summen grams/kcal/protein/carbs/fat (= itemTotals(items), für alte Aufrufer).
 */
export function normalizeMealResult(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const n0 = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, n) : 0; };
  const conf = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, 0, 1) : fallback; };
  const confidence = conf(r.confidence, 0);
  const items = [];
  for (const i of Array.isArray(r.items) ? r.items : []) {
    if (!i || typeof i !== 'object') continue;
    const name = cleanText(i.name, 40);
    if (!name) continue;
    const protein = round1(n0(i.protein)), carbs = round1(n0(i.carbs)), fat = round1(n0(i.fat));
    let kcal = Math.round(n0(i.kcal));
    const calc = 4 * protein + 4 * carbs + 9 * fat;
    if (calc > 0 && Math.abs(kcal - calc) > 0.5 * calc) kcal = Math.round(calc); // Plausibilität: Ausreißer auf die Makro-Summe setzen
    items.push({ name, grams: Math.round(clamp(n0(i.grams), 1, 5000)), kcal, protein, carbs, fat, confidence: conf(i.confidence, confidence) });
    if (items.length >= MEAL_MAX_ITEMS) break;
  }
  const q = cleanText(r.question, 200);
  const question = q ? truncate(q, 80) : null;
  const seen = new Set();
  const options = question
    ? (Array.isArray(r.options) ? r.options : []).map((o) => truncate(cleanText(o, 60), 24)).filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase())).slice(0, 4)
    : [];
  return { name: cleanText(r.name, 40), items, confidence, question, options, ...itemTotals(items) };
}

/**
 * Mahlzeit schätzen (v2): Foto und/oder Notiz → Bestandteile mit Gramm und Makros, optional EINE Rückfrage. Immer nur Vorschlag.
 * input = { image = null, note = '', previous = [], answers = [], recentFoods = [] } – oder nur die Bild-DataURL (alter Aufruf).
 * Mindestens image oder note, sonst AIError('parse'). Rückgabe siehe normalizeMealResult. Bild und Notiz werden nie geloggt.
 */
export async function estimateMeal(input) {
  const o = input && typeof input === 'object' ? input : { image: input || null };
  const image = o.image || null;
  const note = cleanText(o.note, 600);
  if (!image && !note) throw new AIError('parse', 'Kein Foto und keine Notiz');
  const prompt = mealPrompt({ image, note, previous: o.previous, answers: o.answers, recentFoods: o.recentFoods });
  const r = await vision({ prompt, image, timeoutMs: 12000, maxTokens: 900 });
  return normalizeMealResult(r);
}

/** Nährwert-Etikett lesen. Rückgabe: { name, brand, per100:{kcal,protein,carbs,fat}, servingG|null } */
export async function readNutritionLabel(imageDataURL) {
  const prompt = `Read the nutrition label on this photo. Return only JSON: {"name": string, "brand": string, "per100": {"kcal": number, "protein": number, "carbs": number, "fat": number}, "servingG": number|null}. Values per 100 g (or 100 ml). Use null for unknown numbers.`;
  const r = await vision({ prompt, image: imageDataURL, timeoutMs: 10000, maxTokens: 300 });
  const p = r.per100 || {};
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  return { name: String(r.name || '').trim(), brand: String(r.brand || '').trim(), per100: { kcal: num(p.kcal), protein: num(p.protein), carbs: num(p.carbs), fat: num(p.fat) }, servingG: num(r.servingG) };
}

/** Schlüssel testen (kleine Textanfrage). Rückgabe { ok, message } */
export async function testKey() {
  try {
    const st = aiStatus();
    if (!st.configured) return { ok: false, message: MESSAGES.nokey };
    const r = await vision({ prompt: 'Return only JSON: {"ok": true}', image: null, timeoutMs: 8000, maxTokens: 20, ignoreOff: true }); // Test auch bei ausgeschalteter KI
    return { ok: !!(r && (r.ok === true || r.ok === 'true')), message: r && r.ok ? 'Aktiv' : 'Unerwartete Antwort' };
  } catch (e) {
    return { ok: false, message: e instanceof AIError ? e.message : MESSAGES.http };
  }
}
export const aiMessages = MESSAGES;
