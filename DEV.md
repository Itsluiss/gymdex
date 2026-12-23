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
  * Nothing is ever red; "danger" buttons are ink. Green (`--accent`) is reserved (SPEC §0.7).
* UI text: German, du-Form. Code comments: German or English, short.

## File ownership (edit ONLY your own files)

| Owner (agent) | Files |
|---|---|
| core (done, do not edit) | `index.html`, `js/app.js`, `sw.js`, `css/app.css`, everything in `js/core/` |
| **scan** | `js/views/scan.js`, `js/components/setSheet.js`, `js/components/machinePicker.js`, `css/scan.css` |
| **dex** | `js/views/dex.js`, `js/views/dexDetail.js`, `css/dex.css` |
| **food** | `js/views/food.js`, `js/components/amountSheet.js`, `js/components/addFoodSheet.js`, `css/food.css` |
| **calendar** | `js/views/calendar.js`, `js/components/daySheet.js`, `css/calendar.css` |
| **home** | `js/views/home.js`, `js/views/weight.js`, `js/components/weightEntry.js`, `css/home.css`, `css/weight.css` |
| **settings** | `js/views/settings.js`, `css/settings.css` |

Rules:
1. Never edit a file you do not own. If a core function is missing or wrong, **work around it inside your own files** and list the gap in your final report (the orchestrator fixes core).
2. Other agents' components (e.g. `openSetSheet`) exist only as stubs while you work: import them by the contract below and trust the signature.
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
Routes: `heute` (default) · `dex` · `dex/:id` (view name `dexDetail`, params[0] = id; router rule: a route with a parameter resolves to the view `<name>Detail` when one is registered) · `scan/:mode/:date?` (`maschine`|`barcode`, optional target day `YYYY-MM-DD` for the barcode scanner, used by Essen for past days) · `essen` · `kalender` · `gewicht` · `einstellungen`.
Navigate: `router.navigate('/dex/' + id)`, back: `router.back('/dex')` (falls back to the given route when there is no in-app history).
Pushed screens (`dex/:id`, `gewicht`, `einstellungen`) use `header({ title, back: 'Dex' })`. Tab screens use `header({ title, subtitle, right, large: true })`.
The tab bar is built by `app.js`; the Scan tab opens `/scan/maschine` (or `/scan/barcode` when coming from Essen). On the scan view the tab bar is hidden (`body[data-view="scan"]`).

Re-render pattern: keep a `render()` function that rebuilds the page's content into a container; call it initially and from the `onStores` listener. Preserve scroll position when re-rendering a tab screen if practical (`const y = window.scrollY; ...; window.scrollTo(0, y)`).

## Core API reference (`js/core/*`)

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
store.latestWeight() · store.weightOn(date) · store.putWeight(date, kg) → {entry, previous}   // one entry per date
store.foodByBarcode(code) · store.trainedDates() → Set · store.isTrained(date)
store.exportJSON() → object · await store.importJSON(obj, {replace}) · await store.clearAll({keepSettings})
```
Settings shape (defaults in `DEFAULT_SETTINGS`):
```js
{ goals: null | {kcal, protein, carbs, fat}, weekGoal: 4, targetKg: null, stepKg: 2.5, theme: 'system'|'light'|'dark',
  ai: { provider: 'gemini'|'anthropic', geminiKey: '', anthropicKey: '', model: '', useAI: true },
  haptics: true, showCarbsFat: true, dexSort: 'recent', dexFilter: 'all',
  dismissed: { install: false, goals: false, ai: false }, lastBackupAt: null }
```
Record shapes:
```js
machine     { id, name, nameNorm, category, muscles[], photo|null, thumb|null, stepKg|null, aliases[], createdAt, updatedAt }
set         { id, machineId, date:'YYYY-MM-DD', ts, weight, reps }
workoutDay  { date (key), type|null, typeSource:'auto'|'manual', note }
food        { id, barcode|null, name, brand, per100{kcal,protein,carbs,fat}, servingG|null, packageG|null, unit:'g'|'ml', imageUrl|null, favorite, lastGrams|null, lastUsed, uses, source:'off'|'manual'|'quick' }
foodEntry   { id, date, ts, foodId|null, name, brand, grams|null, kcal, protein, carbs, fat, meal }
weight      { id, date, ts, kg }
```

### workout.js – the ONLY way to write sets / machines / day types
```js
import { logSet, undoLogSet, deleteSet, restoreSet, updateSet, createMachine, findMachineByName,
         setDayType, restoreDay, setDayNote, syncDayType, deleteMachine, restoreMachine, mergeMachines } from '../core/workout.js';
