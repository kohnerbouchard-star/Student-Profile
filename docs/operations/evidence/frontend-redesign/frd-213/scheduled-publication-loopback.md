# FRD-213 and FRD-214 Scheduled Campaign publication

The local loopback run used application revision `7acfd7fddb3112c8906919f08633bd0c59e861f2`, PostgreSQL 17.6 and PostgREST 14.14. It used two disposable classes, production Campaign SQL for the exercised paths and the repository's Deno scheduler, Admin World operation and scoped Player World handler. The exact migration inputs are pinned below. The Admin operation ran with a pre-authorized synthetic Staff context. Player reads used persisted, scoped synthetic sessions. [Scheduler entry point](../../../../../backend/supabase/functions/campaign-orchestrator/index.ts) · [Admin World operation](../../../../../backend/supabase/functions/admin-api/worldRuntimeOperations.ts) · [Player World handler](../../../../../backend/src/domains/countries/api/playerWorldReadHttpHandler.ts).

The first class started paused with no recorded checkpoint. The Staff operation saved a future time, resumed the class, paused it again and then resumed at the original time after it had passed. The real scheduler rejected an invalid token and executed nothing before the checkpoint or while the class was paused after it. A Staff request for the wrong class was rejected. After resume, the scheduler executed one event and the worker completed both recorded Arrival effects. A later scheduler call produced no duplicate.

The exact public bulletin reference, headline, body and publication instant matched in Staff and Player reads, including the timestamp's fractional seconds against the stored row. A Player in another class received an empty scoped feed. A revoked Player session was rejected. Direct database assertions confirmed one event, one public bulletin, two effect commands, two separate notification deliveries to eligible active Players, and four Staff control audit rows. The next checkpoint retained the policy's 42-day delay. [Exact public bulletin lookup](../../../../../backend/supabase/migrations/20261211042847_resolve_public_market_bulletin_v1.sql) · [Missing checkpoint](missing-campaign-checkpoint.md) · [Reversible checkpoint](reversible-campaign-checkpoint.md).

The backend source tree was `c38eb4944e2d1add220e31a7a031ec6963ad83a6`, the Edge functions tree was `d884a4b9dfa4da8eb863391ea7aa81b1f28f4fda`, and the migration tree was `ab1274062d8d050864a3358261865308f41e446c`. The retained local proof is under `work/frd213-214-scheduled-publication-native/proof.kq5Aol`.

| Evidence file | SHA-256 |
| --- | --- |
| Real scheduler HTTP and both scoped reads, `result.json` | `a0965116faa39e85f538c53ce1fb4053ac8de6ca21f9c824c73257264b72c404` |
| Persisted effects and audit assertions, `database-result.json` | `25aba3a5fe66bccb7407d71e9b140107add5b32e31a408c324c8cdb8086d4b27` |
| Exact migration inputs, `exact-inputs.git-blobs` | `1b1161a9cfb888ca0fb87e9775fb247be9f90f03fbb8c8ca83b9069d094cdb5b` |
| Fixture and assertion hash manifest, `source.sha256` | `01f259c937cf1aa1532742742ba9b501f241c8f9d8a65b9bbab21d5fae1dba21` |
| Local database shutdown, `shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |

The hosted trigger, authenticated Staff browser and protected Player journey still require the exact staged artifacts. The notification rows establish local delivery records. Player acknowledgement and decision records need independent evidence. The saved Admin retry through the signed-in gateway has its own receipt and recovery checks. [Protected publication](../frd-214/recorded-campaign-publication.md) · [Saved retry](../frd-214/reopened-publication-retry.md#local-authenticated-admin-gateway).
