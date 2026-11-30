# Phase 0 – Store-policy review: Chrome Web Store + Opera Add-ons (SyntaxShield, MV3)

Retrieval date for all sources: **2026-12-01** (fetched live with WebFetch/WebSearch). None of the fetched Chrome or Opera pages showed a visible "last updated" date in the extracted content.
Paraphrases only; nothing is quoted at length. Each verdict applies to SyntaxShield (MV3, DNR-based ad/tracker blocker, GPL-3.0, no telemetry).

Legend: **ALLOWED** / **ALLOWED WITH CONDITION** / **NOT ALLOWED** / **UNCLEAR**

---

## 1. Chrome Web Store Developer Program Policies

### 1.1 Remote hosted code (MV3)

| # | Fact (paraphrase) | Source URL | Section |
|---|---|---|---|
| F1 | All of an extension's functionality must be discernible from the submitted code. Logic must be self-contained; external resources may supply **data** but must not contain **logic**. | https://developer.chrome.com/docs/webstore/program-policies/policies (also .../program-policies/mv3-requirements) | Technical Requirements > Additional Requirements for Manifest V3 |
| F2 | Listed violations: `<script>` tags that point outside the package; `eval()` or similar used to run fetched strings; **building an interpreter for complex commands fetched remotely, even when they arrive as data**. | same | same |
| F3 | Remote logic may run only through documented APIs that explicitly allow it (Debugger API, User Scripts API), and only for the code those APIs cover. Iframes and sandboxed pages are exempt but must still be reviewable. | same | same |
| F4 | Allowed remote communication: syncing account data, fetching a remote config file (A/B testing or feature flags) when all logic is bundled, fetching non-logic assets, and server-side operations on data. | same | same |
| F5 | Remotely hosted code means code the browser executes (JS, WASM) that is loaded from outside the package. It explicitly **does not include data such as JSON or CSS**. The article does not mention filter lists, DNR rules or scriptlets. | https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code | "Why is RHC no longer allowed?" / "How to spot RHC" |
| F6 | If reviewers cannot work out the full functionality, the item may be rejected or removed. | policies page | Additional Requirements for MV3 |

**Verdicts**
- **Fetching signed JSON rule data / user-subscribed filter lists that become `updateDynamicRules` DNR rules:** **ALLOWED WITH CONDITION.** The rules are declarative data that Chrome evaluates, not code the extension runs (F1, F4, F5). Conditions:
  - The conversion from filter text to DNR rules happens in bundled code.
  - No fetched content is ever passed to `eval`, `new Function`, `<script src>` or similar.
  - The list sources and the update mechanism are described in the listing or privacy policy.
- **Remote cosmetic CSS selectors (injected with `scripting.insertCSS` or a bundled content script):** **ALLOWED WITH CONDITION.** CSS is explicitly not RHC (F5). The selectors must be applied as CSS only and must never be evaluated as JS. Procedural or extended selectors (such as `:has-text` or `:xpath`) must be interpreted by bundled code with a fixed, documented operator set.
- **Remote filter lists passing parameters to bundled scriptlets (scriptlet name and arguments from the list, scriptlet code bundled):** **UNCLEAR, leaning allowed with conditions.** No fetched page addresses this case. Supporting the verdict: the code is bundled and the arguments are data (F1, F4). Against it: the F2 ban on an "interpreter for complex commands fetched remotely" could apply if arguments start to act like logic. Conditions to stay on the safe side:
  - Use a fixed allowlist of bundled scriptlets.
  - Arguments must be plain strings or numbers only, never code, regexes built into functions, or chained commands.
  - Never `eval` or `Function` an argument.
  - Document the scriptlet catalogue in the repo or listing.
  - Optionally ship scriptlet rules only in bundled static data, using remote data only for selection.
  - If in doubt, ask CWS One Stop Support, as the RHC article suggests for disputes.
- **Using the User Scripts API to run remote scriptlet JS instead:** permitted by F3, but only for user scripts. It requires the user to enable the "Allow User Scripts" toggle. That is not recommended as the primary path.

### 1.2 Code readability / minification
- F7: Obfuscation is prohibited, including in fetched external code. Minification is allowed (removing whitespace and comments, shortening names, combining files). Source: policies page > Technical Requirements > Code Readability Requirements.
- **Verdict: ALLOWED WITH CONDITION.** A bundled or minified build is fine. Do not obfuscate. Publishing the GPL source helps reviewers.

