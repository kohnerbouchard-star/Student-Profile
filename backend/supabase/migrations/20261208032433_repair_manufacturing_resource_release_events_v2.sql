begin;

-- Return staged owned stock using the existing event type used for staging.
-- The paired transfer retains its canonical journal, signed quantities, and cost.
create or replace function economy_private.release_business_manufacturing_resources_v2(
  p_game_session_id uuid,
  p_job_id uuid,
  p_terminal_status text,
  p_reason_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, economy_private, extensions, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_terminal text := lower(btrim(coalesce(p_terminal_status, '')));
  v_reason text := lower(btrim(coalesce(p_reason_code, '')));
  v_job public.business_manufacturing_jobs%rowtype;
  v_business public.business_entities%rowtype;
  v_material public.business_manufacturing_job_materials%rowtype;
  v_wip_holding public.inventory_holdings%rowtype;
  v_warehouse_holding public.inventory_holdings%rowtype;
  v_inventory_lines jsonb := '[]'::jsonb;
  v_inventory_post jsonb;
  v_material_count integer := 0;
  v_labor_count integer := 0;
  v_equipment_count integer := 0;
  v_updated_count integer := 0;
begin
  if p_game_session_id is null
    or p_job_id is null
    or v_terminal not in ('cancelled','failed')
    or v_reason !~ '^[a-z0-9][a-z0-9._:-]{0,127}$'
  then
    raise exception 'BUSINESS_MANUFACTURING_RESOURCE_RELEASE_REQUEST_INVALID'
      using errcode = 'P0001';
  end if;

  select job_row.*
  into v_job
  from public.business_manufacturing_jobs as job_row
  where job_row.game_session_id = p_game_session_id
    and job_row.id = p_job_id
  for update;
  if not found then
    raise exception 'BUSINESS_MANUFACTURING_JOB_NOT_FOUND'
      using errcode = 'P0001';
  end if;
  if v_job.status not in ('queued','in_progress')
    or v_job.resource_state <> 'reserved'
  then
    raise exception 'BUSINESS_MANUFACTURING_RESOURCE_RELEASE_STATE_INVALID'
      using errcode = 'P0001';
  end if;

  select business_row.*
  into v_business
  from public.business_entities as business_row
  where business_row.game_session_id = p_game_session_id
    and business_row.id = v_job.business_id;
  if not found then
    raise exception 'BUSINESS_NOT_FOUND' using errcode = 'P0001';
  end if;

  for v_material in
    select material.*
    from public.business_manufacturing_job_materials as material
    join public.game_items as item
      on item.game_session_id = material.game_session_id
     and item.id = material.game_item_id
    where material.game_session_id = p_game_session_id
      and material.job_id = v_job.id
    order by item.public_key, material.recipe_line_key
    for update of material
  loop
    if v_material.status <> 'staged'
      or v_material.consumed_at is not null
      or v_material.released_at is not null
    then
      raise exception 'BUSINESS_MANUFACTURING_MATERIAL_STATE_INVALID:%',
        v_material.public_key using errcode = 'P0001';
    end if;

    select holding_row.*
    into v_wip_holding
    from public.inventory_holdings as holding_row
    where holding_row.game_session_id = p_game_session_id
      and holding_row.inventory_account_id = v_material.wip_account_id
      and holding_row.game_item_id = v_material.game_item_id
    for update;
    if not found
      or v_wip_holding.quantity_owned - v_wip_holding.quantity_reserved
        < v_material.staged_quantity
    then
      raise exception 'BUSINESS_MANUFACTURING_WIP_QUANTITY_UNAVAILABLE:%',
        v_material.public_key using errcode = 'P0001';
    end if;

    select holding_row.*
    into v_warehouse_holding
    from public.inventory_holdings as holding_row
    where holding_row.game_session_id = p_game_session_id
      and holding_row.inventory_account_id = v_material.warehouse_account_id
      and holding_row.game_item_id = v_material.game_item_id
    for update;

    v_inventory_lines := v_inventory_lines || jsonb_build_array(
      jsonb_build_object(
        'inventoryAccountId', v_material.wip_account_id,
        'gameItemId', v_material.game_item_id,
        'playerId', null,
        'storeItemId', v_wip_holding.store_item_id,
        'quantityDelta', -v_material.staged_quantity,
        'reservationDelta', 0,
        'unitCost', v_material.staged_unit_cost,
        'currencyCode', v_material.cost_currency_code,
        'eventType', 'ADJUSTED',
        'legacyEventQuantityDelta', -v_material.staged_quantity,
        'eventMetadata', jsonb_build_object(
          'businessKey', v_business.public_key,
          'jobKey', v_job.public_key,
          'materialKey', v_material.public_key,
          'terminalStatus', v_terminal,
          'reasonCode', v_reason,
          'location', 'work_in_progress'
        )
      ),
      jsonb_build_object(
        'inventoryAccountId', v_material.warehouse_account_id,
        'gameItemId', v_material.game_item_id,
        'playerId', null,
        'storeItemId', coalesce(
          v_warehouse_holding.store_item_id,
          v_wip_holding.store_item_id
        ),
        'quantityDelta', v_material.staged_quantity,
        'reservationDelta', 0,
        'unitCost', v_material.staged_unit_cost,
        'currencyCode', v_material.cost_currency_code,
        'eventType', 'ADJUSTED',
        'legacyEventQuantityDelta', v_material.staged_quantity,
        'eventMetadata', jsonb_build_object(
          'businessKey', v_business.public_key,
          'jobKey', v_job.public_key,
          'materialKey', v_material.public_key,
          'terminalStatus', v_terminal,
          'reasonCode', v_reason,
          'location', 'warehouse'
        )
      )
    );
    v_material_count := v_material_count + 1;
  end loop;

  if v_material_count > 0 then
    v_inventory_post := economy_private.post_inventory_transaction_v2(
      p_game_session_id,
      'transfer',
      'business',
      'manufacturing_resources_released',
      v_job.id,
      'manufacturing-release:' || v_job.public_key,
      jsonb_build_object(
        'businessKey', v_business.public_key,
        'jobKey', v_job.public_key,
        'terminalStatus', v_terminal,
        'reasonCode', v_reason
      ),
      v_inventory_lines
    );
    if coalesce(v_inventory_post->>'status', '') <> 'committed' then
      raise exception 'BUSINESS_MANUFACTURING_RESOURCE_RELEASE_POST_FAILED'
        using errcode = 'P0001';
    end if;
  end if;

  select count(*)::integer
  into v_labor_count
  from public.business_labor_reservations as reservation
  where reservation.game_session_id = p_game_session_id
    and reservation.business_id = v_job.business_id
    and reservation.manufacturing_job_id = v_job.id
    and reservation.status in ('reserved','active');

  if exists (
    select 1
    from public.business_labor_reservations as reservation
    where reservation.game_session_id = p_game_session_id
      and reservation.business_id = v_job.business_id
      and reservation.manufacturing_job_id = v_job.id
      and reservation.status not in ('reserved','active')
  ) then
    raise exception 'BUSINESS_MANUFACTURING_LABOR_RELEASE_CONFLICT'
      using errcode = 'P0001';
  end if;

  select count(*)::integer
  into v_equipment_count
  from public.business_equipment_reservations as reservation
  where reservation.game_session_id = p_game_session_id
    and reservation.business_id = v_job.business_id
    and reservation.manufacturing_job_id = v_job.id
    and reservation.status in ('reserved','active');

  if exists (
    select 1
    from public.business_equipment_reservations as reservation
    where reservation.game_session_id = p_game_session_id
      and reservation.business_id = v_job.business_id
      and reservation.manufacturing_job_id = v_job.id
      and reservation.status not in ('reserved','active')
  ) then
    raise exception 'BUSINESS_MANUFACTURING_EQUIPMENT_RELEASE_CONFLICT'
      using errcode = 'P0001';
  end if;

  update public.business_manufacturing_job_materials
  set
    status = 'released',
    released_at = v_now
  where game_session_id = p_game_session_id
    and job_id = v_job.id
    and status = 'staged';
  get diagnostics v_updated_count = row_count;
  if v_updated_count <> v_material_count then
    raise exception 'BUSINESS_MANUFACTURING_MATERIAL_RELEASE_CONFLICT'
      using errcode = 'P0001';
  end if;

  update public.business_labor_reservations
  set
    status = 'released',
    released_at = v_now
  where game_session_id = p_game_session_id
    and business_id = v_job.business_id
    and manufacturing_job_id = v_job.id
    and status in ('reserved','active');
  get diagnostics v_updated_count = row_count;
  if v_updated_count <> v_labor_count then
    raise exception 'BUSINESS_MANUFACTURING_LABOR_RELEASE_CONFLICT'
      using errcode = 'P0001';
  end if;

  update public.business_equipment_reservations
  set
    status = 'released',
    released_at = v_now
  where game_session_id = p_game_session_id
    and business_id = v_job.business_id
    and manufacturing_job_id = v_job.id
    and status in ('reserved','active');
  get diagnostics v_updated_count = row_count;
  if v_updated_count <> v_equipment_count then
    raise exception 'BUSINESS_MANUFACTURING_EQUIPMENT_RELEASE_CONFLICT'
      using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'jobKey', v_job.public_key,
    'terminalStatus', v_terminal,
    'reasonCode', v_reason,
    'materialLinesReleased', v_material_count,
    'laborReservationsReleased', v_labor_count,
    'equipmentReservationsReleased', v_equipment_count,
    'committed', true
  );
end
$function$;

commit;
