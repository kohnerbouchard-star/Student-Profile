# FRD-214 Admin News publication recovery target

## Exact source and behavior

Application `d76fc5c1b15c6e6ae5c7d1b8e7ec65e1eda6e047`, tree `0a8c30afd71ca16adb0ba2a6dacb6955f0f16cbd`. The [News controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js) captures the identity associated with the rendered drawer, then confirms that the same publication effect is in the latest class feed as failed before using the existing recovery API. A refresh can reorder the visible rows while the drawer stays open. If the reviewed effect is absent, the pending recovery stops locally and keeps the teacher’s reason. The existing class, permission and idempotency checks govern the request. The controller keeps the effect identifiers private to the data owner.

The initial Chromium reproduction showed a different row identity in the intercepted request after a same-class refresh. The updated [installed regression](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) verified that only the reviewed effect is sent after reordering, with CSRF and matching idempotency metadata. Removing the effect before confirmation produced zero sends and retained the reason. Both cases ran at 320×568 and 1024×540. The suite passed 19 mounted synthetic Chromium groups and 37 focused Node checks. It made zero real writes.

| Local evidence | SHA-256 |
| --- | --- |
| Mounted reproduction before correction | `66714c13f95c38697cdae982235d43312f34b4c4ddba9d4cfc1dd28cf5068e0b` |
| Mounted regression and related Admin News checks | `7b5d73d14bd8bf9241301521e1f108097671d5873f687ef270f7093783f3c4a2` |
| Publication drawer at 320×568 | `87a000763f1b3ac9cdcb2ba3626465370767dd6b73ff6848c5d35abcaab956a3` |
| Publication drawer at 1024×540 | `bc9940855a06b29ecb0c8a0278786fca2ab364894d8f8ea81dc5d6a9792b7761` |

The existing drawer still distinguishes published news from unavailable Player delivery, acknowledgement and decision evidence. Protected teacher-to-Player qualification remains open. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Next scoped work

The installed partial-feed fixture confirmed that a warning for unavailable publication data appears alongside zero counts for News publications, Publishing now and Needs attention. Upcoming can combine the remaining checkpoints with an incomplete publication feed. Carry the known availability into the [panel counts](../../../../../admin/v2/src/routes/news-events/NewsEventsPanels.js) and [timeline empty state](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js), preserving available checkpoint information and the retry. Exact publication content and the connected delivery journey remain with their current Campaign and Story owners.
