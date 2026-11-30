# TASKS

**Goal:** SyntaxShield, an MV3 ad and tracker blocker built from one codebase. Chrome, Edge, Opera and Firefox ship in 1.0; Safari and mobile follow later.
**Binding spec:** docs/SPEC.md (amendments A1–A19). **Phase 0:** docs/policy-review.md (review #1, 2026-12-01).

**Next step:** finish the remaining R1 work. Then M15 (watcher), followed by the other R2 items in SPEC build order.

## Open decisions (product owner)

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Firefox minimum version: 128 or 140 | 140 | open |
| D2 | Scriptlets from subscribed lists on CWS | as specified, plus an inquiry to CWS | open (R2) |
| D3 | GPL vs App Store | Add an App Store exception and use only lists that are not GPL-only | open (R3) |
| D4 | Ownership of filters.syntaxshield.de | confirm | open |
| D5 | Trademark search for "SyntaxShield" | before submission | open |
| D6 | Accept platform gaps (Safari M19, Firefox S1) | accept | open |
| — | CLA draft docs/CLA.md | lawyer review | open |
| — | Benchmark thresholds after the first measurement | — | open |

## Phase 0

| Item | Built | Tested | Acceptance |
|---|---|---|---|
| policy-review.md, all stores, matrix, sources with dates | ✅ | n/a | ✅, except the open decisions D1–D6 |

## Release 1 (Core): M1–M14 for Chrome, Edge, Opera, Firefox

| ID | Item | Built | Tested | Acceptance criteria |
|---|---|---|---|---|
| P | Prototype: DNR limits, per-site permission, MAIN world | ☐ | ☐ | Works in Chromium; Firefox via web-ext lint/manual |
| M1 | Compiler with report | ☐ | ☐ | The report shows total, converted, dropped (with reason), regex count and limits OK. Exit code ≠ 0 on a limit breach |
| M2 | Default lists plus opt-in lists | ☐ | ☐ | Rulesets for EasyList, EasyPrivacy, EL Germany, uBO filters and URLhaus; opt-in: Annoyances, Cookie |
| M3 | Filter modes per host | ☐ | ☐ | Off/Basis/Optimal/Komplett take effect immediately; Basis works without host permission |
| M4 | Cosmetic filters at document_start | ☐ | ☐ | E2E: ad element hidden |
| M5 | Scriptlets in the MAIN world (5 types) | ☐ | ☐ | Unit tests plus E2E on antiadblock.html |
| M6 | Parameter removal | ☐ | ☐ | E2E: utm_*/fbclid removed when host access is granted |
| M7 | Popup | ☐ | ☐ | E2E plus axe |
| M8 | Badge counter | ☐ | ☐ | Chromium E2E; hidden on Firefox |
| M9 | Element picker | ☐ | ☐ | E2E: picker saves a rule; works with the keyboard |
| M10 | Settings (lists, own filters, exceptions, import/export, diagnostics) | ☐ | ☐ | E2E plus axe |
| M11 | Dynamic rules (own filters, exceptions) | ☐ | ☐ | Unit plus E2E |
| M12 | Quick-fix channel (Ed25519) | ☐ | ☐ | Unit: signature, expiry, rollback protection; signing tool; CI workflow |
| M13 | Output modules chromium/firefox/safari | ☐ | ☐ | One shared parser; unit tests per module |
| M14 | Self-test / diagnostics | ☐ | ☐ | Diagnostics page shows the active features |
| — | Firefox build plus web-ext lint | ☐ | ☐ | lint reports no errors |
| — | CI: build, test, ZIP per store | ☐ | ☐ | Workflow present |
| — | Docs: README (DE/EN), permissions, privacy, THIRD_PARTY_NOTICES, admin, store texts | ☐ | n/a | — |

## Release 2 (Expansion): M15–M21, S1–S3

| ID | Item | Built | Tested |
|---|---|---|---|
| M15 | Platform watcher (Actions, sources.yaml, fixtures, weekly summary, early-warning E2E) | ☐ | ☐ |
| M16 | List subscriptions | ☐ | ☐ |
| M17 | Context menu, eraser | ☐ | ☐ |
| M18 | Domain rules per site | ☐ | ☐ |
| M19 | Enterprise policies (managed_schema, admin.md) | ☐ | ☐ |
| M20 | Sync with local fallback | ☐ | ☐ |
| M21 | Video/anti-adblock group and hint | ☐ | ☐ |
| S1 | Tracker overview | ☐ | ☐ |
| S2 | Cookie banner list (opt-in) | ☐ | ☐ |
| S3 | "Page is broken" button | ☐ | ☐ |
| — | Performance benchmark (20 pages) | ☐ | ☐ |

## Release 3 (Safari, after approval): Safari module, Xcode project via safari-web-extension-packager on macOS
## Release 4 (Mobile): M22
