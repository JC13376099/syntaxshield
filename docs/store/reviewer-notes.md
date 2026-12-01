# Reviewer notes and source-code submission (AMO, Opera, Edge, Chrome)

## Summary for reviewers
- Manifest V3. Network blocking uses only `declarativeNetRequest`; there is no `webRequest`.
- **No remote code.** All JavaScript is in the package, including the scriptlets
  (`src/scriptlets/runtime.ts`, our own code). Only rule **data** may be downloaded:
  - the optional, Ed25519-signed quick-fix rules (opt-in, at most once per day, `docs/quickfix-format.md`);
  - in Release 2, filter lists the user subscribes to.

  Both are filter text. It is parsed by bundled code (`src/shared/filters/parser.ts`) into DNR rules
  and CSS selectors and is never evaluated. Selectors containing `{`/`}` are rejected, so no CSS
  injection is possible. Scriptlets are limited to a fixed catalog with plain string arguments.
- Microsoft Edge (policy §1.2, remote DNR rules): remote rules exist only as the optional quick-fix
  channel and user subscriptions. They are needed to fix site breakage faster than store review allows.
  They are signed and opt-in.
- The build output is bundled with esbuild and **not minified** (Opera acceptance criteria).
- `web-ext lint` shows a `COINMINER_USAGE_DETECTED` warning for `rulesets/easyprivacy.json`. This is a
  false positive: the file contains coin-miner **domains to be blocked** (EasyPrivacy). No mining code exists.
- The `KEY_FIREFOX_UNSUPPORTED_BY_MIN_VERSION` warnings come from `strict_min_version` 128 with
  `data_collection_permissions` (open decision D1; older versions ignore the key).

## Reproducible build (source upload)
Requirements:
- Node.js 22 LTS or newer, npm 10 or newer (any OS).
- No network access is needed after `npm ci`. The filter list snapshots are in `filters/sources/`.

```
npm ci
npm run compile
node tools/run.mjs tools/build.ts --target firefox --zip     # or chromium / safari
```

Output:
- `dist/<target>/` – the unpacked extension.
- `artifacts/syntaxshield-<target>-<version>.zip` – the package.

ZIP entries are sorted and use fixed timestamps, so two builds from the same commit are
byte-identical. CI verifies this: `.github/workflows/ci.yml`, step "Reproducible build check".

To create the source archive for AMO/Opera: `git archive --format=zip -o source.zip HEAD`.
The archive includes `filters/sources/`, so the compile step is offline and deterministic.
