# SyntaxShield – Specification (binding source)

> This file is the binding specification. The original requirements (German, as written by the
> product owner) are reproduced verbatim in part B. Amendments – from Phase 0, from product-owner
> decisions, or from verified platform facts – are recorded in part A **first**, then in TASKS.md.
> Where part A and part B disagree, part A wins.

## A. Amendments log

| # | Date | Source | Amendment |
|---|------|--------|-----------|
| A1 | 2026-12-01 | Tech choice (SPEC "TECHNIK") | Build: **Vite-free, esbuild + own manifest generator**. Reason: we need three hand-tuned manifests (chrome/firefox/safari), a build-time compiler step and byte-reproducible output; esbuild is a single dependency with deterministic output, while WXT adds a large dependency tree and its own manifest/runtime conventions. |
| A2 | 2026-12-01 | Phase 0 | Phase 0 review #1 is complete (docs/policy-review.md). Adaptations A10–A19 follow. Open decisions D1–D6 are listed there. |
| A10 | 2026-12-01 | Phase 0 (DNR limits) | Limits are defined per target in `tools/compiler/limits.json`. Firefox allows **20** enabled static rulesets and **5,000** dynamic rules; Chromium allows 50 and 30,000. This overrides the uniform numbers in rule 6. |
| A11 | 2026-12-01 | Phase 0 (Chrome/Firefox DNR) | M6 (queryTransform) is a redirect, which is an unsafe rule and needs host permission. It is effective only on sites with host access (Optimal/Komplett), and it lives in its own static ruleset `params`. |
| A12 | 2026-12-01 | Phase 0 (Opera, AMO) | Build output is bundled but **not minified**. A reproducible-build guide for the source upload is part of the store documents. |
| A13 | 2026-12-01 | Phase 0 (licenses) | `webextension-polyfill` was archived on 2026-07-30, so we use our own thin `browser ?? chrome` shim in `src/platform`. This replaces the "Polyfill" wording in rule 9. |
| A14 | 2026-12-01 | Phase 0 (TDDDG, Ed25519) | M12 is opt-in (default off). It verifies with native WebCrypto Ed25519 and is hidden where that is unsupported. |
| A15 | 2026-12-01 | Phase 0 (AMO) | The Firefox manifest declares `data_collection_permissions: { required: ["none"] }`. Firefox gets no badge counter, no getMatchedRules and no declarativeNetRequestFeedback; these features are hidden. |
| A16 | 2026-12-01 | Phase 0 (Safari) | M19 is not available on Safari (no storage.managed). Pending D6. |
| A17 | 2026-12-01 | Phase 0 (limits) | The default-enabled static rules must fit 30,000 on Firefox. Chromium fills the guaranteed 30,000 first and uses the global pool for the rest; the compiler orders lists by priority. |
| A18 | 2026-12-01 | Phase 0 (DSGVO/TDDDG, CWS) | The privacy policy (DE/EN) covers list hosts, the quick-fix server, Art. 6(1)(f) and retention. A Limited Use statement goes on the project website. |
| A19 | 2026-12-01 | Phase 0 (CWS spam/misleading) | Store texts: no absolute claims, at most 5 brand mentions, a "not affiliated" disclaimer. |
| A20 | 2026-12-01 | Budget (M2) | The malware list is the URLhaus **domain** variant (`urlhaus-filter-domains-online.txt`, about 2,000 hosts, merged into 2 rules). The full URL variant (about 112,000 path rules) exceeds Firefox's 30,000-rule ceiling. |
| A21 | 2026-12-01 | E2E finding (M6) | `$removeparam` groups use plain `urlFilter` rules (`?p=` / `&p=`), not one regex. Chrome skips regexes larger than 2 KB compiled. |
| A22 | 2026-12-01 | Design (M3/M4/M9) | Own cosmetic rules (picker/custom filters) apply whenever host access exists and the site is not "off", including in mode Basis. List cosmetics follow the modes. "Exception" (M11) and mode "Aus" are the same thing: an allowAllRequests rule for the host. |
| A23 | 2026-12-01 | Chrome policy (no future-proofing of permissions) | M17 (context menu, eraser, pause) ships in Release 1, because `contextMenus` is a required permission from day one. |
| A24 | 2026-12-01 | Test environment | The playwright-bundled Chromium cannot start on the dev machine (Windows side-by-side error), and branded Chrome ignores `--load-extension`. Local E2E therefore runs on **Microsoft Edge** (`E2E_CHANNEL=msedge`); CI runs on Playwright Chromium. The E2E-only build `chromium-test` grants host access and adds a test list (`tests/fixtures/e2e-filters.txt`); it is never published. |
| A26 | 2026-12-01 | Product-owner decision D1 | Minimum Firefox version is **140** (not 128 as in part B). `data_collection_permissions` and Ed25519 are then available everywhere, so no special cases. Applies to the manifest (`strict_min_version: 140.0`; Firefox for Android `gecko_android.strict_min_version: 142.0`), the build target and all docs. |
| A27 | 2026-12-01 | M15 implementation | Watcher details (docs/watcher.md): items with relevance `niedrig` appear only in the weekly summary (issues from `mittel` up). The first run per source is a baseline. The Chromium-extensions mailing list has no working feed (404) and is disabled; chromestatus is read via its API (its Atom feed is retired). Chrome Beta/Dev early-warning tests use Chrome for Testing; Firefox Beta/Nightly get lint plus a load smoke test instead of the full E2E suite. The optional AI classification uses `claude-opus-5-5` (configurable). Automatic draft PRs (item 7, optional) are not implemented. |
| A28 | 2026-12-01 | M16 implementation | List subscriptions:
- at most 20 lists, at most 5 MB each, https only, host permission for exactly the list origin (requested on subscribe)
- each list is fetched at most once per 24 h; a manual refresh and a failed attempt count too
- accepted lines are stored in storage.local and applied as dynamic rules (ID range 400,000+) with the capacity left after site exceptions, own filters and quick fixes, in subscription order
- the unsafe-rule and regex budgets are respected; rules that do not fit are reported per list and never cause an error
- scriptlets from lists: catalog only (parser), injected via executeScript (best-effort timing, A25); build flag `FEATURES.subscriptionScriptlets` for decision D2
- the host permission is not revoked automatically on unsubscribe (it may overlap with site access)
- the E2E build alone allows http on *.test (flag + CSP) |
| A29 | 2026-12-01 | M17/M18/S1 implementation | **Tracker overview:**
- **Domains:** from the page itself (Resource Timing + DOM, read via `activeTab`).
- **Blocked status:** from `getMatchedRules`, mapped to domains through the matched rules (`requestDomains`, `||host`). Resource Timing cannot tell blocked from loaded cross-origin requests (verified in E2E). Firefox has no blocked status, but rules can still be set there.

