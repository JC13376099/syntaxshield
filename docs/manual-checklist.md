# Manual release checklist (per release, per browser)

Browsers: Edge, Opera, Firefox, Chrome. Safari joins from Release 3.

Already automated (no need to repeat by hand):
- E2E suite on Edge, Opera and Chromium (CI): steps 2, 5, 10, 11.
- Keyboard pass and dark mode (`tests/e2e/keyboard.spec.ts`, CI): steps 6 and 7 for popup and settings –
  every visible control is reachable by Tab, has a visible focus ring (≥ 2 px), the mode switch works with
  arrow keys and the on/off switch with Space; the page background follows light/dark. The picker keyboard
  path (Esc, Enter, arrows) is in `core.spec.ts`.
- Firefox: install plus local test pages (`npm run test:firefox`, CI).
- Step 9, part 1: `node tools/run.mjs tools/realsites.ts` loads 10 real sites without the extension, in
  Basis, Optimal and Complete, and compares loading, visible text, script errors, blocked requests and
  visible ad slots (report + screenshots in `test-results/realsites/`). It clicks the banner's
  **reject** button where one exists (never "accept"); sites with a pay-or-accept wall stay in their
  pre-consent state.

Still manual: permission prompts (3, 4), real right-click menu (8), step 9 part 2 (after accepting the
consent banner as a normal user would: are ads reduced, does the site still work?), Chrome on-click
install flow (12), and a quick visual look at the picker in dark mode.

## Results

### 2026-12-01 – recheck after the site fixes (extension reloaded in all browsers)

Chrome (maintainer profile): chefkoch.de and wetter.com ad-free. Edge (visible test browser, after consent):
chefkoch.de ad-free in Basis and Optimal; wetter.com ad-free in Optimal only. wetter.com has a second
reinsertion path, an inline script guarded by `window.cmpBlock`; fixed with the scriptlet
`wetter.com##+js(set-constant, cmpBlock, false)` (Optimal), 3/3 runs clean, home and city page work.
**Limit:** in Basis (no site access, no scriptlets by design, spec M3) wetter.com can still show reinserted ads.
Firefox (visible, store build, Basis): both sites without reinserted ads.
Opera (maintainer profile, viewed by screenshot after the maintainer accepted consent): chefkoch.de and
wetter.com ad-free.

### 2026-12-01 – real websites after consent, maintainer's Chrome (driven by Claude, consent accepted with approval)

spiegel.de: no ads, no ad-blocker notice. youtube.com: no ad slots, video started without pre-roll. otto.de and
wikipedia: tracking parameters removed, ad/analytics scripts blocked. **chefkoch.de and wetter.com showed ads**:
both use an ad-reinsertion service that loads its code first-party (chefkoch: script from the image CDN path
`img.chefkoch-cdn.de/images/…`; wetter.com: loader `health.wetter.com/check.js`) and draws ads with random
ids. It stays silent in headless browsers, so the automated real-site check missed it (now `--headful`), and it
freezes pages that are inspected over CDP. Fixed with site rules in `filters/project-video-antiadblock.txt`
(static) and `filters/project-quickfixes.txt` (signed channel), replica pages under `tests/pages/sites/` and
two E2E tests (each fails without its rule). Verified in a visible Edge after consent: both sites ad-free and
working (home pages, a recipe page, a city forecast page).

### 2026-12-01 – real websites, automated part #2 (Edge 158 headless, consent rejected where possible, 4 variants)

No breakage in any variant (visible text stable, no new errors). Consent: only youtube.com offers "Alle
ablehnen"; the other sites show either no banner to headless browsers or a pay-or-accept wall, so they stay
pre-consent (accepting is never automated). Visible ad slots none → Basis → Optimal → Complete:
wetter.com 4 → 4 → 0 → 0 (native "ANZEIGE" teasers hidden from Optimal); chefkoch.de 5 → 5 → 5 → 1 (empty,
reserved ad containers; generic hiding rules apply only in Complete by design, spec M3); all others 0.
tagesschau.de: the one extra page error is the site's unhandled `fetch` to the blocked Piano Analytics
endpoint (`pa-cd.com`), page complete. Tool fixes: script evaluation in URL-less frames crashed headless
Edge's renderer → such frames are skipped; ad-slot heuristic ignores page-sized wrappers and editorial
teasers whose id merely contains "-ad-".

### 2026-12-01 – real websites, automated part (Edge 158, headless, de-DE)