### 1.3 Single purpose
- F8: An extension needs a single, narrow, easy-to-understand purpose. Unrelated features belong in separate extensions. Disallowed examples include bundles such as a toolbar of services or an email notifier combined with a news aggregator. Extensions whose primary purpose is serving ads are disallowed. Source: https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines > Single Purpose / Helpful companion.
- **Verdict: ALLOWED WITH CONDITION.** "Block ads and trackers on web pages" is one purpose. Keep unrelated extras out, such as a VPN, a new-tab page or a search override.

### 1.4 Permissions (minimum permission rule)
- F9: Request the narrowest permissions needed. Where several permissions would work, use the one with the least access. Requesting permissions for future features ("future-proofing") is prohibited. Source: https://developer.chrome.com/docs/webstore/program-policies/permissions and policies page > Use of Permissions.
- F10: `declarativeNetRequest` **cannot be declared optional**. The same applies to debugger, devtools, proxy and others. Source: https://developer.chrome.com/docs/extensions/reference/api/permissions (optional permissions list).
- **Verdict: ALLOWED WITH CONDITION.**
  - Every permission must map to a shipped feature.
  - Use `declarativeNetRequest`, not `...WithHostAccess`, unless redirect or modifyHeaders rules are needed.
  - Use broad host access for cosmetic filtering only if that is justified, or offer it through `optional_host_permissions`.
  - Do not request `declarativeNetRequestFeedback` in the store build if the logger can use `activeTab`. See section 2: it is effectively debug-oriented, because `onRuleMatchedDebug` works only in unpacked extensions.
  - Each permission must be justified in the dashboard.

### 1.5 User data / privacy practices disclosure
- F11: Any product that handles user data needs an accurate privacy policy linked in the dashboard. Data practices must be disclosed prominently, and consent is needed before collection. Data must be transmitted securely. Source: policies page > Privacy Policy / Disclosure Requirements / Handling Requirements.
- F12: User data includes web browsing activity, website content and similar. **Handling includes data that is processed or stored only locally.** A privacy policy is required even when data never leaves the device. It can be short. The Privacy-practices tab, including the data disclosures and Limited Use certification, must be completed to publish or update. Any mismatch between the tab, the policy and actual behaviour is a violation. Source: https://developer.chrome.com/docs/webstore/program-policies/user-data-faq.
- **Verdict: ALLOWED WITH CONDITION.** A blocker reads URLs and page content locally, which counts as handling. Required:
  - A privacy policy URL.
  - Accurate Privacy-practices answers ("no data collected/transmitted", if true).
  - A note in the policy that filter-list downloads contact third-party list hosts, which see the user's IP address.
  - No telemetry, consistent everywhere.

### 1.6 Limited Use
- F13: Data use is limited to the disclosed single purpose. Transfers are allowed only for that purpose, legal compliance, security, or a merger with consent. Humans may read data only under narrow exceptions. Sale and ad or credit use are prohibited. Web browsing activity may be collected only for a prominently described user-facing feature. A public **affirmative Limited Use statement** is required on a website the developer owns, on the homepage or one click away. Source: https://developer.chrome.com/docs/webstore/program-policies/limited-use and user-data-faq.
- **Verdict: ALLOWED WITH CONDITION.** Publish the Limited Use affirmation on the project site or privacy page, and certify it in the dashboard.

### 1.7 Keyword spam / trademark (naming uBlock, AdGuard, etc.)
- F14: Use each keyword fewer than five times. **List no more than five brands or websites in the description**; for longer lists, link to them or show them in a screenshot. Omit irrelevant information. Source: https://developer.chrome.com/docs/webstore/program-policies/spam-faq (Keyword spam).
- F15: Do not impersonate others or imply authorization or endorsement by another company. Do not infringe trademarks. Misleading status metadata, such as "#1" or "Editor's Choice", is banned. Brand names in descriptions and compatibility statements are **not addressed explicitly**. Source: https://developer.chrome.com/docs/webstore/program-policies/impersonation-and-intellectual-property.
- **Verdict: ALLOWED WITH CONDITION / partly UNCLEAR.**
  - Factual, nominative compatibility mentions, such as "supports filter lists in Adblock Plus / uBlock Origin / AdGuard syntax" or "EasyList, EasyPrivacy", are not prohibited by any fetched text.
  - Keep them to five or fewer brands. Do not use them in the name or icon, and do not imply affiliation. Add a "not affiliated" disclaimer.
  - Comparative or marketing use, such as "better than uBlock" or "uBlock alternative" used as SEO, is **UNCLEAR** under trademark and keyword rules. Avoid it.

