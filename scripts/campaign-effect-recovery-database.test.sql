\set ON_ERROR_STOP on
begin;
set local statement_timeout = '25s';
set local lock_timeout = '4s';

insert into public.staff_users (id, supabase_auth_user_id, email, display_name)
select ('69824000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  gen_random_uuid(), 'campaign-retry-proof-' || i || '@example.test', 'Local Campaign retry proof'
from generate_series(1, 2) i;

insert into public.game_sessions
  (id, owner_staff_user_id, name, status, lifecycle_state, provisioning_status, provisioning_pack_id, provisioning_pack_version)
select ('69824100-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '69824000-0000-4000-8000-000000000001', 'Local Campaign retry class ' || i,
  'active', 'active', 'pending', 'frd214-retry-proof', '1'
from generate_series(1, 2) i;

insert into public.campaign_instances
  (id, game_session_id, pack_id, pack_version, definition_id, definition_digest, current_phase, event_sequence)
values ('69824200-0000-4000-8000-000000000001', '69824100-0000-4000-8000-000000000001',
  'frd214-retry-proof', '1', 'campaign.fixture', repeat('b', 64), 'opportunity', 1);

insert into public.campaign_event_executions
  (id, game_session_id, campaign_instance_id, event_key, trigger_key, execution_key, from_phase, to_phase, sequence, actor_type, occurred_at)
values ('69824300-0000-4000-8000-000000000001', '69824100-0000-4000-8000-000000000001',
  '69824200-0000-4000-8000-000000000001', 'campaign.fixture', 'frd214:synthetic', 'frd214:synthetic:1',
  'arrival', 'opportunity', 1, 'system', '2026-12-12T10:00:00.000000Z');

insert into public.campaign_effect_commands
  (public_id, game_session_id, campaign_instance_id, event_execution_id, idempotency_key, effect_kind,
   payload, status, attempt_count, last_error_code, created_at)
select 'cec_' || repeat(marker, 32), '69824100-0000-4000-8000-000000000001',
  '69824200-0000-4000-8000-000000000001', '69824300-0000-4000-8000-000000000001',
  'frd214:synthetic:publish:' || marker, 'publish_news', '{"newsDefinitionId":"news.fixture","audience":"all_players"}',
  'failed', attempts, 'synthetic_unavailable', seeded_at
from (values ('a', 3, '2000-01-01T00:00:00Z'::timestamptz), ('b', 6, '2000-01-03T00:00:00Z'::timestamptz),
             ('c', 8, '2000-01-02T00:00:00Z'::timestamptz)) as fixtures(marker, attempts, seeded_at);

set local role service_role;
do $proof$
declare
  selected_game constant uuid := '69824100-0000-4000-8000-000000000001';
  other_game constant uuid := '69824100-0000-4000-8000-000000000002';
  staff constant uuid := '69824000-0000-4000-8000-000000000001';
  other_staff constant uuid := '69824000-0000-4000-8000-000000000002';
  effect constant text := 'cec_' || repeat('a', 32);
  legacy_effect constant text := 'cec_' || repeat('b', 32);
  stale_effect constant text := 'cec_' || repeat('c', 32);
  reason constant text := 'Verify the original reviewed retry';
  request_key constant text := 'frd214.synthetic.same-retry';
  legacy_key constant text := 'frd214.synthetic.legacy-retry';
  stale_key constant text := 'frd214.synthetic.stale-retry';
  original_time constant timestamptz := '2026-12-12T10:00:11.123456Z';
  later constant timestamptz := '2026-12-12T10:02:22.654321Z';
  receipt record;
  claimed record;
begin
  if exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(selected_game, effect, staff, request_key)) then
    raise exception 'An unsent request had a receipt';
  end if;

  select * into strict receipt from public.recover_campaign_effect_command_v2(
    selected_game, effect, staff, reason, request_key, original_time, 3);
  if receipt.recovery_outcome is distinct from 'recovered' or receipt.command_status is distinct from 'pending'
    or receipt.command_id is distinct from effect or receipt.attempt_count is distinct from 3
    or receipt.recovered_at is distinct from original_time then
    raise exception 'Unexpected initial receipt: %', to_jsonb(receipt);
  end if;

  if exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(other_game, effect, staff, request_key))
    or exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(selected_game, legacy_effect, staff, request_key))
    or exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(selected_game, effect, other_staff, request_key))
    or exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(selected_game, effect, staff, 'frd214.synthetic.unknown'))
  then
    raise exception 'An exact receipt escaped its class, command, actor, or request scope';
  end if;

  begin
    perform public.recover_campaign_effect_command_v2(other_game, effect, staff, reason, request_key, later, 3);
    raise exception 'Unexpected cross-class recovery';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_COMMAND_NOT_FOUND' then raise; end if;
  end;
  begin
    perform public.recover_campaign_effect_command_v2(selected_game, legacy_effect, staff, reason, request_key, later, 6);
    raise exception 'Unexpected different-command replay';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' then raise; end if;
  end;
  begin
    perform public.recover_campaign_effect_command_v2(selected_game, effect, other_staff, reason, request_key, later, 3);
    raise exception 'Unexpected different-actor replay';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' then raise; end if;
  end;
  begin
    perform public.recover_campaign_effect_command_v2(selected_game, effect, staff, 'A different recovery reason', request_key, later, 3);
    raise exception 'Unexpected different-reason replay';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' then raise; end if;
  end;
  begin
    perform public.recover_campaign_effect_command_v2(selected_game, effect, staff, reason, request_key, later, 4);
    raise exception 'Unexpected different-reviewed-attempt replay';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' then raise; end if;
  end;

  select * into strict claimed from public.claim_campaign_effect_commands_v1(1, later);
  if claimed.command_id is distinct from effect or claimed.attempt_count is distinct from 4 then
    raise exception 'The original retry was not claimed as the next worker attempt';
  end if;
  select * into strict receipt from public.read_campaign_effect_recovery_receipt_v1(selected_game, effect, staff, request_key);
  if to_jsonb(receipt) is distinct from jsonb_build_object(
    'command_id', effect, 'command_status', 'processing', 'attempt_count', 4,
    'recovered_at', original_time, 'recovered_attempt_count', 3
  ) then
    raise exception 'The read lost the original recovery receipt: %', to_jsonb(receipt);
  end if;
  select * into strict receipt from public.recover_campaign_effect_command_v2(
    selected_game, effect, staff, reason, request_key, later, 3);
  if receipt.recovery_outcome is distinct from 'replayed' or receipt.command_status is distinct from 'processing'
    or receipt.command_id is distinct from effect or receipt.attempt_count is distinct from 4
    or receipt.recovered_at is distinct from original_time then
    raise exception 'The original request did not replay after the worker advanced: %', to_jsonb(receipt);
  end if;
  if public.complete_campaign_effect_command_v2(
    p_command_public_id => effect, p_expected_attempt_count => 4, p_completed_at => later
  ) is distinct from true then
    raise exception 'Wrong fixture completion';
  end if;
  select * into strict receipt from public.read_campaign_effect_recovery_receipt_v1(selected_game, effect, staff, request_key);
  if receipt.command_status is distinct from 'completed' or receipt.attempt_count is distinct from 4
    or receipt.recovered_at is distinct from original_time or receipt.recovered_attempt_count is distinct from 3 then
    raise exception 'Completion changed the recorded recovery: %', to_jsonb(receipt);
  end if;

  select * into strict claimed from public.claim_campaign_effect_commands_v1(1, later);
  if claimed.command_id is distinct from stale_effect or claimed.attempt_count is distinct from 9
    or public.fail_campaign_effect_command_v2(stale_effect, 'synthetic_retry_failed', 9) is distinct from true then
    raise exception 'The next failed worker generation was not recorded';
  end if;
  begin
    perform public.recover_campaign_effect_command_v2(selected_game, stale_effect, staff, reason, stale_key, later, 8);
    raise exception 'A formerly reviewed attempt requeued the newer failure';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'CAMPAIGN_EFFECT_ATTEMPT_CHANGED' then raise; end if;
  end;
  if exists (select 1 from public.read_campaign_effect_recovery_receipt_v1(selected_game, stale_effect, staff, stale_key))
    or not exists (select 1 from public.campaign_effect_commands
      where public_id = stale_effect and status = 'failed' and attempt_count = 9 and last_error_code = 'synthetic_retry_failed')
  then
    raise exception 'Rejecting the stale attempt changed its effect or produced a receipt';
  end if;

  select * into strict receipt from public.recover_campaign_effect_command_v1(
    selected_game, legacy_effect, staff, reason, legacy_key, original_time);
  if receipt.recovery_outcome is distinct from 'recovered' or receipt.attempt_count is distinct from 6 then
    raise exception 'The six-argument World recovery no longer works';
  end if;
  select * into strict receipt from public.recover_campaign_effect_command_v1(
    selected_game, legacy_effect, staff, reason, legacy_key, later);
  if receipt.recovery_outcome is distinct from 'replayed' or receipt.recovered_at is distinct from original_time then
    raise exception 'The six-argument World recovery did not replay';
  end if;
  select * into strict receipt from public.read_campaign_effect_recovery_receipt_v1(selected_game, legacy_effect, staff, legacy_key);
  if receipt.recovered_attempt_count is not null or receipt.attempt_count is distinct from 6
    or receipt.recovered_at is distinct from original_time then
    raise exception 'The read inferred a reviewed generation for a legacy command: %', to_jsonb(receipt);
  end if;

  if (select count(*) from public.campaign_effect_recovery_audit where game_session_id in (selected_game, other_game)) <> 2
    or not exists (select 1 from public.campaign_effect_recovery_audit as audit
      where audit.game_session_id = selected_game and audit.idempotency_key = request_key
        and audit.occurred_at = original_time and audit.actor_staff_user_id = staff and audit.reviewed_attempt_count = 3
        and audit.reason = 'Verify the original reviewed retry')
  then
    raise exception 'Recovery did not keep exactly one audit entry per accepted request';
  end if;
  raise notice 'Exact v2 receipt, worker advance, stale review, scoped absence, and v1 compatibility passed';
