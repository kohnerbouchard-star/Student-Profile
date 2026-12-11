# FRD-214 Admin News partial feed availability

## Source and behavior

Application `152334ff377320eac91d96dd33ddd075ea8cc629`, tree `589072f85eaa7568cc34b0b6983d04119538a58d`. The [News controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js) derives count availability from the same class-scoped history, effect and Campaign reads that supply the records. News publications, Publishing now and Needs attention require the effects read. Upcoming requires effects and Campaign data. The [summary panels](../../../../../admin/v2/src/routes/news-events/NewsEventsPanels.js) show **Unavailable** for an incomplete count and **0** when all its owners return successfully with no qualifying records.

The [timeline](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js) keeps searchable loaded records and distinguishes partial results, a partial feed with no matching records, both timeline feeds unavailable, and confirmed empty. Available checkpoints stay visible independently. If all three reads fail on refresh, the existing stale state keeps the latest usable snapshot, including its partial count availability and the current query. The existing scoped retry and publication recovery ownership are retained. [Reviewed recovery target](recovery-target.md).

## Verification

The focused Node suite passed 39 checks. The [installed Admin smoke](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) passed 21 Chromium groups. The new cases ran at 320×568 and 1024×540. They verified one successful World event and one due checkpoint with the effects-dependent counts unavailable, search over the available row, retention of that row and query on failed refresh, partial empty wording, a schedule-only state with the timeline unavailable, and confirmed zero when all feeds loaded. The cases intercepted seven intended read failures, observed zero mutation requests and showed no private identifiers. The recovery cases continued to target the reviewed publication after reordering and sent zero requests once it disappeared.

| Local evidence | SHA-256 |
| --- | --- |
| Installed Admin results | `8d506052567bd4aba4dc8c293f8314ab17477db3e7b3ae00e630b7c9193f9f9f` |
| Focused Admin tests | `d30bc0b04bec277da475bfea1bd557339c9743af3ec15a4cca1551938e1c9004` |
| Partial counts at 320×568 | `83af08593a7ea8e574f2db94bc8b0e6993389c224d916359c3f376b0d0ed564c` |
| Retained partial counts at 320×568 | `b1f4fb7f637eed0ccfa3cef672008a1fbfeb2a770a74f99e163c02ff2327ed9c` |
| Partial timeline empty at 1024×540 | `c4339e7fec04404c2afefa97d2e1e38d4f5aff0346d332fc1d381824ad612322` |

The 320px view keeps the confirmed and unavailable count cards readable, and the 1024px empty timeline keeps the current filter and retry context. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The exact published content and protected teacher-to-Player delivery journey remain open.

## Next scoped work

Use the existing Campaign publication and Staff effect owners to inspect the exact stored headline and body for a completed public news publication in the selected class. The existing scoped [Staff effect projection](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts) reads the effect’s command key. The [Campaign writer](../../../../../backend/supabase/migrations/20260920081800_phase15_reassert_campaign_market_routines_v1.sql) stores that key with the public bulletin and its Campaign provenance. A direct Staff read needs to check class, effect kind and completion, the matching publication key, the public row and its source metadata before returning the recorded content. An inactive public bulletin can remain publication history and needs a distinct Player availability state. The Player World owner supplies the authoritative posting instant from the record. Delivery, acknowledgement and decisions require their respective Player and Story evidence.
