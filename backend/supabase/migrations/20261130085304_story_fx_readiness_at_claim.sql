begin;

-- v1 stays available for old workers. New workers switch only after this migration.
create function public.claim_story_event_execution_with_fx_gate_v1(
  p_game_session_id uuid,
  p_storyline_event_id uuid,
  p_effective_at timestamptz,
  p_effective_market_tick integer,
  p_execution_plan jsonb,
  p_lease_seconds integer default 120
)
returns table (
  claim_outcome text,
  claim_id uuid,
  lease_token uuid,
  lease_expires_at timestamptz,
  effective_at timestamptz,
  effective_market_tick integer,
  attempt_count integer,
  execution_plan jsonb,
  resolution_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $function$
declare
  v_claim public.story_event_execution_claims%rowtype;
  v_plan jsonb;
  v_fx jsonb;
  v_adjustments jsonb;
  v_requires_fx boolean := false;
  v_current_fixing_id uuid;
  v_status text;
  v_reason text;
begin
  if p_game_session_id is null
     or p_storyline_event_id is null
     or p_effective_at is null
     or p_effective_market_tick is null
     or p_effective_market_tick < 0
     or p_lease_seconds is null
     or p_lease_seconds not between 30 and 600
     or (p_execution_plan is not null and jsonb_typeof(p_execution_plan) <> 'object') then
    raise exception 'STORY_EXECUTION_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  -- Exact lock shared by v1 claim/fail/finalize. Inspect the immutable effective
  -- plan under this lock, not the caller's potentially changed authored plan.
  perform pg_advisory_xact_lock(
    hashtextextended(p_game_session_id::text || ':' || p_storyline_event_id::text, 0)
  );

  select claim_row.* into v_claim
  from public.story_event_execution_claims as claim_row
  where claim_row.game_session_id = p_game_session_id
    and claim_row.storyline_event_id = p_storyline_event_id;

  if v_claim.status = 'completed' or exists (
    select 1 from public.story_event_resolutions as resolution_row
    where resolution_row.game_session_id = p_game_session_id
      and resolution_row.storyline_event_id = p_storyline_event_id
  ) then
    -- Never mask an already-resolved event due to a later FX outage.
    return query select * from public.claim_story_event_execution_v1(
      p_game_session_id, p_storyline_event_id, p_effective_at,
      p_effective_market_tick, p_execution_plan, p_lease_seconds
    );
    return;
  end if;

  v_plan := coalesce(v_claim.execution_plan, p_execution_plan);
  if jsonb_typeof(v_plan -> 'effects') = 'array' then
    for v_fx in
      select item -> 'effect'
      from jsonb_array_elements(v_plan -> 'effects') as plan(item)
      where item -> 'effect' ->> 'type' = 'currency_volatility'
    loop
      v_requires_fx := true;
      -- Malformed or invalid Story instructions are not an FX dependency wait.
      v_adjustments := v_fx -> 'payload' -> 'adjustmentsBasisPoints';
      if jsonb_typeof(v_adjustments) is distinct from 'object' then
        raise exception 'STORY_FX_ADJUSTMENT_INVALID' using errcode = '22023';
      end if;
      if exists (
        select 1
        from jsonb_each(v_adjustments) as adjustment(code, value)
        left join public.currencies as currency_row on currency_row.code = adjustment.code
        where currency_row.code is null or currency_row.status <> 'active'
           or not (currency_row.currency_kind = 'national' or currency_row.code = 'ECO')
           or case when jsonb_typeof(adjustment.value) = 'number'
                then (adjustment.value::text::numeric <> trunc(adjustment.value::text::numeric)
                  or abs(adjustment.value::text::numeric) > 1500
                  or (adjustment.code = 'ECO' and adjustment.value::text::numeric <> 0))
                else true end
      ) or not exists (
        select 1 from jsonb_each(v_adjustments) as adjustment(code, value)
        where case when jsonb_typeof(adjustment.value) = 'number'
              then adjustment.code <> 'ECO' and adjustment.value::text::numeric <> 0
              else false end
      ) then
        raise exception 'STORY_FX_ADJUSTMENT_INVALID' using errcode = '22023';
      end if;
    end loop;
  end if;

  if v_requires_fx then
    -- Both old claim and canonical FX writer require a mutable game.
    if not exists (
      select 1 from public.game_sessions as game_row
      where game_row.id = p_game_session_id
        and game_row.status in ('active', 'paused')
        and game_row.lifecycle_state in ('active', 'paused')
    ) then
      raise exception 'STORY_EXECUTION_GAME_NOT_MUTABLE' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.storyline_events as event_row
      where event_row.id = p_storyline_event_id
    ) then
      raise exception 'STORY_EXECUTION_EVENT_NOT_FOUND' using errcode = 'P0001';
    end if;

    select runtime.cutover_status, runtime.blocked_reason, runtime.current_fixing_id
    into v_status, v_reason, v_current_fixing_id
    from private.fx_runtime_state as runtime
    where runtime.game_session_id = p_game_session_id;
    if v_status is null or (v_status = 'ready' and v_current_fixing_id is null) then
      raise exception 'STORY_FX_RUNTIME_STATE_MISSING' using errcode = 'P0001';
    end if;
  end if;

  if v_status = 'pending' or (
    v_status = 'blocked' and v_reason in (
      'FX_LEGACY_MATRIX_MISSING',
      'FX_LEGACY_MATRIX_INCOMPLETE',
      'FX_LEGACY_VECTOR_INCOMPLETE',
      'FX_MACRO_SNAPSHOT_SET_INCOMPLETE'
    )
  ) then
    return query select
      'fx_not_ready'::text, v_claim.id, null::uuid, null::timestamptz,
      coalesce(v_claim.effective_at, p_effective_at),
      coalesce(v_claim.effective_market_tick, p_effective_market_tick),
      coalesce(v_claim.attempt_count, 0), v_plan, null::uuid;
    return;
  elsif v_status is not null and v_status <> 'ready' then
    raise exception 'STORY_FX_RUNTIME_NOT_ACCEPTABLE' using errcode = 'P0001';
  end if;

  return query select * from public.claim_story_event_execution_v1(
    p_game_session_id, p_storyline_event_id, p_effective_at,
    p_effective_market_tick, p_execution_plan, p_lease_seconds
  );
end;
$function$;

revoke all on function public.claim_story_event_execution_with_fx_gate_v1(
  uuid, uuid, timestamptz, integer, jsonb, integer
) from public, anon, authenticated;
grant execute on function public.claim_story_event_execution_with_fx_gate_v1(
  uuid, uuid, timestamptz, integer, jsonb, integer
) to service_role;

notify pgrst, 'reload schema';
commit;
