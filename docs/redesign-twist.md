# GymDex – Redesign-Twist · Endfassung

> Historisches Design-Dokument (Stand 24.12.2026), seitdem in mehreren Politur-Runden verfeinert. Wo es von DEV.md, SPEC.md oder dem Code abweicht, gelten diese.

Stand 24.12.2026 · Grundlage: Entwurf (12 Ideen + Phase 2) und Kritik (JSON-Urteile) · Code-Stand `main` 6521d90 (nur gelesen, nichts geändert).
Leitplanken: schlicht, aufgeräumt, wenig Tippen (Foto → Erkennung → Satz in Sekunden). Kein Gold/Luxus, kein Konfetti, keine bezahlten Dienste, keine neuen Abhängigkeiten, System-Schrift. iOS: kein `navigator.vibrate`, kein Ton ohne Geste, Timer nur über Zeitstempel + `visibilitychange`, kein Web Push, Web Speech nur als Zusatz mit Fallback.

Aufwand-Skala: S ≈ halber Agent-Lauf · M ≈ ein Lauf · L ≈ zwei Läufe (eine Datei-Gruppe, inkl. Tests).

---

## Kurzfassung

| | Bleibt | Verworfen |
|---|---|---|
| P0 | Look-Umbau · **Kern-Twist: Mahlzeiten-Foto-Sheet mit Sprachnotiz** | – |
| Welle 1 | 1 Pausen-Timer + „Nochmal" · 3 Progressions-Chip · 4 Rekord-Karte · 12 Wochen-Insight · 7 Essen-Kacheln + Protein-Hinweis | 10 Sprach-Eingabe für Sätze |
| Welle 2 | 2 Trainings-Vorschlag · 6 Dex-Karten + Sparkline · 9 Kalender-Kacheln · 8 Gewichts-Prognose · Dex-Chip-Zähler | 5 Körperkarte · 11 Onboarding |
| Phase 2 | Teilen-Karte | – |

---

## 0 Grundlagen (gelten für alle Upgrades)

### Tokens (`css/app.css :root`, aus `tools/mockup/neues-ui.html`)
- Farben: `--bg #0a0a0b` · `--surface #161618` · `--surface-2 #202024` · `--tile #ffffff` · `--tile-ink #0b0b0c` · `--ink #ffffff` · `--muted #8e8e95` · `--muted-2 #5c5c63` · `--line rgba(255,255,255,.08)` · `--accent #35e0d8` / `--accent-ink #052623` · `--lime #d7f25a` / `--lime-ink #1d2605` · `--orange #f0a53a` (nur Dex-Brust-Palette).
- Bedeutung: **Türkis = aktiv/läuft/heute** (Tab, Ring, Heute-Ring, laufende Pause). **Lime = erreicht/erledigt** (trainierter Tag, Ziel erreicht, Rekord, Pause fertig). **Weiße Kachel = Zahl.** Glow nur als statischer Radial-Hintergrund oben (kein animierter Glow außer der Rekord-Karte).
- Radien: `--r-card 24px` · `--r-tile 22px` · `--r-pill 999px`.
- Typo: Display-Titel 46 px / 900 / uppercase / −0.035em / line-height .95. Kachel: Label 11 px 700 uppercase .08em · Zahl 42 px 900 tabular −0.04em · Sub 10,5 px 700 uppercase .07em · Balken 5 px. Chips 40 px, 15 px 700, Rand `inset 0 0 0 1.5px rgba(255,255,255,.14)`, aktiv türkis gefüllt.
- Tab-Bar: Pille `left/right 22px`, `bottom calc(var(--safe-b) + var(--tabbar-gap))`, Höhe `var(--tabbar-h)`, Hintergrund `#141416`, Scan-Kreis 58 px türkis (`margin-top −26px`). **Neue Variablen `--tabbar-h: 68px; --tabbar-gap: 14px`.**

### Korrekturen aus der Kritik (verbindlich)
1. **Dark-only.** `applyTheme()` (app.js) schreibt immer `#0a0a0b` in `meta[name="theme-color"]`; beide `<meta name="theme-color">` in `index.html` → `#0a0a0b`; `apple-mobile-web-app-status-bar-style` → `black-translucent`; Theme-Segment in `settings.js` entfällt (`settings.theme` wird ignoriert, keine Migration nötig).
2. **Alle vier Offsets** hängen an den neuen Variablen (Basis `B = var(--tabbar-h) + var(--tabbar-gap) + var(--safe-b)`):
   `#view { padding-bottom: calc(B + 24px) }` (app.css 69–70) · `.toast-host { bottom: calc(B + 12px + var(--lift, 0px)) }` (app.css 196) · `.dex-bottom { bottom: calc(B) }` (dex.css 67) · dex.css 72 wird ersetzt durch `body[data-view="dexDetail"] { --lift: 86px }`. Scan-Ausnahmen (app.css 73–74, 197) bleiben. `--lift` ist der einzige Stapel-Mechanismus (Pausen-Pille setzt ihn zusätzlich, siehe 1).
