import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const authority = JSON.parse(readFileSync('docs/operations/evidence/fx-temporal-cutover/qualification-authority.json', 'utf8'));
const workflow = readFileSync('.github/workflows/fx-temporal-cutover-qualification.yml', 'utf8');
function validateEvent(eventName, event, checkedOutSha, files) {
  const pr = event.pull_request;
  assert.equal(eventName, 'pull_request');
  assert.ok(authority.prNumber > 0, 'Unbound PR: qualification disabled until reviewed PR binding');
  assert.equal(pr.number, authority.prNumber);
  assert.equal(pr.draft, true);
  assert.equal(pr.head.repo.full_name, authority.repository);
  assert.equal(pr.base.repo.full_name, authority.repository);
  assert.equal(pr.head.ref, authority.head);
  assert.equal(pr.base.ref, 'main');
  assert.match(pr.head.sha, /^[a-f0-9]{40}$/);
  assert.equal(checkedOutSha, pr.head.sha);
  assert.ok(files.length > 0);
  for (const file of files) assert.ok(authority.allowedPaths.includes(file), `Outside bounded FX scope: ${file}`);
}
const localReset = 'npx --no-install supabase db reset --workdir backend --local';
const localSql = "psql -X 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' -v ON_ERROR_STOP=1";
const fatalLint = 'node scripts/fx-temporal-cutover-context-lint.mjs --database';
const orderedCommands = [
  'node scripts/fx-temporal-cutover-qualification.mjs --event',
  'node scripts/fx-temporal-cutover-context-lint.mjs --check-source',
  'deno test --cached-only --config supabase/functions/deno.json --lock=supabase/functions/deno.lock --frozen',
  'trap restore_inputs EXIT',
  'mv "$migrations/20261117050144_baseline_function_name_resolution_v1.sql" "$held/"',
  'mv "$migrations/20261117050145_fx_bootstrap_temporal_provenance.sql" "$held/"',
  'mv "$migrations/20261130085304_story_fx_readiness_at_claim.sql" "$held/"',
  localReset,
  'git diff --exit-code HEAD -- backend/supabase/migrations/',
  `${localSql} -f backend/tests/sql/baseline_function_name_resolution_v1.sql`,
  localReset,
  'node scripts/fx-temporal-cutover-concurrency.mjs',
  localReset,
  'node scripts/canonical-fx-authority-database.mjs --real-clock-story-proof',
  'node scripts/multicurrency-funding-database.mjs',
  fatalLint,
  'npx --no-install supabase stop --workdir backend --no-backup',
];
function validateWorkflow(text) {
  for (const forbidden of [/workflow_dispatch/, /pull_request_target/, /secrets\s*[.[]/, /id-token:/, /contents:\s*write/, /supabase\s+(?:link|deploy|functions\s+deploy)/, /db\s+(?:push|pull)/, /DATABASE_URL:/, /--db-url|--linked|continue-on-error|\|\|\s*true/]) {
    assert.ok(!forbidden.test(text), `Forbidden workflow content: ${forbidden}`);
  }
  for (const required of ['permissions:\n  contents: read', 'persist-credentials: false', 'ref: ${{ github.event.pull_request.head.sha }}', 'github.event.pull_request.number == 1005', 'timeout-minutes: 100', 'node --test scripts/fx-temporal-cutover-concurrency.test.mjs']) {
    assert.ok(text.includes(required), `Missing ${required}`);
  }
  let offset = 0;
  for (const command of orderedCommands) {
    const index = text.indexOf(command, offset);
    assert.notEqual(index, -1, `Missing or out-of-order command: ${command}`);
    offset = index + command.length;
  }
  assert.equal(text.split(localReset).length - 1, 3, 'One predecessor replay and two complete replays required');
  for (const use of text.matchAll(/uses:\s*([^\s]+)/g)) assert.match(use[1], /@[a-f0-9]{40}$/);
  const triggers = [...text.matchAll(/^      - "([^"]+)"$/gm)].map(match => match[1]);
  assert.deepEqual(triggers.sort(), [...authority.allowedPaths].sort());
}
// The Story SQL fixture needs the canonical transaction's clock, game and assertions.
const canonical = readFileSync('scripts/canonical-fx-authority-database.mjs', 'utf8');
const include = canonical.indexOf("../backend/tests/sql/story_fx_cutover_readiness_v1.sql");
const held = canonical.search(/select pg_temp\.check_story_fx_readiness\([^\n]*, false\);/);
const ready = canonical.search(/select pg_temp\.check_story_fx_readiness\([^\n]*, true\);/);
assert.ok(include >= 0 && include < held && held < ready && canonical.indexOf('rollback;', ready) > ready,
  'Rollback-only Story probes must run before and after FX bootstrap in the canonical fixture');
assert.ok(!workflow.includes(' -f backend/tests/sql/story_fx_cutover_readiness_v1.sql'),
  'The dependent Story fixture cannot run as a standalone psql script');
validateWorkflow(workflow);
if (process.argv.includes('--event')) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['diff', '--no-renames', '--name-only', `${event.pull_request.base.sha}...${sha}`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  validateEvent(process.env.GITHUB_EVENT_NAME, event, sha, files);
  console.log('Exact-head, same-repository, bounded draft PR verified.');
} else {
  for (const token of [fatalLint, localReset, ' --real-clock-story-proof', '-v ON_ERROR_STOP=1', 'trap restore_inputs EXIT']) {
    assert.throws(() => validateWorkflow(workflow.replace(token, 'omitted')));
  }
  assert.throws(() => validateWorkflow(workflow.replace(fatalLint, fatalLint + ' || true')));
  const saved = authority.prNumber;
  authority.prNumber = 123;
  const sha = 'a'.repeat(40);
  const event = { pull_request: { number: 123, draft: true, head: { ref: authority.head, sha, repo: { full_name: authority.repository } }, base: { ref: 'main', repo: { full_name: authority.repository } } } };
  const files = [authority.allowedPaths[0]];
  validateEvent('pull_request', event, sha, files);
  for (const mutate of [e => e.pull_request.number++, e => e.pull_request.draft = false, e => e.pull_request.head.ref = 'main', e => e.pull_request.base.ref = 'release/production', e => e.pull_request.head.repo.full_name = 'other/repo', e => e.pull_request.base.repo.full_name = 'other/repo']) {
    const wrong = structuredClone(event); mutate(wrong);
    assert.throws(() => validateEvent('pull_request', wrong, sha, files));
  }
  assert.throws(() => validateEvent('workflow_dispatch', event, sha, files));
  assert.throws(() => validateEvent('pull_request', event, 'b'.repeat(40), files));
  assert.throws(() => validateEvent('pull_request', event, sha, ['.github/workflows/production.yml']));
  assert.throws(() => validateEvent('pull_request', event, sha, []));
  authority.prNumber = 0;
  assert.throws(() => validateEvent('pull_request', event, sha, files));
  authority.prNumber = saved;
  console.log('FX qualification workflow and 12 scope/identity cases passed; PostgreSQL not executed.');
}
