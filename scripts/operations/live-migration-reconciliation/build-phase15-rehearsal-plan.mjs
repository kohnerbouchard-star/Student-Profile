#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPhase15Migrations, PHASE15_END, PHASE15_CUTOFF, PHASE15_COMMON_COUNT, PRODUCTION_PRELUDE } from "./build-phase15-forward-bundle.mjs";
import { verifyLedger, verifyLedgerPrefix } from "./verify-phase15-ledger.mjs";

const directory = fileURLToPath(new URL("../../../backend/supabase/migrations/", import.meta.url));
export const NONCE_SUFFIX = Object.freeze({
  order: 1,
  filename: "20260921044500_reconcile_internal_runner_nonce_service_role_authority_v1.sql",
  version: "20260921044500",
  name: "reconcile_internal_runner_nonce_service_role_authority_v1",
  sourceSha256: "5c561f2bd09a2c010cb36650242c29a04d3b2ad8920043c1055db6f350d38d54",
  rawSha256: "5eeaa1f631f4f532835b92f344bdafe62d6ee0690e785991e9e419f025841466",
  statementCount: 1,
});

// Independently approved suffixes; immutable Phase15 manifests/certificates stay unchanged.
export const APPROVED_SUFFIXES = Object.freeze([NONCE_SUFFIX,
  Object.freeze({"order": 2,"filename": "20261004145731_add_loan_liability_contract_v1.sql","version": "20261004145731","name": "add_loan_liability_contract_v1","sourceSha256": "68db868ce5dcaeb2cc166be3e8a2f007e56564906fa8cf9bf0793ba716fd28ea","rawSha256": "9aaafa96b25d981d1bfece7ed1f64c185a0f8c0c35ca774fa09a23adfcacd5e0","statementCount": 1}),
  Object.freeze({"order": 3,"filename": "20261004202506_reconcile_loan_liability_purge_graph_v1.sql","version": "20261004202506","name": "reconcile_loan_liability_purge_graph_v1","sourceSha256": "87385e44df78a4649f35ed3e39630c83a30fe3ec0b895e4f4d5508e7005ce9b8","rawSha256": "b8d24a799eba7ef55f93132888daf8bdbb75d12e78bc17c272dceb39e2a3c456","statementCount": 1}),
  Object.freeze({"order":4,"filename":"20261004221307_prepare_business_loan_bindings_v1.sql","version":"20261004221307","name":"prepare_business_loan_bindings_v1","sourceSha256":"cd36eee2482087b584e8fbe4edb3235178ab1d255364937d1edbfd2c0df1917c","rawSha256":"7bf22dd6bd3d10881b52a2cab44f127d836064bf15e66b291c724ac54a094ea7","statementCount":1}),
  Object.freeze({"order":5,"filename":"20261004235046_add_private_business_loan_sales_assessment_v1.sql","version":"20261004235046","name":"add_private_business_loan_sales_assessment_v1","sourceSha256":"1a48a858950985ae579c09a310ced25ae8741f63d84530d70d00f8917c925e69","rawSha256":"26a09c87287ff685493d8a5aec4f9e5478cd6ff49c9cb925104939bb5cc4021d","statementCount":1}),
  Object.freeze({"order":6,"filename":"20261005004013_add_gated_business_loan_submission_v1.sql","version":"20261005004013","name":"add_gated_business_loan_submission_v1","sourceSha256":"d77267442bf98917b2531c394285128d909e3dd76bd3b04f32f4b6980a061956","rawSha256":"e9ab53f6d86cfe0712c5366ee8f174b7331a23ddcb210056d0bd4bd3f6b77ab2","statementCount":1}),
  Object.freeze({"order":7,"filename":"20261005212732_system_account_recovery_v1.sql","version":"20261005212732","name":"system_account_recovery_v1","sourceSha256":"eea1adcd5992a8bc6b40fe1d7f4ca196cd07fb38b0af4d1cf4698a17bda6b9fe","rawSha256":"05bde9fe9bb9e6a0f3024e8f0ab2b189cc75e513e1bcc70fd933600f5a0e0d93","statementCount":1}),
  Object.freeze({"order":8,"filename":"20261007221252_system_account_recovery_targets_v2.sql","version":"20261007221252","name":"system_account_recovery_targets_v2","sourceSha256":"4a67f0a36dc310c1bc98a121364148bb9221923e173026e2b749a207866c6b0a","rawSha256":"3f2fab06e884df2b463809f1e953f6d9926cd07314a108c52cfc74830284b474","statementCount":1}),
  Object.freeze({"order":9,"filename":"20261009000000_fence_campaign_effect_acknowledgements_v2.sql","version":"20261009000000","name":"fence_campaign_effect_acknowledgements_v2","sourceSha256":"d011ef91c21d9f8ce4ae93364c332e368a9f1101fb2decb74e91a8e368f7db7b","rawSha256":"adc44f3ca4def361179c6610c0b952c200b26c697f0025aaf3724022ae1c27b7","statementCount":1}),
  Object.freeze({"order":10,"filename":"20261010040738_economic_core_request_claims_v1.sql","version":"20261010040738","name":"economic_core_request_claims_v1","sourceSha256":"2b6e4533392550f497db25d3ffdd0cfe9a50bbfb91b335d6971c967d6ef30ada","rawSha256":"4a324bd5d4395fe05a40347492f5c80f11cb9d701e509f1b0e67cb51edbbe5c2","statementCount":1}),
  Object.freeze({"order":11,"filename":"20261103082647_cast_staff_password_reset_permission_version_v2.sql","version":"20261103082647","name":"cast_staff_password_reset_permission_version_v2","sourceSha256":"cac8792d89e8de56effd83b0d6609d87ab6f7b0f57b898808c05d2bbbdb4ddb3","rawSha256":"27378476156232b0afa270f705195c4bc64613d874fb7f70301d3f06a882b708","statementCount":1}) ,
  Object.freeze({"order":12,"filename":"20261103082914_qualify_business_loan_review_status_v1.sql","version":"20261103082914","name":"qualify_business_loan_review_status_v1","sourceSha256":"494723123a23bdbaf246ab67cb9ee99e380912f5f6af7b6f72aa5dd5fdf5f6ec","rawSha256":"bed861c3953fabe0b3b38863607b9b257e20afc288e7ca3ce660f55323eb2d19","statementCount":1}) ,
  Object.freeze({"order":13,"filename":"20261109120000_business_player_loop_commands_v1.sql","version":"20261109120000","name":"business_player_loop_commands_v1","sourceSha256":"8fe5a9af5723340315f01e0fbe844630ea8191c0015efd40deb8c15e5c73bd3d","rawSha256":"92199385e92dfacc6006ef8df21a2d69cb8e67deda538c4182d7f9183818c324","statementCount":1}) ,
  Object.freeze({"order":14,"filename":"20261109121000_repair_business_manufacturing_runtime_v2.sql","version":"20261109121000","name":"repair_business_manufacturing_runtime_v2","sourceSha256":"9940b224a8adfff4f88fa1259f9b9cdc10e0eeb19c6e249c25210f3c6aee743d","rawSha256":"c1ab9a4321cdc6e371d083687deb4bdca0339900c7be1090fa6e09adf79c68f0","statementCount":1}) ,
  Object.freeze({"order":15,"filename":"20261110180000_admin_import_player_roster_v1.sql","version":"20261110180000","name":"admin_import_player_roster_v1","sourceSha256":"b9a732c03fd1481f336d17e6a5acdaf676f1922357a58874e42cf5c9a3328575","rawSha256":"3597f9169f0baf98a8a813cb01a14348e081352e47e6b30ed16034af803a956c","statementCount":1}),
  Object.freeze({"order":16,"filename":"20261113025003_player_login_private_lookup_v1.sql","version":"20261113025003","name":"player_login_private_lookup_v1","sourceSha256":"f9d96baed3832c00a88df1580dc803582910a4406e585118e057995716cb7f12","rawSha256":"48ed5a9ed6abd59b69c23bef68a274e6fbe402a61bd35739d26b5b27afb00aa2","statementCount":1}),
  Object.freeze({"order":17,"filename":"20261117050144_baseline_function_name_resolution_v1.sql","version":"20261117050144","name":"baseline_function_name_resolution_v1","sourceSha256":"794302a847f012d3c8f95b123a2c81d7164e56afe1486c8c9d3fe3458eaade4a","rawSha256":"6a5b35644f79fcddf285c911bfb398278c5c4b326c80cd87b7a545de601ee6d4","statementCount":1}),
  Object.freeze({"order":18,"filename":"20261117050145_fx_bootstrap_temporal_provenance.sql","version":"20261117050145","name":"fx_bootstrap_temporal_provenance","sourceSha256":"93a016b11d7a48fd77f548016881667e95d37f336f32c557dd4c0d6a48a65561","rawSha256":"dc4e0571e1be9285bf64fff0dd28cb9cfd6e27e628e1d0e00b870e413d6d0608","statementCount":1}),
  Object.freeze({"order":19,"filename":"20261130085304_story_fx_readiness_at_claim.sql","version":"20261130085304","name":"story_fx_readiness_at_claim","sourceSha256":"e0d65a1c053c304926422bfe0d22b092f9a10068ed15ceb19de646140cc8d5a5","rawSha256":"7ccf5cc9e3064eb11a32e21ed3e511b3a97498de5ee441fafd4276e616317db6","statementCount":1}),
  Object.freeze({"order":20,"filename":"20261202083418_qualify_loan_review_preserve_checking_v1.sql","version":"20261202083418","name":"qualify_loan_review_preserve_checking_v1","sourceSha256":"2a6673aac8c7ea64d97331b82a8a105cf922432ccf3a09fa753cf4488ccf203a","rawSha256":"365f4b3de209bbc10194578ba7910b4074eef0336910200813e88501b4b9bb3e","statementCount":1})
]);