3. **Reduced-Motion** (app.css 355 killt alle Animationen und Transitions): jeder Fortschritt (Kachel-Balken, Protein-Balken, Pausen-Ring) wird per JS als Inline-Style gesetzt (`width`, `stroke-dashoffset`), nie über Keyframes. Zustände müssen ohne Bewegung lesbar sein (Farbe + Text).
4. `#view` behält die opacity-only `viewIn`-Animation. **Fixe Elemente (Pausen-Pille) liegen in `#layer`, z-index 25** (zwischen `.tabbar` 20 und `.sheet-backdrop` 30).
5. `DEFAULT_SETTINGS` (store.js) nur **+ `restSec: 90`** (0 = Aus). Kein `voiceInput`, kein `onboardingDone`. Deep-Merge versorgt Bestandsdaten.
6. Neue Datei **`js/core/insights.js`**: reine Funktionen über `state`/stats, eigene Memo-Map, geleert im selben `on('change')`-Pfad wie `stats.js` (sets/machines/workoutDays/weights/foodEntries/settings). Kein DOM, alles in node testbar. `now`/`today` immer als Parameter injizierbar.
7. Neue Dateien in `sw.js` `SHELL` eintragen, **`CACHE = 'gymdex-v3'`**, `APP_VERSION` → `1.1.0`.
8. Tests in `tools/test-core.mjs` als eigene, append-only Blöcke je Upgrade (Anhang B).

---

## Kern-Twist: Mahlzeiten-Foto-Sheet mit Sprachnotiz (P0, fehlte im Entwurf)

**Nutzen.** Das ist der ausdrückliche Wunsch: beim Essen ein Foto machen, die KI schaut, was drin ist, eine Sprachnotiz macht es genauer. Heute versteckt sich das als „Foto schätzen" im Schnell-Segment von `addFoodSheet.js` und füllt nur die Stepper eines einzigen Eintrags. Neu: eigene Fläche, mehrere Komponenten je Foto, Korrektur per Stimme oder Text, ein Tap zum Speichern.