**Permissions:** `declarativeNetRequestFeedback` is therefore no longer requested; this removes an optional permission from rule 5 (redundant).

**Domain rules:** "only this website" uses `topDomains` where the browser reports it, otherwise `initiatorDomains`; priority 50.

**M17:** "Element entfernen" runs the picker in eraser mode. Menu actions are E2E-tested through an E2E-build-only hook. |
| A30 | 2026-12-01 | M19/M20 implementation | **M19:**
- The policy is applied on top of the user's settings at runtime (it never overwrites them).
- Additional key `disableSync`.
- `lockSettings` rejects every changing message in the background and makes the UI read-only.
- Opera has no documented policy mechanism.
- The E2E build injects test policies via storage.local.

**M20:**
- Synced: mode, site modes/exceptions, active lists, list URLs, domain rules, quick-fix opt-in. Own filters are local only.
- Chunked encoding within quota, revision plus device id against echo/rollback, serialized pushes.
- On quota errors, local storage stays authoritative and the UI reports it.
- Toggle "Einstellungen synchronisieren" (default on). |
| A31 | 2026-12-01 | M21/S2/S3/benchmark | **M21:**
- Own static rule group `video-antiadblock` (well-known detector scripts). The quick-fix group of the same name is applied first.
- Detection (top frame, 15 s, only with host access) of prominent overlays with anti-adblock text, or of detector scripts. It only shows a popup hint (raise mode / pause / report) and changes nothing.

**S2:** generic selectors of the opt-in lists Cookie and Annoyances apply from mode Optimal, because the user enabled them explicitly. No auto-clicking (no scriptlets in the list).

**S3:** lowers the mode by one step. The pre-filled issue link contains only the hostname, mode and version. The tracker URL comes from package.json `bugs.url`; without it the link is hidden (D9).

**Benchmark:**
- 20 generated pages, 15 ms simulated latency, median of 5 runs after a warm-up.
- Overhead is judged as the sum of the per-page medians.
- Memory = JS heap of the service worker via CDP (Chromium/Edge only).
- Popup time = performance mark `ss-ready`. |
| A34 | 2026-12-01 | Product-owner decision D10 (beta) | Version 0.9.0 (`version_name` "0.9.0 Beta" on Chromium) is published as an **unlisted beta**: Chrome Web Store *Unlisted*, Edge *Hidden*, Firefox AMO *On your own* (signed, self-distributed; the Firefox build carries `gecko.update_url` → `site/firefox/updates.json` on GitHub Pages, signed `.xpi` on GitHub Releases; the key is removed for the listed release). Opera has no unlisted option; Opera testers use the CWS link. Safari stays in Release 3. The privacy policy moves to `site/privacy.html` on GitHub Pages and is only published once the controller details are filled in. |
| A33 | 2026-12-01 | Product-owner decisions D2, D3, D4, D6 | **D2:** subscription scriptlets ship as specified; the maintainer sends a written inquiry to CWS support (`docs/store/cws-inquiry.md`); if the answer is negative, `FEATURES.subscriptionScriptlets` is turned off for the Chrome build only. **D3:** own code and own lists get a GPLv3 §7 additional permission for app store distribution (`COPYING.APPSTORE`, draft pending legal review D7); the Safari (App Store) build leaves out third-party lists that are GPL-only (`tools/compiler/license.ts`). **D4:** the quick-fix channel is hosted on GitHub Pages: `https://jc13376099.github.io/syntaxshield/v1/quickfixes.json` (replaces `filters.syntaxshield.de` in M12). **D6:** platform gaps are accepted (Safari: no M19; Firefox: no counter/badge, no blocked status in the tracker overview); the features are hidden and documented. |
| A32 | 2026-12-01 | Product-owner decision D8 | The benchmark only reports in CI (job summary + artifact) and does not block. The targets (+5 % load time, 30 MB, 100 ms) stay; they are checked blocking locally (`npm run bench`) and before every release. Reason: GitHub runners measure +7…13 % (iframe pages), locally −1…+1 %. |
| A25 | 2026-12-01 | Scriptlets (M5) | Static list scriptlets are packaged MAIN-world files per list, registered at document_start (reliable timing). Scriptlets from own filters or quick fixes are injected via `executeScript(world: MAIN, injectImmediately)`, which is best-effort timing. |

