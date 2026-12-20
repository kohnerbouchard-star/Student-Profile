-- Run after migration replay on an isolated disposable database. The global
-- claim function must have no unrelated work to take while this test runs.
begin;

do $campaign_support$
declare
  fixture_game constant uuid := '7c050000-0000-4000-8000-000000000010';
  fixture_staff constant uuid := '7c050000-0000-4000-8000-000000000011';
  fixture_pack constant text := 'campaign.support-fixture.v1';
  fixture_now constant timestamptz := statement_timestamp();
  supported constant text[] := array['publish_news','notify_players','apply_market_shock','set_store_scarcity','set_route_state'];
  unsupported constant text[] := array['publish_cutscene','create_contract','apply_player_impact'];
  program jsonb;
  program_digest text;
  supported_commands jsonb;
  effect_kind text;
  campaign_key text;
  fixture_campaign uuid;
  fixture_execution uuid;
  retry_target text;
  legacy_target text;
  claimed_kinds text[];
  returned_claims integer;
begin
  if exists (select from public.campaign_effect_commands where status <> 'completed') then
    raise exception 'Use a fresh disposable database with no unrelated claimable Campaign commands';
  end if;
  insert into public.staff_users (id, supabase_auth_user_id, email, display_name) values (
    fixture_staff, '7c050000-0000-4000-8000-000000000012', 'campaign-support@example.test', 'Campaign Support Fixture'
  );
  insert into public.game_sessions (id, owner_staff_user_id, name, status, lifecycle_state)
  values (fixture_game, fixture_staff, 'Campaign Support Fixture', 'active', 'active');

  foreach effect_kind in array unsupported loop
    begin
      insert into public.campaign_effect_definitions (pack_id, pack_version, definition_id, effect_kind, payload)
      values (fixture_pack, '1', effect_kind, effect_kind, '{}');
      raise exception 'Unsupported effect definition became active';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
    end;

    program := jsonb_build_object('terminalEvents', jsonb_build_object('reconstruction',
      jsonb_build_object('effects', jsonb_build_array(jsonb_build_object('kind', effect_kind)))));
    program_digest := public.campaign_program_digest_v1(program);
    program := jsonb_set(program, '{definitionDigest}', to_jsonb(program_digest));
    begin
      insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program)
      values (fixture_pack, '1', effect_kind, program_digest, program);
      raise exception 'Unsupported Campaign program became active';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
    end;

    insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program, status)
    values (fixture_pack, '1', effect_kind, program_digest, program, 'retired');
    begin
      perform public.initialize_campaign_instance_v1(fixture_game, fixture_pack, '1', effect_kind, program_digest, fixture_now, fixture_now);
      raise exception 'Unsupported pinned Campaign became active';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
    end;
  end loop;

  program := jsonb_build_object('eventsByPhase', jsonb_build_object('arrival', jsonb_build_object('effects', (
    select jsonb_agg(
      case when kind in ('publish_news', 'notify_players') then jsonb_build_object('kind', kind, 'audience', 'all_players')
      else jsonb_build_object('kind', kind) end
    ) from unnest(supported) as allowed(kind)
  ))));
  program_digest := public.campaign_program_digest_v1(program);
  program := jsonb_set(program, '{definitionDigest}', to_jsonb(program_digest));
  insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program)
  values (fixture_pack, '1', 'campaign.support.v1', program_digest, program);
  select campaign_id into strict campaign_key from public.initialize_campaign_instance_v1(
    fixture_game, fixture_pack, '1', 'campaign.support.v1', program_digest, fixture_now, fixture_now
  );
  select id into strict fixture_campaign from public.campaign_instances where public_id = campaign_key;

  foreach effect_kind in array unsupported loop
    begin
      perform public.execute_campaign_event_atomic_v2(
        fixture_game, campaign_key, 0, 'campaign.support.bad.v1', 'fixture:bad', 'arrival', 'opportunity', false, '[]',
        jsonb_build_array(
          jsonb_build_object('effectKind','publish_news','idempotencyKey','fixture:first','payload','{"newsDefinitionId":"news.arrival.v1","audience":"all_players"}'::jsonb),
          jsonb_build_object('effectKind',effect_kind,'idempotencyKey','fixture:bad','payload','{}'::jsonb)
        ), fixture_now + interval '1 day', fixture_staff, 'Reviewed unsupported Campaign fixture.', fixture_now
      );
      raise exception 'Unsupported mixed event falsely reported success';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
    end;
  end loop;

  if exists (select from public.campaign_event_executions where game_session_id = fixture_game)
    or exists (select from public.campaign_effect_commands where game_session_id = fixture_game)
    or (select revision from public.campaign_instances where id = fixture_campaign) <> 0
  then raise exception 'Rejected event left Campaign phase or outbox evidence'; end if;

  select jsonb_agg(jsonb_build_object('effectKind', kind, 'idempotencyKey', 'fixture:good:' || kind, 'payload',
    case kind
      when 'publish_news' then '{"newsDefinitionId":"news.arrival.v1","audience":"all_players"}'::jsonb
      when 'notify_players' then '{"notificationDefinitionId":"notification.arrival.v1","audience":"all_players"}'::jsonb
      else '{}'::jsonb
    end))
  into supported_commands from unnest(supported) as allowed(kind);
  perform public.execute_campaign_event_atomic_v2(
    fixture_game, campaign_key, 0, 'campaign.support.good.v1', 'fixture:good', 'arrival', 'opportunity', false, '[]',
    supported_commands, fixture_now + interval '1 day', fixture_staff, 'Reviewed supported Campaign fixture.', fixture_now
  );
  select id into strict fixture_execution from public.campaign_event_executions where game_session_id = fixture_game;

  -- Re-create legacy queued data from before the enqueue guard. The trigger
  -- is enabled for every command and recovery call under test.
  alter table public.campaign_effect_commands disable trigger reject_unsupported_campaign_enqueue_v1;
  insert into public.campaign_effect_commands (
    game_session_id, campaign_instance_id, event_execution_id, idempotency_key, effect_kind, payload,
    status, attempt_count, claimed_at, completed_at, created_at
  ) values
    (fixture_game, fixture_campaign, fixture_execution, 'legacy:pending', 'create_contract', '{}', 'pending', 0, null, null, fixture_now - interval '5 hours'),
    (fixture_game, fixture_campaign, fixture_execution, 'legacy:failed', 'publish_cutscene', '{}', 'failed', 3, null, null, fixture_now - interval '4 hours'),
    (fixture_game, fixture_campaign, fixture_execution, 'legacy:expired', 'apply_player_impact', '{}', 'processing', 25, fixture_now - interval '6 minutes', null, fixture_now - interval '3 hours'),
    (fixture_game, fixture_campaign, fixture_execution, 'legacy:leased', 'publish_cutscene', '{}', 'processing', 1, fixture_now, null, fixture_now - interval '2 hours'),
    (fixture_game, fixture_campaign, fixture_execution, 'legacy:completed', 'create_contract', '{}', 'completed', 2, fixture_now - interval '1 hour', fixture_now, fixture_now - interval '1 hour');
  alter table public.campaign_effect_commands enable trigger reject_unsupported_campaign_enqueue_v1;

  select count(*) into returned_claims from public.claim_campaign_effect_commands_v1(1, fixture_now);
  if returned_claims <> 0
    or (select count(*) from public.campaign_effect_commands where game_session_id = fixture_game
      and last_error_code = 'campaign_effect_unsupported') <> 1
  then raise exception 'The one-row batch did not bound the legacy disposition'; end if;
  select count(*) into returned_claims from public.claim_campaign_effect_commands_v1(2, fixture_now);
  if returned_claims <> 0
    or (select count(*) from public.campaign_effect_commands where game_session_id = fixture_game
      and status = 'failed' and last_error_code = 'campaign_effect_unsupported') <> 3
  then raise exception 'Legacy failed and expired effects were not terminally disposed'; end if;

  select array_agg(claimed.effect_kind order by claimed.effect_kind), min(claimed.command_id)
  into claimed_kinds, retry_target from public.claim_campaign_effect_commands_v1(5, fixture_now) as claimed;
  if claimed_kinds is distinct from (select array_agg(kind order by kind) from unnest(supported) as allowed(kind))
    or exists (select from public.claim_campaign_effect_commands_v1(100, fixture_now))
  then raise exception 'Supported effects or an unsupported follow-up claim did not behave as expected'; end if;

  if not public.fail_campaign_effect_command_v2(retry_target, 'temporary_fixture_failure', 1) then
    raise exception 'Could not record a supported command failure';
  end if;
  if (select attempt_count from public.claim_campaign_effect_commands_v1(1, fixture_now)) is distinct from 2
  then raise exception 'A supported retry lost its normal claim progression'; end if;

  select public_id into strict legacy_target from public.campaign_effect_commands
  where game_session_id = fixture_game and idempotency_key = 'legacy:pending';
  begin
    perform public.recover_campaign_effect_command_v1(fixture_game, legacy_target, fixture_staff,
      'Reviewed legacy Campaign Contract fixture.', 'fixture:recover-legacy', fixture_now);
    raise exception 'Recovered an unsupported effect';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:create_contract' then raise; end if;
  end;

  if exists (select from public.campaign_effect_recovery_audit where game_session_id = fixture_game)
    or (select attempt_count from public.campaign_effect_commands where public_id = legacy_target) <> 0
    or (select attempt_count from public.campaign_effect_commands where game_session_id = fixture_game and idempotency_key = 'legacy:expired') <> 25
    or (select status from public.campaign_effect_commands where game_session_id = fixture_game and idempotency_key = 'legacy:leased') <> 'processing'
    or (select status from public.campaign_effect_commands where game_session_id = fixture_game and idempotency_key = 'legacy:completed') <> 'completed'
  then raise exception 'Legacy disposition changed historical completion, lease ownership, or attempts'; end if;
end;
$campaign_support$;

rollback;
select 'CAMPAIGN_EFFECT_SUPPORT_DATABASE_PASSED';
