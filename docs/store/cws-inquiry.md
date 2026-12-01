# Chrome Web Store pre-submission inquiry (decision D2)

Purpose: get a written statement from Chrome Web Store support **before** the Release 2 submission
whether scriptlets triggered by user-subscribed filter lists are compatible with the MV3
"no remote code" policy. Decision D2 (2026-12-01): ship as specified; if the answer is negative,
disable subscription scriptlets in the Chrome build only (`FEATURES.subscriptionScriptlets`,
`src/shared/features.ts`).

**Who sends it:** the maintainer, from the developer account that will publish SyntaxShield
(Chrome Web Store developer dashboard → Support / "One Stop Support" contact form,
https://support.google.com/chrome_webstore/contact/one_stop_support). Claude does not send it.
Record the date and the answer in TASKS.md (D2) and in `docs/policy-review.md`.

---

**Subject:** Pre-submission policy question: filter-list subscriptions selecting bundled scriptlets (MV3)

Hello Chrome Web Store team,

we are preparing to publish SyntaxShield, an open-source (GPL-3.0) Manifest V3 content blocker
that blocks network requests only via `declarativeNetRequest`. Before submitting, we would like to
confirm that one feature complies with the Manifest V3 requirements / remote hosted code policy.

**Feature:** users can subscribe to third-party filter lists by entering an https URL (opt-in,
optional host permission requested for that host only). The downloaded file is plain filter text
(Adblock Plus / uBlock syntax). Our bundled parser converts it into:

1. `declarativeNetRequest` dynamic rules,
2. CSS selectors applied with `scripting.insertCSS` (selectors containing `{` or `}` are rejected), and
3. **scriptlet references**, e.g. `example.com##+js(set-constant, adsEnabled, false)`.

For (3), all JavaScript is included in the extension package. A list line can only **select one
function from a fixed, bundled catalog** of five functions (`set-constant`,
`abort-on-property-read`, `json-prune`, `no-setTimeout-if`, `prevent-fetch`) and pass at most three
**plain string arguments** (max. 512 characters each), which are used only as data (property paths,
constants from a fixed set, substrings to match). There is no `eval`, no
`new Function`, no dynamic `import`, and no string from the list is ever executed as code.
Unknown scriptlet names are dropped. Extension pages use a strict CSP (`script-src 'self'`).

**Question:** Is selecting bundled scriptlet functions with string arguments from a downloaded filter
list acceptable under the policy that prohibits "building an interpreter to run complex commands
fetched from a remote source"? If not, we will disable this part in the Chrome build and keep
network and CSS filtering from subscribed lists.

Source code: https://github.com/JC13376099/syntaxshield
(parser: `src/shared/filters/parser.ts`, catalog: `src/shared/scriptlets/catalog.ts`,
implementations: `src/scriptlets/runtime.ts`).

Thank you!
