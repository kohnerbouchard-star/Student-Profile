# FRD-011 Admin responsive navigation

Implementation commit `ccd6e6184cf2008dd147d24c8fb48d643900abd0`. [Shell owner](../../../../../admin/v2/src/components/AdminShell.js) · [Component stylesheet](../../../../../admin/v2/styles/components.css) · [Mounted regression](../../../../../scripts/admin-v2-responsive-navigation.browser.mjs)

On the earlier mounted `#players` route, native Tab reached a fully offscreen Overview link after Skip at 390×844 and 360×320. Activating Skip wrote a fragment that the hash router interpreted as Overview. The shell now owns the closed rail's inert state. When opened, the rail moves focus to an available item. Escape and backdrop close restore toggle focus, route activation moves to the stable main element, and crossing the responsive breakpoint reconciles focus. Skip focuses main and preserves the current route/hash. The component stylesheet owns rail geometry and responsive toggle visibility, replacing the conflicting rules in `shell-ux.css`.

## Verification

- Dedicated pinned Chromium tests passed at 320×568, 390×844, 683×384, 1024×540, and both sides of the 760/761px transition. Checks covered closed-rail exclusion, visible open/close focus, keyboard route selection, hash-preserving Skip, keyboard egress, backdrop and document width.
- A separate actual [native Chromium page-zoom](../frd-010/native-zoom.md) probe mounted Players at 200% in the same 1440×900 window. CSS viewport changed from 1440×813 to 720×406 and DPR doubled. The rail was keyboard reachable, Escape returned focus, Skip preserved `#players`, and the document fit its viewport. The 683×384 fixture case is an additional responsive case.
- The pinned retained Admin smoke passed 35 checks with eight expected legacy-contract exceptions and 12 screenshots with #1118 integrated. The source suite passed 69 cases, including CSS ownership. No route, API or release changes are part of this slice.

Continue with the existing Admin page frame and named table/dialog owners. Full route matrices, keyboard reachability across every overlay, and classroom devices remain to qualify.

## Isolated Admin rail and Player Store slice

Local source `6c22cb9abc2592b5168c57dd0f5cb9203727d65a`, tree `1ff444cab0d8b0be756487480a7a646b1bdc9bc1`, applies the Admin rail and [Player Store dialog](player-store-dialog.md) changes over the [shared-controls candidate](../frd-010/isolated-catalogue-candidate.md). The slice contains nine changed paths relative to that candidate. Its dedicated Admin Chromium fixture passed 320 × 568, 390 × 844, 683 × 384 and the short desktop and breakpoint cases. The Admin source test passed. The three Player Chromium reflow and focus cases passed, with three expected duplicate mobile profiles skipped by the test definitions.

The Admin browser receipt is `6763f4ba3b4cd267cb283544875062efd7afd1505b2a67ccca7479f2bcbf46ba`, the Admin source receipt is `7b7205ad764e9ae4619b454eb20f4aee9fb38cea2c6c0759fe77a864fbe94246`, and the Player dialog receipt is `6f44bd36165232d420820e07fcc89fff17554d0ac469c0ebc2ff67d95cab931f`. This isolated slice awaits its own review and the remaining responsive scope retains the existing route evidence.
