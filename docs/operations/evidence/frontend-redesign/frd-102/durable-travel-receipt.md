# FRD-102 durable travel receipts

## Source and scope

Application `2d7ed9f6668e8c2d2215ea91b4606d5b929e7ccd` (tree `4f5b79045f49252fe438e423da507c215aacd9ec`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The existing World travel owner serves the receipt and keeps the original departure, completion and ledger authorities. [Travel progression draft #1130](https://github.com/kohnerbouchard-star/Student-Profile/pull/1130) remains a separate owner for awards.

The Player and classroom API roots serve `GET /players/me/travel/receipts/:quoteId` under the dedicated read limit. The active session determines the class and Player. The read joins the original consumed quote to its exact retained journey. It returns the public identifiers, recorded fare and currency, departure and scheduled arrival times, and actual completion time when recorded. A missing or foreign receipt returns the same empty result. The lookup is read-only. [Route and handler](../../../../../backend/src/domains/world/api/playerWorldRuntimeHttpHandler.ts) · [Receipt query](../../../../../backend/src/domains/world/infrastructure/playerWorldTravelReceiptRead.ts).

The installed journey preserves only the public quote reference in same-tab storage, partitioned by an opaque public reference from the verified Player bootstrap. The reference differs when the session, Player or class differs. With browser session storage available, a reload restores “Check your departure.” The receipt action makes a fresh read and keeps a missing or unavailable result explicitly unresolved. When the read confirms the receipt, World issues a fresh context read. An active receipt can then lead to eligible arrival. A completed receipt retires arrival for that exact journey and stays readable through a failed World refresh. The Player can dismiss a confirmed completed receipt. On the same page an explicit retry uses the original write key. A rejection after an earlier unconfirmed attempt retains the pending quote. A definitive first rejection lets the Player request a new quote. [Player bootstrap](../../../../../backend/src/domains/players/api/playerSessionBootstrapHttpHandler.ts) · [Browser receipt owner](../../../../../player-terminal/src/features/world/travel-receipt-recovery.js) · [Player view](../../../../../player-terminal/src/pages/world-page.js).

## Verification

The isolated PostgreSQL 17.6 and PostgREST 14.14 fixture exercised 19 guarded endpoint cases, including 16 receipt lookups. It recovered the active original trip after a dropped departure response and the completed trip from a new authorized sign-in to the same Player. Its ledger showed one balanced transaction, two entries and one HWC 0.20 fare. Null reads for unconsumed, missing and foreign quotes did not mutate data. Anonymous, expired, revoked, malformed and wrong-method requests produced the appropriate denial. The fixture exercised the route’s read-budget dispatch with an injected disposable limit decision. It used production SQL excerpts.

| Evidence | SHA-256 |
| --- | --- |
| Native result | `a0e411b7c4a095940c59905a9b2697f75f44a7dada63665372beaa10b6fd89b9` |
| Exact native source manifest | `ef947c2928fa3c07c9cd6b43a2c5a453e7754c2fc3a9b3aea2b4502ed3d29eaa` |
| Native invocation and teardown | `294aa9968b9bf9a6f52d0e2ccd2a8416025ed03fc4697948364438872bb40abb` |

### Mounted Player and visual checks

The three-case fixture matrix passed all 12 Chromium/WebKit combinations at 320×568 and 1024×540 before the final dismissal scope guard. The final source then passed the reload and arrival case in all four combinations. It exercised an unconfirmed response, a same-key retry, a reload, exact active and completed receipt reads, an unavailable World refresh, dismissal and restored keyboard focus. The exact World source suite passed 29 checks. The mobile captures show the settled fare, UTC timestamps and both actions without overflow. The browser used a mounted API fixture. The native run above supplies separate HTTP, scope and ledger evidence.

| Evidence | SHA-256 |
| --- | --- |
| Three-case browser result | `7a9237bfe727a2094ed18434f157599f4d4e93679641bea3272da7f7d31b8a10` |
| Final four-profile browser result | `4a8b772a1bf8c4edf1cb3806e13cdebb0b6377edcaf8147621bdd042b4b24615` |
| Final browser invocation log | `21e7130611ac71642edf898f4b5fe501d9fb831aec9481286f875f4a9bed7105` |
| World source suite | `1be51e956dd66a6886dab65cbb0b33a1c9be06200340b63feb6825116760426a` |
| Browser source manifest | `de3bafdf3678fd991d1b5a855fe26dcdf32dcc0ebdde30e928f74119f414eebd` |
| WebKit mobile receipt detail | `133f31b1f8cf5e330e11c2f6af59717aa89d7d0f94165dc85f0126dc038cb869` |
| Four-profile capture manifest | `e3c9df83bb22496967f4d196a4c3e66161cc17e22e978b58bd495b083ee31ac5` |

### Assembled local checks

The assembled source `6dd4f324f52e43806fa7b1b8aa011f68d25b12ff` includes the refreshed REF-003 dispatcher evidence and the same application tree content. The root suite exited successfully. GNU tar determinism and the opt-in PostgreSQL Marketplace reservation case were recorded as skipped. The Player verification suite, architecture audit, backend type check across 28 entry points, backend smoke suite and migration version audit passed.

| Evidence | SHA-256 |
| --- | --- |
| Root `npm test` | `728b110f768b50c89f62c0bfb0c68c71af4f35e14a374d1bc2fc653b2b891d3b` |
| Player `verify` | `816b99b4cfefe161535d4dab4496d0d88ffcfbf8c09261ebf324407402ca95fb` |
| Architecture audit | `89c5415be4201fecfede176ec99a312a67596497402d81f299226c91a71cf0cd` |
| Backend `typecheck:all` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend `smoke` | `947b5a876587dc4dac7f7c1b971c112423a109d2d4ffc3194ad1556fc28c3466` |
| Migration version audit | `2c1e485b2eb67882a839c6598d5a61e73e44c5d3ab41e9d11ee1beff1e9221f3` |

## Next scope

Confirm the authorized protected Player journey through the Web BFF including quote, response loss, receipt after reload, arrival, and the original paired ledger entry. A null read leaves departure unresolved. Use the existing World authority to define a definitive disposition for a missing receipt before adding a browser release action for that state. Older World capability manifests continue to use the active-trip check. Persistence across reload requires browser session storage. The mounted and native runs used local fixtures, and protected classroom qualification remains open. [Earlier active-trip verification](checked-travel-departure.md).

## Authority for an expired unconfirmed quote

A scoped receipt reads the exact consumed quote and its journey. It can confirm a committed departure after reload. The checkout owner computes the comparison instant before acquiring the Player and quote locks. A request that captured an earlier time can finish after an ordinary read observes an elapsed deadline. Also, the current checkout sets `expired` and raises inside one transaction, which rolls back that assignment. A plain missing receipt and an elapsed deadline still leave the original checkout unresolved. [Receipt read](../../../../../backend/src/domains/world/infrastructure/playerWorldTravelReceiptRead.ts) · [Checkout authority](../../../../../backend/supabase/migrations/20260727102000_fix_player_travel_checking_account_v1.sql).

The next child can add a guarded explicit close operation for the same original quote. It needs the checkout owner's Player and quote lock order and the database clock after locking. If checkout wins, the operation returns the exact existing consumed receipt. If a created quote has passed its deadline and the close wins, the original quote becomes durably expired and the later checkout sees that terminal state. Missing, mismatched and pre-deadline states still require recovery. The child needs a connected exact two-order race, proof of one fare for the committed winner and proof of zero ledger posting for the expiry winner. Travel progression remains with `feat/world-travel-progression-20261210` at `4bc5ce3979f53f6031978cc818ef529ec744e20d`, draft [#1130](https://github.com/kohnerbouchard-star/Student-Profile/pull/1130).
