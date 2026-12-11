# FRD-034 Admin Story review and publication evidence

This bounded Admin slice supports FRD-032 and FRD-306. The starting application was `536a874fd41add8c0c3e5d8a494edb0d8a2cf3a5`, tree `f963b64d89c8a826febe3aeb178e261d64906692`, on `feat/econovaria-frontend-redesign-freshness-20261210`. Text acceptance uses the [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) reconciled from registration revision `da9220efaf7221ca34db11ad8a77ba7491a56339`. The exact application and fixture blobs are listed below.

## Submitted reasoning and teacher feedback

With only `evidencePayload.storyDecision` in the staff progress response, Admin previously showed “No submitted evidence” and gave the teacher a generic “Revision” action. Contracts now displays the supplied rationale as “Submitted reasoning” and offers “Request revised explanation” for a reviewable Story submission. The dialog identifies the player and submission status and includes “The original choice and any recorded effects stay in place.” in its accessible description. Keyboard focus starts on the supplied reasoning and scrolls the Feedback control fully above the footer when needed. Other submission types keep the existing review labels. [Progress projection](../../../../../admin/v2/src/routes/contracts/ContractsReadModel.js#L245) · [Submission actions and evidence](../../../../../admin/v2/src/routes/contracts/ContractSubmissionDetail.js#L16) · [Review dialog](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L237)

The existing staff progress route checks `contracts.manage` and the selected class, then reads scoped progress through the existing Contracts repository. Its DTO includes `evidencePayload` and `resultPayload`. The staff review request updates progress status and feedback for the selected class, contract and progress record. `request_revision` sets `in_progress` and preserves the submitted evidence. The Story capture trigger returns early for that status. A later submission for an existing Story decision may revise the rationale for the recorded option. An attempt to change the recorded option is rejected before the later effect logic. [Staff progress authorization](../../../../../backend/supabase/functions/admin-api/contractProgressReadOperation.ts#L62) · [Progress DTO](../../../../../backend/src/domains/contracts/contracts/contractHttpContracts.ts#L213) · [Staff review write](../../../../../backend/src/domains/contracts/infrastructure/supabaseContractRepository.ts#L333) · [Review status mapping](../../../../../backend/src/domains/contracts/api/staffContractRequestParser.ts#L126) · [Story decision trigger](../../../../../backend/supabase/migrations/20260817130000_add_story_decision_microdetail_v1.sql#L145)

The staff progress DTO supplies an option key and rationale for the tested Story submission. The authored option label, immutable decision snapshot and applied effects are unavailable in this response. The Admin detail states that choice details and Story outcome are unavailable here. [Admin evidence regression](../../../../../scripts/admin-v2-contracts-api.test.mjs#L593)

## News publication and player evidence

The News & Event Monitor previously displayed a completed `publish_news` effect as “Past” in the lifecycle column and publication detail. It now distinguishes “Queued for publication,” “Publishing,” “Published” and “Publication attempt failed.” Lifecycle filters preserve their existing values. The detail puts “Publication status” beside an explicit unavailable state for “Player delivery, acknowledgements and decisions.” The expected audience is labeled “Intended audience,” and unavailable headline and story text has its own field. Both publication and downstream evidence fields fit in the first drawer viewport at 320×568 and 1024×540. [Publication labels](../../../../../admin/v2/src/routes/news-events/NewsEventsViewHelpers.js#L31) · [Timeline](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js#L14) · [Publication drawer](../../../../../admin/v2/src/routes/news-events/NewsEventsDetail.js#L14)

The campaign worker marks an effect complete after its publishing port returns, and that port uses the scoped `publish_campaign_market_event_v1` RPC. Completion supports the class publication label. The Admin campaign effect read supplies command status, intended audience, attempt information and timestamps. It has no per-player delivery receipt, acknowledgement, decision or reasoning record. [Worker completion](../../../../../backend/src/domains/campaign/services/campaignEffectWorker.ts#L90) · [News publishing port](../../../../../backend/src/domains/campaign/infrastructure/supabaseCampaignEffectPorts.ts#L58) · [Publication RPC](../../../../../backend/src/domains/campaign/infrastructure/supabaseCampaignEffectPorts.ts#L209) · [Admin publication data](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js#L145)

## Installed browser and source verification

The loopback fixture served the installed `/admin/v2.html` entry and the real Admin source routes. Runs used Node 22.23.1, Playwright 1.65.1 and bundled headless Chromium with authorized synthetic staff sessions, classes and participant records.

- **Contracts, 28/28 browser checks and 12 screenshots.** At 320×568 and 1024×540 the teacher could read the Korean and English rationale, tab into fully visible Feedback and send one scoped, CSRF- and idempotency-bound `POST /games/{game}/contracts/{contract}/progress/{progress}/review`. The consequence stayed visible and was referenced by the accessible dialog description. The request body contains `action: request_revision` and `resultPayload.feedback`. A fresh detail read showed `in_progress`, the exact feedback and the original rationale. Each case recorded a single BFF write and no reward or choice command. The 1024×540 baseline put the focused textarea bottom at y≈504 below the dialog body boundary at y≈432. The final check measures full containment and a hit test inside the focused field. [Mounted Story review](../../../../../scripts/admin-v2-contracts-browser-smoke.mjs#L932)
- **News & Events, 15/15 browser checks.** Both compact views displayed all four publication states, showed the published record and its unavailable downstream evidence together, and restored focus on drawer dismissal. Each publication case recorded zero writes. The existing failed-publication recovery and class-switch cases passed in the same run. [Mounted publication and recovery](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs#L325)
- **Contracts and News source tests, 72/72.** Ran `node --test scripts/admin-v2-contracts-api.test.mjs scripts/admin-v2-news-events.test.mjs`. The News tests retain the function digest and UUID text guard, route permissions, safe errors, publication recovery and class scoping. `git diff --check` passed. [News route and privacy guard](../../../../../scripts/admin-v2-news-events-route.test.mjs#L20)

Local result files were `work/frd034-admin-contract-reasoning/verified/admin-v2-contracts-browser-results.json` (SHA-256 `22297cb52dcdc675b29688b5d911ec7ea53695661c28d5d7d0a9fda2e4bb7ae8`) and `work/frd034-admin-publication/accepted/admin-v2-news-events-browser-results.json` (SHA-256 `3b1b39af7e29d51ba30aafc81536efd816bb4545aaf5c3925c777809288f78b4`). The six named compact captures were inspected. Their SHA-256 digests identify the local visual evidence.

| Capture | SHA-256 |
| --- | --- |
| `contracts-story-explanation-terms-320x568.png` | `6eac4747d4aae0b13b218df3d328f252cdf3bda889f07ba0acf50fe6aba8e73f` |
| `contracts-story-explanation-terms-1024x540.png` | `3f3d8914f10962d5762b320bc8fa0abb6c1aaf96f5296d3e2754287a0e7741e4` |
| `contracts-story-explanation-320x568.png` | `7861413686d87da0b45a3a7774ad884eb0570e78cb7e9d64b9cc2036e8f35fec` |
| `contracts-story-explanation-1024x540.png` | `1b347b5361bf2a0229306b472b1c0fce4ddeac6a73170798c5f6b45e6696c15d` |
| `news-publication-status-320x568.png` | `87a000763f1b3ac9cdcb2ba3626465370767dd6b73ff6848c5d35abcaab956a3` |
| `news-publication-status-1024x540.png` | `b6c09595d80e1de6ed3020cb7dcc3914be0a230b0238de127548326d61a07756` |

## Exact code and test blobs

| Source | Git blob |
| --- | --- |
| [`ContractSubmissionDetail.js`](../../../../../admin/v2/src/routes/contracts/ContractSubmissionDetail.js#L16) | `d618c812deed0ffac275c93327808bce34b0c552` |
| [`ContractsReadModel.js`](../../../../../admin/v2/src/routes/contracts/ContractsReadModel.js#L245) | `9ddc65f0812852c15372563d33fb0d2f39f7c9b0` |
| [`ContractsRoute.js`](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L237) | `3b2e4e1b9a9aa00288f95a692a6c48544d323111` |
| [`NewsEventsDetail.js`](../../../../../admin/v2/src/routes/news-events/NewsEventsDetail.js#L14) | `5dd4909bfa57811418a554b4285427fcff9085ad` |
| [`NewsEventsTimeline.js`](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js#L14) | `7eeb45396c846d1914b268c351d562d605c4dd30` |
| [`NewsEventsViewHelpers.js`](../../../../../admin/v2/src/routes/news-events/NewsEventsViewHelpers.js#L31) | `1ac25ffb46072e8b672f47d03ebbc9c325814a73` |
| [`admin-v2-contracts-api.test.mjs`](../../../../../scripts/admin-v2-contracts-api.test.mjs#L593) | `df418078c2b52a04adc98c407f01f089034ea937` |
| [`admin-v2-contracts-browser-smoke.mjs`](../../../../../scripts/admin-v2-contracts-browser-smoke.mjs#L932) | `f766376a75619042a12d070ba9b0eb9057fe43c8` |
| [`admin-v2-news-events-browser-smoke.mjs`](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs#L325) | `f55ab6084eefc04ca2b6ee31a8124e04d31aa26d` |
| [`admin-v2-news-events-route.test.mjs`](../../../../../scripts/admin-v2-news-events-route.test.mjs#L183) | `f19dabfaa8a5b896971f9a7cb889a82ac38a0a34` |
| [`admin-news-events-function-hashes.json`](../../../../../scripts/fixtures/admin-news-events-function-hashes.json) | `90eb929fb6fede94c591788a483a54deeefd85a0` |
| [`admin-news-events-route-harness.mjs`](../../../../../scripts/fixtures/admin-news-events-route-harness.mjs#L66) | `d25aee8da6114178d4d9ce500dbe0a3f3591b4eb` |

The remaining FRD-034 and FRD-306 proof depends on an authorized read of the existing per-player delivery and decision owners, including a stable authored decision and effects snapshot, then the connected teacher-to-player journey and durable history. This receipt qualifies the local Admin presentation and feedback operation.

## Recorded choice wording in Staff Contracts

The existing authorized detail now shows the original Story scene, question and choice label, alongside the latest explanation. During a temporary Story lookup failure, the detail identifies the unavailable wording and preserves feedback review. Older submissions without an authored snapshot indicate that the original wording is unavailable. Compact Chromium exercised the feedback-only action, scoped readback and class changes. The connected cross-role journey and durable linked effects still need acceptance. [Exact Staff receipt](../frd-033/reviewed-story-presentation.md#installed-browser-and-copy-evidence)

## Story history in the authorized roster drawer

Staff with roster and Contracts permission can open saved decisions for the selected Player even when a Contract has expired. The same drawer keeps the latest explanation and verified review or outcome evidence reachable during pagination and retires held requests when the selection changes. The existing feedback operation stays with Contracts. [Admin Chronicle evidence](../frd-033/recorded-story-chronicle.md#installed-admin-qualification)

## Recorded delivery in Staff Chronicle

The authorized Player drawer can open recorded Story deliveries independently of saved choices. Staff can inspect delivery, seen, acknowledgement and dismissal, or filter for outstanding required acknowledgements. The same class and Player scope apply to paging, retry and filter changes. [Mounted Admin delivery evidence](../frd-033/story-delivery-chronicle.md#installed-admin-qualification)
