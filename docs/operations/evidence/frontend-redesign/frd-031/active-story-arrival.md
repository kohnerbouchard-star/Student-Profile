# FRD-031 Active Story arrivals

Application source `eea957171c3a36bba63db846624183ea89426d36`, tree `a80e890c2c8f65cf55bcaa767871b9f8d4f645b3`. On the archived Player baseline `0eb6c23a3`, the installed session made its initial Story request and received an empty list. Advancing through the existing ten-second freshness interval produced no second read and the new briefing remained undiscovered. [Existing Story delivery owner](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js).

The Story controller uses the existing scoped `GET /players/me/story-deliveries`. While the Player is visible and connected, the controller starts at most one logical read per freshness interval. Visibility, reconnection and authorized resource hints share the same schedule. A held read is retired when its actor or session changes, the page goes offline or hidden, the capability is withdrawn, or the Player signs out. An open Story briefing or response holds further checks. Queuing a briefing waits for the active Store review and receipt, or a Story decision, record check and conversation, before changing focus. The generic Market and route refresh owners keep their current jobs. [Decision transition](../../../../../player-terminal/src/features/contracts/story-decision-flow.js).

The first admitted list includes the existing next-login eligibility. Later active checks admit immediate briefings and keep eligible earlier entries. The queue deduplicates exact public delivery references, uses published Act and sequence within the bounded list, and excludes an exact already-resolved record. Existing acknowledgement and dismissal operations supply their own confirmed timestamps. The current delivery contract provides a ten-item pending list. Chronicle independently provides the retained journal. Backlog pagination, unsupported expiry or prerequisite rules, and qualification of the final update adapter remain open. [Queue and recorded responses](../../../../../player-terminal/src/features/notifications/story-delivery-records.js) · [Authoritative pending list](../../../../../backend/src/domains/notifications/infrastructure/supabasePlayerStoryDeliveryRepository.ts) · [Recorded delivery journal](../frd-033/story-delivery-chronicle.md).

The installed fixture starts with an empty list and then makes an immediate briefing available without a second login. It includes duplicated and next-login rows, two authored sequences in reverse response order, a held Story submission and a held Story list during signout. The Store fixtures retain the quote and focus, and show the briefing after the review closes or its completed receipt closes. Tests also retain the existing recovery for uncertain acknowledgement and dismissal. Visual inspection caught the previous page showing through the briefing and the final Story surface uses the opaque Player canvas token. [Mounted active arrival](../../../../../player-terminal/tests/browser/player-story-active-delivery.spec.mjs) · [Mounted Store interruption](../../../../../player-terminal/tests/browser/player-store-story-coexistence.spec.mjs).

Forty installed cases passed in Chromium and WebKit at 320×568 and 1024×540. The fixture waits for the actual focused Dismiss control before sending Escape to an optional briefing. The retained Market-to-Chronicle regression passed eight additional cases. The mounted matrix uses synthetic scoped API responses. [Original Market and Story journey](../frd-032/market-story-recorded-outcome.md).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Archived no-arrival baseline | `11d0dc0dab177aa986d240f0df8387a87606bb09371e7fb74dc96b9fea76151f` |
| Delivery controller | `8d9514e7d728a7f8998cacd0f646d0bab088e801` |
| Delivery projection and queue | `11a4073a97e94e5b3418729c42f278f317254b15`. The 40-case matrix used `13eb7dba559a95f4e226f236a98e8746bb9586ed`. Only a blank line at end of file was removed before the candidate commit. |
| Decision projection | `662ba4f147d45d3c8622de22745977babb6079c1` |
| Decision controller | `41fa225ed0c8d0625e19ff6071d3089917da38cb` |
| Briefing stylesheet | `0a127e20f6996e95539516b79382d5fbb872c683` |
| Recovery cascade | `1bbe8b5985a9cb353539548674fc020791329304` |
| Active arrival fixture | `10ef018764339e13276ea2524a2e7672bb2d63ad` |
| Store interruption fixture | `3c12b5bf11af0165d40926760bc9f675611beba8` |
| Focused source and CSS gates | `f459b6b92ce9ba2aeca1de9e89acc073627467afcda9b241f98724bc2914009a` |
| Final 40 installed cases | `89bdff3c9caf3a782e180af9ce7b4cba9299ed8c573d8791ce4b026e0d169c55` |
| 40-image capture manifest | `0c0758c67ea7f820639cf216a70adb2a45e28a262bef61a37772ba9ad2d78bf7` |
| Inspected WebKit briefing at 320×568 | `9acbf6eb6683b5d596cab017e241f64a23026da259376e01847e97ddaa66f61f` |
| Inspected WebKit briefing at 1024×540 | `6a03f7b6a354227810379cf67da11155403c335a67306b3cf4745871873be213` |
| Eight Market-to-Chronicle mounted regressions | `c069e0140fd2d345ffba842a1fec5fd137bc14bc02df8aabcf893b8f5ad30e9a` |

