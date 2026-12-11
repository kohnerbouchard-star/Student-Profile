# FRD-213, FRD-214 and FRD-102 current Campaign review

## Source and behavior

Application `f4962b63c94ccdb108702eec8af097a2e95daca3`, tree `de64fb1f9222841e4aa131b5c240ed94d7f00bd9` on `feat/econovaria-frontend-redesign-freshness-20261210`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Campaign audience draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124) retains audience qualification. The shared files have separate changes to effect audiences and to Campaign read ordering.

The guarded Staff Campaign read and Player World now rank the same class’s live Campaign first. The existing completion constraint and unique live-class index make `completed_at DESC NULLS FIRST` select the current instance. Completion time, creation time and public ID order archived rows, and the most recent completed instance is displayed when no live one exists. Admin keeps up to ten rows. Player World reads only the selected instance’s bounded events and targeting. The Player payload preserves its existing public fields. [Staff read](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts) · [Player World read](../../../../../backend/src/domains/world/infrastructure/supabasePlayerWorldRuntimeRepository.ts) · [Scope index](../../../../../backend/supabase/migrations/20260818121000_activate_campaign_runtime_provisioning_v3.sql).

“Disable this class’s campaign?” names the selected class and current phase. It opens with focus on Cancel. The existing command remains bound to the reviewed class, Campaign and revision. Completed or disabled campaigns have no lifecycle buttons. The review explains that future checkpoints stop and queued effects can still run. Pause and Resume copy reflects whether a checkpoint is actually recorded. [Admin review](../../../../../admin/v2/src/routes/world-management/WorldCampaignPanels.js) · [Scope guard](../../../../../admin/v2/src/routes/world-management/WorldManagementController.js).

## Verification

The native guarded Staff and Player reads covered 21 cases through 123 PostgREST GETs, with zero writes and matching before-and-after SQL fingerprints. The same-class successor was selected even with a backdated creation time. The completed-only class followed exact completion and stable tie order. Player history and location targeting belonged to the exact selected instance. Staff could explicitly inspect archived events. The actual unique index refused a second live Campaign. Foreign-class, permission and unauthenticated cases were isolated.

The installed Admin Chromium suite passed 48 checks and reported eight expected historical exceptions. The compact review at 320×568 and 1024×540 showed the exact class and phase, initial Cancel focus and the read-only disabled result. Enter on Cancel wrote nothing. Explicit confirmation sent one request with the same class, public Campaign reference and reviewed revision. [Mounted Admin cases](../../../../../scripts/admin-v2-browser-smoke.mjs).

| Evidence | SHA-256 |
| --- | --- |
| Native source manifest | `515bd2bf753cd2b8db39fcbe18f3805b415ae477891ecab3bf704a4785339e70` |
| Native completed-only read results | `ab814c0919c7058728180568d78c5c9f4abb326fc01fbd3839b877be0752e435` |
| Native successor read results | `f4d1d0a015d1a8538940a54bb7fabf64ce5a2d652fa0063544d5224ac84d195a` |
| Mounted Admin results | `0e6e56d8700166f27338f4b839d9cd476fe5fe9e3e8387a6fce9f57a7677d947` |
| Mobile emergency review | `7e2e303298b60aef394dcf82acad9fc8bfb23d5829d43adc8014c2799709dbe3` |
| Short desktop emergency review | `23351bd7122392db174708e72b265ccba689e3caeb35c3ef9771cabdfdb6a8ae` |

## Next scoped work

The current Pause owner clears the checkpoint. Resume restores active status without restoring the cleared instant, so the scheduler has no due checkpoint to run. Preserve the reviewed schedule for future reversible pauses through the existing scheduler owner, and use explicit authority to restore older missing times. Confirm protected Staff scheduling through Player World and the exact publication and individual delivery surfaces for FRD-214. [Existing pause owner](../../../../../backend/supabase/migrations/20260721107000_add_campaign_control_and_outbox_v1.sql#L206) · [Scheduler read](../../../../../backend/src/domains/campaign/infrastructure/supabaseCampaignRuntimeRepository.ts#L127) · [Publication evidence](../frd-214/recorded-campaign-publication.md).

## Durable emergency review and stale revision

Forward migration `20261211070813_return_campaign_control_revision_conflict.sql` (blob `44e52e39ba62895062ea29853984545afd812bc5`) makes the existing Campaign control return its terminal revision conflict instead of a retryable PostgreSQL serialization signal for an already stale review. The function identity, ownership, grants and other behavior stay intact. The migration checks the existing definition and a second application leaves it unchanged. [Migration](../../../../../backend/supabase/migrations/20261211070813_return_campaign_control_revision_conflict.sql).

In a disposable PostgreSQL 17.6 and PostgREST 14.14 fixture, the exact authorized emergency action disabled the selected successor and cleared its checkpoint. Staff and Player reread the disabled Campaign. Two already queued effects stayed pending and byte-identical, and history and foreign rows stayed unchanged. The stale and repeated review each returned one conflict with no additional update. The exact control produced one committed audit record across 13 guarded cases and two direct role denials.

| Evidence | SHA-256 |
| --- | --- |
| Exact emergency result | `597eb6be891a3c9accac77f49cc0a445ef6db421e0e91c101cef9f9f2be7dafc` |
| Exact emergency source manifest | `19ef28607848fe53669a4cf859ea1de69d90837b9c12f4cdf4df0ff972a8ee5a` |
| Exact migration file | `46aaa5d962f9180f83248df56cdfa44f8f6b5769c4562c08c59dc7648af6757e` |
| Emergency verification and teardown | `6d2f707037538a4ea92a8aa67a65445341a946c73c8b0128b6d5e09b5c17390e` |

Static migration checks passed for all 491 versions. The full Docker-backed replay and protected Staff and Player scenario remain open.

The isolated replay preparation used migration tree `14514e41b61c198ae6f4bca463a7af5bfa415350` and 491 version identifiers (manifest SHA-256 `2105f45c1f06987d0e073fb66436d5fd6b863a744c30f05e12a2e093de76ead9`). The Docker Engine refused its socket connection at preflight. The run created zero resources and applied zero migrations.
