# Enterprise administration (M19)

Administrators configure SyntaxShield through the browser's managed-storage policy for
extensions (`storage.managed`). The schema is `src/managed_schema.json`; Chromium builds ship it
as `managed_schema.json`. Policy changes take effect immediately (Firefox: after a restart).

## Policy keys

| Key | Type | Effect |
|---|---|---|
| `enforcedLists` | string[] | Filter list ids that are always enabled (ids: `docs/../tools/compiler/lists.json`, e.g. `easylist`, `easyprivacy`, `easylistgermany`, `ubo-filters`, `ubo-privacy`, `urlhaus`, `params`, `fanboy-annoyance`, `easylist-cookie`) |
| `blockedLists` | string[] | List ids that can never be enabled |
| `exceptions` | string[] | Domains where SyntaxShield is off (allowAllRequests), e.g. intranet hosts |
| `defaultMode` | `basic` \| `optimal` \| `complete` | Default filter mode (`optimal`/`complete` also need host access, e.g. via `ExtensionSettings` → `runtime_allowed_hosts` / force-install with granted permissions) |
| `lockSettings` | boolean | Popup and settings page are read-only; every change is rejected by the background (export and diagnostics stay available) |
| `disableQuickfix` | boolean | Turns off the signed quick-fix download (M12) |
| `disableSubscriptions` | boolean | No list subscriptions by URL (M16); existing ones are not applied |
| `disableSync` | boolean | No settings sync via the browser account (M20) |

User settings are never overwritten. The policy is applied on top of them at runtime. If the
policy is removed, the user's own settings apply again.

## Chrome (Windows)
Registry, as `REG_SZ`/`REG_DWORD` values or a JSON string per key:

```
HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<extension-id>\policy
    lockSettings      REG_DWORD  1
    defaultMode       REG_SZ     optimal
    exceptions        REG_SZ     ["intranet.example.com","hr.example.com"]
    enforcedLists     REG_SZ     ["easylist","easyprivacy","urlhaus"]
```
- **Group Policy:** use "Configure extension management settings" (`ExtensionSettings`) for installation, and the `3rdparty` key above for SyntaxShield's own settings.
- **macOS:** configuration profile with `com.google.Chrome.extensions.<id>`.
- **Linux:** `/etc/opt/chrome/policies/managed/syntaxshield.json` containing:

  ```json
  { "3rdparty": { "extensions": { "<id>": { "lockSettings": true } } } }
  ```

## Microsoft Edge (Windows)
Same structure under `HKLM\SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<extension-id>\policy`.
Microsoft documents this path only in Q&A answers by Microsoft staff, not in the official
docs (Phase 0, `docs/policy-sources/phase0-firefox-edge.md` §5). Verify it again before the
release.

## Opera
Opera has no documented enterprise policy mechanism for extensions. Treat it as unsupported
(Phase 0 found no source).

## Firefox
`policies.json` (in the `distribution` folder of the installation) or the Windows registry `Software\Policies\Mozilla\Firefox\3rdparty\Extensions`:

```json
{
  "policies": {
    "3rdparty": {
      "Extensions": {
        "syntaxshield@syntaxshield.de": { "lockSettings": true, "exceptions": ["intranet.example.com"] }
      }
    }
  }
}
```
Source: https://firefox-admin-docs.mozilla.org/reference/policies/3rdparty/. Firefox needs a restart after changes.

## Safari
Safari has **no `storage.managed`**. MDM can only turn the extension on/off and restrict
private browsing and domains. M19 is not available on Safari (A16, decision D6).

## How to verify
1. Set the policy.
2. Restart the browser.
3. Open `edge://policy` or `chrome://policy` (section "SyntaxShield"; Firefox: `about:policies`).
4. Open SyntaxShield → settings: the banner "von deiner Organisation verwaltet" appears and the fields are locked.
5. In the popup, the switch and the modes are disabled.

Automated tests: `tests/e2e/policy-sync.spec.ts` covers the same code path with a test policy. In
the E2E build, a policy can be injected via `storage.local` because automated tests cannot write
browser policies.
