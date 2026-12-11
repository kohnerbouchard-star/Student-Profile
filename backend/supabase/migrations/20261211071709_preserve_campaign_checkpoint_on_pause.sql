-- Paused campaigns are excluded by the scheduler even when they keep a
-- checkpoint. Resume can use that original instant without a new schedule.
begin;
set local lock_timeout = '5s';

do $migration$
declare
  v_function oid := pg_catalog.to_regprocedure(
    'public.control_campaign_instance_atomic_v1(uuid,text,bigint,text,text,uuid,text,timestamp with time zone)'
  );
  v_definition text;
  v_old constant text := $old$set status = 'paused',
        paused_at = p_occurred_at,
        scheduled_at = null,
        revision = campaign_instances.revision + 1$old$;
  v_new constant text := $new$set status = 'paused',
        paused_at = p_occurred_at,
        revision = campaign_instances.revision + 1$new$;
  v_emergency_clear constant text := $emergency$set status = 'emergency_disabled',
        disabled_at = p_occurred_at,
        scheduled_at = null,
        revision = campaign_instances.revision + 1$emergency$;
  v_old_count integer;
  v_new_count integer;
begin
  if v_function is null then
    raise exception 'CAMPAIGN_CONTROL_PAUSE_FUNCTION_MISSING';
  end if;

  v_definition := pg_catalog.pg_get_functiondef(v_function);
  if position(v_emergency_clear in v_definition) = 0
    or position($conflict$raise exception 'CAMPAIGN_REVISION_CONFLICT' using errcode = 'PT409';$conflict$ in v_definition) = 0
  then
    raise exception 'CAMPAIGN_CONTROL_PAUSE_PREREQUISITE_DRIFT';
  end if;

  v_old_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  v_new_count := (length(v_definition) - length(replace(v_definition, v_new, ''))) / length(v_new);
  if v_old_count = 1 and v_new_count = 0 then
    execute replace(v_definition, v_old, v_new);
  elsif v_old_count <> 0 or v_new_count <> 1 then
    raise exception 'CAMPAIGN_CONTROL_PAUSE_SOURCE_DRIFT: % old, % new', v_old_count, v_new_count;
  end if;
end;
$migration$;

commit;
