# FRD-010 freshness component slice

Branch `feat/econovaria-frontend-redesign-freshness-20261210` is stacked directly on local references commit `9dc2c4c14dd0e6cf455d14dcb241e0eeea2a892e` and fetched main `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. Runtime and test contents are recorded by the pre-ledger tree `75f15888a6c7949214491b7306b496114fd255b9` and exact file blobs below.

| Path | Git blob |
| --- | --- |
| `admin/v2/src/components/AdminFreshnessStatus.js` | `b6e366eded8a91d378afe0de9ec0ca07ccb0aace` |
| `admin/v2/styles/components.css` | `8788e8f76e9257f6386c1112bb6c1fcffa198a8a` |
| `player-terminal/css/player-terminal-interior-v2.css` | `47530717f5a85be607973e0988ce619a97e1c870` |
| `player-terminal/src/components/player-interior.js` | `4f479af8b516e87ec76f609f1021006ae2d63c8d` |
| `player-terminal/tests/terminal-live-render.mjs` | `87dc64d30e256bcbf91bb3015ac2ab80e5ee40c1` |

## Served behavior

- Admin presents initial load, refreshing, current, empty, retained stale data and unavailable as distinct states. It formats epoch-millisecond timestamps using the existing class time helpers. Retry retains the route's existing callback, stays outside the live announcement, and provides a visible keyboard outline and 40px target.
- Player reports a failed live read as unavailable. During narrow layout, the header shows updating, reconnecting, offline and unavailable beside the existing notification and Profile controls. Healthy status remains compact and hidden at those widths. A long route name may ellipsize in the breadcrumb because the header prioritizes the warning and controls. The full page heading remains visible. Shell, read/store authority and request behavior retain their current owners.
- Both components reuse the FRD-004 surface, action and state roles with text indicating meaning. Public API, route, migration and release contracts are unaffected. The remainder of the control/state catalogue still belongs to FRD-010.

## Checks

- Node v22.23.1, macOS arm64. The focused Player source run `node --test tests/terminal-live-render.mjs tests/app-lifecycle-characterization.mjs` passed 53/53, including the additional failed-publication label assertion. `npm --prefix backend run typecheck:all` passed for all 28 Edge roots and `npm --prefix backend run smoke` passed on this slice's working tree. The later Admin timestamp correction touched only the frontend component.
- Player locked Chromium 147.0.7727.15 desktop/mobile ran the route, responsive shell, Banking freshness and Market review suites. 36 passed and six project-specific cases skipped. It used the checked-in CI recipe for the synthetic runtime fixture.
- A separate locked Chromium 159.0.8154.6 mounted fixture probe checked 15 Admin and 15 Player combinations at 1440×900, 390×844 and 320×568. Admin Tab found a visible solid Retry focus outline, and Enter issued the scoped read and returned to ready. Player changed all statuses without replacing the Store main node. Warning/error stayed visible without document overflow or action overlap. An additional News run verified the full heading and the compact breadcrumb tradeoff. [Admin receipt](admin-browser.jsonl) · [Player receipt](player-browser.jsonl)
- The first full Admin browser run timed out waiting for the session-validation gate while running alongside Player checks. Two separated retries passed 35 checks with eight expected legacy exceptions and 12 screenshots each. The final retry included the epoch-timestamp correction, which also passed the targeted mounted probe. `npm test` passed on the corrected candidate.
- Runtime evidence here is synthetic and local. Continue FRD-010 with the existing control and empty/error-state owners, then progress FRD-011 after its prerequisites. FRD-014 separately tracks existing #1122 and the Admin Loans canceled-read re-entry gap.