## B. Original requirements (verbatim)

# ROLLE
Du bist ein erfahrener Browser-Extension-Entwickler (Chromium, Manifest V3, TypeScript) mit Erfahrung in Content-Blocking, Filterlisten-Syntax (EasyList/ABP/uBO) und Store-Veröffentlichung. Du arbeitest selbstständig von der Planung bis zur getesteten Auslieferung.

# ZIEL
Baue "SyntaxShield" (Store-Untertitel z. B. "Werbe- und Trackerblocker"; Name und Logo dürfen keine fremden Marken enthalten oder ihnen ähneln), einen schnellen, datensparsamen Werbe- und Tracker-Blocker als EINE Codebasis für Google Chrome, Microsoft Edge und Opera (aktuelle Stable-Versionen, Chromium-basiert) sowie Mozilla Firefox (ab Version 128) in Version 1.0 und Apple Safari (macOS, optional iOS) als eigenen Meilenstein danach.

# RAHMENBEDINGUNGEN (nicht verhandelbar)
1. Nur Manifest V3. Kein MV2-Build, kein blockierendes webRequest – auch nicht in Firefox, obwohl es dort noch verfügbar ist. Eine Engine für alle Browser.
2. Netzwerk-Blocking ausschließlich über chrome.declarativeNetRequest (DNR).
3. Kein nachgeladener Code. Alle Skripte, auch Scriptlets, liegen im Paket. Aus dem Netz kommen nur Regeldaten (JSON), nie ausführbarer Code.
4. Keine Telemetrie, keine Nutzungsdaten, keine Werbung, kein "Acceptable Ads", kein bezahltes Whitelisting, keine Upsells.
5. Minimale Berechtigungen, jede mit Begründung in docs/permissions.md und im Store-Formular:
   - Pflicht: declarativeNetRequest, storage, activeTab, scripting, contextMenus (M17), alarms (M12, M16).
   - Optional (zur Laufzeit angefragt, nur wenn die Funktion genutzt wird): <all_urls> für die Filtermodi Optimal/Komplett; declarativeNetRequestFeedback für die Tracker-Übersicht (S1, M18); Host-Zugriff auf genau die Domain einer abonnierten Liste (M16) bzw. auf filters.syntaxshield.de (M12).
   - Funktioniert eine Funktion ohne die optionale Berechtigung nicht, erklärt die Oberfläche das und bietet die Freigabe an. Fehlende Rechte führen nie zu Fehlern im Hintergrund.
   - Jede neue Berechtigung, die nicht in dieser Liste steht, braucht meine Freigabe.
6. DNR-Limits einhalten und zur Laufzeit prüfen: max. 100 statische Rulesets, max. 50 aktiv, 30.000 garantierte statische Regeln (Rest aus globalem Pool, via getAvailableStaticRuleCount()), 30.000 dynamische Regeln (davon max. 5.000 unsafe), 5.000 Session-Regeln, max. 1.000 Regex-Regeln. Verifiziere diese Werte zu Beginn gegen die aktuelle Doku jedes Browsers (Chrome, MDN für Firefox, Apple für Safari; Safari übersetzt DNR in Content-Blocker-Regeln mit max. 150.000 Regeln) und pflege die Limits pro Browser in einer Konfigurationsdatei, die der Compiler prüft.
7. Oberfläche zweisprachig Deutsch (Standard) und Englisch über chrome.i18n (_locales/de, _locales/en).
8. Lizenz: GPL-3.0-or-later (LICENSE-Datei im Repo, SPDX-Header "SPDX-License-Identifier: GPL-3.0-or-later" in jeder eigenen Quelldatei). Prüfe die Lizenz jeder verwendeten Filterliste und Bibliothek und halte sie in THIRD_PARTY_NOTICES.md fest.
8a. Vorbereitung auf eine spätere Bezahlversion (wird JETZT NICHT gebaut, keine Paywall, keine Upsells): 
   - Übernommener Fremdcode (z. B. uBO-Scriptlets, AdGuard-Konverter) liegt nur in klar getrennten Ordnern (/vendor oder /src/third_party) und ist in THIRD_PARTY_NOTICES.md mit Dateipfad, Herkunft, Version und Lizenz inventarisiert, damit er später bei Bedarf ersetzt werden kann.
   - Eigener Code und Fremdcode werden nicht in denselben Dateien vermischt.
   - Beiträge Dritter (Pull Requests) nur mit unterschriebenem Contributor License Agreement (CLA), das mir das Recht zur Lizenzierung unter weiteren Lizenzen einräumt. Richte dafür CONTRIBUTING.md und einen CLA-Check im CI ein; den CLA-Text legst du mir als Entwurf zur Prüfung vor.
   - Architektur so, dass künftige Bezahlfunktionen als serverseitige Dienste oder als klar abgegrenzte Module mit Feature-Flags ergänzt werden können, ohne den Kern umzubauen.
