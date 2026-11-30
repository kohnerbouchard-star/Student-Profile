do $checks$
declare
  g uuid := '00000000-0000-0000-0000-000000000001';
  fx uuid := '00000000-0000-0000-0000-000000000010';
  ordinary uuid := '00000000-0000-0000-0000-000000000011';
  t timestamptz := '2026-08-20 12:00:00+00';
  plan jsonb := '{"version":1,"effects":[{"playerId":"fixture","effectIndex":1,"effect":{"type":"character_message"}},{"playerId":null,"effectIndex":0,"effect":{"type":"currency_volatility","payload":{"adjustmentsBasisPoints":{"NRC":100}}}}]}';
  other jsonb := '{"version":1,"effects":[]}';
  result record;
  preserved jsonb;
begin
  assert not has_function_privilege('anon','claim_story_event_execution_with_fx_gate_v1(uuid,uuid,timestamptz,integer,jsonb,integer)','execute');
  assert not has_function_privilege('authenticated','claim_story_event_execution_with_fx_gate_v1(uuid,uuid,timestamptz,integer,jsonb,integer)','execute');
  assert has_function_privilege('service_role','claim_story_event_execution_with_fx_gate_v1(uuid,uuid,timestamptz,integer,jsonb,integer)','execute');
  assert has_function_privilege('service_role','claim_story_event_execution_v1(uuid,uuid,timestamptz,integer,jsonb,integer)','execute');
  insert into public.game_sessions values (g, 'active', 'active');
  insert into public.storyline_events values (fx), (ordinary);
  insert into private.fx_runtime_state values (g, 'blocked', 'FX_MACRO_SNAPSHOT_SET_INCOMPLETE', null);
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,null);
  assert result.claim_outcome = 'absent';
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,plan);
  assert result.claim_outcome = 'fx_not_ready' and result.attempt_count = 0 and result.claim_id is null and result.lease_token is null;
  assert not exists(select 1 from public.story_event_execution_claims where storyline_event_id=fx);
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,ordinary,t,41,other);
  assert result.claim_outcome = 'acquired' and result.attempt_count = 1;
  perform public.finalize_story_event_execution_v1(g,ordinary,result.lease_token,'{}');
  assert (select status from public.story_event_execution_claims where storyline_event_id=ordinary) = 'completed';
  begin
    perform public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,
      jsonb_set(plan,'{effects,1,effect,payload,adjustmentsBasisPoints}','{"ELS":10}'));
    assert false, 'disabled currency must not be inferred as missing';
  exception when sqlstate '22023' then
    assert sqlerrm = 'STORY_FX_ADJUSTMENT_INVALID';
  end;
  update private.fx_runtime_state set blocked_reason='FX_LEGACY_MATRIX_INCOHERENT' where game_session_id=g;
  begin
    perform public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,plan);
    assert false, 'incoherent rates must not infer missing';
  exception when sqlstate 'P0001' then
    assert sqlerrm = 'STORY_FX_RUNTIME_NOT_ACCEPTABLE';
  end;
  update private.fx_runtime_state set cutover_status='ready', current_fixing_id=gen_random_uuid(), blocked_reason=null where game_session_id=g;
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,plan);
  assert result.claim_outcome = 'acquired' and result.attempt_count=1;
  perform public.fail_story_event_execution_v1(g,fx,result.lease_token,'fixture');
  select to_jsonb(c) into preserved from public.story_event_execution_claims c where c.storyline_event_id=fx;
  update private.fx_runtime_state set cutover_status='pending', current_fixing_id=null where game_session_id=g;
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t+interval '1 day',60,null);
  assert result.claim_outcome='fx_not_ready' and result.attempt_count=1 and result.effective_at=t and result.effective_market_tick=41 and result.execution_plan=plan;
  assert (select to_jsonb(c) from public.story_event_execution_claims c where c.storyline_event_id=fx) = preserved;
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t+interval '1 day',60,other);
  assert result.claim_outcome='fx_not_ready' and result.execution_plan=plan;
  update private.fx_runtime_state set cutover_status='ready', current_fixing_id=gen_random_uuid() where game_session_id=g;
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t+interval '1 day',60,null);
  assert result.claim_outcome='acquired' and result.attempt_count=2 and result.effective_at=t and result.effective_market_tick=41 and result.execution_plan=plan;
  perform public.finalize_story_event_execution_v1(g,fx,result.lease_token,'{}');
  update private.fx_runtime_state set cutover_status='blocked', blocked_reason='FX_MACRO_SNAPSHOT_SET_INCOMPLETE', current_fixing_id=null where game_session_id=g;
  select * into result from public.claim_story_event_execution_with_fx_gate_v1(g,fx,t,41,plan);
  assert result.claim_outcome='already_resolved' and result.attempt_count=2;
  raise notice 'STORY_FX_READINESS_FIXTURE_PASS';
end;
$checks$;
