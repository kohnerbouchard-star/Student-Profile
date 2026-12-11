# FRD-213 reversible Campaign checkpoint

## Source and scope

Application `9d698923c520328bad93b6af335b41996d1158a6` (tree `8fd4eaff3da982cb323e27d5a36dbddf6fc8cda9`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The existing Campaign coordinator and Staff control own the checkpoint. [Campaign audience draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124) retains its separate audience changes.

Pause now retains the original absolute checkpoint. The existing scheduler still selects only active campaigns, and the atomic event owner rejects paused campaigns. Resume preserves the stored time and an overdue checkpoint can run through the usual scheduler. A pause that already lost its checkpoint still has no scheduled time. Emergency disable continues clearing its checkpoint. The forward migration is guarded against routine drift, preserves the existing privilege and revision behavior, and changes only the Pause assignment. [Migration](../../../../../backend/supabase/migrations/20261211071709_preserve_campaign_checkpoint_on_pause.sql) · [Coordinator](../../../../../backend/src/domains/campaign/services/campaignCoordinator.ts).

The Staff review shows the class, phase and saved checkpoint, and distinguishes a missing checkpoint inherited from earlier controls. When the checkpoint is overdue, it explains that resuming makes it eligible. The same reviewed class, Campaign and revision remain required. [Admin Campaign review](../../../../../admin/v2/src/routes/world-management/WorldCampaignPanels.js).

## Verification

The isolated native PostgreSQL/PostgREST case checked the exact Pause and Resume operations. Both preserved `2026-12-11T08:00:00.123456+09:00`. The paused instance was absent from due reads and a checkpoint attempt was denied. The resumed instance remained absent one microsecond before the saved time and became due exactly at that time. The historical null case stayed null. Stale, wrong-role and wrong-class controls remained fenced. Emergency disable cleared the time and left two earlier queued effects unchanged. Applying the migration twice preserved the same routine identity and definition outside the one reviewed assignment.

The mounted Admin suite passed 50 checks, with eight recorded historical exceptions. At 320×568 and 1024×540, the Pause and Resume journey kept the reviewed class and checkpoint. The Resume title and controls stayed reachable while the previous success message was still visible. Admin v2 passed 438 tests, and the World backend command and read checks passed 248.

| Evidence | SHA-256 |
| --- | --- |
| Native connected checkpoint result | `0d366d9cbb3346a9920098c3fa10f4037b411faa28c6ea11eec5d705310b7d66` |
| Native exact source manifest | `95f1eb9fb0597a5b16872c78641691524169fd2e4f8d7a1c6f6946ca90628362` |
| Mounted Admin results | `b1fa2fe389504e779fb296f8e16c35ebcb58b99b5cc792ab6e9e8da2bc0f3b8f` |
| Mobile Resume review | `f9350d3bbc6cb34ff790c7852e1b52b9ff1ce1b77e4b759dcf628a23d5244bcb` |
| Short desktop Resume review | `2eebced396b46a4b54a69a38cb41b1720ce581629314f533dc317215ba8e8f04` |

## Next scope

Qualify protected teacher Pause and Resume, scheduled checkpoint execution, and downstream Player World and News. The retired Pause erased the only authoritative checkpoint instant. Its audit retained the lifecycle transition, and a manual trigger could supply a next time independent of the last recorded event. A historical null therefore needs a teacher-reviewed future checkpoint under the existing class and Campaign revision authority. [Retired Pause and control audit](../../../../../backend/supabase/migrations/20260721107000_add_campaign_control_and_outbox_v1.sql#L206) · [Staff manual trigger](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts#L177). Complete the Docker-backed replay and schema lint when the Engine accepts connections. [Current Campaign selection and emergency evidence](current-campaign-review.md) · [Player News publication evidence](../frd-214/recorded-campaign-publication.md).

The isolated replay prepared 492 migration versions from tree `c47c30670f69e8273360b7462d76bdad8a9732cf`. Its version manifest SHA-256 is `bef285a8fecebf61c4678ff07924e2c97d03c4efd7151594b58e0d7581fa5439`. Docker refused the daemon connection at preflight, before any migration ran or any disposable resource was created. The static migration audit passed all 492 unique versions.

Docker Desktop reported it was already running when asked to start. The configured Desktop context, the default context’s socket symlink and a direct Engine ping all refused the same local connection. The disposable replay remains at preflight.
