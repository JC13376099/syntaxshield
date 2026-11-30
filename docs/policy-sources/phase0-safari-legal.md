# Phase 0: Safari, Policy, Legal and License Review for SyntaxShield

Project: SyntaxShield, a GPL-3.0-or-later Manifest V3 ad and tracker blocker with no telemetry, built by a German developer.
Retrieval date for every source below: **2026-12-01**. All statements are short paraphrases. This is a technical research note, not legal advice.

Verdict scale: **allowed** / **allowed with condition** / **not allowed** / **unclear**.

---

## 1. Apple: App Store Review Guidelines and Safari Web Extensions

### 1.1 App Store Review Guidelines
Source: https://developer.apple.com/app-store/review/guidelines/. The text was read up to about 100k of 114k characters, and the "last updated" date was not visible in the fetched text.

| Section | Paraphrase | Relevance / verdict |
|---|---|---|
| 2.5.2 | Apps must be self-contained. They may not download, install or execute code that adds or changes features (narrow exception for educational apps). | Filter lists and quickfix JSON are **data**, so updating them is fine. Scriptlets and other JS must ship **inside the bundle**; no remote JS. **Allowed with condition.** |
| 4.4.2 (Safari extensions) | Must run on the current Safari version, must not interfere with system or Safari UI, must not contain malicious or misleading code, and should not claim access to more websites than needed. | A blocker needs `<all_urls>`, which is justified by its function and should be explained in the description. **Allowed with condition.** (Correction: Safari extensions are covered by 4.4.2, not 2.5.x. 2.5.18 covers display advertising.) |
| 4.2 | Minimum functionality: an app must be more than a repackaged website. | The container app needs at least an onboarding/settings screen explaining how to enable the extension. **Allowed with condition.** |
| 5.1.1 | Every app needs a privacy policy link in App Store Connect and inside the app. The policy must cover what is collected, how it is used, retention and deletion. | A privacy policy is required **even without data collection**. **Allowed with condition.** |
| 5.1.2 | Personal data may be used or shared only with permission. Tracking requires ATT. | No tracking, so not triggered. |
| 5.2 / 5.2.1 | Use only content you own or are licensed to use. No third-party trademarks without permission, and no copycat names or metadata. | Do not use uBlock, AdGuard, ABP or AdBlock names or logos in the name, icon or keywords. Factual attribution of filter lists is fine. **Allowed with condition.** |

### 1.2 Safari Web Extension technical facts

Apple sources:
- https://developer.apple.com/documentation/safariservices/blocking-content-with-your-safari-web-extension (read as .md)
- https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility (read as .md)
- https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari (read as .md)

MDN browser-compat-data (BCD), main branch:
- https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/declarativeNetRequest.json
- https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/scripting.json
- https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/storage.json
- https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/manifest/background.json
- https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/action.json

Apple forum: https://developer.apple.com/forums/thread/756931 (accepted answer by an account with an Apple Staff "Engineer" badge, June 2024).

