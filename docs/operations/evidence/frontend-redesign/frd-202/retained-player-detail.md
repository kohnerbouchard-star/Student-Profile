# FRD-202 Selected Player after saving Admin metadata

Local comparison base `0f58f1cc49756b78e2b5dd7ed32f9afdbd4884c1`. Admin application source `b194f2d073e6cea7b37b856e0fe02566c2b6c77c` (tree `16e9c51213e99096fd01a9a23acba92b97814ff7`). At baseline, an authorized metadata save followed by a roster refresh closed the selected Player detail and left keyboard focus on the document body at both 320×568 and 1024×540. The roster query survived, so the teacher still had to find the same row and reopen it. [Players task](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-202).

The selected Player detail now stays open while the roster refreshes. A confirmed save appears in the detail, and the displayed metadata updates when the roster returns it. If the roster read fails, the detail says it is showing the last loaded data and keeps that data visible. Closing the detail returns focus to the current **View** button for the same Player, resolved in memory by the existing Player resource identity. If the row is no longer visible, focus returns to **Search Players**. Search, filters and sort remain in effect. The existing class and permission checks, metadata write, credential write and Story reads continue through their current owners. [Players controller](../../../../../admin/v2/src/routes/players/PlayersController.js#L244) · [Selected detail lifecycle](../../../../../admin/v2/src/routes/players/PlayersRoute.js#L125) · [Roster controls and focus](../../../../../admin/v2/src/routes/players/PlayerRoutePresentation.js#L194).

## Local verification

The installed Chromium Players suite passed 23 groups. The added case also passed in installed WebKit at both compact sizes. It used the actual game chooser to switch from the initial class to a synthetic second class, selected Player 47 in a 48-player roster, filtered to active accounts, and sorted by Player name. Each viewport issued two metadata writes to that exact Player in the second class. The first write was followed by a held read that returned a reordered roster and the bilingual saved label. The second was followed by a deliberately unavailable roster read. The checks verified the same detail and edit focus, the last loaded label during the failure, and unobstructed keyboard focus on the matching row after Escape. Chromium also passed the existing keyboard sorting and View checks at 320, 390, 768, 1024 and 1440 px and the denied-role case without a roster request. The focused Players, roster CSV and import Node checks passed 42/42 on Node v22.23.1. [Mounted selected-class and readback case](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L434).

The mounted write and read responses came from a temporary loopback fixture with synthetic classes. The captures and receipts qualify this UI path locally. The connected class and protected release checks remain with the active integration and release owners.

Local artifacts are under `work/frd202-player-detail-refresh/` in the task workspace. Paths below are relative to that directory.

| Evidence | Local artifact | SHA-256 |
| --- | --- | --- |
| Mounted comparison on the base | `baseline.log` | `0683e52307c6f2df0e579d05b0f04c9256b4dc23c46e489e3869080a81188aac` |
| Exact four-path source manifest | `source.git-blobs` | `8cdb9103870f748b75c6ca6305e8cd946dbd2e9b3bb2e6db614b5a356c2f583f` |
| Focused Node | `focused-node.log` | `e44932c8f77c3794709a6bf0de2a006e164806c93c6df7c560e6a19f35136c12` |
| Full installed Chromium | `full-chromium/admin-v2-players-browser-results.json` | `763bc17c480bf520bd11c94508913ebe6847a405b2336cb5a6826bb49a4737a4` |
| Compact installed WebKit | `focused-webkit/admin-v2-players-browser-results.json` | `862175879c3f3f1d4a5a8ede4cb9f3b4f0c945aaed8a934f8de4790802fe8c03` |
| Saved bilingual label and keyboard focus at 320×568 | `full-chromium/players-metadata-readback-320.png` | `c9fe01086b37946111bc2008d6ca92957b61d357d5ee0b7caa9ff652eb302e0b` |
| Save confirmation and stale read at 1024×540 | `focused-webkit/players-metadata-readback-stale-1024.png` | `b414327164f533a06296b2ec3f2282aaa7f4417a449f0777b8e111c1c90c434e` |
