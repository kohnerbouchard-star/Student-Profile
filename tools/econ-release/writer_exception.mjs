// Pure guarded transaction compiler from f04d410fe6566e66920316ae0600f808fe4569f2.
// There is deliberately no generic SQL or credential-taking execution interface.
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {batch, loadBatch, renderAtomicBatch, sha256} from '../../scripts/operations/staging-suffix-qualification/compiler.mjs';
import {BASELINE_PROBE, predicates} from '../../scripts/operations/staging-suffix-qualification/postconditions.mjs';
import {PROJECT} from '../../scripts/operations/staging-suffix-apply/control.mjs';
import {loadProtectedRequest, verifyProtectedEvidence} from '../../scripts/operations/staging-recovery-evidence/protected-transport.mjs';

import {requireCurrentNativeStagingReceipt} from './staging-cutover/native-approval.mjs';

const exactSource = 'f04d410fe6566e66920316ae0600f808fe4569f2';
const exactBaseline = 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const baselineRows = 468;
const committedRows = 483;
const nonce = '20260921044500';
const digest = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const ledgerLock = 'lock table supabase_migrations.schema_migrations in exclusive mode;';
const advisory = "select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('econovaria.staging.suffix.15',0));";
const probeTable = 'pg_temp.staging_suffix_purge_before';
const fixtureTable = 'qualification_probe.purge_before';
const campaignBodies = [
  ['staging_campaign.attest_drain(uuid)', '425c5647bea0683e4fa12d016070920d3ec4d0df46924c1aac4f74ad79dbb95e'],
  ['staging_campaign.seal_v2(uuid)', '3758090367511cc52cff3f35e40724a7d0862347e04abfe249c6d404a6a2a76d'],
  ['staging_campaign.require_open(uuid)', 'c2bc877efc664a553e32b2357d43cee9ecfae59aae4a85ae9fe536ae5b336b21'],
  ['public.verify_runtime_scheduler_token_v1(text,text)', '5d01b91191aa866f82673e36b702efb629c4ce54a96636ea2b8102c67742c305'],
];

function replaceOnce(source, marker, replacement) {
  assert.equal(source.split(marker).length, 2, 'Exact SQL carrier changed');
  return source.replace(marker, () => replacement);
}

export function stagedPredicates(rows) {
  const reviewed = predicates(rows);
  const purge = reviewed['20261004202506'];
  const sql = replaceOnce(purge.sql, fixtureTable, probeTable);
  return { ...reviewed, '20261004202506': { ...purge, sql, sha256: sha256(sql) } };
}

function ledgerGuard(total, sha) {
  assert.match(sha, digest);
  return [
    'do $stage_ledger$ begin',
    "  if current_database() <> 'postgres' or current_user <> 'postgres'",
    '     or session_user <> current_user or pg_is_in_recovery()',
    "  then raise exception 'STAGING_PRIMARY_OR_OPERATOR_UNVERIFIED'; end if;",
    '  if (select count(*) from supabase_migrations.schema_migrations) <> ' + total,
    "     or (select count(*) from supabase_migrations.schema_migrations where version > '" + nonce + "') <> " +
      (total - baselineRows),
    "     or (select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(m) order by m.version collate \"C\")," +
      "'[]'::jsonb)::text,'UTF8')),'hex') from supabase_migrations.schema_migrations m where m.version <= '" +
      nonce + "') is distinct from '" + sha + "'",
    "  then raise exception 'STAGING_SUFFIX_PREDECESSOR_CHANGED'; end if;",
    'end $stage_ledger$;',
  ].join('\n');
}

function literalEpoch(value) {
  assert.match(value, uuid);
  return "'" + value + "'::uuid";
}

function heldChecks(operation) {
  const campaign = literalEpoch(operation.campaignEpoch);
  const writer = literalEpoch(operation.writerEpoch);
  const admission = literalEpoch(operation.admissionEpoch);
  const expected = campaignBodies.map(([signature, sha]) => "('" + signature + "','" + sha + "')").join(',');
  return [
    'do $stage_campaign$ begin',
    '  if (select count(*) from (values ' + expected + ') expected(signature,digest)',
    '      join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(expected.signature)',
    "      where pg_catalog.pg_get_userbyid(p.proowner)='postgres'",
    "        and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=expected.digest) <> " + campaignBodies.length,
    "  then raise exception 'STAGING_CAMPAIGN_CONTROL_DRIFT'; end if;",
    '  if not exists(select 1 from staging_campaign.fence where singleton and held and not sealed and epoch=' +
      campaign + ' for update)',
    "  then raise exception 'STAGING_CAMPAIGN_HOLD_MISSING'; end if;",
    '  if staging_campaign.attest_drain(' + campaign + ') is distinct from true',
    "  then raise exception 'STAGING_CAMPAIGN_NOT_DRAINED'; end if;",
    'end $stage_campaign$;',
    'select staging_writer_admission.require_drained(' + admission + ');',
    'select staging_writer_hold.require_apply_hold(' + writer + ');',
  ].join('\n');
}

// Pure plan only. A protected caller must independently prove writer
// authorization and the target connection before executing either statement.
export function renderStagingJournalPlan(rows, operation, receipt, now=Date.now()) {
  const {project,head,runId,jobId,requestDigest,endsAt}=requireCurrentNativeStagingReceipt(receipt,now);
  assert.equal(project,PROJECT);
  assert.equal(operation.projectRef,project);
  assert.equal(operation.sourceCommit,head);
  assert.equal(operation.requestDigest,requestDigest);
  assert.equal(operation.baselineSha256,exactBaseline);
  assert.deepEqual(rows.map(({version,name,sourceSha256})=>[version,name,sourceSha256]),
    batch.map(({version,name,sourceSha256})=>[version,name,sourceSha256]));
  return Object.freeze({
    // Execute and commit the reservation before sending the guarded batch.
    reservationSql: "select staging_cutover_journal.reserve('" + requestDigest + "','" + exactSource +
      "'," + runId + "," + jobId + ",'" + endsAt + "'::timestamptz);",
    transactionSql: renderGuardedBatch(rows,operation,receipt,now),
  });
}