## Connected local delivery

The committed runtime ran against PostgreSQL 17.6 and PostgREST 14.14 with the pinned backend client and selected Story delivery migrations. The local fixture invoked the repository's Story publisher, and actual Player reads and responses resolved a stored synthetic session through the existing delivery handler. The browser used a synthetic shell bootstrap. This run did not use an authenticated Staff publisher screen or the protected host.

At 320×568 in Chromium, an already-open Player first read an empty list. The publisher saved an immediate briefing, a next-login briefing and a briefing for a different class. Its replay added no duplicate. The next visible freshness check showed the immediate briefing without reauthentication, and the exact acknowledgement persisted once. The next-login briefing waited for a fresh stored session. The other class remained isolated. The rendered screenshot shows the opaque briefing surface, readable body and reachable action. The database stopped and its temporary data directory was removed.

| Connected evidence in `work/frd031-live-story-browser/run.6AW4gf/` | SHA-256 |
| --- | --- |
| Application and migration blobs, matching before and after | `39e35b8e933004750d634b203e17d0c3e50b2fd71f69bbb881ce0ea383ccfa38` |
| Fixture file manifest | `5b632fd4cd93ce410dfb73ae4f812879c07074fc41c256299b96472885fe8150` |
| Browser assertions and request outcomes | `6b0d4b972a21dd5dc71ae13862a44bf675294efbbf5a9298a158d34d0918b7ed` |
| Inspected active briefing at 320×568 | `25dd777d81c81215c05a00a8bce51d72e9713e701c0ffdbd27d3364b222ebcc7` |
| PostgreSQL shutdown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |

## Independent active arrival on the 476 baseline

Local branch `proof/player-active-story-arrival-on-main-20261213` advances the existing authenticated list and seen, acknowledge and dismiss owners at `1133b807a4cdb27a620a05461ca29bab1813e83a`, tree `dfd7f6502d7d27078cb7c9ce3de78f91da089d2c`. Main `78097b46c802cd8c9e6b3d013f7807e15c2bfabd` stayed at one list request and missed a later briefing. The bounded Player read now discovers a new immediate briefing while signed in. It preserves first-list next-login admission, pauses while the page is offline, hidden or responding, and rejects late results after leaving the session. The legacy ten-record server batch bounds coverage. The existing World route drops its redundant Story request and the Story controller stays the owner. All 476 migration files, backend, Admin and workflow bytes match main.

Sixteen installed Chromium and WebKit phone and short-laptop cases used real browser timing and synthetic transport. They covered an exactly held Market sale review, one seen and acknowledgement, original focus return, repeat suppression, sign-out cancellation and one fresh read after reconnect. The held review retained its node and Confirm focus and emitted zero sale commands. Both short viewports showed the summary and acknowledgement together on an opaque background. Exact Player aggregate verification passed 58 scripts, 38 source contracts and 25 World cases. The final World-only source change is covered by those exact source tests. The Story browser fixtures used the exact committed Story inputs. Manifest SHA-256 `d063e4112306b823c50abfe8dd181e09f54c2645c1c577e647d86037d824af3f` lives under `work/frd031-active-arrival-proof/`.

