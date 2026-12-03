DO $resume$ DECLARE j bigint; BEGIN
 SELECT jobid INTO STRICT j FROM cron.job WHERE jobname='econovaria-game-data-purge-scheduler-v1' AND NOT active AND command LIKE '%https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/game-data-purger%';
 PERFORM cron.alter_job(j,active:=true);
 IF NOT EXISTS(SELECT FROM cron.job WHERE jobid=j AND active) THEN RAISE EXCEPTION 'Purge schedule did not resume'; END IF;
END $resume$;