export async function buildRehearsalPlan(bundle, migrationsDirectory = directory) {
  const expected = await loadPhase15Migrations(bundle.environment, migrationsDirectory);
  assert.equal(bundle.schemaVersion, 1);
  assert.equal(bundle.cutoff, PHASE15_CUTOFF);
  assert.equal(bundle.commonMigrationCount, PHASE15_COMMON_COUNT);
  assert.equal(bundle.preludeMigrationCount, bundle.environment === "production" ? PRODUCTION_PRELUDE.length : 0);
  assert.equal(bundle.migrationCount, expected.length);
  assert.deepEqual(bundle.migrations, expected.map(({ order, filename, version, name, sourceSha256, outerTransactionStripped }) => ({
    order, filename, version, name, sourceSha256, statementCount: 1, outerTransactionStripped,
  })), "Immutable bundle identity/order/digest mismatch.");
  const later = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql") && name.slice(0, 14) > PHASE15_END).sort();
  assert.deepEqual(later, APPROVED_SUFFIXES.map(row => row.filename), "Unapproved or missing post-bundle suffix.");
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  for (const suffix of APPROVED_SUFFIXES) {
    const source = await readFile(path.join(migrationsDirectory, suffix.filename));
    assert.equal(digest(source), suffix.rawSha256, "Suffix raw digest mismatch.");
    assert.equal(digest(source.toString("utf8").replaceAll("\r\n", "\n").trim()), suffix.sourceSha256);
  }
  return { schemaVersion: 1, bundle, suffix: { schemaVersion: 1, environment: bundle.environment,
    migrationCount: APPROVED_SUFFIXES.length, migrations: APPROVED_SUFFIXES } };
}

