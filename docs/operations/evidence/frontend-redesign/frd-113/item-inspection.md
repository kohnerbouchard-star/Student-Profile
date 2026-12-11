# FRD-017 and FRD-113 Player Inventory item inspection

## Source and scope

Application `48f34669be5c59b3a13367714404662fab27a5ff` (tree `6e1f640df6733e7b46e80b0b0b8942eff9ba6d51`). The [Inventory route](../../../../../player-terminal/src/pages/inventory-page.js) opens the [item inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js) by the existing public item key. The [inspection owner](../../../../../player-terminal/src/features/inventory/inventory-inspection.js) resolves the exact owned row from the current ready Inventory and handles loading, unavailable and removed rows. Duplicate, hidden and malformed private-looking references are ineligible. The current Inventory reader supplies the item facts and action availability. The existing item use and redemption owners remain the only write path.

Item cards and details distinguish reported quantities from unknown values. The inspector displays owned, available and reserved units, exact supported action guidance, known valuation and any supplied record metadata. Its copy explains reserved units in plain language and keeps a redemption request distinct from confirmed fulfillment. The same active category and list position survive opening the wide panel or compact drawer and returning via Close or Escape. An ongoing redemption review and previously confirmed receipt remain with the established [redemption lifecycle](../../../../../player-terminal/src/features/inventory/inventory-action-flow.js).

## Verification

The [mounted Inventory cases](../../../../../player-terminal/tests/browser/player-inventory-redemption.spec.mjs) passed 20/20 in Chromium and WebKit at 320×568 and 1024×540 using installed Player and scoped synthetic sessions. The final fixture synchronizes on the read-backed grid and measures the page offset at activation. Before, open and return offsets matched in all four profiles. Cases verify tap, keyboard, Close and Escape, exact item and category, missing quantities, known zero, unchanged focus after close, item and session retirement, and the existing review and receipt behavior. Inspecting the item made zero writes. The accepted redemption case made its existing single POST and the refreshed item detail displayed one available and three reserved units from the returned Inventory. The compact drawer kept both the close control and item quantities reachable.

| Local evidence | SHA-256 |
| --- | --- |
| Full mounted receipt | `fef75ffd202ea691ce5a954f7b15870913f3c78bcb7a6260e54e3e4d47d8f39b` |
| Mounted result summary | `45d7fb7f42b8251bb7bd890c13f8ade04c3b5af386f67c552c28c433f5f81617` |
| Chromium Inventory drawer at 320×568 | `3fef29fb5b0ccb6815d62b6b335ece3dbfeb6f2d954ffdfe775291faca5a6fba` |
| WebKit Inventory panel at 1024×540 | `f123d4097d9dba2a3bf863919f4126693c7de9c758c94692eebf01a8a6ce2921` |
| Exact application Player verification | `d9cdf161445fb9cba612bcb9c6ea4fafc6c5c79a552b119a22ecf6878edfac0f` |

The mounted fixture synchronization is pinned to `acaf8b4792ef30e67c1846a0cc547a8e28edc9d4`. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Next scoped work

Qualify the supported Inventory item’s related recipe and acquisition context with exact public identity through the existing Crafting, Store and Contract owners. Protected browser qualification still needs an authorized Player and Staff journey with actual redemption and fulfillment evidence.