| Topic | Finding | Source |
|---|---|---|
| DNR general | Safari has DNR since 15. Action types: `block`, `allow`, `upgradeScheme`, `allowAllRequests` (main_frame only), `redirect` (15.4+), `modifyHeaders` (16.4+). `redirect` and `modifyHeaders` need `declarativeNetRequestWithHostAccess` plus a per-site user grant. | Apple "Blocking content" |
| DNR conditions | Apple lists only `domainType`, `excludedResourceTypes`, `isUrlFilterCaseSensitive`, `regexFilter` and `resourceTypes` as supported RuleCondition keys, although its own sample uses `urlFilter`. `requestDomains`, `initiatorDomains` and `excludedRequestDomains` are not listed. | Apple "Blocking content". **Unclear: verify on a real Safari build.** |
| DNR resource types | `main_frame`, `sub_frame`, `stylesheet`, `script`, `image`, `font`, `xmlhttprequest`, `ping`, `media`, `websocket`, `other` | Apple "Blocking content" |
| Total rule limit | DNR rules are translated into WebKit content-blocker rules, so the content-blocker limit of **150,000 rules** applies. | Apple forum 756931 (staff answer). Not found in Apple reference docs, so treat as **semi-official**. |
| Rulesets | 100 static rulesets, 50 enabled rulesets | Apple forum 756931 |
| Dynamic + session rules | 30,000 (the answer does not say whether this is a combined or separate budget) | Apple forum 756931. BCD: Safari exposes `MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES` (16.4) but **not** the separate `MAX_NUMBER_OF_DYNAMIC_RULES` / `MAX_NUMBER_OF_SESSION_RULES` constants. |
| `GUARANTEED_MINIMUM_STATIC_RULES` | Not supported in Safari | BCD |
| `updateStaticRules` (disable individual static rules) | **Not supported** in Safari (WebKit bug 261039) | BCD |
| `updateDynamicRules` / `updateSessionRules` | Safari 15.4 | BCD and Apple |
| `getMatchedRules` | Safari 15.4 (Apple lists it as supported). Firefox: not supported. | BCD and Apple |
| `onRuleMatchedDebug`, `testMatchOutcome` | Not supported in Safari | BCD |
| `setExtensionActionOptions` (`displayActionCountAsBadgeText`) | Safari 16.4. BCD lists the `options` member at 16.4 but has no separate entry for `displayActionCountAsBadgeText`. **Verify on device.** | BCD and Apple |
| `isRegexSupported` | Safari 15 | BCD |
| Cosmetic filtering | Per Apple staff, hiding page elements is currently possible only via Safari Content Blockers, not DNR. Cosmetic CSS must come from content scripts or `insertCSS`, or from a separate native content-blocker extension. | Apple forum 756931 |
| `scripting.registerContentScripts` | Safari 16.4 (also `getRegistered…`, `update…`, `unregister…`) | Apple compatibility page and BCD |
| `RegisteredContentScript.world: "MAIN"` | Safari 16.4 (Chrome 102, Firefox 128) | BCD |
| `scripting.ExecutionWorld` enum | Safari 15.4 to before 27.2: the values work but are not exposed on the `scripting` object. Full support from 27.2. | BCD. Pass the string `"MAIN"` instead of `chrome.scripting.ExecutionWorld.MAIN`. |
| `executeScript` `world` | Safari 15.4. `injectImmediately` is not supported; scripts are always injected immediately. | BCD and Apple |
| `scripting.insertCSS` | `origin`, `allFrames` and `frameIds` are not supported | Apple compatibility page |
| `storage.managed` | **Not supported** in Safari (macOS or iOS) | BCD |
| MDM for Safari extensions | Declarative config `com.apple.configuration.safari.extensions.settings` (`ManagedExtensions`). It can set State, Private Browsing, and allowed/denied domains. Requires iOS/iPadOS 18+ or macOS 15+ on **supervised** devices. Apple does not document passing custom settings to the extension. | https://support.apple.com/guide/deployment/depff7fad9d8/web and https://developer.apple.com/documentation/devicemanagement/safariextensionsettingsmanagedextensionsobject |
| Background | `service_worker` is supported from Safari 15.4. `scripts` (event page) is supported in MV2 and MV3. `type: module` from 16.4. `preferred_environment` from Safari 18. On iOS the background must be non-persistent, and in MV3 all background pages are non-persistent. | BCD and Apple compatibility page |
| Storage quota | `storage.local` is limited to 5 MB unless the `unlimitedStorage` permission is used (unlimited from Safari 16). `storage.session` from 16.4. `storage.sync` does not sync. | Apple compatibility page |
| `webRequest` | Blocking is not supported. `webRequest` is not available on iOS. | Apple compatibility page |
| `update_url` | Not supported; updates ship via the App Store | Apple compatibility page |
| Namespaces | Safari supports both `chrome.*` and `browser.*` and both callbacks and Promises | Apple compatibility page |
| Badge | `action.setBadgeText` from 15.4. `setBadgeBackgroundColor` exists but has no effect. `setBadgeTextColor` is not supported. | BCD |
| Packager | `xcrun safari-web-extension-packager <path>` (formerly `safari-web-extension-converter`). Options include `--project-location`, `--rebuild-project`, `--app-name`, `--bundle-identifier`, `--swift`/`--objc`, `--ios-only`/`--macos-only`, `--copy-resources`, `--no-open`, `--no-prompt` and `--force`. It warns about unsupported manifest keys. A web-based packager also exists in App Store Connect. | Apple "Packaging…" |

