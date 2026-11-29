/**
 * Offline staging-only orchestration. There are deliberately no hosted adapters.
 * The adapter contract requires service-observed facts, not dispatch inputs.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('./held-batch.json', import.meta.url)));
const sha = text => createHash('sha256').update(text).digest('hex');
const project = 'eecvbssdvarfcykcfrny';
const source = 'f04d410fe6566e66920316ae0600f808fe4569f2';
const batch = '2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602';
const baseline = 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const versions = manifest.files.map(row => row.version);
if (manifest.source !== source || manifest.digest !== batch || versions.length !== 15 ||
    new Set(versions).size !== 15 ||
    manifest.files.some((row,i) => !/^\d{14}$/.test(row.version) || !row.name.startsWith(row.version+"_") ||
      (i > 0 && row.version <= versions[i-1])) ||
    sha(manifest.files.map(row => row.name+' '+row.rawSha256).join('\n')) !== batch) {
  throw Error('EXACT_BATCH_MANIFEST_CHANGED');
}

function bound(value, binding) {
  return value?.project === project && value?.source === source && value?.batch === batch &&
    value?.baseline === baseline && value?.operationId === binding.operationId;
}
function terminalObservation(value, binding, hold) {
  if (!bound(value, binding) || value.holdId !== hold.holdId || value.terminal !== true ||
      value.inspectedIndependently !== true || value.cleanupDisarmed !== true ||
      value.predecessorDigest !== baseline) return null;
  if (value.result === 'aborted' && value.ledgerCount === 468 &&
      Array.isArray(value.appliedVersions) && value.appliedVersions.length === 0) {
    return 'abort';
  }
  if (value.result === 'committed' && value.ledgerCount === 483 &&
      JSON.stringify(value.appliedVersions) === JSON.stringify(versions) &&
      value.allPostconditions === true && value.recoverySealed === true) {
    return 'commit';
  }
  return null;
}
const held = reason => ({ result:'held', reason, migrationMayHaveRun:true });
async function preApplyAbort(binding, hold, io, reason) {
  // No migration was sent. Restore just the proved pause, never rearm cleanup.
  let confirmed;
  try {
    confirmed = await io.inspectPreApplyAbort(binding,hold.holdId);
  } catch { return {result:'held',reason,migrationMayHaveRun:false}; }
  if (!bound(confirmed,binding) || confirmed.holdId !== hold.holdId ||
      confirmed.noApplyIssued !== true || confirmed.ownedPauseConfirmed !== true ||
      confirmed.safeAbortRestore !== true || confirmed.cleanupDisarmed !== true ||
      confirmed.ledgerCount !== 468 || confirmed.predecessorDigest !== baseline) {
    return {result:'held',reason,migrationMayHaveRun:false};
  }
  try {
    const check = await io.reopenOnce(binding,hold.holdId,'abort');
    if (bound(check,binding) && check.holdId === hold.holdId &&
        check.reopened === true && check.outcome === 'abort' && check.cleanupDisarmed === true) {
      return {result:'aborted-and-reopened',reason,cleanupDisarmed:true};
    }
  } catch { /* Keep ambiguous restoration separate from a successful abort. */ }
  return {result:'held',reason:'pre-apply-reopen-unverified',migrationMayHaveRun:false};
}

export async function coordinateStaging(binding, io) {
  if (!bound(binding,binding) || !/^[0-9a-f]{64}$/.test(binding.operationId)) return {result:'refused',reason:'scope'};
  // Adapter must check native approval, current versions, and both reopen paths
  // before admitting even the first pause. No synthetic input can become a grant.
  const pre = await io.preflight(binding);
  if (!bound(pre,binding) || pre.nativeApprovalVerified !== true ||
      pre.abortRestoreReady !== true || pre.committedReopenReady !== true ||
      pre.cleanupDisarmed !== true || pre.ledgerCount !== 468 ||
      pre.activePlayerSessions !== 0 || pre.windowOpen !== true) return {result:'refused',reason:'preflight'};
  if (await io.claimOnce(binding) !== true) return {result:'refused',reason:'already-attempted'};
  let pause;
  try {
    pause = await io.pause(binding);
  } catch {
    return {result:'held',reason:'pause-outcome-unknown',migrationMayHaveRun:false};
  }
  if (!bound(pause,binding) || !/^[0-9a-f]{64}$/.test(pause.holdId ?? '') ||
      pause.holdVerified !== true || pause.cleanupDisarmed !== true) {
    return {result:'held',reason:'pause-unverified',migrationMayHaveRun:false};
  }
  let drain;
  try {
    drain = await io.inspectDrain(binding,pause.holdId);
  } catch {
    return preApplyAbort(binding,pause,io,'drain-inspection-failed');
  }
  if (!bound(drain,binding) || drain.holdId !== pause.holdId ||
      drain.staffIngressClosed !== true || drain.staffRequestsSettled !== true ||
      drain.cleanupIngressClosed !== true || drain.cleanupRequestsSettled !== true ||
      drain.campaignAndDatabaseDrained !== true || drain.windowOpen !== true) {
    return preApplyAbort(binding,pause,io,'writers-not-proven-settled');
  }
  // Apply at most once. Do not use the writer's reply to decide whether to reopen.
  try { await io.applyOnce(binding,pause.holdId); } catch { /* Observe; never retry. */ }
  let observation;
  try { observation = await io.inspectTransaction(binding,pause.holdId); } catch { return held('transaction-inspection-failed'); }
  const outcome = terminalObservation(observation,binding,pause);
  if (!outcome) return held('transaction-outcome-unverified');
  try {
    const check = await io.reopenOnce(binding,pause.holdId,outcome);
    if (!bound(check,binding) || check.reopened !== true || check.outcome !== outcome ||
        check.holdId !== pause.holdId || check.cleanupDisarmed !== true) {
      return {...held('reopen-unverified'),outcome};
    }
  } catch { return {...held('reopen-outcome-unknown'),outcome}; }
  return {result:outcome==='commit'?'committed-and-reopened':'aborted-and-reopened',cleanupDisarmed:true};
}