### 1.8 Misleading claims
- F16: Content, title, description, icon and screenshots must not mislead. Claims of impossible functionality are banned, and so are "security/privacy" tools that provide no discernible protection. Source: policies page > Misleading or Unexpected Behavior. The standalone URL .../program-policies/misleading-behavior returned **HTTP 404**, so the section was read on the main policies page.
- **Verdict: ALLOWED WITH CONDITION.** Avoid absolute claims such as "blocks 100% of ads", "makes you anonymous" or "complete protection". Describe the real behaviour and its limits, such as DNR rule limits and the lack of YouTube guarantees.

### 1.9 Skip-review for DNR static ruleset updates (bonus, relevant to release process)
- F17: Updates can skip review only if all of the following hold:
  - `declarativeNetRequest` is a required permission.
  - Only files referenced in `rule_resources` change.
  - All added, changed or removed rules are **safe rules**.
  - No rulesets are added or removed in the manifest.
  - Nothing else changes, except the manifest version, which must increase.
  - The item has no policy warning or takedown and is not unpublished.
  - The developer opts in at submission.

  Source: https://developer.chrome.com/docs/webstore/skip-review.
- **Implication:** keep static rulesets "safe-only" where possible so filter refreshes can ship quickly.

---

## 2. chrome.declarativeNetRequest API reference

Source for all: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest (also the `.md.txt` version), retrieved 2026-12-01. Sections: Properties/Constants, Rule limits, Types, Methods.

| Constant | Value | Version note on page |
|---|---|---|
| MAX_NUMBER_OF_STATIC_RULESETS | **100** | (was 50 before Chrome 120) |
| MAX_NUMBER_OF_ENABLED_STATIC_RULESETS | **50** | Chrome 94+ (was 10 before Chrome 120) |
| GUARANTEED_MINIMUM_STATIC_RULES | **30000** | Chrome 89+; extra rules come from a global pool shared by all extensions, so query it with `getAvailableStaticRuleCount()` |
| MAX_NUMBER_OF_DYNAMIC_RULES | **30000** | safe dynamic rules up to 30000 since Chrome 121 |
| MAX_NUMBER_OF_UNSAFE_DYNAMIC_RULES | **5000** | Chrome 120+; counts within the 30000 |
| MAX_NUMBER_OF_SESSION_RULES | **5000** | Chrome 120+ |
| MAX_NUMBER_OF_UNSAFE_SESSION_RULES | **5000** | Chrome 120+ |
| MAX_NUMBER_OF_REGEX_RULES | **1000** | counted separately for dynamic rules and for the static rule resources; each regex must be under 2 KB when compiled |
| GETMATCHEDRULES_QUOTA_INTERVAL | **10** (minutes) | – |
| MAX_GETMATCHEDRULES_CALLS_PER_INTERVAL | **20** | calls tied to a user gesture are exempt |
| Disabled individual static rules (`updateStaticRules`) | max **5000** | mentioned in the text; no named constant was found |

Before Chrome 120, dynamic and session rules shared a combined limit of 5000. Since Chrome 128, a disabled extension's static rules no longer count toward the global pool.

Other facts:
- **Safe vs unsafe** (Rule limits section): safe rules are those whose action is `block`, `allow`, `allowAllRequests` or `upgradeScheme`. Unsafe means every other action (`redirect`, `modifyHeaders`); this is implied by the page, not defined there. Unsafe dynamic rules are capped at 5000.
  - **Implication:** removeparam (queryTransform redirect), `$redirect` and `$csp`/header rules from user lists all count against the 5000 unsafe limit.
- **setExtensionActionOptions / displayActionCountAsBadgeText:** the page lists **no permission requirement** for these. `declarativeNetRequest` is still required for the API overall. The setting persists across sessions. The method was available from Chrome 88, and the page also shows a Chrome 148 annotation, probably for an added field.
  - **Verdict:** no extra permission is documented. UNCLEAR only in the sense that the page is silent.
