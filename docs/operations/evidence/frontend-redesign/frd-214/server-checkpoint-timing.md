# FRD-214 Campaign checkpoint timing in Admin News

Local comparison base `7acfd7fddb3112c8906919f08633bd0c59e861f2`. Admin application source `3c2fbab9121f83d9734479f850846cdf3a85e23c` (tree `d71fce5344a2a88d57d6e9105edd6a2427bdbf72`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The seven-path manifest below pins the evaluated Admin change and its tests. At baseline, both compact browser fixtures showed **Upcoming 2** when the Campaign response reported one due checkpoint and the effects response reported one queued publication. The browser clock was earlier than the saved checkpoint in this controlled case. A subsequent Campaign-only failure made the mixed count unavailable while the queued publication remained in the effects response.

The monitor now counts queued publications from the effects feed. The checkpoint section shows separate due and future totals from the same Campaign snapshot. The existing Campaign read counts due checkpoints among the returned active campaigns with saved times. The monitor uses that validated count to derive the remaining future total. Missing or inconsistent schedule data leaves the dependent total unavailable. Active and paused campaigns keep their status and saved time in UTC, and an explicit missing time is visible on the campaign it belongs to. A failed Campaign read leaves the publication queue readable when its own read succeeds. An entirely failed refresh keeps the last successful timing snapshot under the existing stale banner. The execution history, publication and Player delivery retain their existing owners and meanings. [Campaign read](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts) · [News read model](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js) · [Timing panel](../../../../../admin/v2/src/routes/news-events/NewsEventsPanels.js) · [World Management checkpoint evidence](../frd-213/reversible-campaign-checkpoint.md).

## Local verification

Node v22.23.1 passed 50 focused News checks and all 442 Admin Node checks. The installed Chromium suite passed 37 groups. The focused Chromium and WebKit cases ran at 320×568 and 1024×540. Each used 18 selected-class GETs and zero writes. They covered server due and future counts, a retained snapshot after all three reads failed, a paused saved time, a paused campaign with no recorded time, and a Campaign-only failure while one publication remained queued. The unchanged permission fixture stopped before any Campaign read. WebKit reported the existing shell report-only policy and capture stylesheet notices and the four deliberately injected read failures. [Mounted News checks](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) · [Prior partial availability evidence](partial-feed-availability.md).

Local artifacts are under `work/frd214-news-campaign-timing/` in the task workspace. Paths below are relative to that directory.

| Evidence | Local artifact | SHA-256 |
| --- | --- | --- |
| Mounted baseline | `baseline.log` | `98bb846265f2837d31d2f75605b8495ad87de0541a1b5ccadbcf90d5de9b4836` |
| Exact seven-path source manifest | `source.git-blobs` | `571632bfa8646a7d2d92645508e9a98082fb2a0fd1bf3ebc2be2461b716d36b4` |
| Full installed Chromium | `chromium-exact/admin-v2-news-events-browser-results.json` | `794fa8acb359f980c93d42320daaed27f31734ca91983db240b71408c2505d26` |
| Compact Chromium | `chromium-focused-exact.log` | `6fa914d9318754f446264555911b15477fd3acfd3b00c26ca6dbaf1af7943791` |
| Compact WebKit | `webkit-exact.log` | `65edaeed289dd54bf4aa85188c314672b444d20fd37abd9b072956649fea9884` |
| Focused Node | `node22.log` | `370bf14c092217493e37b706e7b90aa5df41e7e3957d07bffef87c30aadffd31` |
| Full Admin Node | `admin-node22.log` | `8f4c95ebb359cff54215a532a4a0fc617d942e17d66f32d469a9c49dfe931827` |
| Mounted permission denial | `permission.log` | `b2e8b5c31adcdb9ff671e5f675e072b0a7fd8476adc3c92491976d0107e3c0f5` |
| Server-due count at 320×568 | `chromium-exact/news-campaign-timing-server-due-320x568.png` | `3771ca3c5a107268eccfb60dff5b0735bb750f8c3db4cdc37524004867f15fcf` |
| Paused with no recorded time at 1024×540 | `webkit-exact/news-campaign-timing-paused-no-time-1024x540.png` | `56437473312c6e0cf03e77f23bc22893f2b3ffb4cd234b880bf2c4f81fa31354` |
| Campaign unavailable at 1024×540 | `chromium-exact/news-campaign-timing-schedule-unavailable-1024x540.png` | `b9d84757b630dbb7d8f3b6257139ca9027a292a94ae5ccc8c38c0b081366e9e8` |

The real scheduler, publication worker and scoped Staff and Player bulletin reads also passed locally with a disposable class fixture. Protected scheduling, Staff publication and the corresponding Player bulletin and delivery remain open under the existing Campaign and publication owners. [Loopback scheduler and publication](../frd-213/scheduled-publication-loopback.md) · [Recorded Campaign publication evidence](recorded-campaign-publication.md).