// Omit the receipt only for the existing offline qualification renderer. This
// function and its output do not supply credentials or hosted write authority.
export function renderGuardedBatch(rows, operation, receipt, now=Date.now()) {
  const journal=receipt===undefined ? undefined : requireCurrentNativeStagingReceipt(receipt,now);
  const request=journal && "'" + journal.requestDigest + "'";
  assert.equal(rows.length, 15);
  const base = renderAtomicBatch(rows, stagedPredicates(rows), 'apply');
  const purgeProbe = replaceOnce(BASELINE_PROBE,
    'create schema qualification_probe;\ncreate table ' + fixtureTable + ' as ',
    'create temp table staging_suffix_purge_before on commit drop as ');
  // Lock the ledger before the first snapshot and keep each original SQL body,
  // reviewed predicate and exact migration-ledger identity inside the same tx.
  const held = replaceOnce(base, advisory + '\n' + ledgerLock, [
    ledgerLock,
    advisory,
    ledgerGuard(baselineRows, operation.baselineSha256),
    heldChecks(operation),
    purgeProbe,
    "do $stage_probe$ begin if (select count(*) from " + probeTable + ")<>2 " +
      "then raise exception 'STAGING_PURGE_BASELINE_MISSING'; end if; end $stage_probe$;",
  ].join('\n'));
  // Begin after the compiler's final precondition (including player sessions)
  // but before the first migration body. Any failure rolls this back too.
  const preEnd='end $pre$;';
  const applying=journal ? replaceOnce(held,preEnd,preEnd+'\nselect staging_cutover_journal.begin_apply(' +
    [request,journal.runId,journal.jobId,literalEpoch(operation.admissionEpoch),literalEpoch(operation.writerEpoch)].join(',')+');') : held;
  assert(applying.endsWith('\ncommit;\n'));
  return applying.slice(0, -'commit;\n'.length) + [
    ledgerGuard(committedRows, operation.baselineSha256),
    'select staging_writer_hold.seal_recovery(' + literalEpoch(operation.writerEpoch) + ');',
    'select staging_campaign.seal_v2(' + literalEpoch(operation.campaignEpoch) + ');',
    ...(journal ? ['select staging_cutover_journal.seal_commit(' + request + ');'] : []),
    'commit;\n',
  ].join('\n');
}

export function requireAuthorizedOperation(decision, source) {
  // Published #1069 verifies recovery and intentionally issues no live writer
  // authority. Evidence comes from the protected verifier, never dispatch JSON.
  const operation = decision.authorizedStagingOperation;
  if (decision.applyAuthorized !== true || decision.fenceVerified !== true ||
      operation?.phase !== 'apply' || operation.projectRef !== PROJECT || operation.sourceCommit !== source) {
    throw Error('STAGING_LIVE_WRITER_AUTHORITY_NOT_ISSUED');
  }
  assert.match(operation.baselineSha256, digest);
  assert.match(operation.writerEvidenceSha256, digest);
  return operation;
}


// Trusted transport locates and verifies exact recovery/qualification artifacts.
// Its current implementation explicitly returns applyAuthorized=false. No raw
// operation, caller permit or environment override is accepted by this entry.
export async function prepareExceptionalSource(source) {
  assert.match(source,/^[a-f0-9]{40}$/);
  const root = fileURLToPath(new URL('../../',import.meta.url));
  assert.equal(execFileSync('git',['--no-replace-objects','rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),source);
  const rows = await loadBatch(root);
  const localQualification = JSON.parse(await readFile(new URL('../../docs/operations/evidence/staging-suffix-apply-v1/qualification.json',import.meta.url),'utf8'));
  if (localQualification.status !== 'PASS') throw Error('STAGING_SUFFIX_QUALIFICATION_NOT_RUN');
  assert.equal(localQualification.sourceCommit,source);
  const request = await loadProtectedRequest('preflight');
  assert.equal(request.head,source);
  assert.deepEqual(request.qualification,localQualification);
  const postconditions = Object.fromEntries(Object.entries(stagedPredicates(rows))
    .map(([version, item]) => [version,{reviewed:true,sha256:item.sha256}]));
  assert.deepEqual(request.qualification.postconditions,postconditions);
  const operation = requireAuthorizedOperation(verifyProtectedEvidence(request),source);
  assert.equal(operation.baselineSha256,exactBaseline);
  // The old Business detach accepts only the 468-row ledger. A 483-row reopen,
  // the cleanup version predicates, and settlement of pre-v21 requests need an
  // independently approved, target-locked integration before SQL can be handed off.
  throw new Error('EXCEPTIONAL_RECOVERY_AND_CLEANUP_HANDOFF_UNQUALIFIED');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.argv[2],'check');
    await prepareExceptionalSource(process.argv[3]);
  } catch (error) {
    const publicCodes = new Set(['STAGING_SUFFIX_QUALIFICATION_NOT_RUN','STAGING_LIVE_WRITER_AUTHORITY_NOT_ISSUED',
      'EXCEPTIONAL_RECOVERY_AND_CLEANUP_HANDOFF_UNQUALIFIED']);
    console.error(publicCodes.has(error.message) ? error.message : 'EXCEPTIONAL_SOURCE_OR_AUTHORITY_REJECTED');
    process.exitCode=1;
  }
}
