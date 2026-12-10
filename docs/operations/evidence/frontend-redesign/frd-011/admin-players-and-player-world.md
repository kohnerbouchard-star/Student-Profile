# FRD-011 Admin Players and Player World layouts

Local implementation `4cb71ba01dc6c12c491caa282cdefa27acac8706` advances both responsive owners against synthetic data.

## Admin Players roster

At 390×844 and 320×568, the previous compact roster clipped its heading and left all six sort buttons in the tab order. Enter sorted the roster while focus stayed on an invisible button. At 1024×540 and 1440×900, the table scrolled horizontally with long bilingual names.

The roster now uses the shared reflow table. The rendering keeps the first-row identity, selection, presence and View action in the existing Players owner. Mounted layout checks at 1440×900, 1024×540, 768×1024, 390×844 and 320×568 produced visible widths equal to scroll widths at 1,110, 699, 458, 366 and 296 CSS px. At native 200% Chrome 159.0.8154.6, 1440×813 became 720×406 CSS px at DPR 2 and the 677px table fit. All six sort controls were visible and unobstructed, Enter changed row order and retained focus, and View opened the correct drawer. Escape restored focus to the one-line View action. The layout cases each issued one read. Existing separate synthetic Players write and permissions cases also passed. Visual review covered desktop, phone and browser zoom. [Presentation](../../../../../admin/v2/src/routes/players/PlayerRoutePresentation.js) · [Styles](../../../../../admin/v2/styles/routes/players.css) · [Players browser checks](../../../../../scripts/admin-v2-players-browser-smoke.mjs)

## Player World travel review

At 320×568, the previous compact travel grid exceeded its 294px panel and the edge of the guidance sentence was clipped with no document overflow. The existing World stylesheet now constrains the compact track and quote facts and wraps long route legs. The mounted 320px panel, quote, facts and leg widths agree with their scroll widths at 294, 180, 138 and 180 CSS px. Visual review of 320×568 and 1024×540 confirmed the guidance and confirmation control were reachable. The served fixture also checked 390×844 and 1440×900. Six World browser runs passed, along with all 25 World runtime cases, route-refresh and 10-region map protection checks. The compact assertion matrix runs once on Chromium desktop with explicit dimensions. The existing confirmation and residency fixtures run in both Chromium projects. [World layout](../../../../../player-terminal/css/player-terminal-world-v2.css) · [Mounted World checks](../../../../../player-terminal/tests/browser/world-reviewed-quote.spec.mjs)

The installed Player shell still sends focus to the body and clears the selected destination when a travel quote publishes. A local browser probe found that focusing the review heading on publication placed Confirm next in the tab order. Keep the shell update and destination draft under FRD-012 and World FRD-102. Existing authorized quote and settlement behavior remains in the World owner.
