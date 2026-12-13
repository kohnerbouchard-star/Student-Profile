# FRD-020 Active selected Market history

On the previous source `edd142430fbb2c5210abb2acb890631d2b0690fc`, an already selected instrument kept its old recorded chart value after a new history observation became available. The fallback depended on selecting the asset again or choosing **Refresh price history**. A separate connected browser diagnostic on `a6a866bf819fa62432feb2d7dd6eb6189670c615` reached the new chart tick during a sale review, then the app-rendered Story briefing reset the chosen 24-observation range when it closed. Both cases belong to the existing scoped chart and terminal workspace owners. [Previous selected history proof](../frd-012/market-publication.md#selected-price-history-and-an-active-trade-review).

The selected history controller uses the already advertised authenticated detail read, with one request in flight and a 15-second default minimum between background reads. It uses the terminal’s existing scheduler tick with an independent due time. A selected instrument needs a known listing currency and an active Market view. Selection, route or session change retires the old operation. Hidden and offline documents do not start new reads, and they retire an in-flight history read. An explicit manual refresh and the initial asset read use the same owner. The regular quote directory keeps its own existing cadence and trade review keeps its reviewed terms. Four periodic logical reads per minute are possible for each visible Market tab before explicit actions or lower-level transport retries. This measures local scheduling and leaves the hosted budget and final adapter open. [Selected history owner](../../../../../player-terminal/src/features/market/market-history-flow.js) · [Existing tick](../../../../../player-terminal/src/realtime/player-invalidation-controller.js) · [Cadence and admission](../frd-021/market-admission-and-cadence.md).

The chart range now uses terminal workspace state scoped to the selected asset and listing currency. It persists through both in-place chart updates and shell repaint, and session replacement clears it. When both the observations and the status stay the same, a background read leaves the workspace alone. A confirmed empty response with an existing chart keeps the last loaded observations and marks them explicitly. **We couldn’t load price history. Try again.** names a failed read. The **No prices recorded** state is available when an empty response replaces a chart with no retained history. A separate responsive pass found native WebKit Checking account selectors were 23 CSS pixels high in the earlier desktop layout. The selected stylesheet gives the native selects the shared 44 px control height, keeping their accessible labels and keyboard behavior. [Chart publication](../../../../../player-terminal/src/features/market/market-quote-publication.js) · [Chart presentation](../../../../../player-terminal/src/pages/market-page.js) · [Checking account styles](../../../../../player-terminal/css/player-terminal-finance-v2.css).

The earlier installed test held a sale review with a buy draft behind it. The chart advanced from `ECO 0.0049` to `ECO 0.0051` without changing the quote, range, draft, focused confirmation or review amounts. Hidden time added no logical detail read. The next visible check kept its last loaded history when the scoped API returned an empty list. Chromium and WebKit passed both compact profiles. The four Checking control regressions also passed, including size, keyboard order and selected option reset. [Installed chart and review regressions](../../../../../player-terminal/tests/browser/player-market-value-meaning.spec.mjs).

An independent native check on PostgreSQL 17.6 and PostgREST 14.14 used the actual stored Player session resolver, stock directory and detail handlers. A disposable out-of-band fixture write added one persisted observation to ARC. Its scoped history moved from 32 to 33 points, through tick 43 at `ECO 8.2502`. The Market DTO exposed its timestamp at millisecond precision (`2026-12-11T00:03:00.654Z`). The directory quote remained `ECO 8.1251`, a sibling instrument and the foreign class kept their own observations, and missing and revoked sessions or a foreign-only ticker could not read it. The tests exercise stock reads and an isolated fixture observation. The market simulation publisher and protected connection need separate qualification.

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Initial chart cadence application | `a6a866bf819fa62432feb2d7dd6eb6189670c615` |
| Scoped chart range and funding control application | `0df415fa6184c573b757ffdaa7dc8019ca46db19` |
| Combined review candidate | `06aa63d90a5142224539680ba96c319a71fd03a2`, tree `abaa44e5fbebdde8f9a18ec041820b688f4c99dd` |
| Active chart baseline failure log | `40849a5737e2605eabf6c3311fc553ab09e182032a34dd5651689f16936bb29d` |
| Four installed cadence/review cases before the range fix | `556b8e26954a4c29c4b0858d13aaf06f2e174414c2b052f6feea089414aec4d5` |
| Four installed native Checking control cases | `461e4177bcc3996074d100312d6eafb43cc9a0ca6b787289584a20010ddcc6e6` |
| Native Market fixture and exact read owners | `13fbb4df6bac50d021a9874dcd378de701e516c10298be1e55d71616cf6edcfa` |
| Native scope verification before observation | `b877aca2a74b6c4038e6a3dd8e766bd18edd5528ff82f28ceb90262c905d9955` |
| Native scope verification after observation | `0422078ab36fe478675bbc763ad23ca4a732d076cf208d5ba493ca2e245602e8` |

## Combined candidate verification

The interim `06aa63d90` combined candidate passed 77 of 80 mounted Market, chart, review and Story cases on the first run. Three WebKit cases timed out in the initial run. All three passed the targeted rerun on the same candidate. The exact-root `npm test` and full Player `verify` completed. The root run skipped the deterministic archive check that requires GNU tar and the opt-in mixed-reservation database check. The standalone chart model passed 11 cases. The database migrations and deployed Edge sources are unchanged from the previous tested candidate.

| Combined gate log | SHA-256 |
| --- | --- |
| `work/frd300-market-range-final.log`, initial 80 cases | `540172b6d1fda931db04e868ceddd35e559e5fbf110f0c5e5ef1b8ca1c2e65a6` |
| `work/frd300-market-range-retest.log`, three WebKit reruns | `c1ce0a1c378e3595275b3f57869824639e9e098503af8b098e64c036f650b357` |
| `work/frd300-combined-root-final.log` | `fbb8af50fd7bd4eda73eddf4e033e6c189b6a7027c26efd0c37fa3fee033ac6f` |
| `work/frd300-combined-player-final.log` | `2c3e443be414328907b44906b4497c68fa231f22776915f35b8c1cd30a6b1380` |

## Readable Market sale review

The connected WebKit visual review demonstrated that the old translucent surface let underlying Market fields interfere with the reviewed terms. It also showed the raw public account reference in ordinary destination copy. The final dialog uses the opaque Player canvas and shows the listing currency’s Checking destination. The same exact account key remains available under **Support details** for lookup. The existing scoped transaction still uses that key and the unchanged reviewed price. The normal Tab order includes the summary, and native keyboard activation opens and closes it. Receipt-only settlement references use the same disclosure. The destination copy and 44 px account fields were verified at the representative phone and short desktop widths. [Final connected Player evidence](../frd-300/paired-player-local.md).

The final application `b6fc7bac62a174afddcf0aefbb2e1f02c8801fd9` passed 108 mounted Market, trade, chart and Story cases across Chromium and WebKit. Repository `npm test` and Player `verify` passed. The root suite reported the GNU tar deterministic archive comparison and opt-in mixed reservation replay as skipped. Backend and migration files are identical to the earlier verified source.

| Final gate log | SHA-256 |
| --- | --- |
| `work/frd300-exact-root.log` | `e28d5df17544f89b05eb764cf806d5e6f055f7e968b068a61d1d4ee3416934ef` |
| `work/frd300-exact-player.log` | `94bd9ad1bcc3981aeba93e0c7124738a39f140f61d05fa3949b5653b9068548b` |
| `work/frd300-exact-browser.log` | `105a00204ad98a8db5d8b01e2e88b272c24c6d52eaca370babb7bab266c44cd1` |

## Exact price through trade review

The quote display and chart retain stored decimal text. The existing trade transport converts the reviewed price and funding amounts through JavaScript Number. The admitted four-place prices `999999999999.9997` and `999999999999.9998` become the same Number. A selected tick alone cannot establish which exact price the Player reviewed. Keep the existing command price bound below `1000000000000`, retain admitted allocation limits and reuse the existing Banking currency scale. The database stores settled gross to four places. Broader-scale totals need their own receipt and ledger proof.

The isolated source-only Stock child `cf3d3cf3364e9f187f172c0fbda7e849712a79cd`, tree `c89af1acbb2438efac1122c5355b358b9ff4fd5c`, follows exact Stock read parent `86624c7089d9be96186776953685132659752e8f`. Quote creation and sale accept an explicit decimal price and paired funding field on the existing public route. The numeric input and its original quote request hash remain stable. A stored buy quote still settles by its quote key. Exact receipt fields come from the database’s decimal text alongside the existing numeric properties. The original wire form is retained for same-key retries because the request hash includes the funding JSON. This child changes seven backend source and test files. SQL, scheduler and application release inputs retain their earlier source.

Pinned Deno 2.9.3 passed all 20 focused scoped handler and repository cases and typechecked the Stock Trading, Stock Read and Classroom Edge entries. Evidence log SHA-256 `1b27e8fb0a42a7e85712b609e383dd1edd60c7d75ac05deb7411567333eeb821` is in `work/frd020-after-stock-precision-review-plan/`. The actual PostgREST numeric binding, exact ledger settlement and same-key replay, plus the Player form, adapter and retained review, need their own proof. The mounted Market quote and chart acceptance at the earlier ordinary amount remains valid on its exact source.

The exact local `cf3d3cf3` fixture applied all 476 migrations on PostgreSQL 17.6 with PostgREST 14.14. The actual Player Edge rejected `999999999999.9998` at valid tick 42 with a typed stale-price response and no business-state change. The exact `999999999999.9997` created a quote and a receipt with unchanged price text, added `0.0001` shares and debited Checking ELD `100000000` once. The original receipt replayed after tick 43. Same-class and other-class sessions were denied. The database and listener were removed. Manifest SHA-256 `6780c01050e5437bbbe3ff92b21968da5fd6f8a170e671da7d8876745260f472` is in `work/frd020-trade-decimal-native/run.QuR1OR/`.

The separate Player transport child `0df26b416d01385e1acf472cb4619548d1db03d0`, tree `e2cce252166ddb1b07a0c1c31767ec24eab879ea`, preserves decimal strings and idempotency through the existing public API. All 13 focused pinned Node checks passed. Mixed or malformed requests made no fetch. The mounted Market still needs fresh exact price, funding arithmetic and authoritative receipt binding. Native sale and cross-currency settlement also remain open. The exact-price children are separate from the initial Market review.
