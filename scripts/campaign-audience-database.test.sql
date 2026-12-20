-- Run after migration replay on an isolated database with no queued work.
begin;

do $test$
declare
  staff_id constant uuid := '7c060000-0000-4000-8000-000000000010';
  good_game constant uuid := '7c060000-0000-4000-8000-000000000011';
  legacy_game constant uuid := '7c060000-0000-4000-8000-000000000012';
  audience_player constant uuid := '7c060000-0000-4000-8000-000000000014';
  foreign_player constant uuid := '7c060000-0000-4000-8000-000000000015';
  fixture_pack constant text := 'campaign.audience-fixture.v1';
  now_at constant timestamptz := statement_timestamp();
  news constant jsonb := '{"newsDefinitionId":"news.arrival.v1","audience":"all_players"}';
  notice constant jsonb := '{"notificationDefinitionId":"notification.arrival.v1","audience":"all_players"}';
  good_program jsonb;
  bad_program jsonb;
  good_digest text;
  bad_digest text;
  good_campaign text;
  legacy_campaign text;
  good_instance uuid;
  execution_id uuid;
  effect_id text;
  checked_audience jsonb;
  seen text[];
  claims integer;
  delivery jsonb;
  claimed record;
begin
  if exists (select from public.campaign_effect_commands where status <> 'completed') or
     exists (select from public.campaign_instances where status = 'active' and scheduled_at <= now_at) then
    raise exception 'Use a fresh disposable database without other due Campaigns or commands';
  end if;
  insert into public.staff_users (id, supabase_auth_user_id, email, display_name)
  values (staff_id, '7c060000-0000-4000-8000-000000000013', 'audiences@example.test', 'Campaign audience fixture');
  insert into public.game_sessions (id, owner_staff_user_id, name, status, lifecycle_state)
  values (good_game, staff_id, 'Supported Campaign', 'active', 'active'),
    (legacy_game, staff_id, 'Historical Campaign', 'active', 'active');

  good_program := jsonb_build_object('eventsByPhase', jsonb_build_object('arrival',
    jsonb_build_object('effects', jsonb_build_array(news || '{"kind":"publish_news"}'::jsonb))),
    'terminalEvents', jsonb_build_object('reconstruction',
    jsonb_build_object('effects', jsonb_build_array(notice || '{"kind":"notify_players"}'::jsonb))));
  good_digest := public.campaign_program_digest_v1(good_program);
  good_program := good_program || jsonb_build_object('definitionDigest', good_digest);

  foreach checked_audience in array array['"affected_locations"'::jsonb, '"affected_players"'::jsonb, 'null'::jsonb] loop
    bad_program := jsonb_set(good_program, '{eventsByPhase,arrival,effects,0,audience}', checked_audience);
    bad_digest := public.campaign_program_digest_v1(bad_program);
    bad_program := bad_program || jsonb_build_object('definitionDigest', bad_digest);
    begin
      insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program)
      values (fixture_pack, '1', 'campaign.bad', bad_digest, bad_program);
      raise exception 'Unsupported progression audience became active';
    exception when raise_exception then
      if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
    end;
  end loop;

  bad_program := good_program #- '{terminalEvents,reconstruction,effects,0,audience}';
  bad_digest := public.campaign_program_digest_v1(bad_program);
  bad_program := bad_program || jsonb_build_object('definitionDigest', bad_digest);
  begin
    insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program)
    values (fixture_pack, '2', 'campaign.old', bad_digest, bad_program);
    raise exception 'Terminal notification activated with no audience';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
  end;

  insert into public.campaign_program_definitions (pack_id, pack_version, definition_id, definition_digest, program, status)
  values (fixture_pack, '1', 'campaign.good', good_digest, good_program, 'active'),
    (fixture_pack, '2', 'campaign.old', bad_digest, bad_program, 'retired');
  select campaign_id into strict good_campaign from public.initialize_campaign_instance_v1(
    good_game, fixture_pack, '1', 'campaign.good', good_digest, now_at - interval '1 hour', now_at
  );
  select id into strict good_instance from public.campaign_instances where public_id = good_campaign;
  begin
    perform public.initialize_campaign_instance_v1(
      legacy_game, fixture_pack, '2', 'campaign.old', bad_digest, now_at - interval '2 hours', now_at
    );
    raise exception 'Unsupported pinned program became active';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
  end;

  -- Create precisely one historical instance from before the activation guard.
  alter table public.campaign_instances disable trigger reject_unsupported_campaign_instance_v1;
  select campaign_id into strict legacy_campaign from public.initialize_campaign_instance_v1(
    legacy_game, fixture_pack, '2', 'campaign.old', bad_digest, now_at - interval '2 hours', now_at
  );
  alter table public.campaign_instances enable trigger reject_unsupported_campaign_instance_v1;
  select array_agg(public_id) into seen from public.list_campaigns_due_with_supported_audience_v1(now_at, 1);
  if seen is distinct from array[good_campaign] then raise exception 'Historical program consumed the bounded scheduler window'; end if;
  if has_function_privilege('authenticated', 'public.list_campaigns_due_with_supported_audience_v1(timestamptz,integer)', 'execute')
    or not has_function_privilege('service_role', 'public.list_campaigns_due_with_supported_audience_v1(timestamptz,integer)', 'execute')
  then raise exception 'Scheduled Campaign read has incorrect privileges'; end if;

  begin
    perform public.execute_campaign_event_atomic_v2(legacy_game, legacy_campaign, 0, 'campaign.old.event', 'audience:old',
      'arrival', 'opportunity', false, '[]', jsonb_build_array(
        jsonb_build_object('effectKind', 'publish_news', 'idempotencyKey', 'audience:old:1', 'payload', news)
      ), now_at + interval '1 day', staff_id, 'Review historical audience configuration.', now_at);
    raise exception 'Historical unsupported program advanced through a supported manual payload';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
  end;

  begin
    perform public.execute_campaign_event_atomic_v2(good_game, good_campaign, 0, 'campaign.good.event', 'audience:mixed',
      'arrival', 'opportunity', false, '[]', jsonb_build_array(
        jsonb_build_object('effectKind', 'publish_news', 'idempotencyKey', 'audience:mixed:1', 'payload', news),
        jsonb_build_object('effectKind', 'notify_players', 'idempotencyKey', 'audience:mixed:2',
          'payload', notice || '{"audience":"affected_locations"}'::jsonb)
      ), now_at + interval '1 day', staff_id, 'Reject unsupported audience before committing.', now_at);
    raise exception 'Mixed Campaign event committed';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
  end;
  if exists (select from public.campaign_event_executions where game_session_id in (good_game, legacy_game))
    or exists (select from public.campaign_effect_commands where game_session_id in (good_game, legacy_game))
    or exists (select from public.campaign_instances where public_id in (good_campaign, legacy_campaign) and revision <> 0)
  then raise exception 'Rejected Campaign changed revision or persisted work'; end if;

  perform public.execute_campaign_event_atomic_v2(good_game, good_campaign, 0, 'campaign.good.event', 'audience:supported',
    'arrival', 'opportunity', false, '[]', jsonb_build_array(
      jsonb_build_object('effectKind', 'publish_news', 'idempotencyKey', 'audience:supported:1', 'payload', news),
      jsonb_build_object('effectKind', 'notify_players', 'idempotencyKey', 'audience:supported:2', 'payload', notice)
    ), now_at + interval '1 day', staff_id, 'Publish to all players of the scoped game.', now_at);
  select id into strict execution_id from public.campaign_event_executions where game_session_id = good_game;

  alter table public.campaign_effect_commands disable trigger reject_unsupported_campaign_enqueue_audience_v1;
  insert into public.campaign_effect_commands(
    game_session_id, campaign_instance_id, event_execution_id, idempotency_key, effect_kind, payload,
    status, attempt_count, claimed_at, completed_at, created_at
  ) values
    (good_game, good_instance, execution_id, 'audience:pending', 'publish_news', news || '{"audience":"affected_locations"}', 'pending', 0, null, null, now_at - interval '4 hours'),
    (good_game, good_instance, execution_id, 'audience:expired', 'notify_players', notice || '{"audience":"affected_locations"}', 'processing', 25, now_at - interval '6 minutes', null, now_at - interval '3 hours'),
    (good_game, good_instance, execution_id, 'audience:leased', 'notify_players', notice || '{"audience":"affected_players"}', 'processing', 1, now_at, null, now_at - interval '2 hours'),
    (good_game, good_instance, execution_id, 'audience:completed', 'publish_news', news || '{"audience":"affected_players"}', 'completed', 2, now_at - interval '1 hour', now_at, now_at - interval '1 hour');
  alter table public.campaign_effect_commands enable trigger reject_unsupported_campaign_enqueue_audience_v1;

  select count(*) into claims from public.claim_campaign_effect_commands_v1(1, now_at);
  if claims <> 0
    or (select count(*) from public.campaign_effect_commands where game_session_id = good_game
      and last_error_code = 'campaign_effect_audience_unsupported') <> 1
  then raise exception 'One-row claim did not bound terminal audience disposition'; end if;

  select array_agg(effect_kind order by effect_kind) into seen from public.claim_campaign_effect_commands_v1(3, now_at);
  if seen is distinct from array['notify_players', 'publish_news'] then
    raise exception 'Supported audiences were not claimable after one terminal disposition';
  end if;

  insert into public.players (id, game_session_id, display_name, status, country_id)
  select fixture.id, fixture.game_id, fixture.label, 'active', country.id
  from (values (audience_player, good_game, 'Scoped player'), (foreign_player, legacy_game, 'Foreign player'))
    as fixture(id, game_id, label)
  cross join public.country_profiles as country
  where country.status = 'active' and country.country_code = 'NORTHREACH';

  select * into strict claimed from public.campaign_effect_commands
  where game_session_id = good_game and idempotency_key = 'audience:supported:2' and status = 'processing';
  delivery := public.publish_campaign_notification_v1(claimed.game_session_id, claimed.idempotency_key,
    'Audience Notification', 'Synthetic notification for the supported audience.', 'normal', 'inbox', 'campaign', now_at);
  if delivery->>'insertedDeliveries' is distinct from '1' then raise exception 'Supported notification did not deliver once'; end if;
  delivery := public.publish_campaign_notification_v1(claimed.game_session_id, claimed.idempotency_key,
    'Audience Notification', 'Synthetic notification for the supported audience.', 'normal', 'inbox', 'campaign', now_at);
  if delivery->>'outcome' is distinct from 'replayed' or not public.complete_campaign_effect_command_v2(claimed.public_id, now_at, 1) then
    raise exception 'Supported Campaign delivery did not replay and complete';
  end if;
  if (select array_agg(d.player_id) from public.notification_deliveries as d join public.notifications as n on n.id = d.notification_id
    where n.source_type = 'campaign' and n.source_id = 'audience:supported:2') is distinct from array[audience_player]
  then raise exception 'Campaign delivery crossed game scope or duplicated an outcome'; end if;

  if exists (select from public.claim_campaign_effect_commands_v1(10, now_at)) then
    raise exception 'Unsupported audience was reclaimed or unrelated work was present';
  end if;
  select public_id into strict effect_id from public.campaign_effect_commands
  where game_session_id = good_game and idempotency_key = 'audience:pending';
  begin
    perform public.recover_campaign_effect_command_v1(good_game, effect_id, staff_id,
      'Reject recovery for this historical audience.', 'audience:recovery', now_at);
    raise exception 'Unsupported audience recovered';
  exception when raise_exception then
    if sqlerrm <> 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' then raise; end if;
  end;
  if (select count(*) from public.campaign_effect_commands where game_session_id = good_game
      and status = 'failed' and last_error_code = 'campaign_effect_audience_unsupported') <> 2
    or (select attempt_count from public.campaign_effect_commands where public_id = effect_id) <> 0
    or (select attempt_count from public.campaign_effect_commands where idempotency_key = 'audience:expired') <> 25
    or (select status from public.campaign_effect_commands where idempotency_key = 'audience:leased') <> 'processing'
    or (select status from public.campaign_effect_commands where idempotency_key = 'audience:completed') <> 'completed'
    or exists (select from public.campaign_effect_recovery_audit where game_session_id = good_game)
  then raise exception 'Historical lease, attempt, completion, or recovery history changed incorrectly'; end if;
end;
$test$;

rollback;
select 'CAMPAIGN_AUDIENCE_DATABASE_PASSED';
