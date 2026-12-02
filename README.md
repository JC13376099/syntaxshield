# SyntaxShield

Ad and tracker blocker for Chrome, Edge, Opera and Firefox, with Safari to follow.
Manifest V3, declarativeNetRequest only, no telemetry. License: GPL-3.0-or-later, with an additional permission for app store
distribution (`COPYING.APPSTORE`, draft).
Repository: https://github.com/JC13376099/syntaxshield

[English](#english) · [Deutsch](#deutsch)

---

## English

### Prerequisites
- Node.js 22 or 26 LTS and npm (tested: 22.23, 26.13). Node 27 pre-releases break `web-ext run`.
- Optional:
  - Microsoft Edge, for local E2E tests on Windows;
  - Playwright Chromium, for E2E on Linux/CI;
  - Firefox 140+, for manual testing.

### Setup
```
npm ci
```

### Build
```
npm run compile                                         # filter lists -> rulesets/<target>/ + limit report
node tools/run.mjs tools/build.ts --target chromium --zip  # Chrome, Edge, Opera
node tools/run.mjs tools/build.ts --target firefox --zip
node tools/run.mjs tools/build.ts --target safari          # input for safari-web-extension-packager (Release 3)
```
- Output: `dist/<target>/` (unpacked) and `artifacts/syntaxshield-<target>-<version>.zip`.
- The compile step prints a report: total, converted and dropped filters (with reasons), regex count,
  and whether limits are respected. A hard limit breach fails the build.
- To refresh the filter lists: `npm run lists:fetch`. The download is data only. Afterwards run
  `npm run compile`, build `--target chromium` and `node tools/run.mjs tools/check-regex.ts --update`
  (records regexes Chromium rejects – 2 KB regex memory limit – so the compiler leaves them out), then compile again.

### Install unpacked
- **Chrome / Edge / Opera:** open `chrome://extensions` / `edge://extensions` / `opera://extensions`, turn on Developer mode, choose *Load unpacked*, select `dist/chromium`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose *Load Temporary Add-on…*, select `dist/firefox/manifest.json`.

### Use
- **Popup:**
  - on/off for the current site;
  - filter mode (Basic, Optimal, Complete);
  - blocked counter;
  - "Element ausblenden" (element picker);
  - Settings.
- **Modes:** Basic needs no site access. Optimal and Complete ask for access to the site (or all sites) and add element hiding, scriptlets and tracking-parameter removal.
- **Settings:** default mode, filter lists, **subscribed lists by https URL** (with list report and capacity display), own filters with syntax check, sites/exceptions, quick fixes (opt-in), JSON import/export, diagnostics.
- **Context menu:** "Element blockieren", "Element entfernen" (until reload), "Diese Website pausieren".

### Tests
```
npm run typecheck
npm test                      # unit tests (Vitest)
node tools/run.mjs tools/build.ts --target chromium-test
node tools/run.mjs tools/build.ts --target chromium
npm run test:e2e              # Playwright; Windows uses Edge (E2E_CHANNEL=msedge), CI uses Chromium
npm run lint:firefox          # web-ext lint (self-hosted mode while the beta update_url is set)
npm run test:firefox          # Firefox smoke test; set FIREFOX_BIN to firefox.exe
npm run bench                 # performance benchmark (needs dist/chromium-test)
node tools/run.mjs tools/realsites.ts   # 10 real websites, report in test-results/realsites/
```
`realsites.ts` options: `--only news,shop`, `--consent none` (default: reject consent banners), `--headful`
(visible window; ad-reinsertion services only fire in regular browsers),
`DEBUG_REALSITES=1` (step log with blocked URLs, page errors and counted ad slots).

`chromium-test` is an E2E-only build: it grants host access up front, adds a test filter list and
the Feedback permission. Never publish it.

### Store publishing
- Read `docs/store/listing.md` (texts DE/EN), `docs/permissions.md` (justifications),
  `docs/privacy.md` (privacy policy draft) and `docs/store/reviewer-notes.md` (source upload, reproducible build).
- Before each release:
  - repeat Phase 0 (`docs/policy-review.md`);
  - work through `docs/manual-checklist.md`.
- Publishing only after the maintainer approves each release and store.

### Documentation
- `docs/SPEC.md`: binding specification and amendments.
- `TASKS.md`: status, built/tested.
- `docs/architecture.md`.
- `docs/watcher.md`: platform watcher (M15) and early-warning tests.

---

## Deutsch

### Voraussetzungen
- Node.js 22 oder 26 LTS und npm (getestet: 22.23, 26.13). Node-27-Vorabversionen brechen `web-ext run`.
- Optional:
  - Microsoft Edge für lokale E2E-Tests unter Windows;
  - Playwright-Chromium für E2E unter Linux/CI;
  - Firefox 140+ für manuelle Tests.

### Einrichtung
```
npm ci
```

### Bauen
```
npm run compile                                         # Filterlisten -> rulesets/<ziel>/ + Limit-Bericht
node tools/run.mjs tools/build.ts --target chromium --zip  # Chrome, Edge, Opera
node tools/run.mjs tools/build.ts --target firefox --zip
node tools/run.mjs tools/build.ts --target safari          # Eingabe für safari-web-extension-packager (Release 3)
```
- Ergebnis: `dist/<ziel>/` (entpackt) und `artifacts/syntaxshield-<ziel>-<version>.zip`.
- Der Compile-Schritt gibt einen Bericht aus: Filter gesamt, konvertiert, verworfen (mit Grund), Anzahl der Regex-Regeln und ob die Limits eingehalten sind. Überschreitet ein hartes Limit, schlägt der Build fehl.
- Filterlisten aktualisieren: `npm run lists:fetch` (lädt nur Daten). Danach `npm run compile`, `--target chromium`
  bauen und `node tools/run.mjs tools/check-regex.ts --update` ausführen (erfasst Regexes, die Chromium wegen
  der 2-KB-Speichergrenze ablehnt, damit der Compiler sie weglässt), dann erneut kompilieren.

### Entpackt installieren
- **Chrome / Edge / Opera:** `chrome://extensions` / `edge://extensions` / `opera://extensions` öffnen, Entwicklermodus einschalten, *Entpackte Erweiterung laden* wählen, `dist/chromium` auswählen.
- **Firefox:** `about:debugging#/runtime/this-firefox` öffnen, *Temporäres Add-on laden…* wählen, `dist/firefox/manifest.json` auswählen.

### Benutzung
- **Popup:**
  - Ein/Aus für die aktuelle Website;
  - Filtermodus (Basis, Optimal, Komplett);
  - Zähler blockierter Anfragen;
  - „Element ausblenden“ (Element-Picker);
  - „Einstellungen“.
- **Modi:** „Basis“ braucht keinen Zugriff auf Websites. „Optimal“ und „Komplett“ fragen nach Zugriff auf die Website (oder auf alle Websites). Sie blenden zusätzlich Elemente aus, setzen Scriptlets ein und entfernen Tracking-Parameter.
- **Einstellungen:** Standardmodus, Filterlisten, **Listen-Abos per https-Adresse** (mit Listenbericht und Kapazitätsanzeige), eigene Filter mit Syntaxprüfung, Websites/Ausnahmen, Schnellkorrekturen (Opt-in), Import/Export als JSON, Diagnose.
- **Kontextmenü:** „Element blockieren“, „Element entfernen“ (bis zum Neuladen), „Diese Website pausieren“.

### Tests
```
npm run typecheck
npm test                      # Unit-Tests (Vitest)
node tools/run.mjs tools/build.ts --target chromium-test
node tools/run.mjs tools/build.ts --target chromium
npm run test:e2e              # Playwright; unter Windows mit Edge, im CI mit Chromium
npm run lint:firefox          # web-ext lint (Self-hosted-Modus, solange die Beta-update_url gesetzt ist)
npm run test:firefox          # Firefox-Schnelltest; FIREFOX_BIN auf firefox.exe setzen
npm run bench                 # performance benchmark (needs dist/chromium-test)
node tools/run.mjs tools/realsites.ts   # 10 echte Websites, Bericht in test-results/realsites/
```
Optionen für `realsites.ts`: `--only news,shop`, `--consent none` (Standard: Cookie-Banner ablehnen), `--headful`
(sichtbares Fenster; Dienste zur Werbe-Wiedereinblendung reagieren nur in normalen Browsern),
`DEBUG_REALSITES=1` (Protokoll mit blockierten Adressen, Seitenfehlern und gezählten Werbeflächen).

`chromium-test` ist ein reiner E2E-Build mit vorab erteiltem Website-Zugriff und einer Testliste.
Er darf nie veröffentlicht werden.

### Store-Veröffentlichung
- Unterlagen:
  - `docs/store/listing.md` (Texte DE/EN);
  - `docs/permissions.md` (Begründungen);
  - `docs/privacy.md` (Entwurf der Datenschutzerklärung);
  - `docs/store/reviewer-notes.md` (Quellcode-Upload, reproduzierbarer Build).
- Vor jedem Release:
  - Phase 0 wiederholen (`docs/policy-review.md`);
  - `docs/manual-checklist.md` abarbeiten.
- Veröffentlicht wird erst nach Freigabe je Release und Store.
