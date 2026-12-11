begin;

-- Both Chronicle reads use the same projection of an exact stored choice.
create function private.project_story_chronicle_choice_v1(p_decision public.player_story_decisions)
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
language sql
stable
strict
security invoker
set search_path = ''
as $function$
  select
    (p_decision).decision_key,
    (p_decision).contract_key,
    (p_decision).option_key,
    (p_decision).version,
    to_char((p_decision).decided_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    (p_decision).rationale,
    (p_decision).reviewed_presentation,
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
      where adjustment.game_session_id = (p_decision).game_session_id
        and adjustment.player_id = (p_decision).player_id
        and adjustment.character_key = (p_decision).relationship_character_key
        and adjustment.source_type = 'story_decision'
        and adjustment.source_id = (p_decision).id
    )
  from (values (1)) as stored_choice(present)
  left join public.player_contract_progress as progress
    on progress.game_session_id = (p_decision).game_session_id
    and progress.player_id = (p_decision).player_id
    and progress.contract_id = (p_decision).contract_id
    and progress.id = (p_decision).progress_id;
$function$;

revoke all on function private.project_story_chronicle_choice_v1(public.player_story_decisions)
  from public, anon, authenticated, service_role;
grant execute on function private.project_story_chronicle_choice_v1(public.player_story_decisions)
  to service_role;

create or replace function public.read_story_chronicle_v1(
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
      select decision as stored_decision, decision.decided_at, decision.decision_key, decision.version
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
    select choice.*
    from decision_page as decision
    cross join lateral private.project_story_chronicle_choice_v1(decision.stored_decision) as choice
    order by decision.decided_at desc, decision.decision_key desc, decision.version desc;
end;
$function$;

create function public.read_story_delivery_contract_links_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text
)
returns table (
  contract_key text,
  story_contract_ref text,
  saved_choice jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_player_id is null
      or p_delivery_ref is null or p_delivery_ref !~ '^ndl_[a-f0-9]{32}$' then
    raise exception 'STORY_DELIVERY_CONTRACT_LINKS_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    select
      contract.contract_key,
      'scl_' || encode(sha256(convert_to(
        'econovaria:story-chronicle:contract:v1:' || contract.game_session_id::text ||
        ':' || contract.id::text || ':' || contract.source_id::text, 'UTF8'
      )), 'hex'),
      case when choice.decision_key is not null then to_jsonb(choice) end
    from public.notification_deliveries as delivery
    join public.notifications as notification
      on notification.id = delivery.notification_id
      and notification.game_session_id = delivery.game_session_id
    join public.game_session_contracts as contract
      on contract.game_session_id = delivery.game_session_id
      and contract.source_type = 'story_event'
      and contract.source_id = case
        when notification.source_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        then notification.source_id::uuid
      end
      and contract.contract_key in (
        'contract.meridian.compare-financing-governance.v1',
        'contract.meridian.belonging-long-term-status-decision.v1'
      )
    left join lateral (
      select decision as stored_decision
      from public.player_story_decisions as decision
      where decision.game_session_id = contract.game_session_id
        and decision.player_id = delivery.player_id
        and decision.contract_id = contract.id
        and decision.contract_key = contract.contract_key
      order by decision.decided_at desc, decision.decision_key desc, decision.version desc
      limit 1
    ) as latest on true
    left join lateral private.project_story_chronicle_choice_v1(latest.stored_decision) as choice on true
    where delivery.game_session_id = p_game_session_id
      and delivery.player_id = p_player_id
      and delivery.public_delivery_id = p_delivery_ref
      and notification.notification_type = 'story_cutscene'
      and notification.source_type = 'storyline_event'
    order by contract.contract_key;
end;
$function$;

revoke all on function public.read_story_delivery_contract_links_v1(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_delivery_contract_links_v1(uuid, uuid, text)
  to service_role;

comment on function public.read_story_delivery_contract_links_v1(uuid, uuid, text) is
  'Reads exact Story-origin Contract links for one scoped delivery. A null saved choice does not establish current eligibility.';

commit;
