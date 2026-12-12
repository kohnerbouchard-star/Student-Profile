# FRD-031 and FRD-032 Player Story backlog and response checks

## Pending briefings

The active list applies the class, Player, stored session and pending-delivery checks before selecting ten. It uses authored act and sequence when both fields are valid, followed by chronological order and a stable public record reference. Once an acknowledgement or dismissal has committed, the next read can admit another pending record. A seen optional briefing stays pending until its existing terminal action is recorded. The existing publisher owns eligibility to receive each delivery. [Service query](../../../../../backend/supabase/migrations/20261212145701_read_pending_story_deliveries_v1.sql) · [Delivery repository](../../../../../backend/src/domains/notifications/infrastructure/supabasePlayerStoryDeliveryRepository.ts).

Modal briefings intended for the next login are admitted if they were published and delivered by the stored session's start. A reload keeps the same scope. The next authenticated session can admit briefings published for it. The additive `admission: "active_session"` response field lets Player accept later batches already admitted for that session. Earlier Edge versions continue using the existing initial-list handling. The active list remains a plain GET with the same item format. The app can request another batch once it drains a full admitted batch, and ordinary partial or empty responses keep the existing cadence. An interruption or unconfirmed response preserves the active review and existing backoff.

## Checking a response

`GET /players/me/story-deliveries/{deliveryId}/state` is separately advertised as a read under the existing Story read budget. It returns the exact scoped delivery reference, notification reference and recorded response timestamps. It uses the same ownership and record reader as the existing POST. The body contains neither an action command nor an internal identifier. If the announced read shows the exact acknowledgement or dismissal, the dialog resolves. A pending read keeps “Check response status” available without resubmitting the action. [HTTP handler](../../../../../backend/src/domains/notifications/api/playerStoryDeliveryHttpHandler.ts) · [Capability](../../../../../backend/src/domains/players/contracts/playerSocialCapabilityEndpoints.ts) · [Player flow](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js).

## Local SQL and HTTP evidence

PostgreSQL 17.6 and PostgREST 14.14 ran the exact notification, public ID, scope and pending-query migrations with the pinned SDK and stored synthetic Player sessions. The prior class window included zero of 14 older pending briefings behind 65 newer records for a classmate and 60 completed records for the selected Player. The scoped read returned ten older briefings in sequence, then four older briefings and one immediate briefing. Each terminal write was made through the existing authenticated handler. Exact GETs confirmed ten committed responses after the first batch. A classmate and a Player in another class could not read those receipts. The same session's reload retained the pending order and withheld the newly deferred briefing. A new stored session admitted it and the replaced session received HTTP 401. Direct anonymous and authenticated RPC calls were denied.

121 focused Deno checks passed for the repository, public projections, HTTP boundaries, capability and rate mapping. The deployed Edge and exact protected browser session remain pending. Producer-owned expiry and prerequisite relationships still require a contract when published records lack those facts. The pending queue respects the existing recorded delivery and response scope. Full Docker migration replay and lint remain pending.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-session-queue/run.iO9Fqo/baseline.json` | `0ca5ebd84c64c7e24f9a621c9af801e7e1edd8044cd2de1186af03f4dff9144d` |
| `frd031-session-queue/run.iO9Fqo/inputs.sha256` | `8c3f12a9525bd7e48ba9f46f45d333b0f991d2c44b61ffeedb3387a20a385d75` |
| `frd031-session-queue/run.iO9Fqo/git-source.txt` | `77fa917faa34cf409cf255f1ab2a33f8ad5fce81f14fbe5c0e9a9ad6529fe804` |
| `frd031-session-queue/run.iO9Fqo/drain.json` | `929a6d3ffbea3631679ccf0ce06dddca0de5558659c8ce0098376960f0e3b83c` |
| `frd031-session-queue/run.iO9Fqo/new-session.json` | `239d4f7734cb8701aaa3b140ffd83f6a8c096e76958f060ba65249da2a19e9f1` |
| `frd031-session-queue/deno-focused.log` | `632a29758b4dc130c1f69077e1fc9b8d78ef0632706fc290b59dad7e05c989ca` |

## Mounted Player checks

The backend source is `2022ab6ecda95bccaafaed58bb89086ca04b0c81` with migration blob `41ec262d4a4d0f4dc784ba9f57725f6f76d60b02`. The Player queue, read and presentation source is `a03323a2836d27f211a3348e51f956befb2c1bfe`. All 48 mounted checks passed in Chromium and WebKit at 320 × 568 and 1024 × 540. The mounted fixture exercises Store and Story review, a delayed briefing, session retirement, exact mismatched status, and confirmed response during a local interrupted reply. The Player requests one immediate refill after ten confirmed responses and uses the established cadence after a partial batch. The retained briefing stays eligible through reload with its prior seen timestamp. The recovered dialog handled its own response state and cleared the old duplicate background notice once the exact receipt confirmed it.

The three request routes were then grouped in their own API module on `63254477b0e930ce484d24595d2012378d0795a3`, preserving route identity, ordering and error bodies. The assembled Player verify and eight focused mounted backlog and exact-response checks passed again.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-authoritative-story-batch/player-final-blobs.txt` | `b10f59dde9e2663af21a88352b4942ce9987e2ad88ccc2990a04b83ecc4873cc` |
| `frd031-authoritative-story-batch/final-receipts.sha256` | `0c54e726733f3137bce6408f73b92cc2fb45e4ed229d979de8b7c0250296b251` |
| `frd031-authoritative-story-batch/final.log` | `e8aa459c3c27c9084de07db29e3e5c9d946eb7a00d0495455176b84903eb87de` |
| `frd031-authoritative-story-batch/baseline.log` | `f2eb1cd083d5053be0671e17a91d334fb19bf49981fa49be48cf77d132844846` |
| `frd1213-assembled/player-verify.log` | `108f94d5ef8ea101cff1fb4ea21f8012aa33c6766cf218e859ab262397601b7b` |
| `frd1213-assembled/story-mounted.log` | `7eeb3e32c64ea0583465f005b0a860c113b066dcb5a725fda36eab0d8442b453` |
