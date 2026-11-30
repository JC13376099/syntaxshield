# Architecture

## Overview

```
filters/sources/*.txt ──► src/shared/filters/parser.ts ──► IR (FilterRule[])
                                (shared by build-time compiler AND by M16 in the extension)
                                         │
              tools/compiler/index.ts ───┤
                                         ├─► outputs/dnr.ts  (common DNR mapping)
                                         │      ├─ target chromium (limits: tools/compiler/limits.json#chromium)
                                         │      ├─ target firefox  (limits ...#firefox)
                                         │      └─ target safari   (limits ...#safari)
                                         ├─► outputs/cosmetic.ts  → rulesets/<target>/cosmetic.json
                                         └─► outputs/scriptlets.ts → rulesets/<target>/scriptlets.json
                                         ► rulesets/<target>/report.json (+ console report, exit 1 on limit breach)

tools/build.ts  ─► esbuild bundles src/* ─► dist/<target>/ + generated manifest (tools/manifest.ts)
```

## Extension runtime

| Layer | Path | Responsibility |
|---|---|---|
| platform | `src/platform/` | The only place that touches `browser.*`/`chrome.*` directly. Feature detection (`features.ts`), thin wrappers for DNR, scripting, permissions, action, contextMenus. |
| shared | `src/shared/` | Pure logic: settings model, modes, filter parser, dynamic-rule ID ranges, i18n helper, message types, signature verification. Unit-tested without a browser. |
| background | `src/background/` | Stateless event handlers. Every handler reads state from `storage`, recomputes, writes. Works as MV3 service worker (Chromium) and as event page (Firefox/Safari). |
| content | `src/content/` | `cosmetic.ts` (isolated world, document_start): asks background to inject cosmetic CSS for this frame; `eraser.ts`; anti-adblock detection signals. |
| scriptlets | `src/scriptlets/` | Bundled scriptlet implementations (own code). Built into one MAIN-world file per build target that reads its per-host parameters from generated, packaged data. |
| popup / options / picker | `src/popup`, `src/options`, `src/picker` | Plain TypeScript + DOM, no framework. Strict CSP. |

### Dynamic rule ID ranges (`src/shared/rule-ids.ts`)
Each feature owns an ID range so it can replace its own rules atomically without touching others.

### Filter modes (M3)
| Mode | Network (DNR) | Cosmetic specific | Scriptlets | Cosmetic generic | M6 params |
|---|---|---|---|---|---|
| Aus/Off | allowAllRequests rule for the host | – | – | – | – |
| Basis | ✓ | – | – | – | – (needs host access) |
| Optimal | ✓ | ✓ | ✓ | – | ✓ |
| Komplett | ✓ | ✓ | ✓ | ✓ | ✓ |

Optimal/Komplett require host permission for the site (optional, requested at runtime). Without it the
site behaves like Basis and the popup offers the grant.

### Feature flags / future paid modules (SPEC 8a)
`src/shared/features.ts` holds build-target feature flags (`FEATURES[target]`). Future paid features are
added as separate modules behind flags or as server-side services; the core never imports them directly.
