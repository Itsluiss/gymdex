# GymDex

Fitness-App fürs Handy (PWA): Maschine fotografieren → KI erkennt sie → Gewicht + Wiederholungen eintragen → fertig.
Dazu: Dex (Sammlung aller Maschinen mit Statistiken), Essen-Tracking (Mahlzeitfoto mit KI-Schätzung, optional mit Sprachnotiz, dazu Barcode-Scanner, Suche über Open Food Facts, Schnell-Eintrag und Zuletzt-Chips), Körpergewicht, Trainingskalender.
Alle Daten bleiben auf dem Gerät. Kein Konto, kein Server.

## Starten (am PC testen)

```powershell
node tools/serve.cjs 5180
```
Dann im Browser `http://localhost:5180` öffnen (Handy-Ansicht in den Entwickler-Werkzeugen wählen).

## Aufs iPhone bringen

**Online-Version:** https://itsluiss.github.io/gymdex/ (GitHub Pages aus dem Repository `Itsluiss/gymdex`, Branch `main`). Am iPhone in Safari öffnen → Teilen → **Zum Home-Bildschirm**.

Die App muss über **https** laufen (Kamera + Home-Bildschirm-Installation). So ist sie eingerichtet (GitHub Pages, kostenlos):

1. Ordner als Repository auf GitHub hochladen (öffentlich reicht, es liegt kein Schlüssel im Code).
2. Repository → Settings → Pages → Branch `main`, Ordner `/ (root)` → Speichern.
3. Link `https://<name>.github.io/<repo>/` am iPhone in Safari öffnen → Teilen → **Zum Home-Bildschirm**.
   Zuerst installieren, dann Daten/Key eingeben – Safari-Tab und installierte App haben getrennte Speicher (im Safari-Tab löscht iOS Daten nach 7 Safari-Nutzungstagen ohne Besuch); Export/Import überträgt alles außer den KI-Keys.
4. In der App: Heute → Profil (Personen-Symbol oben rechts, derselbe Knopf auf Essen) → **KI-Erkennung** → Anbieter „Gemini (gratis)“ oder „Claude“ wählen → Key einfügen („Einfügen“). Den Gemini-Key gibt es kostenlos unter https://aistudio.google.com/apikey, den Claude-Key unter https://platform.claude.com.
   Ohne Key funktioniert alles, nur wählst du Maschinen dann selbst aus der Liste und trägst Mahlzeiten von Hand ein.

Bei jeder Veröffentlichung: in `sw.js` die Zeile `const CACHE = 'gymdex-v10'` hochzählen (v11, v12 …), damit das Handy die neue Version lädt – zusammen mit `VERSION` in `js/core/constants.js` und `"version"` in `package.json` (beide gleich, derzeit 1.1.0). Neue Dateien zusätzlich in `SHELL` in `sw.js` eintragen. Danach `git push` – GitHub Pages veröffentlicht den neuen Stand nach etwa einer Minute.

## Aufbau

```
index.html            App-Hülle (leere #view, #tabbar und #layer – die Tab-Leiste baut app.js)
js/app.js             Start, Views registrieren, Tab-Leiste bauen, Pausen-Pille einhängen, Theme, Service Worker
js/core/              Daten (store), Logik (workout, nutrition, stats), Auswertungen (insights), UI-Bausteine (ui), Hash-Routen + Zurück-Herkunft (router), KI (ai), Sprachnotiz (speech), Kamera, Barcode, Open Food Facts, Bilder (img), format/dates/constants
js/views/             Heute · Scan · Dex · Maschinen-Detail · Essen · Kalender · Gewicht · Einstellungen
js/components/        Satz-Sheet, Satz-Rückmeldung (setFeedback.js), Pausen-Pille (restTimer.js), Maschinen-Wähler, Mengen-Sheet, Mahlzeit-Sheet (mealSheet.js), Essen-Hinzufügen, Tag-Sheet, Gewichtseingabe
css/app.css           Design-System (hell/dunkel), css/<view>.css je Ansicht, css/meal.css Mahlzeit-Sheet
SPEC.md / DEV.md      UX-Spezifikation / Code-Vertrag
docs/                 redesign-spec.md + redesign-twist.md: historische Design-Dokumente („Redesign §…“ / „Twist §…“) – bei Abweichungen gelten Code, DEV.md und SPEC.md
tools/serve.cjs       Dev-Server · tools/check.cjs Syntax-Check · tools/test-core.mjs Logik-Tests
```

## Daten sichern

Profil (Personen-Symbol auf Heute) → Daten → **Exportieren** („Backup als Datei sichern“). Die Datei `gymdex-JJJJ-MM-TT.json` enthält alles außer den KI-Keys (weder Gemini noch Claude); der Schalter „Fotos einbeziehen“ ist standardmäßig an – ohne ihn fehlen Maschinenfotos und Mahlzeit-Vorschaubilder. Wieder einspielen über **Importieren** („Aus einer Backup-Datei“) → „Zusammenführen“ oder „Ersetzen“.