export function partitionRehearsalLedger(plan, live) {
  const expected = [...plan.bundle.migrations, ...plan.suffix.migrations];
  assert.ok(Array.isArray(live), "Ledger must be an array.");
  assert.ok(live.length <= expected.length, "Unexpected post-bundle ledger entries.");
  assert.deepEqual(live.map((row) => String(row.version)), expected.slice(0, live.length).map((row) => row.version), "Ledger is not a contiguous bundle-plus-suffix prefix.");
  const manifest = { schemaVersion: 1, environment: plan.bundle.environment, migrations: expected };
  if (live.length === expected.length) verifyLedger(manifest, live);
  else if (live.length) verifyLedgerPrefix(manifest, live);
  const bundleRows = live.slice(0, plan.bundle.migrationCount);
  const suffixRows = live.slice(plan.bundle.migrationCount);
  return {
    bundleRows, suffixRows,
    suffixLedgerVerified: suffixRows.length === plan.suffix.migrationCount,
    pendingSuffix: plan.suffix.migrations.slice(suffixRows.length).map((row) => row.filename),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [manifestPath, ledgerPath] = process.argv.slice(2);
  assert.ok(manifestPath, "Usage: build-phase15-rehearsal-plan.mjs MANIFEST [LEDGER]");
  const plan = await buildRehearsalPlan(JSON.parse(await readFile(manifestPath, "utf8")));
  const value = ledgerPath ? partitionRehearsalLedger(plan, JSON.parse(await readFile(ledgerPath, "utf8"))) : plan;
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