logSet({ machineId | newMachine:{name, muscles, category, stepKg}, date, weight, reps, photo, thumb, forcePhoto })
  → { set, machine, createdMachine, isPR, levelUp, level, newBadges:[{id,label}], firstSetOfDay }
undoLogSet(result)                       // removes the set (and the machine if it was created by it and has no other sets)
deleteSet(id) → set|null · restoreSet(set) · updateSet(id, {weight, reps, date, machineId}) → oldCopy
createMachine({name, muscles, category, stepKg, photo, thumb}) → { machine, created }   // same nameNorm → existing machine
findMachineByName(name) → machine|null
setDayType(date, typeId|null) → previousDayCopy|null   // manual mark; null = unmark (sets present → back to auto)
restoreDay(date, previousDayCopy) · setDayNote(date, note) · syncDayType(date)
deleteMachine(id) → {machine, sets} · restoreMachine(that) · mergeMachines(fromId, intoId)
```

### stats.js – pure, memoized
```js
machineStats(id) → { sets, sessions:[{date, sets, volume, bestWeight, bestE1RM, bestSet}], sessionCount, totalSets, totalReps, totalVolume,
                     xp, level:{level, xp, start, next, progress 0..1}, bestSet, bestE1RM:{value,date,set}, bestSessionVolume:{value,date}, e1RM|null,
                     lastDate|null, daysSince|null, neglected, trainedToday, prIds:Set, lastPRDate|null, trend:{dir:'up'|'down'|'flat'|null, delta, n, text} }
