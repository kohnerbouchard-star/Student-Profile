import { demand, digest } from './common.mjs';

export const PHASES = Object.freeze(['qualification', 'preflight', 'recovery', 'maintenance', 'database', 'schema', 'edge', 'web', 'origins', 'runtime', 'acceptance', 'publication', 'resume']);
export function newReceipt({ environment, operation, manifest, configuration, runId, runAttempt, now = new Date() }) {
  return { schemaVersion: 1, kind: 'econovaria-release-receipt', releaseId: manifest.id,
    candidateSha256: manifest.candidateSha256, sourceCommit: manifest.source.commit,
    environment, operation, projectRef: configuration.environments[environment].supabase.projectRef,
    status: 'running', phase: 'qualification', runId: String(runId), runAttempt: Number(runAttempt),
    startedAt: now.toISOString(), containsSecretValues: false,
    steps: Object.fromEntries(PHASES.map(name => [name, { status: 'pending' }])),
    databaseWriteAttempted: false, databaseApplied: false, databaseCommitUncertain: false, published: false, workersResumed: false };
}
export function sealReceipt(receipt) {
  const { receiptSha256: _old, ...content } = receipt;
  return { ...content, receiptSha256: digest(content) };
}
export function validateReceipt(receipt, { manifest, environment, configuration, runId, runAttempt, requireComplete = true, now = Date.now(), checkAge = true }) {
  const { receiptSha256, ...content } = receipt ?? {};
  demand(receipt?.schemaVersion === 1 && receipt.kind === 'econovaria-release-receipt' &&
    digest(content) === receiptSha256 && receipt.containsSecretValues === false,
  'RECEIPT_DIGEST', 'Release receipt is invalid or was modified.');
  demand(receipt.releaseId === manifest.id && receipt.candidateSha256 === manifest.candidateSha256 &&
    receipt.sourceCommit === manifest.source.commit && receipt.environment === environment &&
    receipt.projectRef === configuration.environments[environment].supabase.projectRef &&
    String(receipt.runId) === String(runId) && Number(receipt.runAttempt) === Number(runAttempt), 'RECEIPT_IDENTITY', 'Release receipt targets another candidate, environment, or workflow run attempt.');
  if (requireComplete) {
    demand(receipt.operation !== 'prepare-database' && !receipt.preparationPreflight,
      'RECEIPT_INCOMPLETE', 'Database preparation cannot certify a runtime release.');
    demand(receipt.status === 'completed' && receipt.published === true && PHASES.every(phase =>
      ['verified', 'not_required'].includes(receipt.steps?.[phase]?.status)),
    'RECEIPT_INCOMPLETE', 'The candidate has not completed every required release phase.');
    demand(receipt.steps.schema.status === 'verified' && receipt.steps.runtime.status === 'verified' &&
      receipt.steps.acceptance.status === 'verified' && receipt.steps.acceptance.player === 'passed' &&
      receipt.steps.acceptance.staff === 'passed', 'RECEIPT_ACCEPTANCE', 'Schema, served identity, Player and Staff acceptance are required.');
    const completed = Date.parse(receipt.completedAt);
    demand(Number.isFinite(completed) && completed <= now && (!checkAge || now - completed <= configuration.qualification.receiptMaxAgeMs),
      'RECEIPT_EXPIRED', 'Staging acceptance is stale; qualify this exact candidate again.');
  }
  return receipt;
}

export function receiptSummary(receipt) {
  const lines = [
    `# Release ${receipt.status}`, '',
    `Environment: **${receipt.environment}**  `,
    `Source: \`${receipt.sourceCommit}\`  `,
    `Release: \`${receipt.releaseId}\``, '',
    ...(receipt.operation === 'prepare-database' || receipt.preparationPreflight
      ? ['Database preparation only. Traffic stays closed. No runtime acceptance, publication or promotion.', ''] : []),
    '| Phase | Result |', '| --- | --- |',
    ...PHASES.map(phase => `| ${phase} | ${receipt.steps?.[phase]?.status ?? 'pending'} |`), '',
    ...(receipt.schedulerRegistration ? [
      `Staging scheduler registration: **${receipt.schedulerRegistration.status === 'verified'
        ? 'disabled and verified' : 'outcome uncertain, inspect before retry'}**  `,
    ] : []),
    `Migration application: **${receipt.databaseApplied ? 'committed and verified' : receipt.databaseCommitUncertain ? 'commit outcome uncertain; inspect live ledger' : 'not attempted by this run'}**  `,
    `Web publication: **${receipt.published ? 'verified' : 'not verified'}**  `,
    `Worker resume: **${receipt.workersResumed ? 'verified' : 'not performed'}**`,
  ];
  if (receipt.failure) lines.push('', `Stopped at **${receipt.phase}** (\`${receipt.failure.code}\`).`,
    'Use this receipt and the saved maintenance state when resuming or recovering the release.');
  return `${lines.join('\n')}\n`;
}
