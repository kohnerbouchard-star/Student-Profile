begin;

create index player_story_decisions_chronicle_idx
  on public.player_story_decisions (
    game_session_id, player_id, decided_at desc, decision_key desc, version desc
  );

create function public.read_story_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_limit integer,
  p_before_decided_at timestamptz,
  p_before_decision_key text,
  p_before_version integer
)
returns table (
  decision_key text,
  contract_key text,
  option_key text,
  version integer,
  decided_at text,
  rationale text,
  reviewed_presentation jsonb,
  progress_status text,
  review_feedback text,
  reward_issued_at text,
  trust_adjustment_recorded boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_player_id is null
      or p_limit is null or p_limit not between 1 and 51
      or num_nonnulls(p_before_decided_at, p_before_decision_key, p_before_version) not in (0, 3)
      or (p_before_decided_at is not null and (
        not isfinite(p_before_decided_at)
        or p_before_decision_key !~ '^[a-z0-9_]{2,80}$'
        or p_before_version < 1
      )) then
    raise exception 'STORY_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    with decision_page as materialized (
      select decision.*
      from public.player_story_decisions as decision
      where decision.game_session_id = p_game_session_id
        and decision.player_id = p_player_id
        and (
          p_before_decided_at is null
          or (decision.decided_at, decision.decision_key, decision.version)
            < (p_before_decided_at, p_before_decision_key, p_before_version)
        )
      order by decision.decided_at desc, decision.decision_key desc, decision.version desc
      limit p_limit
    )
    select
      decision.decision_key,
      decision.contract_key,
      decision.option_key,
      decision.version,
      to_char(decision.decided_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      decision.rationale,
      decision.reviewed_presentation,
      progress.status,
      coalesce(
        private.story_decision_public_text_v1(progress.result_payload -> 'feedback'),
        private.story_decision_public_text_v1(progress.result_payload -> 'note'),
        private.story_decision_public_text_v1(progress.result_payload -> 'reason')
      ),
      to_char(progress.reward_issued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      exists (
        select 1
        from public.player_story_relationship_adjustments as adjustment
        where adjustment.game_session_id = decision.game_session_id
          and adjustment.player_id = decision.player_id
          and adjustment.character_key = decision.relationship_character_key
          and adjustment.source_type = 'story_decision'
          and adjustment.source_id = decision.id
      )
    from decision_page as decision
    left join public.player_contract_progress as progress
      on progress.game_session_id = decision.game_session_id
      and progress.player_id = decision.player_id
      and progress.contract_id = decision.contract_id
      and progress.id = decision.progress_id
    order by decision.decided_at desc, decision.decision_key desc, decision.version desc;
end;
$function$;

create function public.resolve_story_chronicle_player_v1(
  p_game_session_id uuid,
  p_player_ref text
)
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_matches uuid[];
begin
  if p_game_session_id is null or p_player_ref is null or p_player_ref !~ '^sch_[a-f0-9]{64}$' then
    raise exception 'STORY_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  select array_agg(match.id) into v_matches
  from (
    select player.id
    from public.players as player
    where player.game_session_id = p_game_session_id
      and p_player_ref = 'sch_' || encode(sha256(convert_to(
        'econovaria:story-chronicle:player:v1:' || player.game_session_id::text || ':' || player.id::text, 'UTF8'
      )), 'hex')
    limit 2
  ) as match;

  return case when cardinality(v_matches) = 1 then v_matches[1] end;
end;
$function$;

revoke all on function public.read_story_chronicle_v1(uuid, uuid, integer, timestamptz, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_chronicle_v1(uuid, uuid, integer, timestamptz, text, integer)
  to service_role;
revoke all on function public.resolve_story_chronicle_player_v1(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_story_chronicle_player_v1(uuid, text)
  to service_role;

commit;