The installed test used synthetic transport. The previous native publisher evidence above still applies to its own exact source. The full reviewed Story and Chronicle scope needs its four canonical presentation, choice journal, delivery journal and delivery-to-Contract migrations plus the Seed retention owner for durable rollover. The first-submission gate in `20261211011120_reviewed_story_decision_presentation_v1.sql` requires a presentation version that the old main client does not send. Qualify old and new writers against the protected candidate before activating the supported choice path. Authored expiry and prerequisites remain the separate DEP-23 gate.

## Older Story forms at the reviewed-choice cutover

Both current main and the earlier deployed source use the same two static Story presentations and submit the option key and explanation without a version. The reviewed Story migration checks an exact version under its authored-definition lock before the first choice. The old Edge handler has no safe 409 copy for that rejection. Stage the compatible Edge handler first, then qualify the exact migration and modern Player together. Keep same-option explanation revisions on their original writer. The linked Chronicle reference covers browser handoff and response checking. The existing public submit contract still carries a Contract key and authored version, and requires exact protection against a changed Contract binding at protected rehearsal.

The shared Player and Classroom submit handler now distinguishes a genuinely omitted presentation version only after the database reports the typed presentation conflict. A versionless first choice gets **Refresh this page to review the Story before choosing.** An explicitly supplied stale version retains the existing review message. Explicit invalid null is rejected before the write. An old same-option explanation revision uses the existing writer with the unchanged request. Isolated commit `e2513c09bd85544639ac41475a8c31bbd83c4cdd` is carried into active `47087bbaab9e999093020abb5a828755f18d4c46`. Its 41 focused tests and frozen handler and both Edge typechecks passed. Local receipt SHA-256 `c854db0cbd1bbb570a61b14776099a9679d34c589ec4b0f9317bb9db59f28b0e`.

The next protected or disposable exact-API proof must exercise old and modern first choices, supplied stale and null versions, authored change under lock, same-key Contract replacement, the original versionless revision and exactly one persisted choice and trust adjustment. Current native strict first-choice and revision receipts remain valid at their own exact sources.

## Source review for active arrival and recorded response checks

Draft [#1138](https://github.com/kohnerbouchard-star/Student-Profile/pull/1138) is pinned to `46f3753648bf0bb7ada4b61bdf6391c8803356dd`, tree `50c32e87d279c3ec13bfa85989a9a30e582cf89e`, on verified FX main. The installed Story flow keeps a reviewed Market sale and its original focus until the Player closes it. An unconfirmed briefing response now offers a read-only check and shows the actual warning beside that control. A matching delivery, notification and recorded action timestamp are required to show a response as saved. A bounded page without a match leaves the briefing open and preserves the status check without sending another write. An explicit rejection preserves a separate result and permits the original action after correction.

Twenty-eight installed Chromium and WebKit checks passed across 320 × 568 and 1024 × 540. The recovery controls retained forward keyboard focus on both engines, and the recorded response alert was visible without scrolling the briefing body. The multilingual body contained its text without horizontal clipping. Full Player verification, source-size ratchet, 38 source contracts, 15-path authority and exact roster equivalence passed. Browser checks used synthetic scoped transport and real browser timing where applicable. The final review metadata leaves all tested Player bytes unchanged. Exact evidence manifest SHA-256 `c977365c21a4f6f6ca403c8a5791b85a49c7a57ab4be10b0c0d280abe95112d4` is in `work/frd031-arrival-response-review-proof/`. Previews are disabled for this source review. Protected native coverage remains required for the full redesign.
