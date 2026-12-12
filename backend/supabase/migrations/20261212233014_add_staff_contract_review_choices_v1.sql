begin;

-- Extend the existing idempotent Contract mutation. The typed top-level
-- authoring field is the only way these Staff mutations can set the plan.
do $migration$
declare
  v_owner oid := pg_catalog.to_regprocedure('public.admin_mutate_contract_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)');
  v_definition text;
  v_patch record;
begin
  if v_owner is null then raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_OWNER_MISSING'; end if;
  v_definition := pg_catalog.pg_get_functiondef(v_owner);

  for v_patch in select * from (values
    ('prepare typed choices',
      $old$  if v_payload ? 'rewardItems' and (v_operation not in ('create', 'update')$old$,
      $new$  if v_operation in ('create', 'update') and jsonb_typeof(v_payload -> 'metadata') = 'object' then
    v_payload := jsonb_set(v_payload, '{metadata}', (v_payload -> 'metadata') - 'choiceQuestions');
  end if;
  if v_payload ? 'choiceQuestions' then
    if v_operation not in ('create', 'update') or jsonb_typeof(v_payload -> 'choiceQuestions') is distinct from 'array' then
      raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_INVALID' using errcode = '22023';
    end if;
    if jsonb_array_length(v_payload -> 'choiceQuestions') > 10
      or (v_payload -> 'choiceQuestions' <> '[]'::jsonb and v_payload ->> 'completionMode' is distinct from 'manual_review') then
      raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_INVALID' using errcode = '22023';
    end if;
    v_payload := jsonb_set(v_payload, '{metadata}',
      coalesce(v_payload -> 'metadata', '{}'::jsonb) || jsonb_build_object('choiceQuestions', v_payload -> 'choiceQuestions'));
  end if;

  if v_payload ? 'rewardItems' and (v_operation not in ('create', 'update')$new$),
    ('protect choices after publication',
      $old$    if v_payload ? 'rewardItems' then
      v_payload := jsonb_set(v_payload, '{rewardPayload}',
        coalesce(v_payload -> 'rewardPayload', '{}'::jsonb) || jsonb_build_object('items',
          private.prepare_staff_contract_item_rewards_v1(p_game_session_id, v_payload -> 'rewardItems',
            v_existing_contract.reward_payload -> 'items')));
    end if;$old$,
      $new$    if v_payload ? 'choiceQuestions'
      and v_payload -> 'choiceQuestions' is distinct from v_existing_contract.metadata -> 'choiceQuestions'
      and ((v_existing_contract.status = 'scheduled' and v_existing_contract.published_at <= clock_timestamp())
        or exists (select 1 from public.player_contract_progress progress
          where progress.game_session_id = p_game_session_id and progress.contract_id = p_contract_id)) then
      raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_LOCKED' using errcode = '22023';
    end if;
    if coalesce(v_payload -> 'choiceQuestions', v_existing_contract.metadata -> 'choiceQuestions', '[]'::jsonb) <> '[]'::jsonb
      and v_payload ->> 'completionMode' is distinct from 'manual_review' then
      raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_INVALID' using errcode = '22023';
    end if;

    if v_payload ? 'rewardItems' then
      v_payload := jsonb_set(v_payload, '{rewardPayload}',
        coalesce(v_payload -> 'rewardPayload', '{}'::jsonb) || jsonb_build_object('items',
          private.prepare_staff_contract_item_rewards_v1(p_game_session_id, v_payload -> 'rewardItems',
            v_existing_contract.reward_payload -> 'items')));
    end if;$new$)
  ) as patches(label, source, target)
  loop
    if (length(v_definition) - length(replace(v_definition, v_patch.source, ''))) <> length(v_patch.source) then
      raise exception 'ADMIN_CONTRACT_CHOICE_QUESTIONS_SOURCE_DRIFT: %', v_patch.label;
    end if;
    v_definition := replace(v_definition, v_patch.source, v_patch.target);
  end loop;
  execute v_definition;
end;
$migration$;

-- A typed request cannot pick the older function that would omit its choices.
create function public.admin_mutate_contract_choices_v1(
  p_game_session_id uuid,
  p_staff_user_id uuid,
  p_operation text,
  p_contract_id uuid,
  p_contract_payload jsonb,
  p_request_payload jsonb,
  p_idempotency_key text,
  p_request_id text
)
returns table(response_status integer, response_body jsonb, was_replayed boolean)
language sql
set search_path = pg_catalog, pg_temp
as $function$
  select * from public.admin_mutate_contract_v1(p_game_session_id, p_staff_user_id, p_operation,
    p_contract_id, p_contract_payload, p_request_payload, p_idempotency_key, p_request_id)
$function$;

revoke all on function public.admin_mutate_contract_choices_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)
  from public, anon, authenticated;
grant execute on function public.admin_mutate_contract_choices_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)
  to service_role;

commit;