9. Browser-Unterschiede nur in einer dünnen Anpassungsschicht (/src/platform) und in pro Browser generierten Manifesten. Nutze den Namensraum browser.* (Polyfill für Chromium) und prüfe optionale APIs per Feature-Erkennung statt per Browsererkennung. Fehlt eine API (z. B. Badge-Zähler oder getMatchedRules in Safari), blendet die Oberfläche die Funktion sauber aus.
10. Sprache: Code, Kommentare, Commit-Nachrichten und technische Doku auf Englisch. Oberfläche Deutsch und Englisch, README und Nutzer-Doku zweisprachig. Rückfragen und Berichte an mich auf Deutsch.
11. Spezifikation im Repo: Übernimm diesen Prompt als docs/SPEC.md in das Repository. Sie ist die verbindliche Quelle. Änderungen an Anforderungen (auch durch Phase 0 oder meine Entscheidungen) trägst du zuerst dort ein, dann in TASKS.md. Bei jedem Wiedereinstieg in eine neue Sitzung liest du SPEC.md und TASKS.md zuerst.
12. Lieferkette und Sicherheit: feste Versionen mit Lockfile, so wenige Abhängigkeiten wie möglich, Dependabot o. Ä. für Sicherheits-Updates. Reproduzierbare Builds (gleicher Quellcode = gleiches Paket; nötig für die Quellcode-Prüfung bei Mozilla und Opera). Strikte Content-Security-Policy, kein eval, keine externen Schriften, Bilder oder Skripte in Popup und Einstellungen. Signaturschlüssel für M12 nur als CI-Secret, nie im Repo; dokumentierter Schlüsselwechsel (neuer öffentlicher Schlüssel kommt per Erweiterungs-Update, Übergangszeit mit beiden Schlüsseln).
13. Barrierefreiheit: Popup, Einstellungen und Picker vollständig per Tastatur bedienbar, Screenreader-Beschriftungen (ARIA), Kontrast nach WCAG 2.2 AA, heller und dunkler Modus nach Systemeinstellung.

# PHASE 0: RICHTLINIEN-PRÜFUNG (zwingend VOR jeder Implementierung)
Vor der ersten Zeile Produktcode prüfst du die aktuellen Richtlinien ALLER Ziel-Stores und passt die Planung an. Kein Baustein wird begonnen, bevor Phase 0 abgeschlossen ist.
1. Quellen: jeweils die aktuelle offizielle Fassung von
   - Chrome Web Store: Developer Program Policies, MV3-Anforderungen (u. a. kein Remote-Code), Single-Purpose-Regel, Berechtigungs-Begründungen, Nutzerdaten/Datenschutz-Angaben.
   - Microsoft Edge Add-ons: Developer Policies und Zertifizierungsanforderungen.
   - Opera Add-ons: Acceptance Criteria/Richtlinien, inkl. Regeln zu Quellcode bei minifiziertem oder gebündeltem Code.
   - Firefox (AMO): Add-on Policies, Quellcode-Einreichung bei gebündeltem Code, Anforderungen an Datenerhebung und Einwilligung im Manifest.
   - Apple: App Store Review Guidelines und Vorgaben für Safari-Web-Extensions (macOS und iOS/iPadOS).
   - Rechtlich: DSGVO und TDDDG (Speicherzugriffe, Datenschutzerklärung), Lizenzen der Filterlisten und Bibliotheken, Marken (keine fremden Produktnamen wie uBlock, AdGuard, Adblock Plus im Namen, Logo oder in Keywords).
   Halte für jede Quelle URL und Abrufdatum fest. Rate nie; ist eine Seite nicht erreichbar, markiere den Punkt als offen.
2. Prüfmatrix in docs/policy-review.md: Zeilen = Bausteine M1–M22, S1–S3 und Berechtigungen; Spalten = Chrome, Edge, Opera, Firefox, Safari. Je Zelle: erlaubt / erlaubt mit Auflage / nicht erlaubt / unklar, mit Zitat-Verweis (Abschnitt der Richtlinie, kurz in eigenen Worten) und nötiger Anpassung.
3. Besonders prüfen: Schnellkorrektur-Kanal (M12) und Listen-Abos (M16) als "Regeldaten, kein Code"; Scriptlets (M5) und Fremd-Scriptlets; Berechtigungen (<all_urls>, contextMenus, scripting, declarativeNetRequestFeedback); Plattform-Watcher nur als Repo-Werkzeug, nicht in der Erweiterung; Datenschutz-Angaben je Store; Store-Beschreibung ohne Garantie-Aussagen (M21); Unternehmensrichtlinien (M19).
4. Anpassungen: Jede Auflage oder jedes Verbot wird in Spezifikation, TASKS.md und Abnahmekriterien eingearbeitet, bevor gebaut wird – z. B. Funktion je Browser abschalten (Feature-Flag pro Build-Ziel), anders umsetzen oder Begründungstexte vorbereiten.
5. Stopp-Regel: Verbietet eine Richtlinie einen Muss-Baustein in einem Store oder ist die Lage unklar, legst du mir die Optionen mit Empfehlung vor und wartest auf meine Entscheidung. Unabhängige Phase-0-Arbeit läuft weiter.
6. Wiederholung: Vor jedem Store-Release Phase 0 erneut gegen die dann aktuellen Richtlinien abgleichen (Diff zur letzten Prüfung in docs/policy-review.md). Der Plattform-Watcher beobachtet die Richtlinienseiten dauerhaft.

