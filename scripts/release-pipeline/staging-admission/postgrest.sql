-- Separate reviewed installation step, in the target database. Never silently
-- replace an existing pre-request policy. Also inspect external PGRST_* config.
\set ON_ERROR_STOP on
BEGIN;
\ir install-target.sql
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT FROM staging_admission.fence WHERE closed AND singleton)
     OR EXISTS (
       SELECT FROM pg_catalog.pg_db_role_setting s, unnest(s.setconfig) item
       WHERE (s.setrole = 0 OR s.setrole = 'authenticator'::regrole)
         AND (s.setdatabase = 0 OR s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()))
         AND item LIKE 'pgrst.db_pre_request=%'
     ) THEN RAISE EXCEPTION 'Staging fence or existing REST policy requires review'; END IF;
END $guard$;
-- Managed role defaults can include explicit ACLs in addition to PUBLIC.
REVOKE ALL ON ALL TABLES IN SCHEMA staging_admission FROM anon, authenticated, service_role, authenticator;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA staging_admission FROM anon, authenticated, service_role, authenticator;
GRANT USAGE ON SCHEMA staging_admission TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION staging_admission.rest_check() TO anon, authenticated, service_role;
SELECT format('ALTER ROLE authenticator IN DATABASE %I SET staging_admission.binding = %L', current_database(),binding)
FROM staging_admission.fence WHERE singleton
\gexec
SELECT format('ALTER ROLE authenticator IN DATABASE %I SET pgrst.db_pre_request = %L',
  current_database(),'staging_admission.rest_check')
\gexec
COMMIT;
