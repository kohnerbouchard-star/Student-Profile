# FRD-101 and FRD-103 Player News paging and exact Dashboard handoff

## Source and scope

Application `469134d1f21437325192a43f10387fb76647fa0c` (tree `87170ac203b83920dfb0a571b2ccb44976150987`) includes the Admin recovery application `d76fc5c1b15c6e6ae5c7d1b8e7ec65e1eda6e047`. The Player workspace blob is `754110624056ef1739200b7be8a15599d237134b`, the installed read adapter is `314f4968dd30372d5f4335b10c495dd6d1753cfc` and the service-only resolver migration is `5bca530175147dc04104bc69586cc27571586479`. The installed read adapter keeps supplemental exact and older-page responses separate from the shared first-page snapshot and rejects a malformed paginated first response before publishing it.

The Player Dashboard keeps the public bulletin reference from the shared Market bulletin contract. The existing [Player World read handler](../../../../../backend/src/domains/countries/api/playerWorldReadHttpHandler.ts) accepts an exact `bulletinRef` on the News GET as an alternative to the ordinary cursor query. The request uses the persisted active Player session. A service-role [resolver](../../../../../backend/supabase/migrations/20261211042847_resolve_public_market_bulletin_v1.sql) identifies a unique public, active bulletin in that class. The [World read repository](../../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts) checks the exact reference, class, visibility and active state on the projected row. Missing, retired and other-class references return a successful empty result. An unavailable read remains retryable.

The [Player News workspace](../../../../../player-terminal/src/features/news/news-workspace.js) owns the selected story and the pages loaded for the current filter. A Dashboard story can be read independently of the first News page. Older reads use the typed v2 cursor and the category recorded for the filter. Appended pages preserve the open article. An explicit refresh starts at the current authoritative first page and rechecks a selected bulletin outside that page by its exact reference. New Player sessions clear the previous selection and loaded pages. The [Player News presentation](../../../../../player-terminal/src/pages/news-page.js) exposes page and story retry independently, labels the loaded category range and describes supplied figures as reported estimates. Scoped Dashboard, World and Market reads retain their existing first-page data.

## Connected local verification

On PostgreSQL 17.6 and PostgREST 14.14, the pinned SDK and existing World HTTP handler ran against the actual scoped session resolver and extracted production definitions with synthetic classroom and Player rows. Dashboard's selected bulletin was 52nd in World order, beyond the browser's 50-story first page. Its exact GET matched the cursor-tail DTO, including the stored `2026-12-11T09:01:42.123456+09:00` publication instant. Three valid same-class sessions retrieved it. Five absent, hidden, inactive or foreign-class checks returned no story. A foreign class could read its own bulletin. Eight malformed or mixed requests failed validation, an explicit conflicting game scope was rejected and four missing, unknown, revoked or expired sessions were denied.

The SQL proof covered the partial index, grants, malformed references and an artificial collision with a rolled-back fixture. Anonymous and authenticated direct resolver calls were denied. The pinned SDK recorded 79 read-only database operations and unchanged before/after data fingerprints. The existing class-deletion catalog retained its reviewed digest, and the 11 synthetic purge batches plus finalization passed.

| Connected native receipt | SHA-256 |
| --- | --- |
| Exact source manifest | `2e7b8e4dd2895e46fa780d9651ae16624fa4f55bdc66ccdef0be4f266d2584c3` |
| World handler, stored Player sessions and pinned SDK | `022a1acf3801fded7aa6d79d8dda47230f2d221bd8f505b463084396684423be` |
| PostgreSQL resolver and grant assertions | `ae01f31ad104744dfff6c3029a47290e5bc3a7e18d99104c3dbe1862d5184458` |
| Equal read-state fingerprint | `bd524dcef505feeb6f7f91b717baf3d71be312c2527db6402601b6ae5a2fcd3c` |
| Reviewed class-deletion catalog | `a88e701ea9c2833ed9573a2307c16b201a6802916d219f83b3a611ad672f9de6` |
| Purge batches, finalization and drift refusal | `a582b735b62436da2dae79ae87ef48d9da56db527d2797bd6aa62531e9936800` |

## Mounted Player verification

See the [installed route tests](../../../../../player-terminal/tests/browser/player-news-reading.spec.mjs) and the [browser transport regressions](../../../../../player-terminal/tests/navigation-cold-entry.mjs). UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. A declared country without matching loaded details reads “Country details aren’t available here.” News distinguishes linked-story absence, linked-story failure, an unavailable feed and a successfully empty feed. The new controls distinguish loading, retry, new story counts and the end of the older feed.

