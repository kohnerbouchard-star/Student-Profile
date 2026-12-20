import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const POLICY_PATH = 'config/release/workflow-dispositions.json';
export const DOCUMENT_PATH = 'docs/operations/release-workflow-inventory.md';
export const BACKUP_WORKFLOW = '.github/workflows/database-backup.yml';
export const CANONICAL_WORKFLOWS = Object.freeze([
  '.github/workflows/release-pipeline-ci.yml',
  '.github/workflows/deploy-staging.yml',
  '.github/workflows/promote-production.yml',
  '.github/workflows/release-verify.yml',
  '.github/workflows/release-recovery.yml',
  BACKUP_WORKFLOW,
]);
export const VALIDATION_WORKFLOWS = Object.freeze([
  'domain-validation', 'browser-validation', 'browser-checks', 'connected-checks', 'database-checks', 'source-checks',
].map(name => '.github/workflows/' + name + '.yml'));
const validationDestinations = new Set(['.github/workflows/domain-validation.yml', '.github/workflows/browser-validation.yml']);
const dispositions = new Set(['validation', 'operational', 'retired']);
const unquote = value => value.replace(/^(['"])(.*)\1$/, '$2');
const unique = values => [...new Set(values)].sort();

// This extracts observable inventory facts, not a general YAML parser or a
// security proof. The workflow contract tests separately enforce the new owners.
export function describeWorkflow(source) {
  const eventBlock = source.match(/^(?:on|'on'|"on"):\s*\n([\s\S]*?)(?=^[^\s#]|$(?![\s\S]))/m)?.[1] ?? '';
  const secretBindings = [...source.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].flatMap(match => {
    if (!/\bsecrets\b/.test(match[1])) return [];
    const names = [...match[1].matchAll(/\bsecrets(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[['"]([^'"]+)['"]\])/g)].map(binding => binding[1] ?? binding[2]);
    return names.length ? names : ['*'];
  });
  return {
    name: unquote(source.match(/^name:\s*(.+)$/m)?.[1]?.trim() ?? ''),
    triggers: unique([...eventBlock.matchAll(/^  ([a-z_]+):/gm)].map(match => match[1])),
    environmentBindings: unique([...source.matchAll(/^    environment:\s*(.+)$/gm)].map(match => unquote(match[1].trim()))),
    secretBindings: unique(secretBindings),
    writePermissions: unique([...source.matchAll(/^\s+([a-z-]+):\s*write\s*$/gm)].map(match => match[1])),
    literalHold: /^[ \t]*if:[ \t]*(?:[>|]-?[ \t]*\n[ \t]*)?(?:\$\{\{[ \t]*)?false(?:\s|$)/m.test(source),
    retiredTargetPresent: source.includes('eecvbssdvarfcykcfrny'),
  };
}

export function validateDispositionPolicy(policy, files) {
  assert.equal(policy.schemaVersion, 1, 'Unsupported workflow disposition schema.');
  assert.match(policy.auditedSourceCommit, /^[a-f0-9]{40}$/, 'Inventory must identify its immutable audit baseline.');
  assert.equal(policy.originalWorkflowCount, 203, 'Original audit baseline must remain explicit.');
  assert.equal(policy.policy, 'single-canonical-release-pipeline', 'Exactly one release authority is required.');
  assert.ok(Array.isArray(policy.workflows), 'Workflow dispositions must be an array.');
  const indexed = new Map();
  for (const entry of policy.workflows) {
    assert.match(entry.path, /^\.github\/workflows\/[a-z0-9][a-z0-9._-]*\.ya?ml$/, 'Invalid workflow path.');
    assert.ok(!indexed.has(entry.path), `Duplicate workflow disposition: ${entry.path}`);
    assert.ok(dispositions.has(entry.disposition), `Unknown workflow disposition: ${entry.path}`);
    assert.equal(typeof entry.baseline, 'boolean', `Missing baseline marker: ${entry.path}`);
    assert.equal(typeof entry.removed, 'boolean', `Removal state must be explicit: ${entry.path}`);
    assert.equal(entry.removed, entry.disposition === 'retired', `Only absent retired entry points may be removed: ${entry.path}`);
    assert.equal(typeof entry.owner, 'string', `Missing workflow owner: ${entry.path}`);
    assert.ok(entry.owner.trim().length > 3, `Empty workflow owner: ${entry.path}`);
    assert.equal(typeof entry.reason, 'string', `Missing disposition reason: ${entry.path}`);
    assert.ok(entry.reason.trim().length >= 20, `Disposition needs a concrete explanation: ${entry.path}`);
    assert.ok(Array.isArray(entry.replacement), `Replacement ownership must be explicit: ${entry.path}`);
    if (entry.disposition === 'retired') {
      assert.ok(entry.replacement.length > 0, `Retired release path lacks replacement: ${entry.path}`);
      assert.match(entry.lastObserved?.sha256 ?? '', /^[a-f0-9]{64}$/, `Retired source identity is missing: ${entry.path}`);
    }
    indexed.set(entry.path, entry);
  }
  assert.equal(policy.workflows.filter(entry => entry.baseline).length, policy.originalWorkflowCount, 'Original workflow dispositions must not disappear during retirement.');
  const current = new Set(files);
  for (const file of current) assert.ok(indexed.has(file), `Unclassified workflow: ${file}`);
  for (const entry of indexed.values()) {
    if (entry.removed) assert.ok(!current.has(entry.path), `Retired workflow was restored as a bypass: ${entry.path}`);
    else assert.ok(current.has(entry.path), `Inventoried workflow is missing; record the retirement migration explicitly: ${entry.path}`);
    if (entry.retirementClass === 'validation-consolidation') {
      assert.ok(entry.baseline && entry.removed && entry.owner === 'ci-validation' &&
        entry.formerOwner !== policy.canonicalWorkflowOwner && ['validation','operational'].includes(entry.formerDisposition),
        'Validation consolidation cannot reassign retired release authority.');
      const sync = entry.path === '.github/workflows/sync-exchange-calendar-config-v1.yml';
      for (const replacement of entry.replacement) {
        assert.ok(current.has(replacement) && (sync ? replacement === '.github/workflows/branch-hygiene.yml' :
          validationDestinations.has(replacement)), 'Invalid validation replacement.');
      }
      continue;
    }
    for (const replacement of entry.replacement) {
      assert.ok(replacement !== BACKUP_WORKFLOW && CANONICAL_WORKFLOWS.includes(replacement), `Replacement is not a canonical release owner: ${entry.path}`);
      assert.ok(current.has(replacement), `Replacement workflow is missing: ${replacement}`);
    }
  }
  for (const file of VALIDATION_WORKFLOWS) {
    assert.equal(indexed.get(file)?.owner, 'ci-validation', 'Missing validation owner.');
    assert.equal(indexed.get(file)?.disposition, 'validation', 'Missing validation workflow.');
  }
  for (const file of CANONICAL_WORKFLOWS) {
    assert.equal(indexed.get(file)?.owner, policy.canonicalWorkflowOwner, `Canonical workflow has conflicting ownership: ${file}`);
    assert.equal(indexed.get(file)?.baseline, false, `New pipeline workflow is not part of the historical baseline: ${file}`);
  }
  assert.equal(indexed.get(BACKUP_WORKFLOW).disposition, 'operational', 'Backup custody is a separate protected operation.');
  const immediate = policy.retiredImmediateProductionApply;
  assert.equal(immediate?.pullRequest, 1141, 'Keep the superseded immediate apply record explicit.');
  assert.equal(immediate?.disposition, 'retired-by-single-pipeline-rebuild', 'The immediate apply must not remain a separate deployment path.');
  assert.equal(indexed.get(immediate.workflow)?.removed, true, 'The historical production apply is a bypass.');
  return indexed;
}

export function auditWorkflowInventory({ root = process.cwd(), policy } = {}) {
  const resolvedPolicy = policy ?? JSON.parse(readFileSync(path.join(root, POLICY_PATH), 'utf8'));
  const files = readdirSync(path.join(root, '.github/workflows'))
    .filter(name => /\.ya?ml$/.test(name))
    .map(name => `.github/workflows/${name}`).sort();
  const indexed = validateDispositionPolicy(resolvedPolicy, files);
  const workflows = [...indexed.values()].sort((a, b) => a.path.localeCompare(b.path)).map(entry => {
    if (entry.removed) return { ...entry, name: entry.lastObserved.name, triggers: [], environmentBindings: [], secretBindings: [], writePermissions: [], literalHold: false, retiredTargetPresent: false };
    const source = readFileSync(path.join(root, entry.path), 'utf8');
    const facts = describeWorkflow(source);
    if (entry.path === BACKUP_WORKFLOW) {
      assert.deepEqual(facts.triggers, ['schedule', 'workflow_dispatch'], 'Backup creation requires a dedicated trigger.');
      assert.deepEqual(facts.writePermissions, [], 'Backup automation needs only read access to GitHub.');
      assert.deepEqual(facts.secretBindings, ['RELEASE_BACKUP_DB_URL', 'RELEASE_R2_ACCESS_KEY_ID',
        'RELEASE_R2_POLICY_READ_TOKEN', 'RELEASE_R2_SECRET_ACCESS_KEY'], 'Backup jobs must not bind deployment or decryption credentials.');
      assert.deepEqual([...source.matchAll(/scripts\/release-pipeline\/cli\.mjs (\S+)/g)].map(match => match[1]).sort(),
        ['backup-health', 'custody'], 'Backup automation may only check freshness and capture archives.');
    } else {
      assert.doesNotMatch(source, /scripts\/release-pipeline\/cli\.mjs custody\b|secrets\.RELEASE_BACKUP_DB_URL\b/,
        `Only the database backup workflow may capture hosted archives: ${entry.path}`);
    }
    if (!CANONICAL_WORKFLOWS.includes(entry.path) || entry.path === BACKUP_WORKFLOW) {
      assert.doesNotMatch(source, /gh workflow run|(?:supabase|npx\s+supabase)\s+(?:functions\s+deploy|db\s+push)|git push[^\n]*release\/production/, `Workflow contains an alternate deployment path: ${entry.path}`);
    }
    if (!CANONICAL_WORKFLOWS.includes(entry.path)) {
      assert.equal(facts.environmentBindings.length, 0, `Legacy workflow can access a hosted release environment: ${entry.path}`);
      assert.equal(facts.secretBindings.length, 0, `Legacy workflow can bind hosted credentials: ${entry.path}`);
    }
    return { ...entry, ...facts };
  });
  const counts = Object.fromEntries([...dispositions].map(disposition => [disposition, workflows.filter(entry => entry.disposition === disposition).length]));
  return { schemaVersion: 1, auditBaseline: resolvedPolicy.auditedSourceCommit, originalWorkflowCount: resolvedPolicy.originalWorkflowCount, workflowCount: files.length, retiredWorkflowCount: workflows.filter(entry => entry.removed).length, counts, workflows };
}

const cell = value => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
const short = file => file.replace('.github/workflows/', '');

export function renderWorkflowInventory(inventory) {
  const { counts, workflows } = inventory;
  const lines = [
    '# Release workflow inventory and ownership', '',
    `Audit baseline: \`${inventory.auditBaseline}\`. The baseline contains ${inventory.originalWorkflowCount} workflows. This rebuild removes ${inventory.retiredWorkflowCount} historical entry points and leaves ${inventory.workflowCount} workflows, including the five release workflows and the independent database backup workflow. Every original workflow has an explicit retained or removed record.`, '',
    '**SOURCE_INVENTORY_ONLY** describes the checked-in ownership rules. The historical workflow files listed as retired are deleted from this source tree. This inventory does not claim a successful staging release, production promotion, or recovery drill.', '',
    '## Disposition rules', '',
    '| Disposition | Count | Meaning |',
    '| --- | ---: | --- |',
    `| validation | ${counts.validation} | Keep feature, source, and bounded acceptance checks. Their success does not alone certify a hosted release. |`,
    `| operational | ${counts.operational} | Keep the protected release operations, separate backup automation, and source maintenance. Backup and maintenance workflows have no deployment authority. |`,
    `| retired | ${counts.retired} | The workflow file is deleted. Its source digest and historical identity remain in the policy as a tombstone that prevents accidental restoration. |`, '',
    'There is no coexistence disposition and no retained legacy release owner. Only the canonical CLI workflows may bind hosted environment credentials. Database capture has its own credential allowlist. Independent validation and source-maintenance workflows have no provider secrets or protected deployment environment.', '',
    '## Why the old paths do not form one release pipeline', '',
    '- `phase15-controlled-staging.yml` and `phase15-controlled-production.yml` contain literal holds on hosted jobs. Successful static jobs cannot prove that either database changed.',
    '- `staging-migration-replay.yml` and the legacy staging rehearsal contain the retired staging target. They cannot certify the configured clean staging project.',
    '- `econovaria-staging-suffix-apply.yml` is an evidence preflight with an explicit apply hold. `release-promote.yml` authorizes/seals artifacts without owning a complete provider deployment.',
    '- Many historical releases are narrow repairs or domain cutovers. Their independent concurrency groups and partial acceptance contracts cannot be silently combined into a general release certificate.',
    '- The historical `production-git-release.yml` and immediate apply path associated with PR #1141 are removed. Production SQL application and publication now belong to the canonical protected promotion path.', '',
    '## New canonical owners', '',
    '| Entry point | Immutable input and result |',
    '| --- | --- |',
    '| `release-pipeline-ci.yml` | Full repository tests, backend typechecks/smoke, and credential scanning run alongside disposable Supabase replay and PostgreSQL 17 migration/maintenance engine checks. Both database jobs are mandatory for every main candidate and relevant PR change. The exact-source database reference is uploaded separately; inapplicable PR database checks are explicitly NOT_NEEDED. |',
    '| `deploy-staging.yml` | A successful main push CI completion or manual dispatch authenticates the exact main commit and native artifact before approval. Protected staging rechecks the binding before applying, deploying and verifying. The manifest and receipt share an immutable attempt-specific staging artifact. |',
    '| `promote-production.yml` | A successful staging run ID is verified through the GitHub API before downloading its immutable artifact ID. Protected production consumes the same manifest, verifies live state and both personas, then explicitly promotes that Vercel deployment. |',
    '| `release-verify.yml` | A trusted environment release run supplies the manifest; inspection has read-only repository permission and invokes only the read-only CLI operation. |',
    '| `release-recovery.yml` | The manual `controls` operation authenticates a signed independent restore report. The separate `recover` operation verifies both current and predecessor runs before restoring a compatible runtime and retaining the live schema. |',
    '| `database-backup.yml` | On protected main, manual dispatch or an enabled daily schedule captures one encrypted database archive and publishes only the verified receipt. The hourly freshness check uses read-only GitHub access without a protected environment. |', '',
    'The staging deploy and staging recovery jobs share `econovaria-release-staging`; production promotion and production recovery share `econovaria-release-production`. Cancellation is disabled on these mutation locks, and no parent workflow holds the same lock while waiting for a child job. Database backup and signed restore verification use independent per-environment groups `econovaria-backup-<environment>` and `econovaria-restore-controls-<environment>`. The retired workflows cannot be dispatched from the rebuilt main source.', '',
    'Full source and backend checks, native replay, schema/catalog determinism, context-aware database lint, Crafting claim progression, and PostgreSQL 17 migration/maintenance semantics now run through `Release Pipeline CI`. The two database jobs depend only on a small path-classification job and run concurrently with the full source suite. The old mixed `Database Replay` workflow is removed. `Release pipeline source gate` is the single canonical source qualification status; feature checks may remain additional quality checks, never release authorities.', '',
    '## Qualification and retirement boundary', '',
    'Required evidence includes a merged source commit, protected-environment configuration and approval, complete staging receipt, successful production promotion for the same manifest, and a compatible runtime recovery drill. Receipt stages distinguish VALIDATED, APPLIED, VERIFIED, and PUBLISHED; missing or skipped operations remain unqualified. Removing old entry points does not manufacture qualification for the replacement.', '',
    'This source change does not alter remote environment rules or create secrets. Environment-scoped database/API credentials, acceptance fixtures, and project bindings must be configured. Backup scheduling requires explicit activation per environment. See [release operations](release-pipeline.md) for the recovery evidence required for high-risk changes. Runtime recovery never runs down migrations or performs a destructive database restore.', '',
    'Regenerate this table with `node scripts/release-pipeline/workflow-inventory.mjs --write-doc`; validate complete coverage with `node scripts/release-pipeline/workflow-inventory.mjs --check`. The machine policy is `config/release/workflow-dispositions.json`.', '',
    '## Complete source inventory', '',
    'Observed triggers, environment bindings, and literal holds come from the current workflow source. They describe configuration, not successful hosted execution.', '',
    '| Workflow | Disposition / owner | Observed entry points / targets | Replacement and rationale |',
    '| --- | --- | --- | --- |',
  ];
  for (const entry of workflows) {
    const link = entry.removed ? `[${short(entry.path)}](https://github.com/kohnerbouchard-star/Student-Profile/blob/${inventory.auditBaseline}/${entry.path})` : `[${short(entry.path)}](../../${entry.path})`;
    const triggers = entry.removed ? 'REMOVED' : entry.triggers.join(', ') || 'none detected';
    const targets = entry.environmentBindings.length ? `; environments: ${entry.environmentBindings.join(', ')}` : '';
    const flags = `${entry.literalHold ? '; literal hosted hold' : ''}${entry.retiredTargetPresent ? '; retired target present' : ''}`;
    const replacement = entry.replacement.length ? `Replacement: ${entry.replacement.map(short).join(', ')}. ` : '';
    lines.push(`| ${link} | ${cell(entry.disposition)} / ${cell(entry.owner)} | ${cell(triggers + targets + flags)} | ${cell(replacement + entry.reason)} |`);
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  assert.ok(args.every(arg => ['--check', '--json', '--write-doc'].includes(arg)), 'Usage: workflow-inventory.mjs [--check] [--json] [--write-doc]');
  const inventory = auditWorkflowInventory();
  const document = renderWorkflowInventory(inventory);
  if (args.includes('--write-doc')) writeFileSync(DOCUMENT_PATH, document);
  if (args.includes('--check')) assert.equal(readFileSync(DOCUMENT_PATH, 'utf8'), document, 'Workflow inventory document is stale; regenerate it.');
  process.stdout.write(JSON.stringify(args.includes('--json') ? inventory : { workflowCount: inventory.workflowCount, originalWorkflowCount: inventory.originalWorkflowCount, retiredWorkflowCount: inventory.retiredWorkflowCount, counts: inventory.counts, qualification: 'SOURCE_INVENTORY_ONLY' }, null, 2) + '\n');
}
