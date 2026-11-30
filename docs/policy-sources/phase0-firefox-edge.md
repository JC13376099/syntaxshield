# Phase 0: Firefox / Edge store-policy and API review for SyntaxShield

Retrieval date for every source below: **2026-12-01** (all fetched live during this review; nothing answered from memory).
Extension profile assumed: MV3, GPL-3.0, no telemetry, network blocking only via declarativeNetRequest (DNR), bundled build, possibly remote filter-list / signed JSON rule data, optional scriptlets via `scripting` MAIN world, `storage.managed`, context menus, optional host permissions.

Verdict legend: **allowed** / **allowed with condition** / **not allowed** / **unclear**.

---

## 1. Firefox AMO Add-on Policies

Sources:
- S1 https://extensionworkshop.com/documentation/publish/add-on-policies/ (current page; banner says policies are being updated on **Dec 1, 2026**, i.e. today)
- S2 https://extensionworkshop.com/documentation/publish/add-on-policies-preview-2026-12/ (the policy text taking effect 2026-12-01)
- S3 https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/
- S4 https://blog.mozilla.org/addons/2025/10/23/data-collection-consent-changes-for-new-firefox-extensions/ (seen via search snippet)
- S5 https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/manifest/browser_specific_settings.json
- S6 https://raw.githubusercontent.com/mozilla/addons-linter/master/src/messages/manifestjson.js

Note: WebFetch truncated S1/S2 at ~100k chars; sections 1-8 headings and the relevant rule bodies were read; the tail of S2 (after 6.2.2.3) was partially read via offset. No ad-blocker-specific clause was found in the readable text.

| # | Topic | Source / section | Paraphrase | Verdict |
|---|---|---|---|---|
| 1.1 | Remote code | S1/S2 §4 "Development Practices", item 2 | Add-ons must be self-contained and must not load remote code for execution. Must not weaken page security headers (CSP) (item 4). | **allowed** (we ship all JS in package) |
| 1.2 | Remote filter lists / signed JSON rule data | S1/S2 §4 + §6 | Policy text does not mention remote data, config or filter lists; only remote *code* execution is banned. Data fetched must not be executable. Fetching lists sends no user data if requests carry no identifiers. | **allowed with condition**: data only (JSON/rules, never JS or scriptlet code bodies), turned into DNR rules via `updateDynamicRules`; scriptlet code must be bundled, remote lists may only reference bundled scriptlets by name. Request should carry no user identifiers. Explicit wording absent, so a reviewer note is advisable. |
| 1.3 | Source code submission (bundler/minifier) | S2 §3.1 "Source Code Submission" | Transpiled/minified/machine-generated code allowed, but Mozilla needs the pre-processing source, plus build instructions to reproduce the package. Dependencies must be included or fetched only via official package managers during build. Build tools unsupported by maintainers are not accepted. Obfuscation prohibited; minification for size permitted. Reviewers may ask for refactoring. | **allowed with condition**: upload source zip + README with exact build steps (Node/npm versions, `npm ci`, build command), lockfile, reproducible output identical to submitted XPI. |
| 1.4 | Data collection & consent | S2 §6, §6.1, §6.2.1, §6.2.2 | Transmission only as needed for functionality; ancillary data and search terms not allowed. For Firefox 140+ using built-in consent, manifest must accurately declare data practices, **including declaring that no data is collected**. For <=139 or no built-in consent, a custom post-install consent screen is required if data is collected. Personal data needs explicit opt-in. | **allowed with condition**: declare `"required": ["none"]`; no telemetry. |
| 1.5 | `data_collection_permissions` key | S3; S5; S4; S6 | Path: `browser_specific_settings.gecko.data_collection_permissions`. Fields `required` (array) and `optional` (array). `"none"` is valid only in `required` and must be exclusive (linter `NONE_DATA_COLLECTION_IS_EXCLUSIVE`). Supported from **Firefox desktop 140** and **Firefox for Android 142** (BCD). **Mandatory for all new extensions submitted to AMO from 2025-11-03**; existing add-ons will need it later (no date given). Missing key -> linter `MISSING_DATA_COLLECTION_PERMISSIONS`, submission blocked. Once used, must be kept in all later versions. | **allowed (mandatory)** |
| 1.6 | strict_min_version 128 vs. key added in 140 | S3 | S3 recommends `strict_min_version` 140 (gecko) / 142 (gecko_android) for collecting extensions; the custom-consent duty for <=139 applies only to extensions that collect data. A no-data extension on 128-139 is not addressed. Older Firefox ignores the unknown key. Unverified: addons-linter may emit a min-version warning for the key with min 128 (not tested). | **allowed with condition** (recommend raising to 140 to avoid any ambiguity; see section 3) |
| 1.7 | Permissions | S2 §4 item 1; §1.1 | Request only needed permissions. Unexpected features that change content/defaults must be disclosed and opt-in. | **allowed with condition**: ad blocking is the declared primary function; keep host permissions optional where possible. |
| 1.8 | Monetization | S2 §7 (7.1-7.3) | Injected ads must be labelled; crypto mining prohibited; injecting affiliate tags into web content/redirects not permitted. | **allowed** (n/a for us; never add "acceptable ads for pay" redirects/affiliate) |
| 1.9 | Ad-blocker-specific rules | S1/S2 | None found in readable text. | **unclear** (no specific rule; treat as normal extension) |

