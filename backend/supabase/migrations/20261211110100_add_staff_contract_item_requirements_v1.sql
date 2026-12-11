begin;
set local lock_timeout = '5s';

alter table public.game_session_contracts
  add column manual_item_requirements jsonb not null default '[]'::jsonb,
  add constraint game_session_contracts_manual_item_requirements_valid check (
    case when jsonb_typeof(manual_item_requirements) = 'array' then
      jsonb_array_length(manual_item_requirements) <= 20
      and (
        manual_item_requirements = '[]'::jsonb
        or (source_type = 'teacher' and completion_mode = 'manual_review')
      )
    else false end
  );

-- Preserve each existing table-level write grant for the old columns only.
-- The existing SECURITY DEFINER mutation owns the new column. Generic imports
-- and direct service-role writes can continue to edit the original payload.
do $permissions$
declare
  v_columns text;
  v_grant record;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum)
  into v_columns
  from pg_catalog.pg_attribute
  where attrelid = 'public.game_session_contracts'::regclass
    and attnum > 0 and not attisdropped and attname <> 'manual_item_requirements';

  for v_grant in
    select distinct
      case when privilege.grantee = 0 then 'PUBLIC' else quote_ident(role.rolname) end as grantee,
      privilege.privilege_type,
      privilege.is_grantable
    from pg_catalog.pg_class relation
    cross join lateral pg_catalog.aclexplode(relation.relacl) privilege
    left join pg_catalog.pg_roles role on role.oid = privilege.grantee
    where relation.oid = 'public.game_session_contracts'::regclass
      and privilege.grantee <> relation.relowner
      and privilege.privilege_type in ('INSERT', 'UPDATE')
  loop
    execute format('revoke %s on table public.game_session_contracts from %s',
      v_grant.privilege_type, v_grant.grantee);
    execute format('grant %s (%s) on table public.game_session_contracts to %s%s',
      v_grant.privilege_type, v_columns, v_grant.grantee,
      case when v_grant.is_grantable then ' with grant option' else '' end);
  end loop;

  if has_column_privilege('service_role', 'public.game_session_contracts', 'manual_item_requirements', 'INSERT,UPDATE')
    or has_column_privilege('authenticated', 'public.game_session_contracts', 'manual_item_requirements', 'INSERT,UPDATE')
    or has_column_privilege('anon', 'public.game_session_contracts', 'manual_item_requirements', 'INSERT,UPDATE')
  then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_ACL_INVALID';
  end if;
end;
$permissions$;

create function private.keep_staff_contract_item_requirement_scope_v1()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
begin
  if old.manual_item_requirements <> '[]'::jsonb
    and (new.id is distinct from old.id or new.game_session_id is distinct from old.game_session_id)
  then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_SCOPE_INVALID' using errcode = '22023';
  end if;
  return new;
end;
$function$;

revoke all on function private.keep_staff_contract_item_requirement_scope_v1()
  from public, anon, authenticated, service_role;

create trigger keep_staff_contract_item_requirement_scope_v1
before update of id, game_session_id on public.game_session_contracts
for each row execute function private.keep_staff_contract_item_requirement_scope_v1();

create function private.prepare_staff_contract_item_requirements_v1(
  p_game_session_id uuid,
  p_requirements jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  v_requirement jsonb;
  v_item_key text;
  v_previous_key text;
  v_quantity numeric;
  v_items jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_requirements) is distinct from 'array' then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
  end if;
  if jsonb_array_length(p_requirements) > 20 then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
  end if;

  -- Use the same item lock order when multiple drafts select the same items.
  for v_requirement in
    select value from jsonb_array_elements(p_requirements)
    order by (value ->> 'itemKey') collate "C"
  loop
    if jsonb_typeof(v_requirement) is distinct from 'object' then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
    end if;
    if jsonb_typeof(v_requirement -> 'itemKey') is distinct from 'string'
      or v_requirement ->> 'itemKey' !~ '^itm_[0-9a-f]{32}$'
      or jsonb_typeof(v_requirement -> 'quantity') is distinct from 'number'
      or v_requirement - array['itemKey', 'quantity'] <> '{}'::jsonb
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
    end if;
    v_item_key := v_requirement ->> 'itemKey';
    v_quantity := (v_requirement ->> 'quantity')::numeric;
    if v_item_key = v_previous_key or v_quantity not between 1 and 2147483647
      or v_quantity <> trunc(v_quantity)
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
    end if;

    perform 1
    from public.game_items as item
    where item.public_key = v_item_key
      and item.game_session_id = p_game_session_id
      and item.status = 'active'
    for share;
    if not found then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENT_UNAVAILABLE' using errcode = '22023';
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object('itemKey', v_item_key, 'quantity', v_quantity::integer));
    v_previous_key := v_item_key;
  end loop;

  return v_items;