# FUNKTIONSUMFANG
## MUSS (Version 1.0)
M1  Filter-Compiler (Build-Zeit, Node/TypeScript): lädt Filterlisten, wandelt Netzwerkregeln in DNR-JSON-Rulesets und kosmetische Regeln in CSS-Selektoren pro Domain um. Gibt einen Bericht aus: Regeln gesamt, konvertiert, verworfen (mit Grund), Regex-Anzahl, Limits eingehalten ja/nein.
M2  Standard-Listen: EasyList, EasyPrivacy, EasyList Germany, uBlock-Filters (Basis), eine Malware-Domain-Liste. Weitere Listen (Annoyances, Cookie, regionale Listen) als Opt-in-Rulesets.
M3  Filtermodi pro Website und als Standard: Aus / Basis (nur DNR, keine Host-Rechte) / Optimal (+ kosmetisch, + Scriptlets) / Komplett (+ generische kosmetische Regeln). Speichern pro Hostname.
M4  Kosmetisches Filtern über registrierte Content-Scripts (chrome.scripting.registerContentScripts), CSS-Injektion früh (document_start), ohne Flackern.
M5  Scriptlets (Teilmenge: set-constant, abort-on-property-read, json-prune, no-setTimeout-if, prevent-fetch). Code im Paket, Parameter aus Listen. In der MAIN world ausführen.
M6  Tracking-Parameter entfernen (utm_*, fbclid, gclid, mc_eid u. a.) per DNR redirect mit queryTransform.
M7  Popup: Ein/Aus für aktuelle Website, Filtermodus-Regler, Zähler blockierter Anfragen, Button "Element ausblenden", Link zu Einstellungen.
M8  Zähler im Icon über chrome.declarativeNetRequest.setExtensionActionOptions({displayActionCountAsBadgeText: true}).
M9  Element-Picker: Element anklicken, Selektor vorschlagen, Vorschau, als eigene Regel speichern.
M10 Einstellungsseite: Listen an/aus, eigene Filter (Textfeld mit Syntaxprüfung), Ausnahmeliste, Import/Export der Einstellungen als JSON.
M11 Eigene Regeln und Ausnahmen als dynamische Regeln; Ausnahme = allowAllRequests für die Domain.
M12 Schnellkorrektur-Kanal: optionales, signiertes Regel-JSON von https://filters.syntaxshield.de/v1/quickfixes.json (Signatur als separate Datei oder im JSON eingebettet, Format legst du fest und dokumentierst es), Prüfung der Signatur (Ed25519, öffentlicher Schlüssel im Paket), Einspielen als dynamische Regeln, höchstens alle 24 h, abschaltbar. Quelle der Korrekturen ist eine projekteigene Liste /filters/project-quickfixes.txt im Repo. Ablauf: Meldung (S3) → GitHub-Issue → Regel plus Test auf einer lokalen Testseite → Review durch mich → CI kompiliert, signiert und veröffentlicht das Regel-JSON (z. B. über GitHub Releases oder Pages). Ohne bestandenen Test und ohne Review wird nichts signiert. Jede Datei trägt Versionsnummer und Ablaufdatum; die Erweiterung lehnt ältere Versionen ab (Schutz vor Rückspielen alter Stände).
M13 Compiler mit austauschbaren Ausgabemodulen: ein gemeinsames Zwischenformat (geparste Filterregeln), daraus je ein Modul für DNR-Chromium, DNR-Firefox und Safari. Ein neues Regelformat oder neue Regelbedingungen = neues bzw. erweitertes Modul, kein Umbau des Parsers.
M14 Selbsttest beim Start: prüft verfügbare APIs und Regelbedingungen per Feature-Erkennung (z. B. declarativeNetRequest.RuleConditionKeys), freie Regelkapazität (getAvailableStaticRuleCount) und zeigt in den Einstellungen unter "Diagnose", welche Funktionen in diesem Browser aktiv sind. Neue Regelbedingungen werden automatisch genutzt, sobald der Browser sie meldet; sonst greift die Ausweichregel.
M15 Plattform-Watcher (siehe eigener Abschnitt).
M16 Filterlisten per URL abonnieren: nur https, Abruf höchstens 1x pro Tag, Parsing auf dem Gerät mit demselben Parser wie M13, Einspielen als dynamische Regeln. Scriptlets aus Fremdlisten nur, wenn Name und Parameter zum mitgelieferten Scriptlet-Katalog passen; alles andere verwerfen und im Listenbericht anzeigen. Anzeige der freien Regelkapazität, klare Meldung bei Überschreitung. Vorher prüfen und dokumentieren, dass das den aktuellen Store-Richtlinien entspricht (Regeldaten, kein Code).
M17 Kontextmenü (contextMenus): "Element blockieren" (startet den Picker), "Element entfernen" (Radierer: entfernt nur bis zum Neuladen, speichert keine Regel), "Diese Website pausieren".
M18 Domains pro Website blockieren oder erlauben, direkt aus der Tracker-Übersicht: dynamische Regeln mit requestDomains plus initiatorDomains (nur diese Website) bzw. ohne (überall). Liste dieser Regeln in den Einstellungen, einzeln löschbar.
M19 Unternehmensrichtlinien: storage.managed mit managed_schema.json. Mindestens: Listen erzwingen/sperren, Ausnahmen vorgeben, Standard-Filtermodus, Einstellungen sperren, M12 und M16 abschalten. Doku in docs/admin.md für Chrome/Edge (GPO/ADMX bzw. Registry), Firefox (policies.json, 3rdparty) und Safari (MDM) – Mechanismen je Browser vorher gegen die offizielle Doku prüfen.
M20 Synchronisation: kleine Einstellungen (Modi, Ausnahmen, aktive Listen, Listen-URLs) über storage.sync, Kontingente beachten. Große Daten (eigene Regeln) nur lokal plus Export/Import; bei Kontingent-Fehlern sauber auf lokal zurückfallen.
M21 YouTube und Anti-Adblock: eigene Regelgruppe "Video und Anti-Adblock", die der Schnellkorrektur-Kanal (M12) bevorzugt und schneller aktualisiert. Erkennt die Erweiterung bekannte Anti-Adblock-Muster auf einer Seite, zeigt das Popup einen Hinweis mit Optionen (Modus erhöhen, Seite melden, pausieren). Keine Erfolgsgarantie in Texten oder Store-Beschreibung.
M22 Mobil-Meilenstein (nach Desktop 1.0): Firefox für Android und Safari für iOS/iPadOS (gleiches Xcode-Projekt). Prüfe, ob weitere mobile Browser (z. B. Edge für Android) Erweiterungen unterstützen, und dokumentiere das Ergebnis. Touch-taugliches Popup, Picker ohne Maus, Messung von Speicher und Akku.

