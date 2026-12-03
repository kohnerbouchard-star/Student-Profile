#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
d=scripts/operations/loan-purge-cutover
mode="$1"
case "$mode" in qualify-bundles|apply-loan-purge) ;; *) exit 2;; esac
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_REF" == refs/heads/main ]]
[[ "$PRODUCTION_PROJECT_REF" == cgiukdjwicykrmtkhudh ]]
[[ -n "$SUPABASE_DB_URL" && -n "$SUPABASE_ACCESS_TOKEN" ]]
if [[ "$mode" == apply-loan-purge && "$LOAN_PURGE_CONFIRM" != 'LOAN PURGE 460 PRODUCTION' ]]; then
  echo 'Explicit Loan Purge write confirmation missing.' >&2; exit 2
fi
node scripts/release-integrity/cli.mjs validate-db-url --url-env SUPABASE_DB_URL --expected-project-ref "$PRODUCTION_PROJECT_REF"
node -e 'const u=new URL(process.env.SUPABASE_DB_URL); const s=u.searchParams.get("sslmode"); if((s&&s!=="verify-full")||u.searchParams.has("sslrootcert")||u.searchParams.has("options"))process.exit(1);'
test "$PGSSLMODE" = verify-full
test -r "$PGSSLROOTCERT"
tmp=$(mktemp -d "$RUNNER_TEMP/loan-purge-release.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if [[ "$mode" == apply-loan-purge ]]; then
  [[ "$QUALIFICATION_RUN_ID" =~ ^[1-9][0-9]{4,20}$ ]]
  [[ "$GITHUB_REPOSITORY" == kohnerbouchard-star/Student-Profile ]]
  curl --fail --silent --show-error --max-time 20 --header "Authorization: Bearer $GITHUB_TOKEN" \
    --output "$tmp/qualification.json" \
    "https://api.github.com/repos/$GITHUB_REPOSITORY/actions/runs/$QUALIFICATION_RUN_ID"
  node "$d/verify-qualification.mjs" "$tmp/qualification.json"
fi
held=0
trap '[[ "$held" == 0 ]] || echo "Loan Purge may still be held. Verify live worker and canonical ledger before any resume or retry." >&2' ERR
base="https://api.supabase.com/v1/projects/$PRODUCTION_PROJECT_REF/functions"
db() { psql "$SUPABASE_DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
read_db() { PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=3000' db "$@"; }
api() { curl --fail --silent --show-error --max-time 75 --header "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "$@"; }
get_worker() { api --output "$1" "$base/game-data-purger"; }
post_bundle() {
  local lane="$1" query="$2" destination="$3" member
  local payload=()
  while IFS= read -r member; do
    payload+=(--form "file=@$tmp/$lane/$member;filename=$member")
  done < "$tmp/$lane/files"
  api --request POST --output "$destination" --form "metadata=<$tmp/$lane/metadata;type=application/json" \
    "$base/deploy?slug=game-data-purger$query" "${payload[@]}"
}
read_db -f "$d/baseline.sql"
get_worker "$tmp/old.json"
node "$d/verify-receipt.mjs" baseline "$tmp/old.json"
node "$d/prepare.mjs" "$tmp"
post_bundle forward '&bundleOnly=1' "$tmp/forward-bundle.json"
node "$d/verify-receipt.mjs" bundle "$tmp/forward-bundle.json"
post_bundle rollback '&bundleOnly=1' "$tmp/rollback-bundle.json"
node "$d/verify-receipt.mjs" bundle "$tmp/rollback-bundle.json"
get_worker "$tmp/qualified-old.json"
node "$d/verify-receipt.mjs" baseline "$tmp/qualified-old.json"
cmp "$tmp/old.json" "$tmp/qualified-old.json"
printf 'Forward and rollback bundles compiled; original production worker still verified.\n' >> "$GITHUB_STEP_SUMMARY"
if [[ "$mode" == qualify-bundles ]]; then exit 0; fi

# Nothing above this line changes the production database, schedule, or active worker.
held=1
db -f "$d/hold.sql"
quiet_since=''
for round in {1..10}; do
  quiet_since=$(read_db -f "$d/quiet.sql")
  if [[ "$quiet_since" == QUIET ]]; then break; fi
  sleep 5
done
[[ "$quiet_since" == QUIET ]]
# Supabase's documented upper bound is 400s for worker lifetime. Start the
# bounded wait after the exact scheduler is inactive and its dispatch queue clears.
sleep 435
get_worker "$tmp/after-drain.json"
node "$d/verify-receipt.mjs" baseline "$tmp/after-drain.json"
[[ "$(read_db -f "$d/quiet.sql")" == QUIET ]]
post_bundle forward '' "$tmp/deployed.json"
node "$d/verify-receipt.mjs" deployed "$tmp/deployed.json"
get_worker "$tmp/live-before-write.json"
node "$d/verify-receipt.mjs" match "$tmp/live-before-write.json" "$tmp/deployed.json"
apply_group() {
  local first="$1" second="${2:-}" version
  {
    printf "BEGIN;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='120s';\n"
    printf 'LOCK TABLE supabase_migrations.schema_migrations, private.game_data_purge_control, private.game_data_purge_requests IN SHARE ROW EXCLUSIVE MODE;\n'
    cat "$d/guard-held.sql"
    for version in "$first" "$second"; do
      if [[ -z "$version" ]]; then continue; fi
      cat "$tmp/$version.sql"
      if [[ -f "$d/post-$version.sql" ]]; then cat "$d/post-$version.sql"; fi
    done
    cat "$d/post.sql"
    printf '\nCOMMIT;\n'
  } > "$tmp/group.sql"
  db -f "$tmp/group.sql"
  printf 'Verified committed migration step: %s %s\n' "$first" "$second" >> "$GITHUB_STEP_SUMMARY"
}
apply_group 20261004145731 20261004202506
apply_group 20261004221307
apply_group 20261004235046
apply_group 20261005004013
{
  cat "$d/post.sql" "$d/post-20261004221307.sql" "$d/post-20261004235046.sql" "$d/post-20261005004013.sql"
  printf "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN ('20261004145731','20261004202506','20261004221307','20261004235046','20261005004013');\n"
} > "$tmp/final.sql"
[[ "$(read_db -f "$tmp/final.sql")" == 5 ]]
get_worker "$tmp/live-before-resume.json"
deployed=$(node "$d/verify-receipt.mjs" match "$tmp/live-before-resume.json" "$tmp/deployed.json")
{ printf 'BEGIN;\n'; cat "$d/guard-held.sql" "$d/post.sql" "$d/resume.sql"; printf 'COMMIT;\n'; } > "$tmp/resume.sql"
db -f "$tmp/resume.sql"
resumed=$(date -u +%FT%TZ)
test "$(read_db -c "select count(*) from cron.job where jobname='econovaria-game-data-purge-scheduler-v1' and active")" = 1
held=0
printf '%s\nLoan Purge scheduler active at %s UTC. Verify the next scheduled Edge invocation before reporting release success.\n' "$deployed" "$resumed" >> "$GITHUB_STEP_SUMMARY"