Chromium and WebKit at 320×568 and 1024×540 passed 16 new installed-route cases and 16 Dashboard and cold-entry compatibility cases with synthetic HTTP responses. The new cases verify the exact Dashboard result with the ordinary News page excluding that bulletin, News-to-Dashboard-to-News scroll return, scope and category retirement, successful filtered continuation with header focus retained, independent empty feed recovery, and visible linked-story heading focus. The test traffic used GET only. The 320px detail keeps the selected headline visible above lower article content; the 1024px rail keeps long bilingual headlines and summaries readable. Focused presentation and lifecycle checks passed 62 cases.

| Mounted Player evidence | SHA-256 |
| --- | --- |
| Installed paging, retry, exact Dashboard story and retained focus | `a37bed34c3a831d9b21c9aafe6030617c16c89e5f23fe386a2655bd83cb146cf` |
| Dashboard, cold entry and publication time | `4820f30739892a1b9fd3f994859348712ae88190dbd9a9e1a63a3fd9d4b7660b` |
| Focused Player source checks | `110d04a1f0f67e459d67739e14d91db8fcb860afabcab993b611aef125daac2a` |
| WebKit exact linked article at 320×568 | `6e0d61877a758023cd42d3ef20034db1ff66d2d302392575d9509d4045c49c2b` |
| Chromium exhausted older feed at 1024×540 | `4d810c0b21af144b7b0173bf1611610b6b2c0983207e56431be07fc7ace29734` |


## Candidate gates and limits

Root tests and full Player verification passed. The root suite skipped deterministic release archive comparison because GNU tar was unavailable and skipped its separate PostgreSQL Marketplace fixture. Backend smoke, all 28 Edge entry point typechecks, 34 World checks, 414 Admin API checks, 419 Admin frontend checks, architecture and source-size guards, the 489-version migration audit, eight storage lifecycle checks and the secret scan passed.

| Candidate gate | SHA-256 |
| --- | --- |
| Root tests | `80315bb0d2d535412f5a3215c0d0535c3eaf291e72f1d43962012e17e913bd3b` |
| Player full verification | `4726673207c03d4ac611aa226c3ee3001802cb4388f6a2c7d24524f860600cd8` |
| World HTTP and persistence checks | `1fcb78a52003a65c94fe2920ba4390b29a71f4ebc599c84384f20eb5601c03a6` |
| Admin frontend | `1301c9882b538420327ebd0f042fdae15986ab9fe05f126fc80b50828550a494` |
| Admin API | `54e3025439da299db775a249eb6be3a652e440dbdc7b2b431c3a1d39dd8b123f` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `bcdbc16f9ac15b05cf81c69e7321885f948c024add57c87f5180230510e17b27` |
| Architecture ratchet | `33aa192402e765eca9cd749b7168cdb297cd05a2d201bc28bfee33482122873c` |
| Migration audit | `ffb8257d16979623713f8c40e13b55b8cc4e4e6067a3b4b5d4e2c0921fd3dede` |
| Storage lifecycle | `3a386eeaaee6e06a129ec1e91a4770ea478aba405d1489d82a52260b84f252c3` |
| Secret scan | `ca96391c18c078285284a8b05c683936a051f0c762f893ed1a7ec0eeecb0da4e` |
| Immutable migration preparation | `93d1f1049e6d41cb2e961fe12c76777a0d3d5799333ecbdf4d98b74a03b02bbe` |
| Docker Engine preflight, exit 1 | `68c2a3075baf5553dcbead6ab19b18f04555c41615a144f1a51f5771c2ff45a5` |

The 489-version migration tree `82bb2b7f4d5689c1580f1ebb7f4689edb5e63ce2` and existing frozen Portfolio adapter prepared successfully. The established [Docker-backed Portfolio replay](../frd-016/portfolio-values.md#engine-recovery-through-the-local-raw-socket) remains open. After the reported return of Docker Desktop, direct Engine health requests and the isolated replay preflight still received connection refusal. The VM and Desktop processes were present. The raw Engine socket was absent. The replay created zero resources and applied zero migrations. The isolated PostgreSQL and PostgREST run above qualifies the resolver and handler locally. Full migration replay, schema lint, Portfolio HTTP replay and protected classroom evidence are pending.

## Next scoped work

Continue FRD-103 and FRD-017 with authoritative navigation for named country and ticker records outside the loaded World and Market lists. Reuse the existing scoped entity owners and retain the current article and feed position on return. Actual inclusion in a committed stock calculation remains separate FRD-033 evidence.