## SOLL (mit Release 2)
S1  Tracker-Übersicht pro Seite (welche Domains geblockt) über getMatchedRules; Kontingent und Berechtigung beachten.
S2  Cookie-Banner ausblenden über Liste (nur Ausblenden, kein automatisches Klicken).
S3  "Diese Seite ist kaputt"-Knopf: setzt Modus eine Stufe herunter und bietet einen vorausgefüllten GitHub-Issue-Link an (ohne automatische Datenübertragung).

## NICHT bauen
Acceptable Ads, Telemetrie, Konten/Login, VPN, DNS-Blocking, Cloud-URL-Prüfung, MV2-Build, uBO-Expertenmatrix, Versprechen zu 100 % YouTube-Werbefreiheit.

# TECHNIK
- TypeScript (strict), Build mit [WXT oder Vite + eigenes Manifest] – wähle die einfachere Lösung und begründe sie kurz.
- Hintergrund zustandslos, alle Zustände in storage (local für Daten, sync nur für kleine Einstellungen). Chromium: background.service_worker. Firefox: background.scripts (Event-Page) plus browser_specific_settings.gecko.id und strict_min_version. Safari: prüfe die aktuell unterstützte Variante. Der Code darf nicht davon abhängen, welche Variante läuft.
- Manifeste pro Ziel generieren: chrome (auch Edge/Opera), firefox, safari.