sessionsOf(id) · prefillFor(machineId, date) → {weight, reps, source} · lastSessionBefore(machineId, date) → session|null
isPR(set) · e1RM(set) · setVolume(set) · setXP(set) · levelFromXP(xp, base=100)
SORTS [{id,label}] ('recent','sessions','heaviest','neglected','name') · sortMachines(list, sortId) · filterMachines(list, groupId|'all', query)
inferType(date) · isTrainedDay(date) · dayByMachine(date) → [{machineId, machine, sets, volume, lastTs, hasPR}] · daySummary(date) → {sets, machines, volume}
weekTrainedCount(anyDay) · weekGoal() · isWeekComplete(anyDay) · weekStreak() · weeksBars(n=12) → [{weekStart, week, count, complete, current}]
monthSummary('YYYY-MM') → {trainings, sets, volume, typeCounts} · totalSessions()
avg7(date) · weightTrend() → {latest, avg7, delta7, delta30, count} · weightAverageSeries(entries) → [{date, kg}]
daySums(date) → {kcal, protein, carbs, fat, count} · recentFoods(limit) → [{key, foodId, food, name, brand, grams, kcal, protein, carbs, fat, favorite, lastTs}]
totals() → {machines, sets, volume, trainedDays, streak, prs, xp, level} · BADGES · badges() → [{id,label,unlocked,date,progress}]
```

### nutrition.js – the ONLY way to write foods / food entries
```js
saveFood(productLike) → food            // upsert (same barcode → same food); accepts off.js products
toggleFavorite(foodId)
addEntry({ food, grams, date, meal })            → entry   // from a food (updates lastGrams/lastUsed)
addEntry({ name, kcal, protein, carbs, fat, grams|null, date, meal }) → entry   // quick entry
updateEntry(id, {grams|kcal|protein|carbs|fat|name|meal|date}) → oldCopy · removeEntry(id) → entry · restoreEntry(entry)
copyEntries(fromDate, toDate, meal|null) → newEntries · readdRecent(recentItem, {date, meal}) → entry
suggestGoals(kg, 'cut'|'maintain'|'bulk') → {kcal, protein, carbs, fat}
```

### ui.js – components (all return DOM elements unless noted)
```js
el(tag, props, ...children)   // props: class, style{}, dataset{}, html, ref(fn), onClick/onInput/... , any attribute; children: nodes/strings/arrays/null
append(node, children) · clear(node) · qs(sel, root) · debounce(fn, ms) · escapeHtml(s) · onVisible(fn) → off
icon(name, {size=24, stroke=1.75, fill=false}) → <svg>   // names: home dumbbell camera utensils calendar settings plus minus check x chevronLeft chevronRight chevronDown chevronUp search trash star scale barcode image more edit flash info download upload share arrowUp arrowDown arrowRight clock target sort filter key sparkle eye eyeOff clipboard refresh backspace dot list grid trophy photo
page(...children) · header({title, subtitle, back, onBack, right, large}) · card(...children) · cardTitle(title, rightNode, {onClick}) · sectionTitle(text, rightNode) · muted(text) · caption(text)
button(label, {kind:'primary'|'secondary'|'text'|'danger', icon, onClick, full, size:'sm'|'lg', className, disabled}) · iconButton(iconName, {label, onClick, className, size, fill})
morph(btn, text, {ms=1200, iconName='check'})   // success morph (green, ✓ text) then restores
haptic()
openSheet({title, size:'auto'|'half'|'full', content, footer, onClose, showClose, className, closeOnBackdrop}) → { el, body, footer, setTitle, setFooter(node), setContent(node), close(result), closed: Promise }
closeAllSheets() · sheetCount()
confirmDialog({title, message, okLabel, cancelLabel, danger}) → Promise<boolean>   // only for the 4 cases in SPEC §0.5
toast('Text') · toast({text, actionLabel:'Rückgängig', onAction, ms=5000}) → {dismiss}
openNumPad({value, decimals, min, max, unit, title}) → Promise<number|null>
stepper({value, step, min, max, decimals, unit, zeroLabel, stepOptions:[1,2.5,5], onChange(v), onStepChange(step), size:'lg'|'md'|'sm', disabled, title})
   → { el, get(), set(v, {silent}), setStep(s), getStep(), setDisabled(bool) }
