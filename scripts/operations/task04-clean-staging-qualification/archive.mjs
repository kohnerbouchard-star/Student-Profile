export const retainedArchive = Object.freeze({
  runId: '48019203784',
  operationsHead: '8bf4a8f95f98e6ec0d6434238746cce4676f0040',
  createdAt: '2026-12-08T08:25:20.565358Z',
  archivedAt: '2026-12-08T09:01:09.626714Z',
  dueAt: '2026-12-08T09:00:00Z',
});

export const archiveRows = `with known as (
 select g.id,g.owner_staff_user_id,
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
)`;

export const archivePreserved = `(select count(*)=2 and count(distinct id)=2 and count(distinct owner_staff_user_id)=1
 and count(*) filter(where terminal='cancelled')=1 and count(*) filter(where terminal='settled')=1 from exact)`;

export function readRetainedArchive() {
  return `${archiveRows} select jsonb_build_object('retainedArchivePreserved',${archivePreserved}) as receipt`;
}
