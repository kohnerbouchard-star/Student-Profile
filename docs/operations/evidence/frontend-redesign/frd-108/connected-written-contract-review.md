# FRD-108/207 connected written Contract review

## Runtime source

Behavior source `3f9dc1e56227930c18b09e65acf61b6a5f089242` (tree `ae100ba803c9eb81f68a751ae5895f09d752e9b2`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. This tranche uses the existing schema, Player acceptance and submission routes, Staff Contracts review and explicit reward authority. [Typed authoring and discovery](../frd-113/staff-listed-item-requirements.md).

A manual submission updates the exact Player, class and Contract progress only if its recorded version still matches the scoped read and its reward has not been issued. Staff review uses the same version condition and accepts the exact timestamp from its review view. Either command returns `contract_progress_changed` after a competing update. Existing Story submission still uses its atomic saved-choice guard and capture trigger. [Player submit handler](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts) · [Staff review handler](../../../../../backend/src/domains/contracts/api/staffContractProgressHttpHandler.ts) · [Existing repository](../../../../../backend/src/domains/contracts/infrastructure/supabaseContractRepository.ts).

## Connected local evidence

A disposable PostgreSQL 17.6 and PostgREST 14.14 fixture used production SQL excerpts and the actual guarded Staff and scoped Player handlers. The same class published a targeted typed assignment. Its intended Player accepted it, submitted written evidence using the installed form’s `note` field, read the exact Staff revision request, resubmitted and received the final approval and feedback. Same-class peers and a foreign class could not accept the targeted Contract. A foreign Staff owner could not review it. The fixture also verified idempotent acceptance, absence of a progress row before acceptance, and the exact typed item read through revision.

A Staff review with an older observation was rejected. A held Staff review rejected after another submission advanced the row. A held Player submission also rejected after Staff approval advanced the row. The final record retained the latest exact submitted evidence and Staff feedback. Approval itself kept the ledger unchanged. The separate Staff reward action posted one HWC 5.25 checking credit. A second call returned the original issuance time and terms without additional audit or ledger writes. The scoped Player read returned the same reward time and retained the original feedback.

The fixture exercised 25 authoring and scoped Staff catalog scenarios, seven public Player list checks, and 17 acceptance, submission, review or issuance cases. It shut down the disposable processes and removed the scratch database. Player Contract acceptance passed 136 tests and lifecycle passed 25 tests.

| Evidence | SHA-256 |
| --- | --- |
| Connected journey result | `a7fcaf607fb3297c87fc6dd7a4ffed42a0429334c024f73e5d0a1f3c6d337049` |
| Stable runtime source manifest | `8ef1dbcc600b154f29b02738bd661c38765be500fe41b1c9332619d433f93720` |
| Fixture source manifest | `e332a1fe02ba40e444d485a8da338f857cee3b3af8f593829d7c1c28d97e0946` |
| Native run log and teardown | `a54a96b6045726bdc9dd484c54f95c2b7ca3479ebae55588389e7d99f9a77ea2` |
| Contract acceptance | `6472fa081acf3b64a79382cdfcef9cdcea50832ee48b0f4bde170c3a1c23c3ac` |
| Contract lifecycle | `e35afc61dcf0d5f42c2bb653ba21364780082ea9df744711671e3cd64209dced` |

## Remaining qualification

The protected classroom journey needs the same published Contract to connect Staff authoring and review, Player submission and recovery, and verification of the original issuance record. The local native and mounted fixtures below cover different evidence dimensions.

The next bounded runtime review can carry plain written requirements, submission recovery and Staff version matching through the existing Contracts owners on current main. The typed class item declarations have their own migration, authoring and read contract. Split them from the first review unless the first review explicitly carries that dependency. The current cumulative branch also includes Inventory, Story, Banking and World work. The isolated candidate needs its own mounted, connected and protected receipts before merge.

## Mounted Player and Staff terminals

Assembled application `bbe5e1f9dc2749459a3667970c03833ff49b67ca` (tree `b86b549145c3d92cefb95db13ddd8c179ba6091b`). The reviewed source files were compared against that commit. Browser mounts used local controlled response fixtures. The connected database journey above exercised the authoritative writes and exact replay.

Player keeps the exact Contract and submitted text while delivery is uncertain, disables repeat sending, and offers a read-only check. The check restores the recorded submission, Staff revision, rejection or approval after a fresh scoped read, including original feedback. A retired read preserves the draft within that session. Story submission still uses its reviewed selection. The Player browser run passed 26 cases with six expected profile exclusions. Sixteen cases covered the written flow in Chromium and WebKit at 320×568 and 1024×540. The compact unconfirmed view was inspected with the original send control disabled and the check control focused. [Player review form](../../../../../player-terminal/src/features/contracts/manual-contract-submission.js).

Staff displays published written requirements, the listed item quantities and the student's recorded evidence. The selected review version is sent as the expected version. A submission side read contributes evidence only when its revision matches the authoritative progress row, including microseconds. If the row changes, the explicit reload preserves the open review and typed feedback. The mounted Staff run passed 34 cases and captured 22 screenshots. A focused Node run passed 37 tests. The compact review capture was inspected. [Staff Contracts controller](../../../../../admin/v2/src/routes/contracts/ContractsController.js).

| Evidence | SHA-256 |
| --- | --- |
| Player source manifest, 10 paths | `6334a4759dcf4cee92d31602bd967c18eaa2f83956d8b40af18cbd2b0169a1fd` |
| Player mounted results | `48bbf8d8cb6c32b6b5bbc90dc099eb690ac295ec70d655dc1c6a613f67b89667` |
| Player screenshot manifest | `a71f513e3fec9f455a93a1fa72a9fe9ea1a3987818f8478c390a23c61cc5b042` |
| Staff source Git blob manifest, eight paths | `83609054ee519a50c26c2d8817c8986866e37306ddb5b1616f69ed6111e366b7` |
| Staff mounted results | `8d451f9a8a4d82f50e3ce37c274b854443b479d7926ea0fce64b798769b74f67` |
| Staff focused Node tests | `ff9ba3a03516ca8e702ea886e605088612bfaef2d7306d618f9fde62cf1225ca` |
| Staff compact review capture | `23921c1dd9ae09a7a0ffc91acb18827baef7eee0c76937aec6ddfdaee2b46cc5` |
| Staff short desktop review capture | `d9850aa90bf22acc453afd860b59c0d2a0d89f8713bd8b4174d27e86e659d5dc` |

The guarded dispatch witness at `7101adc974799e80174e578650cc4a25a59d423c` extends the exact reviewed source check for both Inventory entry points. Full backend smoke passed on that revision, SHA-256 `b32dc011790eb0294db9dba3d703eed19e7d40bee0d9532eea2720515e1868dc`. The earlier assembled root suite passed with two explicit skips for the platform-specific deterministic archive and opt-in mixed Marketplace database test. Player verification and all 28 Edge typechecks passed.

Staff follow-up `ab42af4d88f8ba6b826b289b7532f2dab999a400` explicitly reads the installed Player's versioned `note` and optional link from the authoritative progress row. A stale or partial supplemental row cannot hide the saved note. The 38 focused cases passed. Chromium and WebKit passed the recovery at 320×568 and 1024×540, covering both stale and current link-only supplemental evidence. WebKit used the installed matched Playwright 1.61.1 and WebKit 26.5 revision 2311 because the checkout's pinned browser revision 2388 was unavailable. The branch's tracked dependencies stayed the same. The compact note and link capture was visually checked. The reconciled application `89dae15d49d5e2d9c4394c914f676103aaf729e3` passed all 440 Admin tests with its ordinary local test listener available. [Staff read model](../../../../../admin/v2/src/routes/contracts/ContractsReadModel.js).

| Follow-up evidence | SHA-256 |
| --- | --- |
| Exact Admin source snapshot | `ff228e4a8f415d7fc22c216ea631c9346b81c86c6a44a128cf74bf27b33199f7` |
| Focused Node results | `e8bf58d68c17d8a4b05ebbffd194880db4c3908380fa1bf3f87bfbed60fc40fa` |
| Chromium mounted | `04fd8c8ce0d2b8ee3cb219d9c8d9e10f31a077342e7bd9738c0ede745f478805` |
| WebKit mounted, matched installed browser | `eaccbace9cde54e5cc477f670a267d775d305f30a9f1513b4a61b77b1f167148` |
| Compact note and link capture | `d2fdc590e0f37497279a5d82b9b2c18b2ce1a5269d4de0ebf1a09b146e7719ae` |
| Reconciled Admin suite | `c0d2f106d77315cb2e600834ea701a3b81f6bff67f2740fa456be66412898bed` |
| Reconciled root `npm test` | `a7789f46256402a54af8a5b02cf0a70a29457bb9e4d3855b1016fd33f24e7ef0` |

The reconciled root suite passed with local HTTP access. Its two explicit skips were the archive comparison requiring GNU tar and the opt-in mixed-reservation PostgreSQL case. The root and Admin runs in the restricted environment had failed to bind their local fixtures before rerun.

## Written workflow on the current main baseline

The isolated review candidate `e3167a2cfb7bc8dd4341f4ed132ac1efb17f725c` (tree `b3af24dc47bbef9a4e00fb0cbd48e2835e90c0ce`) starts at `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. It carries plain written requirements, scoped Player confirmation, Staff review version matching and exact recovery through the existing installed routes. The cumulative branch retains the separately typed item declarations and Inventory handoff. The isolated candidate uses the existing schema and original Staff authority. [Player route](../../../../../player-terminal/src/pages/contracts-page.js) · [Staff controller](../../../../../admin/v2/src/routes/contracts/ContractsController.js) · [Scoped Staff write](../../../../../backend/src/domains/contracts/api/staffContractProgressHttpHandler.ts).

In a disposable PostgreSQL 17.6 and PostgREST 14.14 fixture, Staff created and published the targeted written assignment and Player recovered the original multiline requirements. The same authority accepted the intended Player, kept same-class peers and the other class out, retained the recorded note and Staff feedback through resubmission, rejected both stale writes, approved the latest version and posted exactly one HWC 5.25 credit across original issuance and its replay. The original typed proof remains recorded above. Both proofs keep the exact source paths and SQL witnesses distinct.

The mounted Staff review reopens the latest submission in the same dialog after a version conflict. It preserves the written decision, puts focus on the current evidence and requires separate explicit confirmation. The follow-up submits the new microsecond version. Local Chromium passed 23 cases and the matched installed WebKit passed two compact cases. The source and browser evidence cover 320×568 and 1024×540. Protected classroom evidence for the isolated revision is still required.

| Evidence | SHA-256 |
| --- | --- |
| Exact native source manifest | `fea0cc34fc991b8ec0ec3d2bc3f8350a1eb0b63ff8c455d8d8c9da0fe3a539a9` |
| Native connected journey | `97ddde6fece308de27c90cc05a689191129f4db1d545681e3493c63af26e960e` |
| Native fixture manifest | `088045fc2c9c7165b8b1b2d0d0276b5b91ef7daba98ae4b70623a60758b240c7` |
| Native teardown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| Staff source manifest | `9d54e4ad12a9a865e91638162059267eef7f6549c6676732842f5151bd061bf2` |
| Staff Chromium results | `2c9d373606360f1ca0615d6263c2438598fd6ede419c38abe055128b3b60f009` |
| Staff compact WebKit results | `47237aeee43703a55864d26383455788436a8c86be607a79541ce570beb301fd` |
| Staff focused Node results | `f5d103812d08170f0e7e36c938898e881a7c84d7e6690a8fe059d8888c7a806a` |
| Player source manifest | `0162840f25a200bb40e6c17f8ef3d3ff42ea2ed48fa8563e580c0d6f80908efc` |
| Player focused source checks | `78dfb99c5ea03c616bfa850988f2d937f9403f5aab441d8a85f1afeeb191fbdd` |
| Player Chromium and WebKit mounted results | `16ad1ac9b15cf4ee8d3795f953a03f4ac7e04db6b83d329a0ee60063567f8583` |
| Player compact capture manifest | `07b9b8f4a1b13c6db067083ac546fbeec1c2d15703edeea8c4a3cf5712cebc14` |
| Isolated Player suite | `96d74ab6e35160ae00ef4665b3fbd303eef2580fb7c14208116fc771e910304f` |
| Isolated root suite | `a6be9beae8a97481ad9b0f85d851e615f09f9af8539dba3c45d46b81bc49d5c1` |
| Isolated Edge typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Isolated backend smoke | `5b0e97da6a7e561fcaabe471b2b625ad9069bd366622c008551e0be0c70591d8` |
| Verified isolated patch | `195188ffe97b3fe019f06b1cf79eb951d13a9ab175a63e0d428bc9d2f8112d8a` |

The Player run passed 24 mounted cases. Sixteen exercise the changed written flow in Chromium and WebKit at 320×568 and 1024×540. The mounted form confirms only the exact recorded response. It keeps an unconfirmed draft available for a safe read-only check and displays saved Staff feedback after refresh. The root suite and all 28 Edge typechecks passed. The root skips were the archive comparison requiring GNU tar and the opt-in mixed-reservation PostgreSQL case. The focused Player acceptance, lifecycle and Admin API commands passed 126, 21 and 385 cases respectively.