# PLATTFORM-WATCHER (M15)
Ziel: Neuerungen und Brüche bei Chrome, Edge, Opera, Firefox, Safari und beim W3C früh erkennen, damit schnell eine angepasste Version entstehen kann.
1. Umsetzung als geplanter GitHub-Actions-Workflow (täglich) mit Skript in /tools/watcher. Kein eigener Server.
2. Quellen in /tools/watcher/sources.yaml, gruppiert nach Browser: Chrome-Extensions-"What's new", Chromium-Extensions-Mailingliste, Chrome-Releases-Blog, chromestatus.com; Edge-Release-Notes und Edge-Developer-Blog; Opera-Blog; MDN "Firefox Releases" und Mozilla-Add-ons-Blog; Safari-Release-Notes und WebKit-Blog; GitHub w3c/webextensions (Issues, Proposals, Protokolle); EasyList- und uBO-Repositories; außerdem die Richtlinienseiten aller fünf Stores (jede Änderung dort = Relevanz hoch, mit Hinweis auf betroffene Zeilen in docs/policy-review.md). Prüfe jede URL beim Einrichten und bevorzuge RSS/Atom-Feeds oder die GitHub-API vor HTML-Scraping. Halte robots.txt und Nutzungsbedingungen ein, maximal eine Abfrage pro Quelle und Tag.
3. Ablauf: abrufen → normalisieren → mit dem gespeicherten Stand vergleichen (State-Datei im Branch watcher-state) → nach Schlüsselwörtern filtern (declarativeNetRequest, DNR, RuleCondition, scripting, userScripts, permissions, manifest, Manifest V4, deprecat, content blocker, extension) → Relevanz einstufen (hoch: Bruch oder Abkündigung; mittel: neue nutzbare Funktion; niedrig: Info).
4. Optionale KI-Einstufung über eine LLM-API, standardmäßig aus. API-Schlüssel nur als GitHub-Secret, nie im Code oder in Logs. Ohne Schlüssel arbeitet der Watcher rein regelbasiert.
5. Ausgabe: pro relevanter Neuerung ein GitHub-Issue mit Labels (browser:chrome|edge|opera|firefox|safari|w3c, relevanz:hoch|mittel|niedrig), Link zur Quelle, Kurzfassung und vorgeschlagener Maßnahme. Keine Duplikate. Zusätzlich jeden Montag ein Sammel-Issue der Woche.
6. Frühwarn-Tests: wöchentlicher Workflow, der die E2E-Suite gegen Vorab-Kanäle laufen lässt (Chrome Beta/Dev, Edge Beta/Dev, Firefox Beta/Nightly, soweit Playwright bzw. web-ext sie unterstützen). Ein Fehlschlag erzeugt ein Issue mit Relevanz hoch.
7. Darf höchstens Entwurfs-PRs für mechanische Änderungen öffnen (z. B. Limits-Konfiguration, neue Regelbedingung im Compiler-Modul) – immer mit Tests. Er veröffentlicht nie in Stores und mergt nie selbst.
8. Eigene Tests für den Watcher mit gespeicherten Beispiel-Feeds (Fixtures), inklusive Fehlerfall "Quelle nicht erreichbar" (dann Warnung im Sammel-Issue, kein Abbruch).
- Keine schweren Frameworks im Popup; Ladezeit Popup < 100 ms.
- Zielwerte, gemessen im CI mit einem Benchmark-Skript auf 20 festen lokalen Testseiten (Nachbildungen typischer Nachrichten-, Shop- und Videoseiten), je Seite Median aus 5 Läufen, mit und ohne Erweiterung im Modus Optimal: Ladezeit bis load-Event höchstens +5 % gegenüber ohne Erweiterung; Speicher der Erweiterung im Leerlauf < 30 MB; Popup interaktiv in < 100 ms. Ergebnis als CI-Artefakt, Build schlägt bei Überschreitung fehl. Grenzwerte nach der ersten Messung mit mir abstimmen, falls sie unrealistisch sind.
- Ordnerstruktur: /src (background, content, popup, options, picker, scriptlets, shared), /tools/compiler, /filters (Quelllisten + Lizenzen), /rulesets (generiert, nicht von Hand bearbeiten), /tests, /docs.

# TESTS
- Unit-Tests (Vitest): Compiler (Syntax-Fälle, Ausnahmen, $domain, $third-party, $important, $removeparam, kosmetische Regeln), Speicherlogik, Signaturprüfung.
- E2E-Tests (Playwright mit geladener entpackter Erweiterung in Chromium): lokale Testseiten mit Werbe-, Tracker- und Anti-Adblock-Mustern; prüfe Blockieren, Ausnahmen, Filtermodi, Picker, Parameter-Entfernung, Zähler.
- Regressionstests: für jeden behobenen Fehler ein Test.
- Barrierefreiheit: automatisierte Prüfung von Popup und Einstellungen mit axe-core in den E2E-Tests, plus ein manueller Tastatur-Durchgang pro Release.
- Leistung: Benchmark aus TECHNIK läuft bei jedem Pull Request.
- Firefox: web-ext lint ohne Fehler, Smoke-Test mit web-ext run; die lokalen Testseiten zusätzlich in Firefox prüfen (automatisiert, wenn mit vertretbarem Aufwand möglich, sonst manuell).
- Manuelle Checkliste für Edge, Opera, Firefox und Safari (Installation, Rechteabfrage, Popup, 10 bekannte Websites).
- Budget-Prüfung im CI: Build schlägt fehl, wenn ein Limit überschritten wird.

# AUSLIEFERUNG
- CI (GitHub Actions): Listen holen → kompilieren → testen → ZIP pro Store. Firefox-Paket mit web-ext build. Safari-Projekt per xcrun safari-web-extension-packager (bzw. -converter) nur auf einem macOS-Runner. Listen-Update wöchentlich als neues Release.
- Store-Unterlagen für Chrome Web Store, Edge Add-ons, Opera Add-ons, Firefox Add-ons (AMO, bei gebündeltem Code mit Quellcode-Upload und Build-Anleitung) und Mac App Store: Beschreibung DE/EN, Begründung jeder Berechtigung, Datenschutzerklärung (keine Datenerhebung), Screenshots. Prüfe die aktuellen Richtlinien jedes Stores (u. a. ob Opera unminifizierten Quellcode verlangt) und halte die Ergebnisse fest.

