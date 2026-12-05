# Stonefall

Ein Klassiker im neuen Gewand – eine moderne Boulder-Dash-Hommage im Browser.

## Spielen

Starte einen lokalen Webserver im Projektverzeichnis und öffne die Adresse im Browser:

```bash
python3 -m http.server 8000
# dann: http://localhost:8000
```

(Das Spiel läuft auch direkt per `index.html`, solange der Browser lokale Dateien lesen darf.)

## Steuerung

- **Desktop:** Pfeiltasten oder WASD, `P`/`Esc` = Pause, `M` = Musik an/aus, `Enter` = Start
- **Mobil:** D-Pad unten links oder Swipe-Gesten auf dem Spielfeld

## Spielziel

Sammle in jedem der **28 Level** genug Diamanten, bevor die Zeit abläuft, und erreiche
den Ausgang. Fallende Felsen meiden oder schieben, Schmetterlinge zu Diamanten machen,
Feuerfliegen sprengen Mauern frei, die Amöbe einkesseln und die magische Wand nutzen.

## Technik

- Reine HTML5/Canvas + Vanilla JS, keine Build-Schritte, keine externen Assets
- Physik-Engine in `js/engine.js` (läuft auch headless in Node für Tests)
- Grafiken & Animationen prozedural per Canvas, Partikel, Lichtschein, Screen-Shake
- Musik & Soundeffekte prozedural via WebAudio
- Fortschritt, Highscore und Einstellungen in `localStorage`

## Tests

```bash
node tests/validate-levels.js   # Level-Validierung (Dimensionen, Erreichbarkeit, Balance)
node tests/sim-test.js          # Physiktests + Headless-Simulation aller Level
node tests/bot-test.js          # Bot spielt Level automatisch durch
```
