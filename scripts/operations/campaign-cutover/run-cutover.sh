#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
d=scripts/operations/campaign-cutover
mode="$1"
case "$mode" in qualify-bundles|apply-campaign) ;; *) exit 2;; esac
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_REF" == refs/heads/main ]]
[[ "$PRODUCTION_PROJECT_REF" == cgiukdjwicykrmtkhudh ]]
[[ -n "$SUPABASE_DB_URL" && -n "$SUPABASE_ACCESS_TOKEN" ]]
if [[ "$mode" == apply-campaign && "$CAMPAIGN_CONFIRM" != 'CAMPAIGN 20261009000000 PRODUCTION' ]]; then
  echo 'Explicit Campaign write confirmation missing.' >&2; exit 2
fi
node scripts/release-integrity/cli.mjs validate-db-url --url-env SUPABASE_DB_URL --expected-project-ref "$PRODUCTION_PROJECT_REF"
node -e 'const u=new URL(process.env.SUPABASE_DB_URL); const s=u.searchParams.get("sslmode"); if((s&&s!=="verify-full")||u.searchParams.has("sslrootcert")||u.searchParams.has("options"))process.exit(1);'
test "$PGSSLMODE" = verify-full
test -r "$PGSSLROOTCERT"
tmp=$(mktemp -d "$RUNNER_TEMP/campaign-release.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if [[ "$mode" == apply-campaign ]]; then
  [[ "$QUALIFICATION_RUN_ID" =~ ^[1-9][0-9]{4,20}$ ]]
  [[ "$GITHUB_REPOSITORY" == kohnerbouchard-star/Student-Profile ]]
  curl --fail --silent --show-error --max-time 20 --header "Authorization: Bearer $GITHUB_TOKEN" \
    --output "$tmp/qualification.json" \
    "https://api.github.com/repos/$GITHUB_REPOSITORY/actions/runs/$QUALIFICATION_RUN_ID"
  node "$d/verify-qualification.mjs" "$tmp/qualification.json"
fi
held=0
trap '[[ "$held" == 0 ]] || echo "Campaign may still be held. Verify live worker and canonical ledger before any resume or retry." >&2' ERR
base="https://api.supabase.com/v1/projects/$PRODUCTION_PROJECT_REF/functions"
db() { psql "$SUPABASE_DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
read_db() { PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=3000' db "$@"; }
api() { curl --fail --silent --show-error --max-time 75 --header "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "$@"; }
get_worker() { api --output "$1" "$base/campaign-orchestrator"; }
post_bundle() {
  local lane="$1" query="$2" destination="$3" member
  local payload=()
  while IFS= read -r member; do
    payload+=(--form "file=@$tmp/$lane/$member;filename=$member")
  done < "$tmp/$lane/file-list.txt"
  api --request POST --output "$destination" --form "metadata=<$tmp/$lane/metadata.json;type=application/json" \
    "$base/deploy?slug=campaign-orchestrator$query" "${payload[@]}"
}
read_db -f "$d/preflight.sql" > "$tmp/db-preflight"
get_worker "$tmp/old.json"
node "$d/verify-receipt.mjs" baseline "$tmp/old.json"
node "$d/materialize-worker.mjs" forward "$tmp/forward"
node "$d/materialize-worker.mjs" rollback "$tmp/rollback"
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
  if [[ -n "$quiet_since" ]]; then break; fi
  sleep 5
done
[[ "$quiet_since" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$ ]]
# Supabase's documented upper bound is 400s for worker lifetime. Start the
# bounded wait after the exact scheduler is inactive and its dispatch queue clears.
sleep 435
get_worker "$tmp/after-drain.json"
node "$d/verify-receipt.mjs" baseline "$tmp/after-drain.json"
[[ -n "$(read_db -f "$d/quiet.sql")" ]]
post_bundle forward '' "$tmp/deployed.json"
node "$d/verify-receipt.mjs" deployed "$tmp/deployed.json"
get_worker "$tmp/live-before-write.json"
node "$d/verify-receipt.mjs" match "$tmp/live-before-write.json" "$tmp/deployed.json"
db -v "verified_quiet_since=$quiet_since" -f "$d/apply-held.sql" > "$tmp/sql-receipt"
get_worker "$tmp/live-before-resume.json"
deployed=$(node "$d/verify-receipt.mjs" match "$tmp/live-before-resume.json" "$tmp/deployed.json")
resumed=$(db -f "$d/resume.sql" | tail -n 1)
test "$(read_db -c "select count(*) from cron.job where jobname='econovaria-campaign-runtime-scheduler-v1' and active")" = 1
held=0
printf '%s\nCampaign scheduler active at %s UTC. Verify the next scheduled Edge invocation before reporting release success.\n' "$deployed" "$resumed" >> "$GITHUB_STEP_SUMMARY"
