# Contributing to SyntaxShield / Mitwirken an SyntaxShield

## English

Thank you for considering a contribution.

1. **Read first:** `docs/SPEC.md` (binding specification) and `TASKS.md`.
2. **Contributor License Agreement (CLA):** pull requests from third parties can only be merged
   after the author has signed the CLA in `docs/CLA.md`. The CLA check in CI
   (`.github/workflows/cla.yml`) blocks the merge until every commit author is listed in
   `.github/cla-signatures.json`. To sign, add a comment to your pull request containing exactly:
   `I have read the CLA Document and I hereby sign the CLA` — the maintainer then records the signature.
3. **License:** all own source files carry `SPDX-License-Identifier: GPL-3.0-or-later`.
   Third-party code goes **only** into `/vendor` or `/src/third_party` and must be listed in
   `THIRD_PARTY_NOTICES.md` (path, origin, version, license). Never mix own and third-party code in one file.
   Own code is also distributed under the app store additional permission in `COPYING.APPSTORE`;
   the CLA lets the maintainer grant it for contributions.
4. **No remote code:** nothing executable may be fetched at runtime. Only rule data (JSON / filter text).
5. **No telemetry, no tracking, no ads.**
6. **Language:** code, comments, commit messages and technical docs in English. UI strings in
   `_locales/de` and `_locales/en`.
7. **Tests:** `npm test` (unit) and `npm run test:e2e` must pass. Every bug fix needs a regression test.
8. **Filter fixes** for the quick-fix channel go to `filters/project-quickfixes.txt` together with a
   local test page under `tests/pages/` and an E2E test. They are signed only after maintainer review.

## Deutsch

Danke, dass du beitragen möchtest.

1. **Zuerst lesen:** `docs/SPEC.md` (verbindliche Spezifikation) und `TASKS.md`.
2. **Contributor License Agreement (CLA):** Pull Requests Dritter werden erst gemergt, wenn die
   Person das CLA in `docs/CLA.md` unterschrieben hat. Der CLA-Check im CI blockiert sonst den Merge.
   Zum Unterschreiben im Pull Request kommentieren:
   `I have read the CLA Document and I hereby sign the CLA`.
3. **Lizenz:** eigene Quelldateien tragen `SPDX-License-Identifier: GPL-3.0-or-later`. Fremdcode nur in
   `/vendor` oder `/src/third_party`, inventarisiert in `THIRD_PARTY_NOTICES.md`. Eigener Code steht
   zusätzlich unter der App-Store-Zusatzerlaubnis in `COPYING.APPSTORE`; das CLA erlaubt sie für Beiträge.
4. **Kein nachgeladener Code, keine Telemetrie, keine Werbung.**
5. **Tests:** `npm test` und `npm run test:e2e` müssen grün sein; jeder Bugfix bekommt einen Regressionstest.