end
$proof$;

reset role;
set local role authenticated;
do $deny$
begin
  begin
    perform public.recover_campaign_effect_command_v2(
      '69824100-0000-4000-8000-000000000001', 'cec_' || repeat('a', 32),
      '69824000-0000-4000-8000-000000000001', 'Verify original retry', 'frd214.synthetic.denied', now(), 4);
    raise exception 'Authenticated DB role could call guarded recovery';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.read_campaign_effect_recovery_receipt_v1(
      '69824100-0000-4000-8000-000000000001', 'cec_' || repeat('a', 32),
      '69824000-0000-4000-8000-000000000001', 'frd214.synthetic.same-retry');
    raise exception 'Authenticated DB role could read the recovery receipt';
  exception when insufficient_privilege then null;
  end;
  raise notice 'Authenticated DB role denied for guarded recovery and exact receipt';
end
$deny$;

rollback;
do $cleanup$
begin
  if exists (select 1 from public.game_sessions
      where id in ('69824100-0000-4000-8000-000000000001', '69824100-0000-4000-8000-000000000002'))
    or exists (select 1 from public.campaign_effect_recovery_audit
      where game_session_id in ('69824100-0000-4000-8000-000000000001', '69824100-0000-4000-8000-000000000002'))
  then raise exception 'Disposable Campaign recovery fixtures remained after rollback'; end if;
end
$cleanup$;
