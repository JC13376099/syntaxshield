# Store listing texts (DE/EN) – beta 0.9.0 and Release 1

Rules applied (policy-review A19):
- No absolute claims ("100 %", "all ads").
- At most 5 brand/list names, and no implied affiliation.
- Single purpose: blocking ads and trackers.

## Name / subtitle
- Name: **SyntaxShield**
- Subtitle DE: **Werbe- und Trackerblocker**
- Subtitle EN: **Ad and tracker blocker**

## Short description (≤ 132 chars)
- DE: Schneller, datensparsamer Werbe- und Trackerblocker. Ohne Telemetrie, ohne „Acceptable Ads“, Open Source (GPL).
- EN: Fast, data-minimal ad and tracker blocker. No telemetry, no "acceptable ads", open source (GPL).

## Description – Deutsch
SyntaxShield blockiert Werbung, Tracker und bekannte Schadsoftware-Domains direkt im Browser.
Die Filterung läuft über die eingebaute Regel-Engine des Browsers (declarativeNetRequest). Das ist
schnell, und deine Seitenaufrufe verlassen das Gerät nicht.

• Vier Filtermodi pro Website: Aus, Basis (ohne Zugriffsrechte), Optimal, Komplett
• Blendet leere Werbeflächen aus und entfernt Tracking-Parameter wie utm_* aus Links (Modus Optimal)
• Element-Picker: störende Elemente per Klick dauerhaft ausblenden
• Eigene Filter, Ausnahmeliste, Import/Export der Einstellungen
• Weitere Filterlisten per Adresse abonnieren; Einstellungen optional per Browser-Synchronisation
• Filterlisten: EasyList, EasyPrivacy, EasyList Germany und weitere (abschaltbar)
• Keine Telemetrie, kein bezahltes Whitelisting, keine Werbung
• Oberfläche auf Deutsch und Englisch, bedienbar per Tastatur

Hinweis: Kein Werbeblocker erkennt jede Werbung. Manche Seiten versuchen, Werbeblocker zu umgehen
oder zu erkennen. SyntaxShield kann das verringern, aber nicht garantieren.
SyntaxShield ist nicht mit den Betreibern der genannten Filterlisten oder anderer Werbeblocker verbunden.

## Description – English
SyntaxShield blocks ads, trackers and known malware domains right in your browser. Filtering
uses the browser's built-in rule engine (declarativeNetRequest), so it is fast and your browsing
never leaves your device.

• Four filter modes per site: Off, Basic (no access permissions), Optimal, Complete
• Hides empty ad slots and strips tracking parameters such as utm_* from links (Optimal mode)
• Element picker: hide annoying elements permanently with a click
• Your own filters, exception list, settings import/export
• Subscribe to more filter lists by address; optional settings sync via the browser
• Filter lists: EasyList, EasyPrivacy, EasyList Germany and more (can be turned off)
• No telemetry, no paid whitelisting, no ads
• German and English interface, fully keyboard accessible

Note: no blocker catches every ad. Some sites try to detect or work around blockers.
SyntaxShield can reduce this but cannot guarantee it.
SyntaxShield is not affiliated with the maintainers of the filter lists named here or with other ad blockers.

## Permission justifications (store forms)
See `docs/permissions.md` (table). Copy the column matching the store's language.

## Privacy form answers
- Data collected: **none**. Data sold/transferred: **no**. Remote code: **no**.
- Chrome "Limited Use": certified; the statement is part of `site/privacy.html`.
- Firefox: `data_collection_permissions.required = ["none"]` in the manifest.
- Privacy policy URL: https://jc13376099.github.io/syntaxshield/privacy.html (published once the controller details are filled in).
- Beta submission steps per store: `docs/store/beta-submission.md`.

## Screenshots
Generated: `docs/store/screenshots/{de,en}-{1-popup,2-lists,3-picker,4-overview}.png` (1280×800, local showcase pages, no third-party brands). Regenerate with `node tools/run.mjs tools/screenshots.ts`.

### Original plan
1280×800 (Chrome/Edge/Opera), plus AMO in its own sizes:
1. Popup in modes Basic and Optimal.
2. Settings – filter lists.
3. Element picker.
4. Diagnostics.
Take them on the local test pages (`tests/pages`), not on third-party sites with brand logos.