chips({items:[{id,label,sub,icon}], value, onChange(id, prevId) | multi: onChange(ids[], toggledId), multi, scroll, accent, className}) → { el, get(), set(v), button(id) }
segmented({items:[{id,label}], value, onChange(id)}) → { el, get(), set(id) }
goalBar({label, value, goal, unit, decimals, accentWhenReached, small})
statTile({label, value, sub, onClick}) · thumb(dataURL|null, {size, radius}) · emptyState({icon, title, text, action:{label, onClick, icon}, dashed})
listRow({thumb, title, meta, right, tag, onClick, onDelete, chevron}) // onDelete → swipe-left reveals "Löschen" (release past 96 px deletes)
settingRow({label, value, control, onClick, sub}) · toggle({checked, onChange(bool), label})
svgLine(points:[{x, y, label}], {w=320, h=120, yMin, yMax, yFormat, xLabels:[first,last]|false, goal, goalLabel, secondary:[{x,y}], highlight:[indexes], emptyText, dots, tooltip(p,i)})
svgBars(values:[{v, label, accent, outline}], {w, h, max, goal, goalLabel, emptyText, yFormat, minPoints})
```
CSS helpers in app.css: `.stack .stack-lg .hstack .between .grow .grid-2 .grid-3 .divider .muted .caption .micro .tnum .big-number .mid-number .semibold .center .ellipsis .tag .tag.accent .pill .dot-accent .daybox(.trained .today .future .pop .daybox-lg) .track>.fill(.accent) .level-bar .shimmer .spinner .photo-hero .photo-card .scroll-x .field .field-label .text-input-inline .list .chip-action .stat-grid`.

### format.js · dates.js · constants.js
```js
fmtNum(x, digits) · fmtInt · fmtKg · fmtKgDelta · fmtKcal · fmtG(x, digits) · fmtVolume(kg) · fmtSet(w, r, long) · fmtPct(frac) · fmtDuration(sec) · parseNum(str) · round1 · clamp · truncate(s, n)
dayKey(date) · today() · parseDay(key) · addDays(key, n) · diffDays(a, b) · isFuture · isToday · weekdayIndex(key) (0=Mo) · startOfWeek · weekDays(key) → 7 keys · weekKey · weekNumber
monthGrid(year, month0) → cells (key|null) in rows of 7 · monthKey(key) · fmtMonthTitle(year, month0) · fmtDay(key, {weekday, year}) → 'Di, 23. Dez.' · fmtRel(key) · fmtDayTitle(key) → 'Heute'|'Gestern'|'Mo, 22. Dez.' · fmtTime(ts) · lastWeeks(n) · WEEKDAYS_SHORT · MONTHS · MONTHS_SHORT
MUSCLES · MUSCLE_GROUPS [{id,label,muscles}] · groupsOf(machine) · groupOfMuscle · CATEGORIES · TRAINING_TYPES [{id,label,code}] · typeById · typeLabel · typeCode
PUSH_MUSCLES · PULL_MUSCLES · LEG_MUSCLES · MEALS [{id,label}] · mealLabel · autoMeal(date) · nameNorm(s) · STANDARD_MACHINES [{name, muscles, category}] · LIMITS {weight, reps, grams, kcal, bodyKg}
```

### ai.js · camera.js · barcode.js · off.js · img.js
```js
aiStatus() → {provider, enabled, configured, online, ready}
await identifyMachine(aiImageDataURL, knownMachines) → {matchId|null, name, category, muscles[], confidence 0..1, alternatives:[{matchId|null, name}]}   // throws AIError {code, message(German)}
await estimateMeal(dataURL) → {name, grams, kcal, protein, carbs, fat, items[]} · await readNutritionLabel(dataURL) → {name, brand, per100, servingG}
await testKey() → {ok, message}
isCameraSupported() · await startCamera(videoEl) → stream (throws on denial) · stopCamera() · isRunning() · torchSupported() · await setTorch(on)
captureFrame(videoEl, {max, quality}) → dataURL · await captureAll(videoElOrDataURL) → {photo (1024), thumb (256 square), aiImage (768)} · getStream() → the live MediaStream (or null) · startCamera ignores a late getUserMedia result after stop/restart (generation counter)
await startBarcodeScan(videoEl, {onCode(code), onError}) → {pause(), resume(), stop(), paused}   // EAN/UPC only, 2 identical reads, 2 s debounce
await decodeImage(dataURL) → code|null · isValidBarcode(code)
await lookupBarcode(code) → product|null (throws on network error) · await searchFoods(query) → products[] · macrosFor(per100, grams) → {kcal, protein, carbs, fat}
await fileToDataURL(file, {max, quality}) · await resizeDataURL(dataURL, {max, quality}) · await makeThumb(dataURL, size) · dataURLParts(dataURL) → {mime, base64}
```

## Shared component contracts (each owned by one agent, used by several)

### `js/components/setSheet.js` — owner **scan** (SPEC §2.3)
```js
export function openSetSheet({
  machineId = null,          // existing machine, or
  newMachine = null,         // { name, muscles, category } for a machine that does not exist yet (created on first save)
  photo = null, thumb = null, aiImage = null,   // fresh photo (DataURLs) – becomes the card image on save if the machine has none
  date = today(),            // target day (backfill when not today)
  status = 'manual',         // 'manual' | 'recognized' | 'unsure' | 'new' | 'recognizing'
  alternatives = [],         // [{ matchId|null, name }] from the AI
  onSaved = null,            // (logSetResult) => void   called after every saved set
  onClose = null,            // () => void
}) → sheetHandle & { setRecognition(aiResult|null, {caption}?) }   // setRecognition moves from 'recognizing' to the right state (null = AI failed → opens the picker; optional caption = one-line hint shown in the picker, e.g. 'KI nicht erreichbar – wähle selbst')
```
Behaviour: steppers prefilled via `prefillFor`, `Satz speichern` → `logSet(...)` → morph/haptic/toast(undo via `undoLogSet`), sheet stays open with `Satz n` counter and rest count-up; today's sets as editable chips; `Ändern` → `openMachinePicker`; `···` menu (card image / date / delete last set). Works from any screen.

### `js/components/machinePicker.js` — owner **scan** (SPEC §2.4)
```js
export function openMachinePicker({
  photo = null,              // DataURL preview + "Welche Maschine ist das?"
  alternatives = [],         // AI alternatives as a chip row
  exclude = [],              // machine ids to hide (merge use case)
  title = null,
  onPick,                    // ({ machineId }) | ({ newMachine: { name, muscles, category } }) => void   (sheet closes itself before calling)
}) → sheetHandle
```

### `js/components/amountSheet.js` — owner **food** (SPEC §6.4)
```js
export function openAmountSheet({
  food = null,               // saved food (store record) – or null while loading / manual
  entry = null,              // existing foodEntry → edit mode (title 'Eintrag ändern', primary 'Speichern', text 'Löschen')
  date = today(), meal = null,
  manual = false,            // start in manual mode (name + per-100 fields)
  barcode = null,            // attach to a manually created food
  loading = false,           // show shimmer header 'Lade Produkt…' until setFood/setManual is called
  onSaved = null,            // (entry) => void
  onClose = null,
}) → sheetHandle & { setFood(food), setManual(hintText) }
```

### `js/components/addFoodSheet.js` — owner **food** (SPEC §6.3 / §6.5)
```js
export function openAddFoodSheet({ date = today(), meal = null, segment = 'search' | 'quick', onSaved = null }) → sheetHandle
```

### `js/components/daySheet.js` — owner **calendar** (SPEC §7 Tag-Sheet)
```js
export function openDaySheet(date, { onChange = null } = {}) → sheetHandle   // onChange() after any change (type/note/set)
```
Uses `setDayType/restoreDay/setDayNote`; `+ Satz` → `openMachinePicker` → `openSetSheet({ machineId|newMachine, date })`.

### `js/components/weightEntry.js` — owner **home** (SPEC §1.5 / §8.5)
```js
export function weightEntry({ date = today(), compact = false, onSaved = null }) → { el, setDate(date), destroy() }
```
Stepper ±0,1 kg (30–300), auto-save 1.2 s after the last change via `store.putWeight`, toast `Gewicht 82,1 kg gespeichert · Rückgängig`, text button `Gleich wie zuletzt` when the date has no entry.

## Scan view notes (owner scan)
* `params[0]` = `'maschine'` (default) or `'barcode'`; `SegmentedControl` switches modes without re-creating the stream.
* Machine mode: shutter → `captureAll(video)` → open `openSetSheet({status:'recognizing', photo, thumb, aiImage})` → `identifyMachine(aiImage, store.state.machines)` (only if `aiStatus().ready`) → `handle.setRecognition(result)`; on error/timeout/not ready → `setRecognition(null)` (picker path, caption `KI nicht erreichbar – wähle selbst`).
* Barcode mode: `startBarcodeScan(video, { onCode })` → `store.foodByBarcode(code)` → found: `openAmountSheet({ food })`; else `const h = openAmountSheet({ loading: true, barcode: code })` then `lookupBarcode(code)` → `h.setFood(saveFood(product))` or `h.setManual('Nicht gefunden – Werte eingeben')`. `pause()` the scanner while a sheet is open, `resume()` on close. `×` closes the scan view with `router.back('/heute')` (or `/essen` in barcode mode).
* Stop the camera in the cleanup function and on `visibilitychange` hidden; restart on visible.
* Camera denied / unsupported (e.g. desktop test browser): show the fallback card with `<input type="file" accept="image/*" capture="environment">` (hidden input, visible button) → `fileToDataURL` → `captureAll(dataURL)`; and `Ohne Foto`. Logging must never be blocked.

## Testing hints
* `node tools/check.cjs` – syntax of all modules.
* The orchestrator runs the app at `http://localhost:5180` in a desktop browser (no camera): design for a 390 px wide viewport, but it must not break at 1000 px (`.page` is capped at 560 px).

## Final report (return value of your agent)
JSON: `{ files: [...], done: [...], notDone: [...], assumptions: [...], coreGaps: [...] }` – nothing else.
