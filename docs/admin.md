# Enterprise administration (M19) – Release 2, preliminary

> **Status:** not implemented yet (Release 2). The mechanisms below were checked in Phase 0
> (`docs/policy-sources/phase0-firefox-edge.md` §4–5, `phase0-safari-legal.md`). The
> `managed_schema.json` and the policy keys follow with M19.

| Browser | Mechanism | Path / format | Status (2026-12-01) |
|---|---|---|---|
| Chrome | `storage.managed` via policy | Windows: `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<id>\policy`; macOS/Linux: managed policy JSON `3rdparty.extensions.<id>` | official documentation |
| Edge | `storage.managed` via policy | `HKLM\SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<id>\policy` | only confirmed through Microsoft Q&A answers, not in official docs (verify again before the release) |
| Firefox | `policies.json` → `3rdparty.Extensions.<id>`; Windows registry `Software\Policies\Mozilla\Firefox\3rdparty\Extensions` | https://firefox-admin-docs.mozilla.org/reference/policies/3rdparty/ | official documentation; Firefox needs a restart |
| Safari | MDM only controls on/off, private browsing and domains; there is **no `storage.managed`** | – | M19 not available on Safari (A16, decision D6) |

Planned policy keys (M19): `enforcedLists`, `blockedLists`, `exceptions`, `defaultMode`,
`lockSettings`, `disableQuickfix`, `disableSubscriptions`.
