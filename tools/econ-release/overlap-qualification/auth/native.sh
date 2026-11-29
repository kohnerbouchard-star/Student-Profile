#!/bin/sh
set -eu
test "$(id -un)" = postgres
awk 'NR>1 {exit 1}' /proc/net/route
for device in /sys/class/net/*; do test -d "$device" || continue; test "${device##*/}" = lo || test "$(cat "$device/operstate")" = down; done
unset PGPASSWORD PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE
b=$(mktemp -d)
export PGDATA="$b/db" PGHOST="$b" PGPORT=55499 PGUSER=postgres PGDATABASE=postgres
trap 'pg_ctl -w -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || :; rm -rf "$b"' EXIT
initdb -A trust -U postgres --no-locale --encoding UTF8 >/dev/null
pg_ctl -D "$PGDATA" -l "$b/server.log" -o "-p $PGPORT -k $b -c listen_addresses=''" -w start >/dev/null
p(){ psql -X -w -qAt -v ON_ERROR_STOP=1 "$@"; }
p -f /fixture/fixture.sql -f /fixture/observe-reset.sql >/dev/null
f="public.observe_staff_reset_commit_v1"
r="'30000000-0000-4000-8000-000000000000'"
u="'20000000-0000-4000-8000-000000000000'"
wrong="'40000000-0000-4000-8000-000000000000'"
test "$(p -c "set role service_role; begin read only; select $f($r,$u)->>'security_version'; commit;")" = 42
test "$(p -c "set role service_role; select $f($r,$wrong) is null")" = t
test "$(p -c "set role service_role; select $f($wrong,$u) is null")" = t
test "$(p -c "select security_version from public.staff_users")" = 42
for role in anon authenticated; do
  if p -c "set role $role; select $f($r,$u)" > "$b/out" 2> "$b/err"; then exit 1; fi
  grep -q 'permission denied for function observe_staff_reset_commit_v1' "$b/err"
done
p -c "update public.staff_users set permission_version=18" >/dev/null
test "$(p -c "set role service_role; select $f($r,$u) is null")" = t
p -c "update public.staff_users set permission_version=17; update staff_bff_recovery.resets set phase='pending'" >/dev/null
test "$(p -c "set role service_role; select $f($r,$u) is null")" = t
echo 'PASS read-only receipt; rejects untracked subject, drift, pending state, and browser roles'
