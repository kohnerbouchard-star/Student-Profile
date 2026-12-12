begin;

-- Resolve each published Store key against the class catalog in the same
-- transaction as the Contract mutation. The existing issuer still owns stock.
create function private.prepare_staff_contract_item_rewards_v1(
  p_game_session_id uuid,
  p_reward_items jsonb,
  p_previous_items jsonb
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public, private, pg_temp
as $function$
declare
  v_entry jsonb;
  v_ordinal bigint;
  v_key text;
  v_last_key text;
  v_quantity numeric;
  v_store record;
  v_resolved jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_reward_items) is distinct from 'array' then
    raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
  end if;
  if jsonb_array_length(p_reward_items) > 20 then
    raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
  end if;

  -- Acquire catalog row locks in a consistent order. The stored plan keeps
  -- the author's order, so replay fingerprints and reward receipts keep it too.
  for v_entry, v_ordinal in
    select entry.value, entry.ordinality
    from jsonb_array_elements(p_reward_items) with ordinality as entry
    order by entry.value ->> 'itemKey'
  loop
    if jsonb_typeof(v_entry) is distinct from 'object' then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
    end if;
    if private.jsonb_object_length(v_entry) <> 2
      or jsonb_typeof(v_entry -> 'itemKey') is distinct from 'string'
      or jsonb_typeof(v_entry -> 'quantity') is distinct from 'number'
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
    end if;
    v_key := v_entry ->> 'itemKey';
    v_quantity := (v_entry ->> 'quantity')::numeric;
    if v_key !~ '^[a-z0-9_-]{1,64}$'
      or v_key ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or v_key = v_last_key
      or v_quantity < 1 or v_quantity > 2147483647 or v_quantity <> trunc(v_quantity)
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
    end if;
    v_last_key := v_key;

    select store.id, store.status = 'active' and store.visibility = 'visible' and item.status = 'active' as available
    into v_store
    from public.store_items as store
    join public.game_items as item
      on item.id = store.game_item_id and item.game_session_id = store.game_session_id
    where store.game_session_id = p_game_session_id and store.item_key = v_key
    for share of store, item;
    if not found then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARD_UNAVAILABLE' using errcode = '22023';
    end if;

    if not v_store.available and not exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(p_previous_items) = 'array' then p_previous_items else '[]'::jsonb end
      ) as saved(value)
      where coalesce(nullif(saved.value ->> 'storeItemId', ''), nullif(saved.value ->> 'itemUuid', ''),
        saved.value ->> 'id') = v_store.id::text
        and coalesce(nullif(saved.value ->> 'storeItemId', ''), v_store.id::text) = v_store.id::text
        and coalesce(nullif(saved.value ->> 'itemUuid', ''), v_store.id::text) = v_store.id::text
        and coalesce(nullif(saved.value ->> 'id', ''), v_store.id::text) = v_store.id::text
        and case when saved.value ->> 'quantity' ~ '^[0-9]{1,10}$'
          then (saved.value ->> 'quantity')::numeric = v_quantity else false end
    ) then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARD_UNAVAILABLE' using errcode = '22023';
    end if;

    v_resolved := v_resolved || jsonb_build_array(jsonb_build_object(
      'ordinal', v_ordinal, 'item', jsonb_build_object('storeItemId', v_store.id, 'quantity', v_quantity::integer)
    ));
  end loop;

  return (select coalesce(jsonb_agg(entry.value -> 'item' order by (entry.value ->> 'ordinal')::bigint), '[]'::jsonb)
          from jsonb_array_elements(v_resolved) as entry);
end;
$function$;

revoke all on function private.prepare_staff_contract_item_rewards_v1(uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;

-- Extend only the current, scoped Contract owner after its replay check.
do $migration$
declare
  v_owner oid := pg_catalog.to_regprocedure('public.admin_mutate_contract_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)');
  v_definition text;
  v_patch record;
begin
  if v_owner is null then raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_OWNER_MISSING'; end if;
  v_definition := pg_catalog.pg_get_functiondef(v_owner);

  for v_patch in select * from (values
    ('validate typed operation',
      $old$  if v_payload ? 'itemRequirements' and v_operation not in ('create', 'update') then$old$,
      $new$  if v_payload ? 'rewardItems' and (v_operation not in ('create', 'update')
    or coalesce(v_payload -> 'rewardPayload', '{}'::jsonb) ? 'items') then
    raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_INVALID' using errcode = '22023';
  end if;

  if v_payload ? 'itemRequirements' and v_operation not in ('create', 'update') then$new$),
    ('write create reward plan',
      $old$  if v_operation = 'create' then
    v_manual_item_requirements := private.prepare_staff_contract_item_requirements_v1($old$,
      $new$  if v_operation = 'create' then
    if v_payload ? 'rewardItems' then
      v_payload := jsonb_set(v_payload, '{rewardPayload}',
        coalesce(v_payload -> 'rewardPayload', '{}'::jsonb) || jsonb_build_object('items',
          private.prepare_staff_contract_item_rewards_v1(p_game_session_id, v_payload -> 'rewardItems', null)));
    end if;
    v_manual_item_requirements := private.prepare_staff_contract_item_requirements_v1($new$),
    ('write update reward plan',
      $old$    v_manual_item_requirements := case when v_payload ? 'itemRequirements' then$old$,
      $new$    if v_payload ? 'rewardItems' then
      v_payload := jsonb_set(v_payload, '{rewardPayload}',
        coalesce(v_payload -> 'rewardPayload', '{}'::jsonb) || jsonb_build_object('items',
          private.prepare_staff_contract_item_rewards_v1(p_game_session_id, v_payload -> 'rewardItems',
            v_existing_contract.reward_payload -> 'items')));
    end if;
    v_manual_item_requirements := case when v_payload ? 'itemRequirements' then$new$),
    ('record saved selection',
      $old$  v_body := jsonb_build_object('contract', v_contract);$old$,
      $new$  v_body := jsonb_build_object('contract', v_contract);
  if v_payload ? 'rewardItems' then
    v_body := v_body || jsonb_build_object('rewardItems', v_payload -> 'rewardItems');
  end if;$new$)
  ) as patches(label, source, target)
  loop
    if (length(v_definition) - length(replace(v_definition, v_patch.source, ''))) <> length(v_patch.source) then
      raise exception 'ADMIN_CONTRACT_ITEM_REWARDS_SOURCE_DRIFT: %', v_patch.label;
    end if;
    v_definition := replace(v_definition, v_patch.source, v_patch.target);
  end loop;
  execute v_definition;
end;
$migration$;

-- Use a dedicated SQL entry point for typed requests so old databases cannot
-- accept the other Contract fields while silently dropping a reward selection.
create function public.admin_mutate_contract_reward_items_v1(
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

revoke all on function public.admin_mutate_contract_reward_items_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)
  from public, anon, authenticated;
grant execute on function public.admin_mutate_contract_reward_items_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)
  to service_role;

commit;
