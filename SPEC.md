# GymDex v1 — merged build specification

Priority for every conflict in this document: **fewer taps > clarity > delight**. Everything is **must** unless tagged **(should)** = build after all musts are done, or **(could)** = not in day-1 scope. Tap convention: 1 tap = one finger-down on a control; typed digits are counted separately; app launch, camera-permission prompts and scrolling are not counted.

## 0. Navigation & global rules (tabs, sheets, toasts, undo, haptics, number formats, date formats)

### 0.1 Tabs & routes
- Fixed bottom tab bar, `padding-bottom: env(safe-area-inset-bottom)`, 5 items, left to right: **Heute** · **Dex** · **Scan** · **Essen** · **Kalender**. 24 px inline-SVG line icons (stroke 1.75, `currentColor`), 11 px labels. Active item = ink color, inactive = muted. The tab bar never uses green.
- **Scan** is a 60 px circle raised 10 px above the bar, ink fill, camera glyph in background color. Tap → Scanner opens as a full-screen modal (`#/scan?mode=…`). Mode is preselected by context: opened from **Essen** → `barcode`, from everywhere else → `maschine`. No intermediate menu.
- A 6 px green dot sits on the Heute tab icon once ≥ 1 set was logged today.
- Hash routes: `#/heute` (default on launch) · `#/dex` · `#/dex/:id` (Maschinen-Detail, pushed) · `#/essen` · `#/kalender` · `#/gewicht` (pushed from Heute) · `#/einstellungen` (pushed from Heute) · `#/scan?mode=maschine|barcode` (modal). Pushed screens show a header back button `‹ <Titel des vorherigen Screens>`. Tabs remember their scroll position. **Sheets are not routes and never push history** (standalone PWAs have no system back gesture; every sheet has swipe-down and a visible close control).

### 0.2 Shared components (design system — names used by every screen)
| Component | Spec |
|---|---|
| `Screen` | Header (34 px title or 17 px pushed-title + back), scrollable body, bottom spacer = tab bar height + safe area. |
| `Card` | Surface color, radius 16, 1 px hairline border, no shadow, 16 px padding, 12 px gap between cards. |
| `Sheet` | Bottom sheet: grabber (36×5 px), optional title row, body, **primary button always the last element, sticky at the bottom, never requires scrolling**. Sizes: `auto` (content height, max 85 vh), `half` (55 vh), `full` (92 vh). Opens with 250 ms ease-out slide; swipe-down on grabber/header dismisses; backdrop tap dismisses; app root gets `inert` while open. One sheet at a time (a sheet opened from a sheet replaces it and returns on close). |
| `Toast` | Single toast above the tab bar, 5 s, text + optional action button (`Rückgängig`). New toast replaces the old one. API: `toast({text, actionLabel, onAction, ms=5000})`. |
| `Stepper` | `−` and `+` buttons 56×56 px (44 px visual circle, 56 px hit area), value 40 px `font-variant-numeric: tabular-nums` between them, unit label below. Tap on the value opens `NumPad`. Long-press repeats: 300 ms delay, then every 120 ms, double speed after 5 repeats; pointer events + `setPointerCapture`, cancel on `pointercancel`/scroll. `-webkit-touch-callout:none; user-select:none; touch-action:manipulation`. Clamps to `min/max`. Optional tappable step label under the value (cycles given `stepOptions`). |
| `NumPad` | In-sheet numeric keypad replacing the lower part of the sheet: 3×4 grid of 56 px keys `1–9, ",", 0, ⌫`, plus a full-width `Fertig` key. Config: `decimals` (0 or 1), `min/max`. Accepts "," and "." as decimal. `Fertig` commits; swipe-down cancels. No iOS keyboard, no viewport jump. (If the team runs out of time: fallback `<input inputmode="decimal">`, font-size ≥ 16 px.) |
| `Chip` | Pill, 32 px tall, 13 px text, hairline border; selected = ink fill, bg-colored text. Variants: single-select row, multi-select, action chip. |
| `SegmentedControl` | iOS-style, 32 px, ink text, selected segment = surface pill. |
| `GoalBar` | Label left, `ist / ziel unit` right (tabular), 4 px track, fill = `min(100 %, ist/ziel)`. Fill is **neutral ink at 60 %**; only when the spec says "turns green at 100 %" does it switch to accent and gets a `✓`. Over goal: track full, caption `+120 über` in muted. Never red. |
| `StatTile` | Label 13 px muted, value 22 px semibold tabular, sub-line 12 px muted. |
| `ListRow` | 56 px row, optional 40 px `Thumb`, title, meta, right value. Swipe-left reveals `Löschen` on an ink background; release past 96 px deletes immediately + undo toast. Tap = edit. |
| `Thumb` | Lazy image from Blob via `URL.createObjectURL` on IntersectionObserver, revoked on disconnect; placeholder = neutral rounded square with a dumbbell outline. |
| `svgLine(series, opts)` / `svgBars(values, opts)` | Hand-rolled SVG, `viewBox 0 0 320 120`, `stroke: currentColor`, 1.5 px line, 3 px dots (filled dot = highlight), baseline + exactly 2 y-labels (min, max) + first/last x-label, optional dashed goal line, optional secondary series (light grey, for raw points under an average line). **Fewer than 2 data points → render the given empty-state text instead of axes.** |
| `ConfirmDialog` | Centered, title + one sentence + two buttons. Used in exactly four places (0.5). |

### 0.3 Sheet rules
- Every logging form is a sheet with **steppers/chips prefilled and one primary button**; the default path needs zero keyboard.
- Closing controls: grabber swipe-down + a visible `Fertig` or `×`. No sheet asks "Wirklich schließen?".
- `auto`-size sheets keep the content behind them visible (frozen camera frame, calendar grid).
- No `autofocus` inside sheets except the search field of the Essen-Suchen sheet.

### 0.4 Saves, toasts, undo
- **Saves are immediate** on the primary button; no confirmation step, no required fields (missing meal/type/muscles are inferred or defaulted).
- Every save and every delete shows a toast with `Rückgängig` for 5 s. Undo semantics: set saved → delete that set (and the machine if this set created it and it has no other sets); food added → delete entry; entry/set/weight deleted → restore; weight saved → restore previous value or remove today's entry; day type set → restore previous type/none.
- Toast texts: `Gespeichert · Brustpresse 80 kg × 10` · `Skyr 300 g hinzugefügt` · `Gelöscht` · `Tag markiert: Push` · `Abzeichen: 100 Sätze` (no action).

### 0.5 Confirm dialogs (the only four)
1. Maschine mit Sätzen löschen: `„Beinpresse" und 23 Sätze löschen? Das lässt sich nicht rückgängig machen.` → `Löschen` / `Abbrechen` (a machine with 0 sets deletes immediately with undo toast).
2. Zusammenführen: `„Chest Press" in „Brustpresse" zusammenführen? 12 Sätze werden übernommen, die Karte „Chest Press" wird gelöscht.` → `Zusammenführen` / `Abbrechen`.
3. Import → `Ersetzen`: `Alle vorhandenen Daten werden durch die Datei ersetzt.` → `Ersetzen` / `Abbrechen`.
4. `Alle Daten löschen`: two steps (button → dialog `Wirklich alles löschen?` → `Alles löschen`).

### 0.6 Haptics & feedback
- iOS Safari has no Vibration API. `haptic()` helper: toggles a hidden `<input type="checkbox" switch>` via its `<label>.click()` inside the tap handler (works on iOS 17.4+/18, no-op elsewhere). Toggle in Einstellungen → `Haptik`. Budget: exactly three moments — set saved, new record, barcode detected.
- Visual confirmation never depends on haptics: the primary button morphs for 1.2 s (accent fill, `✓` + text), then returns. Motion budget 150–250 ms ease-out; sheets slide, bars fill once; no bouncing, particles, sounds.

### 0.7 Visual tokens
- Font: `-apple-system, BlinkMacSystemFont, system-ui`. Sizes: 34 large title · 22 section · 17 body · 15 secondary · 13 caption · 11 micro; big numbers 40/32 tabular. 8 px grid. Radii: 16 cards, 12 inner tiles/photos, pill chips. 1 px hairlines instead of shadows; no gradients; photos never carry text (text sits below the photo on the surface).
- Light: `--bg #f5f5f7` · `--surface #ffffff` · `--ink #111111` · `--muted #6b7280` · `--hairline rgba(0,0,0,.08)` · `--accent #16a34a` · `--accent-soft rgba(22,163,74,.14)`.
- Dark: `--bg #000000` · `--surface #1c1c1e` · `--ink #f5f5f7` · `--muted #9ca3af` · `--hairline rgba(255,255,255,.10)` · `--accent #4ade80` · `--accent-soft rgba(74,222,128,.16)`.
- Theme: `prefers-color-scheme` + manual override (`System / Hell / Dunkel`) via `data-theme` on `<html>`; `<meta name="theme-color">` for both schemes; `apple-mobile-web-app-status-bar-style` follows.
- **Green is exclusive** for: trained/done boxes, protein goal reached, `PR`/`Rekord`/`Bestleistung` tags, the 1.2 s success morph, level progress bars, the "trained today" dot. Primary buttons are ink; active tabs/chips are ink.

