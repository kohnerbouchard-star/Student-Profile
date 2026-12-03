-- Included only inside the canonical FX acceptance transaction, which rolls back.
create temporary table fx_temporal_story_event(event_id uuid primary key) on commit drop;
with story as (
  insert into public.storylines(key, title, description, is_active)
  values ('fx_temporal_' || gen_random_uuid()::text, 'FX cutover fixture', 'Disposable qualification', true)
  returning id
), event as (
  insert into public.storyline_events(storyline_id, event_key, title, description, act, sequence,
                                     trigger_type, scheduled_offset_seconds, priority, is_active)
  select id, 'mixed_fx', 'Mixed FX fixture', 'Disposable qualification', 1, 1,
         'elapsed_time', 0, 'normal', true from story
  returning id
)
insert into fx_temporal_story_event select id from event;

create function pg_temp.check_story_fx_readiness(p_game uuid, p_ready boolean)
returns void language plpgsql as $check$
declare
  event_id uuid := (select e.event_id from pg_temp.fx_temporal_story_event e);
  effective_at timestamptz := clock_timestamp();
  plan constant jsonb := '{"effects":[{"effect":{"type":"character_message"}},{"effect":{"type":"currency_volatility","payload":{"adjustmentsBasisPoints":{"VAL":10}}}}]}';
  first_probe record;
  next_probe record;
begin
  select * into strict first_probe from public.claim_story_event_execution_with_fx_gate_v1(
    p_game, event_id, effective_at, 1, plan, 120);
  select * into strict next_probe from public.claim_story_event_execution_with_fx_gate_v1(
    p_game, event_id, effective_at, 2, plan, 120);
  if p_ready then
    perform pg_temp.fx_assert_v1(
      first_probe.claim_outcome = 'acquired' and first_probe.lease_token is not null
      and first_probe.execution_plan = plan and first_probe.attempt_count = 1
      and next_probe.claim_outcome = 'busy' and next_probe.claim_id = first_probe.claim_id
      and next_probe.attempt_count = 1,
      'verified FX cutover admits exactly one Story lease');
  else
    perform pg_temp.fx_assert_v1(
      first_probe.claim_outcome = 'fx_not_ready' and next_probe.claim_outcome = 'fx_not_ready'
      and first_probe.lease_token is null and next_probe.lease_token is null
      and first_probe.attempt_count = 0 and next_probe.attempt_count = 0
      and not exists (select from public.story_event_execution_claims c
                      where c.game_session_id = p_game and c.storyline_event_id = event_id)
      and not exists (select from public.story_event_resolutions r
                      where r.game_session_id = p_game and r.storyline_event_id = event_id),
      'missing input prevents each mixed Story claim before effects or retry increments');
  end if;
end;
$check$;
