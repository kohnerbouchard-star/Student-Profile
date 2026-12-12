begin;

-- A receipt lookup can observe a completed command, but never reserves its key
-- or prevents an original request that is still in flight from committing.
create function public.admin_read_attendance_scan_receipt_v1(
  p_game_session_id uuid,
  p_staff_user_id uuid,
  p_scan_receipt_ref text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_response jsonb;
  v_target_id uuid;
  v_attendance jsonb;
  v_attendance_status text;
  v_scanner_day text;
  v_clock_text text;
  v_clock timestamptz;
  v_created boolean;
  v_reward numeric;
  v_currency text;
  v_timezone text;
  v_display_name text;
begin
  if p_game_session_id is null or p_staff_user_id is null
     or coalesce(p_scan_receipt_ref, '') !~ '^asr_[0-9a-f]{32}$' then
    return null;
  end if;

  -- The existing (staff_user_id, idempotency_key) constraint bounds the read.
  select request.response_body, request.target_id
  into v_response, v_target_id
  from private.admin_mutation_requests as request
  join public.game_sessions as game
    on game.id = request.game_session_id
   and game.owner_staff_user_id = request.staff_user_id
  where request.staff_user_id = p_staff_user_id
    and request.game_session_id = p_game_session_id
    and request.idempotency_key = p_scan_receipt_ref
    and request.operation = 'attendance.scan'
    and request.status = 'completed'
    and request.response_status = 200
    and request.completed_at is not null
    and request.target_type = 'player_attendance_record';

  if not found or v_target_id is null then
    return null;
  end if;

  v_attendance := v_response -> 'attendance';
  if jsonb_typeof(v_attendance) is distinct from 'object'
     or (v_attendance ->> 'attendance_id') is distinct from v_target_id::text
     or jsonb_typeof(v_attendance -> 'was_created') is distinct from 'boolean'
     or jsonb_typeof(v_attendance -> 'reward_amount') is distinct from 'number'
     or jsonb_typeof(v_response #> '{context,player,displayName}') is distinct from 'string'
     or jsonb_typeof(v_response #> '{context,timezone}') is distinct from 'string' then
    return null;
  end if;

  v_attendance_status := coalesce(v_attendance ->> 'attendance_status', '');
  v_scanner_day := coalesce(v_attendance ->> 'attendance_date', '');
  v_created := (v_attendance ->> 'was_created')::boolean;
  v_reward := (v_attendance ->> 'reward_amount')::numeric;
  v_currency := coalesce(v_attendance ->> 'currency_code', '');
  v_display_name := v_response #>> '{context,player,displayName}';
  v_timezone := v_response #>> '{context,timezone}';
  if v_attendance_status not in ('present', 'late', 'absent', 'excused')
     or v_scanner_day !~ '^\d{4}-\d{2}-\d{2}$'
     or not pg_input_is_valid(v_scanner_day, 'date')
     or v_currency !~ '^[A-Z0-9]{3,16}$'
     or v_reward < 0
     or (not v_created and v_reward <> 0)
     or (v_reward > 0 and (
       jsonb_typeof(v_attendance -> 'ledger_entry_id') is distinct from 'string'
       or not pg_input_is_valid(v_attendance ->> 'ledger_entry_id', 'uuid')
     ))
     or (v_reward = 0 and jsonb_typeof(v_attendance -> 'ledger_entry_id') is distinct from 'null')
     or (v_created and v_attendance_status not in ('present', 'late'))
     or btrim(v_display_name) = '' or char_length(v_display_name) > 240
     or v_display_name ~ '[[:cntrl:]]'
     or v_timezone !~ '^[A-Za-z0-9_+/-]{1,128}$' then
    return null;
  end if;

  if jsonb_typeof(v_attendance -> 'clocked_in_at') = 'string' then
    v_clock_text := v_attendance ->> 'clocked_in_at';
    if v_clock_text !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$'
       or not pg_input_is_valid(v_clock_text, 'timestamp with time zone') then
      return null;
    end if;
    v_clock := v_clock_text::timestamptz;
  elsif v_created or jsonb_typeof(v_attendance -> 'clocked_in_at') is distinct from 'null' then
    return null;
  end if;

  -- Deliberately project from the saved response instead of reading the current
  -- Player or attendance row, which may have been corrected since this scan.
  return jsonb_build_object(
    'player', jsonb_build_object('displayName', v_display_name),
    'attendance', jsonb_build_object(
      'status', v_attendance_status,
      'attendanceDate', v_scanner_day,
      'clockedInAt', to_char(v_clock at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'wasCreated', v_created,
      'timezone', v_timezone
    ),
    'reward', jsonb_build_object('amount', v_reward, 'currencyCode', v_currency)
  );
end;
$function$;

revoke all on function public.admin_read_attendance_scan_receipt_v1(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_read_attendance_scan_receipt_v1(uuid, uuid, text)
  to service_role;

commit;