### 0.8 Number formats (`format.js`)
- `fmtKg(x)` → `Intl.NumberFormat('de-DE',{maximumFractionDigits:1})` + ` kg` → `82,4 kg`, `2,5 kg`, `80 kg`. Weights stored as numbers rounded to 1 decimal (`Math.round(x*10)/10`) at save time.
- `fmtInt(x)` → grouped integer → `1.240`, `12.400`. kcal/g/XP always integers.
- `fmtVolume(kg)` → `< 10.000` → `7.450 kg`; `≥ 10.000` → `18,2 t`.
- `fmtSet(w,r)` → compact `80×10` in lists/chips; `80 kg × 10` in sentences/headlines. Weight 0 → `–×12` in lists, `Körpergewicht` under the stepper.
- e1RM rounded to integer (`100 kg`). Trend percent `+4 %` (0 decimals, with sign).
- Bounds: weight 0–500 kg, reps 1–100, grams 1–5000, kcal 0–5000 per entry.

### 0.9 Date & time formats, day/week rules (`dates.js`)
- Day key = **local** `YYYY-MM-DD` built from `getFullYear/getMonth/getDate` — never `toISOString()`.
- Weeks are ISO weeks starting **Monday**.
- `fmtDay(d)` → `Di, 23. Dez.` (adds ` 2025` if not the current year). Month title `Dezember 2026`. Header of Heute: `Di, 23. Dez.`.
- `fmtRel(d)` → `heute` · `gestern` · `vor 2 Tagen` (2–13 days) · `vor 3 Wochen` (14–59 days) · `vor 2 Monaten` (≥ 60 days).
- Rest count-up `vor 1:20` (m:ss) since the last saved set.
- Training-type codes for boxes: `PU` Push · `PL` Pull · `BE` Beine · `OK` Oberkörper · `GK` Ganzkörper · `CA` Cardio · `SO` Sonstiges.

### 0.10 Touch & iOS rules
- `viewport-fit=cover`, `100dvh`, `overscroll-behavior: none` on sheets and the app shell, `touch-action: manipulation` everywhere, inputs ≥ 16 px, all hit targets ≥ 44 pt.
- Camera: one `getUserMedia` stream (`facingMode:'environment'`), `<video playsinline muted autoplay>`; stop all tracks when leaving the Scanner or on `visibilitychange→hidden`, re-acquire on visible. Permanent fallback `<input type="file" accept="image/*" capture="environment">` (hidden, triggered by a button). Never use the file input as the primary path (adds the "Foto benutzen" tap).
- `navigator.storage.persist()` on first launch; install hint when `!matchMedia('(display-mode: standalone)')`.
- Service worker: cache-first for the app shell with versioned cache name (`gymdex-v1`, bump on every deploy), network-only for `generativelanguage.googleapis.com` and `openfoodfacts.org`. ZXing (`@zxing/library` UMD build) is vendored into `/vendor/` and cached by the SW. No other third-party code, no bundler.

### 0.11 Data layer & module boundaries
IndexedDB `gymdex`, stores (all ids = `crypto.randomUUID()`):
```
machines    {id, name, nameNorm, category, muscles[], photo:Blob|null, thumb:Blob|null, stepKg, createdAt, updatedAt}
sets        {id, machineId, date, ts, weight, reps}                       indexes: machineId, date
workoutDays {date (key), type|null, typeSource:'auto'|'manual', note}
foods       {id, barcode|null, name, brand, per100{kcal,protein,carbs,fat}, servingG|null, packageG|null,
             unit:'g'|'ml', imageUrl|null, favorite, lastGrams|null, lastUsed, source:'off'|'manual'|'quick'}   index: barcode
foodEntries {id, date, ts, foodId|null, name, grams, kcal, protein, carbs, fat, meal}   index: date
weights     {id, date (unique), kg}
settings    {id:'settings', goals{kcal,protein,carbs,fat}|null, weekGoal:4, targetKg|null, stepKg:2.5, theme:'system',
             geminiKey:'', useAI:true, haptics:true, showCarbsFat:true, dexSort:'recent', dexFilter:'all',
             dismissed:{install:false,goals:false,ai:false}, lastBackupAt|null}
```
- `category` ∈ `Maschine · Kabelzug · Freihantel · Körpergewicht · Cardio`.
- `muscles[]` ⊂ `Brust · Oberer Rücken · Latissimus · Unterer Rücken · Schultern · Bizeps · Trizeps · Quadrizeps · Beinbeuger · Gesäß · Waden · Adduktoren/Abduktoren · Bauch`. Filter groups: Brust→**Brust**; Oberer Rücken/Latissimus/Unterer Rücken→**Rücken**; Schultern→**Schultern**; Bizeps/Trizeps→**Arme**; Quadrizeps/Beinbeuger/Gesäß/Waden/Adduktoren/Abduktoren→**Beine**; Bauch→**Bauch**; category Cardio→**Cardio**.
- `nameNorm` = lowercase, trimmed, collapsed spaces, `ä→ae ö→oe ü→ue ß→ss`. Before creating a machine, an equal `nameNorm` is treated as a match (prevents "Brustpresse"/"brustpresse" duplicates).
- Photos: `photo` = 1024 px JPEG q0.8 Blob (~150 KB), `thumb` = 256 px JPEG q0.7 Blob. **A photo is only persisted when it becomes the card image.**
- `db.js`: `load()` reads all stores into memory once (a year of use is < 5k rows), `put/delete` write to IDB and the memory cache and emit `change`; screens re-render on `change`. `stats.js` = pure functions over the memory cache (section 11), memoized per machine and invalidated on `change`. `format.js`, `dates.js`, `ai.js` (Gemini), `off.js` (Open Food Facts), `camera.js`, `barcode.js`, `components/*.js`, `screens/*.js` (one file per screen = one developer).
- Standard machine list (`data/standardMachines.js`, each entry carries `muscles` + `category`): Brust: Brustpresse, Butterfly, Kabelzug Crossover · Rücken: Latzug, Rudermaschine, Rudern Kabelzug, T-Bar Rudern, Reverse Fly, Rückenstrecker, Klimmzug-Assist · Schultern: Schulterpresse, Seitheben-Maschine · Arme: Bizeps-Curl-Maschine, Trizeps-Maschine, Trizepsdrücken Kabel, Dip-Assist · Beine: Beinpresse, Hack Squat, Beinstrecker, Beinbeuger, Adduktoren, Abduktoren, Wadenheben, Hip Thrust, Multipresse · Bauch: Bauchmaschine · Cardio: Laufband, Crosstrainer, Rudergerät, Fahrrad, Stairmaster.

### 0.12 Tap budget (the contract every screen must meet)
| Flow | Taps |
|---|---|
| Foto → bekannte Maschine → Satz gespeichert | **3** (Scan · Auslöser · Satz speichern) |
| Folgesatz im offenen Sheet | **1** (+ optional stepper taps) |
| Foto → neue Maschine → erster Satz | 4 + Ziffern (Scan · Auslöser · Gewicht antippen+tippen · Satz speichern) |
| Foto ohne KI (kein Key/offline) | 4 (Scan · Auslöser · Kachel im Wähler · Satz speichern) |
| Satz ohne Foto (Zuletzt-Leiste im Scan) | 3 |
| Satz aus Dex-Karte `+` | 3 (Dex · + · Satz speichern) |
| Satz aus Heute-Zeile `+ Satz` | 2 |
| Barcode → Essen gespeichert (auf Essen) | **2** (Scannen · Hinzufügen); von anderem Tab 3 |
| Zuletzt-Chip → Essen gespeichert | **1** |
| Essen suchen | 4 + Buchstaben |
| Schnell-Eintrag | 3 + Ziffern |
| Körpergewicht (Stepper) | 1–n, unverändert 1 (`Gleich wie zuletzt`) |
| Kalendertag markieren | 3 (Kalender · Tag · Chip); heute von Heute 1; nach geloggtem Satz **0** |
| Dex: meistgenutzte Maschine | 3 (Dex · Sortieren · Am häufigsten) |
| Ziele einmalig | 3 (Zahnrad · Vorschlag berechnen · Übernehmen) |

