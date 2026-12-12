# FRD-032 and FRD-033 Market to recorded Story outcome

Application `3bc186f3620ae3691e99613e79b9d9f8c56fb756` (tree `a898b528aa51f879b8518e16f09c5c1d5fe52812`). This is the Player journey evidence for FRD-300. Protected paired acceptance remains open.

The installed baseline at `0f58f1cc4` lost the selected Contract after a successful Story save from Chronicle’s Pending choices. After the conversation closed, Contracts reported that the choice was no longer pending. The related delivery path similarly reported that the linked choice was unavailable after a read confirmed the original submission. The Player could recover the outcome by navigating again, but could no longer see it in place. [Contracts presentation](../../../../../player-terminal/src/pages/contracts-page.js) · [Existing decision recovery](story-response-recovery.md#story-choice-and-explanation).

Contracts now keeps the exact selected Story when the scoped read reports that its decision was recorded. The view changes to the current recorded status, preserves the original question and selected option even when the current authored wording differs, and returns focus to that Contract. Both Chronicle entry points carry the existing public Story reference where it is available. The selection and recovery read reject a different origin using the same visible key. A recorded first choice exposes no first-choice form. Review and explanation revision still use their existing rules. The existing scoped submission, Chronicle lookup, delivery links and Market remain the owners. [Decision read check](../../../../../player-terminal/src/features/contracts/story-decision-result.js) · [Chronicle pending data](../../../../../player-terminal/src/features/chronicle/chronicle-read-model.js) · [Existing scoped linked Contract](../frd-033/story-delivery-contract-links.md).

Sixteen installed Chromium and WebKit cases passed at 320×568 and 1024×540. Eight journeys started with recorded Market price history, opened the exact supported Story from Pending or Related choices, and made one explicit choice submission. In the lost-reply case the explanation stayed visible and Save choice stayed disabled until the Player triggered a read-only check. Saved choices returned the original wording, response and exact UTC instant after a full page reload, when the active Contracts fixture no longer listed that Contract. Eight retained cases cover eligible, missing, retry and different-origin handoffs. The mounted fixture supplies synthetic scoped responses, and the Market price and Story choice have independent authority. [Mounted Player journey](../../../../../player-terminal/tests/browser/player-market-story-journey.spec.mjs) · [Mounted Chronicle handoffs](../../../../../player-terminal/tests/browser/player-chronicle.spec.mjs).

A separate disposable PostgreSQL 17.6 and PostgREST 14.14 run used the pinned Supabase SDK, actual Player submit handler, repository, trigger and scoped Chronicle dispatcher. One accepted write produced one decision and one trust adjustment, with review still pending and no issued reward. Two distinct stored sessions for the same Player returned the same saved question, option, explanation and exact instant after the fixture archived the Contract and changed the active option wording. The other Player and class received empty scoped history, an unsigned request received 401, and repeated history reads left the fixture data identical. The limited schema used the relevant production migrations, a synthetic class and session records, and an injected permissive quota decision. The disposable loopback processes and database were removed. Connected protected publication, active-session delivery and cross-role acceptance remain open. [Existing submit owner](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts) · [Scoped Chronicle owner](../../../../../backend/supabase/functions/_shared/dispatchPlayerStoryChronicle.ts).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Contracts presentation blob | `947a4d227a5fd48660d7619f333b76a88b1d180e` |
| Choice reconciliation blob | `fc19a1b9ceb50ca7935dd3c5b14dd1125851a4ce` |
| Installed journey blob | `1496b33beffb355bdb7a5f3f7ebb64ed4439a812` |
| Installed baseline evidence | `b49dfc5dd1ebfe605408b5ca77399c65d15e64167d69dde8922ec4b83a96270b` |
| Final 16 installed cases | `1c01a373505a31f0b48f71ad8085995d2f554c143f8d7c6a018cab9f3f05e9b8` |
| 48-image manifest | `4ac47671b8ab99cdc9f86184103ff0431354889c9021d2e1db2bf00c1bcea403` |
| Inspected reconciled result in WebKit at 320×568 | `cd07a63fef6290a77a5f25e02d6c713bdc21b1f99b9fa31c4e36c14d55945635` |
| Inspected reloaded Chronicle in WebKit at 1024×540 | `6a9ccbcfc9b1f97c4bf237634cdb0a3bae90db95f6429cc3b2cca72ad3c46578` |
| Native acceptance and teardown | `b509be93d4c93bb27f99835f4ddbde47c5880636811152c68888c6aec8114817` |
| Native receipt | `b8c0a8fd940f171c4541c35604b7b5f5b3947db252a4672ef2d0105f82a08d51` |
| Stable native source manifest | `f1e4682943d3a018efc9319d933deaadec4b1a16e5c43175d529a2569871484f` |

## Combined candidate checks

Node 22.23.1 passed the repository suite and full Player verification on the combined application. The repository suite reported its existing GNU tar requirement for deterministic archive comparison and the opt-in mixed-reservation database fixture as skips. The backend typecheck and smoke passed on the travel handler change included in the combined application. [Exact World and backend results](../frd-102/connected-residency-and-arrival.md#exact-evidence).

| Evidence | Local path relative to the task workspace | SHA-256 |
| --- | --- | --- |
| Repository checks | `work/frd102-world-mounted-native/combined-root-tests.log` | `09b24f38e5a2ecf58cf730f2ad61510635c449b7f5d86649408ba0a1e40a1f20` |
| Player verification | `work/frd102-world-mounted-native/combined-player-tests.log` | `d5ca694fa68567df1bcfa82a167267ebad280a9d5d4f0a92565365a53e92b125` |
| Focused Story, Chronicle, Contract and navigation checks | `work/frd-market-story-journey/market-story-focused-source.log` | `67cab7eac9c352bee4f55d4497f7be3343ca5fabc9ce63322cc2e53eda4545c5` |
