# FRD-213 and FRD-214 exact Campaign news publication

## Source and scope

The initial application is `72746fa444d0c5b4a2088c45a54420ee127f4b61` (tree `bbc7caa09c04216d6e44dca54165bbb82c54333e`). The [World Staff dispatcher](../../../../../backend/supabase/functions/admin-api/worldRuntimeOperations.ts) adds one GET at `/games/{gameId}/world/campaign/effects/{effectId}/publication`. It uses the existing class, role and rate-limit guards. The [publication reader](../../../../../backend/supabase/functions/admin-api/campaignPublicationRead.ts) checks the exact public effect reference, completed state, `publish_news` kind, supported class audience and persisted command key. The public bulletin must match the same selected class, key, writer and Campaign metadata. Its original headline and body, the opaque bulletin reference and its row creation instant come from the [existing Campaign publisher](../../../../../backend/supabase/migrations/20260920081800_phase15_reassert_campaign_market_routines_v1.sql). Stored microseconds are preserved as UTC. A recorded inactive bulletin remains historical publication evidence and carries separate current Player News status.

The [Admin News controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js) keeps the reviewed effect identity through timeline reorder, starts the scoped read when the drawer opens and retires outstanding work on close or route change. The [drawer presentation](../../../../../admin/v2/src/routes/news-events/NewsEventsDetail.js) distinguishes loading, absent history, a retryable failure, and last-checked content after a failed refresh. Publication, individual delivery, acknowledgement and decisions remain separately labeled.

## Connected local evidence

The isolated native fixture used PostgreSQL 17.6, PostgREST 14.14 and the pinned Supabase SDK. It loaded production schema and the [canonical Campaign publication routine](../../../../../backend/supabase/migrations/20260920081800_phase15_reassert_campaign_market_routines_v1.sql) in a disposable database. The routine created ten fixture bulletins and replayed the reviewed command without replacing its stored copy. Fixture-only posting times made fractional precision and the distinction from worker claim and completion testable. The actual Staff World handler and the actual Player World handler agreed on the same opaque reference, original text and posting instant in two classes that used the same command key. The second class kept its own bulletin.

The proof retained inactive Staff history while the Player read returned no active story. Hidden, missing, pending, wrong-class, unsupported-audience, wrong-effect and mismatched provenance cases yielded unavailable. Both Player sessions with expired or revoked state were denied. Anonymous and authenticated direct table access was denied. The Staff and Player journey made 46 authorized read operations, including the Player’s read-only bulletin resolver. Before and after fingerprints were identical. Query plans used the effect public ID and the bulletin’s class and shock key indexes.

| Connected evidence | SHA-256 |
| --- | --- |
| Exact Staff and Player receipts | `dca7e7e9e8e4ef16bf14e9695ca7c6e981d1ba929d8da9c16eff6b275f1958d8` |
| PostgreSQL index plans | `e0af3fa7b17fe3d65fa4811ab3785007f5ccfb4fe2e6008230f75955e9859c5d` |
| Matched production source manifest | `c097834cf6f88bdfde821b8e8627cba243c8b24a27dcb9276713a165ceed6725` |
| Matched data fingerprint | `e5d219967a27f5c6f5514d3e91208b632c6ad11796cbcbe83bf468f298a5577f` |
| 421 Admin API checks | `df743a0dfaa148507dfc931b59baf1577cdfb327aec39825184d7c9dd15c9d12` |

## Mounted Admin verification

The final drawer copy is in `d2da049763e09af3f2596b820076dec11fb8dcfd`. The [installed Admin News suite](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) passed 23 Chromium groups at 320×568 and 1024×540. Cases verified exact bilingual content and line breaks, microsecond UTC time, retries, stale retention, definitive absence, class changes and focus return after reorder. Close and route retirement cancelled a held detail read. The new publication cases used five intercepted scoped GETs per case and zero writes. The active Player News feed wording reports what the bulletin read establishes. Keyboard users can reveal the definition key in the collapsed Reference details disclosure; ordinary published content uses the headline and body. The failed-publication reason prompt retains its enforced 12–1,000-character range.

| Mounted and source evidence | SHA-256 |
| --- | --- |
| Final Admin News mounted checks | `d18f4503467ab3cb7f208f2cd8c98fb4d43b66e87719044e569968c46779c030` |
| 42 focused Admin source checks | `24e7e2b3d351a81a0d8fb0cdc0b490c5bc98c7ed4f6cc71bc01bf70adcf900e2` |
| Current publication at 320×568 | `42c3c026b7bf2978de5bfc787a3092f04ed2d952231efadefc76c36fca820200` |
| Retained stale publication at 1024×540 | `406ff111950a2b4a5e723342645ebfd93042edc402818fa04b80ca2d55c55c7f` |
| Inactive publication at 1024×540 | `4303d179114f3d27274855a2d7f832ecb335bc5e1a56dbb8bb6898648cc4e2dd` |
| All 28 Edge typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `1bc19bd8af38cc9cccf1fcf5d414c5835653013a15e2c41af7d7a5e6460fac48` |

UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Combined candidate gates

Application `36c5e77088ad4079374f87eeb8f0a1f9e2852e7e` (tree `d4452e2585f95137453badfe7b631f74074917d9`) includes the Player Inventory and Admin Banking inspection work. The root suite, 421 Admin frontend checks, 421 Admin API checks, Player verify, backend smoke, all 28 Edge roots, architecture and source-size guards, the 489-version migration audit and secret scan passed. The root suite skipped deterministic release archive comparison because GNU tar was unavailable and skipped the dedicated PostgreSQL Marketplace fixture. [Player Inventory verification](../frd-113/item-inspection.md#verification) · [Admin Banking verification](../frd-017/admin-banking-account-inspection.md#verification).

| Combined candidate evidence | SHA-256 |
| --- | --- |
| Root suite | `6a35bc55b87c00cc7c465691ba7561879ada71757b37c2fe2dce36b7b2b70d4f` |
| Admin frontend suite | `1fe99904ab1ec17e32d8894b231f90ed66a0f05deeeb00b4bf26a5d2be43c886` |
| Architecture and 1,773-file source-size check | `7c6b22f2759dbf153dbd941f4b2dd893d3c72951aee305d869676915fbcf40b7` |
| Migration audit | `ffb8257d16979623713f8c40e13b55b8cc4e4e6067a3b4b5d4e2c0921fd3dede` |
| Secret scan | `ca96391c18c078285284a8b05c683936a051f0c762f893ed1a7ec0eeecb0da4e` |

The latest Docker health check still returned Engine connection refusal. The exact migration tree remains `82bb2b7f4d5689c1580f1ebb7f4689edb5e63ce2`. The full migration replay, lint and connected Portfolio HTTP proof remain open. [Prior replay preparation and preflight](../frd-103/news-feed-and-dashboard-link.md#candidate-gates-and-limits).

## Next scoped work

Qualify the authorized teacher operation through actual Campaign scheduling, publication and the corresponding Player read in a protected classroom. The current connected proof joins the real writer and both real reads with disposable fixture classes. The teacher’s protected browser session, live scheduler and individual delivery, acknowledgement and decisions require separate evidence. [Campaign audience draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124).