## 1. Start (home)

Tab label **Heute**. Route `#/heute`. Purpose: see in one glance whether today is covered (training, protein/kcal, weight) and log each from its card in 1–3 taps.

Layout top to bottom:
1. **Header**: left `Heute` (34 px) with sub-line `Di, 23. Dez.` (15 px muted); right: gear icon (44 px target) → `#/einstellungen`.
2. **Wochenstreifen** (Card, compact): 7 boxes `Mo Di Mi Do Fr Sa So` (36 px, radius 8). Trained day = accent fill + white 2-letter code; today = 2 px ink ring (plus fill if trained); future = faint outline. Caption right: `3 von 4 diese Woche` (weekGoal from settings) and, when streak ≥ 2, ` · 6 Wochen in Folge`. Tap a box → Tag-Sheet (section 7) for that day; tap the caption → Kalender tab. When a box turns green it animates once (scale 0.9→1, 250 ms) — the whole celebration.
3. **Card „Training"**
   - *State A — no workoutDay today*: title `Training`, line `Noch nicht trainiert` (muted). Chip row (horizontal scroll, single-select): `Push · Pull · Beine · Oberkörper · Ganzkörper · Cardio · Sonstiges` — one tap writes `workoutDays{date:today,type,typeSource:'manual'}` → box turns green, toast `Tag markiert: Push · Rückgängig`. Below: primary button `Maschine scannen` (→ Scanner, mode maschine) and text button `Maschine wählen` (→ Maschine-wählen sheet, section 2.4).
   - *State B — workoutDay exists*: title `Heute · Push` (type; if `typeSource:'auto'` a micro label `auto`), text button `ändern` → opens the same chip row inline. Stats line `6 Sätze · 3 Maschinen · 4.250 kg`. One `ListRow` per machine used today (ordered by last set): 40 px thumb · name · `80×10 · 80×10 · 75×12` (13 px) · `↑ PR` tag (accent text) if a PR fell today · right button `+ Satz` (opens Satz-Sheet prefilled with the last set of this machine today). Footer buttons: `Maschine scannen` (primary) · `Maschine wählen`. If the day was marked manually without sets, the rows are absent and the buttons remain.
4. **Card „Essen"**: title row `Essen` (tap → Essen tab) and right-aligned `1.240 kcal übrig` (17 px semibold tabular; negative → `120 kcal über` muted). `GoalBar` `Protein 92 / 160 g` (turns green + `✓` at 100 %). Micro line `KH 180 g · Fett 48 g` (hidden if `showCarbsFat:false`). Chip row: up to 5 `Zuletzt` chips (section 6.1, e.g. `Skyr 300 g`) + trailing action chip `Barcode` (→ Scanner, mode barcode). Without goals: replaces the bar with `Ziele festlegen ›` (→ Einstellungen) and shows sums only (`1.160 kcal · 92 g Protein`).
5. **Card „Gewicht"**: title row `Gewicht` + right text button `Verlauf ›` (→ `#/gewicht`). Left: value 32 px tabular (`82,4 kg`) + trend line `−0,6 kg in 7 Tagen` (muted; hidden until ≥ 2 entries). Right: 30-day sparkline (`svgLine`, 96×40, 7-day average only; hidden until ≥ 2 entries). Below: `Stepper` ±0,1 kg prefilled with today's entry or else the last entry (first ever: `80,0`). Behaviour: any stepper change or NumPad `Fertig` **auto-saves** today's entry after 1.2 s debounce (upsert by date) → caption `Heute gespeichert ✓` fades in, toast `Gewicht 82,1 kg gespeichert · Rückgängig`. When no entry exists for today, a text button `Gleich wie zuletzt` writes the last value as today's entry (1 tap). Empty state (no entries): caption `Trag dein Gewicht ein – ab 2 Einträgen siehst du den Trend.`
6. **First-run cards** (each with `×` to dismiss, stored in `settings.dismissed`): `Zum Home-Bildschirm hinzufügen` (only when not standalone; text: `Teilen → „Zum Home-Bildschirm" – so bleiben Kamera-Freigabe und Daten dauerhaft erhalten.`), `Ziele festlegen` (→ Einstellungen → Ziele), `KI-Erkennung einrichten (optional)` (→ Einstellungen → KI-Erkennung). No wizard; nothing blocks.
7. **(should) Letzte-Maschine-Leiste**: 48 px bar above the tab bar on all tabs while the last set is < 30 min old and the Satz-Sheet is closed: thumb · `Brustpresse · Satz 3 · vor 1:20` · button `+ Satz` (→ Satz-Sheet prefilled). Swipe-down dismisses until the next set.

Edge cases: the Heute date is the local date at render time (re-render on `visibilitychange`). Marking a day via chip never deletes sets; tapping the selected chip again on a day **without** sets unmarks (`Nicht trainiert`), on a day with sets it resets `typeSource` to `auto`.

## 2. Maschine scannen (photo -> AI -> log sets; plus manual path without AI; plus logging from an existing Dex entry)

### 2.1 Scanner screen (`#/scan`, full-screen modal, shared with barcode mode — barcode specifics in 6.2)
Layout top to bottom:
1. Top bar over the live viewfinder: left `×` (closes the Scanner, returns to the previous tab; stops the stream), center `SegmentedControl` `Maschine | Barcode`, right `Licht` torch toggle **only if** `track.getCapabilities().torch` is true (effectively hidden on iOS).
2. Full-bleed `<video>` (`object-fit: cover`) on near-black. Maschine mode shows thin corner brackets and the hint `Maschine fotografieren` (fades after 2 s).
3. **Zuletzt-Leiste** (Maschine mode): up to 4 round 48 px thumbs with 11 px names below — today's machines first, then most recently used. Tap → Satz-Sheet for that machine, no photo, status `Manuell` (3-tap no-photo path).
4. Control row: left text button `Ohne Foto` (→ Maschine-wählen sheet without photo) · center 72 px white shutter ring · right `Aus Fotos` (hidden `<input type="file" accept="image/*">`; the chosen image enters the same pipeline as a shutter photo).
5. Permission denied / `getUserMedia` unsupported: the viewfinder is replaced by a card `Kamera nicht verfügbar` with `Foto aufnehmen` (file input with `capture="environment"`) and `Ohne Foto`; one-line hint `Erlauben unter Einstellungen → Safari → Kamera`. Logging is never blocked.

Shutter behaviour: draw the current frame to a canvas; produce `photo` (1024 px, JPEG 0.8), `thumb` (256 px, 0.7) and `aiImage` (768 px, 0.7, base64). Show the frozen frame over the paused video. Immediately open the **Satz-Sheet** (`auto` size) in state `Erkenne…`.

### 2.2 Recognition (`ai.js`)
- Preconditions: `settings.useAI && settings.geminiKey && navigator.onLine`. If not met → skip AI and open **Maschine wählen** with the photo (status question `Welche Maschine ist das?`).
- Request: `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=KEY`, body: one text part (prompt) + one `inlineData` part (`image/jpeg`, 768 px), `generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }`. `AbortController` timeout **8 s**. Never log the key or the image.
- Prompt (English, output German): `You identify gym equipment from one photo. Known machines of this user: <JSON [{id,name,muscles,category}]>. If the photo shows one of them, return its id as matchId (confidence 0–1). Otherwise matchId=null and propose a short German name (prefer exactly these names when they fit: <standard list names>), muscles (choose only from: <13 muscles>), category (one of: Maschine, Kabelzug, Freihantel, Körpergewicht, Cardio). Also list up to 3 alternatives (known ids or new names). Return only JSON: {"matchId":string|null,"name_de":string,"category":string,"muscles":string[],"confidence":number,"alternatives":[{"matchId":string|null,"name_de":string}]}`.
- Result handling:
  - `matchId` found and `confidence ≥ 0.7` → status `Erkannt`, machine = match.
  - `matchId` found and `confidence < 0.7` → status `Unsicher – stimmt das?`, machine = match (preselected), alternatives chip row visible.
  - `matchId` null → if `nameNorm(name_de)` equals an existing machine → treat as `Erkannt`; else status `Neue Maschine` with name/muscles/category prefilled (muscles filtered to the allowed list; unknown category → `Maschine`).
  - Error / timeout / unparsable JSON → silently open **Maschine wählen** with the photo (no error wall; a one-line caption `KI nicht erreichbar – wähle selbst`).
