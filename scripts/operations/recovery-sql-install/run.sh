#!/usr/bin/env bash
set -euo pipefail
mode="$1"
here=scripts/operations/recovery-sql-install
p1=backend/supabase/migrations/20261005212732_system_account_recovery_v1.sql
p2=backend/supabase/migrations/20261007221252_system_account_recovery_targets_v2.sql
h1=12360e4d7319deba8af5cb68e484b38ecd233288
h2=6b3b35902b36b6763c4f4dd7ac91b35d325dca95
test "$(git hash-object "$p1")" = "$h1"
test "$(git hash-object "$p2")" = "$h2"
test "$(head -n 1 "$p1")" = 'begin;'
test "$(head -n 1 "$p2")" = 'begin;'
test "$(tail -n 1 "$p1")" = 'commit;'
test "$(tail -n 1 "$p2")" = 'commit;'
if [[ "$mode" == source-contract ]]; then
  bash -n "$here/run.sh"
  echo "Both immutable migration blobs verified. No production access."
  exit 0
fi
[[ "$mode" == inspect || "$mode" == install-inactive ]]
if [[ "$mode" == install-inactive ]]; then
  [[ "$CONFIRMATION" == 'RECOVERY SQL ONLY PRODUCTION' ]]
fi
node scripts/release-integrity/cli.mjs validate-db-url --url-env SUPABASE_DB_URL --expected-project-ref cgiukdjwicykrmtkhudh
node -e 'const u=new URL(process.env.SUPABASE_DB_URL); const s=u.searchParams.get("sslmode"); if((s&&s!=="verify-full")||u.searchParams.has("sslrootcert")||u.searchParams.has("options"))process.exit(1);'
test "$PGSSLMODE" = verify-full
test -r "$PGSSLROOTCERT"
db() { psql "$SUPABASE_DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
if [[ "$mode" == inspect ]]; then
  { printf 'BEGIN READ ONLY;\n'; cat "$here/prerequisites.sql"; printf 'ROLLBACK;\n'; } | db
  echo 'Production prerequisites verified. No migration applied.'
  exit 0
fi
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
{
  printf "BEGIN;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='60s';\nLOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE;\n"
  cat "$here/prerequisites.sql"
  sed '1d;$d' "$p1"
  sed '1d;$d' "$p2"
  cat "$here/postconditions.sql"
  printf "INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('20261005212732','system_account_recovery_v1',ARRAY['%s@%s']),('20261007221252','system_account_recovery_targets_v2',ARRAY['%s@%s']);\nCOMMIT;\n" "$p1" "$h1" "$p2" "$h2"
} > "$tmp"
db -f "$tmp"
echo 'Both migration records committed; recovery is unbound and inactive.'
