# FRD-214 Failed publication retry in Admin News

Combined application `2bf49e42c0bde1938bff7bee02572bef15e3a734` (tree `38b2cb87160939dfa886d4f5b8e877dc524cd9b2`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The mounted comparison source `57a553f6b9f2cd7e6c498008876e11cc039d3c48` showed **Recovery failed** after a lost response and sent a newly generated request identity when the same reason was submitted again.

The retry form asks for a reason between 12 and 1,000 characters. An unconfirmed write keeps the exact reviewed publication, class, reason and request identity during the active class session. **Check publication status** reads the latest state without sending another retry. A same-request resend requires a confirmed match with the recorded attempt. A missing or advanced attempt keeps the original result unresolved. The reviewed snapshot is separate from the latest checked status. A retired drawer cannot write current-route feedback, while a reopened drawer for the same publication can show that request’s result. [Recovery panel](../../../../../admin/v2/src/routes/news-events/NewsEventsRecoveryPanel.js) · [Recovery workflow](../../../../../admin/v2/src/routes/news-events/NewsEventsRecovery.js) · [Scoped controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js).

A matching server receipt distinguishes a queued retry from the later publication or Player delivery. The browser requires the expected public effect, a recognized recovered or replayed result, a valid worker status, attempt count and recorded time. Generic failure envelopes or malformed receipts leave the original result unconfirmed. Only exact pre-write authorization, validation or admission responses release a first attempt. [Admin parser and transport](../../../../../admin/v2/src/routes/news-events/NewsEventsApi.js) · [Existing Admin operation](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts#L247).

The frozen backend tree `c38eb4944e2d1add220e31a7a031ec6963ad83a6` and migration tree `cdab8357ba6e43f165c0d21eb8908b4a7c8394e5` passed the local disposable replay of all 495 migrations. Native PostgreSQL 17.6 returned the original public effect, original microsecond recovery time and one audit entry while exact-key replay observed pending, processing and completed states. Only the worker claim advanced attempt 3 to 4. A fresh key against the queued effect and the same key in another class were rejected. The authenticated database role was denied. The transaction rolled back its writes and the disposable Docker resources were removed. The existing Player and Admin World suites also passed all 256 cases. [SQL recovery authority](../../../../../backend/supabase/migrations/20260721107000_add_campaign_control_and_outbox_v1.sql#L463) · [Worker claim](../../../../../backend/supabase/migrations/20261208005701_reject_unsupported_campaign_effects_v1.sql#L106).

The mounted fixture exercised a lost response, closing and reopening during the held request, failed and successful status checks, a missing publication, and a denied same-key resend. The next exact replay confirmed the original request. The three synthetic sends used the same key and reason. The queued receipt remained visible when the subsequent feed read failed, with the close button reachable at 320×568 and 1024×540. The existing role-denial fixture stopped before any Campaign read. [Mounted retry scenario](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs).

The complete repository and backend smoke suites passed. The repository suite explicitly skipped the deterministic archive comparison without GNU tar and the opt-in mixed-reservation database case. The WebKit run recorded the established shell policy and capture notices, plus the deliberate fixture failures.

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Baseline mounted lost-response reproducer | `1d24126dcb3f266a1c06d7d17622f0b4fa60f8ec86926ce69a82f5332e42d798` |
| Exact Admin source and fixture manifest | `3e592ba249d20f26be6266b801ee19012674632d151744c08048d6e73c3320e8` |
| Focused Admin Node, 47 passed | `224d1d7d1f3fe5387557975dd9dc4cb4c9a01b45a8ee61f758a38ce7e744b827` |
| Complete Admin Node, 442 passed | `dbfdf7e5e3130a7f32f88cf67c2869e6e8f46c44ba18f769481ec50a6276179d` |
| Focused Chromium, both installed widths | `8c9ef5085230b31aef70adab46c342a9939a3f5f16c05883ca37782de8882314` |
| Focused WebKit, both installed widths | `9bf4b192be3cf04142a1a2b43358468c70a1e9b3429aa38c767676d045129329` |
| Full installed Chromium, 29 groups | `3b28e054b449c6af4407ba2bb35d48a939bece14f8bb6e148ed600ff3f3d7947` |
| Reviewed 320×568 unconfirmed capture | `b99fccd3fc7403e6efd93611ad88f744efab77f94b4e1b3574db3a3e0de5004d` |
| Reviewed 1024×540 queued with follow-up read unavailable | `bfb0d7c3a91a646409d298f11722867f8789df07034151f62ca3a645194ed116` |
| Mounted permission denial | `b2e8b5c31adcdb9ff671e5f675e072b0a7fd8476adc3c92491976d0107e3c0f5` |
| Native SQL fixture | `1f891e61e217dd9ce5556f85324acc6ed50841b95aeaaa1aa570212329c790ad` |
| Native retry and replay receipts | `0411ebadda5d454fc01042e6f5480616f3dbc2b3c3a51118d30c4776214a31be` |
| Expected and applied 495 version list | `03b8f38943cbcdba16f7465d79737f22aafb672ce5d0318ea1c2fcb6cfb99a4e` |
| Docker cleanup residue, empty | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| Backend World suite, 256 passed | `7e039042b1a2f59fd82e6e94bba6a8b1bd056a63afd913bc506e4f4897e774a0` |
| Complete Edge typecheck, 28 roots | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke suite | `63af2da8a4b7fcffa95b3f1514f425166dc32d4e978dc5c9d98c2496608047f9` |
| Repository suite on combined application | `06928488440cd680480f649d71e003f6f2e9c9355b13f2c45fda4855cb878078` |

At this tested revision the service had no exact scoped recovery-receipt read for reopening a tab or expected-attempt comparison inside the recovery lock. The effects feed reported the publication’s worker state. The [reopened retry follow-up](reopened-publication-retry.md) supplies the scoped receipt and attempt comparison through the same Campaign owner. Protected scheduling, actual publication and individual Player delivery remain open. [Recorded publication proof](recorded-campaign-publication.md) · [Campaign audience draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124).
