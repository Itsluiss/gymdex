# GymDex – Developer contract (read fully before writing code)

GymDex is a German-language fitness PWA (iOS Safari first) in **vanilla JS ES modules**: no bundler, no framework, no
third-party code except `vendor/zxing-browser.min.js`. All data lives on the device (IndexedDB via `js/core/store.js`).

* **SPEC.md** is the authoritative UX specification (screens, flows, labels, formulas). Build exactly what it says.
* **DEV.md (this file)** is authoritative for code structure and APIs. Where SPEC.md and DEV.md differ, **DEV.md wins**:
  * Photos are **DataURL strings** (`machine.photo` 1024 px JPEG, `machine.thumb` 256 px square), not Blobs. `<img src>` works directly.
  * Routes use **path params**, not query strings: `#/scan/maschine`, `#/scan/barcode`.
  * Settings live in `localStorage` (`store.getSettings()` / `store.saveSettings(patch)`), not in an IndexedDB store.
  * Training types are stored as ids (`push pull legs upper full cardio other`), see `constants.js` (`TRAINING_TYPES`, `typeLabel`, `typeCode`).
  * Meals are stored as ids (`breakfast lunch dinner snack`), see `MEALS`, `mealLabel`, `autoMeal`.
  * Charts: `ui.svgLine(points, opts)` / `ui.svgBars(values, opts)` (signatures below) instead of the spec's pseudo-signatures.
  * Nothing is ever red, no confetti; "danger"/"destructive" buttons are ink. Redesign colour contract (replaces SPEC §0.7): lime `--accent` is exclusive for trained/done/reached/record/level and appears ONLY as a full fill (with `--on-accent`), as ink (`--accent-text`) or as a stroke (`--accent-line`, inset 1.5 px); `--accent-soft` only as a glow around a full lime fill, never as a fill or ring. Turquoise `--cta` is exclusive for action/focus/progress (primary button, active tab, selected chip, running bars, glow); `--cta-soft` may be a surface. At most one gradient per screen, glow only on the four tab screens, no uppercase on user text.
* UI text: German, du-Form. Code comments: German or English, short.
* "Redesign §n" and "Twist §n" in code comments refer to `docs/redesign-spec.md` and `docs/redesign-twist.md` (German design history of 24.12.); where they differ, DEV.md, SPEC.md and the code win.

## File ownership (edit ONLY your own files)

| Owner (agent) | Files |
|---|---|
| core (done, do not edit) | `index.html`, `js/app.js`, `sw.js`, `css/app.css`, everything in `js/core/` |
| **scan** | `js/views/scan.js`, `js/components/setSheet.js`, `js/components/machinePicker.js`, `js/components/restTimer.js` (Twist §1), `js/components/setFeedback.js` (Twist §4), `css/scan.css` |
| **dex** | `js/views/dex.js`, `js/views/dexDetail.js`, `css/dex.css` |
| **food** | `js/views/food.js`, `js/components/amountSheet.js`, `js/components/addFoodSheet.js`, `js/components/mealSheet.js` (Redesign §4), `css/food.css`, `css/meal.css` (Meal-Sheet layout only, no colour values; linked in index.html after food.css) |
| **calendar** | `js/views/calendar.js`, `js/components/daySheet.js`, `css/calendar.css` |
| **home** | `js/views/home.js`, `js/views/weight.js`, `js/components/weightEntry.js`, `css/home.css`, `css/weight.css` |
| **settings** | `js/views/settings.js`, `css/settings.css` |

Rules:
1. Never edit a file you do not own. If a core function is missing or wrong, **work around it inside your own files** and list the gap in your final report (the orchestrator fixes core).
2. Import other agents' components (e.g. `openSetSheet`) by the contract below and trust the signature.
3. CSS only in your own `css/<view>.css`. Use the classes from `css/app.css` first (cards, buttons, chips, rows, steppers, charts...). Prefix new classes with your view name (`.dex-card`, `.scan-shutter`).
4. Only inline styles for dynamic values (bar widths, positions).
5. Syntax check before you finish: `node tools/check.cjs` (runs `node --check` over all modules). Do **not** start servers or open browsers; the orchestrator tests in a browser.
6. Keep the "fewer taps" contract of SPEC §0.12 and the undo rule §0.4 (every save/delete → `toast` with `Rückgängig`).

## View contract

```js
// js/views/<name>.js
export default {
  name: 'dex',            // route name (#/dex)
  title: 'Dex',
  render(root, params, route) {   // params = path segments after the name, e.g. ['<machineId>']
    // build DOM into root (use ui.page/header/card ...), subscribe to store changes
    const off = onStores(['sets', 'machines'], rerender);
    return () => { off(); /* stop camera, timers ... */ };   // cleanup (optional)
  },
};
```
Routes: `heute` (default) · `dex` · `dex/:id` (view name `dexDetail`, params[0] = id; router rule: a route with a parameter resolves to the view `<name>Detail` when one is registered) · `scan/:mode/:date?/:meal?` (`maschine`|`barcode`|`essen`; optional target day `YYYY-MM-DD` for the barcode and Essen scanner, used by Essen for past days; optional meal id `breakfast|lunch|dinner|snack` for `essen`, e.g. `#/scan/essen/2026-12-24/lunch` from the Hinzufügen sheet – scan.js reads `params[0..2]`, no separate route registration; `params[1]` counts only if it matches `YYYY-MM-DD` and is ≤ today, else today – without a route date it is re-read as today when the app returns to the foreground; Maschine mode always logs on `today()`; `params[2]` is kept only if it is a `MEALS` id (`validMeal`); a segment switch rewrites the hash in place via `history.replaceState` (`#/scan/<mode>[/<date>[/<meal>]]`, the date only when ≠ today or when a meal follows) and does not re-render) · `essen` · `kalender` · `gewicht` · `einstellungen`.
Navigate: `router.navigate('/dex/' + id)` (`{ replace: true }` replaces the history entry – dexDetail after a merge), back: `router.back('/dex')` (falls back to the given route when there is no in-app history).
Back labels are never hard-coded: always `router.prevTitle({ fallback, titles })` (the origin is stamped in `history.state.gdFrom`, read via `router.prevRoute()`), paired with `onBack: () => router.back(<fallback route>)`. Tab screens use `header({ title, subtitle, right, large: true })`. Pushed screens:
* `gewicht`: `header({ title: 'Gewicht', back: router.prevTitle({ fallback: 'Heute', titles: { einstellungen: 'Profil' } }), onBack: () => router.back('/heute'), large: true })` → `.header-large.has-back` (44 px back row „‹ Heute“/„‹ Profil“ above the display title = iOS Large Title) plus the fixed `.header-compact` bar, which fades in once the title has scrolled away.
* `einstellungen` (Profil, no tab of its own): `header({ title: 'Profil', large: true, back: router.prevTitle({ fallback: 'Heute' }), onBack: () => router.back('/heute'), subtitle: facts })` – back row „‹ Heute“/„‹ Essen“, subtitle „25 Trainings · seit Nov. 2026“ (row hidden when empty), no glow. Entry points: `iconButton('user', { label: 'Profil' })` on Heute and `iconButton('user', { label: 'Profil und Ziele' })` on Essen; there is no gear. The tab bar stays visible and highlights the origin tab (app.js `highlightTab`; TABS `also` is only the direct-entry fallback).
* `dex/:id`: small header `header({ title (h1, made .sr-only), back: router.prevTitle({ fallback: 'Dex', titles: { einstellungen: 'Profil' } }), onBack: () => router.back('/dex'), right: iconButton('more'), large: false })` + `ui.compactBar(hdr, nameEl, name, { back, onBack, shown, onShow })` → `{ el, disconnect } | null` (disconnect before every rebuild; `shown`/`onShow` carry the bar state across rebuilds).

The tab bar is built by `app.js`; the Scan tab opens `/scan/maschine` (or `/scan/essen` when the last tab was Essen – Barcode stays reachable via the scan segment, Redesign §3.10). It is hidden on `scan` AND `dexDetail` (`body[data-view="scan"] .tabbar`, `body[data-view="dexDetail"] .tabbar { display: none }`); `gewicht` and `einstellungen` keep it.

