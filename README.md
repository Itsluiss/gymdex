# GymDex

Fitness-App fürs Handy (PWA): Maschine fotografieren → KI erkennt sie → Gewicht + Wiederholungen eintragen → fertig.
Dazu: Dex (Sammlung aller Maschinen mit Statistiken), Essen-Tracking mit Barcode-Scanner, Körpergewicht, Trainingskalender.
Alle Daten bleiben auf dem Gerät. Kein Konto, kein Server.

## Starten (am PC testen)

```powershell
node tools/serve.cjs 5180
```
Dann im Browser `http://localhost:5180` öffnen (Handy-Ansicht in den Entwickler-Werkzeugen wählen).

## Aufs iPhone bringen

Die App muss über **https** laufen (Kamera + Home-Bildschirm-Installation). Am einfachsten: GitHub Pages (kostenlos).

1. Ordner als Repository auf GitHub hochladen (öffentlich reicht, es liegt kein Schlüssel im Code).
2. Repository → Settings → Pages → Branch `main`, Ordner `/ (root)` → Speichern.
3. Link `https://<name>.github.io/<repo>/` am iPhone in Safari öffnen → Teilen → **Zum Home-Bildschirm**.
   Zuerst installieren, dann Daten/Key eingeben – Safari-Tab und installierte App haben getrennte Speicher (im Safari-Tab löscht iOS Daten nach 7 Safari-Nutzungstagen ohne Besuch); Export/Import überträgt alles außer dem KI-Key.
4. In der App: Heute → Zahnrad → **KI-Erkennung** → Gemini-Key einfügen (kostenlos unter https://aistudio.google.com/apikey).
   Ohne Key funktioniert alles, nur die Maschine wählst du dann selbst aus der Liste.

Nach jeder Änderung am Code: in `sw.js` die Zeile `const CACHE = 'gymdex-v1'` hochzählen (v2, v3 …), damit das Handy die neue Version lädt.

## Aufbau

```
index.html            App-Hülle + Tab-Leiste
js/app.js             Start, Views registrieren, Theme, Service Worker
js/core/              Daten (store), Logik (workout, nutrition, stats), UI-Bausteine (ui), KI (ai), Kamera, Barcode, Open Food Facts
js/views/             Heute · Scan · Dex · Maschinen-Detail · Essen · Kalender · Gewicht · Einstellungen
js/components/        Satz-Sheet, Maschinen-Wähler, Mengen-Sheet, Essen-Hinzufügen, Tag-Sheet, Gewichtseingabe
css/app.css           Design-System (hell/dunkel), css/<view>.css je Ansicht
SPEC.md / DEV.md      UX-Spezifikation / Code-Vertrag
tools/serve.cjs       Dev-Server · tools/check.cjs Syntax-Check · tools/test-core.mjs Logik-Tests
```

## Daten sichern

Einstellungen → Daten → **Exportieren (JSON)**. Die Datei enthält alles außer dem KI-Key (auf Wunsch mit Fotos) und lässt sich über **Importieren** wieder einspielen.
