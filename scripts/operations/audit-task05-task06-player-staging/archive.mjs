// Exact read-only metadata fingerprints from Task 04 protected run 48019203784.
// The runner started 08:25:18Z and reported a Business tick failure at 09:01:11Z.
// The separate FX tick settled once. Both synthetic receipt games were archived.
export const retainedArchive = Object.freeze({
  runId: '48019203784',
  operationsHead: '8bf4a8f95f98e6ec0d6434238746cce4676f0040',
  createdAt: '2026-12-08T08:25:20.565358Z',
  archivedAt: '2026-12-08T09:01:09.626714Z',
  dueAt: '2026-12-08T09:00:00Z',
});

// The Management reader only evaluates SQL SELECT here. The fixture writer
// separately verifies role, takes locks and checks verifier and vault absence.
export const archiveEvidenceSql = `with known as (
 select g.id, g.owner_staff_user_id, o.id as order_id,
   (select count(*) from public.fx_settlement_receipts x where x.game_session_id=g.id) as fx_closes,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='settled') as settled,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='cancelled') as cancelled,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='claimed') as claimed
 from public.game_sessions g
 join public.staff_users s on s.id=g.owner_staff_user_id
 join public.fx_orders o on o.game_session_id=g.id
 where g.status='archived' and g.lifecycle_state='archived' and g.provisioning_status='ready'
   and g.created_at='${retainedArchive.createdAt}'::timestamptz and g.updated_at='${retainedArchive.archivedAt}'::timestamptz
   and g.provisioning_pack_id='econovaria.beta-seed-pack.v1' and g.provisioning_pack_version='1.0.0-beta'
   and g.provisioning_pack_sha256=repeat('a',64) and g.provisioning_source_game_session_id=g.id
   and s.display_name='Synthetic Task 04' and s.role='game_admin'
   and s.email='task04-staging-'||s.id::text||'@example.invalid'
   and g.name='task04-staging-'||s.id::text||'-'||g.id::text
   and o.product='standard' and o.idempotency_key='task04-stage-order' and o.settles_at='${retainedArchive.dueAt}'::timestamptz
   and o.submitted_at between g.created_at and g.created_at+interval '5 seconds'
   and (select count(*) from public.fx_orders x where x.game_session_id=g.id)=1
   and not exists(select 1 from public.business_operating_period_close_receipts b where b.game_session_id=g.id)
   and not exists(select 1 from public.bank_account_holds h where h.game_session_id=g.id
     and h.id in(o.payer_hold_id,o.clearing_hold_id,o.reserve_hold_id) and h.status in('active','claimed'))
), exact as (
 select id,owner_staff_user_id,
  case when (fx_closes,settled,cancelled,claimed)=(1,1,0,1) then 'settled'
       when (fx_closes,settled,cancelled,claimed)=(0,0,1,0) then 'cancelled' end as terminal
 from known
)
select current_database()='postgres' and not pg_is_in_recovery() as target_ready,
 (select count(*)::integer from public.game_sessions) as game_count,
 (select count(*)::integer from cron.job where active) as active_cron,
 (select count(*)::integer from public.player_sessions where revoked_at is null and expires_at>clock_timestamp()) as live_player_sessions,
 not exists(select 1 from private.runtime_scheduler_tokens where scheduler_name='econovaria-fx-runtime-scheduler-v1') as fx_verifier_absent,
 not exists(select 1 from vault.secrets where name='econovaria-fx-runtime-scheduler-v1') as fx_vault_absent,
 (select count(distinct owner_staff_user_id)::integer from exact) as owners,
 (select jsonb_agg(id order by id) from exact where terminal is not null) as game_ids,
 (select jsonb_agg(terminal order by terminal) from exact where terminal is not null) as outcomes;`;

export function assertArchiveEvidence(rows) {
  const row = rows?.[0];
  const ids = row?.game_ids;
  if (rows?.length !== 1 || row?.target_ready !== true || row.game_count !== 2
    || row.active_cron !== 0 || row.live_player_sessions !== 0 || row.owners !== 1
    || row.fx_verifier_absent !== true || row.fx_vault_absent !== true
    || !Array.isArray(ids) || ids.length !== 2 || new Set(ids).size !== ids.length
    || ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(id))
    || !Array.isArray(row.outcomes) || row.outcomes.join(',') !== 'cancelled,settled') {
    throw new Error('TASK05_TASK06_ARCHIVE_EVIDENCE_MISMATCH');
  }
  return ids;
}
