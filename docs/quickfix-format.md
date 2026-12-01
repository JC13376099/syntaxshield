# Quick-fix channel (M12) – format and operation

## File

`GET https://jc13376099.github.io/syntaxshield/v1/quickfixes.json` (opt-in, at most once per 24 h, only with
granted host permission, `credentials: omit`, `no-referrer`).

```json
{
  "format": 1,
  "keyId": "k20261201",
  "payload": "<base64 of the UTF-8 payload JSON – exactly the signed bytes>",
  "signature": "<base64 Ed25519 signature over the payload bytes>"
}
```

Payload:

```json
{
  "version": 42,
  "issued": "2026-12-01T06:00:00.000Z",
  "expires": "2026-12-08T06:00:00.000Z",
  "groups": {
    "general": ["||ads.example^", "example.com##.banner"],
    "video-antiadblock": ["example.com##+js(set, canRunAds, true)"]
  }
}
```

- Groups contain **filter lines** (data). The extension parses them on the device with the same
  parser as the build-time compiler. Only catalog scriptlets with plain string arguments are accepted.
  The parser rejects everything else. **No code is ever transferred.**
- `video-antiadblock` (M21) is applied first.

## Verification in the extension (`src/shared/quickfix.ts`)

1. Envelope shape, `format === 1`, known `keyId` (bundled keys in `src/shared/quickfix-keys.ts`).
2. Ed25519 signature check via WebCrypto (`crypto.subtle.verify`). Browsers without Ed25519 hide the channel.
3. Payload schema: group names `[a-z0-9-]`, at most 20,000 lines, each line at most 4,096 characters.
4. **Rollback protection:** `version` must be greater than the installed version.
5. `expires` must lie in the future, and `issued` at most 24 h in the future. Expired data stops being applied.

## Release process

1. Report (S3 button / GitHub issue) → fix in `filters/project-quickfixes.txt` + local test page in
   `tests/pages/` + E2E test.
2. Pull request review by the maintainer → merge to `main`.
3. Workflow `quickfix.yml`: tests → **manual approval** (environment `quickfix-release`) → sign with the
   CI secret `QUICKFIX_PRIVATE_KEY` → publish to the project's GitHub Pages site
   `https://jc13376099.github.io/syntaxshield/` (decision D4; a custom domain can be added later, which
   needs an extension update because the URL and host permission are built in). The workflow re-signs weekly (also needs approval) so the 7-day expiry never lapses.
   The signing job is skipped until the repository variable `QUICKFIX_READY=true` is set (after the key setup below).

## Keys

- Create a key pair: `node tools/run.mjs tools/quickfix/sign.ts keygen`. Put the public key into
  `src/shared/quickfix-keys.ts`. Store the private key **only** as the GitHub secret `QUICKFIX_PRIVATE_KEY`,
  and the keyId as `QUICKFIX_KEY_ID`.
- **Rotation:**
  1. Generate a new pair.
  2. Add the new public key next to the old one and ship an extension update.
  3. Once most users are on the update (≥ 4 weeks), switch the CI secrets to the new key.
  4. Remove the old key in the next extension update.
- **Current key:** `k20261201` (created 2026-12-01). The private key exists only as the GitHub secret
  `QUICKFIX_PRIVATE_KEY`; the local copy was deleted right after the secrets were set. If the secret is
  lost, generate a new pair and follow the rotation steps (a lost key cannot be recovered).
- Without any key in `QUICKFIX_PUBLIC_KEYS` the channel reports "not configured".

## Go-live checklist (maintainer)

1. ✅ (checked 2026-12-01) Repository → Settings → Pages → Source: **GitHub Actions**.
2. ✅ (checked 2026-12-01) Environment `quickfix-release` has required reviewers.
3. ✅ (2026-12-01) Settings → Secrets and variables → Actions → Variables: `QUICKFIX_READY` = `true`.
4. ✅ (2026-12-01, run 46663216076) Actions → `quickfix` → Run workflow → approve the deployment.
5. ✅ (2026-12-01, version 1 verified) Check `https://jc13376099.github.io/syntaxshield/v1/quickfixes.json` and, in the extension,
   Settings → Quick fixes → "Jetzt prüfen".

## Failed Pages deploy

If `actions/deploy-pages` fails (e.g. a transient "No artifacts named github-pages"), do **not** use
*Re-run failed jobs*: the re-run keeps the first attempt's `github-pages` artifact, uploads a second
one and fails with "Multiple artifacts named github-pages". Start a fresh run instead:
`gh workflow run quickfix.yml --ref main` (needs the maintainer's approval as usual). Observed 2026-12-01
(runs 46684099136 → 46685963227). The same lookup race happened again in run 46735970851, so the
workflow now waits 20 s between upload and deploy.
