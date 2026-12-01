# Manual release checklist (per release, per browser)

Browsers: Edge, Opera, Firefox, Chrome. Safari joins from Release 3.

Already automated (no need to repeat by hand):
- E2E suite on Edge, Opera and Chromium (CI): steps 2, 5, 10, 11.
- Firefox: install plus local test pages (`npm run test:firefox`, CI).

Still manual: permission prompts (3, 4), keyboard pass (6), dark mode (7), real right-click menu (8), 10 real websites (9), Chrome on-click install flow (12).

| # | Step | Edge | Opera | Firefox | Chrome |
|---|---|---|---|---|---|
| 1 | Load unpacked: Edge `edge://extensions` (Developer mode) → `dist/chromium`; Opera `opera://extensions` → `dist/chromium`; Firefox `about:debugging` → *Load Temporary Add-on* → `dist/firefox/manifest.json` | ☐ | ☐ | ☐ | ☐ |
| 2 | The settings page opens on install. Welcome card visible. No errors in the extension console. | ☐ | ☐ | ☐ | ☐ |
| 3 | Permission prompt: Settings → "„Optimal“ für alle Websites aktivieren" shows the browser prompt. After granting, the card disappears. | ☐ | ☐ | ☐ | ☐ |
| 4 | Per-site permission: in the popup on a site, choose "Optimal". Only that site is requested. | ☐ | ☐ | ☐ | ☐ |
| 5 | Popup: on/off switch, mode selection, counter (hidden on Firefox), "Element ausblenden", "Einstellungen". | ☐ | ☐ | ☐ | ☐ |
| 6 | Keyboard pass: popup, settings and picker fully usable with Tab, Shift+Tab, arrow keys, Enter and Esc. Focus always visible. | ☐ | ☐ | ☐ | ☐ |
| 7 | Dark mode follows the system setting. | ☐ | ☐ | ☐ | ☐ |
| 8 | Context menu: "Element blockieren", "Element entfernen", "Diese Website pausieren". | ☐ | ☐ | ☐ | ☐ |
| 9 | 10 well-known websites (news, shop, video, search, social, weather, recipes, wiki, mail, maps): no breakage in Basis; ads reduced in Optimal. Note the results. | ☐ | ☐ | ☐ | ☐ |
| 10 | Diagnostics: values plausible. Firefox shows "nicht verfügbar" for the counter and getMatchedRules. | ☐ | ☐ | ☐ | ☐ |
| 11 | Local test pages `tests/pages/*.html` (served e.g. with `npx http-server tests/pages`) behave as in E2E. | ☐ | ☐ | ☐ | ☐ |
| 12 | Chrome only (Canary with the new install flow, chromestatus 5107498989256704): fresh install, grant no site access → ads/trackers still blocked in Basis; tracking-parameter removal and element hiding only after granting the site in the popup **or** via Chrome's extensions menu (the extension must pick up the grant without reload). | – | – | – | ☐ |
