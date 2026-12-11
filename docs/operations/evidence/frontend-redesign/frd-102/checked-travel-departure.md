# FRD-102 Player World departure recovery

## Source and behavior

Application `f4962b63c94ccdb108702eec8af097a2e95daca3`, tree `de64fb1f9222841e4aa131b5c240ed94d7f00bd9` on `feat/econovaria-frontend-redesign-freshness-20261210`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Travel progression draft #1130](https://github.com/kohnerbouchard-star/Student-Profile/pull/1130) remains the separate authority for awarding progression after committed travel.

The installed Player World route now exposes “Check your trip” after an unconfirmed departure. Only a fresh authorized World read can confirm the exact active trip. It must match the public quote, the current journey pointer, both route endpoints and the in-transit status. A different trip, missing result or failed read leaves the original departure unresolved. An available retry retains the original write key. Checking the trip sends a GET, and requesting another quote stays disabled until the uncertainty resolves or the active trip arrives. Session changes retire the prior trip, quote, message and focus. [World controller](../../../../../player-terminal/src/features/world/world-runtime-flow.js) · [Scoped rendering](../../../../../player-terminal/src/core/route-renderer.js) · [Travel recovery](../../../../../player-terminal/src/features/world/travel-departure-recovery.js).

The existing travel Edge route now returns an unconfirmed 503 when its acknowledgment is missing or cannot verify the exact original quote. A reported SQL rollback retains its existing rejection. A real lost PostgREST response previously surfaced as a 409 and could cause the client to discard the retry key. The existing quote, execution/completion RPCs and World read remain the authorities. Player copy distinguishes checking, in progress and failed reads and uses countries as the available next action only when the directory is present. [Response mapping](../../../../../backend/src/domains/world/infrastructure/playerWorldRuntimeRowMapping.ts) · [World Edge handler](../../../../../backend/src/domains/world/api/playerWorldRuntimeHttpHandler.ts).

## Verification

The native PostgreSQL 17.6 and PostgREST 14.14 fixture used the actual World Edge adapter, pinned Supabase SDK, current travel SQL and balanced ledger. It quoted 20 minor units of HWC, dropped the real writer’s acknowledgment after commit, and observed a 503 for the original request. A subsequent GET found the same active trip at zero writes. A classmate and another class could neither see the trip nor use its quote. Replay kept one fare, one balanced journal and two ledger lines. Arrival before the specified time was rejected. At the recorded time, the existing completion command moved the Player to the quoted destination, and a repeat created no new charge.

The installed Player World browser fixture exercises the real route renderer, World flow and session fences with controlled local responses. It covers the 503, an unavailable read, a mismatched trip, the exact trip, keyboard focus, and protection against requesting a second quote. Existing quote review and residency coverage remains separate. [Mounted cases](../../../../../player-terminal/tests/browser/world-reviewed-quote.spec.mjs).

| Evidence | SHA-256 |
| --- | --- |
| Native exact route and ledger results | `4f44fec29731514970706a55a0abf7f8de052e1743b25d2f85b499e57b4aa55f` |
| Native exact source manifest | `00343c601539e66cf70d21b2a90f0069516d86d252b3aee389246564dc2ca48b` |
| Native operation and teardown log | `3cd35aeb4b53a8ee88d4c95bbe786d52312fbb2238286b615afb6b75bd95b101` |
| Mounted browser results | `99dea207c0082049712608a3edcd654794a18696ba1ac88d46e4850c28e594f1` |
| Mounted capture hashes | `c254c85b15c4056a55b9ee99e8bcd576773adbf7a11248ef2075dcd77aa559bb` |

## Next scoped work

The current World read exposes the active trip. A scoped receipt owner is still needed to check the exact original quote after arrival or after a document reload without an active trip. Verify protected quote, recovery and completion with the same authorized Player and paired settled amount. The full Docker-backed replay still stops at the daemon preflight. [Existing repository](../../../../../backend/src/domains/world/infrastructure/supabasePlayerWorldRuntimeRepository.ts) · [Replay evidence](../frd-205/correction-cancellation.md#next-scoped-work).

## Recorded place names and travel times

Application `b35abfaf25633d6a644e9866fb80e714f6935ca1`, tree `414c80c2aef8ab4a7fe0fba1bfb2519a719d5849`. The World read supplies the recorded public place name for an exact class location. The reviewed quote and active trip use those names, show localized UTC times with the exact machine timestamp retained, and keep technical revision numbers in quote validation. Older place data remains readable. [Place projection](../../../../../backend/src/domains/world/services/playerWorldRuntimeService.ts) · [World presentation](../../../../../player-terminal/src/pages/world-page.js).

Three native reads across two classes returned the recorded names without writes. A mounted browser matrix covered long bilingual origin and destination names, exact quote expiration and arrival timestamps, retained recovery and responsive layout. Ten cases passed and two browser-specific layout cases were skipped by the existing Chromium-only fixture. The new recovery and place-name case passed on Chromium and WebKit at 320×568 and 1024×540.

| Evidence | SHA-256 |
| --- | --- |
| Native World place reads | `8f57ee979ca3f09b77d5ce6a075f3bfc60c41430149e1639c171231ed692aa1f` |
| Exact native location source manifest | `df5715f760324b3e0aa78de6005863be2d8c84fee895e699e62f73b4fbec23bc` |
| Installed place-name results | `d1c899147c042aa16d21f5433220e526b4e3ac894dea106958bc8c1b674087f9` |
| Exact Player presentation and test manifest | `32c6c427c8593e41d0f258989bfe2fee381864f46b3f58d1d331894aeed44502` |

## Assembled local gates

The complete repository suite, Player verification, backend smoke, all 28 Edge typechecks, architecture checks and static migration audit passed. The Admin v2 suite passed all 437 cases, its separate Admin API suite passed 429, and the mounted Admin audit passed 48 with its eight historical exceptions. The repository suite retained conditional skips for deterministic GNU tar archiving and the dedicated PostgreSQL mixed-reservation case.

| Gate or capture set | SHA-256 |
| --- | --- |
| Assembled repository suite | `7dbd106f975b47c110c33007ffdbdc1474d44f05bb955228115af08dadac9fa0` |
| Full Player verification | `52c60fbbcf687dc3cff78d4d60d6a7fdc21bceb89f6b555eaed7b60a4b756126` |
| Admin v2 suite | `a82f9e6b06a74b8f27f67e021558464f5f53e8a384bc1b346c03149f2f1ca46d` |
| Backend smoke | `702e5d0e8ed47f12a4fc89f63c0c44de24ff16c2ddb06aa757ceb2b85b1b965d` |
| All Edge typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Architecture | `e2a01cdb2dc5cc0e0613be3dc127901922d5485f0d0f00c44af3e42f0197d15c` |
| Static migration audit | `44996e5a5cfa50b31c1102ed2da0682d12e042b00726e19abea4b8b024d93a21` |
| Eight travel review and recovery captures | `3abe42e6c2d5bf741e332ad6bcb0834ed20052eaf71a4bf745d0bf875d28fbe5` |
