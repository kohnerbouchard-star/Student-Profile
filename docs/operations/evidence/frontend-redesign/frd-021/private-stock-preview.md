# FRD-021 Preview publication of committed stock changes

The existing runner can publish a second Market event for one explicitly configured preview class. The server-only `STOCK_MARKET_PRIVATE_TICK_V2_PREVIEW_GAME_ID` setting accepts a canonical class UUID. The checked-in environments leave it unset. Unset, invalid, foreign, closed or unauthorized scope issues no checkpoint reads or private requests. The existing public event still uses its established payload and outcome handling. [Runner admission](../../../../../backend/src/domains/stocks/api/stockMarketRunnerHttpHandler.ts) · [Runner operation](../../../../../backend/src/domains/stocks/application/runStockMarketRunner.ts).

For an eligible preview tick, the publisher checks the existing observation revision before and after the authoritative apply. It requires the full applied batch and exactly one committed revision in the same class. A concurrent revision, missing checkpoint or incompatible batch leaves no private signal. The event uses the opaque class topic and sends only version, class reference, exact revision string and the public tickers matched to the active listing batch. The receipt indicates a stock observation to reconcile. The runner path supplies the signal, while the checkpoint and scoped reads also cover committed archive and other observation changes. [Scoped revision](stock-observation-checkpoint.md) · [Preview publisher](../../../../../backend/src/domains/stocks/application/stockMarketRunnerPrivateTick.ts) · [Event contract](../../../../../backend/src/domains/game-realtime/gamePrivateStockTick.ts).

The private REST call adds `private=true`, authenticates by request header, uses HTTPS outside literal loopback, rejects redirects and has a two-second request deadline. It has one attempt, with persistence and replay absent. If the provider declines the event, the committed tick and established public notice are still available. The opt-in tick costs at most two checkpoint reads and one REST attempt, with no producer socket. Managed Broadcast usage counts the sent event plus its deliveries. The matching hosted environment still needs observed connections, peak usage and costs. [REST sender](../../../../../backend/src/platform/supabase/supabaseRealtimeBroadcastTransport.ts) · [Managed Broadcast REST contract](https://supabase.com/docs/guides/realtime/broadcast#broadcast-using-the-rest-api) · [Message usage](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages#what-you-are-charged-for).

## Local evidence and next gate

The publisher commit is `e42aa1e56b386425e0460675a5ff9a8bf443fa24` (tree `55153166c88fd392a15f14f25ece2eeda70714dc`). The final source at `5d6b68077acd644473a4d7bb66d51bebcd5ef70c` identifies the continuing public publisher accurately. All 147 focused backend cases passed on that source. PostgreSQL 17.6 and PostgREST 14.14 exercised the actual apply and checkpoint with the pinned SDK. An isolated HTTP receiver observed the private REST request and simulated both the expected 202 and an unsupported-provider 404. The request had no credential in its URL or payload and preserved revision `9007199254740995` exactly. The duplicate tick returned 409 without publication, and an interleaved two-revision sequence produced only the established public event. The unset and other-class cases also retained their existing public event without extra reads.

DEP-11 still needs protected private topic admission under the existing Player and Staff scopes, a trusted short-lived credential boundary, verified revocation and expiry, and a before-and-after snapshot handover on the exact client build. The producer has no enabled class, and the current browser uses its scoped polling. The hosted provider check must prove it accepts the precise private REST path and rejects unauthorized or public subscriptions to the preview delivery. [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization#updating-rls-policies).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-assembled/preview-focused.log` | `66132c1843d1cb701740a8aad2df435193feec466ce0b27175830740c6a486ac` |
| `frd021-private-tick-native/run.dGswtT/sdk.json` | `d2f834494b4b12c0f844999858235d6f94fcb2b950804cefdab6e6293884cdab` |
| `frd021-private-tick-native/run.dGswtT/inputs.sha256` | `5761318700557d57be79e8fdf4a24734b23126936b7e15afa2ea0b8844b1b052` |
| `frd021-private-tick-native/run.dGswtT/sdk-source.before` | `50d1fa5862e57b06325d88b1d1844705ee4f8a6fcbac5e40290d82ace80d676a` |

## Combined local verification

The assembled implementation is `5d6b68077acd644473a4d7bb66d51bebcd5ef70c`. The repository suite passed at `a77b48b0cb36d3ec1566deace7a806e4dc604691` after re-reviewing and updating the Messaging supporting source pin for the separate Story dispatch change. The review retained the direct Player Messaging owner and the Classroom export. Repository static checks counted 500 unique migrations. The observed repository run kept its existing GNU tar archive and opt-in mixed-reservation skips. Backend smoke, all 28 Edge typechecks, full Player verification, 465 Admin cases and 30 focused composition and Messaging checks passed.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-assembled/repository-verified.log` | `c21bd951d317a7e685eac476e821fc3ec7c8728fffbf55d13a4c4fe5e5049089` |
| `frd1213-assembled/backend-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd1213-assembled/backend-smoke.log` | `b6eea713f22ea8cfb7271b017e4f73d10bf0e5b29b605e5f506ed9d487e2285b` |
| `frd1213-assembled/player-verify.log` | `108f94d5ef8ea101cff1fb4ea21f8012aa33c6766cf218e859ab262397601b7b` |
| `frd1213-assembled/dispatch-continuity-verified.log` | `e084f20ef1932fcddcf1f85553413b0bd816c2a0ee3b5b428d5afd46a6d4614c` |