- While `Erkenne…`: header shows a shimmer chip `Erkenne…`, steppers render disabled with `–`, primary button disabled reads `Erkenne…`; the link `Selbst wählen` is active immediately (→ Maschine wählen; a late AI result is then ignored).

### 2.3 Satz-Sheet (the single set form, `Sheet auto`)
Layout top to bottom:
1. Grabber. Header row: 44 px thumb (fresh photo or card thumb or placeholder) · machine name 17 px semibold (in `Neue Maschine` state an inline text input prefilled by the AI, `inputmode=text`, no autofocus) · status caption 13 px: `Erkannt` / `Unsicher – stimmt das?` / `Neue Maschine` / `Manuell` / `Erkenne…` · right text button `Ändern` (→ Maschine wählen, photo carried over) · `···` menu.
2. Only in `Unsicher`: chip row with up to 3 alternatives (names; first = current selection) + chip `Andere…` (→ Maschine wählen). Tapping a chip re-prefills the steppers from that machine.
3. Only in `Neue Maschine`: multi-select muscle chips (13, wrap to 2–3 rows, AI-preselected) and single-select category chips `Maschine · Kabelzug · Freihantel · Körpergewicht · Cardio`. Nothing required.
4. Context line (13 px muted): `Letztes Mal (Mo): 80×8 · 80×8 · 75×10` and `Rekord 85 kg × 6` (hidden for new machines). Tapping a set copies its values into the steppers.
5. Two `Stepper`s side by side: **Gewicht** (unit `kg`, step from `machine.stepKg ?? settings.stepKg`, step label `2,5 kg` tappable → cycles `1 → 2,5 → 5` and saves `machine.stepKg`; value 0 shows unit label `Körpergewicht`) and **Wdh.** (step 1). Bounds per 0.8.
   - Prefill chain: (a) a set exists today for this machine → its values; (b) else → the **first set of the most recent session** on this machine; (c) else → `20 kg × 10`.
   - Cardio category (should): labels become `Stufe` (step 1, default 5, stored in `weight`) and `Minuten` (step 5, default 20, stored in `reps`); stats treat them per section 11.
6. Primary button `Satz speichern` (56 px, ink). On tap, in order: if `Neue Maschine` → create machine (name or `Unbenannte Maschine`, muscles, category, `stepKg`, photo+thumb as card image); write `sets{machineId, date: sheet date (today unless changed), ts: now, weight, reps}`; ensure `workoutDays[date]` exists (create with `type: inferType(date)`, `typeSource:'auto'`; if it exists with `auto`, recompute); if the machine has no card image and a photo was taken → persist it as card image; compute PR/level; morph button 1.2 s: `✓ Gespeichert · 80 kg × 10` — or `Neuer Rekord · 85 kg × 6` (value scales 1→1.08→1 over 300 ms) — or `Gespeichert · Level 6`; `haptic()`; toast `Gespeichert · Brustpresse 80 kg × 10 · Rückgängig`. The sheet **stays open**: counter becomes `Satz 2`, rest count-up `vor 0:00` starts, steppers keep their values.
7. Today's sets of this machine as chips `80×10 · 80×10 · 75×12` (newest right). Tap a chip → edit mode: chip highlighted, steppers load its values, primary reads `Satz 2 ändern`, small text buttons `Löschen` (immediate + undo) and `Abbrechen`.
8. Footer: text button `Fertig` (closes; returns to the live viewfinder when opened from the Scanner, otherwise to the underlying screen) · caption `Satz 3 · vor 1:20`. Swipe-down = `Fertig`. Closing a `Neue Maschine` sheet without saving creates nothing.
9. `···` menu (Sheet auto): `Als Kartenbild verwenden` (only when a photo was taken and the machine already has one), `Datum ändern` (`<input type="date">`, max today; header then shows `für Mo, 22. Dez.`), `Letzten Satz löschen`.

### 2.4 Maschine wählen (manual path and correction, `Sheet full`)
1. Header: if a photo is present → 72 px preview + `Welche Maschine ist das?`; else title `Maschine wählen`. Right `×`. If the AI produced alternatives they appear as a chip row directly below.
2. Search field `Maschine suchen…` (`inputmode=search`, no autofocus) filtering by name and muscle.
3. `Zuletzt`: grid of the 6 most recently used machines (3 per row, 96 px tiles: thumb + name).
4. `Alle`: `ListRow`s grouped under muscle-group headers `Brust · Rücken · Schultern · Arme · Beine · Bauch · Cardio` (a machine appears under each of its groups), row meta `Lv 4 · 80×10`.
5. Sticky bottom `+ Neue Maschine` → replaces the list with `Standardliste` (the 32 names grouped as above, minus names already owned) and a row `Eigener Name…` (text field + `Weiter`). Picking a standard name → Satz-Sheet in `Neue Maschine` state with name, muscles, category prefilled. Eigener Name → Satz-Sheet `Neue Maschine` with the typed name, no muscles.
6. Tap any machine → Satz-Sheet (status `Manuell`); if the machine has no card image and a photo is present, the photo becomes its card image on the first save.
Empty state (no machines yet): `Zuletzt`/`Alle` are hidden; the Standardliste shows directly under the search field.

### 2.5 Logging from an existing Dex entry (no camera)
- Dex card `+` (section 3) → Satz-Sheet `Manuell`, prefilled → `Satz speichern` (3 taps from anywhere).
- Maschinen-Detail sticky `Satz loggen` (section 4) → Satz-Sheet.
- Heute row `+ Satz` (section 1) → Satz-Sheet (2 taps).
- Tag-Sheet `+ Satz` (section 7) → Satz-Sheet with that date preset (backfill).
- Scanner Zuletzt-Leiste (2.1).