# RELEASE-PLAN
Alle Bausteine bleiben im Umfang. Ausgeliefert wird gestaffelt, damit Store-Prüfungen und Nutzerfeedback früh kommen. Jedes Release durchläuft vorher die Wiederholung von Phase 0 und die Abnahme der enthaltenen Bausteine.
- Release 1 (Kern): M1–M14 für Chrome, Edge, Opera und Firefox.
- Release 2 (Ausbau): M15–M21 und S1–S3.
- Release 3 (Safari): Safari auf macOS, nach meiner Freigabe für Apple-Konto und Mac.
- Release 4 (Mobil): M22.
Die Entwicklung darf parallel vorauslaufen; veröffentlicht wird erst nach meiner Freigabe je Release und Store.

# ARBEITSWEISE
1. Führe zuerst Phase 0 (Richtlinien-Prüfung) vollständig durch. Lege danach TASKS.md an, mit den Ergebnissen aus Phase 0: Ziel, Bausteine M1–M22 und S1–S3 (gruppiert nach Release), Abnahmekriterien, getrennte Spalten "gebaut" und "getestet".
2. Prüfe kritische Annahmen früh mit einem Prototyp: DNR-Limits, Rechteabfrage pro Website, Scriptlet-Injektion in der MAIN world in Chrome, Edge, Opera und Firefox (Safari, sobald Mac und Entwicklerkonto bereitstehen).
3. Baue in dieser Reihenfolge: Compiler → statische Rulesets → Popup/Ausnahmen → Filtermodi → kosmetisch → Scriptlets → Picker → Einstellungen → Schnellkorrektur → Selbsttest (M14) → Firefox-Build → Plattform-Watcher (M15) → Listen-Abos (M16) → Kontextmenü (M17) → Domain-Regeln (M18) → Richtlinien (M19) → Sync (M20) → Video/Anti-Adblock (M21) → Store-Pakete → Safari-Meilenstein (erst nach meiner Freigabe, weil Apple-Konto und Mac nötig sind) → Mobil-Meilenstein (M22).
4. Nach jedem Baustein: Tests laufen lassen, TASKS.md aktualisieren, weitermachen ohne Rückfrage. Rückfragen nur, wenn eine Entscheidung das Ergebnis wesentlich ändert.
5. Unsichere API-Details immer gegen die offizielle Doku (developer.chrome.com, learn.microsoft.com, Opera-Dev-Doku) prüfen, nicht raten.

# ABNAHMEKRITERIEN
- Lädt fehlerfrei in Chrome, Edge, Opera und Firefox (aktuelle Stable); web-ext lint ohne Fehler.
- Safari-Meilenstein: läuft in Safari auf macOS mit denselben Testseiten; nicht verfügbare Funktionen sind dokumentiert.
- Phase 0: docs/policy-review.md liegt vollständig vor (alle Stores, alle Bausteine, Quellen mit Datum), alle Anpassungen sind in TASKS.md eingearbeitet, keine Zelle steht ohne meine Entscheidung auf "nicht erlaubt" oder "unklar"; vor dem Release erneut geprüft.
- Watcher: läuft im CI mit Beispiel-Feeds fehlerfrei, legt Test-Issues ohne Duplikate an, Frühwarn-Workflow gegen mindestens Chrome Beta und Firefox Beta ist eingerichtet.
- Compiler: Ausgabemodule für Chromium, Firefox und Safari teilen sich denselben Parser; Diagnoseseite zeigt die aktiven Funktionen.
- Listen-Abo (M16): eine Test-Liste per URL wird geladen, geparst und wirkt; ungültige Regeln und Fremd-Scriptlets erscheinen im Listenbericht; Kapazitätsgrenze wird sauber gemeldet.
- Kontextmenü, Radierer und Domain-Regeln (M17, M18) funktionieren in Chrome, Edge, Opera und Firefox und sind per E2E-Test abgedeckt.
- Richtlinien (M19): eine Test-Policy sperrt Einstellungen nachweisbar; docs/admin.md liegt vor.
- Sync (M20): Einstellungen erscheinen in einem zweiten Browserprofil mit demselben Konto; Kontingent-Fehler führen nicht zum Absturz.
- Mobil (M22): läuft in Firefox für Android; Safari iOS, sobald der Safari-Meilenstein freigegeben ist.
- Blockt auf den lokalen Testseiten alle Muster der Standardlisten; Ausnahmen und Filtermodi wirken sofort ohne Neustart.
- Basis-Modus funktioniert ohne Host-Berechtigungen.
- Alle Tests grün, Limit-Bericht im Build ohne Fehler.
- Keine Netzwerkanfragen der Erweiterung außer dem optionalen, signierten Regel-Update (M12) und den vom Nutzer selbst abonnierten Listen (M16).
- Berechtigungen entsprechen exakt Regel 5 und docs/permissions.md.
- Leistungs-Benchmark und axe-Prüfung im CI grün; Build ist reproduzierbar (zwei Builds aus demselben Commit sind byte-gleich oder Abweichungen sind dokumentiert).
- docs/SPEC.md und TASKS.md stimmen mit dem gebauten Stand überein.
- README mit Installation (entpackt laden), Build, Tests und Store-Veröffentlichung.

# ABSCHLUSSBERICHT
Liste: Was ist gebaut, was getestet (mit Ergebnis), was offen, welche Annahmen getroffen wurden.
