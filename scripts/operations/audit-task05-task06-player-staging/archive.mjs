import { createHash } from 'node:crypto';

const stagingTarget = 'hyagywlfurjjscsfxhkr';
const digest = /^[0-9a-f]{64}$/u;
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/u;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

// The failed run archived its two disposable games. Only standard FX settled.
export const retainedArchive = Object.freeze({
  runId: '48019203784',
  operationsHead: '8bf4a8f95f98e6ec0d6434238746cce4676f0040',
  createdAt: '2026-12-08T08:25:20.565358Z',
  archivedAt: '2026-12-08T09:01:09.626714Z',
  dueAt: '2026-12-08T09:00:00Z',
});

export const approvedSuccessRun = Object.freeze({
  runId: '48215381035',
  operationsHead: '95fa25a08e0f31a3a615a7b5ecaf66d6f35afe92',
  sourceCommit: '9e6ef49a376459203a6fa035fe3e4657be74a812',
});

function requireThat(condition, code) {
  if (!condition) throw new Error(`TASK05_TASK06_${code}`);
}

function validMoment(value) {
  return typeof value === 'string' && utcTimestamp.test(value) && Number.isFinite(Date.parse(value));
}

export function validateSuccessArchive(value) {
  if (value === null) return null;
  requireThat(value && Object.entries(approvedSuccessRun).every(([key, expected])=>value[key]===expected)
    && Number.isSafeInteger(value.artifactId) && value.artifactId>0
    && [value.artifactSha256, value.receiptSha256].every(item=>typeof item==='string' && digest.test(item))
    && [value.createdAt,value.archivedAt,value.dueAt].every(validMoment)
    && Date.parse(value.createdAt)<Date.parse(value.dueAt) && Date.parse(value.dueAt)<Date.parse(value.archivedAt)
    && Date.parse(value.createdAt)>Date.parse(retainedArchive.archivedAt)
    && Number.isSafeInteger(value.fxJournalLines) && value.fxJournalLines>=2,
  'SUCCESS_ARCHIVE_APPROVAL_INVALID');
  return value;
}

export function verifyWorkerReceipt(bytes, archive) {
  if (archive === null) {
    requireThat(bytes.toString('utf8')==='null\n','UNAPPROVED_WORKER_RECEIPT');
    return;
  }
  requireThat(createHash('sha256').update(bytes).digest('hex')===archive.receiptSha256,'WORKER_RECEIPT_DIGEST_MISMATCH');
  const receipt=JSON.parse(bytes);
  const {active,paused,exclusive,cronDisabled}=receipt?.database ?? {};
  const after=receipt?.cleanup;
  const ticks=receipt?.scheduledTicks;
  requireThat(receipt?.status==='PASS' && receipt.projectRef===stagingTarget && receipt.runId===archive.runId
    && receipt.sourceCommit===archive.sourceCommit && Date.parse(receipt.dueAt)===Date.parse(archive.dueAt)
    && receipt.businessPreflight?.status===200 && Object.values(receipt.businessPreflight.counts ?? {}).length>0
    && Object.values(receipt.businessPreflight.counts).every(count=>count===0)
    && exclusive===true && cronDisabled===true && active?.businessCloses===1 && active.payrollRuns===1
    && active.advancedClock===true && active.fxCloses===1 && active.fxStatus==='settled'
    && active.fxJournalLines===archive.fxJournalLines && active.heldFunding===0
    && paused?.state==='paused' && paused.businessCloses===0 && paused.businessClaims===0
    && paused.fxCloses===0 && paused.fxStatus==='pending' && paused.fxClaims===0
    && after?.fixturesArchived===true && after.temporaryVerifierAbsent===true
    && after.temporaryBusinessSecretAbsent===true && after.unreleasedFixtureFunding===0
    && Array.isArray(ticks) && ticks.length===2 && ticks.every(batch=>Array.isArray(batch) && batch.length>=2
      && batch[0].processed===1 && batch.slice(1).every(item=>item.processed===0)
      && batch.every(item=>Number.isFinite(item.time) && item.time>=Date.parse(archive.dueAt))
      && Math.floor(batch[1].time/60000)>Math.floor(batch[0].time/60000)), 'WORKER_RECEIPT_BEHAVIOR_MISMATCH');
}

function scopesFor(success) {
  return [{...retainedArchive,businessCloses:0,payrollRuns:0,fxJournalLines:null},
    ...(success?[{...success,businessCloses:1,payrollRuns:1}]:[])];
}