All 10 sites loaded in all three variants; no site lost visible text with the extension; no new script
errors except one on tagesschau.de (Basis and Optimal, page still complete). Verdict: no breakage before
consent. Limits: reddit.com blocks headless browsers (also without the extension); web.de and
wetter.com show a consent / pay-or-accept wall, which the extension does not touch (S2 only hides
plain cookie banners, it never clicks). Blocked requests before consent: otto.de 19, duckduckgo.com 16,
chefkoch.de 5, web.de 4, others 0–2.

### 2026-12-01 – manual pass, Edge 158 (maintainer, unpacked `dist/chromium` 0.9.0 Beta)

Steps 1–4 (install, welcome, global and per-site permission prompts incl. cancel), 7 (dark mode incl.
picker), 8 (context menu: block, remove until reload, pause site) and 9 part 2 (the 10 sites after
answering the consent banner, Basis and Optimal) passed without findings. Steps 5, 6, 10, 11 are
covered by CI.

### 2026-12-01 – manual pass, Opera (maintainer, unpacked `dist/chromium` 0.9.0 Beta, Opera's own ad
blocker switched off)

Steps 1–4, 8 and 9 part 2 passed without findings; 5, 6, 10, 11 covered by CI.

### 2026-12-01 – manual pass, Firefox 160.0.1 and Chrome Canary 160.0.8195.0 (maintainer)

Firefox (temporary add-on `dist/firefox`): steps 1–4, 7–10 passed; diagnostics as expected (counter and
getMatchedRules "nicht verfügbar", RuleConditionKeys not reported → build-time fallback, all other
features available). Opera: dark mode (7) checked as well. Canary: step 12 repeated in the real Canary
build, passed (default site-access wording not recorded).

| # | Step | Edge | Opera | Firefox | Chrome |
|---|---|---|---|---|---|
| 1 | Load unpacked: Edge `edge://extensions` (Developer mode) → `dist/chromium`; Opera `opera://extensions` → `dist/chromium`; Firefox `about:debugging` → *Load Temporary Add-on* → `dist/firefox/manifest.json` | ✅ | ✅ | ✅ | ☐ |
| 2 | The settings page opens on install. Welcome card visible. No errors in the extension console. | ✅ | ✅ | ✅ | ☐ |
| 3 | Permission prompt: Settings → "„Optimal“ für alle Websites aktivieren" shows the browser prompt. After granting, the card disappears. | ✅ | ✅ | ✅ | ☐ |
| 4 | Per-site permission: in the popup on a site, choose "Optimal". Only that site is requested. | ✅ | ✅ | ✅ | ☐ |
| 5 | Popup: on/off switch, mode selection, counter (hidden on Firefox), "Element ausblenden", "Einstellungen". | CI | CI | CI | CI |
| 6 | Keyboard pass: popup, settings and picker fully usable with Tab, Shift+Tab, arrow keys, Enter and Esc. Focus always visible. | CI | CI | CI | CI |
| 7 | Dark mode follows the system setting. | ✅ | ✅ | ✅ | ☐ |
| 8 | Context menu: "Element blockieren", "Element entfernen", "Diese Website pausieren". | ✅ | ✅ | ✅ | ☐ |
| 9 | 10 well-known websites (news, shop, video, search, social, weather, recipes, wiki, mail, maps): no breakage in Basis; ads reduced in Optimal. Note the results. | ✅ | ✅ | ✅ | ☐ |
| 10 | Diagnostics: values plausible. Firefox shows "nicht verfügbar" for the counter and getMatchedRules. | CI | CI | ✅ | CI |
| 11 | Local test pages `tests/pages/*.html` (served e.g. with `npx http-server tests/pages`) behave as in E2E. | CI | CI | CI | CI |
| 12 | Chrome only (Canary with the new install flow, chromestatus 5107498989256704): fresh install, grant no site access → ads/trackers still blocked in Basis; tracking-parameter removal and element hiding only after granting the site in the popup **or** via Chrome's extensions menu (the extension must pick up the grant without reload). | – | – | – | ✅¹ |

¹ 2026-12-01, Chrome stable (Canary not installed): the on-click state was set by hand
(Details → Site access → "On click"). Network blocking worked without access; tracking-parameter removal
and element hiding started after granting via the popup and via Chrome's extensions (puzzle) menu, without
reloading the extension. Repeat in Canary right before submission if the default is live there.
