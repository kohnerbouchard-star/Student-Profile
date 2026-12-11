# FRD-033, FRD-101 and FRD-103 — Public Story Market bulletins

11 December 2026, Asia/Seoul. Application source `fda69eb3ddd60bfa8eea0e624ec109c6303f6b97` and tree `01f45c57ad93506d0f65df92419acbacdadb0c15` on `feat/econovaria-frontend-redesign-freshness-20261210`, based on main `9ff263893ae5bdd4891c4f4f3539020e35bb2d4a`. This tranche implements the public news identity and Story bulletin read. The full routes and protected classroom qualification remain in progress.

## Source and authority

Player Dashboard and World News now use the same class-bound `mnb_` reference for the persisted market bulletin. Its digest binds the canonical class and event row. Dashboard applies the public, active and class filters before its result limit and drops the raw shock key. World News reads the existing ordering and accepts previously issued v1 cursors. Newly issued v2 cursors carry the public reference, with the stored sort key resolved only by the authorized server read. The exact category, class and same-tick ordering stay with the existing World read owner. The backend validates the reference consistently across both reads and Chronicle. [Shared reference](../../../../../backend/src/shared/marketBulletinReference.ts#L10) · [Dashboard read](../../../../../backend/src/domains/game-dashboard/infrastructure/supabasePlayerGameDashboardRepository.ts#L319) · [World paging](../../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts#L134) · [Cursor parser](../../../../../backend/src/domains/countries/api/playerWorldRequestParser.ts#L64)

Chronicle matches the signed-in class and delivery recipient to the completed Story claim and resolution and to the exact frozen Market News effect. It verifies the authoritative publication using the writer’s shock key, owner metadata, recorded text and tick. The rule covers the current bounded or hashed writer identity and strictly verified rows from the earlier raw identity. An ambiguous or conflicting row is excluded. Both role views show the same public active bulletin, original copy and recorded posting time. The projection contains the bulletin reference, headline, explanation and timestamp. [Scoped SQL and cursor resolver](../../../../../backend/supabase/migrations/20261211041509_read_public_and_story_market_bulletins_v1.sql) · [Story writer](../../../../../backend/src/domains/storylines/infrastructure/stockMarketStoryNewsWriter.ts#L16) · [Public receipt projection](../../../../../backend/src/domains/stocks/contracts/storyMarketBulletinChronicle.ts#L23)

The migration introduces service-only reads and an index on the existing stock market event table. The stock market writer and original market calculation key retain their existing contract. The audited schema retains 208 registered tables, 463 foreign-key edges, 207 deletion positions and the same review, batch and finalizer sources and grants. [Prior deletion scope](story-route-purge-qualification.md#local-verification)

## Connected local evidence

The isolated PostgreSQL 17.6 and PostgREST 14.14 runs used the pinned client and actual owner paths. Current and archived Story writers produced the bounded short ID, hashed ID and qualified 130-character historical ID and verified replay. Unknown recipients, other classes, incomplete claims, altered copy or ticks, invalid ownership, inactive or hidden bulletins and conflicting raw/hash identities were excluded. The cursor RPC enforced its service ACL, class, public visibility and recorded tick.

The actual Player and Staff Chronicle handlers and the Player World News handler returned the same two bulletin references and posting times for the same fixture records. The Chronicle cursor carried the exact timestamp and public receipt across a posting-time tie. The connected proof made nine Chronicle and roster reads plus five World News requests and preserved all tracked rows during those reads. The separate World proof traversed four one-row pages using a stored Korean key with commas, quotes and a backslash. Its v1 request returned a safe v2 continuation. It rejected wrong-class, wrong-tick, inactive, hidden and missing anchors.

The native source pins include migration blob `c7c480a962accc5655ad9c6f3eb985329bb6a222`, the shared digest helper `fdecfbc9c936a17d6a410eea67cf12da552dc210` and historic writer blob `bd18441383e590aab3a0994772ef5a62efc8f3ea`. The isolated writer test used a fixture-only time tie to verify continuation. The reviewed class-deletion catalog retained digest `a88e701ea9c2833ed9573a2307c16b201a6802916d219f83b3a611ad672f9de6`.

| Connected native receipt | SHA-256 |
| --- | --- |
| Writer replay assertions | `5bda4f23b76cf4e587b776225a25759eec17e49ff10ba30b3488c4386df10adc` |
| SQL assertions | `3daad608997968e68415243a4e031834aba0fab3d556ba8061c8efe7718a0a18` |
| Pinned SDK and HTTP ACL | `66ed5fc70a921ab1603f60465c74d1c21dd18707b1914204cd00c64a4c437e0b` |
| Player and Staff Chronicle plus World News handlers | `abcdd77d91b0c165952c5de828477d63c49c7e22c088498df0e1e6523b222b5d` |
| Equal data fingerprints | `46dba61c39f8ca6a47f9c3852e588e621930b2169ceb8ba7dd3c44dc2fe5fffd` |
| Exact source pins | `1f3ffcec30ef814880dbe89eecde63c7d551358da50f6b94165795905cf3a328` |
| Independent World News compatibility and punctuation | `e74f8827cf07834248fe709cea38699482c408ad9c1744b7b537fac8de95fa20` |

## Player and Admin experience

Both role views now show a named **Market bulletins** disclosure with the stored posting time under the headline. In a delivery with a successful empty read, the new label is “No public Market bulletins to show for this delivery.” A failed read offers a retry. The text reports publication and gives the recorded bulletin body. The existing World News view now uses canonical `publishedAt` for the displayed date and retains valid `createdAt` support for older inputs. Previously it could show “Current” when only the canonical field was provided. The missing-time wording is “Publication time unavailable.” Dashboard and World News use the same opaque reference when a selected Dashboard story opens in News. [Player receipt](../../../../../player-terminal/src/features/chronicle/chronicle-delivery-effects-view.js#L124) · [Admin receipt](../../../../../admin/v2/src/routes/players/PlayerStoryChroniclePresentation.js) · [World date projection](../../../../../player-terminal/src/api/country-news-read-model.js#L56)

Staff protocol had 15 passing checks and installed synthetic Chromium had 22 passing groups. The 320×568 and 1024×540 fixtures verified exact timestamp, long bilingual copy, escaped formatting-like text, empty versus failure, keyboard retry and older pages, and cancellation on Player and class changes. Each bulletin fixture made five scoped GETs and zero writes. The Player Chronicle matrix passed 24 mounted cases, including eight dedicated bulletin cases across Chromium and WebKit at the same two sizes. Dashboard passed 111 backend checks and eight mounted handoff cases. [Staff mounted cases](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L1665) · [Player mounted cases](../../../../../player-terminal/tests/browser/player-chronicle.spec.mjs#L1331)

Player World News passed six further mounted Chromium cases and 17 date projection checks in UTC and Asia/Seoul. The mounted fixtures exercised keyboard selection, recorded and unavailable posting times, exact article identity, readable compact layouts and retained bulletin wording. UI text acceptance is bound to audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The planning and Campaign drafts remain open at #1132 `da9220efaf7221ca34db11ad8a77ba7491a56339` and #1124 `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca` respectively.

| Mounted receipt | SHA-256 |
| --- | --- |
| Staff Chromium | `62cc0b43ad8979750e36bb0f5945b3a479103ecc60b9386bcd4a24a14c105e9e` |
| Staff bulletin, Chromium 320×568 | `8fbe7ef1c80c10485814ed75994e313ad4bc5f897d90e9cd9e1378d13fcc1384` |
| Staff bulletin, Chromium 1024×540 | `1d7f12e7fb1ef665191704cd28c51a3af22c7a151084fe95653832fcfe77db2f` |
| Player Chronicle Chromium and WebKit | `79d9cd5ae486fa2cc9d333bbb221ee300805de36b569ed23c953d95d2067825c` |
| Player bulletin, WebKit 320×568 | `f56b99a1744a773a7f1fd93c62f9e649e0a0f16e134aec702c77ee997ca0c645` |
| Player older bulletin, Chromium 1024×540 | `bb30f8b6b34dd491512d037c2d089539f91b6f7753868b4f0ece21a8173b95b5` |
| Dashboard to News, Chromium and WebKit | `922f88f93530e28f74f15af578143d9d5ae262cb71bca529e42b0aa9546cd1ff` |
| Player World News publication date, Chromium | `ba6cc4db78634929daede054c02b2a18857dc1faf353cfd084bb159b57de47fb` |

## Candidate gates and limits

Root tests, Player verify, Backend smoke, all 28 Edge entry points, Admin frontend (419 checks), Admin API (414 checks), Player World (29 checks), runtime source-size, the 488-version migration audit, storage lifecycle and secret scan passed. The first architecture check exposed new domain-to-domain imports for the shared bulletin identity. Moving the pure identity into the shared module restored 68 deep imports and the final scan retained 210 compatibility-marker files and zero oversized sources. Root skipped the GNU tar deterministic archive and dedicated PostgreSQL Marketplace cases.

| Candidate gate | SHA-256 |
| --- | --- |
| Root tests | `45e384b93f4d74ba9bb73956007ed64407d6d7e74cf0aab0907ae85f2451778a` |
| Player full verify | `c6c084d3f617a994cadc405bd18b94ab376c453b449c8ed52cebc85b13cea94d` |
| Admin frontend | `96d2c155c89a2c5521d71638859cbefd6eca0d619878a5b6fb46a950c9d5b635` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `a88d5870c8b1c048af630d89934f96471adb32a261c8fd1a12b88a10d8f286e0` |
| Frozen replay preparation | `4a2d43b7b716db6e0ca029f3651a3ff3e3b43d211493aa5e7e3cb838e34e6714` |

The exact 488-version migration tree `ca5ce75f9239412e6a19f8ecd731f1de65d0e1f0` and frozen Portfolio adapter prepared successfully. Docker’s Engine refused the connection before the isolated script started any resources. Full replay, schema lint, Portfolio HTTP and protected classroom verification remain open.

## Next scoped work

FRD-103 needs the Player News page to request the real existing continuation for older public records. Its normalizer and browser transport currently keep the first page even though the backend can continue. Preserve the selected bulletin and keyboard focus through a refresh or older-page request and retire held responses on filter and session changes. Give the Dashboard-to-News handoff a bounded way to resolve the exact public bulletin when it is outside the first page. Separately qualify any later claim of Market calculation inclusion through a committed stock tick. [Existing Player News transport](../../../../../player-terminal/src/api/backend-routes-core.js#L199) · [World pagination owner](../../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts#L134)
