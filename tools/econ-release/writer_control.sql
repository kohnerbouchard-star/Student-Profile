-- Install only by a separately authorized control owner, in the approved target.
-- psql -v writer=... -v inspector=... -v issuer=... ; all three roles are distinct.
-- Enrollment of target_identity and issuance of an admission are separate operations.
-- This schema does not issue permits, change existing grants, or migrate app data.
BEGIN;
CREATE SCHEMA econ_release;
REVOKE ALL ON SCHEMA econ_release FROM PUBLIC;
CREATE TABLE econ_release.target_identity (
    singleton boolean PRIMARY KEY CHECK (singleton),
    environment text NOT NULL,
    project text NOT NULL,
    writer_role name NOT NULL,
    inspector_role name NOT NULL CHECK (inspector_role <> writer_role)
);
CREATE TABLE econ_release.admission (
    request text PRIMARY KEY CHECK (request ~ '^[0-9a-f]{64}$'),
    environment text NOT NULL, project text NOT NULL,
    source text NOT NULL CHECK (source ~ '^[0-9a-f]{40}$'),
    package_id text NOT NULL CHECK (package_id ~ '^[0-9a-f]{64}$'),
    prior_ledger_sha256 text NOT NULL CHECK (prior_ledger_sha256 ~ '^[0-9a-f]{64}$'),
    prior_source_count integer NOT NULL CHECK (prior_source_count >= 0),
    prefix_sha256 text NOT NULL CHECK (prefix_sha256 ~ '^[0-9a-f]{64}$'),
    mode text NOT NULL CHECK (mode IN ('compatible', 'maintenance')),
    issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
    CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '1 hour')
);
CREATE TABLE econ_release.attempt (
    request text PRIMARY KEY REFERENCES econ_release.admission(request),
    project text NOT NULL, package_id text NOT NULL,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ledger_sha256 text CHECK (ledger_sha256 ~ '^[0-9a-f]{64}$'),
    -- Only the independent recovery owner may close a definitely rolled-back attempt.
    closed_at timestamptz CHECK (closed_at IS NULL OR ledger_sha256 IS NULL)
);
CREATE UNIQUE INDEX release_open_attempt ON econ_release.attempt(project)
    WHERE ledger_sha256 IS NULL AND closed_at IS NULL;
CREATE UNIQUE INDEX release_single_commit ON econ_release.attempt(project,package_id)
    WHERE ledger_sha256 IS NOT NULL;
-- Pin this immutable admission through the write transaction even if its
-- custodian concurrently attempts administrative revocation.
CREATE FUNCTION econ_release.lock_admission(text) RETURNS text
    LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
    AS 'SELECT a.request FROM econ_release.admission a WHERE a.request = $1 FOR SHARE';
REVOKE ALL ON FUNCTION econ_release.lock_admission(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION econ_release.lock_admission(text) TO :"writer";
GRANT USAGE ON SCHEMA econ_release TO :"writer", :"inspector", :"issuer";
GRANT SELECT ON ALL TABLES IN SCHEMA econ_release TO :"writer", :"inspector";
GRANT INSERT (request,project,package_id), UPDATE (ledger_sha256) ON econ_release.attempt TO :"writer";
GRANT INSERT ON econ_release.admission TO :"issuer";
COMMIT;
