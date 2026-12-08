-- AUDIT-20261208-05, Campaign PR #1107.
-- Run this body within the protected clean-staging transaction. The controller
-- must bind the authenticated transport before setting econovaria.staging_project.
-- The fixture rolls back within the function, even in a parent migration transaction.
create temporary table task05_campaign_scope (placeholder boolean) on commit drop;

create function pg_temp.task05_campaign_proof()
returns jsonb
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $proof$
declare
  fixture_game constant uuid := gen_random_uuid();
  fixture_staff constant uuid := gen_random_uuid();
  fixture_player constant uuid := gen_random_uuid();
  fixture_pack constant text := 'task05.staging.campaign.' || replace(gen_random_uuid()::text, '-', '');
  fixture_now constant timestamptz := clock_timestamp();
  supported constant text[] := array['publish_news','notify_players','apply_market_shock','set_store_scarcity','set_route_state'];
  unsupported constant text[] := array['publish_cutscene','create_contract','apply_player_impact'];
  notify_key constant text := 'task05:notify_players';
  claim_function constant text := 'public.claim_campaign_effect_commands_v1(integer,timestamptz)';
  ack_function constant text := 'public.complete_campaign_effect_command_v2(text,timestamptz,integer)';
  publisher_function constant text := 'public.publish_campaign_notification_v1(uuid,text,text,text,text,text,text,timestamptz)';
  program jsonb;
  program_digest text;
  supported_commands jsonb;
  effect_kind text;
  campaign_key text;
  fixture_campaign uuid;
  fixture_execution uuid;
  legacy_key text;
  claimed_kinds text[];
  notify_command text;
  notify_definition text;
  notify_payload jsonb;
  claimed_count integer;
  first_delivery jsonb;
  repeat_delivery jsonb;
  original_ack jsonb;
  original_notification jsonb;
  original_delivery jsonb;
  result jsonb;