- **getMatchedRules:** requires `declarativeNetRequestFeedback` **or** `activeTab` granted for the tab in the filter. Rate limit: 20 calls per 10 minutes, unless the call comes from a user gesture. Rules matched more than 5 minutes ago on inactive documents are not returned.
- **onRuleMatchedDebug:** works in **unpacked extensions only** and needs `declarativeNetRequestFeedback`.
- **queryTransform.removeParams:** an optional string array of query keys to strip. It is part of a `redirect` action's `transform`, so it is an **unsafe** rule and needs host permissions for the request (`declarativeNetRequestWithHostAccess`, or `declarativeNetRequest` plus host permissions).
- **Rule condition keys and versions:**
  - `initiatorDomains`, `excludedInitiatorDomains`, `requestDomains`, `excludedRequestDomains`: 101+. `domains` and `excludedDomains` are deprecated.
  - `requestMethods`, `excludedRequestMethods`: 91+.
  - `tabIds`, `excludedTabIds`: 92+, session rules only.
  - `responseHeaders`, `excludedResponseHeaders`: **128+**. They are evaluated after response headers arrive, so the request has already been sent.
  - **`topDomains` and `excludedTopDomains`: Chrome 145+.** They match on the top-level frame domain, including subdomains. Empty lists are not allowed. Excluded entries take precedence.
  - **`RuleConditionKeys` enum: Chrome 145+.** It lists the names of supported RuleCondition keys.
  - **Feature detection:** the page does not describe a feature-detection procedure. Assumption, not verified: check `chrome.declarativeNetRequest.RuleConditionKeys?.TOP_DOMAINS` or `Object.values(RuleConditionKeys)` at runtime before emitting `topDomains` rules. Fall back to `initiatorDomains` or `requestDomains` on older Chrome versions. Use `isRegexSupported()` for regexes and `getAvailableStaticRuleCount()` for quota.
- **Persistence:** dynamic rules persist across sessions and updates. Session rules are cleared on browser restart and on extension update. Static ruleset enablement is reset to the manifest on update.
- **Permission warning:** `declarativeNetRequest` triggers an install-time warning. The warning text was not given on the page.

---

## 3. chrome.scripting and chrome.permissions

Source: https://developer.chrome.com/docs/extensions/reference/api/scripting (RegisteredContentScript, ExecutionWorld), retrieved 2026-12-01.
- `registerContentScripts` supports `world: "MAIN"`. The `world` field on RegisteredContentScript is available **since Chrome 102**, and the default is `ISOLATED`.
- `persistAcrossSessions` defaults to **true**.
- `runAt` defaults to `document_idle`. Scriptlets need `document_start`.
- `allFrames` defaults to false.
- `matchOriginAsFallback` is available since Chrome 119, for about:, data:, blob: and filesystem: frames.
- The API requires the `scripting` permission plus host permissions (or `activeTab`).
- **Verdict: ALLOWED.** Registering bundled scriptlet files in MAIN world at `document_start` is supported on Chrome 102+.

Source: https://developer.chrome.com/docs/extensions/reference/api/permissions, retrieved 2026-12-01.
- Declare optional hosts in `optional_host_permissions`; use `"https://*/*"` to be able to request any host.
- `permissions.request({origins})` must be called during a user gesture. A prompt is shown only if new warnings result. Paths are ignored, and a subset of a declared pattern can be requested.
- `contains()`, `getAll()`, `remove()`, `onAdded` and `onRemoved` are available. Required permissions withheld by the user can be re-requested.
- The page does not state the persistence duration explicitly. `declarativeNetRequest` cannot be optional (F10).
- **Verdict: ALLOWED.** Optional hosts are a good fit for the minimum-permission rule, for example per-site cosmetic filtering on demand.

---

## 4. Opera Add-ons

