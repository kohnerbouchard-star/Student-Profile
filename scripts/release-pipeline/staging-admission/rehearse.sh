#!/usr/bin/env bash
# Disposable cluster only. All service URLs and role credentials are local fixtures.
set -euo pipefail
cd "$(dirname "$0")"
unset PGHOST PGDATABASE PGUSER PGPORT PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS PGSSLMODE
fixture=$(mktemp -d /tmp/stage-admit.XXXXXXXX)
export PGHOST="$fixture" PGPORT=5432 PGDATABASE=postgres PGUSER=postgres
# libpq resolves connection parameters from the environment independently of
# PGHOST. Give every psql call only the fixture's explicit socket and identity.
fixture_psql() {
  env -i PATH="$PATH" LC_ALL=C PGPASSFILE=/dev/null psql -X --no-password \
    --host="$fixture" --port=5432 --username=postgres --dbname=postgres "$@"
}
pgr_pid=''
cleanup() {
  if test -n "$pgr_pid"; then kill "$pgr_pid" 2>/dev/null || true; wait "$pgr_pid" 2>/dev/null || true; fi
  if test -f "$fixture/data/postmaster.pid"; then pg_ctl -D "$fixture/data" -m immediate -w stop >/dev/null; fi
  rm -rf -- "$fixture"
}
trap cleanup EXIT
initargs=()
if test -n "${PG_SHARE:-}"; then initargs+=(-L "$PG_SHARE"); fi
initdb -D "$fixture/data" -U postgres -A trust --no-locale ${initargs[@]+"${initargs[@]}"} > "$fixture/init.log"
pg_ctl -D "$fixture/data" -o "-k $fixture -p 5432 -c listen_addresses='' -c unix_socket_permissions=0700" -l "$fixture/postgres.log" -w start >/dev/null
fixture_psql -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE authenticator LOGIN NOINHERIT;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
GRANT anon, authenticated, service_role TO authenticator;
CREATE TABLE public.marker(id integer PRIMARY KEY);
GRANT SELECT,INSERT ON public.marker TO anon,authenticated,service_role;
CREATE VIEW public.marker_view AS SELECT id FROM public.marker;
GRANT SELECT ON public.marker_view TO anon,authenticated,service_role;
CREATE FUNCTION public.work() RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS 'SELECT 7';
CREATE FUNCTION public.busy() RETURNS integer LANGUAGE plpgsql AS $$
BEGIN PERFORM pg_advisory_xact_lock(283606,1); RETURN 7; END $$;
SQL
export FIXTURE_BINDING=$(node --input-type=module -e "import {binding} from './fixture-identity.mjs'; console.log(binding)")
fixture_psql -v project_ref=hyagywlfurjjscsfxhkr -v binding="$FIXTURE_BINDING" -f bootstrap.sql >/dev/null
fixture_psql -f postgrest.sql >/dev/null
callers=$(node --input-type=module -e "import {callers} from './fixture-identity.mjs'; console.log(JSON.stringify(callers))")
fixture_psql -v ON_ERROR_STOP=1 -v callers="$callers" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN IN ROLE staging_admission_app', 'admit_' || id)
FROM jsonb_array_elements_text(:'callers'::jsonb) ids(id)
\gexec
CREATE ROLE fixture_migration_reader LOGIN;
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text NOT NULL);
INSERT INTO supabase_migrations.schema_migrations VALUES ('1', 'first_fixture'), ('2', 'second_fixture');
GRANT USAGE ON SCHEMA supabase_migrations TO fixture_migration_reader;
GRANT SELECT ON supabase_migrations.schema_migrations TO fixture_migration_reader;
CREATE ROLE admission_observer LOGIN IN ROLE staging_admission_inspector;
SQL
export PGRST_DB_URI="postgresql://authenticator@/postgres?host=$fixture&port=5432"
export PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1
export PGRST_SERVER_PORT=$(node -e "let s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
export PGRST_JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
env -i PATH="$PATH" PGRST_DB_URI="$PGRST_DB_URI" PGRST_DB_SCHEMAS="$PGRST_DB_SCHEMAS" \
  PGRST_DB_ANON_ROLE="$PGRST_DB_ANON_ROLE" PGRST_SERVER_HOST="$PGRST_SERVER_HOST" \
  PGRST_SERVER_PORT="$PGRST_SERVER_PORT" PGRST_JWT_SECRET="$PGRST_JWT_SECRET" postgrest > "$fixture/postgrest.log" 2>&1 &
pgr_pid=$!
node rehearsal.mjs || { tail -12 "$fixture/postgrest.log"; exit 1; }
pg_ctl -D "$fixture/data" -m fast -w stop >/dev/null
node rehearsal.mjs --store-unavailable
pg_ctl -D "$fixture/data" -w start -l "$fixture/postgres.log" -o "-k $fixture -p 5432 -c listen_addresses='' -c unix_socket_permissions=0700" >/dev/null
node rehearsal.mjs --after-restart