**UX** (Mockup rechts, Sheet „Mahlzeit erkannt").
- Essen → Aktionszeile `Foto` (primär türkis) · `Scan` · `Suche` (Grid `1.3fr 1fr 1fr`). Tap Foto → `<input type=file accept=image/* capture=environment>` (gleicher Pfad wie der Maschinen-Scan) → Sheet öffnet sofort mit Foto-Thumb 64 px und Skeleton-Zeilen, bis `estimateMeal` fertig ist.
- Zeile 1: Thumb links, rechts Mic-Feld (`.mic`): türkiser Punkt-Button + „Antippen und sagen, was drauf ist". Beim Hören pulsiert der Punkt (Klasse, bei reduced-motion statisch türkis), Interim-Text kursiv, Ergebnis als Zitat „…". Darunter **immer** ein Textfeld „Oder tippen: z. B. 2 Scheiben, ohne Butter" – ohne Web-Speech-Unterstützung (oder nach einem `not-allowed`) ist das Textfeld das einzige Feld, der Mic-Punkt fehlt. Kein Auto-Fokus (sonst springt die Tastatur hoch).
- Nach Notiz: Button „Neu schätzen" (oder automatisch nach finalem Transkript) → zweiter `estimateMeal`-Aufruf mit Notiz; Liste wird ersetzt, geänderte Zeilen 1,5 s türkis markiert.
- Items (`.items`): je Zeile Name · `−` Gramm `+` · kcal. Schritt ±10 g, Tap auf die Grammzahl → `openNumPad`. Zeile als `listRow` (Swipe-Löschen, bestehendes Muster).
- Summe: „396 kcal" 34 px + „28 G P · 52 G KH · 8 G F". Mahlzeit-Chips Frühstück/Mittag/Abend/Snack, nach Uhrzeit vorgewählt, aktiv lime.
- Primär **„Hinzufügen"** → je Item ein Eintrag; Toast „3 Einträge · 396 kcal · Rückgängig" (Undo entfernt alle drei). **Nie Auto-Save.** Einträge aus Schätzung bekommen `source: 'photo'` und zeigen in der Mahlzeitenliste ein „≈" vor den kcal.
- Tap-Budget: Foto → Erkennung → Hinzufügen = 2 Taps + Foto; mit Stimme +1 Tap.

**Logik/Daten.**
- `ai.estimateMeal(dataURL, { note })`: zweiter Parameter optional (abwärtskompatibel). Prompt-Zusatz „Hinweis des Nutzers hat Vorrang vor dem Bild: …". Rückgabe wie bisher `{name, grams, kcal, protein, carbs, fat, items[]}`; leeres `items` → eine Zeile aus dem Gesamtwert. Zahlen auf `LIMITS` geklemmt.
- `js/core/voice.js`: `isSupported()` (`webkitSpeechRecognition || SpeechRecognition`), `listenOnce({ lang: 'de-DE', timeoutMs: 6000, onInterim }) → Promise<string>` (`continuous=false`, `interimResults=true`, `maxAlternatives=1`; leerer String bei Timeout/Stille; reject nur bei `not-allowed`/Fehler → Toast „Mikrofon nicht erlaubt – bitte tippen"). Stop bei `visibilitychange` hidden. Start nur per Tap (Nutzer-Geste). Wird **nur** hier benutzt.
- Skalierung ±10 g linear über `per100 = wert / grams · 100` (`nutrition.scaleItem(item, grams)`), Summe neu rechnen, Grenzen `LIMITS.grams`.
- Speichern wie der manuelle Pfad in `amountSheet.js`: vorhandenes Food mit gleichem Namen (case-insensitiv, `nutrition.findFoodByName`) wiederverwenden, sonst `saveFood({ source: 'photo', per100 })`, dann `addEntry` je Item → `recentFoods` und Suche wachsen sinnvoll mit, kein Katalog-Spam.
- Vertrag (DEV.md): `openMealPhotoSheet({ date, meal, file?, onSaved })`.

**Dateien.** Neu `js/components/mealPhotoSheet.js`, `js/core/voice.js`. Ändern `js/core/ai.js` (note), `js/core/nutrition.js` (`scaleItem`, `findFoodByName`), `js/views/food.js` (Aktionszeile), `css/food.css` (`.mic .items .total .mealchips`), `js/components/addFoodSheet.js` („Foto schätzen" öffnet das neue Sheet; eigene `estimateMeal`-Logik dort raus), `sw.js`, `DEV.md`.

**Aufwand.** M–L (Sheet M, voice.js S, ai/nutrition S, Tests S).

**Risiken.** Web Speech in der installierten iOS-PWA teils ohne Dialog/ohne Ergebnis → Textfeld immer da, Mic verschwindet nach erstem Fehler; Erkennung braucht Netz (Safari → Apple) → 6-s-Timeout, dann Hinweis „Nichts verstanden – tippen". KI-Schätzung ungenau → alles editierbar, nie Auto-Save, „≈"-Kennzeichnung. Kamera-Input Safari-Tab vs. Standalone: identischer Pfad wie der Scanner, bekannt funktionierend.

---

## Upgrades (bleiben)

### 1 Pausen-Timer + „Nochmal" (Welle 1 · M)

**Nutzen.** Pause im Blick ohne Timer-App; zweiter Satz mit gleichen Werten = **1 Tap statt Sheet** (Kernversprechen „wenig tippen"). Das ist mein eigener Twist an der Idee.

**UX.**
- Nach `logSet` im Satz-Sheet startet eine Pille in `#layer`: `position: fixed; left/right 22px; bottom: calc(B + 10px + var(--lift-pill, 0px)); height 56px; z-index 25`. Inhalt: Ring 36 px (SVG, türkis, Fortschritt per JS `stroke-dashoffset`) · „1:12 · Latzug" · Button **„Nochmal 80 × 8"** (weiß) · ×. Swipe nach unten = verwerfen.
- Ablauf: Pille lime, Text „Weiter!", genau 3 Pulse (`.rest-done`, `animation-iteration-count: 3`; reduced-motion: nur Farbe). Bleibt bis Tap/Swipe/nächster Satz/10 min.
- Versteckt solange `sheetCount() > 0` (Satz-Sheet, Picker, Dialoge) und auf `body[data-view="scan"]`; danach wieder sichtbar (Prüfung im 1-s-Tick + `router.onChange`).
- Satz-Sheet-Counter: „Satz 3 · Pause 1:12" solange der Timer läuft, danach wieder „Satz 3 · vor m:ss" (gleiche `updateCounter`-Stelle).
- Stapel: `body.rest-visible { --lift: 66px }`; im Dex-Detail `body[data-view="dexDetail"] { --lift-pill: 86px }` und `.rest-visible { --lift: 152px }` (Toast über Pille über `.dex-bottom`).
- Einstellungen → Karte „Eingabe": Zeile „Pause nach Satz" mit Segment 60 · 90 · 120 · 180 · Aus als `settings-row-stack` (eigene Zeile; `settings-seg-inline` 184 px fasst nur 3 Werte).
- „Nochmal": `logSet({ machineId, date: today(), weight, reps })` ohne Foto → normaler Undo-Toast („80 kg × 8 gespeichert · Rückgängig" → `undoLogSet`), Timer startet neu, Rekord-Karte (4) greift genauso; 300 ms Sperre gegen Doppeltipp.

**Logik/Daten.**
- `restTimer.start({ machineId, setId, weight, reps, durationSec })` → `{machineId,setId,weight,reps,startTs,endTs}` in `localStorage['gymdex.rest']`. `restSec === 0` → kein Start.
- Tick `setInterval` 1 s nur bei sichtbarer Seite; `onVisible(tick)` holt nach Hintergrund auf (`remaining = endTs − Date.now()`).
- Restore in `app.js` nach `store.init`: `workout.restRestorable(saved, now)` = `now < endTs + 10 min` ∧ Set existiert ∧ `store.machine(machineId)` existiert → Pille (ggf. direkt lime ohne Pulse).
- Stop: `on('change')` mit `{store:'sets', type:'remove', key === setId}` (Undo/Löschen) sowie `type:'clear'|'import'` → Pille weg, localStorage leer.
- Reine Helfer `workout.restRemaining(saved, now)`, `workout.restRestorable(saved, now)` (node-testbar). `restTimer` exportiert `start, stop, isActive, remainingMs`. Import-Richtung: setSheet → restTimer → (workout, ui, setFeedback); nie umgekehrt.

**Dateien.** Neu `js/components/restTimer.js`. Ändern `js/components/setSheet.js`, `js/core/workout.js` (zwei Helfer), `js/app.js` (mount/restore), `js/views/settings.js`, `js/core/store.js` (`restSec`), `css/app.css` (`.rest-pill .rest-done`, `--lift`), `sw.js`, `SPEC.md`.

**Aufwand.** M.

**Risiken.** iOS friert Timer ein → nur Zeitstempel, kein Ton, kein Push; Done-Zustand ist beim Zurückkehren sichtbar. Undo eines „Nochmal"-Satzes stoppt die Pille (der vorige Satz hat dann keine Pille mehr – akzeptiert). Pille darf Tab-Bar-Taps nicht blocken (`pointer-events` nur auf der Pille).

### 2 Trainings-Vorschlag (Welle 2 · gekürzt · S + S)

**Nutzen.** Beim Öffnen sofort wissen, was dran ist – als Hinweis, nie als Automatik.

**UX.** Heute-Trainingskarte Zustand A: eine 15-px-Zeile „Heute dran: Beine · zuletzt Do" über den `typeChips`; der vorgeschlagene Chip bekommt 1,5 px türkisen Outline (nicht gefüllt – gefüllt heißt gewählt). Darunter max. 3 Maschinen-Chips der letzten Session dieses Typs „Beinpresse 180 × 10" (Werte `prefillFor(machineId, today())`) → `openSetSheet({ machineId })`. Die TRAINING-Kachel zeigt den Vorschlag nie als Zahl (bleibt „—" + „NOCH NICHT TRAINIERT"). Nur ein Typ in der Historie → Caption „Wie immer: Ganzkörper", kein Outline. Keine Historie → nichts.

**Logik/Daten.** `insights.suggestNextType(today)` → `{ type, lastDate, machines:[{id,name,weight,reps}] } | null`. Pattern-Modus: Übergänge type_i → type_{i+1} der letzten 8 Wochen zählen; hat der letzte Typ ≥ 2 Übergänge → häufigster Nachfolger. Sonst Rotation: enthält die Historie `upper` → upper ↔ legs; sonst push → pull → legs → push; nur `full` → full. `cardio`/`other` werden übersprungen (letzter Nicht-Cardio-Tag zählt). Heute schon trainiert → null.

**Dateien.** `js/core/insights.js`, `js/views/home.js`, `css/home.css`, `test-core.mjs`.

**Aufwand.** S (insights) + S (home). **Risiken.** Unregelmäßige Nutzer → wirkt falsch → deshalb nur Hinweis; Doppelung mit Insight-Zeile (12) wird dort unterdrückt.

### 3 Progressions-Chip (Welle 1 · gekürzt · S)

**Nutzen.** Nächster Schritt mit einem Tap, ohne Stepper-Tipperei.

**UX.** In `renderContext()` (setSheet.js) ein zusätzlicher Chip „↑ 82,5 × 8" (Klasse `sset-ctx-up`, türkis wie `sset-ctx-pr`), sobald `lastSessionBefore` existiert und Typ ≠ Cardio. Reihenfolge: ↑ zuerst, dann letzte Sätze, Rekord zuletzt; `.sset-context` scrollt horizontal. Tap = `setValues(next)`, speichert nichts. Kein neuer Button, keine neue Zeile. Bodyweight (Gewicht 0) → „↑ – × 9" (reps + 1, max 100).

**Logik/Daten.** `insights.progressionFor(machineId, date)` → `{ same, next }`: Basis = bester Satz (e1RM) der letzten Session; `step = machine.stepKg ?? settings.stepKg`; `next.weight = min(round(weight + step, step), LIMITS.weight.max)`; Cap erreicht → reps + 1. Keine 28-Tage-/Wiederholungs-Regel.

**Dateien.** `js/components/setSheet.js`, `css/scan.css`, `js/core/insights.js`, `test-core.mjs`. **Aufwand.** S. **Risiken.** Chip-Zeile voll → horizontales Scrollen, ↑ bleibt vorn.

### 4 Rekord-Moment (Welle 1 · S)

**Nutzen.** Rekord fühlbar, ohne Konfetti.

**UX.** Statt normalem Toast eine `.toast.toast-record`-Lime-Karte 72 px: Eyebrow „REKORD · BRUSTPRESSE", Hauptzeile „85 kg × 6", Sub „+2,5 kg · e1RM 104 kg" (e1RM nur wenn verbessert); reiner e1RM-Rekord → Haupt „e1RM 104 kg", Sub „+3 kg". Rechts „Rückgängig". 5 s. Türkiser Rand-Glow nur an dieser Karte (Klasse + Transition 2,5 s; reduced-motion statisch). Einmal pro Maschine und Tag (`recordShownFor`-Set); weitere Rekorde → normaler Toast mit „· Rekord". Badge-Toasts weiterhin ab 5,2 s (`queueBadgeToasts`).

**Logik/Daten.** Vor `logSet` `machineStats(id)` → `bestSet/bestE1RM` merken (Memo wird bei sets-Änderung geleert, danach neu lesen). `ui.toast({ kind: 'record', eyebrow, text, sub, action, duration: 5000 })` – Erweiterung der bestehenden Optionen, Host bleibt `#toast`. Gemeinsame Hilfe **`js/components/setFeedback.js`**: `snapshotBefore(machineId)` und `afterSave(res, before)` (Haptic, Toast/Rekord-Karte, Badge-Queue, Undo) – genutzt von `setSheet.js` **und** `restTimer.js` („Nochmal").

**Dateien.** Neu `js/components/setFeedback.js`. Ändern `js/core/ui.js`, `css/app.css`, `js/components/setSheet.js`, `sw.js`. **Aufwand.** S (+S setFeedback). **Risiken.** Rekord + Badge gleichzeitig → Queue; Undo auf der Karte stoppt die Pille über das sets-remove-Event automatisch.

### 6 Dex-Karten + Sparkline (Welle 2 · gekürzt · M)

**Nutzen.** Der Dex wird die farbige Sammlung (Mockup Mitte) – „das farbige" war gewünscht.

**UX.** Eine Spalte. Karte 128 px, Gradient je Hauptgruppe, **kein Foto als Hintergrund**, stattdessen rundes 56-px-Thumb oben rechts (ohne Foto: Muskel-Icon). Oben links Pille „LEVEL 4 · RÜCKEN" (`rgba(0,0,0,.28)`), Name 26 px/900, Meta „82,5 kg × 8 · e1RM 104 kg · heute" (vernachlässigt: „· 3 Wochen her"), unten XP-Balken (weiß auf `rgba(0,0,0,.18)`, Breite per JS). Rechts unter Meta Sparkline 64×24 (letzte 8 Sessions e1RM; Cardio: Minuten), Strich in Palette-Ink, Opazität .7. Filter-Chips, Suche, Sortier-Sheet bleiben. **Filter-Chips mit Wochen-Zähler** „Rücken · 12" (0 → gedimmt) – Ersatz für die Körperkarte. Level-Ring (54 px) und Profil-Sheet → später.
Detail: `statTile` weiß; Level-Karte „Nächstes Level: noch 700 XP · ≈ 7 Trainings" (fehlende XP / Ø XP der letzten 5 Sessions dieser Maschine; ohne Historie nur XP).

**Logik/Daten.** `mainGroup(machine)`: Gruppe mit den meisten Muskeln (`groupsOf`), Gleichstand → Gruppe von `muscles[0]`, Cardio über Kategorie, ohne Muskeln → `--surface-2`/`--ink`. Paletten (`data-group`): back `#4fe0cf→#27a596` Ink `#06201e` · legs `#e3f77a→#a9d64c` / `#1c2606` · chest `#f7b85a→#e68a1f` / `#2b1803` · shoulders `#c4b5ff→#8b6cff` / `#120c2e` · arms `#ffa6d6→#f0609f` / `#3a0f26` · core + cardio `#8fe3ff→#38b6ec` / `#06283a`. `sparkline(points,{w,h})` aus home.js nach `ui.js` (home.js importiert); `sessionMinutes` aus dexDetail.js nach `stats.js`. `insights.weekGroupSets(today)` → `{group: count}` (ein Satz zählt je Gruppe einmal).
SPEC-Don't „keine Farbflächen auf Maschinenfotos" bleibt – das Foto liegt als Thumb **auf** der Karte, nicht darunter.

**Dateien.** `js/views/dex.js`, `js/views/dexDetail.js`, `css/dex.css`, `js/core/ui.js` (sparkline), `js/core/stats.js` (sessionMinutes), `js/views/home.js` (Import), `js/core/insights.js`. **Aufwand.** M. **Risiken.** Kontrast Ink/Gradient im Umbau mit DevTools prüfen (Ziel ≥ 4,5:1 an beiden Enden); sechs Gruppenfarben wirken nur ruhig, wenn Kartenform und Sortierung gleich bleiben.

### 7 Essen-Kacheln + Protein-Hinweis (Welle 1 · gekürzt · M)

**Nutzen.** Protein (Hauptziel) und kcal auf einen Blick; die drei Eingabewege sichtbar.

**UX.** Kachel-Paar: KALORIEN (weiß, „750" · „VON 2.400 KCAL" · Balken türkis) · PROTEIN (dunkel, „112 g" · „VON 160 G" · Balken türkis → **lime + ✓** bei Erreichen; **kein Ring**). KH/Fett bleiben als zwei kleine `goalBar`s bei `showCarbsFat`. Aktionszeile Foto · Scan · Suche; „Schnell" wandert als Chip ans Ende der Zuletzt-Reihe (Tap-Budget unverändert, Reihe einzeilig horizontal). Mahlzeiten-Karten wie Mockup (`.meal`: Name 17 px, rechts „420 kcal · 24 g P"). Chip „Wie gestern · 2" (Anzahl) nach bestehender Regel (Mahlzeit leer ∧ gestern Einträge); `copyEntries` unverändert. Hinweis unter dem Kachel-Paar: „Noch 62 g Protein – z. B. 250 g Skyr (28 g)" → `openAmountSheet({ food, grams, date, meal })`.

**Logik/Daten.** `insights.proteinHint(date, now)` → `{ remaining, food, grams, protein } | null`. Kandidaten `per100.protein ≥ 10 ∧ ≤ 95`; Rang: Häufigkeit in `recentFoods` (30 Tage), dann zuletzt benutzt. `grams = clamp(round(remaining / p100 · 100 / 10) · 10, 50, 400)`. Null bei `remaining < 10`, ohne Ziel oder ab 22:00; ohne Kandidaten nur „Noch 62 g Protein". `amountSheet.initialGrams`: `grams`-Option vor `lastGrams`.

**Dateien.** `js/views/food.js`, `css/food.css`, `js/components/amountSheet.js`, `js/core/insights.js`, `test-core.mjs`. **Aufwand.** M. **Risiken.** Hinweis nervt → eine Zeile, weg ab 22 Uhr und bei Ziel; Scrollhöhe wächst → Zuletzt-Reihe einzeilig.

### 8 Gewichts-Prognose (Welle 2 · M)

**Nutzen.** Zeigt aus eigenen Daten, ob das Ziel in Reichweite ist.

**UX.** Im Gewicht-Chart gestrichelte türkise Linie vom letzten 7-Tage-Mittel nach vorn (`overlays:[{ points, className: 'chart-forecast' }]`); hohler Endpunkt nur, wenn das Ziel innerhalb der gezeichneten Verlängerung erreicht wird (max. 25 % der Spanne: 30 → +7 Tage, 90 → +21, 365 → +60). Textzeile: „Ziel 78 kg voraussichtlich in 6 Wochen" / „Trend +0,2 kg/Woche" / „Stabil · ±0,0 kg/Woche". Ohne Ziel nur Trend.

**Logik/Daten.** `insights.weightForecast(today)`: Regression auf Tagesmittel der letzten 28 Tage (n ≥ 6, Spanne ≥ 14 Tage; Fallback 14 Tage, n ≥ 5); `perWeek = round1(7·b)`; Prognose nur bei Ziel, |7b| ≥ 0,1, passendem Vorzeichen, ≤ 52 Wochen. `svgLine` bekommt `overlays`, deren Punkte in die Domain-Berechnung einfließen (`all = pts.concat(secondary, …overlays.points)`); **kein `xMax`**.

**Dateien.** `js/views/weight.js`, `css/weight.css` (`.chart-forecast` dasharray 4 4), `js/core/ui.js`, `js/core/insights.js`, `test-core.mjs`. **Aufwand.** M. **Risiken.** Prognose als Versprechen gelesen → „voraussichtlich", Deckel 52 Wochen, bei wenig Daten nichts.

### 9 Kalender-Kacheln (Welle 2 · gekürzt · S)

**Nutzen.** Monat als klares Raster, Zahlen als Kacheln.

**UX.** Trainierte Tage einfarbig lime (`.cal-day.trained`, Typ-Kürzel bleibt), Heute türkiser Ring (`inset 0 0 0 2px`). Keine Volumen-Stufen, kein „Längste Serie". Wochenzeile: Kacheln DIESE WOCHE „3/4" · WOCHEN IN FOLGE „6" (≥ 2, sonst WOCHENZIEL „4"). Unter dem Raster 2×2 weiße Kacheln: TRAININGS (Sub „31 Sätze") · VOLUMEN (Sub „Ø 1.250 kg je Training") · REKORDE (Sub „zuletzt Beinpresse") · MASCHINEN (Sub „von 12"). 12-Wochen-`svgBars` bleiben.

**Logik/Daten.** `insights.monthStats(ym)` → `{ trainings, sets, volume, avgVolume, prs, lastPrMachine, machines }`; prs = Sets des Monats mit `isPR` (prIds aus memoisiertem `machineStats`), machines = distinct `machineId`.

**Dateien.** `js/views/calendar.js`, `css/calendar.css`, `js/core/insights.js`, `test-core.mjs`. **Aufwand.** S. **Risiken.** keine nennenswerten (Memo deckt n×machineStats ab).

### 12 Wochen-Insight (Welle 1 · S)

**Nutzen.** Eine ehrliche Zeile statt Motivationsgeschwurbel.

**UX.** Heute: eine Zeile `.home-insight` unter der Wochenleiste, max. ~40 Zeichen, tappbar (Rekord → Dex-Detail, Wochenziel → Kalender, Gruppe → Dex-Filter). Regeln in Reihenfolge: 1 „Rekord heute: Brustpresse 85 kg" → 2 „Wochenziel erreicht · 6 Wochen in Folge" (Serie nur ≥ 2) → 3 „Diese Woche noch nicht: Beine" (Gruppe mit 0 Sätzen diese Woche, aber ≥ 1 Satz in 28 Tagen; unterdrückt, wenn der Vorschlag (2) dieselbe Gruppe nennt) → 4 „3 von 4 Trainings – eins fehlt noch" / „2 von 4 diese Woche". Leere DB → keine Zeile.

**Logik/Daten.** `insights.weekInsight(today)` → `{ text, href } | null`. **Dateien.** `js/views/home.js`, `css/home.css`, `js/core/insights.js`, `test-core.mjs`. **Aufwand.** S. **Risiken.** Doppelung mit (2) ist per Regel ausgeschlossen.

### Phase 2 · Teilen-Karte (M, niedrig)

**Nutzen.** Trainingstag als Bild teilen. **UX.** Textbutton „Teilen" nur im Zustand B der Heute-Trainingskarte → Canvas 1080×1350 (Tokens, System-Schrift, tabular, kein Foto: Datum, Typ, Sätze/Volumen, Rekorde) → `navigator.canShare({ files })` → `share`, sonst Bild im Sheet (langes Drücken → Sichern). **Dateien.** Neu `js/components/shareCard.js`, `js/views/home.js`, `sw.js`. **Risiken.** `share` nur per Geste; Canvas-Font auf iOS = System-Font (ok).

### Kleinigkeiten (Welle 1, home · S)
- Heute-Kacheln als Links: TRAINING (Zustand B) → `openDaySheet(today)`; KALORIEN/PROTEIN → `/essen`; GEWICHT → `/gewicht`. TRAINING-Balken = Wochenziel-Fortschritt (lime bei erreicht).
- **Install-Karte statt Onboarding:** nicht standalone ∧ keine Daten → Hinweiskarte wird erste Karte im Kachelstil mit den 3 Schritten inline + „Verstanden" (`dismissed.install`, bestehend). Schritte-Array als `INSTALL_STEPS` nach `js/core/constants.js`, von `settings.js` (`openInstallSheet`) und `home.js` importiert. Kein neues Flag.

---

## Verworfen (Grund)

- **5 Körperkarte** (L): vierte Heute-Karte, wirkt „zu KI", Zählung je Muskel durch Mehrfach-Zuordnung unzuverlässig, SVG-Koordinaten ungeprüft. Ersatz: Wochen-Zähler auf den Dex-Filter-Chips + Insight-Regel 3. Frühestens Phase 3 im Dex.
- **10 Sprach-Eingabe für Sätze** (M): Sprache war fürs Essen gewünscht; kein Tap-Gewinn gegenüber Chips/Numpad; iOS-Risiken (Mikrofon neben Kamera-Stream unter dem Sheet, Standalone unzuverlässig). `voice.js` nur im Mahlzeiten-Sheet; `parseSetPhrase`, Mic im Satz-Sheet, `settings.voiceInput` und deren Tests entfallen.
- **11 Onboarding** (M): SPEC-Don't „kein Onboarding-Wizard", ein Nutzer, Hinweiskarten reichen → Install-Karte (oben).
- **Teil-Streichungen:** Progression 28-Tage-/Wiederholungs-Regel · Kalender `volumeScale` + „Längste Serie" · Insight-Regeln Volumen-Vergleich/5/6 · Level-Ring + Profil-Sheet auf Dex-Karten (→ später) · `skipKeys` in `copyEntries` · `xMax` in `svgLine` · Theme-Umschalter (dark-only) · Protein-Ring (SPEC: keine Ringe/Donuts) · „Wie letztes Mal"-Button (macht `applyPrefill` schon).

---

## Prioritäten

1. **P0** Look-Umbau (Tokens, Tab-Bar-Pille, Kacheln, dark-only, Offsets) + **Kern-Twist** Mahlzeiten-Foto-Sheet mit Sprachnotiz.
2. **P1 · Welle 1** 1 Pausen-Timer + Nochmal · 3 Progressions-Chip · 4 Rekord-Karte · 12 Insight · 7 Essen-Kacheln/Hinweis · Kleinigkeiten.
3. **P2 · Welle 2** 2 Vorschlag · 6 Dex-Karten + Sparkline + Chip-Zähler · 9 Kalender-Kacheln · 8 Prognose.
4. **P3** Teilen-Karte · Level-Ring/Profil-Sheet · Körperkarte (nur auf Wunsch).

---

## Umsetzungsreihenfolge und Parallelisierung

**Schritt 0 (seriell, ein core-Agent, M–L).** Legt alle Verträge, damit danach niemand auf Kernänderungen warten muss:
`css/app.css` (Tokens, `--tabbar-h/--tabbar-gap`, Offsets mit `--lift`, Kachel-/Chip-/Pillen-Basisklassen, `.toast-record`, `.rest-pill`) · `index.html` + `js/app.js` (dark-only, Tab-Bar-Pille, `restTimer` mount/restore) · `js/core/store.js` (`restSec`) · `js/core/ui.js` (toast `kind/eyebrow/sub`, `svgLine overlays`, `sparkline`) · `js/core/stats.js` (`sessionMinutes`) · `js/core/workout.js` (`restRemaining/restRestorable`) · `js/core/nutrition.js` (`scaleItem/findFoodByName`) · `js/core/constants.js` (`INSTALL_STEPS`) · **`js/core/insights.js` komplett** (alle Funktionen oben, reine Logik, mit Tests) · `sw.js` (v3 + SHELL für `insights.js, voice.js, restTimer.js, setFeedback.js, mealPhotoSheet.js`, später `shareCard.js`) · `tools/test-core.mjs` (Blöcke core/insights).

**Danach parallel (disjunkte Dateien, je ein Agent):**

| Agent | Dateien (exklusiv) | Upgrades |
|---|---|---|
| scan | `js/components/setSheet.js`, `css/scan.css`, `js/components/restTimer.js` (neu), `js/components/setFeedback.js` (neu) | 1, 3, 4 |
| food | `js/views/food.js`, `css/food.css`, `js/components/amountSheet.js`, `js/components/addFoodSheet.js`, `js/components/mealPhotoSheet.js` (neu), `js/core/voice.js` (neu), `js/core/ai.js` | Kern-Twist, 7 |
| home | `js/views/home.js`, `css/home.css`; Welle 2 zusätzlich `js/views/weight.js`, `css/weight.css` | 12, Kleinigkeiten; W2: 2, 8 |
| dex | `js/views/dex.js`, `js/views/dexDetail.js`, `css/dex.css` | 6, Chip-Zähler (W2) |
| calendar | `js/views/calendar.js`, `css/calendar.css` | 9 (W2) |
| settings | `js/views/settings.js`, `css/settings.css` | Pausen-Segment, Theme raus |

Regeln: `insights.js`, `ui.js`, `stats.js`, `workout.js`, `nutrition.js`, `store.js`, `app.css`, `app.js`, `index.html`, `sw.js` gehören **nur core**; braucht ein Agent dort etwas, schreibt er einen `TODO(core):`-Kommentar in seine Datei statt zu editieren. `tools/test-core.mjs` ist append-only mit Block-Headern `// === <agent>: <upgrade> ===`. `DEV.md`/`SPEC.md` aktualisiert core am Ende (Verträge, Don't-Liste). Welle 2 startet pro Agent, sobald Welle 1 derselben Dateigruppe abgenommen ist.

**Abnahme (Testing-Hygiene).** `node tools/test-core.mjs` grün → App neu starten (Checkbox-Defaults!) → Satz-Sheet von Scanner, Dex, Heute und Kalender durchspielen (Pille startet auf jedem Pfad, versteckt sich unter Sheets, Undo stoppt sie) → Rekord provozieren (Karte, Undo) → Foto-Sheet mit und ohne Mikrofon (Textfeld-Fallback) → iOS „Bewegung reduzieren" an: Balken/Ring zeigen Fortschritt → Standalone: Statusleiste schwarz, Pille über Home-Indicator, Dex-Detail-Stapel (Leiste/Pille/Toast) ohne Überlappung.

---

## Anhang A · SPEC-Änderungen

- Don't „kein Pausen-Countdown mit Alarm" → „kein Countdown mit Alarm/Ton; stille Pille erlaubt".
- Don't „keine Rotations-Vorschläge" → „Vorschlag nur als Hinweis, nie automatisch gesetzt".
- Don't „keine Farbflächen/Verläufe auf Maschinenfotos" → Ausnahme: getönte Dex-Karten mit Foto als rundem Thumb.
- Neu: §1 Insight-Zeile + Install-Karte · §5 Mahlzeiten-Foto-Sheet (Vertrag, „≈"-Kennzeichnung, Sprachnotiz optional) · §8 Prognose-Regeln · §9 „Pause nach Satz" 60/90/120/180/Aus (Default 90), Theme-Abschnitt → dark-only.
- Offene Entscheidungen: Level-Ring auf Karten (später), Körperkarte (Phase 3), Teilen-Karte (Phase 2).

## Anhang B · Tests (`tools/test-core.mjs`, append-only Blöcke)

- `insights.suggestNextType`: push→pull→legs; upper↔legs; nur full → full; Pattern (≥ 2 Übergänge) vor Rotation; heute trainiert → null; cardio übersprungen.
- `insights.progressionFor`: 80 + 2,5 → 82,5; `machine.stepKg` überschreibt settings; Cap 500 → reps + 1; Bodyweight → reps + 1, max 100; Cardio → null.
- `insights.weightForecast`: −0,1 kg/Tag über 28 Tage → `perWeek −0,7`, Ziel 2 kg tiefer → 3 Wochen; n < 6 → null; falsches Vorzeichen → nur Trend; > 52 Wochen → nur Trend.
- `insights.monthStats`: Trainings/Sätze/Volumen/Ø/Rekorde/Maschinen auf Fixture.
- `insights.weekInsight`: Regelreihenfolge, jede Regel erreichbar, leere DB → null, Unterdrückung bei gleichem Vorschlag.
- `insights.proteinHint`: Filter 10–95 g/100 g; Rundung/Clamp 50–400; remaining < 10 → null; `now` ≥ 22:00 → null.
- `insights.weekGroupSets`: Satz mit Muskeln aus zwei Gruppen zählt je Gruppe einmal.
- `workout.restRemaining/restRestorable`: Rest aus Zeitstempeln; Restore nur < endTs + 10 min ∧ Set ∧ Maschine vorhanden; nach `remove` null.
- `nutrition.scaleItem/findFoodByName`: lineare Skalierung, Clamp `LIMITS.grams`; Namensabgleich case-insensitiv.
- `ai`-Parser (reiner Teil): leeres `items` → eine Zeile; Zahlen geklemmt.

## Gesamtaufwand

Gespart: 5 (L) + 10 (M) + 11 (M) ≈ L + 2 M. Bleibt: Schritt 0 core M–L · Kern-Twist M–L · Welle 1 M + S + S + S + M · Welle 2 S + M + S + M · Phase 2 M → ≈ 2 L + 6 M + 6 S, bei 5–6 parallelen Agenten drei Wellen (Schritt 0 → Welle 1 → Welle 2), Phase 2 bei Bedarf.
