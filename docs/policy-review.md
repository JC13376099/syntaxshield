# Phase 0 – Store policy & platform review

- **Review #1 – retrieval date of all sources: 2026-12-01.**
- **Review #2 (pre-submission repeat) – all Chrome, Opera, Firefox and Edge sources re-fetched on 2026-12-01; diff in section 7.** Safari/legal sources were not repeated (Release 3 only; no legal change expected within the same day).
- Detailed source notes (URL, section, paraphrase, verdict) are in `docs/policy-sources/`:
  - **[CO]** `phase0-chrome-opera.md`: Chrome Web Store policies, Chrome DNR/scripting/permissions API, Opera acceptance criteria.
  - **[FE]** `phase0-firefox-edge.md`: AMO policies, MDN/Firefox DNR, Firefox enterprise policies, Edge Add-ons policies, mobile, web-ext.
  - **[SL]** `phase0-safari-legal.md`: App Store Review Guidelines, Safari Web Extensions, filter list and library licenses, TDDDG/DSGVO, trademarks.
- Before every store release, this review is repeated, and the diff is appended under "Review history" (SPEC Phase 0 step 6).

Legend: **✅** allowed · **🟡** allowed with condition · **❌** not allowed · **❓** unclear (needs product-owner decision)

## 1. Key sources (main URLs)

