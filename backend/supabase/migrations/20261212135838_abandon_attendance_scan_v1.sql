begin;

create function private.is_abandoned_attendance_scan_v1(
  p_request private.admin_mutation_requests,
  p_game_session_id uuid
)
returns boolean
language sql
immutable
security invoker
set search_path = pg_catalog, pg_temp
as $function$
  select p_request.game_session_id = p_game_session_id
    and p_request.operation = 'attendance.scan.abandon'
    and p_request.idempotency_key ~ '^asr_[0-9a-f]{32}$'
    and p_request.status = 'completed'
    and p_request.response_status = 200
    and p_request.completed_at is not null
    and p_request.target_type is null
    and p_request.target_id is null
    and p_request.response_body = '{"abandoned":true}'::jsonb
$function$;

revoke all on function private.is_abandoned_attendance_scan_v1(private.admin_mutation_requests, uuid)
  from public, anon, authenticated, service_role;

-- Amend only the existing owner branches. Their ABI and ordinary idempotency
-- behavior remain the same. A prior writer also treats the reserved operation
-- as an idempotency conflict, so it cannot record after the fence.
do $migration$
declare
  v_owner record;
  v_oid oid;
  v_definition text;
begin
  for v_owner in select * from (values
    (
      'private.begin_admin_mutation_v1(uuid,uuid,text,text,jsonb)',
      $old$  if found then
    if v_existing.game_session_id <> p_game_session_id
$old$,
      $new$  if found then
    if v_operation = 'attendance.scan'
       and private.is_abandoned_attendance_scan_v1(v_existing, p_game_session_id) then
      raise exception 'ADMIN_ATTENDANCE_SCAN_ABANDONED' using errcode = 'PT409';
    end if;
    if v_existing.game_session_id <> p_game_session_id
$new$
    ),
    (
      'public.admin_read_mutation_replay_v1(uuid,uuid,text,text,jsonb)',
      $old$  if v_existing.game_session_id <> p_game_session_id
$old$,
      $new$  if v_operation = 'attendance.scan'
     and private.is_abandoned_attendance_scan_v1(v_existing, p_game_session_id) then
    raise exception 'ADMIN_ATTENDANCE_SCAN_ABANDONED' using errcode = 'PT409';
  end if;
  if v_existing.game_session_id <> p_game_session_id
$new$
    ),
    (
      'public.admin_read_attendance_scan_receipt_v1(uuid,uuid,text)',
      $old$    and request.operation = 'attendance.scan'
    and request.status = 'completed'
    and request.response_status = 200
    and request.completed_at is not null
    and request.target_type = 'player_attendance_record';

  if not found or v_target_id is null then
    return null;
  end if;
$old$,
      $new$    and (
      private.is_abandoned_attendance_scan_v1(request, p_game_session_id)
      or (
        request.operation = 'attendance.scan'
        and request.status = 'completed'
        and request.response_status = 200
        and request.completed_at is not null
        and request.target_type = 'player_attendance_record'
        and request.target_id is not null
      )
    );

  if not found then
    return null;
  end if;
  if v_target_id is null then
    return '{"abandoned":true}'::jsonb;
  end if;
$new$
    )
  ) as owner(signature, old_source, new_source)
  loop
    v_oid := pg_catalog.to_regprocedure(v_owner.signature);
    if v_oid is null then
      raise exception 'ATTENDANCE_SCAN_ABANDON_OWNER_MISSING: %', v_owner.signature;
    end if;
    v_definition := pg_catalog.pg_get_functiondef(v_oid);
    if (length(v_definition) - length(replace(v_definition, v_owner.old_source, '')))
       <> length(v_owner.old_source)
       or strpos(v_definition, 'private.is_abandoned_attendance_scan_v1') > 0
       or (v_owner.signature like 'private.begin_admin_mutation_v1(%'
         and strpos(v_definition, 'hashtextextended(p_staff_user_id::text || '':'' || v_key, 260805)') = 0) then
      raise exception 'ATTENDANCE_SCAN_ABANDON_OWNER_DRIFT: %', v_owner.signature;
    end if;

    execute replace(v_definition, v_owner.old_source, v_owner.new_source);
  end loop;
end;
$migration$;

create function public.admin_abandon_attendance_scan_v1(
  p_game_session_id uuid,
  p_staff_user_id uuid,
  p_scan_receipt_ref text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_abandoned constant jsonb := '{"abandoned":true}'::jsonb;
begin
  if p_game_session_id is null or p_staff_user_id is null
     or coalesce(p_scan_receipt_ref, '') !~ '^asr_[0-9a-f]{32}$' then
    return null;
  end if;

  -- Reuse the writer's Staff/key lock and take it before any ledger decision.
  -- At READ COMMITTED a waiting call sees the original transaction's outcome.
  perform pg_advisory_xact_lock(
    hashtextextended(p_staff_user_id::text || ':' || p_scan_receipt_ref, 260805)
  );

  perform 1
  from public.game_sessions as game
  where game.id = p_game_session_id and game.owner_staff_user_id = p_staff_user_id
  for share;
  if not found then
    return null;
  end if;

  perform 1
  from private.admin_mutation_requests as request
  where request.staff_user_id = p_staff_user_id
    and request.idempotency_key = p_scan_receipt_ref;
  if found then
    -- An incomplete, malformed, or foreign record cannot authorize a fence.
    return public.admin_read_attendance_scan_receipt_v1(
      p_game_session_id, p_staff_user_id, p_scan_receipt_ref
    );
  end if;

  insert into private.admin_mutation_requests (
    staff_user_id, game_session_id, operation, idempotency_key, request_fingerprint,
    status, response_status, response_body, completed_at
  ) values (
    p_staff_user_id, p_game_session_id, 'attendance.scan.abandon', p_scan_receipt_ref,
    private.admin_mutation_fingerprint_v1(p_game_session_id, 'attendance.scan.abandon', '{}'::jsonb),
    'completed', 200, v_abandoned, clock_timestamp()
  )
  on conflict on constraint admin_mutation_requests_staff_key_unique do nothing;

  -- If the existing key was invisible to an older snapshot, never report a
  -- fence unless this transaction got the ledger row.
  if not found then
    return null;
  end if;
  return v_abandoned;
end;
$function$;

revoke all on function public.admin_abandon_attendance_scan_v1(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_abandon_attendance_scan_v1(uuid, uuid, text)
  to service_role;

commit;
