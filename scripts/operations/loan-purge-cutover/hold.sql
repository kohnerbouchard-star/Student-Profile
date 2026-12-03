BEGIN;
SET LOCAL lock_timeout='5s';
\ir baseline.sql
DO $hold$ DECLARE j bigint; BEGIN
 SELECT jobid INTO STRICT j FROM cron.job WHERE jobname='econovaria-game-data-purge-scheduler-v1' AND active AND command LIKE '%https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/game-data-purger%';
 PERFORM cron.alter_job(j,active:=false);
 IF NOT EXISTS(SELECT FROM cron.job WHERE jobid=j AND NOT active) THEN RAISE EXCEPTION 'Purge schedule did not stop'; END IF;
END $hold$;
COMMIT;
