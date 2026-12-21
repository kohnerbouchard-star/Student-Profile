-- Included inside the install transaction. HOST is psql's connected host.
-- Reject other hosted projects even when the supplied release identity is valid.
SELECT pg_catalog.set_config('staging_admission.install_host', :'HOST', true);
DO $target$
DECLARE host text := current_setting('staging_admission.install_host');
BEGIN
  IF current_database() <> 'postgres' OR NOT (
    (host = 'db.hyagywlfurjjscsfxhkr.supabase.co' AND inet_server_addr() IS NOT NULL AND
      EXISTS (SELECT FROM pg_catalog.pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl))
    OR (host ~ '^/tmp/stage-admit\.[A-Za-z0-9]+$' AND inet_server_addr() IS NULL)
  ) THEN RAISE EXCEPTION 'Unrecognized staging admission installation target'; END IF;
END $target$;
