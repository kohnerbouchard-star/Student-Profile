#!/usr/bin/env bash
# Run on an isolated runner. The fixed project ID is also used by the repository
# catalog probes, so refuse an existing stack before taking ownership of it.
set -euo pipefail
cli=node_modules/.bin/supabase
work=$(mktemp -d)
containers=$(docker ps -a --format '{{.Names}}')
if grep -Eq '^supabase_.*_econovaria$' <<<"$containers"; then
  echo 'An Econovaria disposable stack already exists on this Docker host.' >&2
  exit 1
fi
test -x "$cli"
trap '"$cli" stop --workdir backend --no-backup >/dev/null' EXIT
"$cli" start --workdir backend --exclude studio,imgproxy,storage-api,edge-runtime,logflare,vector,supavisor,gotrue,postgrest,realtime,kong,mailpit,postgres-meta
probes=scripts/operations/live-migration-reconciliation
for pass in 1 2; do
  "$cli" db reset --workdir backend --local
  for query in export-effective-schema-v2 export-runtime-catalog-v2; do
    docker exec -i supabase_db_econovaria psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 \
      < "$probes/$query.sql" > "$work/$query-$pass.json"
  done
done
for query in export-effective-schema-v2 export-runtime-catalog-v2; do
  node "$probes/compare-schema-snapshots.mjs" --left "$work/$query-1.json" --right "$work/$query-2.json"
done
"$cli" db lint --workdir backend --local --level warning
