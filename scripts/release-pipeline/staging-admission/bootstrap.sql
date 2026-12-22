-- Separate bootstrap artifact for review. Never part of the application migration ledger.
-- psql inputs: project_ref, binding (digest of the protected preparation identity).
\set ON_ERROR_STOP on
BEGIN;
\ir install-target.sql
CREATE SCHEMA staging_admission;
REVOKE ALL ON SCHEMA staging_admission FROM PUBLIC;
CREATE ROLE staging_admission_app NOLOGIN;
CREATE ROLE staging_admission_inspector NOLOGIN;
CREATE TABLE staging_admission.fence (
  singleton boolean PRIMARY KEY CHECK (singleton),
  project_ref text NOT NULL CHECK (project_ref = 'hyagywlfurjjscsfxhkr'),
  binding text NOT NULL CHECK (binding ~ '^[0-9a-f]{64}$'),
  closed boolean NOT NULL
);
INSERT INTO staging_admission.fence VALUES (true, :'project_ref', :'binding', true);
CREATE TABLE staging_admission.activity (
  token uuid PRIMARY KEY,
  principal name NOT NULL,
  admitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- REST requests (also read-only GET and RPC transactions) and new app leases cross
-- the same transaction barrier. Re-read the committed row AFTER acquiring the lock.
CREATE FUNCTION staging_admission.check_open(expected text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'admission unavailable' USING ERRCODE = 'PT503';
  END IF;
  PERFORM pg_advisory_xact_lock_shared(183606, 1163);
  IF NOT EXISTS (SELECT FROM staging_admission.fence WHERE singleton AND NOT closed AND binding = expected) THEN
    RAISE EXCEPTION 'admission unavailable' USING ERRCODE = 'PT503';
  END IF;
END $$;

CREATE FUNCTION staging_admission.rest_check() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM staging_admission.check_open(current_setting('staging_admission.binding', true));
END $$;

CREATE FUNCTION staging_admission.enter(expected text, caller text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE lease uuid := gen_random_uuid();
BEGIN
  IF caller IS NULL OR session_user <> 'admit_' || caller THEN
    RAISE EXCEPTION 'caller mismatch';
  END IF;
  PERFORM staging_admission.check_open(expected);
  INSERT INTO staging_admission.activity VALUES (lease, session_user, clock_timestamp());
  RETURN lease;
END $$;

CREATE FUNCTION staging_admission.finish(lease uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  DELETE FROM staging_admission.activity WHERE token = lease AND principal = session_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown admission'; END IF;
END $$;

-- Commit this monotonic state change first. A separate inspector transaction
-- waits on the exclusive barrier and checks all durable leases.
CREATE FUNCTION staging_admission.close(expected text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  UPDATE staging_admission.fence SET closed = true WHERE singleton AND binding = expected;
  IF NOT FOUND THEN RAISE EXCEPTION 'wrong release'; END IF;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA staging_admission FROM PUBLIC;
GRANT USAGE ON SCHEMA staging_admission TO staging_admission_app, staging_admission_inspector;
GRANT EXECUTE ON FUNCTION staging_admission.enter(text,text), staging_admission.finish(uuid) TO staging_admission_app;
GRANT SELECT ON staging_admission.fence, staging_admission.activity TO staging_admission_inspector;
COMMIT;