### 2.6 Edge cases
- Duplicate protection: `nameNorm` match before creation; `Zusammenführen mit…` and `Maschine ändern` (edit a set's machine, section 4) ship in v1.
- A set logged at 00:30 belongs to the local calendar day it is logged on.
- Deleting the last set of a day whose `typeSource` is `auto` deletes the `workoutDay` (box turns grey); manual types stay.
- Weight 0 is allowed (bodyweight/assisted); volume contribution 0, no e1RM.
- The frozen photo of an already-known machine is **not** stored unless `Als Kartenbild verwenden` is tapped.

## 3. Dex (collection grid, card content, sort/filter chips, search, empty state)

Route `#/dex`. Purpose: the collection — every machine as a card made of the user's own photo; filters/sorts answer "which do I use most / neglect"; `+` logs a set from the card.

Layout top to bottom:
1. **Header**: `Dex` (34 px) with sub-line `14 Maschinen · 47 Trainings` (sessions total). Right: level pill `Lv 5` (→ Profil-Sheet, section 10; (should) — until built, the pill is omitted) and a search icon that expands an inline field `Maschine suchen…` (filters the grid live, no autofocus until tapped).
2. **Filter chips** (horizontal scroll, single-select, persisted in `settings.dexFilter`): `Alle · Brust · Rücken · Schultern · Arme · Beine · Bauch · Cardio`.
3. **Sort chip** at the row end: `Sortieren: Zuletzt` → `Sheet auto` with 5 radio rows: `Zuletzt genutzt` (default) · `Am häufigsten` (sessions) · `Am schwersten` (PR weight) · `Lange nicht` (oldest last session first; unused machines last) · `Name` (A–Z). Persisted in `settings.dexSort`.
4. **Grid**: 2 columns, 12 px gap. Card = `Card` with zero padding around the photo: photo 4:5 (`Thumb`, radius 12 top), below on the surface: name 15 px semibold (1 line, ellipsis), second line 13 px muted adapting to the sort — Zuletzt genutzt: `vor 2 Tagen` (muted-strong when ≥ 14 days: `vor 3 Wochen`) · Am häufigsten: `14 Trainings` · Am schwersten: `PR 85 kg × 6` · Lange nicht: `vor 3 Wochen` · Name: `Lv 4 · PR 85 kg`; a 2 px level bar (accent fill = progress to next level, section 10) under the text. Corner marks (typographic only): accent dot top-left when trained today; text tag `PR` (accent) for 7 days after a record; text tag `Neu` for 7 days after creation. Bottom-right: `+` button (28 px visual, 44 px hit area, neutral) → Satz-Sheet prefilled.
5. Tap card → `#/dex/:id`.
6. Empty state: a single dashed card `Erste Maschine scannen` + caption `Foto machen, Reps eintragen – fertig.` + primary `Scannen` (→ Scanner). When a filter yields nothing: `Keine Maschine in dieser Gruppe.`

Edge cases: machines without photo show the placeholder thumb; search matches name and muscles; sort/filter survive reloads; the grid virtualizes nothing (≤ 100 cards expected) but thumbs are lazy.

## 4. Maschinen-Detail (stats, PR, e1RM, chart, history, edit/merge/delete)

Route `#/dex/:id` (pushed). Purpose: everything about one machine and the fastest photo-less logging.

Layout top to bottom:
1. **Header**: `‹ Dex` back; right `···` menu.
2. **Hero**: card photo 4:3 full width (no text on it); placeholder if none.
3. **Title block**: name 22 px (tap → inline rename, `Enter`/blur saves, `Zusammenführen?` suggestion appears if the new `nameNorm` matches another machine), chips row: muscles + category (read-only here; edit via menu).
4. **Level block** (section 10): `Level 6` (28 px), 4 px progress bar (accent), caption `2.900 / 3.600 XP · 1 XP je 10 kg bewegt`.
5. **Stat tiles** (4, 2×2): `Rekord` `85 kg × 6` sub `12. Dez.` · `e1RM` `100 kg` sub `geschätzt` (`—` if no eligible set) · `Trainings` `14` sub `zuletzt vor 3 Tagen` · `Volumen` `18,2 t` sub `gesamt`.
6. **Trend line**: arrow + text `Aufwärts · +4 % in 6 Trainings` / `Stabil` / `Abwärts · −3 %` / `Noch zu wenig Daten` (section 11).
7. **Chart** `Verlauf`: `SegmentedControl` `Gewicht · e1RM · Volumen`; `svgLine` over the last 12 sessions (best weight per session / best e1RM per session / session volume), PR session = filled dot. Fewer than 2 sessions → text `Erstes Training gespeichert. Ab dem 2. siehst du hier deinen Verlauf.`
8. **Rekorde** list (3 rows): `Schwerster Satz 85 kg × 6 · 12. Dez.` · `Bestes e1RM 100 kg · 12. Dez.` · `Bestes Volumen (Training) 2.400 kg · 5. Dez.`
9. **Verlauf** (history) grouped by date, newest first: group header `Fr, 19. Dez. · Push · 2.350 kg`; `ListRow` per set `80 kg × 10` with `PR` tag where applicable. Swipe-left → delete + undo. Tap → edit `Sheet auto` with the two steppers, `Datum`, `Maschine ändern` (→ Maschine wählen; moves the set, recomputes both machines' stats and the day type), primary `Speichern`, text `Löschen`.
10. **Sticky bottom**: primary `Satz loggen` (→ Satz-Sheet prefilled, status `Manuell`) + square camera icon button (→ Scanner Maschine mode).

`···` menu (`Sheet auto`): `Umbenennen` · `Foto ändern` (→ Scanner; the next shutter replaces the card image, no set required) · `Muskeln & Kategorie ändern` (chip sheet) · `Schrittweite` (`1 · 2,5 · 5 kg`) · `Zusammenführen mit…` (→ Maschine wählen excluding self → confirm dialog 0.5/2; target keeps name/photo/stepKg, gains the source's sets and photo if it had none; source deleted) · `Löschen` (0.5/1; deletes the machine and all its sets; auto `workoutDays` left empty are removed).

Empty state (machine with 0 sets, e.g. created manually): tiles show `—`, chart area shows `Noch kein Satz. Tippe auf „Satz loggen".`

## 5. Essen (day view, goals vs actual, entries list, date switching)

Route `#/essen`. Purpose: day view of calories and protein against goals with the fewest taps to add food.

Layout top to bottom:
1. **Header**: `‹` · title `Heute` / `Gestern` / `Mo, 22. Dez.` · `›` (disabled for future days); right text button `Ziele` (→ Einstellungen → Ziele). Selected day is screen state (resets to today on tab re-entry after midnight). (could) horizontal swipe on the summary card changes the day.
2. **Summary card**: big number `1.240` (40 px tabular) + `kcal übrig von 2.400` (15 px muted); negative → `120` + `kcal über dem Ziel` (muted, never red). Thin neutral kcal track below. `GoalBar` `Protein 92 / 160 g` (emphasised; turns green + `✓` at 100 %). Two small `GoalBar`s side by side `Kohlenhydrate 180 / 260 g` · `Fett 48 / 75 g` (hidden if `showCarbsFat:false`). Without goals: only sums `1.160 kcal · 92 g Protein · 180 g KH · 48 g Fett` and a link `Ziele festlegen ›`.
3. **Action row**: primary `Scannen` (full width, 52 px, → Scanner barcode mode, bound to the selected day) and two secondary buttons `Suchen` · `Schnell` (→ Hinzufügen sheet on the respective segment, section 6.3/6.5).
4. **Zuletzt chips** (horizontal scroll; section 6.1): `Skyr 300 g` … tap = added immediately to the selected day with the last amount and the time-based meal; toast `Skyr 300 g hinzugefügt · Rückgängig`. Favorites (`★`) first.
5. **Meal sections** always rendered in order `Frühstück · Mittag · Abend · Snacks`. Header row: name · sum `640 kcal · 41 g P` (or `—`) · `+` (→ Hinzufügen sheet with this meal preset) · when the section is empty and yesterday's same meal has entries: text button `Wie gestern` (copies those entries to this day/meal, undoable). Rows: `ListRow` — name (brand 12 px muted), meta `300 g`, right `190 kcal · 33 g P`. Tap → Menge-Sheet in edit mode (section 6.4). Swipe-left → delete + undo.
6. Bottom spacer.

Meal auto-assignment by local time: `< 11:00` Frühstück · `11:00–14:29` Mittag · `14:30–17:29` Snacks · `17:30–21:59` Abend · `≥ 22:00` Snacks. Editable per entry in the Menge-Sheet.

Empty state (no entries on the selected day): sections show `—`; under the action row a line `Noch nichts eingetragen.` plus, if yesterday had entries, a button `Gestern komplett übernehmen` (copies all of yesterday's entries, undoable).

Edge cases: entries store absolute macros at creation (`kcal, protein, carbs, fat`) so later food edits do not rewrite history; `kcal übrig` can go negative; goals changed later apply to all days at render time.

## 6. Essen hinzufügen (recent/favorites 1-tap, barcode scan sheet, OFF search, amount sheet with presets, quick manual entry, optional AI photo estimate)

### 6.1 Zuletzt chips (Essen + Heute card)
- Source: `foodEntries` ordered by `ts` desc, deduped by key `foodId ?? 'name:'+name`, favorites (`foods.favorite`) pinned first, max 10 (5 on Heute). Label = name truncated to 16 chars + ` ` + last grams (`Skyr 300 g`; quick entries without grams show kcal `Döner 850 kcal`).
- Tap → new entry: `grams = lastGrams`, macros scaled from `per100` (or copied from the last entry for quick entries), `meal = autoMeal(now)`, `date = selected day`. Toast with `Rückgängig`. Update `foods.lastGrams/lastUsed`.
- (could) long-press chip → Menge-Sheet.

### 6.2 Barcode scan (Scanner in `barcode` mode, `barcode.js`)
- Viewfinder with a 2:1 reticle; ZXing `BrowserMultiFormatReader` with hints `POSSIBLE_FORMATS = [EAN_13, EAN_8, UPC_A, UPC_E]` (packaging QR codes are ignored), decoding from a downscaled canvas at ~10 fps; a code is accepted after **2 identical consecutive reads**; the same code is debounced for 2 s; decoding **pauses while the Menge-Sheet is open** and resumes after `Hinzufügen`/close.
- On accept: reticle flashes accent once, `haptic()`, lookup starts. Bottom row: text buttons `Code eingeben` (NumPad → lookup) and `Suchen` (→ Hinzufügen sheet, Suchen segment). A `Zuletzt` chip strip sits above the controls for 1-tap re-adds without scanning. Counter `3 hinzugefügt` appears after the first add; hint `Nächstes Produkt…`.
- Lookup (`off.js`): local `foods` by barcode first (instant, offline). Else `GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json?fields=product_name,product_name_de,brands,nutriments,serving_size,product_quantity,quantity,image_small_url`, timeout 5 s. Mapping: name = `product_name_de || product_name`; brand = first of `brands`; `per100.kcal = nutriments['energy-kcal_100g'] ?? nutriments['energy-kj_100g']/4.184 ?? nutriments['energy_100g']/4.184`; `protein = proteins_100g`, `carbs = carbohydrates_100g`, `fat = fat_100g` (missing → `null`); `servingG` = first number of `serving_size` matching `/(\d+[.,]?\d*)\s*(g|ml)/`; `packageG` = `product_quantity` or parsed `quantity` (`500 g`, `1 l` → 1000 ml); `unit` = ml if the quantity is in l/ml. Save to `foods` (`source:'off'`) → cached forever. Missing `per100.kcal` or 404/timeout → Menge-Sheet in **manual mode** with the barcode attached.
- While loading: Menge-Sheet opens immediately with a shimmer header `Lade Produkt…`; result fills in.

### 6.3 Hinzufügen sheet — Suchen segment (`Sheet full`)
- `SegmentedControl` `Suchen | Schnell` on top; `×` right.
- Search field `Lebensmittel suchen…` (autofocus allowed here). Results: local `foods` instantly (name/brand substring), each `ListRow` with `pro 100 g: 63 kcal · 11 g P`, a `★` toggle (favorite) and a right quick-add button `+ 300 g` (last grams; 1 tap adds with the last amount) — tapping the row opens the Menge-Sheet.
- Below local results: button `Im Internet suchen` → `GET https://world.openfoodfacts.org/cgi/search.pl?search_terms=…&search_simple=1&action=process&json=1&page_size=20&fields=code,product_name,product_name_de,brands,nutriments,serving_size,product_quantity,image_small_url` (explicit tap, 8 s timeout, spinner, `Keine Treffer` / `Keine Verbindung`). Tap result → cached into `foods` → Menge-Sheet.
- Footer link `Eigenes Lebensmittel anlegen` → manual product form (6.4 manual mode without barcode).

### 6.4 Menge-Sheet (amount, `Sheet auto`)
Layout top to bottom:
1. Header: 56 px product image (`image_small_url`, cached by the browser) or placeholder · name 17 px · brand 13 px muted · line `pro 100 g: 63 kcal · 11 g P · 4 g KH · 0,2 g F` · text link `Werte bearbeiten` (switches to manual fields). Caption `für Mo, 22. Dez.` when the target day is not today.
2. Amount `Stepper`: step 10, unit `g` or `ml`, long-press accelerates, tap value → NumPad (0 decimals). Prefill chain: `foods.lastGrams` → `servingG` → `100`.
3. Preset chips (only those available, max 4): `Zuletzt 300 g` · `Portion 150 g` · `100 g` · `Packung 500 g`.
4. Live line `= 189 kcal · 33 g Protein · 12 g KH · 0,6 g Fett` (tabular, updates on every change).
5. Meal chips (single-select) `Frühstück · Mittag · Abend · Snacks`, preselected by `autoMeal(now)` or the `+` that opened the sheet.
6. Primary `Hinzufügen` → write entry, update `lastGrams/lastUsed`, toast with `Rückgängig`, close; if opened from the Scanner the Scanner resumes decoding. Edit mode (opened from a row): title `Eintrag ändern`, primary `Speichern`, text `Löschen`.
7. **Manual mode** (`Nicht gefunden – Werte eingeben`, or `Werte bearbeiten`, or `Eigenes Lebensmittel anlegen`): fields `Name` (text), `Marke (optional)`, then per 100 g: `kcal` · `Protein` · `Kohlenhydrate` · `Fett` (NumPad, 1 decimal); only `Name` + `kcal` needed to enable the button; amount stepper and meal chips as above; primary `Speichern & hinzufügen` stores the product in `foods` (`source:'manual'`, barcode attached when scanned) so the next scan is instant and offline.
8. (could) In manual mode a button `Etikett fotografieren` sends a photo of the nutrition label to Gemini (same key) and prefills the per-100 g fields.

### 6.5 Hinzufügen sheet — Schnell segment
- Fields: `Name (optional, z. B. Döner)`; `Stepper` `kcal` (step 50, default 500); `Stepper` `Protein g` (step 5, default 30); collapsed row `KH / Fett ergänzen` revealing two more steppers; meal chips; primary `Hinzufügen`. Saved as `foodEntries` with `foodId:null`, `grams:null`, name `Schnell-Eintrag` if empty; appears in Zuletzt (re-add copies the macros).
- (could) `Foto schätzen`: photo → Gemini returns `{name, grams, kcal, protein, carbs, fat}` for the visible portion → prefills this form (always editable, never auto-saved).

Edge cases: OFF values per serving only (`_serving` without `_100g`) → manual mode with the serving values suggested in a caption; ml products use `ml` unit but identical math; a product deleted from Zuletzt is not possible (derived), but a favorite can be un-starred; `Im Internet suchen` offline shows `Keine Verbindung – eigene Lebensmittel werden weiterhin gefunden`.

## 7. Kalender (month grid, day sheet with training types, auto-marking from logged sets, week count, streak)

Route `#/kalender`. Purpose: a month of boxes that turn green; tap a day to see/set the workout type; week count and streak on top.

Layout top to bottom:
1. **Header**: `‹ Dezember 2026 ›` (month navigation; `›` disabled beyond the current month), right text button `Heute` (jumps to the current month, pulses today's box once).
2. **Week-goal line**: `Diese Woche 3 von 4` with 4 small goal boxes filling (accent when filled); right `6 Wochen in Folge` (hidden when streak < 2).
3. **Weekday row** `Mo Di Mi Do Fr Sa So`; **month grid** of ≥ 44 px rounded squares (radius 10, 6 px gap): trained day = accent fill + white 2-letter code (`SO`-days with unknown type show a white dot); past untrained = hairline outline; future = faint, not tappable; today = 2 px ink ring; a completed week (trained days ≥ weekGoal) gets a small accent `✓` at the row's right margin. Legend line below (11 px muted): `PU Push · PL Pull · BE Beine · OK Oberkörper · GK Ganzkörper · CA Cardio · SO Sonstiges`.
4. **Month summary**: `11 Trainings · 142 Sätze · 48,2 t` and type counts `Push 4 · Pull 4 · Beine 3`.
5. **Chart** `Gym-Tage pro Woche`: `svgBars` for the last 12 ISO weeks (0–7), dashed goal line at `weekGoal`, bars at/above goal in accent, others neutral, current week outlined; x-labels first and last week (`KW 41`, `KW 52`). Hidden until ≥ 2 weeks contain data.
6. Tap a day (today or past) → **Tag-Sheet** (`Sheet half`, so the tapped box stays visible and turns green in place).

**Tag-Sheet** layout top to bottom:
1. Title `Mo, 22. Dez.`; right `×`.
2. `Trainiert:` single-select chips `Push · Pull · Beine · Oberkörper · Ganzkörper · Cardio · Sonstiges`; selected chip = accent fill; an `auto` micro label on the chip while `typeSource:'auto'`. Tap → saves `workoutDays{date,type,typeSource:'manual'}` instantly, box turns green, toast `Tag markiert: Push · Rückgängig`. Tapping the selected chip again: day without sets → removes the workoutDay (`Nicht trainiert`); day with sets → back to `auto`. If the day has no sets, the sheet auto-closes 600 ms after a chip tap.
3. Sets of the day grouped by machine: 40 px thumb · name · `80×10 · 80×10 · 75×12` · session volume; tap → `#/dex/:id`. Button `+ Satz` (→ Maschine wählen → Satz-Sheet with this date preset; label `Satz nachtragen` for past days).
4. Line `Essen: 2.150 kcal · 158 g Protein` (hidden if no entries).
5. `Notiz hinzufügen…` single-line field (saves on blur to `workoutDays.note`; creates the workoutDay with `type:null` if needed — a note alone does not mark the day trained).

Auto-marking: the first saved set of a date creates `workoutDays{date, type: inferType(date), typeSource:'auto'}`; every later set/delete on that date recomputes the type while `typeSource` is `auto`. Manual types are never overwritten.

Empty state (no workoutDays at all): under the grid a line `Tippe auf einen Tag, um dein Training einzutragen – oder logg einfach einen Satz, dann wird der Tag automatisch grün.`

Edge cases: the month grid pads leading days from the previous month as blank cells; `Heute` box in a different month than displayed is simply not visible; weeks spanning two months count correctly (ISO week keys `YYYY-Www`); streak and week counts use `workoutDays` with `type !== null || setsOnDate ≥ 1`.

## 8. Gewicht (entry + trend chart)

Entry lives on the Heute card (section 1.5) so this screen is for the trend. Route `#/gewicht` (pushed from Heute).

Layout top to bottom:
1. **Header**: `‹ Heute` · title `Gewicht`.
2. **Current block**: `82,4 kg` (40 px tabular) · `Ø 7 Tage 82,7 kg` · `−0,6 kg in 7 Tagen · −2,3 kg in 30 Tagen` (deltas computed on the 7-day average; omitted when not enough data).
3. **Range** `SegmentedControl` `30 Tage · 90 Tage · 1 Jahr`.
4. **Chart** `svgLine`: raw daily points in light muted, 7-day moving average as the ink line, y-range `min − 1 … max + 1 kg` (never from 0), two y-labels, dashed `Zielgewicht` line if `settings.targetKg`. Fewer than 2 entries → `Ab 2 Einträgen siehst du den Trend.`
5. **Entry row**: the same ±0,1 `Stepper` (auto-save as on Heute) + `Datum` (`<input type="date">`, default today, max today) for backfill — changing the date re-targets the stepper to that date's entry (prefilled with it or the nearest earlier value).
6. **Verlauf** list: `ListRow` `Di, 23. Dez.` · right `82,1 kg`; swipe-left delete + undo; tap → loads the row into the entry row.

Edge cases: one entry per date (upsert); the Heute card and this screen share the same stepper component and debounce; weights accepted 30–300 kg; the 7-day average uses available entries within the trailing 7 days (not zero-filled).

## 9. Mehr / Einstellungen (goals incl. simple calculator, AI key, units, theme, export/import, week goal)

Route `#/einstellungen` (pushed from the Heute gear). One grouped list, no sub-wizards. Layout top to bottom:

1. **Ziele**: rows `Kalorien` (`2.400 kcal`), `Protein` (`160 g`), `Kohlenhydrate` (`260 g`), `Fett` (`75 g`) — tap → NumPad (0 decimals), saved on `Fertig`. Button `Vorschlag berechnen` → `Sheet auto`: `Körpergewicht` stepper prefilled with the last weight (or 80,0), `SegmentedControl` `Abnehmen · Halten · Aufbauen`, computed lines `Kalorien 30 kcal/kg −300 = 2.170` · `Protein 2 g/kg = 165 g` · `Fett 25 % = 60 g` · `Kohlenhydrate Rest = 243 g`, caption `Faustformel, kein Ernährungsrat.`, primary `Übernehmen`. Formulas: `kcal = round(30·kg) + {−300, 0, +300}`; `protein = round(2·kg)`; `fat = round(kcal·0.25/9)`; `carbs = round((kcal − protein·4 − fat·9)/4)`. Row `Zielgewicht (optional)` (1 decimal). Row `Trainingstage pro Woche`: `SegmentedControl` `2 · 3 · 4 · 5 · 6` (default 4) → `weekGoal`. Toggle `Kohlenhydrate & Fett anzeigen`.
2. **Eingabe**: `Gewichtsschritt` `1 · 2,5 · 5 kg` (global default; per-machine override in the Satz-Sheet/Detail) · toggle `Haptik`.
3. **KI-Erkennung**: `Gemini API-Key` (`<input type="password">` with a paste button and show/hide), button `Testen` (tiny text-only request → status `Aktiv` / `Ungültiger Key` / `Keine Verbindung`), status line `Aktiv` / `Nicht eingerichtet`, toggle `KI verwenden`, link `Key in Google AI Studio erstellen`, caption `Fotos gehen nur zur Erkennung an Google und werden sonst nur auf diesem Gerät gespeichert. Ohne Key wählst du die Maschine selbst.`
4. **Einheiten**: v1 is fixed to `kg · g · kcal` — no UI row; conversions, if ever needed, happen in `format.js` only.
5. **Darstellung**: `SegmentedControl` `System · Hell · Dunkel`.
6. **Daten**: `Exportieren (JSON)` with toggle `Fotos einbeziehen` (default on) → builds `{version:1, exportedAt, machines (photo/thumb as base64 data URLs when included), sets, workoutDays, foods, foodEntries, weights, settings (without geminiKey)}` → `navigator.share({files:[File]})` when available, else a download link `gymdex-2026-12-23.json`; sets `lastBackupAt`. `Importieren` → file picker → validation → preview sheet `14 Maschinen · 312 Sätze · 230 Essen-Einträge · 41 Gewichte` with `Zusammenführen` (upsert by id; workoutDays/weights by date; machines whose `nameNorm` matches an existing one are merged into it) or `Ersetzen` (confirm 0.5/3). Caption `Letztes Backup: 3. Dez.` (or `Noch kein Backup`) and storage line `38 MB belegt` from `navigator.storage.estimate()`. Quiet reminder row (should): shown only here when `lastBackupAt` is older than 30 days: `Backup empfohlen`.
7. **App**: `Zum Home-Bildschirm hinzufügen – so geht's` (hidden when standalone), `Version 1.0`, `Alle Daten löschen` (0.5/4; clears all stores and the SW cache, reloads).

Edge cases: an invalid key keeps `useAI` on but recognition falls back to the picker silently; import of a file from a newer `version` → `Datei stammt aus einer neueren Version` and aborts; export with photos can reach tens of MB — show the size in the button caption after building (`≈ 12 MB`).

## 10. Gamification rules (XP/level formula, PR definition, badges list, how they are shown)

Every reward is a true fact about the data, shown as one line + one haptic, never as a modal, confetti, mascot or sound. All values are computed in `stats.js` at render time (no stored XP).

- **Set XP**: `setXP = max(5, round(weight × reps / 10))` ("1 XP je 10 kg bewegt"); weight 0 → 5 XP. Cardio (should): `setXP = minutes × 5`.
- **Machine XP** = Σ setXP of its sets. **Machine level** `L = floor(sqrt(xp / 100)) + 1`; level L starts at `100·(L−1)²` (Lv 2 = 100, Lv 5 = 1.600, Lv 10 = 8.100). Progress to next level `= (xp − 100·(L−1)²) / (100·(2L−1))`. Shown as the 2 px bar on the Dex card, `Lv 4` in card lines, and the level block in the Detail (`Level 6 · 2.900 / 3.600 XP`). Levels are never compared between machines and never used for sorting.
- **Profile level**: same formula with 500 instead of 100 over the sum of all machine XP (`L = floor(sqrt(totalXP/500)) + 1`). Shown only as the pill `Lv 5` in the Dex header → **Profil-Sheet (should)**: `Level 5` (34 px), progress bar, `9.240 / 12.500 XP`; totals grid 2×3 `12 Maschinen · 148 Sätze · 182 t bewegt · 34 Trainingstage · 6 Wochen in Folge · 7 Rekorde`; `Abzeichen` grid 3 per row, monochrome 28 px line icons: unlocked = ink + small accent dot + date, locked = 35 % opacity + criterion with remaining count (`25 Maschinen · noch 13`).
- **Level-up moment**: the `Satz speichern` morph reads `Gespeichert · Level 6` (accent, 1.2 s), one `haptic()`. Nothing else.
- **PR definition** (per machine, per saved set): a set is a PR if `weight > max(weight of all earlier sets)` **or** `e1RM(set) > max(e1RM of all earlier eligible sets)` (eligible = reps ≤ 10). No PR is announced during the machine's **first session** (baseline). Session-volume records appear in `Rekorde` but are not celebrated inline.
- **PR moment**: button morphs to `Neuer Rekord · 85 kg × 6`, the value scales 1→1.08→1 over 300 ms, one `haptic()`; the set row gets a `PR` tag; the Dex card shows `PR` for 7 days; the Heute machine row shows `↑ PR`; the `Rekorde` list and the Satz-Sheet context line `Rekord 85 kg × 6` update.
- **Daily rhythm**: saving the first set of a day fills the week-strip box (250 ms scale-in), adds the green dot to the Heute tab icon and the trained-today dot on the card.
- **Weekly rhythm**: `3 von 4 diese Woche`; a complete week gets the `✓` in the calendar margin; `N Wochen in Folge` is plain text shown only when N ≥ 2 and disappears silently when broken — no "verloren" copy, no flames, no daily streaks.
- **Badges (should)** — fixed list of 12, derived from data: `Erste Maschine` (≥1 machine) · `10 Maschinen` · `25 Maschinen` · `100 Sätze` · `1.000 Sätze` · `10 t bewegt` (Σ volume ≥ 10.000 kg) · `100 t bewegt` · `1.000 t bewegt` · `4 Wochen Serie` · `12 Wochen Serie` · `Alle Muskelgruppen` (≥ 1 machine in each of Brust/Rücken/Schultern/Arme/Beine/Bauch) · `Erster Rekord`. Unlock = one 4 s toast `Abzeichen: 100 Sätze` (no action). Unlock dates are derived by replaying sets chronologically (no stored state).
- **Collection cues**: Dex header counter `14 Maschinen · 47 Trainings`, `Neu` tag for 7 days, `Lange nicht` sort + muted `vor 3 Wochen` as the only neglect cue. No daily login rewards, no streak freezes, no rarity tiers, no social features.

## 11. Stats definitions (exact formulas: volume, e1RM Epley, streak, week count, "neglected")

All functions are pure over the in-memory stores; `machineStats(id)` is memoized and invalidated on any `sets`/`machines` change.

- **Session** = all sets of one machine on one `date`. `sessions(machine)` sorted by date ascending. `machine.lastDate` = date of the last session. **Training/“Trainings”** count = number of sessions (distinct dates), used by `Am häufigsten` and the Dex header (`47 Trainings` = distinct dates with ≥ 1 set across all machines).
- **Volume**: `setVolume = weight × reps`; `sessionVolume = Σ setVolume`; `machineVolume = Σ over all sets`; `dayVolume = Σ over all sets of a date`. Displayed via `fmtVolume`. Cardio sets (should) contribute 0 volume and are shown as `Minuten gesamt = Σ reps`.
- **e1RM (Epley)**: `e1RM = weight × (1 + reps / 30)`, computed **only for sets with 1 ≤ reps ≤ 10 and weight > 0**; otherwise `null`. `machine.e1RM = max(e1RM)`; `—` when no eligible set. `sessionBestE1RM = max(e1RM in session)` (null if none).
- **Rekord (PR)**: `bestSet` = set with the highest weight (ties → higher reps, then later date); `bestE1RM` = highest e1RM with its date; `bestSessionVolume` with date. `isPR(set)` as defined in section 10, evaluated against sets with earlier `ts` only, and false for any set in the machine's first session.
- **Best weight per session** (chart series) = `max(weight)` in the session; e1RM series = `sessionBestE1RM` (sessions without eligible sets are skipped); volume series = `sessionVolume`. Last 12 sessions.
- **Trend**: requires ≥ 4 sessions, else `Noch zu wenig Daten`. `metric(session) = sessionBestE1RM ?? sessionBestWeight`; `last = mean(metric of the last 3 sessions)`; `prev = mean(metric of up to 3 sessions before those)`; `Δ = (last − prev) / prev`. `Δ ≥ +0.025` → `Aufwärts`, `Δ ≤ −0.025` → `Abwärts`, else `Stabil`. Text `+4 % in 6 Trainings` (N = sessions used).
- **Neglected („Lange nicht")**: `daysSince = today − lastDate`; a machine is neglected when `daysSince ≥ 14`; shown as muted `vor 3 Wochen` on the card and sorted first by `Lange nicht` (ascending `lastDate`; machines without sets last).
- **Day type inference** `inferType(date)`: count today's sets per muscle bucket using each set's machine muscles (a machine with several muscles counts in each bucket): `push` = Brust, Schultern, Trizeps; `pull` = Oberer Rücken, Latissimus, Unterer Rücken, Bizeps; `legs` = Quadrizeps, Beinbeuger, Gesäß, Waden, Adduktoren/Abduktoren; `core` = Bauch; `cardio` = sets of category Cardio. Rules in order: only cardio → `Cardio`; let `tot = push+pull+legs` (ignore core): `tot = 0` → `Sonstiges`; `legs/tot ≥ 0.6` → `Beine`; `legs = 0` and `push/tot ≥ 0.7` → `Push`; `legs = 0` and `pull/tot ≥ 0.7` → `Pull`; `legs = 0` → `Oberkörper`; otherwise → `Ganzkörper`.
- **Trained day**: `isTrained(date) = workoutDays[date]?.type != null || setsOn(date) ≥ 1`.
- **Week count**: ISO week Mon–Sun; `trainedDays(week) = count of dates in the week with isTrained`; display `trainedDays von weekGoal diese Woche`; `isComplete(week) = trainedDays(week) ≥ settings.weekGoal`.
- **Streak („Wochen in Folge")**: `n = 0; for w = lastWeek, lastWeek−1, …: if isComplete(w) n++ else break;` then `if isComplete(currentWeek) n++`. The current week neither breaks nor counts until complete. Display only when `n ≥ 2`.
- **Month summary**: `Trainings` = trained days in the month; `Sätze` = sets in the month; volume = Σ setVolume in the month; type counts from `workoutDays.type`.
- **Weight trend**: `avg7(date) = mean(kg of entries with date in (date−6 … date])`; deltas `avg7(today) − avg7(today−7)` and `− avg7(today−30)` (shown only if both ends have ≥ 1 entry); chart y-range `[min(raw)−1, max(raw)+1]`.
- **Nutrition**: `sum(date) = Σ entries of the date`; `kcalRemaining = goals.kcal − sum.kcal` (may be negative); bar fill `min(1, ist/ziel)`; protein reached when `ist ≥ ziel`. Entry macros from a food: `value = per100.value × grams / 100`, rounded to integers (fat/protein 1 decimal allowed in the live line, stored as numbers).
- **Totals (profile/badges)**: `machines.length`, `sets.length`, `Σ volume`, `trainedDays total`, `streak`, `count of sets with isPR`.

## Don't-Liste
- No confetti, gold/luxury styling, gradients, mascots, motivational quotes, sounds, streak flames or particle effects (user explicitly rejected 'looks too AI, too stuffed').
- No second accent color: green is reserved for trained/done/goal reached/PR/level progress; primary buttons, active tabs and selected chips are ink, never green; nothing is ever red.
- No negative states or shaming copy: no 'Serie verloren', no 'du hast verpasst', no red over-goal bars, no daily streaks, no streak freezes, no push/nag notifications.
- No rings/donuts for macros — horizontal bars with readable 'ist / ziel' numbers only; no chart renders with fewer than 2 data points.
- No confirmation dialogs except the four listed (machine with sets delete, merge, import replace, delete all); everything else is immediate + 5 s Rückgängig toast.
- No required fields anywhere in a logging flow (meal, type, muscles, name are inferred or defaulted).
- No <input type=file capture> as the primary camera path (adds the 'Foto benutzen' tap) — only as fallback; no BarcodeDetector API (not on iOS Safari); no QR-code decoding (EAN/UPC only).
- No auto-saving of AI results: a machine or set is only created on the user's Satz speichern tap; AI results never overwrite a user's manual choice.
- No UTC dates (toISOString) for day keys; no weeks starting Sunday.
- No base64 photo strings in IndexedDB (Blobs only), no uncompressed photos, no photo persisted unless it becomes the card image.
- No autofocus inside sheets (except the Essen search field), no inputs under 16 px, no history entries for sheets.
- No onboarding wizard, login, accounts, backend, cloud sync, sharing or social features.
- No frameworks, bundlers or third-party libraries beyond the vendored ZXing UMD build.
- No text, scrims or gradients on top of machine photos; card text sits below the photo.
- No more than 5 Dex sort options and no level-based sort or machine-vs-machine level comparison.
- No 'Noch nicht gesammelt' silhouette cards, no 12-month heatmap, no year view (dropped: scope and clutter).
- No rotation suggestion for the training type, no editable training-type list, no 'Tag endet um 03:00' setting (v1 uses the local calendar day).
- No per-set rest countdown timer with alarms (only the passive 'vor 1:20' count-up).
- No lbs/unit switching in v1 (kg/g/kcal fixed).
- No long-press-only features: every action is reachable via a visible control (long-press is only an optional accelerator).
- No cardio-specific data model changes in v1 (should-tier mapping reuses weight=Stufe, reps=Minuten).
- No API key in exports, no logging of the key or images, no personal data in URLs.

## Offene Entscheidungen
- weekGoal default: 4 (chosen, two proposals) vs 3 (one proposal) — trivial to change in settings defaults.
- NumPad component vs native <input inputmode=decimal>: spec says build the NumPad; fall back to native only if the team runs out of time.
- Gewicht card auto-save (chosen, saves 1 tap) vs explicit Speichern button (more consistent with the other sheets) — flip if gym testing shows accidental saves.
- Profil & Abzeichen sheet and the Dex level pill are 'should': decide after the first real gym session whether they stay or the Dex header stays plain.
- Cardio handling (Stufe/Minuten mapped onto weight/reps) is 'should'; if cardio is never logged, drop it entirely.
- Gemini model id ('gemini-2.5-flash') and confidence threshold 0.7 should be tuned with 10–20 real gym photos.
- Haptic trick via <input type=checkbox switch> is iOS-version dependent; keep the toggle but verify on the user's iPhone.
- Letzte-Maschine-Leiste (should) vs relying on the Heute '+ Satz' rows — decide after testing a real session with pauses.
- Export file size with photos may reach tens of MB; consider a default of 'ohne Fotos' if iOS share fails for large files.
- Whether Open Food Facts text search is fast enough on the user's mobile network to stay behind one button or should be removed in favor of local foods + manual entry.