Exact manifest snippet for "no data collected" (S3):

```json
"browser_specific_settings": {
  "gecko": {
    "id": "syntaxshield@<your-domain>",
    "strict_min_version": "140.0",
    "data_collection_permissions": {
      "required": ["none"]
    }
  }
}
```

---

## 2. MDN / Firefox declarativeNetRequest

Sources:
- D1 https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest (sections "Permissions", "Static ruleset limits", "Dynamic and session-scoped rule limits", "Testing")
- D2 MDN constant pages under .../declarativeNetRequest/<CONSTANT> and their raw source https://raw.githubusercontent.com/mdn/content/main/files/en-us/mozilla/add-ons/webextensions/api/declarativenetrequest/<constant>/index.md
- D3 https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/declarativeNetRequest.json (BCD; feeds MDN compat tables, which did not render in WebFetch)
- D4 Firefox source, authoritative defaults: https://raw.githubusercontent.com/mozilla-firefox/firefox/{release,esr140,esr128,main}/toolkit/components/extensions/ExtensionDNRLimits.sys.mjs (release branch version.txt = 161.0.1; esr128 = 128.14.1)
- D5 https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest/RuleAction
- D6 .../getMatchedRules, .../setExtensionActionOptions, .../isRegexSupported, .../getAvailableStaticRuleCount (MDN)

### 2.1 Firefox limits (D4 = Firefox source; identical on esr128, esr140, release, main)

