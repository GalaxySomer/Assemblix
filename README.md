# Assemblix

Assemblix ist die Arduino-Werkstatt im HUB: AVR-Assembler für den Arduino Uno (ATmega328P) schreiben, auf einem virtuellen Arduino mit Steckbrett und Bauteilen simulieren und auf den echten Arduino laden. Gemacht für das Zusammenspiel mit [Skriva](https://github.com/GalaxySomer/Skriva) und [Codia](https://github.com/GalaxySomer/Codia).

## Was Assemblix kann

- **Editor**: AVR-Assembler mit der Syntax von Microchip Studio (`.include "m328pdef.inc"`, `.def`, `.equ`, `.org`, `.db`, Makros …), Farben, Vorschlägen mit Erklärung jedes Befehls, Erklärung beim Überfahren mit der Maus und Fehlerprüfung beim Tippen. Mehrere Dateien in Tabs, Haltepunkte per Klick oder F9.
- **Simulator mit Debugger**: Start/Weiter (F5), Pause (Umschalt+F5), Einzelschritt (F11), Prozedurschritt (F10), Rücksprung (Umschalt+F11), Tempo von Echtzeit bis Zeitlupe, Takt wählbar. Rechts in der Werkbank: Register und Flags (bearbeitbar, wahlweise in HEX, Binär oder Dezimal), I/O-Register und Pins, Speicher (SRAM, Flash, EEPROM), Disassembly und serielle Ausgabe/Eingabe.
- **Schaltung** (Feature): Arduino Uno mit Steckbrett, LEDs, RGB-LED, Widerständen, Tastern, Schaltern, Potis, 7-Segment-Anzeige und Summer. Das Programm läuft live daran, mit Strömen, Spannungen und Warnungen (z. B. fehlender Vorwiderstand). **✨ Aus dem Code** leitet die nötigen Bauteile aus dem Programm ab und baut sie fertig verkabelt auf dem Steckbrett auf. Die Schaltung liegt als `.schaltung`-Datei neben der `.asm`-Datei.
- **Echter Arduino** (Feature, nur im HUB ab 2.6.0):
  - **Scan**: findet den Arduino am USB, liest über den Bootloader den Chip aus und erkennt auf Wunsch die angeschlossenen Bauteile. Dafür lädt Assemblix ein kleines Prüfprogramm (`features/arduino/data/arduino_sonde.asm`), das **keinen Pin als Ausgang schaltet**, sondern nur die internen Pull-ups ein- und ausschaltet und misst. Während des Scans Taster drücken und Potis drehen. Das Ergebnis (Taster, Potis, vermutete LEDs) lässt sich anpassen und öffnet sich als fertige Schaltung mit einem passenden Programmgerüst.
  - **Hochladen** (Strg+U): übersetzt den aktiven Tab und lädt ihn mit avrdude hoch (Uno 115200 Baud, alte Nano-Bootloader 57600 werden beim Prüfen erkannt). Fehlermeldungen von avrdude werden erklärt.
  - **Serieller Monitor** mit wählbarer Baudrate.
- **Beispiele**: LED blinken, Timer-Interrupt, serielle Ausgabe, Taster, Lauflicht, Poti dimmt LED (PWM), Summer mit Taster und mehr.
- **Hell, Dunkel oder Automatisch**: im HUB unter **Assemblix → Einstellungen**, ohne HUB im Menü ⋯.

## Zusammenspiel mit Skriva und Codia

- **Skriva**: Assembler-Blöcke schreibt man weiter in der Mitschrift. **◉ Simulation** öffnet dort ein kleines Fenster mit dem virtuellen Arduino und den Bauteilen des Blocks (fehlen sie, werden sie aus dem Code abgeleitet). **◈ Assemblix** öffnet den Block hier mit Schaltung und Haltepunkten, **⚡ Auf Arduino** öffnet ihn und startet das Hochladen. Code, Schaltung und Haltepunkte gehen live in beide Richtungen.
- **Codia**: `.asm`-Dateien lassen sich in Codia schreiben (Feature „Assembler für den Arduino“). F5 öffnet die Datei hier, Änderungen gehen live in beide Richtungen. Assemblix benutzt wie Codia den Mitschriften-Ordner von Skriva, solange man keinen eigenen Ordner wählt.

## Installieren

Über den [HUB](https://github.com/GalaxySomer/Mitschriften_HUB) ab Version 2.6.0: Assemblix erscheint unter **Alle Apps**.

## Aufbau

Gleicher Aufbau wie Skriva, Diaplot und Codia, damit der HUB Assemblix installieren und aktualisieren kann:

```
app/
  index.template.html         Grundgerüst der Oberfläche
  features.json               Features mit Namen und Beschreibung (von Hand gepflegt)
  manifest.json               Version, Features und Dateien mit SHA-256 (von tools/build.js erzeugt)
  core/js/050-codemirror.js   CodeMirror 6 (gleiches Bundle wie Codia, gebaut in Codia unter tools/codemirror)
  core/js/060-avr8js.min.js   avr8js (CPU, Ports, Timer, USART, ADC des ATmega328P)
  core/js/360-assembler.js    Assembler (gleiche Datei wie in Skriva und Codia)
  core/js/365-avr-sprache.js  Farben, Vorschläge, Erklärungen für CodeMirror (gleiche Datei wie in Codia)
  core/js/370–390             Simulator, Beispiele, Bericht
  core/js/4xx–9xx             Ausgabe und Werkbank, Verbindung zu Skriva/Codia, Debugger, App, Befehle, Start
  features/schaltung/         Bauteile und Elektrik (410, gleiche Datei wie in Skriva), Ableiten und Aufbauen (415, auch in Skriva), Schaltungs-Editor (520)
  features/arduino/           Scan, Hochladen, serieller Monitor (700), Prüfprogramm (data/arduino_sonde.asm), avrdude (tools)
tools/build.js                erzeugt app/manifest.json und dist/assemblix.html
```

### Neue Version veröffentlichen

```
node tools/build.js            # Manifest aktualisieren: geänderte Features bekommen automatisch eine neue Version
git add -A && git commit && git push
```

### Schnittstelle zum HUB

Assemblix benutzt `window.hubArduino` (Anschlüsse, avrdude, serielle Verbindung), `window.hubFs` (Ordner), `window.hubLink` (Skriva, Codia) und `window.hubApp` (Einstellungen) aus dem HUB, siehe README des HUB.
