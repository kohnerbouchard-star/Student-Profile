import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';
import {
  POLICY_PATH, DOCUMENT_PATH, CANONICAL_WORKFLOWS, BACKUP_WORKFLOW, VALIDATION_WORKFLOWS,
  auditWorkflowInventory, describeWorkflow, renderWorkflowInventory, validateDispositionPolicy,
} from './workflow-inventory.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const policy = JSON.parse(readFileSync(path.join(root, POLICY_PATH), 'utf8'));
const files = policy.workflows.filter(entry => !entry.removed).map(entry => entry.path);
const copy = () => structuredClone(policy);

test('every existing workflow has an explicit owner and disposition, including the 203-file audit baseline', () => {
  const inventory = auditWorkflowInventory({ root });
  assert.equal(inventory.originalWorkflowCount, 203);
  assert.equal(inventory.workflowCount, 14);
  assert.equal(inventory.retiredWorkflowCount, 201);
  assert.equal(Object.values(inventory.counts).reduce((total, count) => total + count, 0), inventory.workflowCount + inventory.retiredWorkflowCount);
  assert.deepEqual(inventory.workflows.filter(entry => !entry.baseline).map(entry => entry.path).sort(), [...CANONICAL_WORKFLOWS, ...VALIDATION_WORKFLOWS].sort());
});

test('backup automation is operational with no deployment authority or additional credential consumers', () => {
  const { workflows } = auditWorkflowInventory({ root });
  const backup = workflows.find(entry => entry.path === BACKUP_WORKFLOW);
  assert.equal(backup.disposition, 'operational');
  assert.deepEqual(backup.triggers, ['schedule', 'workflow_dispatch']);
  assert.deepEqual(backup.writePermissions, []);
  assert.deepEqual(workflows.filter(entry => entry.secretBindings.includes('RELEASE_BACKUP_DB_URL')).map(entry => entry.path),
    [BACKUP_WORKFLOW]);
  const asRelease = copy();
  asRelease.workflows.find(entry => entry.removed && !entry.retirementClass).replacement = [BACKUP_WORKFLOW];
  assert.throws(() => validateDispositionPolicy(asRelease, files), /not a canonical release owner/);
  const asFixture = copy();
  asFixture.workflows.find(entry => entry.path === BACKUP_WORKFLOW).disposition = 'validation';
  assert.throws(() => validateDispositionPolicy(asFixture, files), /separate protected operation/);
});

test('unclassified additions, silent deletion, duplicate ownership, and missing replacement fail closed', () => {
  for (const extension of ['yml', 'yaml']) {
    assert.throws(() => validateDispositionPolicy(policy, [...files, '.github/workflows/unreviewed-release.' + extension]), /Unclassified workflow/);
  }
  for (const writer of ['business-workforce-payroll-v2', 'sync-exchange-calendar-config-v1', 'staging-account-recovery']) {
    assert.throws(() => validateDispositionPolicy(policy, [...files, '.github/workflows/' + writer + '.yml']), /restored as a bypass/);
  }
  assert.throws(() => validateDispositionPolicy(policy, files.filter(file => !file.endsWith('connected-checks.yml'))), /Inventoried workflow is missing/);
  assert.throws(() => validateDispositionPolicy(policy, [...files, '.github/workflows/production-git-release.yml']), /restored as a bypass/);
  const duplicate = copy(); duplicate.workflows.push(structuredClone(duplicate.workflows[0]));
  assert.throws(() => validateDispositionPolicy(duplicate, files), /Duplicate workflow disposition/);
  const noReplacement = copy(); noReplacement.workflows.find(entry => entry.disposition === 'retired').replacement = [];
  assert.throws(() => validateDispositionPolicy(noReplacement, files), /lacks replacement/);
});

test('coexistence is forbidden and historical production apply cannot retain a separate owner', () => {
  const coexist = copy(); coexist.workflows.find(entry => entry.disposition === 'retired').disposition = 'coexist';
  assert.throws(() => validateDispositionPolicy(coexist, files), /Unknown workflow disposition/);
  const noSourceIdentity = copy(); delete noSourceIdentity.workflows.find(entry => entry.disposition === 'retired').lastObserved;
  assert.throws(() => validateDispositionPolicy(noSourceIdentity, files), /Retired source identity is missing/);
  const bypass = copy(); bypass.retiredImmediateProductionApply.disposition = 'preserve-separate-owner';
  assert.throws(() => validateDispositionPolicy(bypass, files), /must not remain a separate deployment path/);
});

test('held and retired-target entry points are removed and only canonical jobs may access hosted environments', () => {
  const inventory = auditWorkflowInventory({ root });
  const staged = inventory.workflows.find(entry => entry.path.endsWith('/phase15-controlled-staging.yml'));
  const production = inventory.workflows.find(entry => entry.path.endsWith('/phase15-controlled-production.yml'));
  const replay = inventory.workflows.find(entry => entry.path.endsWith('/staging-migration-replay.yml'));
  assert.equal(staged.removed, true);
  assert.equal(production.removed, true);
  assert.equal(replay.removed, true);
  assert.equal(inventory.workflows.find(entry => entry.path.endsWith('/production-runtime-promotion-v2.yml')).disposition, 'retired');
  for (const entry of inventory.workflows.filter(entry => !entry.removed && !CANONICAL_WORKFLOWS.includes(entry.path))) {
    assert.equal(entry.secretBindings.length, 0);
    assert.equal(entry.environmentBindings.length, 0);
  }
});

test('source inventory extracts declarations without interpreting step scripts as extra triggers', () => {
  const sample = `name: Example\n'on':\n  push:\n    branches: [main]\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  inspect:\n    environment: production\n    steps:\n    - run: |\n        echo 'push:'\n      env:\n        TOKEN: \${{ secrets.READ_TOKEN }}\n`;
  const facts = describeWorkflow(sample);
  assert.deepEqual(facts.triggers, ['push', 'workflow_dispatch']);
  assert.deepEqual(facts.environmentBindings, ['production']);
  assert.deepEqual(facts.secretBindings, ['READ_TOKEN']);
  assert.deepEqual(facts.writePermissions, []);
  assert.equal(facts.literalHold, false);
});

test('human inventory is reproducible from checked-in ownership and live source facts', () => {
  const document = renderWorkflowInventory(auditWorkflowInventory({ root }));
  assert.equal(readFileSync(path.join(root, DOCUMENT_PATH), 'utf8'), document);
  assert.equal(policy.qualificationStatus, 'SOURCE_INVENTORY_ONLY');
  assert.match(document, /SOURCE_INVENTORY_ONLY/);
  assert.match(document, /PR #1141/);
  assert.match(document, /does not claim a successful staging release/);
});

test('validation retirements cannot redirect callers to live release or backup operations', () => {
  for (const file of CANONICAL_WORKFLOWS) {
    const edited = copy();
    edited.workflows.find(entry => entry.retirementClass).replacement = [file];
    assert.throws(() => validateDispositionPolicy(edited, files), /Invalid validation replacement/);
  }
});