| Store / topic | Main source | Retrieved |
|---|---|---|
| Chrome Web Store program policies | https://developer.chrome.com/docs/webstore/program-policies/policies | 2026-12-01 |
| Chrome remote hosted code | https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code | 2026-12-01 |
| Chrome user data FAQ / Limited Use | https://developer.chrome.com/docs/webstore/program-policies/user-data-faq, …/limited-use | 2026-12-01 |
| Chrome spam / keyword policy | https://developer.chrome.com/docs/webstore/program-policies/spam-faq | 2026-12-01 |
| Chrome DNR API | https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest | 2026-12-01 |
| Chrome skip-review | https://developer.chrome.com/docs/webstore/skip-review | 2026-12-01 |
| Opera acceptance criteria | https://help.opera.com/en/extensions/acceptance-criteria/ | 2026-12-01 |
| Opera MV2/MV3 | https://blogs.opera.com/news/2025/09/mv2-extensions-opera/ | 2026-12-01 |
| Edge developer policies | https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies | 2026-12-01 |
| Edge publishing (Partner Center privacy page) | https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension | 2026-12-01 (#2) |
| Chrome on-click default (proposed) | https://chromestatus.com/feature/5107498989256704 (read via `/api/v0/features/…`) | 2026-12-01 (#2); rechecked 2026-12-05: unchanged (Proposed, no milestone, entry last updated 2026-11-26) |
| Chrome `browser.*` namespace | https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace | 2026-12-01 (#2) |
| AMO add-on policies (live since 2026-12-01; the former preview URL now returns 404) | https://extensionworkshop.com/documentation/publish/add-on-policies/ | 2026-12-01 |
| MDN declarativeNetRequest | https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest | 2026-12-01 |
| Firefox DNR limits (source code) | `toolkit/components/extensions/ExtensionDNRLimits.sys.mjs` (searchfox) | 2026-12-01 |
| Firefox enterprise 3rdparty | https://firefox-admin-docs.mozilla.org/reference/policies/3rdparty/ | 2026-12-01 |
| Apple App Store Review Guidelines | https://developer.apple.com/app-store/review/guidelines/ | 2026-12-01 |
| Safari web extensions | https://developer.apple.com/documentation/safariservices/safari-web-extensions | 2026-12-01 |
| TDDDG § 25 | https://www.gesetze-im-internet.de/ttdsg/__25.html | 2026-12-01 |

Unreachable or replaced:
- The Chrome page `…/program-policies/misleading-behavior` returned 404, so the same section on the main policies page was used.
- The old Edge policy URL returned 404; the new URL is listed above.
- `dev.opera.com/extensions/acceptance-criteria/` redirects to help.opera.com.

## 2. Verified DNR limits (feeds `tools/compiler/limits.json`)

| Limit | Chrome / Edge¹ / Opera¹ | Firefox (128+; we require 140, A26) | Safari² |
|---|---|---|---|
| Static rulesets (declared) | 100 | 100 | 100 |
| Enabled static rulesets | 50 | **20** | 50 |
| Guaranteed static rules | 30,000 + global pool | 30,000 (global pool disabled → effective ceiling) | ~150,000 content-blocker rules total |
| Dynamic rules | 30,000 (Chrome 121+) | **5,000** | 30,000 (dynamic + session) |
| Unsafe dynamic rules | 5,000 | n/a (no such limit) | n/a |
| Session rules | 5,000 | 5,000 | (shared with dynamic) |
| Regex rules | 1,000 (static and dynamic counted separately) | 1,000 per ruleset | unknown |
| getMatchedRules | yes; activeTab or Feedback; 20 calls / 10 min (exempt with user gesture) | **not supported** | yes (15.4) |
| displayActionCountAsBadgeText | yes | **not supported** | 16.4 (unconfirmed on device) |
| RuleConditionKeys / topDomains | Chrome 145+ | no | no |

¹ Edge and Opera publish no DNR documentation of their own. They are assumed identical to their Chromium base; the runtime self-test (M14) verifies this.
² The Safari figures come from an Apple staff forum answer, not a reference page. Apple's list of condition keys omits `requestDomains` and `initiatorDomains`, so these must be tested on a device in Release 3.

**Spec deviations (Amendment A10):**
- SPEC rule 6 assumes 50 enabled rulesets and 30,000 dynamic rules everywhere. Firefox allows only 20 enabled rulesets and 5,000 dynamic rules.
- The compiler and the runtime use per-target limits.

## 3. Matrix – building blocks × stores

| Item | Chrome | Edge | Opera | Firefox | Safari | Adaptation |
|---|---|---|---|---|---|---|
| **M1** compiler (build time) | ✅ | ✅ | 🟡 | 🟡 | ✅ | Opera [CO §4 O1] needs unminified code or source + reproducible build instructions. AMO [FE §1] needs a source upload with build steps. → Build output is **not minified**. Build instructions for the source upload: `docs/store/reviewer-notes.md` (Node 22+). |
| **M2** standard lists | 🟡 | 🟡 | 🟡 | 🟡 | ❓ | Licenses OK for GPL ([SL §2]): EasyList family dual GPL/CC-BY-SA, uBO GPL-3.0, URLhaus MIT/CC0. Attribution goes in THIRD_PARTY_NOTICES. Safari: GPL-only lists vs App Store, see D3. |
| **M3** filter modes | ✅ | ✅ | ✅ | 🟡 | ✅ | Firefox: MV3 host permissions are granted at install (FF127+) but can be revoked, so always check `permissions.contains` [FE §2.3]. |
| **M4** cosmetic via scripting | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | CSS is not remote code [CO F5]. Selectors are applied only as CSS, never evaluated. Safari: element hiding needs content scripts [SL]. |
| **M5** scriptlets (bundled, MAIN world) | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | All scriptlet code is bundled. MAIN world: Chrome 102+ [CO §3], Firefox 128+ [FE §3], Safari 16.4+ (pass the string `"MAIN"`) [SL]. Parameters for static lists are generated **at build time** into packaged data. Scriptlets are our own implementations, not copied uBO/AdGuard code (avoids GPL third-party code in the App Store, see D3). |
| **M6** removeparam (queryTransform) | 🟡 | 🟡 | 🟡 | 🟡 | ❓ | Redirect is an **unsafe** rule and needs **host permission** for the request [CO §2, FE §2.3]. → Active only with host access (Optimal/Komplett). Lives in its own static ruleset so the other rulesets stay "safe" (skip-review eligible [CO F17]). |
| **M7** popup | ✅ | ✅ | ✅ | 🟡 | 🟡 | Counter source: `getMatchedRules` + activeTab. Firefox has no `getMatchedRules` → counter hidden (feature detection). |
| **M8** badge counter | ✅ | ✅ | ✅ | 🟡 | ❓ | Firefox: API missing → no badge (feature detection, documented). Safari: test on a device. |
| **M9** element picker | ✅ | ✅ | ✅ | ✅ | ✅ | Injected via activeTab + scripting (bundled file). |
| **M10** settings | ✅ | ✅ | ✅ | ✅ | ✅ | – |
| **M11** dynamic rules | ✅ | ✅ | ✅ | 🟡 | 🟡 | Firefox has only 5,000 dynamic rules → the capacity display uses per-target limits. |
| **M12** quick-fix channel | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Signed JSON is data, not code [CO F4/F5]. Edge §1.2: remote DNR import only when needed, so explain it in the certification notes [FE §5]; in Partner Center answer "remote code: No" (#2). CWS: disclosure and consent must be in the extension UI itself (#2) – the opt-in toggle covers this. TDDDG/DSK: automatic download → opt-in toggle + privacy-policy disclosure [SL §4]. Ed25519 via WebCrypto: Chrome 137, **Firefox 129**, Safari 17 [SL §3]. Without Ed25519 the channel is unavailable and hidden; we do not add a JS crypto fallback. **Default: off (opt-in).** |
| **M13** pluggable outputs | ✅ | ✅ | ✅ | ✅ | ✅ | – |
| **M14** self-test / diagnostics | ✅ | ✅ | ✅ | ✅ | ✅ | `RuleConditionKeys` exists only in Chrome 145+. Otherwise we fall back to a static capability table per target. |
| **M15** watcher (repo tool only) | ✅ | ✅ | ✅ | ✅ | ✅ | Not part of the extension package. |
| **M16** list subscriptions | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Filter text is data; parsing happens in bundled code [CO §1.1]. Edge: explain it in the certification notes. |
| **M16** scriptlets from subscribed lists | ❓ | 🟡 | 🟡 | 🟡 | 🟡 | **CWS: no explicit rule.** The ban on an "interpreter for remotely fetched commands" might apply [CO F2]. → **Decision D2.** |
| **M17** context menu | ✅ | ✅ | ✅ | ✅ | ✅ | Firefox: `contextMenus` is an alias of `menus` (desktop only). |
| **M18** domain rules from tracker overview | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Update A29: the overview reads the page's domains via `activeTab`; the blocked status comes from `getMatchedRules` + activeTab (no Feedback permission). Firefox: domains without blocked status; rules can be set. |
| **M19** enterprise policies | 🟡 | 🟡 | 🟡 | 🟡 | ❌ | Chrome: `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<id>\policy`. Edge: same path under `Microsoft\Edge`, but only confirmed by Microsoft Q&A, not official docs [FE §5]. Firefox: `policies.3rdparty.Extensions.<id>` [FE §4]. **Safari has no `storage.managed`**; MDM only controls on/off [SL] → M19 is unavailable on Safari (feature-flagged, documented). |
| **M20** sync | ✅ | ✅ | 🟡 | ✅ | 🟡 | Opera/Safari sync behavior is untested → it falls back to local storage on errors. |
| **M21** video / anti-adblock | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | No absolute claims ("100 %") [CO F16]. Store text says "can reduce", never "guaranteed". |
| **M22** mobile | – | 🟡 | – | 🟡 | 🟡 | Firefox for Android has supported extensions since 2023-12; `menus` and `storage.managed` are unavailable there [FE §6]. Edge for Android: only press sources, no official status → documented as "unconfirmed". |
| **S1** tracker overview | 🟡 | 🟡 | 🟡 | ❌ | 🟡 | Firefox has no API → feature hidden. |
| **S2** cookie banners (hide only) | ✅ | ✅ | ✅ | ✅ | ✅ | EasyList Cookie is CC BY 3.0 → attribution. |
| **S3** "page broken" | ✅ | ✅ | ✅ | ✅ | ✅ | The issue link only opens in a tab; nothing is sent automatically. |
| Store description / naming | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | ≤5 brand mentions (CWS spam policy), no implied affiliation, no "100 %". Adblock Plus and AdGuard are registered trademarks [SL §5]. "SyntaxShield": no conflict found; similar name "SYNTEX Privacy Shield" on AMO; **DPMA/EUIPO search still open (D5)**. |
| Privacy disclosures | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | All stores: a privacy policy is required even with local-only processing [CO F12, FE §5, SL 5.1.1]. CWS: Limited Use statement on the project website. Firefox: `data_collection_permissions: {required: ["none"]}` (FF 140+, mandatory for new submissions since 2025-11-03) [FE §1] → **D1**. Opera: do not interfere with Opera monetization/referrals [CO O6]. |

## 4. Matrix – permissions × stores

| Permission | Chrome | Edge | Opera | Firefox | Safari | Note |
|---|---|---|---|---|---|---|
| declarativeNetRequest (required) | ✅ | ✅ | ✅ | ✅ | ✅ | Cannot be optional in Chrome [CO F10]. |
| storage | ✅ | ✅ | ✅ | ✅ | 🟡 | Safari `storage.local` max 5 MB without `unlimitedStorage` → keep data small (no permission added without approval). |
| activeTab | ✅ | ✅ | ✅ | ✅ | ✅ | |
| scripting | ✅ | ✅ | ✅ | ✅ | ✅ | |
| contextMenus | ✅ | ✅ | ✅ | ✅ | ✅ | |
| alarms | ✅ | ✅ | ✅ | ✅ | ✅ | |
| optional `<all_urls>` | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Request per site where possible; justify it in the store form. Chrome on-click default (#2, section 7): no effect because the store build has no required host permissions – keep it that way. |
| ~~optional declarativeNetRequestFeedback~~ | – | – | – | – | – | **No longer requested** (A29, redundant; Opera O3 / CWS minimum-permission rule). |
| optional host `jc13376099.github.io/syntaxshield` (D4, GitHub Pages) | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | |
| optional host of a subscribed list | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Requires optional host permission `https://*/*` declared (subset requested at runtime). |

## 5. Required adaptations (mirrored in SPEC part A and TASKS.md)

1. **A10:** per-target DNR limits (Firefox 20 enabled rulesets, 5,000 dynamic rules), checked by the compiler and at runtime.
2. **A11:** M6 parameter removal only with host access; a separate static ruleset.
3. **A12:** no minification; reproducible build + source-upload instructions (Opera, AMO).
4. **A13:** `webextension-polyfill` was archived on 2026-07-30 [SL §3] → own thin `browser ?? chrome` shim in `src/platform`. This deviates from SPEC rule 9 (which says "polyfill").
5. **A14:** M12 is opt-in (default off), uses native WebCrypto Ed25519, and is hidden when unsupported (Firefox < 129).
6. **A15:** Firefox manifest: `data_collection_permissions.required = ["none"]`. Firefox has no badge counter, no `getMatchedRules`, no `declarativeNetRequestFeedback`.
7. **A16:** M19 is unavailable on Safari (no `storage.managed`).
8. **A17:** Static ruleset budget: the default-enabled rulesets must fit within 30,000 rules on Firefox. Chromium may use the global pool, but the guaranteed 30,000 are filled first with the highest-value lists.
9. **A18:** Privacy policy (DE/EN) covers list downloads (the IP address is visible to list hosts), the opt-in quick-fix server, legal basis Art. 6(1)(f), and retention. A Limited Use statement goes on the project website.
10. **A19:** Store texts: no "100 %", ≤5 brand mentions, "not affiliated" disclaimer.

## 6. Open decisions (stop rule – awaiting product owner)

| ID | Topic | Options | Recommendation | Blocks |
|---|---|---|---|---|
| D1 | Firefox minimum version: SPEC says 128. `data_collection_permissions` needs 140, and Ed25519 needs 129. | (a) Keep 128: older versions ignore the key, and M12 stays hidden below 129. (b) Raise to 140 (current ESR). | **(b) 140** – **decided 2026-12-01: 140** (SPEC A26). | – |
| D2 | Scriptlets from **subscribed** lists (M16) on CWS | (a) As specified: only catalog scriptlets with plain-string parameters, plus a pre-release inquiry with CWS One Stop Support. (b) Disable list-subscription scriptlets in the Chrome build. (c) Disable them everywhere. | **(a)**; if CWS answers negatively → (b). | **Decided 2026-12-01: (a)** – inquiry text `docs/store/cws-inquiry.md`, sent by the maintainer. |
| D3 | GPL-3.0 vs App Store (FSF/VLC precedent). Own code can carry a GPLv3 §7 additional permission; GPL-only third-party lists (uBO filters) cannot. | (a) Add an App Store exception to our license + ship only lists that are not GPL-only (EasyList via CC-BY-SA option, URLhaus) in the Safari build. (b) Postpone Safari. | **Decided 2026-12-01: (a)** – `COPYING.APPSTORE` (draft, legal review D7); compiler excludes GPL-only third-party lists from the Safari build. |
| D4 | Domain `filters.syntaxshield.de` for M12: does it exist, and who operates it (needed for the privacy policy)? | – | **Decided 2026-12-01: GitHub Pages** `https://jc13376099.github.io/syntaxshield/`. |
| D6 | The ❌ cells are platform gaps, not policy bans: Safari has no `storage.managed` (M19); Firefox has no `getMatchedRules` (S1 blocked status; the overview itself works, A29). | (a) Accept: the features are hidden on those browsers and documented. (b) Find workarounds (e.g. Safari configuration through the native app). | **Decided 2026-12-01: (a)** |
| D5 | Trademark register search for "SyntaxShield" (DPMA/EUIPO) | – | Do it before the first store submission. | Store submission |

Everything else is ✅ or 🟡 with an adaptation that has been incorporated. Building Release 1 (M1–M14) can proceed. D1 only changes a manifest value.

## 7. Review #2 – diff (2026-12-01)

Result: **no policy or limit change; no cell in sections 2–4 changed.** Decisions D2, D3, D4 and D6 were made after this review (section 6, SPEC A33); D5 and D7 remain open.

| Source | Change | Impact |
|---|---|---|
| CWS program policies, MV3 requirements, RHC, user data FAQ, Limited Use, spam FAQ, quality, IP | Unchanged. Clarified: consent for data handling must be obtained in the extension's own UI. | M12 opt-in toggle already does this. |
| Chrome DNR reference | Limits unchanged (100/50/30k+pool/30k/5k unsafe/5k session/1,000 regex/5k disabled; getMatchedRules 20 per 10 min). `topUrl` in `testMatchOutcome` also 145+. | None. |
| Chrome `browser.*` namespace (Chrome 148) | All APIs also exposed as `browser.*`; promise-returning `onMessage` listeners. | A13 shim (`browser ?? chrome`) picks up the native object; no change. |
| Chrome permissions API | `permissions.addHostAccessRequest()` (133+) not recorded in #1. | Optional future UX: request site access from the extensions menu (feature-detected). Not needed for R1. |
| **chromestatus 5107498989256704** | **Proposed:** newly installed extensions get host access "On click" instead of "All sites" by default. Enterprise notice in Chrome 160; shipping 2027, no milestone yet. Force-installed extensions exempt. | **No effect:** the store build has no required `host_permissions` and no manifest `content_scripts`; DNR block/allow needs no host access; redirect/removeparam already required a runtime grant (A11). Access granted via Chrome's own menu is picked up (`permissions.onAdded/onRemoved` → re-apply). **Rule: never add required host permissions or manifest content scripts to the store build.** Recheck the entry and the Chrome 160 enterprise notes before submission; manual check on Canary added to `docs/manual-checklist.md`. |
| CWS skip-review | Opt-in now also via the Publish API. | None. |
| Opera acceptance criteria, MV3 blog, forum | Unchanged. Noted details: no unused files, toolbar button only as a shortcut to the main function. | None (we ship no unused files; popup is the main function). |
| AMO policies | December 2026 policy is now live (preview URL 404). Content as recorded. | None. |
| Firefox data-consent docs | Existing add-ons still exempt (date TBA); we submit as new → `["none"]` required, already set. | None (D1 confirmed). |
| Firefox DNR (source 161.0.1, ESR 140) | Limits unchanged; `getMatchedRules` (bug 1745765) and badge count (bug 1745772) still not implemented. | A10, A15, D6, S1 ❌ unchanged. |
| Firefox enterprise 3rdparty | Now also lists Firefox Enterprise 149+; macOS plist type caveats. | None. |
| Edge developer policies | Unchanged. | None. |
| Edge publishing page | Partner Center privacy page: single purpose, per-permission justification, "remote code?" declaration, data-usage certification, privacy-policy URL. | Answer "No" to remote code (lists and quick fixes are data); use the justifications in `docs/permissions.md`. |
| Edge 3rdparty policy docs | Still only Q&A, no official docs. | M19 Edge stays 🟡. |
| web-ext 10.8.0 | Docs say Node 22+ (npm `engines` says 20+). | Our `engines` and reviewer notes already require Node 22+. |
| Firefox for Android, Edge for Android | Unchanged. | M22 unchanged. |

Failed or replaced URLs: AMO preview (404, merged), old Edge policy URL (404), CWS misleading-behavior page (404), chromestatus HTML (JS app; read via JSON API).

## Review history

| Review | Date | Changes |
|---|---|---|
| #1 | 2026-12-01 | Initial review |
| #2 | 2026-12-01 | Pre-submission repeat (Chrome, Opera, Firefox, Edge). **No verdict changed.** New notes: Chrome on-click default for new installs (proposed, no effect), `browser.*` namespace in Chrome 148 (A13 shim still valid), `permissions.addHostAccessRequest` (Chrome 133+), skip-review opt-in via Publish API, AMO December policy live, Edge Partner Center privacy declarations, web-ext 10 docs say Node 22+. Details: section 7. |