| Constant | Firefox value | Source note |
|---|---|---|
| MAX_NUMBER_OF_STATIC_RULESETS | **100** | D4. MDN page D2 still says 50 (stale / Chrome's pre-120 value) |
| MAX_NUMBER_OF_ENABLED_STATIC_RULESETS | **20** | D4. MDN page D2 says 10 (stale) |
| GUARANTEED_MINIMUM_STATIC_RULES | **30 000** | D4 (MDN page only states Chrome value 30000) |
| Global static limit | not enforced: `MAX_GLOBAL_NUMBER_OF_STATIC_RULES = 300000` is commented out with TODO Bug 1803370 | D4. Effectively an extension cannot exceed 30 000 enabled static rules in Firefox |
| MAX_NUMBER_OF_DISABLED_STATIC_RULES | **5 000 per ruleset** (Firefox 128+) | D2, D4, D3 |
| MAX_NUMBER_OF_DYNAMIC_RULES | **5 000** (Firefox 128+) | D2, D4; comment: may be increased (Bug 1894119) |
| MAX_NUMBER_OF_SESSION_RULES | **5 000** (Firefox 128+) | D2, D4 |
| MAX_NUMBER_OF_UNSAFE_DYNAMIC_RULES / _SESSION_RULES | **not supported** in Firefox (no safe/unsafe split) | D3 |
| MAX_NUMBER_OF_REGEX_RULES | **1 000**, counted **per ruleset** | D2 (per-ruleset wording), D4 (value) |
| MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES | 5 000 each until Firefox 127; deprecated | D2 |
| Limits are prefs | `extensions.dnr.*` prefs (e.g. `extensions.dnr.max_number_of_dynamic_rules`) | D4 |

Chrome/Edge for comparison (https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest, "Limits"): 100 static rulesets, 50 enabled, 30 000 guaranteed static, 30 000 dynamic (safe; Chrome 121+), 5 000 unsafe dynamic, 5 000 session, 5 000 unsafe session, 1 000 regex, 5 000 disabled static rules (across all rulesets), getMatchedRules quota 20 calls / 10 min. "Safe" = block, allow, allowAllRequests, upgradeScheme. BCD marks Edge as "mirror" of Chrome for all DNR entries (D3); no Microsoft-specific DNR limit page was found.

Design consequence: in Firefox, total dynamic budget is 5 000 (not 30 000). Remote filter lists converted to dynamic rules must fit in 5 000; large lists must ship as static rulesets (<= 30 000 enabled rules, <= 20 enabled rulesets, <= 1 000 regex per ruleset).

### 2.2 API support (D3 BCD, Firefox desktop; Firefox Android mirrors desktop)

| Feature | Firefox | Notes |
|---|---|---|
| declarativeNetRequest | 113 | |
| getAvailableStaticRuleCount | 113 | Returns rules still enable-able before the global limit; use instead of hardcoding (D1, D6) |
| isRegexSupported | 113 | Returns `{isSupported, reason}` with reasons `syntaxError` / `memoryLimitExceeded` (D6) |
| updateStaticRules / getDisabledRuleIds | 128 | |
| URLTransform.queryTransform (addOrReplaceParams, removeParams) | 113 | `replaceOnly` 113 |
| RuleAction redirect / modifyHeaders | 113 | |
| RuleCondition responseHeaders / excludedResponseHeaders | **not supported** | Chrome 128+ only |
| setExtensionActionOptions (incl. displayActionCountAsBadgeText, tabUpdate) | **not supported** | Chrome 88/89. Badge count must be computed by extension itself in Firefox |
| getMatchedRules | **not supported** | Chrome 84 (needs `declarativeNetRequestFeedback` or `activeTab` for the tab, D6) |
| onRuleMatchedDebug | **not supported** | Chrome unpacked only |
| testMatchOutcome | 113 | Firefox testing APIs require pref `extensions.dnr.feedback=true` (D1 "Testing") |
| Ruleset precedence | Firefox: after priority/action, session > dynamic > static (not portable) | D1 |

### 2.3 Permissions / host permissions (D1 "Permissions", D5)
- `declarativeNetRequest`: shown in install prompt; block and upgradeScheme work **without** host permissions.
- `declarativeNetRequestWithHostAccess`: not shown in prompt; all actions need host permissions.
- `redirect` and `modifyHeaders` **always** need host permission for the request URL, and (for non-navigation requests, i.e. not main_frame/sub_frame) also for the initiator. Without them matching rules are silently ignored (D5).
- `declarativeNetRequestFeedback`: needed for getMatchedRules/onRuleMatchedDebug (Firefox does not implement those two).
- Firefox MV3 host permissions (https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions, last modified 2026-04-21; https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/): up to Firefox 126 host permissions were not shown/granted at install; **from Firefox 127 `host_permissions` and content-script hosts are shown in the install prompt and granted at install**; new host permissions added by an update are not shown (bug 1893232); users can revoke any time, so extension must check with `permissions.contains` and re-request.

Verdict: DNR-only blocking **allowed**; redirect/removeparam/header rules **allowed with condition** (host permissions required; must handle revocation).

---

## 3. Scripting MAIN world, background, gecko settings, min version 128

Sources: BCD https://raw.githubusercontent.com/mdn/browser-compat-data/main/webextensions/api/scripting.json, .../manifest/background.json, .../api/storage.json, .../api/permissions.json, .../api/menus.json, .../manifest/optional_host_permissions.json, .../manifest/permissions.json; MDN https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts (last modified 2026-10-08); .../RegisteredContentScript (last modified 2026-11-29); Extension Workshop MV3 migration guide.

| Feature | Firefox desktop | Firefox Android | OK with strict_min_version 128? |
|---|---|---|---|
| scripting.registerContentScripts | 102 (MV3 since 101) | mirrors | yes |
| RegisteredContentScript.world / ExecutionWorld.MAIN | **128** | mirrors (128) | yes (exactly 128) |
| executeScript world MAIN | 128 | mirrors | yes |
| matchOriginAsFallback | 128 | mirrors | yes |
| persistAcrossSessions | 102 (any boolean since 105) | | yes |
| background.scripts (event page) | supported (MV3: non-persistent only) | | yes |
| background.service_worker | **not supported** | not supported | use `background.scripts` for Firefox; Chrome/Edge need `service_worker` -> separate manifests per target, or both keys (Firefox 121+ ignores service_worker when scripts present; behavior not re-verified here) |
| background.preferred_environment | 136 | | no (not needed) |
| DNR core | 113 | mirrors | yes |
| DNR separate dynamic/session limits, updateStaticRules | 128 | | yes |
| storage.managed | 57 (no Windows-registry backend, no schema enforcement; onChanged 101 per sub-entry, but MDN says restart required for changes) | **not supported** | yes (desktop only) |
| menus / contextMenus (alias) | menus 55 (perm 53), contextMenus alias 55 | **not supported** | yes (desktop only) |
| optional_host_permissions (manifest) | **128** (MV3) | mirrors | yes (exactly 128) |
| permissions.request | 55 (from popup since 75) | 120 | yes |
| data_collection_permissions | **140** | **142** | key ignored below 140; AMO wants it anyway |
| browser_specific_settings.gecko.id | 42 | | MV3 requires an explicit ID for AMO/managed storage; linter `MISSING_ADDON_ID` says it will become mandatory |

Verdict: **allowed with condition** - 128 is the lowest version where every needed feature exists (MAIN world, optional_host_permissions, DNR 128 limits). Recommendation: set `strict_min_version` to **140.0** so the built-in data-consent key is honoured and no custom consent fallback question arises; observed branch versions: release 161.0.1, esr140 exists, esr128 at 128.14.1.

---

## 4. Firefox enterprise policy 3rdparty -> storage.managed

Sources:
- E1 https://firefox-admin-docs.mozilla.org/reference/policies/3rdparty/ (current official admin reference)
- E2 https://mozilla.github.io/policy-templates/#3rdparty (legacy page; itself says docs moved to firefox-admin-docs)
- E3 https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/managed (last modified 2026-08-27)

Findings:
- Policy `3rdparty` passes config that extensions read via `storage.managed`. Firefox/ESR 68+. Keys/values are defined by the extension (E1).
- policies.json: `{"policies":{"3rdparty":{"Extensions":{"<addon-id>":{ ...object read by storage.managed... }}}}}` (E1).
- Windows: values under `Software\Policies\Mozilla\Firefox\3rdparty\Extensions`, a `REG_SZ`/`REG_MULTI_SZ` named after the extension ID; no type conversion (REG_DWORD -> 1/0), so supply JSON strings for typed values. Developer should ship an ADMX for GPO/Intune (E1).
- macOS: plist dict mirroring the JSON (E1).
- If 3rdparty has an entry, a native managed-storage manifest (`"type": "storage"`) for that extension is ignored (E1). Alternative provisioning: native manifest of type storage (E3).
- Firefox requires a **browser restart** for managed storage changes (E3); BCD: no Windows-registry backend for the Chrome-style path, no schema enforcement.
- Verdict: **allowed**; document both formats in admin docs; tolerate strings where booleans are expected.

---

## 5. Microsoft Edge Add-ons + enterprise

Sources:
- M1 https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies (canonical; the requested URL learn.microsoft.com/microsoft-edge/extensions/store-policies/developer-policies returned **HTTP 404**; ms.date 2026-07-24, updated 2026-08-13)
- M2 https://learn.microsoft.com/en-us/deployedge/microsoft-edge-manage-extensions-ref-guide (ExtensionSettings; updated 2026-06-15)
- M3 Microsoft Q&A / Tech Community threads (non-normative) for Edge 3rdparty path: https://learn.microsoft.com/en-us/answers/questions/1461058/microsoft-edge-extension-policy-setting-configurat and https://techcommunity.microsoft.com/discussions/edgeinsiderenterprise/managed-schema-for-an-edge-extension/4374468
- M4 https://www.chromium.org/administrators/configuring-policy-for-extensions/
- M5 https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest

| # | Topic | Source / section | Paraphrase | Verdict |
|---|---|---|---|---|
| 5.1 | Remote code | M1 §1.2.1 "Content security policies" | Code must comply with Edge extension CSP; must not download and run remote script inconsistent with described functionality. | **allowed** (no remote JS) |
| 5.2 | Obfuscation | M1 §1.1.7 | Obfuscated code not allowed, including externally fetched code/resources; may be asked to refactor unreadable code. No source-code-upload requirement mentioned. | **allowed with condition** (minify only, keep readable; optionally ship source maps / link to GPL repo) |
| 5.3 | **DNR rules (ad-blocker-specific)** | M1 §1.2 "Security" | DNR rules must be clearly declared within the extension and **should not be imported remotely unless necessary for functionality**. | **allowed with condition**: remote filter-list updates must be justified in certification notes and listing (keeping block lists current is the functionality); prefer static rulesets in package, remote updates as data only. Borderline wording -> partially **unclear**; recommend explaining in "Notes for certification". |
| 5.4 | Privacy policy | M1 §1.5.1, §1.5.2, §1.2 | Section 1.5 applies to extensions accessing personal information (web browsing activity counts). Must state data handling at install and keep a privacy policy specific to the product (not Microsoft's, Edge-focused). Partner Center validates privacy-policy URL reachability (release notes Jan 2026). | **allowed with condition**: provide a short privacy policy URL stating "no data collected/transmitted; filter-list downloads contain no user data". An ad blocker processes browsing URLs locally, so reviewers are likely to expect one. |
| 5.5 | Permissions | M1 §1.2, §1.6 | Request only permissions needed; no "future proofing" permissions. | **allowed with condition** |
| 5.6 | Single purpose / description | M1 §1.1.1, §1.1.2 | Single narrow purpose; accurately describe; must not reference other browsers in name/icon/listing. | **allowed with condition** (no "Chrome"/"Firefox" in listing text) |
| 5.7 | Testability | M1 §1.3.2 | If a server is required (filter-list host), it must be reachable during review. | **allowed with condition** |
| 5.8 | Advertising rules | M1 §1.10.3 | Applies to ads the extension *displays*; nothing prohibits blocking ads on websites. | **allowed** |
| 5.9 | Updates | M1 §1.2.4 | Updates only via Partner Center/Edge Add-ons unless permitted. | **allowed** (rule-data updates are not extension updates, but see 5.3) |

Edge DNR limits: no Microsoft doc found; BCD marks Edge as mirror of Chrome (D3) -> same as Chrome (M5): 100 / 50 / 30 000 / 30 000 safe dynamic / 5 000 unsafe dynamic / 5 000 session / 1 000 regex. Verdict: **unclear (assumed Chromium-identical)**; check at runtime with the constants and `getAvailableStaticRuleCount()`.

Edge enterprise:
- ExtensionSettings (M2): registry `HKLM\SOFTWARE\Policies\Microsoft\Edge\ExtensionSettings\<extension-id>` (or `\*`), fields `installation_mode` (`force_installed`, `normal_installed`, ...), `update_url` (`https://edge.microsoft.com/extensionwebstorebase/v1/crx` for Edge Add-ons), `runtime_blocked_hosts`, etc. HKCU also possible.
- Managed storage (3rdparty) for Edge: **no official Microsoft documentation found**; Microsoft staff/community answers (M3) state `HKLM\SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<id>\policy` works like Chrome, requiring a `storage.managed_schema` in the extension; values not shown in edge://policy; Edge-for-Mac reports of failure. Verdict: **unclear (works in practice, undocumented)**.
- Chrome (M4): `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<id>\policy` (Chromium: `...\Policies\Chromium\...`), HKCU also works; lists as numbered subkeys; Linux JSON in `/etc/opt/chrome/policies/managed/` under `3rdparty.extensions.<id>`; macOS bundle `com.google.Chrome.extensions.<id>`. Chromium requires `"storage": {"managed_schema": "schema.json"}` in manifest for policy values to be validated/delivered (M4 refers to the schema.json of the example extension).

---

## 6. Mobile

| Platform | Source | Finding | Verdict |
|---|---|---|---|
| Firefox for Android | https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/ (updated 2026-10-18); https://blog.mozilla.org/addons/?p=9122 (search snippet) | Open extension ecosystem since 2023-12-14: AMO extensions marked Android-compatible install on stable. Mark with `browser_specific_settings.gecko_android.strict_min_version`; lint flags Android-unsupported APIs. No background service worker (event pages). Users cannot edit host-permission grants in Add-ons Manager. Page recommends MV2 for Android targeting. BCD: `menus` and `storage.managed` not supported on Android; DNR, scripting MAIN mirror desktop. data_collection_permissions from 142. | **allowed with condition** (feature-detect menus/managed storage; set gecko_android min 142) |
| Edge for Android | Secondary press only: https://www.androidauthority.com/microsoft-edge-chrome-extensions-upgrade-3614551/ (2025-11-11), https://mobilesyrup.com/2025/03/17/microsoft-officially-adds-extensions-to-edge-for-android/ | Stable since ~March 2025 with ~20 curated extensions (Beta label); Edge 143 beta (Nov 2025) behind flag allowed searching any Edge Add-ons desktop-store extension. No official Microsoft developer doc on Android extension publishing or 2026 GA status found. | **unclear** (cannot confirm 2026 status from official source) |

---

## 7. web-ext

Sources: https://registry.npmjs.org/web-ext/latest; `npm view web-ext time` / `npm view addons-linter time`; https://extensionworkshop.com/documentation/develop/web-ext-command-reference/; S6 linter messages.

- Current version: **web-ext 10.8.0** (published 2026-10-15), requires Node >= 20, npm >= 8; pins **addons-linter 10.14.0** (latest addons-linter on npm: 10.17.0, 2026-11-30).
- `web-ext lint`: options `--self-hosted`, `--warnings-as-errors/-w`, `--enterprise` (new in 10.5.0), `--output json|text`, `--metadata`, `--pretty`, `--boring`. Validates APIs/keys against `strict_min_version` (desktop and `gecko_android`). The old `--firefox-preview` MV3 flag was removed in web-ext 8; MV3 is linted natively. Relevant linter codes: `MISSING_DATA_COLLECTION_PERMISSIONS`, `NONE_DATA_COLLECTION_IS_EXCLUSIVE`, `HAS_PREVIOUS_CONSENT_IS_RESERVED`, `MISSING_ADDON_ID`, `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`, `PERMISSION_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`, `ANDROID_INCOMPATIBLE_API`.
- `web-ext build`: zips source dir to `./web-ext-artifacts` (global `--artifacts-dir`), `--overwrite-dest`, `--filename` (default `{name}-{version}.zip`), `--as-needed`. `--source-dir`/`--ignore-files` are global options (not re-verified in the truncated part of the page).
- Not run locally (no install performed in this review). Verification step: `npx web-ext@10.8.0 lint --source-dir dist/firefox` on the built manifest.

---

## Summary of non-"allowed" items

- **Unclear**: Edge Android 2026 status (no official doc); Edge 3rdparty managed-storage registry path (undocumented by Microsoft, works per staff answers); Edge DNR limits (assumed = Chrome via BCD mirror); AMO has no explicit statement on remote filter lists (only remote code ban).
- **Allowed with condition (key)**: Edge §1.2 - DNR rules "should not be imported remotely unless necessary"; AMO §3.1 source + reproducible build instructions; `data_collection_permissions.required: ["none"]` mandatory for new AMO submissions; redirect/modifyHeaders need host permissions.
- **Not supported in Firefox** (API, not policy): setExtensionActionOptions/displayActionCountAsBadgeText, getMatchedRules, onRuleMatchedDebug, unsafe-rule constants, responseHeaders conditions, background.service_worker; menus and storage.managed missing on Firefox Android.
- Documentation discrepancy: MDN constant pages state 50 static / 10 enabled rulesets, but Firefox source (all branches incl. esr128) uses 100 / 20.
