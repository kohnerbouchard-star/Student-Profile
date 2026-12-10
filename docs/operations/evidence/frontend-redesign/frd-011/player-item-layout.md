# FRD-011 compact Store search and Crafting recipe layout

Implementation commit `73ef3e656c6e2e728cc06a4253ea236d09080e49`. [Store and Crafting layout owner](../../../../../player-terminal/css/player-terminal-economy-items-v2.css) · [Mounted regressions](../../../../../player-terminal/tests/browser/player-route-refresh.spec.mjs)

A mounted preview sweep exercised 15 installed Player routes at both 320×568 and 1024×540. Ordinary document and body widths fit, yet direct focus and element geometry exposed two masked layout failures. On compact Store, a 100% main-axis flex basis combined with a column toolbar and wrapping, sending search outside its toolbar. Keyboard focus could pan the page and clip headings and category actions. On Crafting, the wide recipe grid squeezed the name between its icon and status at 320 CSS px.

The Store search now remains in the stacked toolbar. At 320 CSS px the toolbar's scroll width went from 596 to 294 for its 294px visible width. At 390 it went from 736 to 364 for its 364px visible width. In both cases Tab and touch reached the field with no horizontal page shift. Store also passed checks at 768×600, 1024×540 and 1440×900.

On narrow Crafting, recipe status sits below its copy. The affected 320px row went from 499.41px to 221.89px tall, with its copy width increasing from 46.63px to 162px. The first word stayed intact. Existing selection remained reachable through pointer and keyboard at 320, 390, 1024×540 and 1440×900. Short laptop and wide layouts retained the existing three-column row. The pinned Chromium reflow suite passed ten cases with six expected project-scope skips, including both new regressions. The response relies on route-local sizing and preserves the existing global overflow policy.

The sweep located layout defects. Remaining route actions and release criteria need their own verification.
