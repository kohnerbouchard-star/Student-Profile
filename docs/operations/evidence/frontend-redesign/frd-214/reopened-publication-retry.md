# FRD-214 Reopen an Admin publication retry

The same-session recovery at `2bf49e42c0bde1938bff7bee02572bef15e3a734` kept the original request in memory. The new service source is `d0ba8ff86c1d5e9bb6fc3b50cc30bd465e363d59` (tree `8141e419e1b0b63a99aa5e513093810f35112be3`). Verification source `f0d43d78bb8556091109d22aca48bdf9aa6a19e6` adds the scoped guard test and native SQL regression to Database Replay. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Earlier same-session proof](failed-publication-retry.md).

The guarded POST compares the reviewed attempt inside the lock the existing worker uses. An exact replay returns its original receipt after the worker advances. The original six-argument World recovery command is still available. Both calls use the same database implementation and audit table. The forward migration leaves the reviewed attempt unknown on earlier audits and writes it on guarded requests. The read-only GET matches the authenticated teacher, selected class, exact public effect and original request identity. It returns the accepted time and reviewed attempt separately from live worker state. Missing or mismatched scope returns the same no-receipt result. The API returns the five receipt fields. [Forward migration](../../../../../backend/supabase/migrations/20261212102228_bound_campaign_effect_recovery_receipts.sql) · [Campaign API](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts) · [Existing worker claim](../../../../../backend/supabase/migrations/20261208005701_reject_unsupported_campaign_effects_v1.sql#L106).

Admin News saves the public effect, opaque request marker, attempt and scoped reason digest in the current tab before the first send. The saved record is scoped to the signed-in teacher and class. It contains no plaintext reason. **Check recovery receipt** works when the publication has dropped out of the latest results. It keeps the drawer open and shows the original receipt time, including microseconds. A failed or malformed receipt read keeps the request unresolved. To resend after exact receipt absence, the current feed must still show the exact recoverable failed attempt and the re-entered reason must match. A newer attempt can release an unsent request after a second exact absence read, or a guarded response confirming the attempt changed before the send. [Tab record](../../../../../admin/v2/src/routes/news-events/NewsEventsRecoveryJournal.js) · [Workflow](../../../../../admin/v2/src/routes/news-events/NewsEventsRecovery.js) · [Drawer](../../../../../admin/v2/src/routes/news-events/NewsEventsRecoveryPanel.js).

The disposable database used Docker Engine 29.5.3, pinned Supabase CLI 2.109.1 and PostgreSQL 17.6.1.143. All 496 expected migrations were recorded in exact order. Native assertions verified the original microsecond timestamp before and after worker advancement, exact replay and legacy recovery, distinct stale-attempt rejection, no result on wrong actor, class, publication or key, database role denial and rollback. Synchronized database sessions verified that the blocking worker wins without an old audit, simultaneous same-effect requests produce one audit and one original receipt, and different effects competing on the same key leave the losing effect unchanged. [Maintained SQL regression](../../../../../scripts/campaign-effect-recovery-database.test.sql) · [Database Replay gate](../../../../../.github/workflows/database-replay.yml).

Standard lint completed and still reported the existing funding routine's temporary-relation context error. The pinned #1128 contextual verifier checked 557 routines with zero qualifying errors and both negative controls. The disposable database and its resources were removed.

| Native evidence | Exact source or SHA-256 |
| --- | --- |
| Frozen implementation migration tree | `ab1274062d8d050864a3358261865308f41e446c` |
| Expected and applied 496 version lists | `1f2b2275b3316186f6d5bfdafb44c64226af9cf9824994b06bf3c9b9c667d428` |
| Guarded recovery SQL fixture | `a549f1fb379094cd6e8855fb802d05c8597a7c6fcd8dd8d228bf1c5d228cf5f9` |
| Native guarded receipt and legacy compatibility | `2f9d56d4442e8da7ddb69e10b825c7da222b20ed0fae371019860dc408f7466a` |
| Two-session worker and concurrent key cases | `b6c5d027e2741973865b16814380247bba722d470264d58e7541d91392f4fe72` |
| Contextual lint with negative controls | `0ad09dcb7aed8caf422c3afcf0c37662858017dfbb0f6e7f069ccf397a0d3fc9` |
| Docker cleanup residue, empty | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| Backend World suite, 24 passed | `0c20dd3de9925c48649d145b08e55dcedf9e28f13895745b5abcb9131a1dfaec` |
| Complete Edge typecheck, 28 roots | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Complete backend smoke with pinned Node | `70e63f36a1ea2a8d9cd180fc1e27deba3dace5ac59680e06a9803795bacd6836` |

## Installed Admin verification

The combined application was `ddc6aa874040dd9cd6e0df66682728effe989dc2` (tree `c98b1ba3857b413c89d88282a816a0b4559dd6e7`). Under pinned Node 22.23.1, installed Chromium passed 35 cases and compact WebKit passed six cases across 320×568 and 1024×540. The fixtures exercised a lost response and reload with an omitted and returned event, successful original receipt lookup, unreachable and malformed receipts, wrong reason, a matching reason replaying attempt zero with the same marker, and another worker attempt appearing between checks. Only explicit synthetic recovery sends were recorded. The visual review confirmed green for accepted and amber for unconfirmed, with a distinct sending state. The original time stayed readable and closing returned focus to the restored opener. [Mounted Admin checks](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) · [Drawer styles](../../../../../admin/v2/styles/routes/news-events.css).

| Installed evidence | SHA-256 |
| --- | --- |
| Exact Admin implementation and test blob manifest | `3942510d103d149539c002cc4183fbc54b8f9b547d837d0109c7878468646c30` |
| Final Chromium, 35 cases | `ff65840dcd47ad88a1e863788c4e5757fdf0ea4bbe9010a313bb744e8225927f` |
| Final WebKit, six cases | `e7219b97c0ddfc5bc5a3e79d7b1bc25e02895c6054f566957231538e504f9080` |
| Confirmed WebKit phone after reload | `d649b7c97dcf32470e749a1f29aec9f7ccf8b6e5fff5fa231015f2c100236c97` |
| Unconfirmed Chromium phone | `5479941485e83ed19d424300811f74d3092a22f31102259c2867258f3b033c61` |
| Focused Node, 50 cases | `9200ec2abd8a14c83847f9b09ebc52160565a75fa646219c3917d37545abb525` |
| Complete Admin check, 442 cases | `bfd35e85c7f93f6d84265d6acd4636d79f2b7abe3d8db56c30092592fb445175` |
| Full repository suite on pinned Node | `e801ee47cd2268b50c3944622399e9dc7c7be73ce9b5eeb7e975ceb9fbfdf02e` |

The repository suite passed with the two established skips for GNU tar archive determinism and the opt-in mixed-reservation database case.

GitHub resolved current main `1eb26624f` and had no exact source match for the checked redesign candidates. Vercel metadata showed existing deployments for both Econovaria projects, with no matching candidate or redesign branch. The protected scheduling, publication and individual Player delivery still need their exact artifacts. The [headline follow-up](publication-headline-availability.md) covers unavailable publication text. [Publication evidence](recorded-campaign-publication.md) · [Staging preflight](../../../staging-readiness-preflight.md#required-capture-order).

## Actual World operation through PostgREST

Admin Edge tree `c096c5bccd8566d539028390240d550919e79185` and migration tree `ab1274062d8d050864a3358261865308f41e446c` are unchanged at combined application `cfb7bc83db73ade5b3699a00003e4ce80be63f8b`. The existing World operation called the repository-pinned Supabase SDK against PostgREST 14.14 and PostgreSQL 17.6 over a loopback-only fixture with pre-authorized synthetic Staff context and the exact recovery migration.

The handler made 13 real RPC calls. The worker advanced the command from attempt 3 to 4, and the receipt retained the original time and reviewed attempt 3 alongside current worker attempt 4. The exact POST replay retained one audit row. A stale review returned `409 campaign_effect_attempt_changed`. Wrong class, actor, effect and key produced an absent receipt, and the database denied the unprivileged role. The native database and PostgREST shut down. [World operation](../../../../../backend/supabase/functions/admin-api/worldRuntimeOperations.ts) · [Scoped receipt query](../../../../../backend/supabase/migrations/20261212102228_bound_campaign_effect_recovery_receipts.sql#L189).

| Evidence | SHA-256 |
| --- | --- |
| Exact receipt, audit and worker SQL fixture | `3b9c16a0056fc81486ebbc643ce330c44bcfa60658eed6e9a5678b65d35b0c43` |
| Handler and PostgREST proof source | `e728c0529a6a62e382ae724e30fd73b452cda12e6c4ace2291df9f6aca786da6` |
| 13-RPC result | `5d97150c6cdc9a987765d0e6b21d32ffdf3efc780e9bdb56d14510d7e6e5cb9c` |
| Unique original audit assertion | `fe8edeeb98cc6d3b93cf2d57000254b84bd9eba34b4df7ce4b87db8b937b7703` |

## Local authenticated Admin gateway

The separate Docker fixture started all 496 migrations, GoTrue, PostgREST, Kong, Edge Runtime and the same-origin gateway from `6c46248d9e10d3980d116581fe68e2e3784ec38c`. A synthetic teacher signed in through the real rendered form. The guarded browser session request before MFA returned `403 staff_mfa_required` and left zero recovery audits. This used a synthetic active class with joining disabled and the existing application ownership checks.

The rendered MFA step did not complete. The Docker socket also became unavailable, so cleanup of Docker project `econovaria-frd214-gateway-asqbp5` could not be verified. The scratch runtime and generated environment and gateway files were removed. Confirm the named fixture is gone when Docker responds. The successful AAL2 browser POST, lost-response reload and matching receipt through the live BFF remain open. [Synthetic sign-in helper](../../../../../scripts/roster-connected/auth-fixture.mjs) · [Same-origin local gateway](../../../../../scripts/econovaria-local-gateway-core.py).

When Docker responded again, the named disposable fixture was stopped and the inventory confirmed that no containers, volumes or networks remained for it. The successful AAL2 browser journey remains open. [Local replay and cleanup receipt](../frd-400/local-database-replay.md).

| Gateway attempt evidence | SHA-256 |
| --- | --- |
| Exact 496-version applied ledger | `1f2b2275b3316186f6d5bfdafb44c64226af9cf9824994b06bf3c9b9c667d428` |
| Rendered sign-in and pre-MFA denial summary | `a59e10ed7f7f587752f2afb69694a060882307c54771108425888ca7b06b0f5d` |
