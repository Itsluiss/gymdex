# GymDex Redesign – verbindliche Design-Spezifikation

> Historisches Design-Dokument (Stand 24.12.2026), seitdem in mehreren Politur-Runden verfeinert. Wo es von DEV.md, SPEC.md oder dem Code abweicht, gelten diese.

Stand: 2026-12-24 · Basis: Gewinner-Entwurf „system", verfeinert um die Steal-Ideen aus „treu" und „tempo" sowie die Jury-Korrekturen. Gilt für alle Dateien der App; SPEC.md §0.7 und die Don't-Liste werden in Phase 1 (§6) an diese Spezifikation angepasst. Technik bleibt: Vanilla JS/CSS, kein Build, iPhone Safari + Standalone-PWA, nur Systemschrift.

## §0 Ziel und Prinzipien

1. GymDex bekommt den Look der beiden Referenzen: fast schwarzer Grund, große runde Karten (28/24/16 px), ultrafette kondensierte Versal-Titel, weiße Hero-Kacheln mit riesigen schwarzen Zahlen und winzigen Versal-Labels, ein türkiser Glow hinter dem Kopfbereich und eine schwebende dunkle Pillen-Tab-Bar mit türkisem Scan-Kreis.
2. Zwei Farben mit festen Bedeutungen: Limette (`--accent`) heißt ausschließlich „trainiert / erledigt / Ziel erreicht / Rekord / Level", Türkis (`--cta`) heißt ausschließlich „Aktion / Fokus / Fortschritt bis zum Ziel" (Primärknopf, aktiver Tab, gewählter Chip, Scan-Kreis, Glow, laufende Fortschrittsbalken); nichts ist rot, Fehler sind Text – das bisherige Grün (#16a34a/#4ade80) geht vollständig in Limette auf, weil zwei ähnliche Grüntöne nebeneinander keine zweite Bedeutung tragen, Limette auf Fast-Schwarz besser steht als sattes Grün und genügend Abstand zu Türkis hält.
3. Alles bleibt schnell und tipparm: Foto → Erkennung → Speichern in Sekunden, Hero zuerst, höchstens ein Farbverlauf pro Bildschirm, kein Konfetti, keine Schmuck-Animation – nur Zustandswechsel mit Bedeutung (Morph, Pop, Zahl zählt hoch, Mikrofon pulsiert beim Aufnehmen).
4. Dunkel ist die Hauptvariante, Hell bleibt vollwertig wählbar (System/Hell/Dunkel, Standard `system`); alle Farben laufen über Tokens in `css/app.css`, View-CSS enthält keine eigenen Farbwerte (Ausnahme `css/scan.css`: Kamerabild ist immer schwarz), und Hero-Kacheln sind immer das Negativ des Hintergrunds (Dunkel: weiße Kachel, Hell: schwarze Kachel).
5. Neues Essen-Foto-Feature: Foto (plus optional Sprachnotiz oder getippte Notiz, auch ohne Foto) → KI schätzt Bestandteile mit Gramm und Makros → EIN Eintrag mit `items[]`, korrigierbar per Portions-Chips ½·1·1½·2, Gramm-Steppern und Nachfrage-Chips, jederzeit manuell übersteuerbar und nie blockierend (ohne KI-Schlüssel führt derselbe Weg in die manuelle Eingabe).

## §1 Tokens

### 1.1 Farben und Maße (`css/app.css`)

Die drei bestehenden Selektoren bleiben: `:root` (Hell), `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])` und `:root[data-theme="dark"]` (beide = Dunkel-Block). Alle unten gelisteten Variablen müssen in beiden Varianten definiert sein; alte Variablen (`--on-accent`, `--accent-soft`, `--shade`, `--radius*`, `--tabbar-h`, `--safe-*`, `--font`, `--ease`) bleiben mit neuen Werten erhalten, damit bestehende View-CSS weiter funktioniert.

```css
/* ---------- HELL ---------- */
:root {
  --bg: #f2f2f5;
  --surface: #ffffff;
  --surface-2: #ebebf0;
  --surface-3: #dfdfe6;
  --ink: #0b0b0c;
  --on-ink: #ffffff;
  --muted: #6b6b75;
  --muted-strong: #3a3a42;
  --hairline: rgba(0,0,0,.08);
  --hairline-strong: rgba(0,0,0,.16);

  --accent: #c6ee4a;              /* Limette: erledigt / erreicht / Rekord / Level */
  --on-accent: #1d2605;
  --accent-text: #478000;         /* Limette als Text (Hell braucht dunklere Stufe) */
  --accent-soft: rgba(198,238,74,.28);

  --cta: #2fd4cb;                 /* Türkis: Aktion / Fokus / Fortschritt */
  --on-cta: #052623;
  --cta-text: #0e7f79;            /* Türkis als Text */
  --cta-soft: rgba(47,212,203,.18);

  --tile: #0b0b0c;                /* Hero-Kachel = Negativ des Hintergrunds */
  --on-tile: #ffffff;
  --on-tile-muted: rgba(255,255,255,.62);
  --tile-track: rgba(255,255,255,.16);
  --cta-on-tile: #35e0d8;         /* Türkis-Text auf der Kachel */

  --grad-cta: linear-gradient(135deg, #4fe0cf 0%, #27a596 100%);
  --grad-accent: linear-gradient(135deg, #e3f77a 0%, #a9d64c 100%);
  --glow: rgba(47,212,203,.28);
  --glow-accent: rgba(198,238,74,.30);
  --shade: rgba(0,0,0,.35);
  --shadow-float: 0 10px 30px rgba(0,0,0,.18);
  --shadow-cta: 0 8px 24px rgba(47,212,203,.35);

  --radius-lg: 28px;              /* Hero-Karte, Sheet, Tab-Pille, Verlaufs-Karte */
  --radius: 24px;                 /* Karte, Dialog, Leerzustand */
  --radius-sm: 16px;              /* Kachel, Foto, Feld, Zeile, Notizbox */
  --radius-xs: 12px;              /* Tageskästchen, Segment, Numpad-Taste, Thumb 44 */
  --radius-pill: 999px;

  --tabbar-h: 68px;
  --tabbar-gap: 14px;             /* Abstand Tab-Pille zum unteren Rand (über safe-b) */
  --tabbar-inset: 20px;           /* Abstand Tab-Pille links/rechts */
  --page-pad: 20px;
  --safe-t: env(safe-area-inset-top, 0px);
  --safe-b: env(safe-area-inset-bottom, 0px);
  --content-pad-b: calc(var(--tabbar-h) + var(--tabbar-gap) + var(--safe-b) + 24px);

  --font: -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif;
  --ease: cubic-bezier(.2,.8,.2,1);
  --dur-fast: 120ms;
  --dur: 200ms;
  --dur-slow: 320ms;
}

/* ---------- DUNKEL (Hauptvariante; identisch in beiden Dunkel-Selektoren) ---------- */
:root[data-theme="dark"] {
  --bg: #0a0a0b;
  --surface: #161618;
  --surface-2: #202024;
  --surface-3: #2a2a2f;
  --ink: #ffffff;
  --on-ink: #0b0b0c;
  --muted: #8e8e95;
  --muted-strong: #c4c4cb;
  --hairline: rgba(255,255,255,.08);
  --hairline-strong: rgba(255,255,255,.16);

  --accent: #d2f05a;
  --on-accent: #1d2605;
  --accent-text: #d2f05a;
  --accent-soft: rgba(210,240,90,.16);

  --cta: #35e0d8;
  --on-cta: #052623;
  --cta-text: #35e0d8;
  --cta-soft: rgba(53,224,216,.16);

  --tile: #ffffff;
  --on-tile: #0b0b0c;
  --on-tile-muted: rgba(11,11,12,.55);
  --tile-track: rgba(11,11,12,.10);
  --cta-on-tile: #0e7f79;

  --grad-cta: linear-gradient(135deg, #4fe0cf 0%, #27a596 100%);
  --grad-accent: linear-gradient(135deg, #e3f77a 0%, #a9d64c 100%);
  --glow: rgba(53,224,216,.45);
  --glow-accent: rgba(210,240,90,.35);
  --shade: rgba(0,0,0,.6);
  --shadow-float: 0 10px 30px rgba(0,0,0,.55);
  --shadow-cta: 0 8px 24px rgba(53,224,216,.35);
  /* Radien, Layout, Font, Dauer: wie Hell */
}
```

Außerhalb von `app.css` zu ändern: `<meta name="theme-color">` in `index.html` auf `#f2f2f5` (light) / `#0a0a0b` (dark); `applyTheme()` in `js/app.js` setzt dieselben Werte; `manifest.webmanifest`: `background_color` `#0a0a0b`, `theme_color` `#0a0a0b`. `body` bekommt `background: var(--bg)`, `main#view` `padding-bottom: var(--content-pad-b)` und `overflow-x: clip`.

Verbindliche Farbregeln:
- Limette nur als Füllung/Markierung für: trainierte Tage, erreichte Ziele (Balken/Ring/Check), PR-Tag, Level-Balken und Level-Ring, Serie-Pille, Morph-Erfolg, Wochen-Haken, Heute-Punkt im Tab. Als Text immer `--accent-text`.
- Türkis nur für: `.btn-primary`, aktiver Tab, Scan-Kreis, gewählte Chips/Segmente, laufende Fortschrittsbalken/-ringe (bis Ziel erreicht → Limette), Chart-Linie/Fläche, Textaktionen (`--cta-text`), Fokusring, Glow, Mikrofon im Aufnahmezustand, Switch an.
- Verläufe: höchstens einer pro Bildschirm (nur `.card.grad-cta` / `.card.grad-accent`), nie auf Fotos, nie hinter Text < 15 px – kleine Labels auf Verläufen stehen ausschließlich in `.pill.on-grad`.
- Glow nur auf den vier Tab-Screens (Heute, Dex, Essen, Kalender), genau einer, statisch.
- Nichts ist rot: Löschen ist `--ink`-schwer, Fehler sind Text in `--muted-strong`.
- Nutzertext (Maschinen-, Lebensmittel-, Markennamen, Notizen) nie `text-transform: uppercase`.

### 1.2 Typo-Skala (Klassen in `css/app.css`)

Alle Zahlklassen tragen `font-variant-numeric: tabular-nums`. `font-stretch: condensed` ist progressive Verbesserung (wirkungslos, wo die Systemschrift keine Breitenachse hat) und steht auf `.display`, `.number-xl`, `.number-lg` sowie `.stat-tile.hero .stat-value`.

| Klasse | Größe / Zeilenhöhe | Gewicht | Tracking | Transform | Verwendung |
|---|---|---|---|---|---|
| `.display` | 40 px / 0.95 (≤ 360 px breit: 36 px) | 900 | −0.035em | uppercase, condensed | Tab-Titel HEUTE · DEX · ESSEN · KALENDER · PROFIL (nur App-eigene Titel) |
| `.number-xl` | 48 px / 1 | 800 | −0.04em | condensed | Hero-Zahl (kcal gegessen, Körpergewicht) |
| `.number-lg` | 34 px / 1 | 800 | −0.03em | condensed | Kachelzahl in Hero-Karten, Summe im Meal-Sheet, Numpad-Wert |
| `.number-md` | 24 px / 1.1 | 700 | −0.02em | – | Stat-Kachel, Wochenzähler „3 von 4", Makro-Spalten |
| `.title` | 20 px / 1.2 | 700 | −0.01em | – | Karten-Titel (`.card-title` übernimmt diese Werte), Sheet-Untertitel, Leerzustand-Titel |
| `.body` | 17 px / 1.35 | 400 (600 für Zeilentitel) | 0 | – | Fließtext, `.row-title`, Buttons (700) |
| `.secondary` | 15 px / 1.35 | 400 (600 in Chips) | 0 | – | zweite Zeile, Meta, Chips |
| `.caption` | 13 px / 1.3 | 500 | 0 | – | Untertitel, Hinweise, Legenden-Text |
| `.label` | 11 px / 1.2 | 700 | +0.08em | uppercase | Kachel-Label („KALORIEN"), Untertitel-Zeile im Kopf („DO, 24. DEZ."), Sektions-Overline, Kachel-Unterzeile („VON 2.400 KCAL" bei 60 % Deckung) |
| `.micro` | 12 px / 1.3 | 500 | 0 | – | bleibt: Kleinstangaben, Chart-Achsen |

Zuordnung bestehender Klassen: `.big-number` → Werte von `.number-xl`; `.mid-number` → `.number-lg`; `.stat-value` → `.number-md`; `.stat-label`, `.stat-sub`, `.header-sub`, `.section-title`, `.field-label`, `.chip-sub` → `.label`-Werte; `.header-large .header-title` → `.display`; `.header-small .header-title` → 17 px/700; `.sheet-title` → 22 px/800, −0.02em, kein Uppercase; `.stepper-value` 40 px/800, `.stepper-md` 32 px/800, `.stepper-sm` 24 px/700; `.dex-name` (Detail) 28 px/900 −0.03em ohne Uppercase; `.dex-card-featured .dex-card-name` 30 px/900.

### 1.3 Bewegung (Tokens siehe oben)

`--dur-fast` 120 ms für Druckzustände, `--dur` 200 ms für Chip-/Tab-/Fade-Wechsel, `--dur-slow` 320 ms für Sheet-Einfahrt und Ring-/Balken-Füllung; alles mit `--ease`. `@media (prefers-reduced-motion: reduce)` setzt wie bisher alle Animationen und Transitionen auf 0 ms, Mikrofon-Puls wird statischer Schatten, Zahlen zählen nicht hoch.

## §2 Bausteine

Alle Bausteine leben in `css/app.css` (Klassen) und `js/core/ui.js` (Funktionen). Jeder Eintrag nennt Look, Varianten, Zustände und die exakt anzulegenden bzw. zu ändernden Klassen/Signaturen. Bestehende Signaturen bleiben rückwärtskompatibel (nur neue optionale Optionen).

### 2.1 Seite und Glow
- Look: `.page { position: relative; isolation: isolate; padding: var(--safe-t) var(--page-pad) 0; }`. Glow = `.page.has-glow::before`: 360×360 px Kreis, `radial-gradient(closest-side, var(--glow), transparent)`, `filter: blur(28px)`, `position: absolute; z-index: -1; left: var(--glow-x, -90px); top: var(--glow-y, -120px); pointer-events: none`.
- Varianten: `.page.has-glow` (türkis), `.page.has-glow.glow-accent` (`--glow: var(--glow-accent)`, nur Dex). Position pro View über Inline-Variablen `--glow-x/--glow-y`.
- ui.js: `page(...children)` unverändert; neu `glow(pageEl, kind = 'cta' | 'accent', { x, y } = {})` setzt Klassen und Variablen.
- Regel: nur Heute, Dex, Essen, Kalender; nie Scan, Detail-Views, Sheets.

### 2.2 Kopf `header()`
- Signatur: `header({ title, subtitle, back, onBack, right, large, nav })`; neu `nav = { onPrev, onNext, prevLabel, nextLabel, nextDisabled }`.
- `large: true` → `.header.header-large`: `h1.header-title.display` (Uppercase), darunter `.header-sub` in `.label`-Werten, Farbe `--muted`; Zahlen darin in `.tnum`. Mit `nav` wird `.header-sub` zu `.header-sub.header-nav`: `button.header-chev` (‹) · `span.header-sub-text` · `button.header-chev` (›); Chevrons 22 px fett in `--cta-text`, Tap-Ziel 36×36, `disabled` → Deckung .3.
- `.header-right`: Icon-Knöpfe als `.icon-btn` (40 px rund, `--surface-2`).
- Klein (`large` falsch): `.header-small` mit `.back-btn` (Chevron + Text in `--cta-text`, 17 px/600) und Titel 17 px/700 mittig.
- Zustände: `.header-chev:active` scale .9.

### 2.3 Karten
- `.card`: `--surface`, `border-radius: var(--radius)`, Padding 18 px, kein Rahmen, kein Schatten. `.card.tight` Padding 14 px, `.card.flush` Padding 0 mit `overflow: hidden`.
- `.card.hero`: `border-radius: var(--radius-lg)`, Padding 20 px, Negativ-Kachel mit gescopten Tokens:
  ```css
  .card.hero, .stat-tile.hero, .toast, .chart-bubble {
    background: var(--tile); color: var(--on-tile);
    --ink: var(--on-tile); --muted: var(--on-tile-muted); --muted-strong: var(--on-tile-muted);
    --surface-2: var(--tile-track); --surface-3: var(--tile-track); --hairline: var(--tile-track);
    --cta-text: var(--cta-on-tile);
  }
  ```
  Dadurch färben sich `goalBar`, `ring`, `iconRing`, Chips und Steppers in der Kachel automatisch richtig.
- `.card.grad-cta` / `.card.grad-accent`: `border-radius: var(--radius-lg)`, Hintergrund `--grad-cta`/`--grad-accent`, Textfarbe `--on-cta`/`--on-accent`, gescopt `--ink: var(--on-cta)`, `--muted: rgba(5,38,35,.7)` bzw. `rgba(29,38,5,.7)`, `--surface-2`/`--hairline: rgba(0,0,0,.18)`. Kleine Labels darauf nur in `.pill.on-grad`.
- `.card-title` → `.title`-Werte; `.card-title-row`, `.card-title-right` unverändert; `.section-title` → `.label`-Werte, `--muted`, Abstand oben 20 px.

### 2.4 Stat-Kachel `statTile()`
- Signatur: `statTile({ label, value, unit, sub, icon, onClick, hero, reached, progress })` → `.stat-tile` (`button` wenn `onClick`, sonst `div`).
- Struktur: `.stat-label.label` (+ optional `.stat-icon` 22 px oben rechts in `--muted`) · `.stat-value.number-md.tnum` (+ `span.stat-unit` 14 px/700 mit 2 px Abstand) · `.stat-sub.label` (Deckung .6) · optional `.stat-bar` (5 px Track `--surface-2`, Füllung `--cta`, Breite = `progress`·100 %, `transition: width var(--dur-slow)`).
- Look: `--surface-2`, `border-radius: var(--radius-sm)`, Padding 14 px, `min-height: 96px`, Grid-Zelle in `.stat-grid` (2 Spalten, Lücke 10 px; `.stat-grid.grid-3` 3 Spalten).
- Varianten: `.stat-tile.hero` (Negativ-Kachel, `.stat-value` 40 px/900 −0.04em, `min-height: 118px`), `.stat-tile.reached` (`.stat-bar`-Füllung `--accent`, oben rechts statt Icon `.stat-check` = `iconRing('check', { size: 22, kind: 'accent' })`, Erscheinen mit `pop`).
- Zustände: `:active` scale .98; `:focus-visible` 2 px `--cta`-Outline.

### 2.5 Buttons `button()`
- Signatur: `button(label, { kind: 'primary' | 'secondary' | 'text' | 'danger' | 'ghost', icon, onClick, full, size: 'sm' | 'lg', className, disabled, type, id })`; neu `kind: 'ghost'` und Helfer `setLoading(btn, on)` (setzt `.is-loading`, `aria-busy`, `disabled`, ersetzt Label visuell durch `.spinner`).
- `.btn`: Pille (`--radius-pill`), Höhe 52 px, 17 px/700, Icon 22 px, Lücke 10 px. `.btn-sm` 40 px/15 px, `.btn-lg` 58 px, `.btn-full` 100 %.
- `.btn-primary`: `--cta` / `--on-cta` (bisher Ink). `.btn-secondary`: `--surface-2` / `--ink`. `.btn-ghost`: transparent, `--ink`, `box-shadow: inset 0 0 0 1.5px var(--hairline-strong)`. `.btn-text`: transparent, `--cta-text`, Höhe 44 px. `.btn-danger`: `--ink` / `--on-ink` (nur in Bestätigungsdialogen).
- `.btn.morph`: `--accent` / `--on-accent` (Erfolg, 1200 ms wie bisher).
- Zustände: `:active` scale .97 (`--dur-fast`); `:disabled` Deckung .4; `.is-loading` Label unsichtbar, Spinner mittig.
- `.icon-btn`: 40 px rund, `--surface-2`, Icon 20 px `--ink`; `.icon-btn.cta` türkis/`--on-cta`; `.icon-btn.lg` 52 px; `.icon-btn.translucent` (`rgba(255,255,255,.14)` + weiß, nur Scan).
- `.float-cta`: `position: fixed; left/right: var(--tabbar-inset); bottom: calc(var(--tabbar-h) + var(--tabbar-gap) + var(--safe-b) + 12px); display: flex; gap: 10px; z-index: 5`; enthält `.btn-primary` (wächst) mit `--shadow-cta` und optional `.icon-btn.lg`. Ersetzt `.dex-bottom`.
- `.text-link`: `--cta-text`, 15 px/600, kein Unterstrich.

### 2.6 Chips `chips()`
- Signatur unverändert: `chips({ items: [{ id, label, sub, icon }], value, onChange, multi, scroll, accent, className })`.
- `.chip`: Höhe 36 px, Pille, 15 px/700, `--ink`, Hintergrund transparent, `box-shadow: inset 0 0 0 1.5px var(--hairline-strong)`; `.chip-icon` 16 px; `.chip-sub` `.label`-Werte in `--muted`.
- `[aria-pressed="true"]`: `--cta` / `--on-cta`, kein Rahmen. In `.chips-accent`: `--accent` / `--on-accent` (nur für Fakt-Markierungen: Trainingsart des Tages in Heute/Tag-Sheet).
- `.chip-action`: gestrichelter Rahmen `--hairline-strong`, Text `--cta-text` (z. B. „Sortieren", „Foto", „Barcode").
- Zustände: `:active` scale .96; `.chips-scroll` horizontal scrollbar mit 20 px Rand-Überlauf (negativer Margin = `--page-pad`).

### 2.7 Segmented `segmented()`
- `.segmented`: `--surface-2`, Pille, Padding 3 px. `.segment`: Pille, 32 px, 15 px/600, `--muted`; `[aria-pressed="true"]` → `--surface-3`, `--ink`, `box-shadow: var(--shadow-float)` abgeschwächt (0 2px 8px rgba(0,0,0,.25)). Im Scan (`.scan .segmented`): `rgba(255,255,255,.14)`, aktiv `#fff`/`#0b0b0c`.

### 2.8 Tab-Bar (`.tabbar`, Aufbau in `js/app.js buildTabbar()`)
- `.tabbar`: `position: fixed; left/right: var(--tabbar-inset); bottom: calc(var(--safe-b) + var(--tabbar-gap)); height: var(--tabbar-h); border-radius: var(--radius-pill); background: var(--surface); box-shadow: var(--shadow-float), inset 0 0 0 1px var(--hairline); display: grid; grid-template-columns: repeat(5, 1fr); align-items: center; padding: 0 8px; z-index: 20`. Progressive: `@supports (backdrop-filter: blur(1px))` → Hintergrund `color-mix(in srgb, var(--surface) 86%, transparent)` + `backdrop-filter: saturate(140%) blur(14px)`.
- `.tab`: 46×46 px mittig, `border-radius: var(--radius-sm)`, Icon 22 px `--muted`; Label bekommt `.tab-label.sr-only` (nur für Screenreader; `aria-label` bleibt). `.tab[aria-current]`: Hintergrund `--surface-3`, Icon `--cta`. `.tab-dot` (Heute trainiert): 6 px `--accent` oben rechts am Icon.
- `.tab-scan .tab-circle`: 58 px rund, `--cta` / `--on-cta`, Icon 26 px, `margin-top: -26px`, `--shadow-cta`. Zustände: `:active` scale .94.
- Neue Utility `.sr-only` in app.css.

### 2.9 Sheets `openSheet()`
- Signatur unverändert. `.sheet`: `border-radius: var(--radius-lg) var(--radius-lg) 0 0`, `--surface`, `.sheet-grabber` 40×5 px `--surface-3`; `.sheet-title` 22 px/800; `.sheet-header` 56 px; `.sheet-body` Padding 0 20 px; `.sheet-footer` Padding 12 px 20 px `calc(16px + var(--safe-b))`. `.sheet-backdrop` `--shade`. Einfahrt `--dur-slow`, Backdrop `--dur`.

### 2.10 Numpad `openNumPad()`
- `.numpad-key`: 52 px, `border-radius: var(--radius-xs)`, `--surface-2`, 24 px/600. `.numpad-done`: `--cta` / `--on-cta`. `.numpad-value`: `.number-lg`-Werte.

### 2.11 Toast `toast()`
- `.toast`: Negativ-Kachel (siehe 2.3), `border-radius: var(--radius-sm)`, Padding 14 px 16 px, 15 px/600, `--shadow-float`; `.toast-action` in `--cta-on-tile`, 15 px/700. `.toast-host` `bottom: calc(var(--tabbar-h) + var(--tabbar-gap) + var(--safe-b) + 12px)`.

### 2.12 Stepper `stepper()`
- `.stepper-btn::before`: 44 px Kreis `--surface-2`; `:active` → `--surface-3`; am Limit Deckung .35. `.stepper-value` 40 px/800 (`size: 'md'` 32, `size: 'sm'` 24/700). `.stepper-unit` `.label`-Werte. Halte-Wiederholung unverändert.

### 2.13 Zielbalken `goalBar()`
- Signatur: `goalBar({ label, value, goal, unit, decimals, accentWhenReached, small, pill })`; neu `pill: true` → `.goalbar-pill` (13 px/700, `--ink`-Pille mit `--on-ink`-Text, sitzt am Füllende, `left: clamp(0px, calc(var(--pct) - 50%), calc(100% - 100%))`; nur in der Essen-Hero-Karte).
- `.goalbar-track` 5 px, `--surface-2`, Radius 3; `.goalbar-fill` `--cta`; `.goalbar.reached .goalbar-fill` `--accent`; `.goalbar-row` Label `.label`, Wert `.tnum` 15 px/700. `.track > .fill.accent` Limette; `.level-bar` 3 px.

### 2.14 Ring `ring()` (neu)
- Signatur: `ring({ value, max, size = 56, stroke = 6, text, reached, className }) → { el, set(value, max, text) }`. SVG mit Track `--surface-2` und Fortschritt `--cta` (`stroke-linecap: round`, `transition: stroke-dashoffset var(--dur-slow)`), Mitteltext `.ring-text` 13 px/800 `.tnum`. `.ring.reached` Fortschritt `--accent`; `.ring.on-grad` Track `rgba(255,255,255,.25)`, Fortschritt `#fff`, Text weiß; `.ring.level` Fortschritt immer `--accent`. `role="img"` + `aria-label`.

### 2.15 Icon-Ring `iconRing()` (neu)
- Signatur: `iconRing(name, { size = 36, kind = 'neutral' | 'cta' | 'accent', iconSize })` → `span.icon-ring[.cta|.accent]`: rund, `--surface-2` mit Icon `--muted`; `.cta` → `--cta`/`--on-cta`; `.accent` → `--accent`/`--on-accent`. Icon = `size/2`.
- Neue ICONS-Einträge in ui.js: `mic`, `micOff`, `keyboard`, `fire`, `bowl` (Schale mit Löffel), `wave` (Audio-Welle); vorhandene bleiben.

### 2.16 Datumsleiste `dateStrip()` (neu)
- Signatur: `dateStrip({ days: [{ date, weekday, num, code, trained, today, future }], onSelect }) → { el, update(days) }`.
- `.datestrip`: 7 Zellen, Lücke 6 px. `.datestrip-day`: Höhe 58 px, `border-radius: var(--radius-sm)`, `--surface`, Inhalt `span.label` (Wochentag) + `span.datestrip-num` (13 px/800 `--ink`). `.trained`: `--accent`/`--on-accent`, Zahl ersetzt durch Trainingscode (`PU`, `PL` …) oder Punkt. `.today`: `box-shadow: inset 0 0 0 2px var(--cta)`. `.future`: Deckung .45, `disabled`. `.pop`: Scale-Pop beim Neu-Grünwerden. `:active` scale .96.
- `.daybox` (Kalender) übernimmt dieselben Farben: 36 px, `border-radius: var(--radius-xs)`, `.trained` Limette, `.today` türkiser Innenring (statt Ink), `.future` gedämpft; `.daybox-lg` 40 px.

### 2.17 Zeilen und Listen `listRow()`
- `.row-inner` 56 px; `.row-title` 17 px/600; `.row-meta` 15 px `--muted`; `.row-right` `.tnum`; `.row-chev` `--muted`; `.row-delete` (Wisch-Enthüllung) `--ink`/`--on-ink`, Radius `--radius-sm`; `.list` Trennlinien `--hairline`. `.thumb` 44 px → `--radius-xs`, 64 px → `--radius-sm`; `.thumb-placeholder` `--surface-2` mit Icon `--muted`.

### 2.18 Tags und Pillen
- `.tag`: `.label`-Werte, Pille, Padding 2 px 8 px, `--surface-2`/`--muted`; `.tag.accent`: `--accent`/`--on-accent` (PR, Rekord, „Aktiv"). `.pill`: 13 px/700, Pille, `--surface-2`; `.pill.on-grad`: `rgba(0,0,0,.28)`, weiß, `.label`-Werte (Labels auf Verlaufs-Karten); `.pill.accent`: `--accent`/`--on-accent` (Serie „3 WOCHEN").

### 2.19 Charts `svgLine()` / `svgBars()`
- `svgLine(points, { …, area = false })`: neu `area: true` zeichnet `<path class="chart-area">` unter der Linie (`fill: var(--cta); opacity: .16`). `.chart-path` 2 px `--cta`; `.chart-dot` `--cta` (Füllung `--surface`), `.chart-dot.filled` `--accent` (Rekorde / Ziel erreicht); `.chart-goal` gestrichelt `--hairline-strong`; `.chart-secondary`/`.chart-secondary-dot` `--muted` 60 %; `.chart-bubble` Negativ-Kachel mit `.chart-bubble-text` 13 px/700; `.chart-axis`, `.chart-label` `.micro` `--muted`; `.sparkline` Linie `--cta` 1.5 px, optional Fläche.
- `svgBars`: `.chart-bar` `--surface-3`, Radius 3; `.chart-bar.accent` `--accent` (Woche komplett); `.chart-bar.outline` gestrichelt `--cta` (aktuelle Woche); `.chart-goal` wie oben.

### 2.20 Switch, Einstellungszeile, Felder
- `.switch-track` an: `--cta`, Knopf `#fff`; aus: `--surface-3`. `.setting-row` 56 px mit optionalem `iconRing` links (`.setting-icon`); `.setting-value` `--muted`.
- `.field`, `.text-input-inline`: `--surface-2`, `border-radius: var(--radius-sm)`, Höhe 52 px, 17 px, Padding 0 14 px; `:focus` `box-shadow: 0 0 0 2px var(--cta)`; `.field-label` `.label`. Suchfeld im Dex ebenso.

### 2.21 Leerzustand `emptyState()`
- `.empty`: `border-radius: var(--radius)`, `.empty.dashed` 1.5 px gestrichelt `--hairline-strong`; `.empty-icon` = `iconRing(icon, { size: 56, kind: 'cta' })`; `.empty-title` `.title`; `.empty-text` 15 px `--muted`; Aktion `.btn-primary`.

### 2.22 Fotos, Shimmer, Spinner, Dialog
- `.photo-hero` 4:3, `border-radius: var(--radius)`; `.photo-card` 4:5, obere Ecken `--radius` (innerhalb `.card.flush`). `.shimmer`: Verlauf `--surface-2` → `--surface-3` → `--surface-2`, 1.4 s. `.spinner`: 20 px, 2 px Ring `--cta` mit transparentem Viertel. `.dialog`: `--surface`, `border-radius: var(--radius)`, Buttons als Pillen.

### 2.23 Mikrofon-Knopf `micButton()` (neu, UI ohne Logik)
- Signatur: `micButton({ onToggle, label = 'Sprachnotiz' }) → { el, set(state) }`, `state ∈ 'idle' | 'listening' | 'off'`.
- `.mic-btn`: 52 px rund, `--surface-2`, Icon `mic` 22 px `--ink`. `.mic-btn.listening`: `--cta`/`--on-cta` + zwei `.mic-pulse`-Ringe (Keyframe `mic-pulse`: scale 1→1.35, Deckung .5→0, 1.2 s, versetzt 0.6 s; reduced motion → statischer `box-shadow: 0 0 0 6px var(--cta-soft)`). `state 'off'` → `hidden`. `aria-pressed` spiegelt `listening`.

### 2.24 Zahl hochzählen `countTo()` (neu)
- `countTo(el, to, { from, ms = 400, format })`: schreibt Zwischenwerte per `requestAnimationFrame` (ease-out), bei reduced motion sofort `format(to)`. Verwendung: Hero-Zahlen in Essen/Heute/Gewicht nach Speichern.

### 2.25 Hilfsklassen
- `.cta-text { color: var(--cta-text) }`, `.accent-text { color: var(--accent-text) }` (bestehend, neuer Wert), `.dot-accent` 6 px `--accent`, `.sr-only`, `.tnum`, `.label` (neu als Klasse), `.display`, `.number-xl`, `.number-lg`, `.number-md`, `.title`.
- `label(text, className)` in ui.js → `span.label`.

## §3 Ansichten

Pro View: Bauplan als geordnete Liste von oben nach unten, Datei(en) laut DEV.md-Besitz. View-CSS enthält nur Layout und Präfix-Klassen, keine Farbwerte.

### 3.1 Heute (`js/views/home.js`, `css/home.css`) – Glow türkis, `--glow-x: -90px; --glow-y: -120px`
1. `header({ title: 'Heute', large: true, right: icon-btn 'settings' → /einstellungen })`; `.header-sub` = Datum als `.label` („DO, 24. DEZ.") + bei Serie ≥ 2 `span.pill.accent` „3 WOCHEN SERIE".
2. `dateStrip` der aktuellen Woche (Mo–So): trainierte Tage Limette mit Trainingscode, heute türkiser Innenring; Tipp auf vergangenen Tag oder heute → `openDaySheet(date)`; Zukunft deaktiviert. Darunter `.home-week-caption.label` („3 VON 4 DIESE WOCHE") als Link auf `/kalender`.
3. Trainings-Hero `.card.hero.home-train` (einzige Hero-Karte des Screens):
   - Label „TRAINING"; rechts oben `ring({ value: weekTrainedCount, max: weekGoal, text: '3/4' })`, `reached` wenn Ziel erreicht.
   - Zustand B (heute Sätze): `.number-lg` Trainingsart („PULL", abgeleitet oder gesetzt; App-eigener Text → Uppercase erlaubt), `.label`-Unterzeile „3 SÄTZE · 1.250 KG · 4 MASCHINEN"; `.home-rows`: bis zu 3 Maschinenzeilen (Thumb 44, Name, letzter Satz, rechts `iconRing('plus', { kind: 'cta' })` → `openSetSheet`), „Alle n anzeigen" als `.text-link`.
   - Zustand A (keine Sätze): `.title` „Noch kein Satz heute", `.label` „ZULETZT: MI · PULL"; `.home-type-chips` = `chips({ accent: true })` mit den 7 Trainingsarten zum manuellen Markieren.
   - Fuß beide Zustände: `.btn-primary.btn-full` „Maschine scannen" (Icon camera) + `.btn-ghost.btn-full` „Maschine wählen".
4. `.stat-grid.home-stats` 2×2 `statTile`: KALORIEN (value gegessen, unit „kcal", sub „VON 2.400", `progress`, `reached` bei ≥ Ziel → /essen), PROTEIN (g, sub „VON 160 G" → /essen), GEWICHT (letzter Wert, unit „kg", sub „−0,4 KG / 7 TAGE" → /gewicht), WOCHE (value „3/4", sub „TRAININGSTAGE", `progress`, `reached` → /kalender).
5. `.card.tight.home-food`: Kopf `.card-title` „Essen" + rechts `.caption.tnum` „1.650 kcal übrig"; `chips-scroll`: `chip-action` „Foto" (Icon camera → `/scan/essen`) + „Barcode" (→ `/scan/barcode`) + Zuletzt-Chips (`readdRecent` + `toastAdded`).
6. `.card.tight.home-weight`: `.home-weight-top` mit `.number-md` + Trend-Caption links, `sparkline` 96×40 (`svgLine` mini mit `area: true`) rechts; darunter `weightEntry({ compact: true })`.
7. Hinweise (`hintCards`): je `.card.tight.home-hint` = `iconRing` + Text 15 px + `.text-link` „Mehr" + Schließen-`icon-btn`; Install-Hinweis mit 7-Tage-Wiedervorlage, Ziel- und KI-Hinweis einmalig abweisbar (`settings.dismissed`).
Entfällt: `.home-week .daybox` (durch `dateStrip` ersetzt), alte `.home-kcal`-Zeile (in Kacheln aufgegangen).

### 3.2 Dex (`js/views/dex.js`, `css/dex.css`) – Glow Limette rechts, `glow('accent', { x: 'calc(100% - 240px)', y: '200px' })`
1. `header({ title: 'Dex', large: true, right: icon-btn 'search' })`; `.header-sub.label` „12 MASCHINEN · 34 TRAININGS · LEVEL 9" (Level-Teil `.accent-text`).
2. Suchzeile `.dex-search` (eingeklappt) mit `.field` + Schließen-`icon-btn`.
3. `.dex-toolbar`: Filter-`chips` (gewählt türkis) + `.chip.chip-action.dex-sort` („Sortieren: Zuletzt").
4. Hervorgehobene Karte `.card.grad-cta.dex-card-featured` (nur wenn `list[0]` mindestens eine Session hat; einziger Verlauf des Screens): `.pill.on-grad` „LEVEL 4 · RÜCKEN"; `.dex-card-name` 30 px/900 (Nutzertext, kein Uppercase); `.dex-card-meta` 15 px/700 Deckung .8 („82,5 kg × 8 · e1RM 104 kg · heute"); rechts oben `ring({ value: level.progress, max: 1, text: '72 %', className: 'on-grad' })`; rechts unten Thumb 72 px (`--radius-sm`, 2 px weißer Ring) oder Icon; unten `.track` weiß auf `rgba(0,0,0,.18)` (Level). Tipp → `/dex/:id`; `.dex-card-plus` als `icon-btn` weiß/`--on-cta`.
5. `.dex-grid` 2 Spalten, `.card.flush.dex-card`: `.photo-card` 4:5; `.dex-card-body`: Name 17 px/700 (+ `dot-accent` bei heute trainiert, `.tag.accent` „PR" ≤ 7 Tage, `.tag` „Neu"), `.dex-card-sub` 13 px `--muted`/`--muted-strong`, `.dex-card-plus` = `iconRing('plus', { kind: 'cta', size: 32 })`; `.dex-card-level` 3 px Limette.
6. Leerzustände wie bisher (`emptyState` mit `.btn-primary` „Scannen"; Filter-leer mit `.btn-text`).
7. Sortier-Sheet `.dex-radio`: Haken in `--cta-text`.

### 3.3 Dex-Detail (`js/views/dexDetail.js`, `css/dex.css`) – kein Glow
1. `header({ back: 'Dex', right: icon-btn 'more' })`.
2. `.photo-hero` (`--radius`) oder `.dex-hero-placeholder` (`--surface-2`, Icon dumbbell 48 px).
3. `.dex-title`: `.dex-name` 28 px/900 (Nutzertext, Umbenennen inline wie bisher), darunter Muskel-`.tag`s + Kategorie-`.tag`.
4. Level `.card.hero.dex-level`: Label „LEVEL", `.number-lg` „4", rechts `ring({ className: 'level' })` mit XP-Prozent, `.label`-Unterzeile „120 XP BIS LEVEL 5".
5. `.stat-grid` 2×2 `statTile`: REKORD (kg × Wdh; `reached` + Check wenn PR ≤ 7 Tage), E1RM, TRAININGS, VOLUMEN (Cardio: STUFE / MINUTEN / TRAININGS / ZEIT GESAMT).
6. Trendzeile `.dex-trend` (`.caption` mit Pfeil-Icon).
7. Chart-Karte: `segmented` Metrik + `svgLine(..., { area: true, highlight: prIds })` – Linie türkis, PR-Punkte Limette, Bubble Negativ-Kachel.
8. Rekorde-Liste und Verlauf gruppiert (`listRow`, `.tag.accent` „PR").
9. `.float-cta` (ersetzt `.dex-bottom`): `.btn-primary` „Satz loggen" + `.icon-btn.lg` camera (Foto erneuern). Seite bekommt unten `padding-bottom: calc(var(--content-pad-b) + 64px)`.
10. Sheets (Bearbeiten, Umbenennen, Zusammenführen, Muskeln, Schritt) unverändert in Logik; Stil aus Kern.

### 3.4 Scan (`js/views/scan.js`, `css/scan.css`) – Vollbild, Hintergrund `#000`, kein Glow
1. `.scan-top`: links `.icon-btn.translucent` x (schließen), Mitte `segmented` mit DREI Segmenten „Maschine | Barcode | Essen" (`.scan-seg`), rechts `.icon-btn.translucent` flash (nur wenn `torchSupported`).
2. `.scan-stage`: Video/Standbild, `.scan-brackets` mit `.scan-corner` 3 px weiß, `border-radius` 24 px; `.scan-reticle.flash` → `--cta`. Essen-Modus: Brackets 4:3 statt quadratisch; Hinweis `.scan-hint` „Teller ganz ins Bild · Sprachnotiz macht es genauer".
3. `.scan-bottom-panel`: Maschine → `.scan-recent` (Thumbs 56 px, `--radius-xs`); Barcode → `.scan-counter` („2 hinzugefügt · Nächstes Produkt …"); Essen → `.scan-note`-Zeile: `micButton` + `.scan-note-text` (weiß, 15 px, kursiv, zeigt Zwischen-/Endergebnis des Diktats; leer = Platzhalter „Sprachnotiz oder tippen …", Tipp auf den Text öffnet `input.scan-note-input` als Textfeld) + rechts bei nicht-leerer Notiz `.btn-sm.btn-secondary` „Nur Notiz" (Schätzung ohne Foto → `openMealSheet({ image: null, note })`).
4. `.scan-controls`: links `.icon-btn.translucent` image (Datei wählen → `onFile`), Mitte `.scan-shutter` 72 px weißer Ring mit weißer Scheibe (`:active` scale .92), rechts im Maschinen-Modus `.icon-btn.translucent` list („Maschine wählen"), sonst Platzhalter.
5. Kamera verweigert: `.scan-fallback` als `.card` auf schwarzem Grund mit `emptyState` + `.btn-primary` „Foto auswählen" (file input) und im Essen-Modus zusätzlich `.btn-secondary` „Nur mit Notiz schätzen".
6. Routen: `#/scan/maschine`, `#/scan/barcode/:date?`, `#/scan/essen/:date?/:meal?` (scan.js liest `params.mode|date|meal`; falls Routen explizit registriert sind, Tabelle ergänzen). `setMode()` weiter per `history.replaceState` ohne Neu-Render; Wechsel auf „Essen" zeigt die Notizzeile, verlässt man „Essen" wird ein laufendes Diktat gestoppt. `close()` → `router.back(mode === 'maschine' ? '/heute' : '/essen')`.
7. Auslöser im Essen-Modus: Standbild einfrieren, `captureAll(video)`, `stopCamera()`, `openMealSheet({ image, note, date, meal, onSaved })`; nach Speichern `router.back('/essen')` (Mahlzeiten werden nicht in Serie gescannt); bei Schließen des Sheets ohne Speichern zurück ins Live-Bild (`startCamera`), Notiz bleibt erhalten.
8. Sprachaufnahme im Scanner: vor `dictate()` muss `stopCamera()` laufen (iOS: eine Audio/Video-Sitzung), nach `onEnd` `startCamera(video)` erneut, sofern kein Sheet offen ist; Standbild der letzten Vorschau bleibt währenddessen als `.scan-frozen` sichtbar.

### 3.5 Essen (`js/views/food.js`, `css/food.css`) – Glow türkis, `--glow-x: 60px; --glow-y: -140px`
1. `header({ title: 'Essen', large: true, nav: { onPrev, onNext, nextDisabled: date === today }, right: icon-btn 'target' (Ziele → /einstellungen) })`; `.header-sub-text` = „HEUTE" bzw. „MI, 23. DEZ."; Tag-Wischen (`attachDaySwipe`) bleibt.
2. Hero `.card.hero.food-summary` (einzige Hero-Karte): Label „KALORIEN"; `.number-xl` gegessen (`countTo` beim Ändern) + `span.stat-unit` „kcal"; `.label`-Unterzeile „VON 2.400 · 1.650 ÜBRIG" (über Ziel: „VON 2.400 · 120 ÜBER ZIEL", `--muted-strong`, nichts rot); `goalBar({ pill: true })` ohne Label, Pille zeigt gegessene kcal; `.food-macros` = 3 Spalten (PROTEIN · KH · FETT, je `.number-md` + `.label` „48 / 160 G" + 5 px Balken, Protein `reached` → Limette; KH/Fett nur bei aktivem Schalter, sonst Protein allein auf voller Breite).
3. `.food-actions` (Grid 1.3fr 1fr 1fr, Lücke 8 px): `.btn-primary` „Foto" (camera → `/scan/essen/:date`) · `.btn-secondary` „Scan" (barcode → `/scan/barcode/:date`) · `.btn-secondary` „Suche" (search → `openAddFoodSheet({ segment: 'search' })`). „Schnell" lebt nur noch als Segment im Hinzufügen-Sheet.
4. `.food-recent` `chips-scroll` Zuletzt (`readdRecent`).
5. Mahlzeit-Karten `.card.tight.food-meal`: `.food-meal-head` = Name 17 px/800 + `.food-meal-sum.label` („420 KCAL · 24 G P") + `iconRing('plus', { kind: 'cta', size: 32 })` → `openAddFoodSheet({ meal })`; Einträge als `listRow`: Thumb 44 (`photoThumb` bei KI-Einträgen, sonst Bild/Platzhalter), Titel Name, Meta „250 g · 160 kcal" bzw. bei `items` „3 Teile · 340 g · 396 kcal"; Tipp → `openAmountSheet` (delegiert bei `entry.items` an `openMealSheet({ entry })`); Wisch-Löschen mit `toastDeleted`. Leere Mahlzeit: `.caption` „Noch nichts" + `.text-link` „Wie gestern".
6. Ganz leerer Tag: `.text-link` „Gestern komplett übernehmen" unter dem Hero.

### 3.6 Kalender (`js/views/calendar.js`, `css/calendar.css`, `js/components/daySheet.js`) – Glow türkis oben links
1. `header({ title: 'Kalender', large: true, right: button('Heute', { kind: 'text' }) })`.
2. `.card.tight.cal-week`: `.label` „DIESE WOCHE" + `.number-md` „3 von 4" + `.cal-goal-boxes` (10 px Kästchen, `.filled` Limette) + rechts `.pill.accent` „6 WOCHEN".
3. `.card.cal-card`: `.cal-month-nav` (Chevron-`icon-btn`s, Titel `.title`), `.cal-weekdays` `.label`, `.cal-grid` aus `.daybox.daybox-lg.cal-day` (trainiert Limette mit `.cal-day-code`, heute türkiser Innenring, `.pop` für neue Tage), `.cal-week-check.done` = `iconRing('check', { size: 20, kind: 'accent' })`; `.cal-legend` `.micro`; Leer-Hinweis `.caption`.
4. Monatsbilanz-Karte (`.cal-summary` 17 px/600 `.tnum` + `caption`).
5. Chart-Karte „Gym-Tage pro Woche": `svgBars` (komplett Limette, aktuelle Woche türkis gestrichelt, Ziel-Linie).
6. Tag-Sheet: Typ-`chips({ accent: true })`, Maschinenzeilen, Essen-Zeile, Notiz-`.field`.

### 3.7 Gewicht (`js/views/weight.js`, `css/weight.css`, `js/components/weightEntry.js`) – kein Glow
1. `header({ back: 'Heute' })`.
2. Hero `.card.hero.weight-current`: Label „GEWICHT", `.number-xl` „80,3" + `.stat-unit` „kg", `.label`-Zeile „Ø 7 TAGE 80,5 · −0,4 KG IN 30 TAGEN"; Leerzustand wie bisher als `emptyState`.
3. `.stat-grid.grid-3`: START (erster Eintrag), AKTUELL, ZIEL (`settings.targetKg`; `reached` wenn |aktuell − Ziel| ≤ 0,3 kg; ohne Ziel: Tipp → Numpad setzt Ziel).
4. Chart-Karte: `segmented` 30/90/365 + `svgLine(..., { area: true, goal, secondary: raw })`, Legende `.micro`.
5. Eintragen-Karte: `.card-title` + `input[type=date].field`, `weightEntry` (Stepper 40 px/800, Auto-Speichern 1,2 s, `countTo` im Hero nach Speichern).
6. Verlauf: `listRow`s mit Delta rechts, „Alle n anzeigen" `.btn-text`.

### 3.8 Profil / Einstellungen (`js/views/settings.js`, `css/settings.css`) – kein Glow
1. `header({ title: 'Profil', large: true })` (Display „PROFIL" statt „EINSTELLUNGEN", damit der Titel auf 320 px passt), `.header-sub.label` „ZIELE · EINGABE · KI · DATEN"; `title`-Eigenschaft der View bleibt „Einstellungen".
2. Ziele-Karte: `.stat-grid` 2×2 `statTile` KCAL / PROTEIN / KH / FETT (Tipp → `openNumPad`, Wert sofort sichtbar), darunter `statTile` ZIELGEWICHT (breit) + `settingRow` Trainingstage mit `segmented` 2–6 + `toggle` „KH und Fett anzeigen" + `.btn-secondary` „Vorschlag berechnen" (Sheet wie bisher).
3. Eingabe-Karte: Gewichtsschritt `segmented`, Haptik `toggle` – `settingRow` mit `iconRing`.
4. KI-Karte: Anbieter `segmented` (Gemini | Claude), Schlüssel `.field` (Passwort + eye/paste), Status als `.tag` („Aktiv" → `.tag.accent`, sonst neutral) + `.btn-sm.btn-secondary` „Testen" (morph), `toggle` „KI verwenden", Link mit arrowRight, `aiCaption` ergänzt um „… und Sprachnotizen als Text".
5. Darstellung: `segmented` System | Hell | Dunkel (Standard System).
6. Daten: `toggle` „Fotos einbeziehen" (gilt auch für `photoThumb`), Export (share/download), Import mit Vorschau-Sheet, Backup-Zeile, Speicherabschätzung.
7. App: Installieren-Sheet, Version, `.btn-danger` „Alle Daten löschen" nur im Bestätigungsdialog (Zeile selbst ist `.btn-secondary` mit Ink-Text).

### 3.9 Geteilte Komponenten (Stil aus Kern, Logik unverändert)
- `setSheet.js`: `.sset-head` Thumb 44, Status-Zeile als `.caption`; Alternativen-`chips` türkis; Kontext „Letztes Mal" + `.sset-ctx-pr` als `.tag.accent`; zwei Stepper 40 px/800; Sätze-Chips; „Satz speichern" `.btn-primary` → morph Limette; PR → `.sset-pr` pop + `.tag.accent` „PR"; Fuß „Fertig" `.btn-secondary` + `.sset-counter.label`.
- `machinePicker.js`: Foto-Frage-Zeile, Alternativen-Chips, `.field` Suche, Kürzlich-Kacheln als `.stat-tile`-Look (`--surface-2`, `--radius-sm`), Gruppenzeilen `listRow`.
- `amountSheet.js`: Mengen-Chips türkis, `valueTile`s im `.stat-tile`-Look (Tipp → Numpad), Live-Zeile `.caption.tnum`; bei `entry.items` → `openMealSheet({ entry, onSaved, onClose })` statt eigener Oberfläche; „Etikett fotografieren" `.btn-secondary`.
- `addFoodSheet.js`: Sheet voll, `segmented` Suchen | Schnell; Kopfzeile über dem Segment: `.btn-secondary.btn-full` „Foto schätzen" (Icon camera) → schließt Sheet, `navigate('/scan/essen/' + date + '/' + meal)`; im Segment „Schnell" entfällt der bisherige Datei-Input „Foto schätzen"; Fuß `.btn-primary` „Hinzufügen".
- `daySheet.js`, `weightEntry.js`: nur Stilübernahme (Chips, Stepper, Zeilen).

### 3.10 App-Hülle (`index.html`, `js/app.js`, `sw.js`, `manifest.webmanifest`)
1. `index.html`: `theme-color` neue Werte; sonst unverändert – **Stand Code/DEV.md (gilt bei Widerspruch):** neun CSS-Dateien, die Meal-Sheet-Klassen `.meal-*` liegen in der eigenen Datei `css/meal.css` (Besitz food, nur Layout, keine Farbwerte; in `index.html` nach `food.css` verlinkt, in `sw.js` SHELL enthalten), nicht in `css/food.css`.
2. `app.js`: `applyTheme()` neue Farben; `buildTabbar()` rendert Label als `.tab-label.sr-only`; Scan-Tab öffnet `/scan/essen`, wenn der letzte Tab „Essen" war (vorher Barcode; Barcode bleibt über das Segment erreichbar), sonst `/scan/maschine`.
3. `sw.js`: `CACHE = 'gymdex-v3'`, SHELL um `js/components/mealSheet.js` und `js/core/speech.js` ergänzt.
4. `manifest.webmanifest`: `background_color`/`theme_color` `#0a0a0b`.
5. `tools/mockup/neues-ui.html` ist nur Vorschau und wird nicht committet.

## §4 Essen-Foto-Feature

Neue Dateien: `js/components/mealSheet.js` (Besitz: food), `js/core/speech.js` (Kern). Geändert: `js/core/ai.js` (`estimateMeal` v2), `js/core/nutrition.js` (`addMealEntry`, `itemTotals`, `scaleItem`, `updateEntry` mit `items`), `js/views/scan.js` (Essen-Modus), `js/components/amountSheet.js` (Delegation), `js/components/addFoodSheet.js` (Foto-Knopf), `js/views/food.js`/`home.js` (Einstiege), `css/food.css` (`.meal-*`), `css/scan.css` (`.scan-note*`), `sw.js`.

### 4.1 Einstiege
| Einstieg | Ziel |
|---|---|
| Essen → `.btn-primary` „Foto" | `#/scan/essen/:date` (angezeigter Tag) |
| Tab-Kamera, letzter Tab Essen | `#/scan/essen` |
| Scan-Segment „Essen" | Modus-Wechsel in situ |
| Heute → Essen-Karte → Chip „Foto" | `#/scan/essen` |
| Mahlzeit-`+` → Hinzufügen-Sheet → „Foto schätzen" | `#/scan/essen/:date/:meal` |
| Scanner, Notiz ohne Foto → „Nur Notiz" | `openMealSheet({ image: null, note })` |
| Vorhandener KI-Eintrag antippen | `openMealSheet({ entry })` (Bearbeiten) |

### 4.2 Ablauf (Zielzeit Foto → gespeichert ≤ 6 s, ≤ 3 Tipps: Auslöser · [Mahlzeit] · Hinzufügen)
1. Auslöser: Standbild einfrieren, `haptic()`, `captureAll(video)` → `{ photo, thumb, aiImage }`, `stopCamera()`.
2. Sofort `openMealSheet({ image, note, date, meal })` im Zustand `loading`: Thumb sichtbar, 3 Shimmer-Zeilen, Summe „…", Fuß zeigt „Selbst eintragen" aktiv und „Hinzufügen" deaktiviert.
3. Anfrage 1: `estimateMeal({ image: aiImage, note, recentFoods })` mit `reqId = 1`. Antwort mit anderer `reqId` als der aktuellen wird verworfen.
4. Ergebnis rendern: Name, Bestandteile mit Gramm und kcal, Summe (`countTo`), Konfidenz-Hinweis, ggf. eine Rückfrage mit Chips. Portions-Chips auf „1".
5. Korrekturen (optional, alle ohne Tastatur möglich): Portions-Chip → skaliert alle Bestandteile; Gramm-Stepper je Bestandteil → skaliert dessen Makros proportional, markiert `edited`; Rückfrage-Chip → `answers.push`, Anfrage 2; Mikrofon → Diktat, nach Sprechende automatisch Anfrage 2 (debounce 400 ms); getippte Notiz → Knopf „Neu schätzen".
6. Anfrage 2+: `estimateMeal({ image, note, previous: items, answers, recentFoods })`; während des Wartens bleiben die Zeilen sichtbar, neben der Summe dreht ein `.spinner`, Steppers bleiben bedienbar; neue Antwort ersetzt die Liste, wobei Bestandteile mit gleichem `nameNorm` wie ein `edited`-Bestandteil dessen Gramm behalten (Client-seitig erzwungen, unabhängig vom Modell).
7. „Hinzufügen · 396 kcal" → `addMealEntry(...)` → morph „Gespeichert" (Limette, 600 ms) → Sheet schließt → `toastAdded(entry)` mit „Rückgängig" → `router.back('/essen')`.
8. Alternativ „Selbst eintragen" jederzeit (auch während `loading`): öffnet `openAddFoodSheet({ segment: 'quick', date, meal, prefill: { name, kcal, protein, carbs, fat, grams, photoThumb } })` mit allem, was bereits bekannt ist; das Meal-Sheet schließt.

### 4.3 Sheet-Aufbau `openMealSheet({ image, note = '', date, meal, entry, onSaved, onClose }) → { close }` (`className: 'meal-sheet'`, Größe `full`)
Titel: „Wird erkannt …" (loading) → „Mahlzeit erkannt" → „Nicht erkannt" (Fehler) → „Mahlzeit bearbeiten" (entry). Körper von oben nach unten (alle Klassen in `css/meal.css` – laut DEV.md, nicht in `css/food.css`):
1. `.meal-head`: `img.meal-photo` 64 px `--radius-sm` (oder `iconRing('bowl', { size: 64 })`) + `.meal-note` (`--surface-2`, `--radius-sm`, min. 52 px): `micButton` links, Text rechts: Transkript kursiv in `--ink` oder Platzhalter `--muted` „Sprachnotiz, z. B. ‚zwei Scheiben Brot mit Hüttenkäse'"; Tipp auf den Text → `input.field.meal-note-input` (immer verfügbar = Text-Fallback), Enter/Blur übernimmt; bei geänderter, noch nicht gesendeter Notiz erscheint `.btn-text.meal-reestimate` „Neu schätzen".
2. `.meal-name`: Name als `.title` (Nutzertext), Tipp → Inline-Input; Standard aus KI-`name`, leer → „Mahlzeit".
3. `.meal-question` (nur wenn `question` vorhanden): Text 15 px + `chips` mit `options` (einfach, türkis) + `chip-action` „Egal" (überspringt); Auswahl → Anfrage; höchstens zwei Rückfrage-Runden pro Sheet.
4. `.meal-items`: je `.meal-item` (`--surface`, Zeile 52 px, Trennlinie): Name 15 px/700 (Tipp → Inline-Umbenennen) · `stepper({ size: 'sm', step: 10, min: 5, max: 2000, unit: 'g' })` (Schritt 5 g unter 50 g) · rechts `.tnum` kcal `--muted`; Wisch-Löschen entfernt den Bestandteil; letzte Zeile `.chip-action` „+ Bestandteil" → Inline-`.field` „Was fehlt?" → Text wird als „zusätzlich: …" an die Notiz gehängt und löst Anfrage aus; ohne KI (nokey/off/offline) öffnet stattdessen ein Mini-Formular (Name, Gramm, kcal, Protein, KH, Fett per Numpad).
5. `.meal-portion`: `chips` „½ · 1 · 1½ · 2" (Wert 1 nach jeder KI-Antwort); Wechsel skaliert alle Bestandteile `grams_i = round(grams_i · neu/alt)` samt Makros, `edited` bleibt unberührt.
6. `.meal-total`: `.number-lg` kcal + `.label` „KCAL" · rechts `.label` „28 G P · 52 G KH · 8 G F"; darunter `.meal-confidence.caption`: ≥ 0,7 nichts; 0,4–0,7 „Grobe Schätzung – Gramm prüfen"; < 0,4 „Unsicher – Sprachnotiz hilft" (`--muted-strong`).
7. `.meal-meal`: `chips` Frühstück | Mittag | Abend | Snacks (türkis; Standard `meal`-Param, sonst `autoMeal()`).
8. Fuß: `.btn-primary.btn-full` „Hinzufügen · 396 kcal" (entry: „Speichern"; deaktiviert ohne Bestandteil oder bei Summe 0) + `.btn-text` „Selbst eintragen" (entry: „Löschen" → `removeEntry` + `toastDeleted`).
Bearbeiten-Modus: gleiche Liste; Foto nur als Thumb (keine Kamera); Mikrofon erlaubt (Nachschätzung mit `image: null`, `previous: items`); Speichern → `updateEntry(id, { name, items, meal, note, answers, portion })`.

### 4.4 Datenmodell (`foodEntries`, ein Eintrag pro Mahlzeit)
```json
{
  "id": "k3f9m2…",
  "date": "2026-12-24",
  "ts": 1766572800000,
  "foodId": null,
  "name": "Brot mit Hüttenkäse und Apfel",
  "brand": "",
  "grams": 340,
  "kcal": 396,
  "protein": 20.5,
  "carbs": 61,
  "fat": 6.8,
  "meal": "lunch",
  "source": "ai",
  "confidence": 0.72,
  "note": "zwei Scheiben Vollkornbrot mit Hüttenkäse und ein Apfel",
  "answers": [{ "q": "Brot: Vollkorn oder Weißbrot?", "a": "Vollkorn" }],
  "portion": 1,
  "photoThumb": "data:image/jpeg;base64,/9j/4AAQ…",
  "items": [
    { "name": "Vollkornbrot", "grams": 90, "kcal": 220, "protein": 8, "carbs": 40, "fat": 2.5, "confidence": 0.8, "edited": false },
    { "name": "Hüttenkäse", "grams": 100, "kcal": 98, "protein": 12, "carbs": 3, "fat": 4, "confidence": 0.7, "edited": true },
    { "name": "Apfel", "grams": 150, "kcal": 78, "protein": 0.5, "carbs": 18, "fat": 0.3, "confidence": 0.9, "edited": false }
  ]
}
```
Regeln: `grams/kcal/protein/carbs/fat` = Summen der `items` (kcal ganzzahlig, Makros `round1`), nie frei editierbar, solange `items` existiert; `photoThumb` = `makeThumb(photo, 160, 0.6)` (≈ 6–12 KB), das volle Foto wird nie gespeichert; `items` ≤ 12; vorhandene Einträge ohne `items` bleiben unverändert gültig; `daySums`, `entriesOn`, `recentFoods` (Schlüssel `'n:' + name`), `copyEntries`, Export/Import funktionieren ohne Änderung (zusätzliche Felder werden mitkopiert; „Fotos einbeziehen" aus entfernt `photoThumb` beim Export). Speicherabschätzung: 1.000 Mahlzeiten ≈ 10 MB.

`nutrition.js` neu:
```js
export function itemTotals(items)            // → { grams, kcal, protein, carbs, fat }
export function scaleItem(item, grams)        // Kopie, Makros × grams/item.grams, edited: true
export function addMealEntry({ items, name, note = '', answers = [], confidence = null, photoThumb = null, portion = 1, date = store.todayStr(), meal = null, ts = Date.now() })
  // → gespeicherter Eintrag (source 'ai', Summen aus itemTotals, meal || autoMeal, LIMITS geklemmt)
// updateEntry(id, patch): bei patch.items → Summen neu aus itemTotals; bei Gramm-Patch eines Eintrags mit foodId null und ohne items → Makros proportional skalieren (Jury-Fix für amountSheet)
```

### 4.5 KI-Vertrag `estimateMeal(input)` in `js/core/ai.js`
Signatur: `estimateMeal({ image = null, note = '', previous = [], answers = [], recentFoods = [] })`; Aufruf mit String bleibt kompatibel (`image` only). Mindestens `image` oder `note` muss gesetzt sein, sonst `AIError('parse')`. `vision({ prompt, image, timeoutMs: 12000, maxTokens: 900 })`; Modelle/Fallback-Kette unverändert; Anthropic erhält denselben Prompt.

Prompt-Kern (englische Anweisung, deutsche Ausgabe; `{…}` werden ersetzt):
```
You estimate the nutrition of ONE meal for a German calorie tracker.
Inputs: an optional photo, an optional user note, an optional previous estimate, optional answers, and the user's recent food names.
Rules:
- The user note is the highest-priority source: it overrides what the photo seems to show (counts, sizes, brands, "light", toppings, oil, sugar).
- Use realistic German portion sizes. grams and kcal are integers; protein/carbs/fat have at most 1 decimal; kcal must be consistent with 4*protein + 4*carbs + 9*fat (±15 %).
- Split the meal into 1–12 components (items). Prefer the user's recent food names exactly when they match: {recentFoods}.
- If a previous estimate is given, keep every item marked edited=true with its name and grams unchanged and only re-estimate the others; add or remove items only when the note or answers require it. Previous: {previous}
- Answers to earlier questions: {answers}
- Ask at most ONE short German question (max 80 characters) ONLY if the answer would change kcal by more than 20 % (e.g. oil used, drink size, sugar in coffee), with 2–4 short options; otherwise question=null and options=[].
- If there is no food in the photo and the note is empty: name="", items=[], confidence=0.
- confidence is 0–1 for the overall estimate; each item has its own confidence.
User note: "{note}"
Return ONLY JSON matching exactly:
{"name": string (short German dish name, max 40 characters),
 "items": [{"name": string, "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number, "confidence": number}],
 "confidence": number, "question": string|null, "options": string[]}
```
Nachbearbeitung in `ai.js` (deterministisch, vor der Rückgabe): Zahlen `≥ 0`, Gramm 1–5000, Bestandteile ohne Namen verwerfen, maximal 12; Plausibilität je Bestandteil `kcalCalc = 4·P + 4·KH + 9·F`, bei Abweichung > 50 % `kcal = round(kcalCalc)`; Konfidenzen auf 0–1 klemmen; `question` auf 80 Zeichen, `options` auf 4 × 24 Zeichen kürzen, leere Frage → `null`; `name` auf 40 Zeichen; Rückgabe `{ name, items, confidence, question, options }` (Summen rechnet `nutrition.itemTotals`). Bild und Notiz werden nie geloggt.

### 4.6 Sprachnotiz `js/core/speech.js`
```js
export const speechSupported = () => !!(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
export function dictate({ lang = 'de-DE', onInterim, onFinal, onEnd, onError, startTimeoutMs = 4000, maxMs = 20000 }) // → { stop(), abort() }
```
Verhalten: `continuous: false`, `interimResults: true`, `maxAlternatives: 1`; `onresult` liefert Zwischenstände (`onInterim`) und Endtext (`onFinal`); `onend` → `onEnd(finalText)`; Fehler → `onError(code)` mit `code ∈ 'unsupported' | 'not-allowed' | 'no-speech' | 'audio-capture' | 'network' | 'aborted' | 'busy' | 'silent'`; `startTimeoutMs` ohne jegliches `onresult`/`onaudiostart` → `abort()` + `onError('silent')`; `maxMs` → `stop()`.
Aufrufer-Regeln (mealSheet, scan): vor `dictate()` Kamera stoppen (`stopCamera()`), `haptic()`, Mikrofon auf `listening`; `onInterim` schreibt Text live; `onFinal` hängt den Text mit Leerzeichen an die Notiz; `onEnd` → Mikrofon `idle`, Kamera ggf. wieder starten, Nachschätzung auslösen (debounce 400 ms), wenn Foto oder vorheriges Ergebnis existiert, sonst Anfrage mit Notiz allein.
Fallback-Kette: (1) `unsupported`/`not-allowed`/`audio-capture`/`network` → Mikrofon-Knopf auf `off`, Textfeld fokussieren, `toast('Diktat über die Tastatur (Mikrofon-Taste)')` einmal pro Sitzung; (2) `silent` (4 s ohne Signal; typisch in der Standalone-PWA) → wie (1), Knopf bleibt sichtbar; (3) `no-speech` → leise zurück auf `idle`. Das Textfeld ist immer vorhanden, iOS-Tastaturdiktat deckt damit jeden Fall ab.
Stufe 2 (optional, nicht Teil der ersten Umsetzung): Audio per `MediaRecorder` (iOS `audio/mp4`, sonst `audio/webm`) als zweiter Teil an Gemini; nur aktiv, wenn ein einmaliger Probe-Aufruf `ai.probeAudio()` erfolgreich war (`settings.ai.audioOk`), sonst bleibt Stufe 1.

### 4.7 Fehlerfälle (nichts rot, Sheet schließt nie von selbst, Speichern bleibt immer möglich)
| Fall | Verhalten |
|---|---|
| `nokey` / `off` | Sheet öffnet direkt manuell: Titel „Mahlzeit eintragen", Liste leer, „+ Bestandteil" als Mini-Formular, `.caption` „KI aus – in Einstellungen aktivieren" als `.text-link`; Thumb wird trotzdem gespeichert |
| `offline` | Titel „Nicht erkannt", `.caption` „Keine Verbindung", `.btn-secondary` „Nochmal" + „Selbst eintragen" |
| `timeout` / `http` / `quota` / `model` | wie offline mit `AIError.message`; „Nochmal" sendet dieselbe Anfrage erneut (höchstens 2 Wiederholungen) |
| `parse` | „KI-Antwort unlesbar" + „Nochmal" |
| `items` leer (kein Essen) | Titel „Kein Essen erkannt", `.caption` „Sprachnotiz hinzufügen oder neues Foto", `.btn-secondary` „Neues Foto" (schließt Sheet, Kamera läuft wieder) + „Selbst eintragen" |
| Kamera verweigert im Essen-Modus | `.scan-fallback` mit „Foto auswählen" (Datei) und „Nur mit Notiz schätzen" |
| Sprachfehler | siehe 4.6; Foto-Weg läuft unabhängig weiter |
| Veraltete Antwort (`reqId` ≠ aktuell) | verworfen, kein UI-Effekt |
| Summe 0 oder keine Bestandteile | „Hinzufügen" deaktiviert, `.caption` „Mindestens ein Bestandteil mit kcal" |
| Grenzwerte | Gramm 1–5000 je Bestandteil, kcal 0–5000 je Eintrag (`LIMITS`), Stepper klemmen |
| Sheet geschlossen während Anfrage | Antwort verworfen, Kamera läuft weiter, Notiz bleibt im Scanner erhalten |
| App in den Hintergrund während Diktat | `abort()`, Mikrofon `idle`, Notiz bis dahin behalten |

### 4.8 Rückgängig, Toasts, Datenschutz
- Nach Speichern `toastAdded(entry)` → „Hinzugefügt · Brot mit Hüttenkäse · 396 kcal" mit „Rückgängig" (`removeEntry`); Löschen per Wisch → `toastDeleted` mit `restoreEntry`.
- Keine neuen Berechtigungs-Abfragen außer Mikrofon (nur bei erstem Tipp auf den Mikrofon-Knopf).
- Notiztext wird als Teil des Prompts an den gewählten Anbieter gesendet; Einstellungen-Hinweis (`aiCaption`) ergänzt um „… und Sprachnotizen als Text". Bilder/Notizen nie in `console`, nie im Export des Schlüssels.

## §5 Bewegung, Zustände, Erfolgsmomente

### 5.1 Bewegung (nur mit Bedeutung; alles über `--dur-*` und `--ease`)
- Druck: jedes Tippziel (`.btn`, `.chip`, `.tab`, `.stat-tile[role=button]`, `.datestrip-day`, `.daybox`, `.icon-btn`, `.row-inner`) `transform: scale(.97)` in `--dur-fast`; `.scan-shutter` .92.
- Sheet: Einfahrt `translateY(100%) → 0` in `--dur-slow`, Backdrop-Fade `--dur`; Wisch-nach-unten wie bisher; Tastatur-Verschiebung über `--kb` unverändert.
- Tab-Wechsel: nur der aktive Kasten blendet um (`--dur`), keine Seitenübergänge.
- Fortschritt: Balken-Breite und Ring-Offset `--dur-slow`; Zahlen in Hero-Karten zählen bei Wertänderung hoch (`countTo`, 400 ms) – nur wenn die Karte sichtbar ist und der Wert sich ändert.
- Chips/Segmente: Hintergrund-Fade `--dur`.
- Laden: `.shimmer` 1,4 s; `.spinner` 0,8 s Rotation.
- Mikrofon: `.mic-pulse` nur im Zustand `listening`.
- Glow: statisch, nie animiert. Keine Parallaxe, kein Konfetti, kein Vollbild-Erfolgsscreen.
- `prefers-reduced-motion: reduce`: alle Transitionen/Animationen 0 ms, Puls = statischer Schatten, `countTo` sofort.

### 5.2 Zustände (pro Baustein einheitlich)
- Leer: `emptyState` mit `iconRing` türkis, `.title`, 15 px `--muted`, eine Primäraktion; Filter-leer: Text + `.btn-text`.
- Laden: Shimmer-Zeilen an Ort und Stelle (nie Seiten-Spinner); Buttons `setLoading`.
- Fehler: Text in `--muted-strong` + Wiederholen-Knopf (`.btn-secondary`), nie rot, nie Dialog.
- Offline: Hinweiszeile `.caption` im betroffenen Sheet; Rest der App unverändert nutzbar.
- Deaktiviert: Deckung .4, kein Scale.
- Fokus: `:focus-visible` 2 px `--cta`-Outline mit 2 px Versatz (alle interaktiven Elemente).
- Ausgewählt vs. erledigt: ausgewählt = türkis (Chip, Segment, Tab, heutiger Tag), erledigt = Limette (trainierter Tag, erreichtes Ziel, PR, Level).

### 5.3 Erfolgsmomente (klein, sofort, einmalig)
| Moment | Reaktion |
|---|---|
| Satz gespeichert | Primärknopf morpht Limette „Gespeichert ✓" 1.200 ms, `haptic()`, Satz-Chip erscheint mit `pop` |
| Persönlicher Rekord | `.sset-pr` pop (scale 1 → 1.15 → 1, 250 ms) + `.tag.accent` „PR", `haptic()` doppelt |
| Erster Satz des Tages | `dateStrip`/`daybox` heute wird Limette mit `pop`, Tab-Punkt Limette erscheint |
| Wochenziel erreicht | Ring/Zielkästchen füllen Limette (`--dur-slow`), Wochen-Haken `pop`, Serie-Pille zählt hoch |
| Tagesziel kcal/Protein erreicht | Kachel wird `.reached`: Balken Limette, Check-Ring erscheint mit `pop` |
| Mahlzeit hinzugefügt | Morph „Gespeichert", Hero-kcal zählt hoch, Toast mit „Rückgängig" |
| Gewicht gespeichert | Hero-Zahl zählt hoch, Delta-Zeile aktualisiert, Toast nur bei Nachtrag |
| Level-Aufstieg | Level-Ring füllt auf 100 % und springt auf 0 mit neuer Zahl (`pop`), `haptic()` |
| Abzeichen freigeschaltet | Toast „Abzeichen: 100 Sätze" (kein Sheet, kein Overlay) |

## §6 Umsetzungsplan

### 6.1 Reihenfolge und parallele Dateigruppen (Besitz nach DEV.md, keine Überschneidung)
Phase 1 – Kern (ein Agent, sequenziell, Voraussetzung für alles andere):
1. `css/app.css`: Tokens §1, alle Bausteine §2 (neue Klassen `.display .label .number-* .title .card.hero .card.grad-* .stat-tile.hero/.reached .stat-bar .stat-unit .stat-icon .stat-check .btn-ghost .is-loading .icon-btn.cta/.lg/.translucent .float-cta .tab-active (via aria-current) .sr-only .ring* .icon-ring* .datestrip* .pill.on-grad/.accent .chart-area .mic-btn/.mic-pulse .header-nav/.header-chev/.header-sub-text .goalbar-pill`), Tab-Bar, Sheets, Toast, reduced-motion.
2. `js/core/ui.js`: neue Funktionen `glow, label, ring, iconRing, dateStrip, micButton, countTo, setLoading`; erweiterte Optionen `header({ nav })`, `statTile({ unit, icon, hero, reached, progress })`, `goalBar({ pill })`, `svgLine({ area })`, `button({ kind: 'ghost' })`; ICONS `mic micOff keyboard fire bowl wave`.
3. `js/core/ai.js` (`estimateMeal` v2 + Nachbearbeitung), `js/core/nutrition.js` (`itemTotals, scaleItem, addMealEntry`, `updateEntry`-Erweiterung), `js/core/speech.js` (neu), `js/core/constants.js` (`PORTIONS = [0.5, 1, 1.5, 2]`).
4. `index.html` (theme-color), `js/app.js` (`applyTheme`, `buildTabbar`, Scan-Tab-Ziel), `manifest.webmanifest`, `sw.js` (v3 + neue Dateien), Routen-Tabelle falls nötig.
5. `SPEC.md` §0.7 + Don't-Liste neu („Limette exklusiv für erledigt/erreicht/Rekord/Level, Türkis exklusiv für Aktion/Fokus/Fortschritt, nichts ist rot, ein Verlauf pro Screen, Glow nur auf Tab-Screens, kein Konfetti"), `DEV.md` um neue Kern-APIs und Komponentenverträge (`openMealSheet`, `dictate`, `addMealEntry`) ergänzen.
Abnahme Phase 1: `node tools/check.cjs` grün, App startet, alte Views sehen mit neuen Tokens bereits stimmig aus (keine kaputten Layouts).

Phase 2 – parallel, fünf Gruppen ohne gemeinsame Dateien:
- Gruppe A (scan): `js/views/scan.js`, `css/scan.css` – 3 Segmente, Essen-Modus, Notizzeile mit Mikrofon, „Nur Notiz", Übergabe an `openMealSheet`, Kamera-Stopp vor Diktat.
- Gruppe B (food): `js/components/mealSheet.js` (neu), `js/components/addFoodSheet.js`, `js/components/amountSheet.js`, `js/views/food.js`, `css/food.css` – Hero, Aktionen, Mahlzeit-Karten, Meal-Sheet komplett (§4.3), Delegation, Foto-Knopf.
- Gruppe C (home + weight): `js/views/home.js`, `css/home.css`, `js/views/weight.js`, `css/weight.css`, `js/components/weightEntry.js`.
- Gruppe D (dex): `js/views/dex.js`, `js/views/dexDetail.js`, `css/dex.css`, `js/components/setSheet.js`, `js/components/machinePicker.js`.
- Gruppe E (calendar + settings): `js/views/calendar.js`, `css/calendar.css`, `js/components/daySheet.js`, `js/views/settings.js`, `css/settings.css`.
Jede Gruppe liefert den Abschlussbericht im DEV.md-Format (geänderte Dateien, neue Klassen, offene Punkte).

Phase 3 – Integration (ein Agent): `node tools/check.cjs`, Sichtprüfung aller Views in Hell und Dunkel (iPhone-Breite 375 und 320), Abnahmeliste 6.2, `sw.js`-Version prüfen, Commit „Redesign: Türkis/Limette-System, Hero-Kacheln, Essen-Foto mit Sprachnotiz".

### 6.2 Abnahme-Checkliste
Design-System
- [ ] Alle Variablen aus §1.1 in Hell UND Dunkel definiert; `grep -E "#[0-9a-fA-F]{3,8}" css/home.css css/food.css css/meal.css css/calendar.css css/settings.css css/weight.css` liefert 0 Treffer (nur `app.css` und `scan.css` dürfen Farbwerte enthalten; Ausnahme laut Orchestrator: die Gruppen-Paletten der getönten Dex-Karten in `css/dex.css`).
- [ ] Limette erscheint nur für trainiert/erledigt/erreicht/Rekord/Level; Türkis nur für Aktion/Fokus/Fortschritt; kein Rot in der gesamten App.
- [ ] Pro Screen höchstens ein Verlauf (nur Dex-Featured-Karte), Glow nur auf Heute/Dex/Essen/Kalender, keiner in Scan/Detail/Sheets.
- [ ] Kontrast: Text auf Negativ-Kachel ≥ 7:1, `.label` auf Karten ≥ 4.5:1, `--accent-text`/`--cta-text` in Hell ≥ 4.5:1 auf `--surface`.
- [ ] Display-Titel passen bei 320 px Breite einzeilig (HEUTE, DEX, ESSEN, KALENDER, PROFIL); kein Nutzertext in Versalien.
- [ ] Tab-Bar schwebt mit `--tabbar-inset`/`--tabbar-gap`, respektiert `safe-area-inset-bottom`, Inhalt endet nie hinter der Tab-Bar (`--content-pad-b`), `.float-cta` liegt über der Tab-Bar.
- [ ] Hell-Variante: jede View ohne weiße Flächen auf weißem Grund, Hero-Kacheln schwarz, Toast schwarz.
- [ ] `prefers-reduced-motion`: keine Transitionen, Puls statisch, Zahlen springen.
- [ ] VoiceOver: Tabs mit `aria-label`, Ring/Kacheln mit sprechenden Labels, Mikrofon mit `aria-pressed`, Auslöser „Foto aufnehmen".
Essen-Foto
- [ ] Auslöser → Ergebnis sichtbar ≤ 6 s (Gemini 2.5 Flash, 768 px Bild); Auslöser → gespeichert mit ≤ 3 Tipps.
- [ ] Sprachnotiz: Mikrofon → Sprechen → automatische Nachschätzung ohne weiteren Tipp; nach 4 s ohne Signal Textfeld fokussiert; Tastaturdiktat funktioniert im Textfeld.
- [ ] Kamera stoppt vor dem Diktat und läuft danach wieder (Scanner), Standbild bleibt sichtbar.
- [ ] Veraltete Antwort wird verworfen (Test: zwei schnelle Notizen hintereinander → nur die letzte Antwort erscheint).
- [ ] Bearbeitete Gramm überleben eine Nachschätzung (gleicher Name), Makros skalieren proportional, Portions-Chips skalieren alle Bestandteile.
- [ ] kcal-Plausibilität korrigiert Ausreißer (> 50 % Abweichung von 4P+4KH+9F).
- [ ] Ohne KI-Schlüssel / offline / Zeitüberschreitung: Sheet bleibt offen, „Selbst eintragen" und „+ Bestandteil" funktionieren, Thumb wird gespeichert.
- [ ] Gespeicherter Eintrag: ein `foodEntry` mit `items[]`, Summen = Summe der Bestandteile, `photoThumb` ≤ 12 KB, Tagessummen in Essen und Heute stimmen.
- [ ] Antippen eines KI-Eintrags öffnet das Meal-Sheet im Bearbeiten-Modus; Speichern aktualisiert, Löschen mit Rückgängig.
- [ ] Export/Import: Einträge mit `items` überleben die Rundreise; „Fotos einbeziehen" aus entfernt `photoThumb`.
- [ ] „Nur Notiz" ohne Foto liefert Schätzung; „Kein Essen erkannt" bietet neues Foto und manuelle Eingabe.
- [ ] Datenschutz: keine Bilder/Notizen/Schlüssel in der Konsole; Hinweistext in den Einstellungen erwähnt Sprachnotizen.
Technik
- [ ] `node tools/check.cjs` ohne Fehler; keine Konsolenfehler beim Durchklicken aller Routen inkl. `#/scan/essen/2026-12-24/lunch`.
- [ ] `sw.js` auf `gymdex-v3`, neue Dateien im SHELL, Standalone-PWA lädt nach Update die neuen Styles.
- [ ] Alte Daten (Einträge ohne `items`, Maschinen, Sätze, Gewichte) werden unverändert angezeigt.
- [ ] Theme-Umschalten System/Hell/Dunkel wechselt `theme-color` und alle Tokens ohne Neuladen.