**Design implications:**
- Budget about 150k DNR rules in total. Generate static rulesets per list, keep dynamic and session rules under 30k, and do not rely on `updateStaticRules`.
- Use `"world": "MAIN"` as a string literal.
- Do not rely on `storage.managed` in Safari.
- Use `unlimitedStorage` if compiled data exceeds 5 MB.

### 1.3 GPL-3.0 and the App Store: risk
- FSF, 2010-05-25 (https://www.fsf.org/news/2010-05-app-store-compliance): the FSF said App Store terms add restrictions forbidden by the GPL (GPLv2 §6). Apple removed GNU Go instead of changing its terms.
- In the 2010 VLC case, a VLC copyright holder objected and VLC was pulled (e.g. https://www.computerworld.com/article/1347653/gplv2-blocks-vlc-from-apple-s-app-store.html, https://mailman.videolan.org/pipermail/vlc-devel/2010-October/076879.html). VLC later returned after relicensing to MPL/LGPL.
- Current Apple Standard EULA (https://www.apple.com/legal/internet-services/itunes/dev/stdeula/, section a): it forbids redistribution, sublicensing, reverse engineering and modification, **but** excludes cases where the license terms of included open-source components permit otherwise. The preamble allows the developer to supply a **custom EULA** instead.
- **Verdict: unclear (legal risk).** If SyntaxShield's own code is distributed by its sole copyright holder, the holder can grant permission themselves. Mitigation: add a GPLv3 §7 additional permission for App Store distribution and/or a custom EULA stating GPL terms prevail.
- Third-party GPL code (uBO scriptlets, AdGuard scriptlets/tsurlfilter, GPL filter lists) **cannot** receive such an exception from us. Those copyright holders could object, as in the VLC case. Lower-risk options:
  - Write own scriptlets, or use permissively licensed ones.
  - For filter lists, rely on CC BY-SA (EasyList), CC BY (Fanboy) or MIT/CC0 (URLhaus) instead of GPL-only lists.
  - Or ask the upstream projects for permission.
- uBO itself is not in the Mac App Store; note that uBO Lite (GPL) is distributed there by the same author, who holds the copyright himself.

---

## 2. Filter list licenses and download URLs

| List | License (source checked) | Raw download URL | Verdict |
|---|---|---|---|
| **EasyList** | Dual **GPL-3.0-or-later OR CC BY-SA 3.0+** ("unless otherwise noted"). Attribution: "The EasyList authors (https://easylist.to/)". Sources: https://easylist.to/pages/licence.html (undated); list header `Licence:` points there (version 202611302335). | https://easylist.to/easylist/easylist.txt (mirror: https://ublockorigin.github.io/uAssets/thirdparties/easylist.txt) | Allowed with attribution |
| **EasyPrivacy** | Same dual license; the licence page names it explicitly | https://easylist.to/easylist/easyprivacy.txt (mirror: https://ublockorigin.github.io/uAssets/thirdparties/easyprivacy.txt) | Allowed with attribution |
| **EasyList Germany** | Dual GPL-3.0+ / CC BY-SA 3.0 per https://github.com/easylist/easylistgermany README and the easylist.to licence page | https://easylist.to/easylistgermany/easylistgermany.txt | Allowed with attribution |
| **Fanboy's Annoyance List** | List header: `License: http://creativecommons.org/licenses/by/3.0/` (**CC BY 3.0**; version 202611302235). The easylist.to licence page does not name it among the dual-licensed lists. | https://secure.fanboy.co.nz/fanboy-annoyance.txt (uBO mirror: https://ublockorigin.github.io/uAssets/thirdparties/easylist-annoyances.txt) | Allowed with attribution |
| **EasyList Cookie List** | List header: **CC BY 3.0** | https://secure.fanboy.co.nz/fanboy-cookiemonster.txt (mirror: https://ublockorigin.github.io/uAssets/thirdparties/easylist-cookies.txt) | Allowed with attribution |
| **uBlock filters (uAssets)** | **GPL-3.0** (https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/LICENSE; list header points there) | https://ublockorigin.github.io/uAssets/filters/filters.txt (also `badware.txt`, `privacy.txt`, `unbreak.txt`, `quick-fixes.txt` in the same folder) | Allowed (GPL-compatible). App Store risk, see 1.3. |
| **Malware: URLhaus filter (malware-filter / curbengh)** | Repo: **MIT + CC0** (LICENSE and LICENSE-CC0.md). Upstream URLhaus data is CC0. Not endorsed by abuse.ch. Source: https://gitlab.com/malware-filter/urlhaus-filter/-/raw/main/README.md | uBO "online" variant: https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-online.txt (mirrors: https://curbengh.github.io/malware-filter/urlhaus-filter-online.txt, https://malware-filter.pages.dev/urlhaus-filter-online.txt). AdGuard variant: `urlhaus-filter-ag-online.txt` on the same hosts. | Allowed |
| **AdGuard filters** | **GPL-3.0** (https://raw.githubusercontent.com/AdguardTeam/AdguardFilters/master/LICENSE; headers point there). Note: AdGuard Base (`2.txt`) **includes EasyList**. | Base: https://filters.adtidy.org/extension/ublock/filters/2.txt · German: https://filters.adtidy.org/extension/ublock/filters/6.txt · Tracking Protection: https://filters.adtidy.org/extension/ublock/filters/3.txt (too large to fetch; ID per convention) · Cookie notices: https://filters.adtidy.org/extension/ublock/filters/18.txt (per uBO assets.json) | Allowed (GPL). App Store risk. |
| **uBlock Origin code/scriptlets** | **GPL-3.0** (https://raw.githubusercontent.com/gorhill/uBlock/master/LICENSE.txt) | n/a | Allowed with condition: the combined work must be GPL-3.0 (fine for GPL-3.0-or-later; ours is effectively GPL-3.0). App Store risk. |
| **@adguard/scriptlets** | **GPL-3.0** (https://raw.githubusercontent.com/AdguardTeam/Scriptlets/master/LICENSE) | n/a | Same as above |
| **@adguard/tsurlfilter** | **GPL-3.0** (https://raw.githubusercontent.com/AdguardTeam/tsurlfilter/master/LICENSE) | n/a | Same as above |

**Notes:**
- Including **CC BY-SA 3.0 / CC BY 3.0** lists as separate data files alongside a GPL program is mere aggregation. Keep the license notices and attribution in a `THIRD_PARTY_NOTICES` file and in the UI.
- Converted DNR JSON is an adaptation of the list, so keep the same license and attribution. For EasyList, choose the GPL branch to stay uniform.
- FSF considers CC BY-SA 4.0 one-way compatible with GPLv3, and CC BY 4.0 compatible (https://www.gnu.org/licenses/license-list.html). 3.0 versions were not stated in the fetched portion. EasyList's "or later" clause permits using CC BY-SA 4.0.
- The GPL-3.0-only parts (uBO, AdGuard) mean the combined distribution is effectively GPL-3.0. That is compatible with our "or later" licensing of our own files.

---

## 3. Libraries

| Library | License (npm registry `latest`, checked 2026-12-01) | Notes | GPL-3.0+ compatible? |
|---|---|---|---|
| webextension-polyfill | MPL-2.0 | **Archived on 2026-07-30**, read-only. The README says no further updates because Chrome adopted the `browser` namespace. It is a no-op on Safari. (https://github.com/mozilla/webextension-polyfill) | Compatible (MPL-2.0 §3.3), but **not recommended because it is unmaintained**. Use `browser.*` with a small `globalThis.browser ?? globalThis.chrome` shim. |
| @noble/ed25519 | MIT (v3.2.0) | — | Yes |
| tweetnacl | Unlicense (v1.0.3) | — | Yes (FSF: Unlicense is GPL-compatible) |
| WXT | MIT (v0.21.5) | — | Yes |
| Vite | MIT (v8.4.0) | — | Yes |
| Vitest | MIT (v5.1.2) | — | Yes (dev only) |
| @playwright/test | Apache-2.0 (v1.65.1) | — | Yes with GPLv3 (not GPLv2), per FSF |
| axe-core | MPL-2.0 (v4.14.1) | Dev/test only | Yes via MPL-2.0 §3.3 secondary-license clause (unless marked "Incompatible With Secondary Licenses", which axe-core is not known to be; **verify file headers**) |

**WebCrypto Ed25519** (source: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/SubtleCrypto.json):

| Browser | sign / verify / generateKey / importKey / exportKey with Ed25519 |
|---|---|
| Chrome / Edge | 137 |
| Firefox | 129 |
| Safari | 17 (note: produces randomized signatures per a draft spec instead of deterministic RFC 8032 signatures; **verification of standard signatures is unaffected**) |

- SubtleCrypto requires a secure context. Extension pages and service workers qualify, and it is available in workers.
- **Verdict:** use native `crypto.subtle.verify('Ed25519', …)` for quickfix signature verification. Keep @noble/ed25519 (MIT) only as an optional fallback for older browsers. Minimum versions: Chrome 137, Firefox 129, Safari 17.

---

## 4. Germany/EU law

### 4.1 §25 TDDDG (storage on the end device)
Source: https://www.gesetze-im-internet.de/ttdsg/__25.html. The law is now titled "Telekommunikation-Digitale-Dienste-Datenschutz-Gesetz (TDDDG)".
- **Abs. 1:** Storing or reading information on the end device requires consent based on clear and comprehensive information (per the GDPR).
- **Abs. 2 Nr. 2:** No consent is needed if storage or access is **strictly necessary** ("unbedingt erforderlich") for the provider to deliver a digital service **explicitly requested** by the user.

DSK guidance: "OH Digitale Dienste", Version 1.2, November 2024 (https://datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf):
- **Rn. 21:** §25 is technology-neutral and covers every technique for storing or reading information. Rn. 21 and the surrounding text also cover Web Storage. Personal data is not required.
- **Rn. 22:** Outside websites, **automatic update functions of software** can involve storing or reading information that requires consent under Abs. 1.
- **Rn. 70:** Whether the user requested the service is judged from objective actions, such as **installing an app**. That act alone does not cover every feature.
- **Rn. 74, 76:** The "basic service" (Basisdienst) is what the user requests by using the service. Additional features count as requested only when they are actually used.
- **Rn. 94, 95:** Strict necessity is assessed granularly per feature: whose interests the storage serves, when it starts (only once the feature is used), what information is stored, and for how long.

Verdicts:
- **Storing user settings, allowlists and compiled rules in extension storage** for the blocking function the user installed and configured: **allowed (exception §25 Abs. 2 Nr. 2)**. Condition: store only what the function needs, keep it local, and set no identifiers.
- **Automatic quickfix/filter download that stores data:** **allowed with condition / partly unclear.** Filter updates serve the user's own interest in the core blocking function, which supports the exception. However, DSK Rn. 22 flags auto-update functions specifically. Mitigation:
  - Describe the updates in the onboarding and the privacy policy.
  - Provide a toggle for "automatic filter updates" (on by default, with notice), or make it opt-in in the EU build if you want zero risk.
  - Never store or send an install ID.

### 4.2 GDPR: privacy policy for the quickfix fetch
- The IP address the project server receives is personal data for the server operator if legal means to identify the user exist. Source: CJEU C-582/14 **Breyer**, 19 Oct 2016, ECLI:EU:C:2016:779 (curia press release 112/16; summary at https://www.lto.de/recht/hintergruende/h/eugh-c-582-14-ip-adressen-personenbezogene-daten-verarbeitung-speicherung).
- **Art. 13 GDPR** (https://dsgvo-gesetz.de/art-13-dsgvo/) requires the policy to state:
  - the controller's identity and contact details
  - purposes and legal basis, with the legitimate interest named when relying on Art. 6(1)(f)
  - recipients, such as the hoster or CDN
  - third-country transfers
  - storage duration
  - data subject rights, including the right to object under Art. 21
  - the right to complain to a supervisory authority
- **Verdict: allowed with condition.** The privacy policy (also required by Apple 5.1.1 and by the Chrome and Firefox stores) must state:
  - The extension fetches the quickfix JSON (and filter lists from third-party hosts: easylist.to, fanboy.co.nz, GitHub Pages, GitLab Pages, filters.adtidy.org, pages.dev).
  - Those servers technically process the IP address, user agent and time.
  - Legal basis: Art. 6(1)(f), for secure and current blocking function and protection against abuse.
  - The log retention period.
  - The hoster as processor (with an Art. 28 data processing agreement), or the third-party hosts as independent controllers.
  - That no other data is collected.
- Also: German law (§5 DDG) requires an imprint (Impressum) if the project website is commercial or business-like. This was not verified this session.

---

## 5. Trademarks and the name "SyntaxShield"

| Mark | Owner / evidence | Source |
|---|---|---|
| Adblock Plus, ABP, Acceptable Ads | eyeo GmbH / Ad-IP GmbH & Co. KG (USPTO ADBLOCK PLUS reg. 4680485) | https://blog.adblockplus.org/blog/adblock-plus-trademarks, https://trademarks.justia.com/858/35/adblock-85835917.html |
| AdGuard | AdGuard Software Limited, Cyprus (USPTO reg. 4671719 and 6594499) | https://trademarks.justia.com/904/82/adguard-90482674.html, https://trademark.justia.com/owners/adguard-software-limited-5834603 |
| AdBlock | Conflicting records. BetaFish filings are partly abandoned. AdBlock Inc. (formerly BetaFish) was acquired by eyeo in 2021. Treat it as protected or claimed. | https://trademarks.justia.com/owners/betafish-incorporated-2436637, https://trademarks.justia.com/857/42/adblock-85742426.html |
| uBlock / uBlock Origin | No registration found in this search. It is the established name of Raymond Hill's project. Avoid it as an unregistered mark and for passing-off/UWG reasons. | https://github.com/gorhill/uBlock |

- **Verdict:** **allowed with condition.** Do not use these names or logos in the product name, icon or store keywords.
  - Factual nominative mentions are fine, e.g. "uses EasyList; compatible with uBlock Origin filter syntax".
  - Apple 5.2.1 also prohibits misleading use of third-party marks.
- **"SyntaxShield" collision check:**
  - Web search for "SyntaxShield" found no existing product or extension.
  - A similar name exists: **"SYNTEX Privacy Shield"**, a Firefox add-on by SYNTEX Security (https://addons.mozilla.org/en-US/firefox/addon/syntex-privacy-shield/), last updated in September 2025. It is a privacy/threat-detection tool in the same product class.
  - **Verdict: unclear (low to moderate risk of confusion).** A register search was **not** performed (DPMA DPMAregister, EUIPO eSearch/TMview, USPTO). Run a register search for "SYNTAXSHIELD" / "SYNTEX" in Nice class 9 (and 42) before publishing.

---

## 6. Summary of non-"allowed" items

| Item | Verdict |
|---|---|
| GPL code (own and third-party) in the Mac/iOS App Store | **Unclear (legal risk).** Our own code is fine with a §7 additional permission or custom EULA. Third-party GPL code (uBO/AdGuard scriptlets, tsurlfilter, GPL-only lists) carries a VLC-style objection risk. |
| Safari DNR condition keys (`requestDomains`, `initiatorDomains`, `urlFilter`) | **Unclear.** Apple's docs list a reduced set; test on device. |
| Exact Safari limits (150k total, 30k dynamic/session) | Only from an Apple-staff forum answer. **Semi-official.** |
| `displayActionCountAsBadgeText` on Safari | **Unclear** (BCD only lists `options` at 16.4); test on device. |
| `storage.managed` on Safari | **Not available.** MDM only controls on/off and domains. |
| `updateStaticRules` on Safari | **Not available** |
| webextension-polyfill | Allowed (license), but **archived/unmaintained**, so do not use it |
| Auto-update of quickfix JSON under §25 TDDDG | **Allowed with condition / partly unclear** (DSK Rn. 22). Disclose it and offer a toggle. |
| "SyntaxShield" name | **Unclear** until a DPMA/EUIPO register search is done. A similar name, "SYNTEX Privacy Shield", exists on AMO. |