end;
$function$;

revoke all on function private.prepare_staff_contract_item_requirements_v1(uuid, jsonb)
  from public, anon, authenticated, service_role;

-- Change only the matching parts of the existing idempotent Staff owner.
-- Duplicate, publish, archive, imports, and replay retain their current SQL.
do $migration$
declare
  v_owner oid := pg_catalog.to_regprocedure('public.admin_mutate_contract_v1(uuid,uuid,text,uuid,jsonb,jsonb,text,text)');
  v_definition text;
  v_patch record;
begin
  if v_owner is null then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_OWNER_MISSING';
  end if;
  v_definition := pg_catalog.pg_get_functiondef(v_owner);

  for v_patch in select * from (values
    ('declare requirements',
      $old$v_already_archived boolean := false;$old$,
      $new$v_already_archived boolean := false;
  v_manual_item_requirements jsonb;$new$),
    ('prepare create requirements',
      $old$  if v_operation = 'create' then
    begin
      insert into public.game_session_contracts(
        game_session_id, contract_template_id, contract_key, source_type, source_id,
        created_by_staff_id, title, description, instructions, category, status,
        visibility, targeting_payload, requirements_payload, reward_payload,
        completion_mode, published_at, deadline_at, expires_at, metadata
      ) values ($old$,
      $new$  if v_payload ? 'itemRequirements' and v_operation not in ('create', 'update') then
    raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID' using errcode = '22023';
  end if;

  if v_operation = 'create' then
    v_manual_item_requirements := private.prepare_staff_contract_item_requirements_v1(
      p_game_session_id, coalesce(v_payload -> 'itemRequirements', '[]'::jsonb)
    );
    if v_manual_item_requirements <> '[]'::jsonb
      and v_payload ->> 'completionMode' is distinct from 'manual_review'
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_MODE' using errcode = '22023';
    end if;
    begin
      insert into public.game_session_contracts(
        game_session_id, contract_template_id, contract_key, source_type, source_id,
        created_by_staff_id, title, description, instructions, category, status,
        visibility, targeting_payload, requirements_payload, reward_payload,
        completion_mode, published_at, deadline_at, expires_at, metadata, manual_item_requirements
      ) values ($new$),
    ('store create requirements',
      $old$        coalesce(v_payload -> 'metadata', '{}'::jsonb)
      ) returning id into v_contract_id;$old$,
      $new$        coalesce(v_payload -> 'metadata', '{}'::jsonb),
        v_manual_item_requirements
      ) returning id into v_contract_id;$new$),
    ('prepare update requirements',
      $old$    update public.game_session_contracts as contract_row
    set
      title = v_payload ->> 'title',$old$,
      $new$    v_manual_item_requirements := case when v_payload ? 'itemRequirements' then
      private.prepare_staff_contract_item_requirements_v1(p_game_session_id, v_payload -> 'itemRequirements')
      else v_existing_contract.manual_item_requirements
    end;
    if v_manual_item_requirements <> '[]'::jsonb
      and v_payload ->> 'completionMode' is distinct from 'manual_review'
    then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_MODE' using errcode = '22023';
    end if;

    update public.game_session_contracts as contract_row
    set
      title = v_payload ->> 'title',$new$),
    ('store update requirements',
      $old$      completion_mode = v_payload ->> 'completionMode',
      published_at = case$old$,
      $new$      completion_mode = v_payload ->> 'completionMode',
      manual_item_requirements = v_manual_item_requirements,
      published_at = case$new$)
  ) as patches(label, source, target)
  loop
    if (length(v_definition) - length(replace(v_definition, v_patch.source, ''))) <> length(v_patch.source) then
      raise exception 'ADMIN_CONTRACT_ITEM_REQUIREMENTS_SOURCE_DRIFT: %', v_patch.label;
    end if;
    v_definition := replace(v_definition, v_patch.source, v_patch.target);
  end loop;

  execute v_definition;
end;
$migration$;

commit;