begin
  if current_setting('econovaria.staging_project', true) is distinct from 'hyagywlfurjjscsfxhkr'
    or current_user <> 'postgres' or not pg_has_role(current_user, 'service_role', 'SET')
  then raise exception 'TASK05_CLEAN_STAGING_REQUIRED'; end if;
  if not exists (
    select from supabase_migrations.schema_migrations
    where version='20261208005701' and name='reject_unsupported_campaign_effects_v1'
      and cardinality(statements)=1
      and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='764dbc62348d18c5ccbbb59a53842e039786ee7c5696b086382f648762bcf444'
  ) then raise exception 'TASK05_EXACT_CAMPAIGN_MIGRATION_REQUIRED'; end if;
  if exists (select from unnest(array[claim_function,ack_function,publisher_function]) f
      where has_function_privilege('anon', f, 'EXECUTE')
        or has_function_privilege('authenticated', f, 'EXECUTE')
        or not has_function_privilege('service_role', f, 'EXECUTE'))
    or not exists (select from pg_trigger where tgrelid='public.campaign_effect_commands'::regclass
      and tgname='reject_unsupported_campaign_enqueue_v1' and tgenabled='O')
  then raise exception 'TASK05_CAMPAIGN_AUTHORITY_INVALID'; end if;

  lock table public.game_sessions in share row exclusive mode;
  lock table public.campaign_effect_commands in share row exclusive mode;
  if exists (select from public.game_sessions)
    or exists (select from public.campaign_effect_commands)
    or exists (select from public.player_sessions where revoked_at is null and expires_at > clock_timestamp())
    or exists (select from cron.job where active)
  then raise exception 'TASK05_SYNTHETIC_FIXTURE_FENCE_FAILED'; end if;

  begin
    insert into public.staff_users(id, supabase_auth_user_id, email, display_name, status, role)
    values (fixture_staff, gen_random_uuid(), fixture_pack || '@example.invalid', 'Synthetic Task 05', 'active', 'game_admin');
    insert into public.game_sessions(id, owner_staff_user_id, name, status, lifecycle_state, provisioning_status)
    values (fixture_game, fixture_staff, 'Synthetic Task 05 Campaign', 'active', 'active', 'pending');
    insert into public.players(id, game_session_id, display_name, status, country_id)
    select fixture_player, fixture_game, 'Synthetic Task 05 Player', 'active', id
    from public.country_profiles where status='active' and country_code='NORTHREACH';
    if not found then raise exception 'TASK05_FIXTURE_PLAYER_MISSING'; end if;

    foreach effect_kind in array unsupported loop
      begin
        insert into public.campaign_effect_definitions(pack_id, pack_version, definition_id, effect_kind, payload)
        values (fixture_pack, '1', effect_kind, effect_kind, '{}');
        raise exception 'TASK05_UNSUPPORTED_EFFECT_DEFINITION_ACCEPTED';
      exception when raise_exception then
        if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
      end;
      program := jsonb_build_object('terminalEvents', jsonb_build_object('reconstruction',
        jsonb_build_object('effects', jsonb_build_array(jsonb_build_object('kind', effect_kind)))));
      program_digest := public.campaign_program_digest_v1(program);
      program := jsonb_set(program, '{definitionDigest}', to_jsonb(program_digest));
      begin
        insert into public.campaign_program_definitions(pack_id, pack_version, definition_id, definition_digest, program)
        values (fixture_pack, '1', effect_kind, program_digest, program);
        raise exception 'TASK05_UNSUPPORTED_ACTIVE_PROGRAM_ACCEPTED';
      exception when raise_exception then
        if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
      end;
      insert into public.campaign_program_definitions(pack_id, pack_version, definition_id, definition_digest, program, status)
      values (fixture_pack, '1', effect_kind, program_digest, program, 'retired');
      begin
        perform public.initialize_campaign_instance_v1(fixture_game, fixture_pack, '1', effect_kind, program_digest, fixture_now, fixture_now);
        raise exception 'TASK05_UNSUPPORTED_PINNED_PROGRAM_ACCEPTED';
      exception when raise_exception then
        if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
      end;
    end loop;

    program := jsonb_build_object('eventsByPhase', jsonb_build_object('arrival', jsonb_build_object('effects',
      (select jsonb_agg(jsonb_build_object('kind', kind)) from unnest(supported) as allowed(kind)))));
    program_digest := public.campaign_program_digest_v1(program);
    program := jsonb_set(program, '{definitionDigest}', to_jsonb(program_digest));
    insert into public.campaign_program_definitions(pack_id, pack_version, definition_id, definition_digest, program)
    values (fixture_pack, '1', 'task05.supported', program_digest, program);
    select campaign_id into strict campaign_key from public.initialize_campaign_instance_v1(
      fixture_game, fixture_pack, '1', 'task05.supported', program_digest, fixture_now, fixture_now);
    select id into strict fixture_campaign from public.campaign_instances where game_session_id=fixture_game and public_id=campaign_key;

    foreach effect_kind in array unsupported loop
      begin
        perform public.execute_campaign_event_atomic_v2(fixture_game, campaign_key, 0,
          'task05.mixed', 'task05:mixed', 'arrival', 'opportunity', false, '[]',
          jsonb_build_array(
            jsonb_build_object('effectKind','notify_players','idempotencyKey','task05:first','payload','{}'::jsonb),
            jsonb_build_object('effectKind',effect_kind,'idempotencyKey','task05:unsupported','payload','{}'::jsonb)),
          fixture_now + interval '1 day', fixture_staff, 'Synthetic mixed Campaign fixture.', fixture_now);
        raise exception 'TASK05_MIXED_EVENT_ACCEPTED';
      exception when raise_exception then
        if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:' || effect_kind then raise; end if;
      end;
    end loop;
    if exists (select from public.campaign_event_executions where game_session_id=fixture_game)
      or exists (select from public.campaign_effect_commands where game_session_id=fixture_game)
      or (select revision from public.campaign_instances where id=fixture_campaign) <> 0
    then raise exception 'TASK05_MIXED_EVENT_LEFT_EVIDENCE'; end if;

    insert into public.campaign_effect_definitions(pack_id, pack_version, definition_id, effect_kind, payload)
    values (fixture_pack, '1', 'task05.notice', 'notify_players', jsonb_build_object(
      'title','Synthetic Campaign Notice','summary','Synthetic Campaign delivery validation.',
      'priority','normal','displayMode','inbox','notificationType','campaign'));
    select jsonb_agg(jsonb_build_object('effectKind', kind, 'idempotencyKey', 'task05:' || kind,
      'payload', case when kind='notify_players' then
        jsonb_build_object('kind',kind,'notificationDefinitionId','task05.notice','audience','all_players')
      else '{}'::jsonb end))
    into supported_commands from unnest(supported) as allowed(kind);
    perform public.execute_campaign_event_atomic_v2(fixture_game, campaign_key, 0,
      'task05.supported', 'task05:supported', 'arrival', 'opportunity', false, '[]',
      supported_commands, fixture_now + interval '1 day', fixture_staff, 'Synthetic supported Campaign fixture.', fixture_now);
    select id into strict fixture_execution from public.campaign_event_executions where game_session_id=fixture_game;

    -- Non-pending legacy states can be modeled without disabling the enqueue trigger.
    insert into public.campaign_effect_commands(
      game_session_id, campaign_instance_id, event_execution_id, idempotency_key, effect_kind, payload,
      status, attempt_count, claimed_at, completed_at, created_at
    ) values
      (fixture_game,fixture_campaign,fixture_execution,'legacy:failed','publish_cutscene','{}','failed',3,null,null,fixture_now-interval '4 hours'),
      (fixture_game,fixture_campaign,fixture_execution,'legacy:expired','apply_player_impact','{}','processing',25,fixture_now-interval '6 minutes',null,fixture_now-interval '3 hours'),
      (fixture_game,fixture_campaign,fixture_execution,'legacy:leased','publish_cutscene','{}','processing',1,fixture_now,null,fixture_now-interval '2 hours'),
      (fixture_game,fixture_campaign,fixture_execution,'legacy:completed','create_contract','{}','completed',2,fixture_now-interval '1 hour',fixture_now,fixture_now-interval '1 hour');

    set local role service_role;
    select count(*) into claimed_count from public.claim_campaign_effect_commands_v1(1, fixture_now);
    if claimed_count <> 0 or (select count(*) from public.campaign_effect_commands
        where game_session_id=fixture_game and last_error_code='campaign_effect_unsupported') <> 1
    then raise exception 'TASK05_LEGACY_BOUND_INVALID'; end if;
    select count(*) into claimed_count from public.claim_campaign_effect_commands_v1(1, fixture_now);
    if claimed_count <> 0 or (select count(*) from public.campaign_effect_commands
        where game_session_id=fixture_game and status='failed' and last_error_code='campaign_effect_unsupported'
          and claimed_at is null and ((idempotency_key='legacy:failed' and attempt_count=3)
            or (idempotency_key='legacy:expired' and attempt_count=25))) <> 2
    then raise exception 'TASK05_LEGACY_DISPOSITION_INVALID'; end if;
    select count(*), array_agg(c.effect_kind order by c.effect_kind),
      min(c.command_id) filter (where c.idempotency_key=notify_key),
      min(c.payload->>'notificationDefinitionId') filter (where c.idempotency_key=notify_key)
    into claimed_count, claimed_kinds, notify_command, notify_definition
    from public.claim_campaign_effect_commands_v1(5, fixture_now) c;
    if claimed_count <> 5 or claimed_kinds is distinct from (select array_agg(kind order by kind) from unnest(supported) as a(kind))
      or notify_command is null or exists (select from public.claim_campaign_effect_commands_v1(100, fixture_now))
    then raise exception 'TASK05_SUPPORTED_CLAIM_OR_TERMINAL_REPLAY_INVALID'; end if;
    if not public.fail_campaign_effect_command_v2(notify_command, 'task05_retry', 1)
      or (select attempt_count from public.claim_campaign_effect_commands_v1(1, fixture_now) where command_id=notify_command) is distinct from 2
      or public.complete_campaign_effect_command_v2(notify_command, fixture_now, 1)
    then raise exception 'TASK05_SUPPORTED_RETRY_GENERATION_INVALID'; end if;

    select public_id into strict legacy_key from public.campaign_effect_commands
    where game_session_id=fixture_game and idempotency_key='legacy:failed';
    begin
      perform public.recover_campaign_effect_command_v1(fixture_game, legacy_key, fixture_staff,
        'Synthetic terminal Campaign fixture.', 'task05:legacy-recover', fixture_now);
      raise exception 'TASK05_UNSUPPORTED_RETRY_ACCEPTED';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_UNSUPPORTED:publish_cutscene' then raise; end if;
    end;

    select definition.payload into strict notify_payload from public.campaign_effect_definitions definition
    where definition.pack_id=fixture_pack and definition.pack_version='1' and definition.definition_id=notify_definition
      and definition.effect_kind='notify_players' and definition.status='active';
    first_delivery := public.publish_campaign_notification_v1(fixture_game, notify_key,
      notify_payload->>'title', notify_payload->>'summary', notify_payload->>'priority',
      notify_payload->>'displayMode', notify_payload->>'notificationType', fixture_now);
    if first_delivery->>'outcome' is distinct from 'applied'
      or first_delivery->>'insertedDeliveries' is distinct from '1'
      or not public.complete_campaign_effect_command_v2(notify_command, fixture_now, 2)
    then raise exception 'TASK05_SUPPORTED_NOTIFICATION_NOT_APPLIED'; end if;
    select to_jsonb(c) into strict original_ack from public.campaign_effect_commands c
    where c.game_session_id=fixture_game and c.public_id=notify_command
      and c.status='completed' and c.attempt_count=2 and c.completed_at=fixture_now;
    select to_jsonb(n), to_jsonb(d) into strict original_notification, original_delivery
    from public.notifications n join public.notification_deliveries d on d.notification_id=n.id and d.game_session_id=n.game_session_id
    where n.game_session_id=fixture_game and n.source_type='campaign' and n.source_id=notify_key and d.player_id=fixture_player;
    repeat_delivery := public.publish_campaign_notification_v1(fixture_game, notify_key,
      notify_payload->>'title', notify_payload->>'summary', notify_payload->>'priority',
      notify_payload->>'displayMode', notify_payload->>'notificationType', fixture_now);
    if repeat_delivery->>'outcome' is distinct from 'replayed'
      or repeat_delivery->>'insertedDeliveries' is distinct from '0'
      or first_delivery->>'notificationId' is distinct from repeat_delivery->>'notificationId'
      or not public.complete_campaign_effect_command_v2(notify_command, fixture_now + interval '1 second', 2)
    then raise exception 'TASK05_SUPPORTED_NOTIFICATION_REPLAY_INVALID'; end if;
    if (select to_jsonb(c) from public.campaign_effect_commands c where c.game_session_id=fixture_game and c.public_id=notify_command) is distinct from original_ack
      or (select to_jsonb(n) from public.notifications n where n.game_session_id=fixture_game) is distinct from original_notification
      or (select to_jsonb(d) from public.notification_deliveries d where d.game_session_id=fixture_game) is distinct from original_delivery
      or exists (select from public.campaign_effect_recovery_audit where game_session_id=fixture_game)
      or not exists (select from public.campaign_effect_commands where game_session_id=fixture_game
        and idempotency_key='legacy:leased' and status='processing' and attempt_count=1 and claimed_at=fixture_now)
      or not exists (select from public.campaign_effect_commands where game_session_id=fixture_game
        and idempotency_key='legacy:completed' and status='completed' and attempt_count=2 and completed_at=fixture_now)
    then raise exception 'TASK05_RECEIPT_OR_LEGACY_HISTORY_CHANGED'; end if;
    reset role;

    result := jsonb_build_object(
      'case','task05-staging-campaign','sourceCommit','67a3d5873180e54e278a857f9818b1bbf48e8918',
      'stagingTarget','hyagywlfurjjscsfxhkr','unsupportedKinds',3,'mixedOutboxRows',0,
      'unsupportedTerminalRows',2,'supportedClaimKinds',claimed_kinds,'notificationRows',1,
      'notificationDeliveries',1,'notificationReplays',1,'duplicateDeliveries',0,'ackGeneration',2,
      'immutableOnReplay',true,'preservedLegacyLeaseAndCompletion',true);
    raise sqlstate 'ZX501';
  exception when sqlstate 'ZX501' then
    if result is null then raise; end if;
  end;

  if current_user <> 'postgres'
    or exists (select from public.game_sessions where id=fixture_game)
    or exists (select from public.staff_users where id=fixture_staff)
    or exists (select from public.players where id=fixture_player)
    or exists (select from public.campaign_program_definitions where pack_id=fixture_pack)
    or exists (select from public.campaign_effect_definitions where pack_id=fixture_pack)
    or exists (select from public.campaign_effect_commands where game_session_id=fixture_game)
    or exists (select from public.notifications where game_session_id=fixture_game)
    or exists (select from public.notification_deliveries where game_session_id=fixture_game)
  then raise exception 'TASK05_SYNTHETIC_ROLLBACK_FAILED'; end if;
  return result || jsonb_build_object('fixtureRolledBack', true);
end;
$proof$;

select pg_temp.task05_campaign_proof() as task05_campaign_receipt;
