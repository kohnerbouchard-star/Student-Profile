CREATE OR REPLACE FUNCTION public.record_game_data_purge_failure_v1(p_request_id uuid, p_stage text, p_error text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'private'
AS $function$
begin
  if p_stage = 'db' then
    update private.game_data_purge_requests
    set status = 'r2_deleted',
        db_delete_token_hash = null,
        db_delete_target_schema = null,
        db_delete_target_table = null,
        db_delete_target_position = null,
        last_error = left(
          coalesce(p_error, 'unknown database purge failure'),
          1000
        ),
        updated_at = clock_timestamp()
    where id = p_request_id
      and status in ('db_deleting', 'r2_deleted');
  elsif p_stage = 'r2' then
    update private.game_data_purge_requests
    set status = 'confirmed',
        last_error = left(
          coalesce(p_error, 'unknown object purge failure'),
          1000
        ),
        updated_at = clock_timestamp()
    where id = p_request_id
      and status = 'r2_deleting';
  else
    raise exception 'GAME_PURGE_FAILURE_STAGE_INVALID' using errcode = '22023';
  end if;
  return found;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.record_game_data_purge_r2_progress_v1(p_request_id uuid, p_r2_prefix text, p_deleted_objects bigint, p_deleted_bytes bigint, p_complete boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'private'
AS $function$
declare
  v_control private.game_data_purge_control%rowtype;
  v_request private.game_data_purge_requests%rowtype;
  v_status text;
  v_now timestamptz := clock_timestamp();
  v_expected_prefix text;
begin
  if p_deleted_objects is null
     or p_deleted_objects < 0
     or p_deleted_bytes is null
     or p_deleted_bytes < 0
     or p_complete is null
  then
    raise exception 'INVALID_PURGE_PROGRESS' using errcode = '22023';
  end if;

  select * into v_control
  from private.game_data_purge_control as control_row
  where control_row.singleton
  for update;
  select * into v_request
  from private.game_data_purge_requests as request_row
  where request_row.id = p_request_id
  for update;
  if not found or v_request.status <> 'r2_deleting' then
    raise exception 'PURGE_REQUEST_STAGE_CONFLICT' using errcode = 'P0001';
  end if;
  if v_control.environment_name is null
     or v_control.r2_bucket_name is null
     or v_control.arm_id is null
     or v_control.armed_until is null
     or v_control.armed_until <= v_now
     or v_control.arm_id <> v_request.confirmed_arm_id
  then
    raise exception 'GAME_PURGE_R2_BINDING_MISMATCH'
      using errcode = 'P0001';
  end if;
  v_expected_prefix := v_control.environment_name || '/game_session='
    || v_request.game_session_id::text || '/';
  if p_r2_prefix is distinct from v_expected_prefix then
    raise exception 'GAME_PURGE_R2_BINDING_MISMATCH'
      using errcode = 'P0001';
  end if;

  v_status := case when p_complete then 'r2_deleted' else 'confirmed' end;
  update private.game_data_purge_requests
  set status = v_status,
      r2_prefix = v_expected_prefix,
      r2_deleted_objects = r2_deleted_objects + p_deleted_objects,
      r2_deleted_bytes = r2_deleted_bytes + p_deleted_bytes,
      r2_deleted_at = case when p_complete then v_now else r2_deleted_at end,
      last_error = null,
      updated_at = v_now
  where id = p_request_id;
  return jsonb_build_object(
    'requestId', p_request_id,
    'status', v_status,
    'r2Prefix', v_expected_prefix
  );
end;
$function$
;
