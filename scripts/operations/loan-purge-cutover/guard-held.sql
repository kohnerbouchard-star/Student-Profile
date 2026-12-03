DO $guard$ BEGIN
 IF NOT ((SELECT count(*) FROM cron.job WHERE jobname='econovaria-game-data-purge-scheduler-v1' AND NOT active AND command LIKE '%https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/game-data-purger%')=1
 AND (SELECT count(*) FROM cron.job WHERE command LIKE '%/functions/v1/game-data-purger%')=1
 AND NOT EXISTS(SELECT FROM cron.job_run_details r JOIN cron.job j ON j.jobid=r.jobid WHERE j.jobname='econovaria-game-data-purge-scheduler-v1' AND r.end_time IS NULL)
 AND NOT EXISTS(SELECT FROM net.http_request_queue WHERE split_part(url,'?',1)='https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/game-data-purger')
 AND EXISTS(SELECT FROM private.game_data_purge_control WHERE singleton AND environment_name='production' AND r2_bucket_name IS NOT NULL AND r2_bucket_name<>'econovaria-stock-history-staging' AND arm_id IS NULL AND armed_until IS NULL)
 AND NOT EXISTS(SELECT FROM private.game_data_purge_requests WHERE status NOT IN ('completed','cancelled','failed'))) THEN RAISE EXCEPTION 'Production purge hold no longer intact'; END IF;
END $guard$;
