# Third-party notices

SyntaxShield is licensed under GPL-3.0-or-later (see `LICENSE`).
This file inventories all third-party material (SPEC rule 8/8a). Licenses were checked on
2026-12-01 (sources: `docs/policy-sources/phase0-safari-legal.md`).

## Third-party code shipped in the extension

None. All extension code is our own, including the scriptlets (`src/scriptlets/runtime.ts`).
The folders `/vendor` and `/src/third_party` are reserved for third-party code and are
currently empty.

## Filter lists (rule data, shipped as compiled rulesets)

| List | Path | Origin | Version | License | Attribution |
|---|---|---|---|---|---|
| EasyList | `filters/sources/easylist.txt` | https://easylist.to/easylist/easylist.txt | snapshot, see `! Version:` header | GPL-3.0-or-later OR CC BY-SA 3.0+ | The EasyList authors (https://easylist.to/) |
| EasyPrivacy | `filters/sources/easyprivacy.txt` | https://easylist.to/easylist/easyprivacy.txt | snapshot | GPL-3.0-or-later OR CC BY-SA 3.0+ | The EasyList authors |
| EasyList Germany | `filters/sources/easylistgermany.txt` | https://easylist.to/easylistgermany/easylistgermany.txt | snapshot | GPL-3.0-or-later OR CC BY-SA 3.0+ | The EasyList authors |
| uBlock filters | `filters/sources/ubo-filters.txt` | https://github.com/uBlockOrigin/uAssets | snapshot | GPL-3.0 | uAssets contributors |
| uBlock filters – Privacy | `filters/sources/ubo-privacy.txt` | https://github.com/uBlockOrigin/uAssets | snapshot | GPL-3.0 | uAssets contributors |
| URLhaus malicious domains | `filters/sources/urlhaus.txt` | https://gitlab.com/malware-filter/urlhaus-filter (data: abuse.ch URLhaus) | snapshot | MIT (list) / CC0 (URLhaus data) | malware-filter, abuse.ch |
| Fanboy Annoyances (opt-in) | `filters/sources/fanboy-annoyance.txt` | https://easylist.to/easylist/fanboy-annoyance.txt | snapshot | CC BY 3.0 | Fanboy / The EasyList authors |
| EasyList Cookie List (opt-in) | `filters/sources/easylist-cookie.txt` | https://secure.fanboy.co.nz/fanboy-cookiemonster.txt | snapshot | CC BY 3.0 | Fanboy / The EasyList authors |

Own lists (GPL-3.0-or-later): `filters/project-params.txt`, `filters/project-quickfixes.txt`.

"uBlock", "Adblock Plus", "AdGuard" and "AdBlock" are names/trademarks of their respective owners.
SyntaxShield is not affiliated with them. They are mentioned only to describe filter syntax
compatibility.

## Build and test tools (not shipped)

| Package | Version | License |
|---|---|---|
| esbuild | 0.28.2 | MIT |
| typescript | 7.0.2 | Apache-2.0 |
| vitest | 5.1.0 | MIT |
| @playwright/test | 1.65.0 | Apache-2.0 |
| @axe-core/playwright (axe-core) | 4.14.0 | MPL-2.0 |
| web-ext | 10.8.0 | MPL-2.0 |
| @types/chrome, @types/node | 0.3.7, 26.6.6 | MIT |
| yaml (watcher config) | 2.9.1 | ISC |
| @anthropic-ai/sdk (optional watcher AI classification) | 1.8.0 | Apache-2.0 |
| @puppeteer/browsers (CI only, via npx: Chrome for Testing / Firefox pre-release downloads) | 3.2.7 | Apache-2.0 |

`webextension-polyfill` is **not** used (archived 2026-07-30; amendment A13).
