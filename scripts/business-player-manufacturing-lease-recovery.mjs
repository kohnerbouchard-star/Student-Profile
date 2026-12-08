import assert from "node:assert/strict";
import {
  openPsqlSession,
  runJson,
  runSql,
  sqlLiteral,
} from "./business-phase10-atomic-settlement-database-support.mjs";

// Uses the committed synthetic fixture left by verifyBusinessPlayerManufacturingConcurrency.
export async function verifyManufacturingLeaseRecovery(game) {
  const gameId = sqlLiteral(game.id);
  const player = sqlLiteral(game.ownerId);
  const business = sqlLiteral(game.businessKey);
  const tick = "begin; set local role service_role; select count(*) from public.run_due_autonomous_timed_services_v1(clock_timestamp()); commit;";
  const outputStock = () => runJson(`select to_jsonb(coalesce(sum(holding.quantity_owned),0))::text
    from public.inventory_holdings holding
    join public.inventory_accounts account on account.id=holding.inventory_account_id
    join public.game_items item on item.id=holding.game_item_id
    where holding.game_session_id=${gameId} and account.account_kind='finished_goods'
      and item.canonical_key='loop_manufacturing_output';`);
  const startingStock = outputStock();
  const product = runJson(`select to_jsonb(public_key)::text from public.business_products
    where game_session_id=${gameId} and business_id=${sqlLiteral(game.businessId)} and name='Loop Manufactured Output';`);
  const { jobKey } = runJson(`select public.start_player_business_manufacturing_job_v2(
    ${gameId},${player},${business},${sqlLiteral(product)},2,'expedite','loop-manufacturing-race-lease-recovery')::text;`);
  const readPlayerJob = () => runJson(`select job::text
    from jsonb_array_elements(public.list_player_business_manufacturing_jobs_v2(${gameId},${player},${business},100)) job
    where job->>'jobKey'=${sqlLiteral(jobKey)};`);
  assert.equal(readPlayerJob().status, "queued");
  runSql(`${tick} select pg_sleep(greatest(0,(select extract(epoch from completes_at-clock_timestamp())
    from public.business_manufacturing_jobs where game_session_id=${gameId} and public_key=${sqlLiteral(jobKey)})) + 0.05);`);
  assert.equal(readPlayerJob().status, "in_progress");

  const departedWorker = openPsqlSession("mfg_expiring_worker");
  const recoveryWorker = openPsqlSession("mfg_recovery_worker");
  try {
    await Promise.all([departedWorker.waitFor("SESSION_READY:"), recoveryWorker.waitFor("SESSION_READY:")]);
    const departedPid = departedWorker.takeOutput().match(/SESSION_READY:(\d+)/u)?.[1];
    const recoveryPid = recoveryWorker.takeOutput().match(/SESSION_READY:(\d+)/u)?.[1];
    assert.ok(departedPid && recoveryPid && departedPid !== recoveryPid, "use distinct PostgreSQL backends");
    departedWorker.write(`begin; set local role service_role;
      select jsonb_build_object('id',job_id,'token',lease_token)::text
      from public.claim_due_business_manufacturing_jobs_v2(${gameId},1,90);
      commit; select 'LEASE_COMMITTED';`);
    await departedWorker.waitFor("LEASE_COMMITTED");
    const lease = JSON.parse(departedWorker.takeOutput().split(/\r?\n/u).find((line) => line.startsWith("{")));
    const jobId = sqlLiteral(lease.id);
    assert.equal(runJson(`select to_jsonb(public_key)::text from public.business_manufacturing_jobs where id=${jobId};`), jobKey);
    departedWorker.close();

    recoveryWorker.write(`${tick} select 'LIVE_LEASE_CHECKED';`);
    await recoveryWorker.waitFor("LIVE_LEASE_CHECKED");
    assert.equal(readPlayerJob().status, "in_progress");
    // Age the committed lease on the disposable fixture, where no worker owns it now.
    runSql(`update public.business_manufacturing_jobs set completion_lease_expires_at=clock_timestamp()-interval '1 second'
      where id=${jobId} and game_session_id=${gameId} and completion_lease_token=${sqlLiteral(lease.token)};`);
    recoveryWorker.write(`${tick} ${tick} select 'RECOVERY_TICKS_FINISHED';`);
    await recoveryWorker.waitFor("RECOVERY_TICKS_FINISHED");
    assert.equal(departedWorker.errors, "");
    assert.equal(recoveryWorker.errors, "");
    const proof = runJson(`select jsonb_build_object('attempts',job.completion_attempt_count,
      'receipts',(select count(*) from public.business_manufacturing_completion_receipts r where r.job_id=job.id))::text
      from public.business_manufacturing_jobs job where job.id=${jobId} and job.game_session_id=${gameId};`);
    assert.deepEqual(proof, { attempts: 2, receipts: 1 });
    const refreshed = readPlayerJob();
    assert.equal(refreshed.status, "completed");
    assert.equal(Number(refreshed.completedOutputQuantity), 6);
    assert.equal(outputStock(), startingStock + 6);
    console.log("ok - replacement PostgreSQL session preserves the live lease, recovers the expired lease, and posts six finished units exactly once in the authoritative Player read");
  } finally {
    departedWorker.close();
    recoveryWorker.close();
  }
}
