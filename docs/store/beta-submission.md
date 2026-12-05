# Beta submission 0.9.0 – unlisted in every store (Safari later)

Decision 2026-12-01 (product owner): **unlisted beta** in Chrome, Edge and Firefox. Opera has no
unlisted option; Opera users install the Chrome Web Store version (Opera installs from CWS).
Safari follows much later (Release 3). Publishing, including each later visibility change to public,
needs the maintainer's approval per store.

Sources for the store mechanics (retrieved 2026-12-01): CWS distribution
(https://developer.chrome.com/docs/webstore/cws-dashboard-distribution), Edge publishing
(https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension), AMO
self-distribution (https://extensionworkshop.com/documentation/publish/self-distribution/,
…/manage/updating-your-extension/), Opera publishing guidelines (no unlisted option).

## Before the first submission (maintainer)

| # | Step | Status |
|---|---|---|
| 1 | Controller details in `site/privacy.html` (replace the `TODO-CONTROLLER` placeholders) → privacy page goes live at https://jc13376099.github.io/syntaxshield/privacy.html | ✅ live 2026-12-01 (run 46685963227; e-mail to be replaced later) |
| 2 | D5 trademark search "SyntaxShield" (DPMA/EUIPO) | ☐ |
| 3 | Developer accounts: Chrome Web Store (one-time 5 USD), Microsoft Partner Center (free), addons.mozilla.org (free) | ☐ |
| 4 | Build the packages: `npm ci`, `npm run compile`, `node tools/run.mjs tools/build.ts --target chromium --zip`, `… --target firefox --zip` → `artifacts/syntaxshield-chromium-0.9.0.zip`, `artifacts/syntaxshield-firefox-0.9.0.zip` | ☐ rebuild before uploading: the 2026-12-01 packages predate the site fixes, the regex fix and the review fixes of 2026-12-05 |
| 5 | Source archive for AMO: `git archive --format=zip -o artifacts/syntaxshield-source-0.9.0.zip HEAD` | ☐ recreate together with step 4 from the same commit (2026-12-01 archive from 0a60bf1 is outdated) |

## Common field values

| Field | Value |
|---|---|
| Name | SyntaxShield |
| Short description | `docs/store/listing.md` → "Short description" (DE/EN) |
| Description | `docs/store/listing.md` → "Description – Deutsch/English"; add the line **"Beta – Rückmeldungen bitte über GitHub Issues." / "Beta – please report problems via GitHub Issues."** |
| Category | Chrome: *Tools* → *Privacy & Security* (if offered) · Edge: *Productivity* · Firefox: *Privacy & Security* |
| Languages | German (default), English |
| Icon | `dist/chromium/icons/icon-128.png` |
| Screenshots | `docs/store/screenshots/de-*.png` (German listing), `en-*.png` (English listing), 1280×800 |
| Homepage | https://jc13376099.github.io/syntaxshield/ |
| Support | https://github.com/JC13376099/syntaxshield/issues |
| Privacy policy URL | https://jc13376099.github.io/syntaxshield/privacy.html |
| Single purpose | "SyntaxShield blocks ads and trackers on websites and lets the user control this per site." |
| Remote code | **No.** All JavaScript is in the package. Only rule data is downloaded (opt-in signed quick fixes, user-subscribed filter lists); it is parsed, never executed. |
| Data collection | **None.** Nothing is sold or transferred. |
| Permission justifications | `docs/permissions.md`, column "Justification (EN)" (one text per permission) |
| Host permission justification | "Optional, requested per site at runtime only when the user selects the Optimal/Complete mode: needed for element hiding, scriptlets and tracking-parameter removal on that site. Network blocking works without it. The same optional permission is requested for exactly one origin when the user enables quick fixes (jc13376099.github.io) or subscribes to a filter list (that list's host)." |
| Notes for reviewers | `docs/store/reviewer-notes.md` (summary section) |

## Chrome Web Store – Unlisted

Before submitting (D2, decided 2026-12-01): send `docs/store/cws-inquiry.md` to CWS. 0.9.0 contains list
subscriptions (M16), and in the Chrome build catalog scriptlets from subscribed lists are on
(`FEATURES.subscriptionScriptlets`). If CWS answers no, turn that flag off for the Chrome build only (A33).

1. Developer Dashboard → *New item* → upload `artifacts/syntaxshield-chromium-0.9.0.zip` (shows as "0.9.0 Beta").
2. *Store listing*: fields above. *Privacy*: single purpose, permission justifications, remote code "No",
   data usage: nothing checked, the three Limited Use certifications checked, privacy policy URL.
3. *Distribution* → Visibility **Unlisted**, all regions.
4. *Submit for review* (a few days, up to a few weeks; broad optional host access may lengthen it).
5. Share the item URL with testers. Opera testers open the same URL in Opera.
6. Later, to go public: change visibility to *Public* and republish (same item, users keep it).

## Microsoft Edge Add-ons – Hidden

1. Partner Center → Edge → *Create new extension* → upload the same `syntaxshield-chromium-0.9.0.zip`.
2. *Availability* → Visibility **Hidden**; markets: all.
3. *Properties*: category, privacy policy URL, homepage, support.
4. *Privacy*: single purpose, permission justifications, "Are you using remote code?" **No**, data-usage certification.
5. *Store listings* (de, en): description, screenshots, icon.
6. *Notes for certification*: paste the reviewer-notes summary, mention the opt-in quick fixes and list subscriptions (Edge policy §1.2).
7. Publish (certification up to 7 business days). Share the listing URL from *Extension overview*.

## Firefox (AMO) – "On your own" (unlisted, self-distributed)

The Firefox build carries `gecko.update_url` = https://jc13376099.github.io/syntaxshield/firefox/updates.json
(from `package.json` → `firefoxUpdateUrl`), so testers receive updates automatically.

1. https://addons.mozilla.org/developers/ → *Submit a New Add-on* → **On your own**.
2. Upload `artifacts/syntaxshield-firefox-0.9.0.zip`.
3. Source code: **Yes** → upload `artifacts/syntaxshield-source-0.9.0.zip`; build instructions:
   `docs/store/reviewer-notes.md` → "Reproducible build".
4. Wait for signing (usually within 24 h, e-mail). Download the signed `.xpi` from the version page.
5. Register it: `node tools/run.mjs tools/firefox-release.ts --xpi <signed.xpi>` → updates
   `site/firefox/updates.json` and copies the file to `artifacts/syntaxshield-firefox-0.9.0.xpi`.
6. Create the GitHub release `v0.9.0` (pre-release) and attach that `.xpi`
   (`gh release create v0.9.0 --prerelease …` then `gh release upload v0.9.0 artifacts/syntaxshield-firefox-0.9.0.xpi`).
7. Commit `site/firefox/updates.json` → Pages workflow → approve.
8. Testers install the `.xpi` from the release page (Firefox asks for confirmation; on Android: install from file).
9. **Ending the beta / going listed:** submit a higher version *On this site* **without** `firefoxUpdateUrl`
   (remove it from `package.json`); listed versions must not contain `update_url`. Ship one last unlisted
   version without `update_url` too, so beta users move to AMO updates.

## Opera

No unlisted option on addons.opera.com. Beta testers use the Chrome Web Store link in Opera. A public
Opera submission comes with the public release.

## After approval

- Record the store URLs and dates in TASKS.md.
- Quick fixes expire 7 days after signing. The workflow re-signs every Monday 06:00 UTC, and each run
  waits for the maintainer's approval (environment `quickfix-release`). Without that approval beta
  testers lose the quick fixes after a week (blocking from the static lists continues).
- Next updates: bump `version` / `versionName` in `package.json`, rebuild, upload. Rule-only updates to the
  existing static rulesets can skip review in Chrome (skip-review conditions in `docs/policy-review.md`).