Floating layers stack only through the tokens in `css/app.css`; views never set them and compute floating offsets only from them:
* Positions: `--float-base` = `--tabbar-h + --tabbar-gap + --safe-b` (top edge of the tab pill), `--float-gap` 20 px, `--float-step` 12 px. `.toast-host` bottom = `--float-base + --float-gap + var(--lift, 0px)`; `.rest-pill` (`--rest-pill-h` 56 px, in `#layer`, z-index 25) at `--float-base + --float-gap + var(--lift-pill, 0px)` (`--lift-pill` is always 0); `.float-cta` (52 px) at `--float-base + --float-gap`.
* One floating bar per screen: `body.rest-visible` (toggled by `restTimer` only while the pill is really visible) hides `.float-cta` and sets `--lift: calc(var(--rest-pill-h) + var(--float-step))` (68, compact 60 – toast above the pill). `body[data-view="dexDetail"]` (push screen without tab bar) sets `--float-base: calc(max(var(--safe-b), 8px) + 12px)`, `--float-gap: 0px`, `--content-pad-b: calc(var(--float-base) + 16px)` and `--lift: calc(52px + var(--float-step))` (64, toast above the `.float-cta`). An elapsed pill (`.rest-pill.rest-done`, „Weiter!“) only shows on heute/dex/dexDetail; a running pause shows everywhere except the scanner.
* Page end: `#view` pads by `--content-pad-b` (`--float-base + 16px`). A view with a `.float-cta` adds the core class `has-float-cta` to its page (dexDetail does this): `.page.has-float-cta { padding-bottom: calc(max(52px, var(--rest-pill-h)) + var(--float-gap)) }` (56 on dexDetail, 52 compact), so the page end does not jump when the pill replaces the button. The `.float-cta` must be a DIRECT child of `.page` (z 5 in the page's isolated stacking context, above the scrim; `.page:has(> .float-cta)` also drives the scrim). Tab screens add nothing: `body.rest-visible:not(:has(.has-float-cta))` grows `--content-pad-b` to `--float-base + --float-gap + --rest-pill-h + 16px`. View CSS never overrides `#view`.
* Compact mode `@media (max-width: 340px), (max-height: 700px)` (iPhone SE, the 375 × 667 web app, any phone in landscape) changes only tokens: `--tabbar-h` 60, `--tabbar-gap` 10, `--float-gap` 12, `--rest-pill-h` 48, `--rest-ctl-h` 36, `--rest-close` 32, `--rest-time` 17px. The scan circle is 52 px with margin-top −16 px (sticks out 4 px); the stack with a running pause is 130 px instead of 158 px.
* Scrim `.page::after` (fixed, z 4, `--bg`; none on scan, no backdrop-filter): opaque up to the MIDDLE of the topmost floating layer (tab pill alone / `.float-cta` / rest pill / toast), 80 % → 60 % across its upper half, then a `--scrim-over` 16 px fade above its top edge; the stops animate via `@property`. `ui.toast` writes the visible toast height to `--toast-h` on `<html>`.
* z-order (overlays live in `#layer`): scrim 4 < `.float-cta` 5 < `.header-compact` 6 (these three inside the isolated `.page`) < `.tabbar` 20 < `.rest-pill` 25 < `.sheet-backdrop` 30 < `.sheet` 31 < sheet-less NumPad cover/pad 39/40 < `.toast-host` 50 < `.dialog-backdrop` 60.
* Scanner toasts: on `body[data-view="scan"]` the toast host sits `--float-step` above `.scan .scan-bottom`; `ui.toast` measures that bar (ResizeObserver while a toast stands) and sets `--scan-bottom-h` on the host (fallback `safe-b + 112px`), so the scan view must keep its bottom bar as `.scan .scan-bottom`.
* Toast deferral: `toast()` defers ANY toast while a primary button inside `.sheet-footer` is morphing (`ui.morph` sets the window) and a `kind: 'record'` toast whenever ANY sheet is open. Only the latest deferred toast is kept; it shows when the last sheet closes and is dropped when older than 10 s (record: older than its own ms). Option `afterSheet: true` = wait while a sheet is open, `false` = show now.

New surface token `--surface-on-bg` (tiles, tags and header buttons placed directly on `--bg`; light #fff, dark #161618; inside a negative tile = `--tile`); `.page > .stat-grid > .stat-tile`, `.page > .stat-tile` and `.tag.on-bg` use it, tiles inside cards keep `--surface-2`. Stat tiles: `.stat-label` = eyebrow 13/600 sentence case (ink .8, overrides `.label`); `.stat-value` = `--fs-num` 40/900 condensed tnum (≤ 360 px 30, ≤ 340 px 28), 34 inside `.card`/`.sheet`, 28 in `.stat-grid.grid-3`, hero the same size (negative surface, min-height 118); `.is-long` (statTile `long: true`, or auto-fit with `data-fit="auto"`) shrinks the whole non-grid-3 two-column row one step (page 34, card/sheet 28); `.stat-unit` = 700 `--muted-strong`, sized by `--unit` (40 → 17, 34 → 15, 28/30 → 13; ≤ 360 px 13); `.stat-sub` = ONE 11/700 uppercase line (+0.08em, opacity .6, ellipsis – keep sub texts short); `.stat-bar` = 5 px, absolute at bottom 14 px, and a grid with a bar gives all its tiles padding-bottom 29 px. Tab bar renders `.tab-icon-line` + `.tab-icon-fill` (filled = active); `icon(name, { fill: true })` uses `ICONS[name + 'Fill']` when present. `stepper({ stepOptions })` adds `div.stepper-foot` (unit + `button.stepper-step` „± 2,5“). `.chip.chip-action` is solid; `.chip-dashed` (dashed opt-in) has no JS user any more – the meal sheet's add affordance is `button({ kind: 'ghost', full: true, className: 'meal-add-first' })` „Bestandteil hinzufügen“ (dashed via meal.css) or the text button `.meal-add-btn` „Bestandteil“.

Re-render pattern: keep a `render()` function that rebuilds the page's content into a container; call it initially and from the `onStores` listener. Preserve scroll position when re-rendering a tab screen if practical (`const y = window.scrollY; ...; window.scrollTo(0, y)`). dexDetail, food and calendar batch store bursts into one `requestAnimationFrame` redraw (logSet emits sets + workoutDays), so one-shot pops (level-up, reached, newly trained/complete) survive; pops compare against the previous render (prevTrained/prevComplete/prevMonthKey; settled keys → `.is-settled`). On `ui.onVisible` Heute and Dex re-render on every return, Kalender, Essen and Gewicht only after a date change (Essen also resets to today).

## Core API reference (`js/core/*`)

### router.js
```js
import * as router from '../core/router.js';
router.registerView({ name, title, render }) · router.getView(name) · router.allViews()
router.parse(hash) → { name, params }           // query string ignored, params URI-decoded
router.pathFor(name, ...params) → '/name/a/b'    // params encoded, null/undefined dropped
router.navigate(path, { replace = false })      // same hash → re-render; replace = history.replaceState keeping history.state, render on the next tick
router.back(fallback)                           // history.back() while the in-app depth > 0, else navigate(fallback, { replace: true })
router.currentRoute() → { name, params } | null · router.onChange(fn) → off   // fn({ name, params, def }) before render
router.prevRoute() → history.state.gdFrom | null   // origin of the current history entry
router.prevTitle({ fallback, titles }) → titles[origin] ?? origin view title ?? fallback   // fallback on direct entry or same view = back label of pushed screens
router.start(rootEl, { defaultRoute })          // app.js: defaultRoute 'heute'
```
Per route change: old cleanup → origin stamped once per history entry → `#view` emptied and scrolled to top → `body.dataset.view` = view name → onChange listeners → render (async allowed; a superseded render is cleaned up; a throw shows „Fehler in dieser Ansicht“). An unknown name falls back to the default view (heute).

### store.js
```js
import * as store from '../core/store.js';
store.state            // { machines, sets, workoutDays, foods, foodEntries, weights, settings, ready, persistError }
await store.init()     // done by app.js before views render
store.on(event, fn) → off          // events: 'change' {store, type:'put'|'remove'|'bulk'|'import'|'clear', key, obj}, 'error', 'ready'
store.onStores(['sets','machines'], fn) → off   // only those stores (plus 'all')
store.put(storeName, obj) → obj    // upsert (assigns id/createdAt/updatedAt), synchronous, persists in background
store.get(storeName, key) · store.remove(storeName, key) → removedObj|null · await store.bulkPut(storeName, objs)
store.getSettings() → settings · store.saveSettings(partialPatch) → settings   // deep-merged, emits change {store:'settings'}
store.uid() · store.todayStr() · store.localDateStr(date)
store.machine(id) · store.food(id) · store.setsFor(machineId) · store.setsOn(date) · store.entriesOn(date) · store.dayOf(date)
store.latestWeight() · store.weightOn(date) · store.putWeight(date, kg) → {entry, previous}   // one entry per date; previous = old kg | null
   // undo = previous !== null ? putWeight(date, previous) : remove('weights', entry.id)
store.foodByBarcode(code) · store.trainedDates() → Set · store.isTrained(date)
store.removeMachine · store.restoreMachine · store.mergeMachines   // low-level (no syncDayType) – views use the workout.js versions
store.exportJSON() → { app:'gymdex', version: 1 (DB_VERSION), exportedAt (ISO), settings, machines, sets, workoutDays, foods, foodEntries, weights }
   // settings = the live object incl. ai.geminiKey/anthropicKey – callers copy and strip: settings.js buildExport deletes both keys and adds withPhotos; without photos it nulls machine photo/thumb and entry photoThumb
await store.importJSON(data, { replace = false })   // throws Error('Keine GymDex-Sicherung') unless data.app === 'gymdex'; no version/shape check (settings.js validateBackup: newer version → „Datei stammt aus einer neueren Version“, else „Datei ist beschädigt“)
   // replace → clearAll({ keepSettings: true, silent: true }) first; bulkPut per non-empty store (same key overwrites); saveSettings(data.settings) deep-merges (keys missing in the backup keep local values); emits change { store:'all', type:'import' }
await store.clearAll({ keepSettings = false, silent = false })   // empties every store; unless keepSettings resets settings and removes localStorage 'gymdex.settings'; unless silent emits change { store:'all', type:'clear' }
store.STORES   // { name: { keyPath } } (read by validateBackup) · store.DEFAULT_SETTINGS
```
Settings are read at module import, so `getSettings()` is valid before `init()` (app.js applies the theme before init). IndexedDB missing or failing → `state.persistError`, data in memory only (app.js toast „Speichern nicht möglich – Eingaben gehen beim Schließen verloren“, 10 s); a failed background write emits `'error'` `{ message: 'Speichern fehlgeschlagen', error }`, which app.js toasts.
Settings shape (defaults in `DEFAULT_SETTINGS`):
```js
{ goals: null | {kcal, protein, carbs, fat}, weekGoal: 4, targetKg: null, stepKg: 2.5, restSec: 90 /* rest after a set in s, 0 = off (Twist §1; old data gets the default via deep-merge) */, theme: 'system'|'light'|'dark',
  ai: { provider: 'gemini'|'anthropic', geminiKey: '', anthropicKey: '', model: '', useAI: true },
  haptics: true, showCarbsFat: true, dexSort: 'recent', dexFilter: 'all',
  dismissed: { install: false, goals: false, ai: false, installAt: null /* Date.now() of „Verstanden“ on the Heute install hint; home.js shows the hint again 7 days later */ }, lastBackupAt: null }
```
Record shapes:
```js
machine     { id, name, nameNorm, category, muscles[], photo|null, thumb|null, stepKg|null, aliases[], createdAt, updatedAt }
set         { id, machineId, date:'YYYY-MM-DD', ts, weight, reps }
workoutDay  { date (key), type|null, typeSource:'auto'|'manual', note }
food        { id, barcode|null, name, brand, per100{kcal,protein,carbs,fat}, servingG|null, packageG|null, unit:'g'|'ml', imageUrl|null, favorite, lastGrams|null, lastUsed, uses, source:'off'|'manual'|'quick' }
foodEntry   { id, date, ts, foodId|null, name, brand, grams|null, kcal, protein, carbs, fat, meal,
              // AI meal (addMealEntry, Redesign §4.4) – entries without these fields stay valid and unchanged:
              source?: 'ai'|'manual', confidence?: 0..1|null, note?: string, answers?: [{ q, a }], portion?: number (0.5|1|1.5|2),
              photoThumb?: dataURL|null,   // makeThumb(photo, 160, 0.6) ≈ 6–12 KB; the full photo is never stored; export without "Fotos einbeziehen" strips it
              items?: [{ name, grams, kcal, protein, carbs, fat, confidence|null, edited }] }   // ≤ 12; while items exist, grams/kcal/protein/carbs/fat = itemTotals(items) and are never edited directly
weight      { id, date, ts, kg }
```

### workout.js – the ONLY way to write sets / machines / day types
Exception: plain machine field edits (stepKg, card image, rename, muscles/category) call `store.put('machines', m)` directly in setSheet.js and dexDetail.js.
```js
import { logSet, undoLogSet, deleteSet, restoreSet, updateSet, createMachine, findMachineByName,
         setDayType, markDayType, restoreDay, setDayNote, syncDayType, deleteMachine, restoreMachine, mergeMachines, restRemaining, restRestorable } from '../core/workout.js';
logSet({ machineId | newMachine:{name, muscles, category, stepKg}, date, weight, reps, photo, thumb, forcePhoto, ts })
  → { set, machine, createdMachine, isPR, levelUp, level, newBadges:[{id,label}], firstSetOfDay }
undoLogSet(result)                       // removes the set (and the machine if it was created by it and has no other sets)
deleteSet(id) → set|null · restoreSet(set) · updateSet(id, {weight, reps, date, machineId}) → oldCopy
createMachine({name, muscles, category, stepKg, photo, thumb}) → { machine, created }   // same nameNorm → existing machine
findMachineByName(name) → machine|null
setDayType(date, typeId|null) → previousDayCopy|null   // manual mark; null = unmark (sets present → back to auto)
markDayType(date, id) → { eyebrow, text, prevCopy }   // setDayType + its ONE confirmation (Heute type chips, daySheet chips): type id → { eyebrow:'Tag markiert', text: typeLabel(id) };
   // 'auto'|'none'|null → unmark: with sets { eyebrow:'Automatisch erkannt', text: inferred label } (nothing inferable → { eyebrow:null, text:'Automatisch erkannt' }), without sets { eyebrow:null, text:'Nicht trainiert' }
   // show it as toast({ eyebrow, text, actionLabel:'Rückgängig', onAction: () => restoreDay(date, prevCopy) }) – in the rest pill title = eyebrow, sub = type
restoreDay(date, previousDayCopy) · setDayNote(date, note) · syncDayType(date)
deleteMachine(id) → {machine, sets} · restoreMachine(that) · mergeMachines(fromId, intoId)
// rest timer helpers (pure, node-testable; state lives in restTimer.js / localStorage 'gymdex.rest'): saved = { machineId, setId, weight, reps, startTs, endTs }
restRemaining(saved, now = Date.now()) → ms ≥ 0 (0 for null/invalid) · restRestorable(saved, now = Date.now()) → bool   // now < endTs + 10 min ∧ set still exists ∧ machine exists
```

### stats.js – pure, memoized
Only `machineStats(id)`, `weekStreak()` and `badges()` are memoized; the memo is cleared on `change` of sets/machines/workoutDays/settings/all (not foods/foodEntries/weights) and on the first access of a new calendar day (`trainedToday`, `daysSince`, `neglected`, `weekStreak`, `badges` depend on today; iOS keeps the PWA alive across midnight). Everything else recomputes per call.
```js
machineStats(id) → { id, sets, sessions:[{date, sets, volume, bestWeight, bestE1RM, bestSet}], sessionCount, totalSets, totalReps, totalVolume,
                     xp, level:{level, xp, start, next, progress 0..1}, bestSet, recordId, bestE1RM:{value,date,set}, bestSessionVolume:{value,date}, e1RM|null,
                     lastDate|null, daysSince|null, neglected, trainedToday, prIds:Set, lastPRDate|null, trend:{dir:'up'|'down'|'flat'|null, delta, n, text} }
   // bestSet = heaviest → more reps → later ts; recordId = the FIRST set (ts order) with bestSet's weight AND reps = the one lime-filled record row/chip (setSheet, dexDetail;
   // a record from the first session is filled but carries no PR tag)
   // prIds: the whole first session (by date) seeds the maxima first (also when it was backfilled after later sets) and is never PR; the rest replays in ts order;
   // PR = weight > previous max, OR weight = previous max with more reps than ever at that weight
   // (covers bodyweight 0 kg and > 10 reps), OR e1RM > previous max
   // trend.text 'Aufwärts · +4 % in 6 Trainings' | 'Abwärts · −3 % in 6 Trainings' | 'Stabil' | 'Noch zu wenig Daten' (computed, rendered nowhere)
sessionsOf(id) · lastSessionBefore(machineId, date) → session|null · sessionMinutes(session) → Σ reps (Cardio: minutes of a session; 0 for null)
prefillFor(machineId, date) → {weight, reps, source}   // source 'today' (last set of that date) | 'last' (FIRST set of the latest earlier session; without one, of the latest other session) | 'default' (20 × 10; the cardio 5 × 20 default lives in setSheet)
isPR(set) · e1RM(set) · setVolume(set) · setXP(set) · levelFromXP(xp, base=100)
liftVolume(set)   // 0 for Cardio; used for every cross-machine sum (dayByMachine.volume, daySummary.volume, monthSummary.volume, totals.volume, volume badges); per-machine totals use setVolume
machineLine(g, { long }) → { meta, right, best:{weight, reps}|null, parts:{count, lead:'bester'|'', value, prValue|null} }   // g = dayByMachine row; the row/day-head texts
   // meta '2 Sätze · bester 72,5 × 8' | '1 Satz · 70 × 8' | '3 Sätze · bester 12 Wdh.' | '1 Satz · Stufe 8'; right fmtVolume | '36 Wdh.' | '20 min' | null
dayMetaParts(sum, { rowsShowVolume }) → { value:'1.700', unit:'kg'|'t', tail:'Volumen' } | { text:'3 Sätze'|'Training' } · dayMeta(sum, opts) → text   // day volume never forced to t
bodyGoal() → { target|null, first, latest, reached (|latest − target| ≤ 0,3 kg), progress 0..1|null }   // one rule for Heute GEWICHT, Gewicht ZIEL, Profil ZIEL, weightEntry
goalState(value, goal, kind = 'min') → 'open'|'reached'|'over' · GOAL_KCAL_BAND = 0.05
   // 'kcal': reached 95–105 %, over > 105 % · 'protein'/'min': reached ≥ 100 %, never over · 'carbs'/'fat'/'max': over > 100 %, never reached · goal ≤ 0 → 'open'
weekGoalDay(anyDay) (no caller) · trendOf(sessions) · unlockedBadgeIds() → Set · MUSCLE_GROUPS (re-export)
SORTS [{id,label}] ('recent','sessions','heaviest','neglected','name') · sortMachines(list, sortId) · filterMachines(list, groupId|'all', query)
inferType(date) · isTrainedDay(date) · dayByMachine(date) → [{machineId, machine, sets, volume, lastTs, hasPR}] · daySummary(date) → {sets, machines, volume}
weekTrainedCount(anyDay) · weekGoal() · isWeekComplete(anyDay) · weekStreak() · weeksBars(n=12) → [{weekStart, week, count, complete, current}]
monthSummary('YYYY-MM') → {trainings, sets, volume, typeCounts} · totalSessions()
avg7(date) · weightTrend() → {latest, avg7, delta7, delta30, count} · weightAverageSeries(entries) → [{date, kg}]
daySums(date) → {kcal, protein, carbs, fat, count}   // sums the DISPLAYED per-entry values
recentFoods(limit = 10) → [{ key ('f:'+foodId | 'n:'+lower-case name), foodId, food, name, brand, grams, kcal, protein, carbs, fat, favorite, lastTs, entryId, source, itemCount, photoThumb }]   // favorites first, then newest
totals() → {machines, sets, volume, trainedDays, streak, prs, xp, level} · BADGES · badges() → [{ id, label, kind, n, unlocked, date (null for streak), progress }]
```

### nutrition.js – the ONLY way to write foods / food entries
```js
saveFood(productLike) → food            // upsert (same barcode → same food); accepts off.js products
toggleFavorite(foodId)
addEntry({ food, grams, date, meal })            → entry   // from a food (updates lastGrams/lastUsed)
addEntry({ name, kcal, protein, carbs, fat, grams|null, date, meal }) → entry   // quick entry
updateEntry(id, {grams|kcal|protein|carbs|fat|name|brand|meal|date|items|note|answers|portion|confidence|photoThumb|source}) → oldCopy · removeEntry(id) → entry · restoreEntry(entry)
   // rules: food entry + grams → macros from per100 (as before); patch.items → items replaced (normalised, ≤ 12), sums recomputed via itemTotals;
   // entry WITH items + grams (no items in patch) → every item scaled proportionally (edited flags kept), sums recomputed; kcal/protein/carbs/fat patches are ignored while items exist;
   // quick entry (foodId null, no items) + grams → macros scaled proportionally (explicit values in the same patch win); grams null → no scaling
copyEntries(fromDate, toDate, meal|null) → newEntries   // copies carry extra fields (items, photoThumb …) along
readdRecent(recent, { date, meal }) → entry   // recent = stats.recentFoods() item: food with grams → addEntry({ food, grams: recent.grams, date, meal });
   // a meal source (recent.entryId without foodId, with items[] or source 'ai') → FULL copy of that entry (items, source, photoThumb, note, answers, portion) with new id/date/ts
   // and meal || autoMeal(now), so „≈“, „3 Teile“ and the photo match; otherwise a quick entry from the recent values
suggestGoals(kg, 'cut'|'maintain'|'bulk') → {kcal, protein, carbs, fat}
// AI meal – ONE entry with items[] (Redesign §4.4)
itemTotals(items) → { grams, kcal, protein, carbs, fat }            // grams/kcal integers, macros round1; tolerant to null/strings
scaleItem(item, grams, { mark = true }) → copy                      // macros × grams/item.grams, grams clamped to LIMITS.grams, edited: true; { mark: false } keeps the item's flag (portion chips)
addMealEntry({ items, name = '', note = '', answers = [], confidence = null, photoThumb = null, portion = 1, date = today, meal = null, ts = Date.now(), source = 'ai' }) → entry
   // foodId null, items normalised (name '' → 'Bestandteil', grams 1–5000, ≤ 12), sums from itemTotals, kcal clamped to LIMITS.kcal, meal || autoMeal(ts), name '' → 'Mahlzeit'; undo = removeEntry(entry.id)
```

### ui.js – components (all return DOM elements unless noted)
```js
el(tag, props, ...children)   // props: class, style{}, dataset{}, html, ref(fn), onClick/onInput/... , any attribute; children: nodes/strings/arrays/null
append(node, children) · clear(node) · qs(sel, root) · debounce(fn, ms) · escapeHtml(s) · onVisible(fn) → off
icon(name, {size=24, stroke=null, className='', fill=false}) → <svg>   // names (export ICON_NAMES): home dumbbell camera utensils calendar settings user plus plusSquare minus check x chevronLeft chevronRight chevronDown chevronUp search trash star scale barcode image more edit flash info download upload share arrowUp arrowDown arrowRight clock target sort filter key sparkle eye eyeOff clipboard refresh backspace dot list grid trophy photo contrast mic micOff keyboard fire bowl wave
   // stroke default 2 up to 22 px, 1.75 above; action glyphs (plus minus x chevronLeft/Right/Up/Down arrowUp/Down/Right) always 2.25, check 2.5 – a passed stroke is ignored for them; minimum ≈ 1.2 px rendered; unknown name → dot
   // fill: true → ICONS[name + 'Fill'] when present (homeFill, dumbbellFill = plates filled while handle/end caps stay strokes, utensilsFill, calendarFill, userFill), otherwise the line paths are filled (star)
page(...children) · card(...children) · cardTitle(title, rightNode, {onClick}) · sectionTitle(text, rightNode) · muted(text) · caption(text, cls)
   // cardTitle with onClick → the row gets .tappable, role="button", tabindex="0" and Enter/Space (a11y built in – views add nothing)
header({title, subtitle, back, onBack, right, large = !back, nav, compactTarget, compactTitle}) → <header>
   // back + large: true → .header-large.has-back; a large header appends .header-compact (last child; fixed top, 44 px + safe-t, z 6, glass, title 17/700 centred, „‹ <back>“ if back),
   // .is-shown once the display title has scrolled under it (IntersectionObserver; inert while hidden, title aria-hidden; omitted without IO);
   // compactTarget (node | () => node) adds the bar to a small header, compactTitle = bar text (default title); nav also takes prevDisabled
compactBar(hdr, target, title, {back, onBack, backEl, shown, onShow}) → {el, disconnect} | null
overline(text, ...children) → div.overline-group > span.label.overline + children   // 8 px label → content; 16 px to the previous block via margin in cards, --sheet-gap in sheets; no negative margins in view CSS
chartHead({title, sub, right}) → div.chart-head   // h2.card-title (20/700) + optional span.label sub („Letzte 12 Wochen“) left, .chart-head-right (trend pill) right; the one chart head of Gewicht, Dex-Detail, Kalender
button(label, {kind:'primary'|'secondary'|'ghost'|'text'|'destructive'|'danger', icon, onClick, full, size:'sm'|'lg', className, disabled, type='button', id})
   // 'destructive' = ink text button for „Löschen“ (.btn-destructive, 44 px, icon 18); 'danger' = ink fill, dialogs only; icon 18 px for size 'sm' or destructive, else 22;
   // disabled primary = neutral --fill-disabled + muted text
iconButton(iconName, {label, onClick, className, size=20, fill})
morph(btn, text, {ms=1200, iconName='check', icon: node})   // success morph (.btn.morph = lime --accent / --on-accent, ✓ text; .btn-primary.morph 300 ms 1.03 pulse) then restores; a morph inside .sheet-footer defers toasts
haptic()
openSheet({title, size:'auto'|'half'|'full', content, footer, onClose, showClose, className, closeOnBackdrop}) → { el, header, body, footer, setTitle, setFooter(node), setContent(node), close(result), closed: Promise }
   // open and close dispatch the document event 'gymdex:sheet' { detail: { open: bool, count } } (count = sheets still open) – restTimer hides the pill while count > 0
   // Escape closes the topmost layer (dialog › NumPad › sheet) like × incl. onClose – not for closeOnBackdrop: false and not while handle.el has aria-busy="true"; swipe-down > 90 px on grabber/header always closes
   // while open: #app inert + body.sheet-open (position fixed, scroll restored on close); iOS keyboard height → --kb on <html> (visualViewport; 0 when pinch-zoomed) lifts .sheet;
   // a focused input/textarea scrolls into view after 300 ms; .sheet-body.is-scrollable fades the bottom 16 px; a sheet over a sheet hides the lower one and restores it on close
closeAllSheets() · sheetCount()
confirmDialog({title, message, okLabel='OK', cancelLabel='Abbrechen', danger}) → Promise<boolean>   // only for the 4 cases in SPEC §0.5
toast('Text', opts?) · toast({text, actionLabel, onAction, ms, kind, eyebrow, sub, className, afterSheet, route, pillText, badge}) → {dismiss}   // one toast at a time (replaces the previous)
   // ms default: record 5 s, with action 5 s, without action 3 s; plain text max 2 lines; a hiding toast is inert at once
   // kind 'record' → .toast.toast-record (lime): span.toast-eyebrow.label ('Rekord · Brustpresse') · span.toast-text ('85 kg × 6') · span.toast-sub.caption ('+2,5 kg · e1RM 104 kg', optional) · button.toast-action right
   // eyebrow/sub also work without kind (grid layout .toast-rich); the main line of .toast-rich/.toast-record is 17/700 tnum; className is appended
   // badge: 'Level 4 erreicht' | { text, icon } → 4th row span.toast-badge (18 px lime iconRing, default arrowUp, + .label), the toast gets .has-badge
   // surface = negative tile, radius 24, box-shadow 0 0 0 4px var(--bg), var(--shadow-toast); .toast.on-hero while it overlaps a .card.hero / .stat-tile.hero of #view or the top sheet
   // (> 8 px vertical overlap; re-checked on scroll capture, resize and gymdex:sheet) → --toast-alt surface (light --surface, dark --surface-3) with page tokens and a --cta-text action; never on .toast-record
setToastRouter(fn) → previous router   // fn(msg) → {dismiss} | null, msg = { title, sub, kind:'saved'|'accent', icon, onUndo, ms }; app.js registers restTimer.confirm({ ...msg, now: true })
   // toast() asks the router first – only when the toast would show now, and only for confirmations („Rückgängig“ toasts and eyebrow/sub/record/badge toasts); another action label or a
   // plain notice stays a toast; route: false opts out, route: true forces plain notices without an action. Mapping: title = first eyebrow part („Gespeichert“) or the text before „ · “,
   // sub = text · sub (context names dropped), record/badge → kind 'accent' (icon trophy/arrowUp, else check), sets made compact via pillText or format.compactSets
toastRouteChanged()   // app.js, router.onChange: a standing confirmation moves with its remaining time into the pill (not when < 800 ms remain); a plain default-length notice ≥ 1 s old is dismissed; other toasts stay and re-align
openNumPad({value, decimals, min, max=99999, unit, title}) → Promise<number|null>
stepper({value, step, min, max=999, decimals=1, unit, zeroLabel, stepOptions:[1,2.5,5], onChange(v), onStepChange(step), size:'xl'|'lg'|'md'|'sm' (default 'lg'), disabled, title, fixed, unitInline, head})
   → { el, get(), set(v, {silent}), setStep(s), getStep(), setDisabled(bool) }
   // number sizes sm 24 · md 34 · lg 40 · xl 60 (.stepper-xl, --fs-value-xl; ≤ 360 px 44, ≤ 340 px 40; unit 24 → 20); fixed → fmtNumFixed „82,0“;
   // unitInline → span.stepper-value-num + span.stepper-unit „81,1 kg“ (root .unit-inline, zeroLabel moves to the line below); head → .stepper-head eyebrow
   // long-press: 300 ms delay, then every 120 ms, after 5 repeats every 60 ms
stepperTiles(items:[{ stepper, title: String | (v) => String, longAt, xlongAt }], { stack, className }) → { el, tiles, sync, destroy }
   // .stepper-tiles[.stack|.is-long|.is-xlong] > .stepper-tile[role=group] > .stepper-tile-head (.eyebrow.stepper-tile-title + the moved .stepper-step) + .stepper; grid 1.2fr:1fr;
   // number --fs-value 52 (≤ 360 px 40) full width; − and + as two 40 px capsules (--segment-on + --shadow-segment); unit only in the title;
   // a MutationObserver keeps the titles (0 kg → „Körpergewicht“) and .is-long/.is-xlong current – state classes only, they shrink nothing
chips({items:[{id,label,sub,icon}], value, onChange(id, prevId) | multi: onChange(ids[], toggledId), multi, scroll, fit, accent, className}) → { el, get(), set(v), button(id) }
   // single-select onChange also fires when id === prevId; fit → .chips-wrap.chips-fit (wrapping rows, beats scroll); a scroll row centres the selected chip after mount and on set()
   // (no scrollIntoView); accent → .chips-accent (lime fact marker)
segmented({items:[{id,label}], value, onChange(id), className}) → { el, get(), set(v), setDisabled(bool | id | index, on = true) }   // tapping the selected segment does nothing
goalBar({label, value, goal, unit='g', decimals, accentWhenReached, small, pill, state, kind})   // role=progressbar
   // kind → stats.goalState; reached → .goalbar.reached (lime fill + „ ✓“ in --accent-text); over → .goalbar.over (full bar --muted-strong, no ✓, caption fmtOver „+90 kcal über“);
   // legacy without state/kind: accentWhenReached ≥ 100 %, caption whenever value > goal; pill → .goalbar.has-pill + .goalbar-pill (ink value pill at the fill end via --pct; a pill without label drops the label row)
statTile({label, value, unit, sub, icon, onClick, hero, reached, progress, className, long=null, iconSize=22, state}) → div | button.stat-tile
   // state 'open'|'reached'|'over' (stats.goalState) beats reached; progress 0..1 → .stat-bar.track > .fill (.accent when reached, .over when over); over → .stat-tile.over (bar + sub in --muted-strong, no ✓)
   // reached = lime once: with an icon the glyph turns lime ink (.stat-icon.is-reached + one .pop; Heute rebuilds often and keeps that .pop only in the moment of reaching – home.js moment() toggles it), no ✓ ring; only a tile without icon shows iconRing('check', { kind:'accent' }) as .stat-check.pop
   // .has-mark reserves label space; sub = text or node list; long null = auto-fit (data-fit="auto": first frame by estimate > 3.25 em, then measured after layout, on resize and after countTo → .is-long),
   // true/false forces it; .grid-3 rows are sized by the views
fitTiles(root)   // re-measures the auto-fit tiles
thumb(dataURL|null, {size=40, radius, className})   // radius default 12 (< 56 px) / 16; placeholder icon max(16, round(size × 0.5))
emptyState({icon='dumbbell', title, text, action:{label, onClick, icon, kind}, dashed})   // icon as a 56 px turquoise iconRing (icon: null = none)
// sub-line helpers – a small unit stands only next to the big number (.stat-unit); inside an uppercase line the unit runs uppercase via span.sub-unit (no own CSS); .no-caps only for user text
subValue(num, unit, tail, {head}) → [head, num, span.sub-unit, tail]   // „VON 2.400 KCAL“, „NOCH 3,1 KG“
subUnit(unit) → span.sub-unit · overSub(n, unit, {digits}) → „+90 KCAL ÜBER“ (string n = preformatted)
machineMeta(g, {long}) → text | nodes from stats.machineLine   // „2 Sätze · bester 70 × 8“; with a record the lime span.tag.accent „PR“ replaces „bester“ („2 Sätze · PR 172,5 × 8“); long → „172,5 kg × 8“
dayMeta(sum, {rowsShowVolume}) → „3 Sätze“ | nodes „1.700 KG VOLUMEN“ (kg up to 9.999, then t)
listRow({thumb, title, meta, right, tag, onClick, onDelete, chevron = !!onClick, className})   // tappable rows get role=button + Enter/Space
   // tag → span.tag.accent (lime, PR/Rekord only) inside .row-title – the name ellipsizes, the tag stays; onDelete → swipe > 40 px opens the 88 px ink „Löschen“, release past 96 px calls onDelete
   // rows with a leading thumb/iconRing get data-indent="auto" + --row-indent (inline width + 12 px at once, then .row-text.offsetLeft after layout and on every window resize;
   // 0 when a breakpoint hides the thumb) – the .row + .row::before hairline starts there
settingRow({label, value, control, onClick, sub, icon}) · toggle({checked, onChange(bool), label})   // icon → 36 px iconRing .setting-icon (separator indent 48 px); tappable rows role=button + Enter/Space, opacity .55 on press
svgLine(points:[{x, y, label}], {w=320, h=120, yMin, yMax, yFormat, xLabels:[first,last]|false, goal, goalLabel, secondary:[{x,y}], highlight:[indexes], emptyText='Noch zu wenig Daten', dots, tooltip(p,i), area=false, overlays=null,
        className, marker, yLabels='minmax', goalDodge, midGrid, areaFadeFrom, areaFadeEnd=0.12})
   // marker=true (alias bubble): ring .chart-ring + value bubble (22 px pill in --tile, 11/700, pointer) above the LAST point (below if no room; padT grows); tap/drag shows the nearest point
   // with .chart-cross + tooltip/label and returns after 1.2 s; marker fn(p, i) → resting text; false = only on tap
   // yLabels 'minmax' (padL 40) | 'min' | 'none' (padL 8) – a y-label equal to or within 12 px of the bubble is hidden; goalDodge 'left' | 'hide' (sets data-goal-label="hidden")
   // midGrid false | true | text | { label: null } (middle .chart-grid; skipped when the goal is within 12 % of the span from the middle); area = gradient --cta .38 → 0
   // areaFadeFrom 'end' | true | x (+ areaFadeEnd): the area continues under the first forecast overlay with a mask fade; overlays[].area → .chart-area.is-grad.chart-overlay-area (opacity .5)
   // overlays: [{ points:[{x,y}], className, endDot, area }] → one extra <path class="chart-path chart-overlay <className>"> each (no dots); overlay points enter the x/y domain (all = pts.concat(secondary, …overlays.points)),
   // so a forecast continues to the right without an xMax; overlays with < 2 valid points are not drawn. className 'chart-forecast' = dashed turquoise (weight forecast, Twist §8)
   // endDot: true → hollow <circle class="chart-dot chart-overlay-end" r=3.5> at the overlay's last point (weight.js: forecast reaches the goal inside the drawn range)
sparkline(points:[{x, y}], {w=96, h=40, area=true, className='', ariaLabel='Verlauf'}) → <svg class="chart sparkline" style="width:wpx;height:hpx"> | null (< 2 points)   // mini line without axes/labels/dots: turquoise 1.75 px + optional .chart-area.is-grad gradient; no user any more (no Dex card, no Heute card)
   // the size is set inline from w/h (app.css only adds .sparkline { flex: none }) – views need no size rule
svgBars(values:[{v, label, short, accent, outline}] | numbers, {w, h, max, goal, goalLabel, emptyText, yFormat, minPoints, className, bubble, yLabels, goalDodge, xLabels, xFormat})
   // bars = 6–12 px pills (rx = w/2) on a full-height .chart-track: past --muted .5, accent lime, outline turquoise, accent+outline lime; the smallest value is a round dot
   // bubble=true (over the outline bar, else the last; fn(d, i) → text; false = none; empty bar → no bubble); yLabels (default only without bubble: max/0, padL 28); goalDodge 'left' | 'hide'
   // xLabels default first/last | 'all'/'each' (one per bar, xFormat(d, i) default d.short ?? d.label, current .chart-label.is-current ink 700, thinned to every n-th counted from the current) | false
```
CSS helpers in app.css: `.stack .stack-xs .stack-lg .hstack .hstack.between .grow .grid-2 .grid-3 .divider .muted .muted-strong .caption .micro .tnum .semibold .center .ellipsis .tag .tag.accent .pill .pill.cta .dot-accent .daybox(.trained .today .future .pop .daybox-lg) .track>.fill(.accent .over) .level-bar .shimmer .spinner .photo-hero .photo-card .scroll-x .field input.field .field-label .text-input-inline .list .chip-action .stat-grid` (`.between` exists only as `.hstack.between`; `.stack-xs` = gap 4; `.pill.cta` = turquoise soft, trend up). (The legacy aliases `.big-number`/`.mid-number`, `.chip-icon` and `.ring-progress` were removed – use `.number-xl`/`.number-lg`, `.chip > .icon`, `.ring-fill`.) `.grid-2 .divider .photo-card .scroll-x` currently have no user and are kept deliberately as core utilities (marked in app.css) – do not re-create them per view; `.card.grad-accent` is used by the dexDetail level card (`.card.grad-accent.dex-level`).
More app.css classes for views: type `.eyebrow` (13/600 sentence case, ink .8; `.label` stays for sub lines) · `.section-title` · `.text-link` (15/600 turquoise) · cards `.card.insight` + `.insight-text`/`.insight-title`/`.insight-sub`/`.insight-chev` (hint card: 36 px iconRing, 15/700 title, 13 sub, chevron; a button or `.tappable`) · `.card.tight` (= `.card`) · `.card.flush` · colour `.cta-text` `.accent-text` · buttons `.btn-destructive` (alias `.btn-text.btn-ink`) · chips `.chip.accent` (single done chip) `.chips-accent` `.chips-scroll` `.chip-sub` (13/600) `.chip-photo` (20 px) `.chips-fit` · tiles/bars `.stat-icon.is-reached` `.stat-check` `.stat-tile.over` `.goalbar.over` · structure `.overline-group` `.chart-head` `.chart-empty` `.sub-unit` · controls `.stepper-xl` `.stepper-tiles` `.ring.level`/`.ring.on-grad` `.header-compact`.

Redesign additions in ui.js / app.css (Phase 1; signatures per Redesign-Spec §2 – on details ui.js wins): `glow(pageEl, 'cta'|'accent', {x, y})` · `label(text, className)` → `span.label` · `ring({value, max, size=56, stroke=6, text, reached, className, ariaLabel}) → {el, set(value, max, text), setReached(bool)}` (`.ring.reached` / `.ring.level` = lime, on hero tiles `--ring-fill-accent`; `.ring.on-grad` = white) · `iconRing(name, {size=36, kind:'neutral'|'cta'|'accent', iconSize=null, stroke=2, className})` → `span.icon-ring[.cta|.accent]` (aria-hidden; glyph = round(size × 0.5), the check glyph round(size × 0.7): 18 → 13, 20 → 14, 22 → 15, 36 → 25; on `.card.hero` / `.stat-tile.hero` / `.toast` the discs keep the brand fill with `--on-cta` / `--on-accent`) · `dateStrip({days:[{date, weekday, num, code, trained, today, future}], onSelect}) → {el, update(days)}` (`button.datestrip-day[.trained|.today|.future|.pop]`, 58 px, radius 16, `--surface`; trained = neutral surface with the code (or •) in lime ink `--accent-text` 900; today = `box-shadow: 0 0 0 2px var(--ring-gap, var(--bg)), 0 0 0 4px var(--cta)` (`--ring-gap` = `--surface` in cards/sheets), aria-current="date"; future = transparent + 1 px hairline outline, muted text, disabled without dimming (opacity 1), no onSelect; the full lime fill stays for `.daybox.trained` in the calendar) · `micButton({onToggle, label='Sprachnotiz'}) → {el, set('idle'|'listening'|'off'), get()}` · `countTo(el, to, {from, ms=400, format}) → cancel()` (cancel jumps to the target; without `from` it starts at the element's last countTo value) · `setLoading(btn, on)` · `header({…, nav:{onPrev, onNext, prevLabel, nextLabel, prevDisabled, nextDisabled}})` · `statTile({…, unit, icon, hero, reached, progress})` · `goalBar({…, pill})` · `svgLine(points, {…, area})` · `button(label, {kind:'ghost'})` · ICONS `mic micOff keyboard fire bowl wave`. New classes: `.display .label .number-xl .number-lg .number-md .title .card.hero .card.grad-cta/.grad-accent .stat-tile.hero/.reached .stat-bar .stat-unit .btn-ghost .is-loading .icon-btn.cta/.lg/.translucent .float-cta .page.has-float-cta .sr-only .ring .icon-ring .datestrip .pill.on-grad/.on-grad-light/.accent .chart-area .chart-overlay-end .mic-btn/.mic-pulse .header-nav/.header-chev .goalbar-pill`. Label pills: `.pill.on-grad` (white on black .28, dark gradients), `.pill.on-grad-light` (ink on white .18, light gradients – Dex group cards) and `.pill.accent` (lime; the streak pill, text = `insights.streakText(weekStreak())` „3 Wochen in Folge“, uppercase via `.pill`, from 2 weeks on Heute (header sub-line next to the date) and Kalender) all share 11 px/700, +0.08em, uppercase – app text only, never user text. `dateStrip.update()` keeps a newly trained day's `.pop` for ~700 ms across consecutive updates (one set triggers sets + workoutDays events), so views just call `update(days)` on every render. View CSS sets font sizes only via `--fs-*` (11 label · 13 caption · 15 body · 17 row · 20 title · 24 sheet · 28 num-sm · 34 num-lg · 40 num · 52 display · 60 num-xl, plus `--fs-value` 52 and `--fs-value-xl` 60; ≤ 360 px: display 44, num 30, value 40, value-xl 44; ≤ 340 px: display 40, num 28), weights only 400/600/700/900, heights `--h-tag` 22 / `--h-chip` 34 / `--h-ctl` 40, spacing `--inset` 16 and `--sheet-gap` 16, and uses lime only in the three forms of the colour contract (`--accent-soft` only as glow; `--cta-soft` may be a surface). View CSS carries no colour values (only `css/app.css` and `css/scan.css` may; exception approved by the orchestrator: the six group palettes of the tinted Dex cards in `css/dex.css`).
Twist additions (core, app.css): `.toast-rich` (grid eyebrow · text · sub | action) and `.toast-record` (lime record card, turquoise edge glow fading in over 2.5 s; reduced-motion static) · `.rest-pill[.in|.rest-done|.no-pulse|.is-confirm|.is-accent|.hidden]`, height `--rest-pill-h`: ONE glass surface for running AND elapsed (the tab pill's recipe: color-mix `--surface` 82 % + saturate 180 % + blur 20px under `@supports`, opaque `--surface` otherwise, not for `.is-accent`; 2 px `--bg` ring + `--shadow-float`), with `.rest-pill-ring` (36 px ring, `.ring-track/.ring-fill`, dashoffset set by JS – no CSS animation), `.rest-pill-text` (+ `.rest-pill-machine`), `.rest-pill-again` = turquoise capsule „+ Satz“ (`--cta` / `--on-cta`, height `--rest-ctl-h` 40, compact 36, 44 px hit area), `.icon-btn.rest-pill-close` (`--rest-close` 36, compact 32); `.rest-done` („Weiter!“) has no own surface – only the lime check ring `.rest-pill-check` pulses 3× (`restCheck` 600 ms in scan.css; `.no-pulse` suppresses it); only record/level/badge confirmations (`.is-accent`) use the lime gradient · `.chart-overlay` / `.chart-overlay.chart-forecast` · `.no-caps` (user text inside a `.label` line, e.g. the machine name in the record eyebrow: `el('span', { class: 'no-caps' }, machine.name)`) · body variables `--lift` / `--lift-pill` (see "View contract"). Core also checked every Phase-1 ui.js function against app.css (ring, statTile bar/icon/check, goalBar pill, header nav, dateStrip, iconRing, micButton, setLoading, emptyState icon ring, settingRow icon, el() custom properties): the DOM structure in ui.js is authoritative and the CSS matches it.

### format.js · dates.js · constants.js
```js
// ONE formatter per quantity – views build no copies
fmtNum(x, digits) · fmtInt · fmtKg · fmtKgDelta · fmtKcal · fmtG(x, digits) · fmtPct(frac) · fmtDuration(sec) · parseNum(str) · round1 · clamp · truncate(s, n=16)
fmtSet(weight, reps, long=false)   // compact '80 × 10' (U+202F around ×) wherever the set stands next to other content (rows with a set count, chips, Dex cards, picker, rest pill);
   // long '80 kg × 10' where it stands alone (headers 'Rekord 72,5 kg × 8', cards, toasts, morph); weight 0 → compact '12 Wdh.', long 'Körpergewicht × 12'; Cardio → setFeedback.fmtSetFor
compactSets(text)   // rewrites long sets inside a text to the compact form (rest pill) · fmtNumFixed(x, digits=1) '82,0' (never '-0,0')
roundMacro(g) (≥ 10 g integer, else 1 decimal) · fmtMacroNum '28' / '6,8' · fmtMacro '28 g' · fmtGrams(g, unit='g') · sumShown(list, key='protein')
VOLUME_T_FROM = 10000 · fmtVolumeParts(kg, {tons}) → {value, unit} · fmtVolume(kg, {tons}) · fmtMinutes(n) '25 min'
fmtBodyNum '82,0' · fmtBodyKg '82,0 kg' · fmtBodyDelta '+0,3 kg' / '−1,0 kg' / '±0,0 kg'
APPROX ('≈' + U+202F) · ELLIPSIS (U+00A0 + '…') · fmtOver(n, unit='', digits=0) '+90 kcal über'
shortName(name, {max=18, dish=false, mark=false}) · recentLabel(item, {max=18}) → {name, sub, meal, photo}
fmtWhen(key, {cap=false, ref}) (alias fmtRelDay)   // 'heute' · 'gestern' · 'vor 3 Tagen' (2–6) · '16. Dez.' (≥ 7 days, + year if different) · future 'morgen' / '27. Dez.'; cap: true at line start
dayKey(date) · today() · parseDay(key) · addDays(key, n) · diffDays(a, b) · isFuture · isToday · weekdayIndex(key) (0=Mo) · startOfWeek · weekDays(key) → 7 keys · weekKey · weekNumber
monthGrid(year, month0) → cells (key|null) in rows of 7 · monthKey(key) · fmtMonthTitle(year, month0) · fmtDay(key, {weekday=true, year='auto'}) → 'Di, 23. Dez.' · fmtRel(key) (legacy, no caller – use fmtWhen) · fmtDayTitle(key) → 'Heute'|'Gestern'|'Mo, 22. Dez.' (list section heads) · fmtTime(ts) · lastWeeks(n) · WEEKDAYS_SHORT · MONTHS · MONTHS_SHORT
MUSCLES · MUSCLE_GROUPS [{id,label,muscles}] · groupsOf(machine) · groupOfMuscle · CATEGORIES · TRAINING_TYPES [{id,label,code}] · typeById · typeLabel · typeCode
   // push Push PU · pull Pull PL · legs Beine BE · upper Oberkörper OB · full Ganzkörper GK · cardio Cardio CA · other Andere AN – codes are never a weekday or a word; only the id is stored
PUSH_MUSCLES · PULL_MUSCLES · LEG_MUSCLES · MEALS [{id,label}] · mealLabel · autoMeal(date) · PORTIONS [0.5, 1, 1.5, 2] (meal-sheet portion segmented ½ | 1 | 1½ | 2) · nameNorm(s) · STANDARD_MACHINES [{name, muscles, category}] · LIMITS {weight 0–500, reps 1–100, grams 1–5000, kcal 0–5000, bodyKg 30–300}
INSTALL_STEPS [{n, text, icon}]   // 3 Safari steps „Teilen“ (share) · „Zum Home-Bildschirm“ (plusSquare) · „Hinzufügen“ (check) – rendered by the Heute install card and the Profil install sheet
VERSION = '1.1.0'   // single source of the app version: app.js re-exports it as APP_VERSION, settings.js shows it under „App“, package.json mirrors it (bump all three together with the SW cache name `CACHE` in sw.js, currently 'gymdex-v10' – bumped on every release)
```

### ai.js · camera.js · barcode.js · off.js · img.js
```js
aiStatus() → {provider, enabled, configured, online, ready}
class AIError(code, message) · aiMessages   // codes: 'nokey' „Kein KI-Schlüssel hinterlegt“ · 'off' „KI-Erkennung ist ausgeschaltet“ · 'offline' „Keine Verbindung“ (also any non-AIError failure)
   // · 'auth' (HTTP 401/403; Gemini also 400) · 'quota' (429) · 'timeout' · 'parse' · 'http' · 'model' (404)
await vision({ prompt, image, timeoutMs = 8000, maxTokens = 600, json = true, ignoreOff = false })   // the one request path: Gemini tries settings.ai.model, then gemini-2.5-flash → gemini-2.5-flash-lite → gemini-2.0-flash
   // (next model on model/quota/parse; JSON mode, thinkingBudget 0 on 2.5); Anthropic uses settings.ai.model || 'claude-haiku-5-5'
await identifyMachine(aiImageDataURL, knownMachines) → {matchId|null, name, category, muscles[], confidence 0..1, alternatives:[{matchId|null, name}] (≤ 3)}   // 9 s / 800 tokens; throws AIError {code, message(German)}
await estimateMeal({ image = null, note = '', previous = [], answers = [], recentFoods = [] })   // a plain string argument = image only (legacy call)
   → { name (≤ 40), items:[{ name, grams, kcal, protein, carbs, fat, confidence }] (≤ 12), confidence 0..1, question|null (≤ 80 chars), options[] (≤ 4 × 24 chars) }
     + grams/kcal/protein/carbs/fat = itemTotals(items) for legacy callers (the meal sheet sums with nutrition.itemTotals itself)
   // image or note required (else AIError 'parse'); vision timeout 12 s / 900 tokens; the note beats the photo; items with edited=true in `previous` keep name+grams
   // (re-enforce client-side, Redesign §4.2.6); recentFoods = stats.recentFoods() items or plain names; Gemini and Anthropic get the identical prompt; image and note are never logged
normalizeMealResult(raw) → same shape   // pure, deterministic post-processing: numbers ≥ 0, grams 1–5000, nameless items dropped, ≤ 12, per-item kcal vs 4P+4C+9F (> 50 % off → recomputed), confidences clamped, trims
mealPrompt(input) → string              // prompt builder (exported for tests only)
await readNutritionLabel(dataURL) → {name, brand, per100, servingG}   // 10 s / 300 tokens
await testKey() → {ok, message}   // 8 s / 20 tokens, works with useAI off (ignoreOff); ok message „Aktiv“
isCameraSupported() · await startCamera(videoEl) → stream (throws on denial) · stopCamera() · isRunning() · torchSupported() · await setTorch(on)
captureFrame(videoEl, {max, quality}) → dataURL · await captureAll(videoElOrDataURL) → {photo (1024), thumb (256 square), aiImage (768)} · getStream() → the live MediaStream (or null) · startCamera ignores a late getUserMedia result after stop/restart (generation counter)
await startBarcodeScan(videoEl, {onCode(code), onError}) → {pause(), resume(), stop(), paused}   // EAN/UPC only, 2 identical reads, 2 s debounce
await decodeImage(dataURL) → code|null · isValidBarcode(code)
await lookupBarcode(code) → product|null (throws on network error) · await searchFoods(query) → products[] · macrosFor(per100, grams) → {kcal, protein, carbs, fat}
await fileToDataURL(file, {max, quality}) · await resizeDataURL(dataURL, {max, quality}) · await makeThumb(dataURL, size, quality) · dataURLParts(dataURL) → {mime, base64}
```

### speech.js – Sprachnotiz (Redesign §4.6; text only, no audio upload)
```js
speechSupported() → bool          // SpeechRecognition || webkitSpeechRecognition
dictate({ lang = 'de-DE', onInterim, onFinal, onEnd, onError, startTimeoutMs = 4000, maxMs = 20000 }) → { stop(), abort() }
```
* `continuous: false`, `interimResults: true`, `maxAlternatives: 1`; one dictation at a time (a second call gets `onError('busy')`).
* `onInterim(text)` = running text (finished sentences + interim) for live display · `onFinal(text)` = one finished sentence (append to the note with a space) · `onEnd(finalText)` fires exactly once at the end, also after an error (`finalText` = all finished sentences, `''` on failure).
* `onError(code)` at most once, `code ∈ 'unsupported' | 'not-allowed' | 'no-speech' | 'audio-capture' | 'network' | 'aborted' | 'busy' | 'silent'`. `startTimeoutMs` without any `onaudiostart`/`onresult` → `abort()` + `'silent'` (typical in the standalone PWA); `maxMs` → `stop()`. Own `stop()`/`abort()` calls never report `'aborted'`; `visibilitychange` → hidden aborts automatically (text so far is kept, `onEnd` follows); if the browser never fires `onend` after stop/abort, `onEnd` is forced after 3 s / 1.5 s.
* Caller rules (mealSheet, scan): `stopCamera()` before `dictate()` (iOS allows one audio/video session), `haptic()`, mic button → `listening`; `onEnd` → mic `idle` (never override a mic that `onError` set to `off`), restart the camera when no sheet is open, trigger the re-estimate (debounce 400 ms). Fallbacks: `unsupported`/`not-allowed`/`audio-capture`/`network` → mic `off`, focus the text field, `toast('Diktat über die Tastatur (Mikrofon-Taste)')` once per session; `silent` → same, but the button stays visible; `no-speech` → quietly back to `idle`. The text field always exists, so iOS keyboard dictation covers every case.

### insights.js – pure evaluations (Twist §2/§3/§6/§8/§9/§12), memoized, no DOM
`today` (`'YYYY-MM-DD'`) and `now` (`Date`) are always injectable; the memo is cleared on `change` of sets/machines/workoutDays/weights/foodEntries/foods/settings/all. Everything runs in node (`tools/test-core.mjs`).
```js
TYPE_GROUPS   // { push:['chest','shoulders','arms'], pull:['back','arms'], legs:['legs'], upper:[…], full:[…] } – muscle groups per training type
suggestNextType(today = todayStr()) → { type, lastType, lastDate, reason:'pattern'|'rotation'|'always', machines:[{id, name, weight, reps}] } | null
   // null when today already has sets or a day type, or without history; cardio/other days are skipped; pattern = most frequent successor of the last type in the last 8 weeks (≥ 2 transitions),
   // else rotation (history with upper → upper ↔ legs, else push → pull → legs → push), only full → 'always'; machines = up to 3 machines of the last session of that type, prefilled via prefillFor. Hint only, never set automatically.
progressionFor(machineId, date = todayStr()) → { same:{weight, reps}, next:{weight, reps}, reached } | null
   // reached = a set of that machine on `date` already has weight ≥ next.weight AND reps ≥ next.reps (UI „✓ 82,5 × 8 geschafft“ instead of „↑“; the next step counts from the next training)
   // null without an earlier session / Cardio / unknown machine; base = best set of lastSessionBefore(date): highest e1RM, sets without e1RM by weight × reps, then reps, then later ts; next = weight rounded to the step + step (machine.stepKg ?? settings.stepKg ?? 2.5), cap LIMITS.weight.max → +1 rep; bodyweight (0) → +1 rep (max 100)
weightForecast(today = todayStr()) → { perWeek, perDay, n, spanDays, startDate, startKg, targetKg|null, weeksToGoal|null, reachDate|null, text } | null
   // regression over daily means of the last 28 days (n ≥ 6, span ≥ 14 d), fallback 14 days (n ≥ 5), else null; start = avg7 at the last entry day; forecast only with a target, |perWeek| ≥ 0.1, trend towards the target, ≤ 52 weeks;
   // text 'Ziel 78 kg voraussichtlich in 6 Wochen' | 'Trend +0,2 kg/Woche' | 'Stabil · ±0,0 kg/Woche'
monthStats('YYYY-MM') → { trainings, sets, volume, avgVolume, prs, lastPrMachine|null, machines }
   // trainings = days with sets or a type; volume excludes Cardio; avgVolume = round(volume / trainings) (0 without trainings); prs = PR sets of the month;
   // lastPrMachine = name of the machine of the latest PR (by date, then ts) | null; machines = NUMBER of distinct machines
weekGroupSets(today = todayStr()) → { [groupId]: sets this week }   // one set counts once per group of its machine (groupsOf); all MUSCLE_GROUPS incl. cardio; feeds the Dex chip aria-labels and the filtered header sub-line (no visible counters)
mainGroup(machine) → groupId | null   // most muscles, tie → group of muscles[0]; Cardio via category; no muscles → null (Dex card tint)
weekInsight(today = todayStr()) → { rule:1|2|3|4, text, href, group|null } | null   // null when there are no sets and no typed day
   // 1 'Rekord heute: <name ≤ 20> 85 kg' (weight 0 → '12 Wdh.', Cardio '25 min'; /dex/:id) · 2 'Wochenziel erreicht[ · n Wochen in Folge]' (/kalender)
   // · 3 'Diese Woche noch nicht: Beine' (/dex, group): only non-cardio groups without a set this week but with ≥ 1 set in the last 28 days, most-used first; suppressed when suggestNextType covers the group
   // · 4 '3 von 4 diese Woche', or '3 von 4 Trainings – eins fehlt noch' when exactly one is missing (/kalender); Heute turns only rules 1 and 3 into a card
WEEK_GOAL_REACHED = 'Wochenziel erreicht' · streakText(n) → '3 Wochen in Folge' | null (n < 2) · weekGoalText(done, goal) → WEEK_GOAL_REACHED when goal > 0 and done ≥ goal, else '3 von 4 Tagen' (goal 1 → '0 von 1 Tag')
   // the single wording source for Heute (week ring aria-label, streak pill) and Kalender (week card, week check aria-labels)
proteinHint(date = todayStr(), now = new Date()) → { remaining, food|null, grams|null, protein|null } | null   // null without a protein goal, < 10 g remaining, or from 22:00 when date is now's day; candidates 10–95 g/100 g ranked by 30-day frequency then lastUsed; grams = remaining/p100·100 rounded to 10, clamped 50–400
levelEta(machineId, today = todayStr()) → { level, xpMissing = max(1, level.next − xp), sessionsEta|null } | null   // null when the machine is missing
   // sessionsEta = ⌈xpMissing / Ø XP of the last 5 COMPLETED sessions (date < today)⌉, null below 3 such sessions or Ø 0; dexDetail shows „Noch ≈ 5 Trainings bis Level 5“ only up to 10, else „659 XP bis Level 5“
```

## Shared component contracts (each owned by one agent, used by several)

### `js/components/setSheet.js` — owner **scan** (SPEC §2.3)
```js
export function openSetSheet({
  machineId = null,          // existing machine (an unknown id is dropped), or
  newMachine = null,         // { name, muscles, category } for a machine that does not exist yet (created on first save; muscles/category filtered, default category 'Maschine')
  photo = null, thumb = null, aiImage = null,   // fresh photo (DataURLs) – becomes the card image on save if the machine has none
  date = today(),            // target day (backfill when not today); invalid or future → today()
  status = 'manual',         // 'manual' | 'recognized' | 'unsure' | 'new' | 'recognizing'; with a machineId only 'recognized' | 'unsure' | 'manual', newMachine → 'new'
  alternatives = [],         // [{ matchId|null, name }] from the AI
  onSaved = null,            // (logSetResult) => void   called after every saved set (only after logSet)
  onClose = null,            // () => void
} = {}) → Object.assign(handle, { setRecognition(result | null, { caption }?) })
   // sheet = openSheet({ size:'auto', showClose:false, className:'sset-sheet', onClose }); no machine → the picker opens next frame, closing it without a pick closes the sheet
   // setRecognition acts only while recognizing, the sheet is open and the user has not picked (late answers are ignored): null → picker with the default caption
   // „KI nicht erreichbar – wähle selbst“ (caption: null = no line); neither matchId nor name → „Keine Maschine erkannt – wähle selbst“; matchId with confidence ≥ 0.7 → 'recognized',
   // below → 'unsure' (match prepended to the alternatives); a name matching by nameNorm → 'recognized', else 'new' (STANDARD_MACHINES fills muscles/category)
```
Layout, top to bottom:
* Head (no „Ändern“): thumb 44 r12 · `.sset-name-btn` name + chevronDown (aria „<Name>, andere Maschine wählen“) → picker · `.sset-sub` „Level 3 · Rekord 65 kg × 8“ (short „Level 3 · PR 65 × 8“ at ≤ 360 px, `.is-tight` or next to a tag; the value never truncates) · iconButton 'more' (aria „Mehr“) · „Fertig“ (`.sset-done`). Tags only „Erkenne …“ / „Unsicher“ / „Neu“. Recognizing: shimmer „Erkenne Maschine …“ + „Selbst wählen“. New: input „Name der Maschine“ + „Vorhandene wählen“ + `.sset-dup` „„X“ gibt es schon – der Satz landet dort.“ and chips „Muskeln“ (13, multi) / „Kategorie“. Unsure: alternatives row ≤ 3 + „Andere …“ (→ picker).
* Context groups (`ui.overline` over `.sset-ctx-chips`): „VORSCHLAG“ `.sset-chip-up` „↑ 82,5 × 8“ (progressionFor, not cardio; `.is-applied` while its values are set, `.is-done` „✓“ when reached) · „LETZTES MAL · <fmtWhen>“ ≤ 6 chips + „+n“. Tapping a chip copies its values.
* Values: `ui.stepperTiles` `.sset-tiles`, prefill `prefillFor(machineId, sheet date)` (default 20 × 10, cardio 5 × 20); titles „Gewicht · kg“ / „Körpergewicht“ (0 kg) / „Wiederholungen“, cardio „Stufe“ / „Minuten“ (steps 1 / 5); step tag „± 2,5“ (stepOptions [1, 2.5, 5] → machine.stepKg).
* Sets of the SHEET DATE: overline fmtDayTitle over ONE `.chips.chips-scroll.sset-sets-chips` row (fmtSetFor short, newest right, glides to the end); `.chip.accent` = the recordId set (not while editing), `.tag.accent` „PR“ on prIds; a new set appears with `.pop`; a new or changed set carries `.is-new` (`--accent-line`) for 5 s (the record set keeps `.accent`); a tap toggles edit (aria-pressed, turquoise).
* Footer: primary `.btn-lg` full „Satz 3 speichern“ / editing „Satz 2 ändern“ / recognizing disabled „Erkenne …“; foot row `.sset-foot-row` (40 px, always present): status = `.sset-rest-ring` 22 + `.sset-foot-time` „1:29“ („Pause“ sr-only), or „Letzter Satz vor 2:10“ (< 30 min), or „Nachtrag · Gestern“; `.sset-undo` „Rückgängig“ for 5 s; while editing „Löschen“ (destructive) / „Abbrechen“.

Save: snapshotBefore → logSet → ONE footer morph (1200 ms; record = trophy, two lines „Neuer Rekord“ (+ „· Level 6“) over „72,5 kg × 8“; level-up = arrowUp „Gespeichert · 70 × 8“ over „Level 6 erreicht“; otherwise ✓ „Gespeichert · 70 kg × 8“) → `restTimer.start({ machineId, setId, weight, reps, durationSec: settings.restSec })` (only for today) → `setFeedback.afterSave(res, before, { onUndo: undoSave, notify: restTimer.confirm })` → `onSaved(res)`; the confirmation lands in the rest pill once the sheet closes (without a pill: setFeedback's toast). Saving an edit → morph „Geändert · 70 kg × 8“ + 5 s undo. Delete → toast eyebrow „GELÖSCHT · <Maschine>“ + pillText + Rückgängig → restoreSet. ··· menu (auto sheet, title = machine name or „Neue Maschine“, `fixSheetClose`, iconRing 36 rows): „Andere Maschine wählen“ (dumbbell) · „Als Kartenbild verwenden“ (image, meta „Das neue Foto wird die Karte im Dex“; only with a fresh photo and a different existing card image) → toast „Kartenbild aktualisiert“ + Rückgängig · „Datum ändern“ (calendar, meta fmtDayTitle, date input max today) · „Letzten Satz löschen“ (trash, meta long set; only when the day has a set). Works from any screen.

### `js/components/machinePicker.js` — owner **scan** (SPEC §2.4)
```js
export function openMachinePicker({
  photo = null,              // DataURL preview + „Welche Maschine ist das?“
  alternatives = [],         // AI alternatives (row „VORSCHLÄGE“)
  exclude = [],              // machine ids to hide (merge use case) – also hides AI alternatives and blocks a duplicate redirect
  title = null,              // with a photo it replaces „Welche Maschine ist das?“; without a photo it is the sheet title (default „Maschine wählen“)
  caption = null,            // hint under the question (alone at the top without a photo)
  onPick = null,             // ({ machineId }) | ({ newMachine: { name || 'Unbenannte Maschine', muscles, category } }) => void   (sheet closes itself before calling)
} = {}) → sheetHandle        // openSheet({ size:'full', className:'mpick-sheet' }); never creates anything: nameNorm match → { machineId }, else newMachine (muscles/category from STANDARD_MACHINES)
export function fixSheetClose(handle)   // a short tap on × closes the sheet even when the header captured the pointer (core swipe gap); used by the setSheet ··· menu and the scanner code sheet
```
Top to bottom: `.mpick-head` (photo 72 + question + caption) · „VORSCHLÄGE“ `.mpick-alts` · `.mpick-search` (lens + `.field` type=search „Maschine suchen …“; matches name/muscles/aliases) · list. With a query: hits sorted by name (or „Keine Maschine gefunden.“), always followed by secondary „„q“ neu anlegen“. Without a query: „ZULETZT“ `.mpick-grid` ≤ 6 (`.mpick-tile`, thumb 56 r16, 2-line name; only with ≥ 8 machines), then `.mpick-group` overlines via `insights.mainGroup` (+ „Sonstiges“). Rows: thumb 44 r12, no chevron, meta „Level 4 · 70 × 8 · heute“ / „12 Wdh.“ / „Stufe 8 · 20 min“ (level 0: only „25 min“) / „Level 1 · noch kein Satz“. Footer „Neue Maschine“ (secondary, plus, full) → standard mode: search hidden; `.mpick-own` „Eigener Name …“ + „Weiter“; the standard list minus owned names, grouped (meta = muscles); empty texts „Kein Standardname passt – „Weiter“ legt „q“ an.“ / „Alle Standard-Maschinen sind schon angelegt – tipp einen eigenen Namen ein.“; the footer becomes „Zurück zur Liste“ (text, chevronLeft). No machines at all → standard mode directly, no footer. Re-renders on machines/sets changes.

### `js/components/amountSheet.js` — owner **food** (SPEC §6.4)
```js
export function openAmountSheet({
  food = null,               // saved food (store record) – or null while loading / manual
  entry = null,              // existing foodEntry → edit mode; an entry with items[] returns openMealSheet({ entry, onSaved, onClose }) instead
  date = null,               // → entry.date || date || today()
  meal = null,               // → meal || entry.meal || autoMeal(now); an unknown id becomes 'snack'
  grams = null,              // start amount (Essen protein hint); prefill chain entry.grams → grams → food.lastGrams → servingG → 100, clamped to LIMITS.grams (1–5000)
  manual = false,            // start in manual mode (name + per-100 fields)
  barcode = null,            // attach to a manually created food
  loading = false,           // loading state until setFood/setManual is called
  onSaved = null,            // (entry) => void
  onClose = null,
} = {}) → sheetHandle & { setFood(food), setManual(hintText) }
// mode order: loading → manual flag → entry (edit) → food without per100.kcal (manual + hint „Keine Kalorienangabe – Werte eingeben“) → food (add) → no food (manual, „Lebensmittel anlegen“)
```
Layout: `openSheet({ title: '', size: 'auto', className: 'food-amount' })`; body `.food-amount-body` (gap `--sheet-gap`); stepper (size 'xl', unitInline, step 10) + preset chips form ONE block `.food-amount-ctl` (10 px gap); presets = `chips({ scroll: false, className: 'food-presets' })`, centred and wrapping, the chip equal to the current amount is pressed (`--cta-soft` fill + 1.5 px `--cta` ring); nutrient bar `.food-live` (`.two` when Profil hides KH/Fett, `.is-empty` shows „–“; cell `.food-live-cell` > `.food-live-num` (with `.food-live-unit` inside) + `.label`); meal pick `overline('Mahlzeit', chips)` + `.food-meal-pick`; footer `.food-foot`: primary on top, text/destructive button centred below; date caption `.food-for` „für Mo, 22. Dez.“; head extras `.food-title-brand`, `.food-title-img`, `.food-sheet-sub`, `.btn.food-head-edit`.
Edit: keeps the product header (title = product name + brand, 44 px image, per-100 line + „Bearbeiten“); primary „Speichern · 158 kcal“ (no meal target); saves `updateEntry(id, { meal, grams? })` – grams only when changed, an unchanged amount keeps the stored macros; toast eyebrow „Gespeichert · <Mahlzeit>“, text „158 kcal“, Rückgängig → restoreEntry(old). The title „Eintrag ändern“ appears only for quick entries without food (Name field + value tiles Kalorien/Protein/Kohlenhydrate/Fett). „Löschen“ = `button({ kind: 'destructive', icon: 'trash' })`, centred under the primary in `.food-foot` → removeEntry → toastDeleted → close('deleted').
Loading: title „Barcode erkannt“, shimmer `.food-sk` in place of the per-100 line (sr-only „Lade Produkt…“), disabled xl stepper, empty nutrient bar („–“), MAHLZEIT chips, disabled primary „Zu <Mahlzeit> hinzufügen“. `setFood(null)` → `setManual('Nicht gefunden – Werte eingeben')`; `setFood(food without kcal)` → manual mode + „Keine Kalorienangabe – Werte eingeben“, name/brand prefilled, barcode kept; `setManual(text)` shows the text in the `.food-hint` banner (info icon).
Shared food helpers exported from here (users: food.js, home.js, scan.js, addFoodSheet.js, mealSheet.js):
```js
toastAdded(entry)     // toast({ eyebrow „Hinzugefügt · <Mahlzeit>“, text „+158 kcal“ (source 'ai': „≈ 445 kcal“ without sign), sub „Skyr natur · 250 g“, Rückgängig → removeEntry })
toastDeleted(entry)   // „Gelöscht · <Mahlzeit>“ / „−158 kcal“ / sub, Rückgängig → restoreEntry
toastSub(name, meta = '') → span.food-toast-sub (.food-toast-name + .food-toast-meta „ · 3 Teile“), measured to fit; data-pill holds the short version for the rest pill
toastList(entries)    // sub line for several entries („Skyr natur, Banane und 4 weitere“ … „6 Einträge“)
per100Short(food, { basis = true })   // „63 kcal / 100 g · 11 g Protein“; basis false drops „/ 100 g“
per100Line(food, { carbsFat = true }) // „100 g: 63 kcal · 11 g Protein · 4 g KH · 0,2 g Fett“ · liveLine(per100, grams) „= 189 kcal · …“ (aria/legacy only)
setCtaLabel(btn, verb, kcal, { meal })   // „Zu Snacks hinzufügen · 158 kcal“ via .food-cta-long / .food-cta-short („Hinzufügen“ ≤ 360 px); without meal „Speichern · 158 kcal“; kcal ≤ 0 → verb only
foodGlyphName(x) → FOOD_GLYPHS key (fruit banana dairy bread cereal rice meat fish egg veg drink sweet nut) | 'sparkle' (AI without a match) | 'flash' (quick entry) | null – never 'mic'
foodGlyph(x, { size = 44, className = 'thumb food-thumb-44', phClass })   // .food-glyph tile (glyph = size/2); falls back to foodMonogram(name, …) (.food-mono, first letter), then foodPlaceholder
foodImage(src, className = 'food-head-img', phClass = 'food-head-ph', size = 56, fallback = null)   // lazy img; on error → fallback() or the placeholder
foodPlaceholder(size = 56, className = 'food-head-ph')   // utensils at 0.45 × size
fmtAmount(grams, unit = 'g') „300 g“ / „250 ml“ · entryLabel(e) „Skyr 300 g“ / „Döner 850 kcal“ (name ≤ 24 chars) · fixSheetClose(handle) (same workaround as machinePicker's; used by addFoodSheet)
```
They stay here (not in nutrition.js): they need ui/DOM, and nutrition.js must remain node-testable. home.js imports `toastAdded`, `foodGlyph` and `foodImage` directly and calls foodGlyph/foodImage while rendering the Heute food card (Zuletzt row), so a throw there breaks the Heute render; scan.js imports `openAmountSheet` and `toastAdded`.

### `js/components/addFoodSheet.js` — owner **food** (SPEC §6.3 / §6.5)
```js
export function openAddFoodSheet({ date = null, meal = null, segment = 'search' | 'quick', onSaved = null, prefill = null } = {}) → sheetHandle
// date → today(); an invalid meal → null (adds then use autoMeal)
// prefill = { name, kcal, protein, carbs, fat, grams, photoThumb } for the quick segment (from the meal sheet's „Selbst eintragen“, Redesign §4.2.8); all optional
```
Sheet `openSheet({ title: 'Essen hinzufügen', size: 'full', className: 'food-add' })`; body `.food-add-body`: „Foto schätzen“ (Redesign §3.9: `.btn-secondary.btn-full` above the segment, closes the sheet and navigates to `/scan/essen/:date/:meal`) → SegmentedControl „Suchen | Schnell“ → panel; the quick segment has no file input of its own. Footer per segment: Suchen = text button „Eigenes Lebensmittel anlegen“ (plus) → `openAmountSheet({ manual: true, date, meal, onSaved })`; Schnell = primary. `onSaved(entry)` fires only after a save through the Menge-Sheet or the Schnell primary; the sheet then closes (queueMicrotask). The row quick-add `.btn.btn-secondary.btn-sm.food-quick-add` „+ 300 g“ (lastGrams || servingG || 100) → addEntry + toastAdded + ✓ morph 900 ms; it does NOT call onSaved and keeps the sheet open. Search field autofocus after 320 ms (the app's only autofocus). Prefill: numbers rounded to integers (0-decimal steppers); KH/Fett expand when non-zero; caption „Aus der Foto-Schätzung übernommen · ca. 350 g – Werte prüfen, dann Hinzufügen.“ (the grams part only with grams); photoThumb shows as a 44 px thumb in `.food-quick-head` and is stored via `updateEntry(id, { photoThumb, source: 'manual' })`; `grams` is saved as entry.grams; never auto-saves.

### `js/components/mealSheet.js` — owner **food** (Redesign §4.2 / §4.3 / §4.7)
```js
export function openMealSheet({
  image = null,              // { photo, thumb, aiImage } from captureAll() – or null (note only / edit mode); a bare DataURL is accepted as photo + aiImage (normalizeImage)
  note = '',                 // dictated or typed note (highest-priority input for the AI); stays editable in the sheet
  date = today(), meal = null,   // target day and meal (null → autoMeal())
  entry = null,              // existing foodEntry with items[] → edit mode (kicker „Mahlzeit bearbeiten“, primary „Speichern · 445 kcal“, text „Löschen“)
  onSaved = null,            // (entry) => void   after addMealEntry / updateEntry
  onClose = null,            // () => void   on every close that did not save (scan restarts the camera; the note is kept there)
  restore = null,            // internal: snapshotOf(st) from the discard toast's „Rückgängig“ (same state, no new AI request)
} = {}) → { ...sheetHandle, close(reason) }   // openSheet({ className: 'meal-sheet', size: 'full' }); layout classes .meal-* live in css/meal.css (owner food, layout only, no colour values)
```
* Start: `!ai.enabled || !ai.configured` → manual mode; edit/restore → render only, no request; otherwise `estimate()`. With photo or note → loading: kicker „Erkenne Mahlzeit…“, two-line name shimmer, 3 `.meal-sk-row` skeletons in the name · stepper · kcal grid, add-row placeholder, PORTION disabled (`.is-loading`), total shimmer, primary disabled, „Selbst eintragen“ active. With neither → EMPTY STATE: sheet title = the question „Was hast du gegessen?“, `.meal-sheet.is-asking` = height auto (content height, max 92dvh − `--kb`); note field (placeholder „Sprich oder tipp – z. B. 2 Scheiben Vollkornbrot mit Hüttenkäse“); overline „Zuletzt“ = ≤ 4 rows from recentMeals, a tap adopts the whole meal (items, name, note, answers, portion, source, photo) without an AI call; overline „Zum Beispiel“ = ONE scrolling chip row `chips({ scroll: true, className: 'meal-quick-chips' })` „2 Käsebrote · Müsli mit Milch · Nudeln mit Tomatensoße“, a tap fills the note; footer primary „Schätzen“ (sparkle), enabled once the note has text – Enter (enterkeyhint go) and the end of a dictation also estimate. Entering or leaving the empty state glides the height (glideHeight, `.is-gliding`, 320 ms; none under reduced motion): the start height is set inline; growing to full height targets the CSS height itself (so a keyboard closing mid-glide is followed), shrinking into the empty state targets the content height in px; a fallback timer (2 × 320 + 200 ms) ends a glide without transitionend.
* Estimate: `estimateMeal({ image: aiImage, note, recentFoods })` with a request id (answers with a stale id are dropped); re-estimates pass `previous: items` and `answers`, items whose `nameNorm` matches an `edited` item keep its grams (mergeEstimate, client-side); at most one question with option chips + „Egal“ (max. two rounds); `micButton` + `dictate()` (re-estimate 400 ms after speech ends); confidence caption (≥ .7 none · .4–.7 „Grobe Schätzung – Gramm prüfen“ · < .4 „Unsicher – Sprachnotiz hilft“); meal chips.
* Items: row `.meal-item` > `.meal-item-inner`: name button (rename, maxlength 40) · `stepper({ size: 'sm', step: stepFor(grams), min: 5, max: 2000, decimals: 0, unit: 'g' })` (5 g below 50 g, else 10; re-set on change) · `.meal-item-kcal`; swipe left shows `.meal-item-delete` „Löschen“ at 88 px, ≥ 96 px deletes at once (no toast); max 12 items; after a re-estimate changed rows get `.meal-item-changed` for 1.5 s. Portion = `segmented` „½ | 1 | 1½ | 2“ (`.meal-portion-seg`) in overline „Portion“ (`.meal-portion`), NOT chips; reset to 1 after each AI answer; a change scales every item via `scaleItem(i, g, { mark: false })`. Total `.meal-total` (itemTotals, `countTo`) shows „≈“ (`.meal-total-approx`) only for source 'ai'; `.meal-macros` = Protein · KH · Fett.
* Primary `.meal-save`: add „Zu <Mahlzeit> hinzufügen · 445 kcal“ (`.meal-verb-long`; ≤ 360 px `.meal-verb-short` „Hinzufügen“), edit „Speichern · 445 kcal“; the kcal tail only when canSave (≥ 1 item, total > 0), otherwise disabled + `.meal-foot-hint` „Mindestens ein Bestandteil mit kcal“; during a re-estimate the label ends „· …“ (aria-busy) and a tap waits (setLoading) and saves with the new result, or nothing if it fails. Save = `addMealEntry({ items, name || 'Mahlzeit', note, answers, confidence, photoThumb, portion, date, meal, source })` – photoThumb = makeThumb(photo, 160, 0.6) started at open (without an own photo the adopted Zuletzt photo), source 'ai' after an AI answer, 'manual' without AI or for an adopted manual meal; sequence haptic → morph „Gespeichert“ 600 ms → close('saved') → toastAdded(saved) → onSaved(saved).
* Edit mode: `updateEntry(entry.id, { name, items, meal, note, answers, portion, confidence, source })` (a re-estimate makes source 'ai'); toast eyebrow „Gespeichert · <Mahlzeit>“, kcal („≈“ for ai), Rückgängig → restoreEntry(old). „Löschen“ = `button({ kind: 'destructive', icon: 'trash', className: 'meal-foot-text' })` → removeEntry → close('deleted') (onClose fires) → toastDeleted. Edit re-estimates send no image (note and answers only); with AI off the error is „KI aus – in Einstellungen aktivieren“ and the sheet stays in edit mode.
* Manual mode (`!enabled || !configured`; AI errors 'nokey'/'off' also switch to manual): kicker „Mahlzeit eintragen“, caption link „KI aus – in Einstellungen aktivieren“ (→ /einstellungen), mic off, note placeholder „Notiz (optional)“, saves with `source: 'manual'`. Offline is NOT manual: error „Keine Verbindung“ + „Nochmal“ (≤ 2 retries). Add affordance: empty list → ghost full `.btn.meal-add-first` „Bestandteil hinzufügen“ (dashed), otherwise text sm `.meal-add-btn` „Bestandteil“ (plus); AI ready → inline field „Was fehlt?“ + „Schätzen“ (appends „zusätzlich: …“ to the note and re-estimates); no AI → `.meal-form` mini form (Name; Gramm/kcal/Protein/KH/Fett via NumPad; kcal fallback 4·P + 4·KH + 9·F). Errors: „Keine Verbindung“, „KI-Antwort unlesbar“, else message || „KI-Dienst nicht erreichbar“; errors never close the sheet and never block saving (§4.7). Nothing recognised → kicker „Kein Essen erkannt“ + „Sprachnotiz hinzufügen oder neues Foto“ with „Neues Foto“ (→ close('retake')); without a photo the text is „Beschreibe das Essen genauer – Mengen helfen“. A re-estimate with no items → toast „Nichts Neues erkannt“, list kept.
* Discard: × / swipe / backdrop / Escape (result undefined) without saving, with ≥ 1 item (edit: only if mealSig changed) → toast eyebrow „Schätzung verworfen“ (AI result) / „Mahlzeit verworfen“ (manual or adopted) / „Änderungen verworfen“ (edit), unsigned kcal, sub „Name · 3 Teile“, „Rückgängig“ → `openMealSheet({ image, entry, onSaved, onClose, restore: snapshotOf(st) })`.
* Header: the sheet title is a quiet kicker 15/600 muted (`.meal-sheet:not(.is-asking) .sheet-title`): „Erkenne Mahlzeit…“ · „Mahlzeit erkannt“ · „Nicht erkannt“ · „Kein Essen erkannt“ · „Mahlzeit eintragen“ · „Mahlzeit bearbeiten“; the content title is the name `button.meal-name.title` (tap → input, maxlength 60, placeholder „Name der Mahlzeit“, fallback „Mahlzeit“).
* „Selbst eintragen“ (any time, also while loading) → `openAddFoodSheet({ segment: 'quick', date, meal, prefill })` with prefill = { name: meal name || first item name, kcal/protein/carbs/fat = itemTotals, grams = total grams || null, photoThumb (waits ≤ 400 ms) }; it aborts the request and dictation and closes this sheet with close('manual'); the add sheet's save is forwarded to onSaved, onClose runs only if the add sheet closes without saving (the scanner relies on this to restart the camera).
* `amountSheet` delegates entries with `items` to `openMealSheet({ entry, onSaved, onClose })`.

Exported pure, Node-testable helpers: `stepFor(g)` · `portionLabel(p)` („½“, „1½“) · `confidenceHint(c)` · `canSave(items)` · `applyPortion(items, from, to)` · `mergeEstimate(prev, next)` (edited grams kept by nameNorm, ≤ 12 items) · `changedFlags(prev, next)` · `macroLine(t)` „28 g P · 52 g KH · 6,8 g F“ · `macroNum(v)` · `recentMeals(entries, n = 4)` · `recentMealNames` · `recentMeta(e)` „Gestern · 3 Teile“ · `mealSig(s)` · `snapshotOf(s)` · `mealSub(e)` „3 Teile · 390 g · ≈ 445 kcal“ · `normalizeImage(image)` → { photo, thumb, aiImage } | null · `errorText(code, message)`.

### `js/components/restTimer.js` — owner **scan** (Twist §1)
```js
export function mount()                                   // once after store.init() (app.js, in try/catch): builds .rest-pill in #layer (z-index 25), restores localStorage 'gymdex.rest' via workout.restRestorable(saved, Date.now())
                                                          // (already elapsed → .rest-done + .no-pulse), subscribes store/router; the 1-s tick stops on visibilitychange → hidden and catches up from the timestamps when visible again
export function start({ machineId, setId, weight, reps, durationSec })   // after logSet for today (setSheet) or „+ Satz“: saves { machineId, setId, weight, reps, startTs, endTs }, ends any confirm / „Weiter!“ and restarts;
                                                          // missing ids or durationSec ≤ 0 (settings.restSec 0 = off) → stops a running pause
export function stop()                                    // pill hidden, storage cleared, tick off, body.rest-visible removed
export function isActive() → bool · remainingMs() → number · totalMs() → number   // remaining = workout.restRemaining(saved, Date.now()), 0 when inactive; totalMs = pause length (ring in the set-sheet footer)
export function confirm({ title = 'Gespeichert', sub = null, kind = 'saved'|'accent', icon = 'check', onUndo = null, ms = 4000, maxAgeMs = 10000, now = false }) → { dismiss } | null
   // morphs the visible pill to .is-confirm for ms (≥ 1.5 s): lime iconRing 36 with the icon glyph (check by default) + .rest-pill-msg + .rest-pill-undo „Rückgängig“ (armed after 450 ms); accent → .is-accent lime gradient;
   // under a sheet it is held while younger than maxAgeMs (now: true never waits); null without a pause, in the scanner, or where the pill stays hidden (foreign dexDetail; elapsed outside
   // heute/dex/dexDetail) → the caller shows its toast. Target of ui.setToastRouter in app.js (confirmations of every view); toast({ route: false }) opts out
export function subscribe(fn) → unsubscribe               // fn() on start, every tick, elapse and stop (scanner capsule)
export function current() → { machineId, weight, reps, remainingMs, totalMs, done } | null · openCurrent()   // openCurrent = tap on the pill
export function registerSheetOpener(fn)                  // setSheet.js registers its opener once at module load (tap on the pill → fn({ machineId })); without an opener the tap goes to /dex/:id. Needed because of the import direction (setSheet → restTimer, never back)
```
DOM: root role=status, aria-live=off, aria-label „Pause · <Maschine>“ / „Pause vorbei · <Maschine>“ · `span.rest-pill-dial` = `ui.ring({ size: 36, stroke: 3 })` (`.rest-pill-ring`, dashoffset set each tick – never keyframes) + `span.rest-pill-thumb` (24 px round machine thumb) · `.icon-ring.accent.rest-pill-check` (elapsed) / `.rest-pill-confirm-icon` (confirm) · `.rest-pill-text > .rest-pill-time` „1:12“ + `.rest-pill-sub` (`.rest-pill-machine` „Latzug“ · `.rest-pill-sep` · `.rest-pill-set` „70 × 8“; at ≤ 340 px only the set) · `.rest-pill-msg > .rest-pill-msg-title` + `.rest-pill-msg-sub` (aria-live polite) · `button.rest-pill-again` · `button.rest-pill-undo` · `.rest-pill-close`. Token sizes 56/40/36/20, compact 48/36/32/17.
Behaviour: the „+ Satz“ capsule (plus 18 + „Satz“; aria/title „Satz 80 kg × 8 nochmal speichern“) → `logSet` for today → `start(restSec)` → `setFeedback.afterSave(…, { notify: confirm })`, 300 ms double-tap lock; machine gone → `stop()`. × (aria „Pause ausblenden“) or swipe down > 28 px dismisses. Elapsed → `.rest-done` („Weiter!“, neutral glass, only the lime check pulses 3×; `.no-pulse` when restored or back from a confirm), removed 3 min after endTs (`DONE_KEEP_MS`) or on tap/swipe/next set; tapping an elapsed pill stops it, then opens the set sheet. Tap → opener({ machineId }), else /dex/:id. Hidden (`.hidden`) while `sheetCount() > 0`, on `body[data-view="scan"]` (the scanner shows its own `.scan-rest`), on a foreign dexDetail (route.params[0] ≠ machineId) and when elapsed outside heute/dex/dexDetail – re-checked on the document event `gymdex:sheet` from `ui.openSheet` (plus a click-capture fallback and the 1-s tick); `body.rest-visible` only while the pill is really visible (lifts the toast via `--lift`). `touch-action: none` comes from `.rest-pill` in app.css (swipe-down dismiss via pointer events). Stops on store `change` `{ store: 'sets', type: 'remove', key === setId }` (undo/delete), on `type 'clear' | 'import'` and when the machine is removed; re-renders on rename. Import direction: setSheet → restTimer → (workout, ui, setFeedback, store, router), never the other way round. The set sheet shows the running pause in its foot row (`.sset-rest-ring` 22 + `.sset-foot-time`, „Pause“ sr-only).

### `js/components/setFeedback.js` — owner **scan** (Twist §4)
```js
snapshotBefore(machineId) → { bestSet, bestE1RM:{value, date, set} }   // BEFORE logSet, copies from stats.machineStats (null values for new/unknown machines)
afterSave(res, before = null, { onUndo = null, notify = null } = {}) → { dismiss, undo }   // res = logSet result; haptic() (a PR adds a second haptic after 120 ms)
   // notify(msg) first (restTimer.confirm; msg = { kind, icon, title, sub (sets compact), onUndo, ms, maxAgeMs }); null → toast with pillText; undo = onUndo || undoLogSet(res) –
   // it frees the day for a new record card and cancels the badge timers of this set
   // normal: pill „Gespeichert“ / „Satz 5 · 67,5 × 8“ (+ date on backfill) – or toast eyebrow „GESPEICHERT · <Maschine>“, text „65 kg × 8“, sub „Satz 3“ (+ „· 22. Dez.“)
   // level-up: pill accent arrowUp „Level 4 erreicht“ – or the toast's badge line
   // first record per machine and day: pill accent trophy „Neuer Rekord“ („Rekord · Level 6“ with a level-up), sub „77,5 × 8 · +2,5 kg · e1RM 104 kg“, ms/maxAgeMs 5000 – or toast
   // kind 'record', eyebrow „REKORD · <Maschine>“ + badge, 5 s, text = the set long („80 kg × 8“; bodyweight compact „14 Wdh.“, the long form lost the number at 320 px); deltas „+2,5 kg“, „+2 Wdh.“ (same max weight, no e1RM), e1RM-only → text „e1RM 104 kg“, sub „+3 kg“,
   // cardio „+1 Stufe“ / „+2 Stufen“ / „+5 min“; further records that day → the saved variant with „· Rekord“
queueBadgeToasts(list, { startMs = 5200, gapMs = 4300, notify = null } = {}) → timer ids   // pill accent star „Neues Abzeichen“ / sub label, ms 4000, now: true; else toast „Abzeichen: <label>“ 4 s
eyebrowFor(prefix, name) → span „PREFIX · “ + name in .no-caps   // also the set sheet's „Gelöscht“ toast (an edit there confirms with the footer morph „Geändert · …“, no toast)
fmtSetFor(machine, weight, reps, long = false)   // = format.fmtSet „65 × 8“ / „65 kg × 8“; bodyweight „12 Wdh.“ / „Körpergewicht × 12“; cardio „St. 8 · 20 min“ / „Stufe 8 · 20 min“, level 0 (treadmill without a level) only „20 min“
```
Used by `setSheet.js` (notify: restTimer.confirm, onUndo: undoSave) and `restTimer.js` („+ Satz“, notify: confirm). Undo on the record card or in the pill stops the rest pill automatically via the sets-remove event.

### `js/components/daySheet.js` — owner **calendar** (SPEC §7 Tag-Sheet)
```js
export function openDaySheet(date = today(), { onChange = null } = {}) → sheetHandle   // a Date is accepted (→ dayKey); onChange() after any change (type/note/set)
```
Opened by the Kalender (non-future days only), the Heute date strip and Heute „Alle n anzeigen“. Sheet `openSheet({ title: fmtDay(date) + (today ? ' · Heute' : ''), size: 'half', className: 'daysheet-sheet', footer })`; at viewport height ≤ 700 px it sizes to its content (min 55dvh − `--kb`, max 100dvh − 220px − `--kb`). Future date: caption „Dieser Tag liegt noch in der Zukunft.“, no chips, no note, no footer.
* Chips `chips({ items: TRAINING_TYPES, accent: true, fit: true })` (lime = fact) in overline „Trainiert“ („Trainiert · automatisch erkannt“ for an inferred type). Tap → `workout.markDayType(date, id | null)`: tapping the selected chip unmarks when the day has no sets or a manual type, but pins an auto type as manual; toast `{ eyebrow, text, actionLabel: 'Rückgängig', onAction: restoreDay(date, r.prevCopy) }` („Tag markiert“ + type · „Automatisch erkannt“ + type · „Nicht trainiert“), the same wording as the Heute day chips; a day without sets auto-closes after 600 ms.
* Sets: ≥ 2 machines → `.daysheet-figs` (Volumen · Sätze · Maschinen) above `.daysheet-list`; 1 machine → overline `ui.dayMeta(sum, { rowsShowVolume: true })`; rows: 44 px thumb, meta `ui.machineMeta(stats.machineLine(g))`, right `line.right`; no chevron at ≤ 340 px wide (calendar.css – 320 px truncated every meta); tap → close + /dex/:id.
* Food row „Essen“ (`.daysheet-food`, utensils tile, meta „158 g Protein“, right kcal), only when entries exist.
* Note `input.field.daysheet-note` „Notiz hinzufügen…“ (maxlength 200): saves on blur, Enter and close via setDayNote; toast „Notiz gespeichert“ / „Notiz gelöscht“ + Rückgängig; an empty note on an otherwise empty day (no type, no sets) removes the record.
* Footer: primary (plus) „Satz loggen“ (today) / „Satz nachtragen“ → openMachinePicker → `openSetSheet({ machineId, newMachine, date, status: newMachine ? 'new' : 'manual', onSaved })`; there is no „+ Satz“ button.
* Re-renders on sets/workoutDays/foodEntries/machines changes (deferred while the note field has focus).

### `js/components/weightEntry.js` — owner **home** (SPEC §1.5 / §8.5)
```js
export function weightEntry({ date = today(), compact = false, manual = false, onSaved = null, onIdle = null } = {}) → { el, getDate(), isBusy(), value(), setDate(date), destroy() }
export function weightAction(text, { onClick, className }) → button.btn.btn-secondary.btn-sm.wentry-act   // grey pill; all words „Wie zuletzt“ / „Rückgängig“ / „Speichern“ stacked (span.wentry-act-word, inactive .is-ghost + aria-hidden) → fixed width
export function setWeightAction(btn, text)               // switches the visible word
export function weightReference(date = today()) → last entry before date | null
export function weightDeltaText(kg, date) → „+0,3 kg seit gestern“ · „−1,2 kg seit 3 Tagen“ · „+0,4 kg seit dem 16. Dez.“ · „Unverändert seit gestern“ · „Erster Eintrag“
export function saveWeight(date, kg) → { entry, previous, revert } | null   // null = invalid or unchanged
export { fmtBodyNum, fmtBodyKg, fmtBodyDelta } (core/format.js) · export { bodyGoal } (core/stats.js)   // transitional re-exports
```
Stepper ±0,1 kg (30–300), `fixed: true, unitInline: true` („81,1 kg“), size 'md' (compact) / 'xl' (manual) / 'lg'; prefill: the date's entry → nearest earlier → nearest later → 80. `manual` (Heute sheet „Gewicht eintragen“): no auto-save, `.wentry-hint` = live weightDeltaText; the caller reads `value()` and saves with `saveWeight`, `destroy()` discards the value. Auto (Gewicht screen): saves 1.2 s after the last change; `setDate()`, visibilitychange → hidden and `destroy()` flush at once. `isBusy()` = input pending, a save running, or the inline undo showing; `onIdle()` fires once nothing is pending. Saving today's value confirms inline, no toast: status `.wentry-status` „Heute gespeichert“ (other date „Gespeichert“, none „Noch nicht eingetragen“) with a lime `iconRing('check', { size: 20, kind: 'accent' })`, `.saved`, `.just` pop 600 ms; the action pill shows „Rückgängig“ for 5 s. A backfill (another date) or a flush on setDate/destroy → toast eyebrow „Nachgetragen · Mi, 23. Dez.“ (today „Gewicht gespeichert“), text „81,1 kg“, Rückgängig = revert. Action pill: „Wie zuletzt“ saves the reference value, „Speichern“ when there is no other entry at all (the reference is the nearest earlier, else the nearest later entry), hidden once the date has an entry. Heute builds its weight row – a row of the ONE card `.card.home-hints`, together with the install hint – from weightAction, saveWeight, weightReference and weightDeltaText.

## Scan view notes (owner scan)
* Route `#/scan/:mode/:date?/:meal?`: `params[0]` = `'maschine'` (default) | `'barcode'` | `'essen'`, `params[1]` optional target day, `params[2]` optional meal id (Essen only); `SegmentedControl` switches modes without re-creating the stream. Two flags keep the camera deliberately off (iOS allows one media session): `dictHold` while dictating, `sheetHold` while the meal sheet is open – `releaseCamera()` restarts it afterwards.
* Machine mode: shutter → `haptic()` → `captureAll(video)`; „Aus Fotos“ (`fileToDataURL` max 1024, quality 0.82) takes the same path. The frozen frame is shown, then `openSetSheet({ status: 'recognizing', photo, thumb, aiImage, date: today(), onClose: unfreeze })` → `identifyMachine(aiImage, store.state.machines)` (only if `aiStatus().ready`) → `handle.setRecognition(result)`. Not ready → `setRecognition(null, { caption: enabled && configured ? 'Offline – wähle selbst' : null })` (no key or AI off = no hint line); error/timeout → `setRecognition(null)` (default caption „KI nicht erreichbar – wähle selbst“); a result with neither matchId nor name → „Keine Maschine erkannt – wähle selbst“.
* Machine controls: left „Aus Fotos“ (image), centre shutter, right „Maschine wählen“ (list) → openMachinePicker → `openSetSheet({ machineId|newMachine, status: 'manual'|'new', date: today() })`; Zuletzt row `.scan-recent`: 4 machines (today's first, then recent), thumb 56 r16 → `openSetSheet({ machineId, status: 'manual', date: today() })`, hidden in Essen. The rest pill is hidden in the scanner and `restTimer.confirm()` returns null there (the toast sits above the camera bar); instead, while `restTimer.current()` is non-null, Maschine mode shows the capsule `button.scan-rest` above the Zuletzt row: `ui.ring` 20 + „Pause“ + „1:18“, elapsed `iconRing('check', { size: 20, kind: 'accent' })` + „Weiter!“ (`.is-done`); tap → `restTimer.openCurrent()`; updates via `restTimer.subscribe(renderRest)`, unsubscribed in cleanup. `.scan.has-rest` is set in every mode while a pause runs, so the fallback card does not jump.
* Barcode mode: `startBarcodeScan(video, { onCode })` → handleCode keeps digits only; `!isValidBarcode` → toast „Ungültiger Barcode“ and no sheet; then pauseScan → `store.foodByBarcode(code)` → found: `openAmountSheet({ food, date: targetDate, onSaved, onClose: resumeScan })`; else `const h = openAmountSheet({ loading: true, barcode: code, date: targetDate, onSaved, onClose: resumeScan })` then `lookupBarcode(code)` → a product without `per100.kcal` → `h.setFood(product)` unsaved (manual mode, name and brand prefilled), otherwise `h.setFood(saveFood(product))`; null or HTTP 404 → `h.setManual('Nicht gefunden – Werte eingeben')`, any other error → `h.setManual('Keine Verbindung – Werte eingeben')`. ZXing fails to start → toast „Barcode-Scanner nicht verfügbar – Code eingeben“. Counter „n hinzugefügt · Nächstes Produkt …“ / „Barcode in den Rahmen halten“ (onSaved updates it). „Code eingeben“ opens the sheet „Barcode eingeben“ (numeric input + primary sm „Suchen“, error „Bitte 8 oder 12–14 Ziffern eingeben.“, `fixSheetClose`); „Suchen“ → `openAddFoodSheet({ date, segment: 'search', onSaved })`. `×` closes the scan view with `router.back('/heute')` (or `/essen` in barcode mode).
* Essen mode (`params[0] === 'essen'`, Redesign §3.4): third segment „Essen“ (4:3 brackets, hint „Teller ganz ins Bild · Sprachnotiz macht es genauer“); note row with `micButton` + `dictate()` (`stopCamera()` before dictating, `startCamera(video)` after `onEnd` unless a sheet is open; the last preview stays visible as `.scan-frozen`) and a tappable text (opens `input.scan-note-input`); shutter → freeze, `captureAll(video)`, `stopCamera()`, `openMealSheet({ image, note, date: targetDate, meal: targetMeal, onSaved, onClose })`; after save `router.back('/essen')` (meals are not scanned in series); closing the sheet without saving restarts the camera and keeps the note; „Nur Notiz“ → `openMealSheet({ image: null, note })`; camera fallback: primary „Foto aufnehmen“ (the `capture="environment"` input) + text buttons „Aus Fotos wählen“ and „Nur mit Notiz schätzen“ (+ „Erneut versuchen“ unless denied), the note row stays visible without a camera. Leaving the Essen segment stops a running dictation. `×` → `router.back(mode === 'maschine' ? '/heute' : '/essen')`.
* Stop the camera in the cleanup function and on `visibilitychange` hidden; restart on visible.
* Camera fallback (denied / unsupported, e.g. the desktop test browser): camState `'denied' | 'missing' | 'busy'` (NotReadable/Abort/TrackStart count as busy, auto-retry up to 3× after 1 s) → `.card.scan-fallback` = `emptyState({ icon: 'camera', title: 'Kamera nicht verfügbar', text, action })`, `.scan.no-cam` on the view. Texts: denied „Erlauben unter Einstellungen → Safari → Kamera“, busy „Kamera gerade belegt – gleich nochmal“, missing „Keine Kamera gefunden – du kannst trotzdem alles eintragen.“. Actions: Maschine = primary „Foto aufnehmen“ (hidden `<input type="file" accept="image/*" capture="environment">` → `fileToDataURL` → `captureAll(dataURL)`) + text buttons „Aus Fotos wählen“ and „Maschine wählen“; Essen see above; Barcode = primary „Code eingeben“ + „Suchen“ + „Barcode fotografieren“ (`fileToDataURL` max 1600); „Erneut versuchen“ unless denied. There is no „Ohne Foto“. Logging must never be blocked.

## Testing hints
* `node tools/check.cjs` – syntax of all modules. `node tools/test-core.mjs` – core logic without a browser (stats, workout, nutrition, dates, format).
* The orchestrator runs the app at `http://localhost:5180` in a desktop browser (no camera): design for a 390 px wide viewport, but it must not break at 1000 px (`.page` is capped at 560 px).

## Final report (return value of your agent)
JSON: `{ files: [...], done: [...], notDone: [...], assumptions: [...], coreGaps: [...] }` – nothing else.