// Exact synthetic owners, timestamps and isolated worker outcomes must all
// match. SQL never returns raw student data. Fixture UUIDs stay in runner memory.
export function buildArchiveEvidence(success) {
  const scopes=scopesFor(validateSuccessArchive(success));
  const expected=scopes.map(({runId,createdAt,archivedAt,dueAt,businessCloses,payrollRuns,fxJournalLines}) =>
    `('${runId}'::text,'${createdAt}'::timestamptz,'${archivedAt}'::timestamptz,'${dueAt}'::timestamptz,${businessCloses}::int,${payrollRuns}::int,${fxJournalLines ?? 'null'}::int)`).join(',\n ');
  return `with expected(run_id,created_at,archived_at,due_at,active_business_closes,active_payroll_runs,active_journal_lines) as (values
 ${expected}
), known as (
 select expected.run_id,expected.active_business_closes,expected.active_payroll_runs,expected.active_journal_lines,g.id,g.owner_staff_user_id,
   (select count(*) from public.fx_settlement_receipts x where x.game_session_id=g.id) as fx_closes,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='settled') as settled,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='cancelled') as cancelled,
   (select count(*) from public.fx_order_events e where e.game_session_id=g.id and e.order_id=o.id and e.event_type='claimed') as fx_claims,
   (select count(*) from public.business_operating_period_close_receipts b where b.game_session_id=g.id) as business_closes,
   (select count(*) from public.business_operating_period_claims b where b.game_session_id=g.id) as business_claims,
   (select count(*) from public.business_payroll_runs b where b.game_session_id=g.id) as payroll_runs,
   (select count(*) from public.ledger_entries l join public.fx_settlement_receipts x
       on x.game_session_id=l.game_session_id and x.bank_transaction_id=l.bank_transaction_id where x.game_session_id=g.id) as journal_lines
 from expected join public.game_sessions g on g.created_at=expected.created_at and g.updated_at=expected.archived_at
 join public.staff_users s on s.id=g.owner_staff_user_id
 join public.fx_orders o on o.game_session_id=g.id
 where g.status='archived' and g.lifecycle_state='archived' and g.provisioning_status='ready'
   and g.provisioning_pack_id='econovaria.beta-seed-pack.v1' and g.provisioning_pack_version='1.0.0-beta'
   and g.provisioning_pack_sha256=repeat('a',64) and g.provisioning_source_game_session_id=g.id
   and s.display_name='Synthetic Task 04' and s.role='game_admin'
   and s.email='task04-staging-'||s.id::text||'@example.invalid'
   and g.name='task04-staging-'||s.id::text||'-'||g.id::text
   and o.product='standard' and o.idempotency_key='task04-stage-order' and o.settles_at=expected.due_at
   and o.submitted_at between g.created_at and g.created_at+interval '5 seconds'
   and (select count(*) from public.fx_orders x where x.game_session_id=g.id)=1
   and not exists(select 1 from public.bank_account_holds h where h.game_session_id=g.id
     and h.id in(o.payer_hold_id,o.clearing_hold_id,o.reserve_hold_id) and h.status in('active','claimed'))
), exact as (
 select run_id,id,owner_staff_user_id,
  case when (fx_closes,settled,cancelled,fx_claims,business_closes,payroll_runs)=(1,1,0,1,active_business_closes,active_payroll_runs)
    and (active_journal_lines is null or journal_lines=active_journal_lines) then 'settled'
       when (fx_closes,settled,cancelled,fx_claims,business_closes,business_claims,payroll_runs,journal_lines)=(0,0,1,0,0,0,0,0) then 'cancelled' end as terminal
 from known
), pairs as (
 select run_id,count(distinct owner_staff_user_id)::int as owners,jsonb_agg(id order by id) as game_ids,
   jsonb_agg(terminal order by terminal) as outcomes from exact where terminal is not null group by run_id
)
select current_database()='postgres' and not pg_is_in_recovery() as target_ready,
 (select count(*)::int from public.game_sessions) as game_count,
 (select count(*)::int from cron.job where active) as active_cron,
 (select count(*)::int from public.player_sessions where revoked_at is null and expires_at>clock_timestamp()) as live_player_sessions,
 not exists(select 1 from private.runtime_scheduler_tokens where scheduler_name='econovaria-fx-runtime-scheduler-v1') as fx_verifier_absent,
 not exists(select 1 from vault.secrets where name='econovaria-fx-runtime-scheduler-v1') as fx_vault_absent,
 (select count(distinct owner_staff_user_id)::int from exact) as owners,
 (select jsonb_agg(to_jsonb(p) order by p.run_id) from pairs p) as pairs;`;
}

export function assertArchiveEvidence(rows, success) {
  const expected=scopesFor(validateSuccessArchive(success)).map(({runId})=>runId);
  const row=rows?.[0];
  const pairs=row?.pairs;
  requireThat(rows?.length===1 && row?.target_ready===true && row.game_count===2*expected.length
    && row.active_cron===0 && row.live_player_sessions===0 && row.owners===expected.length
    && row.fx_verifier_absent===true && row.fx_vault_absent===true
    && Array.isArray(pairs) && pairs.length===expected.length && pairs.every((pair,index)=>pair?.run_id===expected[index]
      && pair.owners===1 && Array.isArray(pair.game_ids) && pair.game_ids.length===2
      && pair.game_ids.every(id=>typeof id==='string' && uuid.test(id))
      && Array.isArray(pair.outcomes) && pair.outcomes.join(',')==='cancelled,settled'), 'ARCHIVE_EVIDENCE_MISMATCH');
  const ids=pairs.flatMap(({game_ids: ids})=>ids).sort();
  requireThat(new Set(ids).size===ids.length,'ARCHIVE_EVIDENCE_MISMATCH');
  return ids;
}