| # | Fact (paraphrase) | Source URL | Section |
|---|---|---|---|
| O1 | Code must not be obfuscated **or minified**, except third-party libraries. If the code is minified or private, provide a download link to the unobfuscated source **plus detailed build instructions** that reproduce the submitted output. Obfuscated submissions get lower review priority. | https://help.opera.com/en/extensions/acceptance-criteria/ (dev.opera.com/extensions/acceptance-criteria/ returns a 301 redirect here) | Development practices |
| O2 | No external JavaScript; all JS must be inside the package. External APIs are allowed. | same | Development practices |
| O3 | Third-party libraries must be unmodified official releases and kept free of known vulnerabilities. Manifest values must be valid; **redundant permissions** and unused files are not allowed. | same | Development practices |
| O4 | One-goal policy: one clearly stated purpose, with no bundled unrelated features. | same | One goal policy / Functionality |
| O5 | The name must not imply authorship by an unaffiliated company, for example "Improver for X™" rather than "X Improver". "Opera" may not appear in the name or branding. The description must explain usage and background actions. | same | Extension metadata / Content |
| O6 | No ads in content scripts. Do not alter referral parameters or interfere with Opera monetization. Do not collect private data without authorization, and do not send private data to external servers. | same | Monetization and data processing |
| O7 | The acceptance-criteria page **does not mention MV3, DNR or ad blockers**, and shows no date. | same | – |
| O8 | Opera blog (2025-09-10): existing MV2 extensions keep working "as long as technically reasonable". Opera is moving to an **MV3-only extension store** with no new MV2 uploads. Opera's built-in ad blocker does not depend on extensions. | https://blogs.opera.com/news/2025/09/mv2-extensions-opera/ | blog post |
| O9 | Opera forum: a staff member (gmiazga) announced that addons.opera.com accepts MV3 uploads, deployed to production. The posts show no dates. The thread does not address DNR. A search summary reported an Opera statement that its MV3 implementation matches Chrome's and that developers reported DNR `modifyHeaders` issues; the post for that statement **was not opened, so it is unverified**. | https://forums.opera.com/post/282525 | forum thread |

**Verdicts (Opera)**
- **Minified or bundled code:** **ALLOWED WITH CONDITION.** Opera is stricter than Chrome. Either submit unminified build output, or provide a source link plus exact reproducible build instructions (package manager lockfile, tool versions, commands).
- **Remote code:** **ALLOWED WITH CONDITION.** Fetching filter-list data is fine (O2 bans external JS only). Scriptlets must be bundled.
- **MV3 support in the store:** **ALLOWED.** MV3 uploads are accepted, and the store is going MV3-only (O8, O9). The exact current date or status was not verifiable from a dated official page.
- **DNR support in Opera:** **UNCLEAR.** No official, dated Opera documentation on DNR or its limits was found. Opera runs the Chromium engine, so behaviour is probably the same as Chromium of the matching version, but that is an assumption. Test on current Opera stable, especially `modifyHeaders` and redirect rules, and `topDomains` (depends on the Chromium base being 145+).
- **Restriction on ad blockers because of Opera's built-in blocker:** **no restriction found** in the acceptance criteria. The only adjacent rules: do not interfere with Opera monetization or referral parameters (O6), and follow the one-goal policy (O4). **ALLOWED WITH CONDITION:** do not block, strip or alter Opera's own monetization or referral mechanisms, such as Opera speed-dial partner links or search referrals. This is a risk worth flagging; how the rule applies to generic filter lists is UNCLEAR.
- **Permissions:** **ALLOWED WITH CONDITION.** No redundant permissions (O3).
- **Naming or trademarks:** **ALLOWED WITH CONDITION.** Do not imply affiliation with uBlock, AdGuard or Opera (O5).
- **Privacy:** **ALLOWED.** No telemetry is consistent with O6.

---

## 5. Summary of NOT ALLOWED / UNCLEAR items
- NOT ALLOWED (by design, so avoid): `eval`, `new Function` or `<script src>` on fetched content; any remote JS; obfuscation; "#1" or "100%"-style claims; implying affiliation with uBlock or AdGuard; more than 5 brand names in the CWS description; minified code on Opera without a source link and build instructions.
- UNCLEAR:
  1. Remote list parameters driving bundled scriptlets on CWS: not addressed explicitly; risk from the ban on an "interpreter for remotely fetched commands".
  2. Comparative use of competitor names on CWS.
  3. Opera DNR support level and limits: no official doc.
  4. Opera monetization-interference rule versus generic filter lists.
  5. The badge-count permission is not stated on the DNR page.

## 6. Pages unreachable or problematic
- https://developer.chrome.com/docs/webstore/program-policies/misleading-behavior: **HTTP 404**. Content was taken from the main policies page instead.
- https://dev.opera.com/extensions/acceptance-criteria/: 301 redirect to help.opera.com; the target was fetched successfully.
- No official Opera MV3/DNR developer documentation page was found by search.
