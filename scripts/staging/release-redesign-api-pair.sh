#!/usr/bin/env bash
set -euo pipefail
umask 077

test "${GITHUB_EVENT_NAME:-}" = workflow_dispatch
test "${GITHUB_REF:-}" = refs/heads/main
test "${GITHUB_REPOSITORY:-}" = kohnerbouchard-star/Student-Profile
test "${STAGING_PROJECT_REF:-}" = hyagywlfurjjscsfxhkr
test "${SUPABASE_PROJECT_REF:-}" = "$STAGING_PROJECT_REF"
test -n "${SUPABASE_ACCESS_TOKEN:-}"
test "${SOURCE_COMMIT:-}" = 6821a18b0bfac86f785c5250fba6643205f1e0ea
test "$(supabase --version)" = 2.109.1

candidate="$RUNNER_TEMP/redesign-candidate"
test "$(git -C "$candidate" rev-parse HEAD)" = "$SOURCE_COMMIT"
temp="$(mktemp -d "$RUNNER_TEMP/redesign-api.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
manifest="$temp/manifest.json"
inventory_url="https://api.supabase.com/v1/projects/$STAGING_PROJECT_REF/functions"

node "$candidate/scripts/release-target/cli.mjs" manifest \
  "$candidate/backend/supabase/edge-function-manifest.json" "$manifest"
node "$candidate/scripts/edge-function-inventory/deployment-plan.mjs" "$manifest" > "$temp/full-plan.tsv"
awk -F '\t' '$1 == "admin-api" || $1 == "player-api"' "$temp/full-plan.tsv" > "$temp/pair.tsv"
node - "$temp/pair.tsv" <<'NODE'
const fs = require('node:fs');
const plan = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').sort();
if (plan.length !== 2 || !/^admin-api\t(?:true|false)$/.test(plan[0]) || !/^player-api\t(?:true|false)$/.test(plan[1])) {
  throw new Error('Expected exactly the two reviewed staging function entries');
}
NODE

capture() {
  curl --silent --show-error --fail --max-time 30 \
    -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "$inventory_url" > "$1"
}

capture "$temp/before.json"
node - "$temp/before.json" "$temp/pair.tsv" <<'NODE'
const fs = require('node:fs');
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const [slug, verify] of fs.readFileSync(process.argv[3], 'utf8').trim().split('\n').map(x => x.split('\t'))) {
  const found = rows.filter(r => r.slug === slug);
  if (found.length !== 1 || found[0].status !== 'ACTIVE' || !Number.isSafeInteger(found[0].version) ||
      found[0].verify_jwt !== (verify === 'true')) throw new Error('Missing active staging function or JWT configuration drift: ' + slug);
}
NODE

# Require readable previous deployment bundles before any write. They are not
# published and this check alone is not an independently tested rollback.
for slug in admin-api player-api; do
  curl --silent --show-error --fail --max-time 70 \
    -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
    "$inventory_url/$slug/body" > "$temp/$slug.bundle"
  test -s "$temp/$slug.bundle"
  node - "$temp/$slug.bundle" <<'NODE'
const b = require('node:fs').readFileSync(process.argv[2]);
if (!b.subarray(0, 8).toString('ascii').startsWith('ESZIP')) throw new Error('Provider did not return an ESZIP function bundle');
NODE
done

# Preserve the receipt even if one API succeeds and the second fails.
deploy_result=0
while IFS=$'\t' read -r slug verify_jwt; do
  args=(--workdir "$candidate/backend" --project-ref "$STAGING_PROJECT_REF" --use-api)
  case "$verify_jwt" in
    true) ;;
    false) args+=(--no-verify-jwt) ;;
    *) exit 1 ;;
  esac
  if ! supabase functions deploy "$slug" "${args[@]}"; then
    deploy_result=1
    break
  fi
done < "$temp/pair.tsv"

capture "$temp/after.json"
node - "$temp" "$SOURCE_COMMIT" "$STAGING_PROJECT_REF" "$deploy_result" <<'NODE' | tee -a "$GITHUB_STEP_SUMMARY"
const fs = require('node:fs');
const crypto = require('node:crypto');
const [dir, source, target, result] = process.argv.slice(2);
const load = (name) => JSON.parse(fs.readFileSync(dir + '/' + name + '.json', 'utf8'));
const before = load('before');
const after = load('after');
const selected = new Set(['admin-api', 'player-api']);
const pair = [...selected].map(slug => {
  const old = before.find(x => x.slug === slug);
  const current = after.find(x => x.slug === slug);
  return { slug, previousId: old.id, previousVersion: old.version, currentVersion: current?.version ?? null,
    updated: current?.status === 'ACTIVE' && current?.verify_jwt === old.verify_jwt && current?.version > old.version,
    priorBundleSha256: crypto.createHash('sha256').update(fs.readFileSync(dir + '/' + slug + '.bundle')).digest('hex') };
});
const stableVersion = (rows) => rows.filter(r => !selected.has(r.slug)).map(r => [r.slug, r.version, r.status, r.verify_jwt]).sort();
const unrelatedUnchanged = JSON.stringify(stableVersion(before)) === JSON.stringify(stableVersion(after));
const ok = result === '0' && pair.every(p => p.updated) && unrelatedUnchanged;
console.log(JSON.stringify({ ok, source, target, pair, unrelatedUnchanged, frontend: 'NOT_DEPLOYED' }));
if (!ok) process.exitCode = 1;
NODE
