# FRD-010 Admin control catalogue

Implementation commit `929cd69e00f08371ecf0d763dac2427cb41a4cd4`, based on the initial freshness slice and reconciled Loans source. The Admin stylesheet retains density, busy/error readability and focus rules within the Admin scope.

| Existing owner or added primitive | Mounted or catalogue use |
| --- | --- |
| `AdminActionButton`, `AdminField`, `AdminValidationSummary` | Text and icon labels, visible reason and pending states, standard/compact fields, select, numeric field, field-associated errors and linked summary. Attendance uses the existing form with shared pending feedback and scanner duplicate protection. Inventory uses compact search and status fields. |
| `AdminBadge`, `AdminDisclosure`, `AdminTabs`, `AdminPagination` | Inventory state badges and Inventory/Logs pagination use shared controls. Messages uses native disclosure for conversation review. The catalogue exercises tabs with connected panels and arrow, Home and End movement. Same-page tabs have no existing Admin route consumer in this tranche. |
| `AdminToast`, `AdminEmptyState`, existing skeleton, error and freshness components | Text labels communicate queued, success, empty, unavailable, loading, stale and failed outcomes. Business Oversight uses the shared unavailable treatment. Existing retry and confirmation actions retain their route owners. |

[Components](../../../../../admin/v2/src/components/index.js) · [Styles](../../../../../admin/v2/styles/components.css) · [Executable catalogue](../../../../../scripts/admin-v2-control-catalogue-browser.mjs)

## Verification

- 191 focused Node checks passed across Admin component and route suites. The pinned Messages source fixture follows the explicit use of the shared disclosure. Mounted Messages and Attendance roster checks passed at desktop and mobile widths.
- The standalone executable catalogue passed at 1366×768 with keyboard and 390×844 with emulated touch, including named icons, validation, density, tabs, pagination, disabled reasons, pending action and final success. Screenshots capture the catalogue and separate pending/success states.
- The served Admin shell smoke passed 35 checks with eight expected legacy-contract exceptions, zero failures and 12 screenshots. A separate mounted sweep checked Attendance, Inventory and Logs at 1440×900, 1024×540, 390×844 and 320×568. All 12 passed, including single scanner submit, retained data during pagination and scoped Retry. The engine was Chromium 159.0.8154.6 with root Playwright 1.65.1 and Node 22.23.1.
- [Actual 200% Chromium page zoom](native-zoom.md) covered Overview Refresh. The device fleet and connected class acceptance remain separate.

## Integrated source regression

The full Admin source suite exposed that the Attendance fixture still used the scanner's previous button dependency. Commit `f79e6024455c54c59562d58150243e75bb09bc0e` runs the actual shared button in the scoped harness, verifies that the pending label and disabled state recover, and updates the changed scanner function's exact pin. Unchanged functions remain under the same strict check. All 399 Admin source cases and nine built-artifact cases passed. [Attendance regression](../../../../../scripts/admin-v2-attendance-route.test.mjs)
