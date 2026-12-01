# Permissions / Berechtigungen

Source of truth for every permission SyntaxShield requests. The store justification texts
(`docs/store/*`) are derived from this file. Any permission not listed here needs the product
owner's approval (SPEC rule 5).

## Required (manifest `permissions`)

| Permission | Used by | Justification (EN) | Begründung (DE) |
|---|---|---|---|
| `declarativeNetRequest` | M1, M2, M6, M8, M11, M12, M18 | Blocks ads and trackers with declarative rules evaluated by the browser; the extension never sees request contents. Cannot be optional (Chrome). | Blockiert Werbung und Tracker über deklarative Regeln, die der Browser selbst auswertet; die Erweiterung sieht keine Anfrageinhalte. |
| `storage` | all | Stores settings, per-site filter modes, own filters and exceptions locally (and small settings via sync). | Speichert Einstellungen, Filtermodi pro Website, eigene Filter und Ausnahmen lokal (kleine Einstellungen per Sync). |
| `activeTab` | M7, M9, popup counter | Temporary access to the current tab after the user clicks the toolbar button: start the element picker, read the blocked-request count for this tab. | Zeitweiser Zugriff auf den aktuellen Tab nach Klick auf das Symbol: Element-Picker starten, Zähler für diesen Tab lesen. |
| `scripting` | M4, M5, M9, M17 | Injects the bundled cosmetic-filter CSS, the bundled scriptlets and the element picker. No remote code. | Fügt das mitgelieferte CSS für kosmetische Filter, die mitgelieferten Scriptlets und den Element-Picker ein. Kein nachgeladener Code. |
| `contextMenus` | M17 | "Block element", "Remove element", "Pause this website" in the right-click menu. | Kontextmenü-Einträge „Element blockieren“, „Element entfernen“, „Diese Website pausieren“. |
| `alarms` | M12, M16 | Schedules the at-most-daily update of the optional quick-fix rules and subscribed lists. | Plant die höchstens tägliche Aktualisierung der optionalen Schnellkorrekturen und abonnierten Listen. |

## Optional (requested at runtime, only when the feature is used)

| Permission | Used by | When requested | Without it |
|---|---|---|---|
| `<all_urls>` (or a single site origin) — `optional_host_permissions` | M3 Optimal/Komplett, M4, M5, M6, M17 eraser | User selects mode Optimal/Komplett (per site → only that origin; as default → `<all_urls>`). | Mode stays effectively "Basis" for that site: network blocking works, cosmetic filters/scriptlets/parameter removal do not. The popup explains this and offers the grant. |
| ~~`declarativeNetRequestFeedback`~~ | – | **Not requested** (A29): the counter and the tracker overview (S1/M18) use `getMatchedRules` with the `activeTab` grant of the popup, so the permission would be redundant. Only the E2E test build declares it. | – |
| `https://jc13376099.github.io/syntaxshield/*` | M12 | User enables the quick-fix channel. | Channel off; nothing is fetched. |
| Origin of a subscribed list (exactly that host) | M16 | User subscribes a list URL. | Subscription not added. |

### Important platform fact (Phase 0)
`queryTransform` (M6 tracking-parameter removal) is a `redirect` action. Chrome and Firefox apply
redirect rules only where the extension has **host permission** for the request. M6 is therefore
active only for sites where host access is granted (modes Optimal/Komplett). In mode Basis it is
inactive – documented in the UI (Diagnose) and in the store description.
