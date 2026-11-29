CREATE OR REPLACE FUNCTION public.record_game_data_purge_failure_v1(p_request_id uuid, p_stage text, p_error text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'private'
AS $function$
declare 
  v_control private.game_data_purge_control%rowtype;
begin
  if p_stage not in ('db','r2') or p_stage is null then
    raise exception 'GAME_PURGE_FAILURE_STAGE_INVALID' using errcode = '22023';
  end if;
  -- Use the claim and progress lock order. Do not reopen a request after cutoff.
  select * into v_control from private.game_data_purge_control where singleton for update;
  if not found or v_control.arm_id is null or v_control.armed_until is null
     or v_control.armed_until <= clock_timestamp() then return false; end if;
  perform 1 from private.game_data_purge_requests
  where id = p_request_id and confirmed_arm_id = v_control.arm_id for update;
  if not found then return false; end if;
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
