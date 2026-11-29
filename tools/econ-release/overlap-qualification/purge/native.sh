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
p -f /fixture/fixture.sql -f /fixture/live-recorders.sql >/dev/null
r="'10000000-0000-4000-8000-000000000000'"
db="'10000000-0000-4000-8000-000000000001'"
checkstate(){ test "$(p -c "select status from private.game_data_purge_requests where id=$1")" = "$2"; }
if p -c "select public.record_game_data_purge_r2_progress_v1($r,'synthetic/game_session=20000000-0000-4000-8000-000000000000/',1,10,true)" > "$b/out" 2> "$b/err"; then exit 1; fi
grep -q GAME_PURGE_R2_BINDING_MISMATCH "$b/err"
checkstate "$r" r2_deleting
test "$(p -c "select public.record_game_data_purge_failure_v1($r,'r2','synthetic late reply')")" = t
checkstate "$r" confirmed
test "$(p -c "select public.record_game_data_purge_failure_v1($db,'db','synthetic late reply')")" = t
checkstate "$db" r2_deleted
echo 'OBSERVED exact old progress refuses after cutoff but exact failure still mutates both synthetic request types'
p -c "update private.game_data_purge_requests set status=case when id=$r then 'r2_deleting' else 'db_deleting' end,last_error=null" >/dev/null
p -f /fixture/fenced-failure.sql >/dev/null
test "$(p -c "select public.record_game_data_purge_failure_v1($r,'r2','late')")" = f
test "$(p -c "select public.record_game_data_purge_failure_v1($db,'db','late')")" = f
checkstate "$r" r2_deleting; checkstate "$db" db_deleting
test "$(p -c 'select count(*) from private.game_data_purge_requests where last_error is not null')" = 0
p -c "update private.game_data_purge_control set arm_id='40000000-0000-4000-8000-000000000000',armed_until=clock_timestamp()+interval '1 minute'" >/dev/null
test "$(p -c "select public.record_game_data_purge_failure_v1($r,'r2','late')")" = f
p -c "update private.game_data_purge_control set arm_id='30000000-0000-4000-8000-000000000000',armed_until=clock_timestamp()-interval '1 second'" >/dev/null
test "$(p -c "select public.record_game_data_purge_failure_v1($r,'r2','expired')")" = f
p -c "update private.game_data_purge_control set armed_until=clock_timestamp()+interval '1 minute'" >/dev/null
test "$(p -c "select public.record_game_data_purge_failure_v1($r,'r2','current')")" = t
checkstate "$r" confirmed
echo 'PASS proposed fence refuses disarmed, expired and mismatched generation calls, preserves normal armed behavior'
p -c "update private.game_data_purge_requests set status='r2_deleting',last_error=null where id=$r" >/dev/null
cat > "$b/disarm-race.sql" <<'SQL'
begin;
set local statement_timeout='8s';
update private.game_data_purge_control set arm_id=null,armed_until=null where singleton;
select pg_advisory_xact_lock(582301);
do $$
begin
  for n in 1..80 loop
    perform pg_stat_clear_snapshot();
    if exists(select 1 from pg_stat_activity where application_name='synthetic_late_reporter' and wait_event_type='Lock') then return; end if;
    perform pg_sleep(0.07);
  end loop;
  raise exception 'synthetic reporter never waited for cutoff lock';
end $$;
commit;
SQL
p -f "$b/disarm-race.sql" > "$b/disarm.log" & race=$!
i=0
while test "$(p -c "select exists(select 1 from pg_locks where locktype='advisory' and objid=582301 and granted)")" != t; do
  i=$((i+1)); test "$i" -lt 40; sleep .05
done
test "$(PGAPPNAME=synthetic_late_reporter p -c "set statement_timeout='8s'; select public.record_game_data_purge_failure_v1($r,'r2','race')")" = f
wait "$race"
checkstate "$r" r2_deleting
echo 'PASS concurrent recorder waited for cutoff, then refused old write'
