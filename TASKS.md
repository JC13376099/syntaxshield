# TASKS

**Goal:** SyntaxShield is an MV3 ad and tracker blocker built from one codebase. Release 1.0 targets Chrome, Edge, Opera and Firefox; Safari and mobile follow later.
**Binding spec:** docs/SPEC.md (amendments A1–A34). **Phase 0:** docs/policy-review.md (review #1 and pre-submission repeat #2, both 2026-12-01; #2: no verdict changed).
**Last session:** 2026-12-05 (review: 5 code fixes with regression tests, Dependabot updates, store-doc gaps; see below).
**Review 2026-12-05 (fixed, E2E `robustness.spec.ts`):** expired quick-fix network rules now dropped by an expiry alarm (were kept until the next settings change); settings lock (M19) also blocks incoming sync; `applyAll` recovers after an error; parallel list downloads no longer overwrite each other; settings page changes only the one site (was writing back a stale copy of all site modes); privileged messages only from extension pages; `subs:refresh` only for subscribed lists; a domain rule beyond the 1000 limit is refused with a popup message (was dropped silently); a failed apply with a change pending applies that change instead of failing. Left as is (harmless): the cosmetic content script is also registered on granted list/quick-fix origins. Playwright 1.65.2 (Dependabot #10) taken over directly. Full `storage.local` (10 MB in Chrome; measured: EasyList 2.9 MB, Fanboy Annoyance 3.6 MB stored) now keeps the list with a clear error instead of failing (E2E). **Open decision:** allow more via the `unlimitedStorage` permission (needs approval per SPEC rule 5; Chrome shows no install warning, Firefox may list it) – recommendation: not for the beta, decide from tester feedback.
**Next step:** unlisted store beta 0.9.0 (decided 2026-12-01, A34) – packages, privacy page, Firefox self-distribution and submission sheet (`docs/store/beta-submission.md`) are ready; controller details entered 2026-12-01 (privacy e-mail to be replaced later by the maintainer); waiting for the maintainer: D5, developer accounts (Chrome done 2026-12-02; Edge, AMO open), then rebuild the packages (step 4/5 of the sheet) and submit. Also open: D5 (trademark search) and D7 (legal review of CLA + COPYING.APPSTORE) – both maintainer tasks; CWS inquiry (D2) to send; manual checklist: only the Chrome (stable) column of steps 1–4, 7–9 is unticked (Edge, Opera, Firefox and Canary done). Phase 0 repeat #2 and screenshots are done; recheck chromestatus 5107498989256704 right before submission. Then Release 3 (Safari) only after approval.

## Open decisions (product owner)

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Firefox minimum version: 128 or 140 | 140 | **decided 2026-12-01: 140** (A26) |
| D2 | Scriptlets from subscribed lists on CWS | as specified, plus a written inquiry to CWS | **decided 2026-12-01:** as specified + inquiry; if CWS says no → off in the Chrome build only (A33). Inquiry text: `docs/store/cws-inquiry.md` – **maintainer sends it** before the R2 submission; answer pending |
| D3 | GPL vs. App Store | App Store exception; only non-GPL-only lists | **decided 2026-12-01:** additional permission `COPYING.APPSTORE` (draft, legal review with D7); Safari build leaves out GPL-only third-party lists (uBO filters, uBO privacy) – enforced in the compiler (A33) |
| D4 | Hosting for the quick-fix channel | GitHub Pages | **decided 2026-12-01:** GitHub Pages `https://jc13376099.github.io/syntaxshield/v1/quickfixes.json` (A33). live since 2026-12-01 |
| D5 | Trademark search for "SyntaxShield" (DPMA/EUIPO) | before submission | open |
| D6 | Accept platform gaps (Safari M19, Firefox S1/counter) | accept | **decided 2026-12-01:** accepted – features hidden and documented (A33) |
| D7 | Review the CLA draft docs/CLA.md and `COPYING.APPSTORE` (legal review) | lawyer review before accepting outside contributions / before R3 | open – maintainer |
| D8 | Benchmark thresholds after the first measurement | **decided 2026-12-01:** in CI report only (artifact + job summary, never blocks); 5 % / 30 MB / 100 ms stay the target locally and before releases. Measured: local −0.8…+0.7 %, CI +7…+13 % (iframe pages) | done |
| D10 | Beta form | **decided 2026-12-01:** unlisted beta in Chrome (Unlisted), Edge (Hidden), Firefox (AMO "On your own" + own updates.json); Opera via the CWS link; Safari much later (A34) | done |
| D9 | Issue tracker URL for "page is broken" | https://github.com/JC13376099/syntaxshield/issues | **done 2026-12-01** |

## Phase 0

| Item | Built | Tested | Note |
|---|---|---|---|
| policy-review.md: matrix of all stores and building blocks, sources with dates | ✅ | n/a | D1–D4, D6 decided; open: D5 (trademark) |
| Review #2 (pre-submission repeat, Chrome/Opera/Firefox/Edge) | ✅ | n/a | 2026-12-01: no policy or limit change; Chrome on-click default (proposed, 2027) has no effect – store build has no required host permissions. Safari/legal sources: repeat before R3 |

## Release 1 (Core): M1–M14 (+ M17 early, A23)

| ID | Item | Built | Tested | Evidence / open |
|---|---|---|---|---|
| P | Prototype: DNR limits, permission without host access, MAIN world | ✅ | ✅ Edge 158, Opera 141 (full E2E 33/33), Chromium CI; Firefox 161 automated smoke 7/7 |
| M1 | Compiler with report (total/converted/dropped/regex/limits) | ✅ | ✅ unit | `npm run compile`; exit code 1 on a hard breach |
| M2 | Default lists + opt-in lists | ✅ | ✅ E2E | 17,110 default rules (Firefox, incl. E2E test list), within 30,000 |
| M3 | Filter modes per host, immediate effect | ✅ | ✅ E2E + unit | |
| M4 | Cosmetic filtering, document_start | ✅ | ✅ E2E | user-origin CSS via insertCSS; flicker not measured |
| M5 | Scriptlets (5 types, MAIN world) | ✅ | ✅ E2E (static), unit | dynamic path (own filters) not E2E-tested |
| M6 | Parameter removal | ✅ | ✅ E2E | only with host access (A11), regression test A21 |
| M7 | Popup | ✅ | ✅ E2E + axe | |
| M8 | Badge counter | ✅ | ◐ | API enabled; badge display not readable automatically |
| M9 | Element picker (mouse + keyboard) | ✅ | ✅ E2E | regression: Enter in closed shadow root |
| M10 | Settings (lists, own filters, exceptions, import/export) | ✅ | ✅ E2E + axe | file picker for import/export manual only |
| M11 | Dynamic rules / exceptions | ✅ | ✅ E2E + unit | |
| M12 | Quick-fix channel (Ed25519, rollback, expiry) | ✅ | ✅ unit + local sign/verify with the production key (valid accepted; tampered, unknown key, rollback rejected) | production key k20261201 since 2026-12-01: public key in `quickfix-keys.ts`, private key only as GitHub secret. **Live since 2026-12-01:** `QUICKFIX_READY=true`, first run approved by the maintainer; `https://jc13376099.github.io/syntaxshield/v1/quickfixes.json` version 1 (empty groups) verified – signature valid, and the extension fetched and accepted it (repeat check = "nothing new"). Re-signed weekly; each run needs the maintainer's approval |
| M13 | Output modules chromium/firefox/safari, one parser | ✅ | ✅ unit | Safari module unverified on a device |
| M14 | Self-test / diagnostics | ✅ | ✅ E2E | |
| M17 | Context menu, eraser, pause | ✅ | ✅ E2E (3 tests, via E2E-only hook) | Real right-click menu: manual checklist |
| — | Firefox build + web-ext lint | ✅ | ✅ lint 0 errors; `web-ext run` loads in Firefox 161; automated test pages via WebDriver BiDi (`npm run test:firefox`, also in CI) 7/7 |
| — | Reproducible build | ✅ | ✅ locally byte-identical | also checked in CI |
| — | CI: build/test/zip/lint/E2E, weekly lists, quick-fix signing, CLA | ✅ | ✅ GitHub repo JC13376099/syntaxshield: CI green (109 unit, 36 E2E, repro, lint, benchmark +3.3 % / 4.6 MB / 38 ms); scheduled workflows run (watcher daily, early warning weekly – Edge Beta counter finding 2026-12-03 was browser behaviour, issue #11 closed by the test fix; lists weekly); quick-fix signing live since 2026-12-01 |
| — | Docs: README DE/EN, permissions, privacy draft, store texts, reviewer notes, admin, checklist, THIRD_PARTY_NOTICES, CONTRIBUTING, CLA draft | ✅ | n/a | privacy policy: controller details entered 2026-12-01 |
| — | Repeat Phase 0 before submission (✅ #2) + manual keyboard pass / 10 real websites (checklist) | ✅ | ◐ | Automated: keyboard pass + dark mode (`keyboard.spec.ts`), 10 real sites before consent (`tools/realsites.ts`, 2026-12-01: no breakage). Still manual: permission prompts, real right-click menu, real sites after accepting consent, Chrome on-click flow |
| — | Screenshots for stores | ✅ | n/a | `docs/store/screenshots/` 4×DE + 4×EN 1280x800 (`node tools/run.mjs tools/screenshots.ts`) |

## Release 2 (Expansion): M15–M21, S1–S3

| ID | Item | Built | Tested |
|---|---|---|---|
| M15 | Platform watcher (Actions, sources.yaml, fixtures, weekly summary, early-warning E2E), docs/watcher.md | ✅ | ✅ unit 14 + CLI fixture self-test + 2 live dry runs (21/21 sources reachable, no false alarms) – GitHub workflows run since 2026-12-01; draft PRs (optional) not built |
| M16 | List subscriptions (https, 1x/day, on-device parsing, catalog scriptlets only, capacity report, list report) | ✅ | ✅ unit 6 + E2E 4 (load+effect, report incl. foreign scriptlets, once-per-day, https-only, capacity) – Firefox/Opera manual; CWS question D2 still open |
| M18 | Domain rules per site/everywhere, from the tracker overview, deletable in settings (topDomains fallback) | ✅ | ✅ unit 4 + E2E 2 |
| M19 | Enterprise policies (managed_schema, effective settings, lock, admin.md) | ✅ | ✅ unit 3 + E2E 1 (test policy locks settings, lifting restores); real registry/policies.json check: manual, see admin.md |
| M20 | Sync (chunked, echo/rollback protection, quota fallback, toggle) | ✅ | ✅ unit 5 + E2E 2 (push, remote copy from another device, quota fallback); real second profile with an account: manual |
| M21 | Video/anti-adblock group (static + quick-fix group first), detection hint with actions, no guarantee | ✅ | ✅ unit 3 + E2E 1 |
| S1 | Tracker overview in the popup (domains via activeTab, blocked status via getMatchedRules; Firefox without status) | ✅ | ✅ unit + E2E |
| S2 | Cookie banner list (opt-in, hide only, from Optimal) | ✅ | ✅ E2E 1 (hidden, no click) |
| S3 | "Page is broken": mode one step down + pre-filled issue link (hostname only) | ✅ | ✅ unit 2 + E2E 1 |
| — | Performance benchmark (20 pages, CI artifact, thresholds) | ✅ | ✅ local Edge 158: overhead −0.8 %, memory 4.8 MB, popup 34 ms (all OK); CI 2026-12-01: +3.3 % / 4.6 MB / 38 ms, report only (D8) |

## Release 3 (Safari, after approval): Xcode project via safari-web-extension-packager on macOS, device test of the Safari module
## Release 4 (Mobile): M22
