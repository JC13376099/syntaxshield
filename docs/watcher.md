# Platform watcher (M15)

The watcher is a repository tool only. It is **not** part of the extension.
It detects new features and breaking changes in Chrome, Edge, Opera, Firefox, Safari, W3C,
the filter lists and the five store policies early, and reports them as GitHub issues.

## Components

| Part | Path | Schedule |
|---|---|---|
| Sources (grouped by browser, each URL checked on 2026-12-01) | `tools/watcher/sources.yaml` | – |
| Watcher (fetch → normalize → diff against state → keyword filter → relevance → issues) | `tools/watcher/*.ts` | daily, `.github/workflows/watcher.yml` |
| State (seen items, page texts, issue map, log, failures) | branch `watcher-state`, file `state.json` | updated on each run |
| Early-warning tests against pre-release channels | `.github/workflows/early-warning.yml` | weekly (Wednesday) |
| Tests with sample feeds | `tests/unit/watcher.test.ts`, `tests/fixtures/watcher/v1, v2` | CI |

## Behaviour
- **Fetching:**
  - Feeds (RSS/Atom), GitHub API and the chromestatus API are preferred. HTML is fetched only where no feed exists: Chrome "What's new", Edge release notes, and the store policy pages.
  - Each source is fetched at most once per day (20 h minimum interval).
  - `robots.txt` (`User-agent: *`) is honoured for every non-API request.
  - Requests use a fixed `Accept-Language: en` and a descriptive user agent.
- **First run per source** is a baseline: existing content is recorded, no issues are created.
- **Keyword filter:** declarativeNetRequest, DNR, RuleCondition, scripting, userScripts, permissions, manifest, Manifest V4, deprecat, content blocker, extension.
- **Relevance:**
  - `hoch`: breaking change or deprecation, or **any change on a store policy page** (the issue names the affected column in `docs/policy-review.md`).
  - `mittel`: new feature that SyntaxShield could use.
  - `niedrig`: information only.
- **Issues:**
  - One per item with relevance ≥ `mittel` (`settings.minIssueRelevance`).
  - Labels: `browser:<b>` (filter lists: `bereich:filterlisten`), `relevanz:<r>`, `watcher`.
  - Contents: link to the source, summary and suggested action.
  - `niedrig` items appear only in the weekly summary.
- **No duplicates:**
  - Each issue carries a hidden key (`<!-- watcher-key: … -->`).
  - Before creating an issue, the watcher checks both the state and the existing `watcher` issues, read through the list API (the search API's index lags).
- **Weekly summary:** every Monday, with all items of the week and **warnings for unreachable sources**. An unreachable source never aborts the run.
- **HTML changes:**
  - The hash is computed over the sorted lines, so a page that only reorders its lines is not reported.
  - The issue contains a diff excerpt.
- **Optional AI classification:**
  - Off by default. It runs only with the repository variable `WATCHER_LLM=1` and the secret `ANTHROPIC_API_KEY`.
  - Model: `claude-opus-5-5`, configurable via `WATCHER_LLM_MODEL`.
  - Output is structured JSON, validated against an enum, with server-side fallback on refusals.
  - Any error falls back to the rules. The key never appears in code or logs.
  - The fetched text is treated as data only.
- **The watcher never publishes to stores and never merges.**
- Automatic draft PRs for mechanical changes (SPEC M15 item 7, optional) are **not** implemented.

## Early-warning tests
- **Chrome Beta/Dev:** branded Chrome ignores `--load-extension` (Chrome 137+), so the workflow uses the unbranded **Chrome for Testing** build of the beta and dev channels (`@puppeteer/browsers`). It runs the full E2E suite.
- **Edge Beta/Dev:** Playwright channels `msedge-beta` / `msedge-dev`, full E2E suite.
- **Firefox Beta/Nightly:** `web-ext lint` plus a load smoke test (`web-ext run`, headless). Playwright cannot load extensions in Firefox, so there is no full E2E run there.
- **On failure:** the workflow opens an issue (`relevanz:hoch`, `browser:<b>`) or comments on the open one.

## Operation
- **Self-test with real issues** (acceptance check): *Actions → watcher → Run workflow → mode = fixtures*.
  - It creates `[TEST]` issues labelled `watcher-test`, then runs a second time and must create none.
  - Afterwards, close the test issues.
- **Local self-test:**

  ```
  node tools/run.mjs tools/watcher/cli.ts --fixtures
  ```

- **Local live dry run:**

  ```
  node tools/run.mjs tools/watcher/cli.ts --state .cache/watcher/state.json --weekly no --dry-run
  ```

  Without `GITHUB_TOKEN` it only prints the issues.
- **Adding or changing a source:**
  1. Check the URL (status, feed format, robots.txt).
  2. Record the result in `checked`.
  3. Add a fixture if the source uses a new type.
