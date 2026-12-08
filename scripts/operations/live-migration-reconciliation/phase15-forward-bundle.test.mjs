import assert from "node:assert/strict";
import { readFile, mkdtemp, cp, copyFile, writeFile, rm, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildRehearsalPlan, partitionRehearsalLedger, NONCE_SUFFIX, APPROVED_SUFFIXES } from "./build-phase15-rehearsal-plan.mjs";
import test from "node:test";

import {
  buildForwardBundle,
  loadPhase15Migrations,
  PHASE15_COMMON_COUNT,
  PHASE15_END,
  PRODUCTION_PRELUDE,
  stripOuterTransaction,
} from "./build-phase15-forward-bundle.mjs";
import {
  normalizeSupabaseApplicationRestorePair,
  normalizeSupabaseHostedPair,
} from "./compare-schema-snapshots.mjs";
import { verifyLedger, verifyLedgerPrefix } from "./verify-phase15-ledger.mjs";

const migrationsDirectory = path.resolve("backend/supabase/migrations");
const historicalTip = APPROVED_SUFFIXES.at(-1).version;
let historicalDirectory;
let laterMigrations;

test.before(async () => {
  historicalDirectory = await mkdtemp(path.join(tmpdir(), "phase15-historical-"));
  const migrations = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql"));
  laterMigrations = migrations.filter((name) => name.slice(0, 14) > historicalTip);
  // The fixture still includes every file through the certified tip. The real
  // planner verifies the exact file order and digests within that boundary.
  await Promise.all(migrations.filter((name) => name.slice(0, 14) <= historicalTip).map((name) =>
    copyFile(path.join(migrationsDirectory, name), path.join(historicalDirectory, name))));
});

test.after(async () => {
  if (historicalDirectory) await rm(historicalDirectory, { recursive: true, force: true });
});

function immutableManifest(environment) {
  const text = execFileSync(process.execPath, [
    "scripts/operations/live-migration-reconciliation/build-phase15-forward-bundle.mjs",
    "--environment", environment, "--mode", "rollback", "--format", "manifest",
  ], { encoding: "utf8" });
  const digest = createHash("sha256").update(text).digest("hex");
  assert.equal(digest, environment === "staging"
    ? "75c84a56327ef8ca59090887a3f9bfcd187c8e7d8760935f365453a2d0f0591a"
    : "35b59274a80760d5b09d0aea3b89f2b3de0de2db30417d5e509b261f4cb4602f");
  return JSON.parse(text);
}

for (const environment of ["staging", "production"]) {
  test(`${environment} rehearsal preserves immutable bytes and accounts for suffix across ledger states`, async () => {
    const bundle = immutableManifest(environment);
    const before = JSON.stringify(bundle);
    const plan = await buildRehearsalPlan(bundle, historicalDirectory);
    assert.equal(JSON.stringify(bundle), before);
    assert.equal(plan.bundle.migrationCount, environment === "staging" ? 151 : 169);
    assert.deepEqual(plan.suffix.migrations, APPROVED_SUFFIXES);
    const rows = [...bundle.migrations, ...plan.suffix.migrations].map((row) => ({
      version: row.version, name: row.name, sha256: row.sourceSha256, statementCount: 1,
    }));
    for (const count of [0, 1, bundle.migrationCount - 1, ...Array.from({ length: APPROVED_SUFFIXES.length + 1 }, (_, i) => bundle.migrationCount + i)]) {
      const result = partitionRehearsalLedger(plan, rows.slice(0, count));
      assert.equal(result.bundleRows.length, Math.min(count, bundle.migrationCount));
      assert.equal(result.suffixRows.length, Math.max(0, count - bundle.migrationCount));
      assert.equal(result.suffixLedgerVerified, count === rows.length);
      assert.deepEqual(result.pendingSuffix, APPROVED_SUFFIXES.slice(Math.max(0, count - bundle.migrationCount)).map(row => row.filename));
    }
    for (const invalid of [
      [rows.at(-1)], rows.slice(1), [rows[1], rows[0]], [...rows, rows.at(-1)],
      [...rows.slice(0, -1), { ...rows.at(-1), version: "20990101000000" }],
      ...["sha256", "name", "statementCount"].map((field) => [
        ...rows.slice(0, -1), { ...rows.at(-1), [field]: field === "statementCount" ? 2 : "tampered" },
      ]),
    ]) assert.throws(() => partitionRehearsalLedger(plan, invalid));
    const altered = structuredClone(bundle);
    altered.migrations.reverse();
    await assert.rejects(buildRehearsalPlan(altered, historicalDirectory), /identity\/order\/digest mismatch/u);
  });
}

test("rehearsal rejects changed, missing or unapproved suffix before host access", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "phase15-rehearsal-"));
  try {
    await cp(historicalDirectory, directory, { recursive: true });
    const bundle = immutableManifest("staging");
    const suffixPath = path.join(directory, NONCE_SUFFIX.filename);
    const source = await readFile(suffixPath);
    const selectedByOldShell = (await readdir(directory)).filter((name) => name.endsWith(".sql") && name.slice(0, 14) >= "20260819062000" && name.slice(0, 14) <= NONCE_SUFFIX.version);
    assert.equal(selectedByOldShell.length, 152, "retain the original 151-versus-152 reproduction");
    await buildRehearsalPlan(bundle, directory);
    for (const registered of APPROVED_SUFFIXES.slice(1)) {
      const candidate = path.join(directory, registered.filename), original = await readFile(candidate);
      await writeFile(candidate, Buffer.concat([original, Buffer.from("\n")]));
      await assert.rejects(buildRehearsalPlan(bundle, directory), /raw digest mismatch/u);
      await rm(candidate);
      await assert.rejects(buildRehearsalPlan(bundle, directory), /missing post-bundle/u);
      await writeFile(candidate, original);
    }
    await writeFile(suffixPath, Buffer.concat([source, Buffer.from("\n")]));
    await assert.rejects(buildRehearsalPlan(bundle, directory), /raw digest mismatch/u);
    await rm(suffixPath);
    await assert.rejects(buildRehearsalPlan(bundle, directory), /missing post-bundle/u);
    await writeFile(suffixPath, source);
    await writeFile(path.join(directory, "20990101000000_unapproved.sql"), "select 1;");
    await assert.rejects(buildRehearsalPlan(bundle, directory), /Unapproved/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("hosted admission still rejects later migrations in the complete checkout", async () => {
  for (const environment of ["staging", "production"]) {
    const planning = buildRehearsalPlan(immutableManifest(environment));
    if (laterMigrations.length > 0) {
      await assert.rejects(planning, /Unapproved or missing post-bundle suffix/u);
    } else {
      assert.deepEqual((await planning).suffix.migrations, APPROVED_SUFFIXES);
    }
  }
});

test("shell binds separate suffix evidence without changing immutable certificate accounting", async () => {
  const source = await readFile("scripts/operations/live-migration-reconciliation/rehearse-live-shaped-upgrade.sh", "utf8");
  assert.ok(source.indexOf('"$manifest_path" > "$plan_path"') < source.indexOf("supabase start"));
  assert.ok(source.indexOf("UNVERIFIED_REHEARSAL_LEDGER") < source.indexOf('echo "Applying $migration"'));
  assert.match(source, /\.bundle\.migrations\[\]\.version, \.suffix\.migrations\[\]\.version/u);
  assert.match(source, /or version > '20260920082200'/u);
  assert.match(source, /all_pending=\("\$\{pending_migrations\[@\]\}" "\$\{pending_suffix\[@\]\}"\)/u);
  assert.match(source, /postBundleSuffix:/u);
  assert.match(source, /certified_count="\$\{#selected_migrations\[@\]\}"/u);
  assert.match(source, /commonForwardMigrationCount: Number\(process.env.PHASE15_COMMON_FORWARD_COUNT\)/u);
  assert.match(source, /canonicalApplicationSchemaMatched: schemaComparisonExit === 0/u);
  assert.doesNotMatch(source, /Expected 151 forward migrations/u);
});

test("actual shell application loop separates bundle/suffix logs and fails on suffix error", async () => {
  const source = await readFile("scripts/operations/live-migration-reconciliation/rehearse-live-shaped-upgrade.sh", "utf8");
  const loop = source.slice(source.indexOf('all_pending=('), source.indexOf('\nfailed_migration=""\ncapture_local_snapshot'));
  const fixture = await mkdtemp(path.join(tmpdir(), "phase15-shell-"));
  try {
    for (const environment of ["staging", "production"]) {
      const plan = await buildRehearsalPlan(immutableManifest(environment), historicalDirectory);
      for (const [bundlePending, suffixPending, failSuffix] of [[true, true, false], [false, true, false], [false, false, false], [false, true, true]]) {
        await writeFile(path.join(fixture, "plan.json"), JSON.stringify(plan));
        const script = `set -euo pipefail
repo_root="$PWD"
container="unused-stub-target"
PHASE15_WORK_DIR="$FIXTURE"
plan_path="$FIXTURE/plan.json"
applied_path="$FIXTURE/applied"
suffix_applied_path="$FIXTURE/suffix-applied"
certified_path="$FIXTURE/certified"
failure_path="$FIXTURE/failure.json"
: > "$applied_path"
: > "$suffix_applied_path"
rm -f "$failure_path"
mapfile -t selected_migrations < <(jq -r '.bundle.migrations[].filename' "$plan_path")
pending_migrations=()
pending_suffix=()
if test "$BUNDLE_PENDING" = true; then pending_migrations=("\${selected_migrations[@]}"); fi
if test "$SUFFIX_PENDING" = true; then mapfile -t pending_suffix < <(jq -r '.suffix.migrations[].filename' "$plan_path"); fi
docker() {
  cat > /dev/null
  if test "$FAIL_SUFFIX" = true && [[ "$failed_migration" == 20260921044500_* ]]; then return 1; fi
}
${loop}
test "$certified_count" -eq "\${#selected_migrations[@]}"
test "$suffix_certified_count" -eq ${APPROVED_SUFFIXES.length}
`;
        const execute = () => execFileSync("bash", ["-c", script], { encoding: "utf8", env: {
          ...process.env, FIXTURE: fixture, PHASE15_ENVIRONMENT: environment,
          BUNDLE_PENDING: String(bundlePending), SUFFIX_PENDING: String(suffixPending), FAIL_SUFFIX: String(failSuffix),
        } });
        if (failSuffix) {
          assert.throws(execute);
          const failure = JSON.parse(await readFile(path.join(fixture, "failure.json"), "utf8"));
          assert.equal(failure.failedMigration, NONCE_SUFFIX.filename);
          assert.equal(failure.errorClass, "MIGRATION_APPLICATION_FAILED");
        } else execute();
        const lines = async (name) => (await readFile(path.join(fixture, name), "utf8")).split("\n").filter(Boolean);
        assert.equal((await lines("applied")).length, bundlePending ? plan.bundle.migrationCount : 0);
        assert.deepEqual(await lines("suffix-applied"), suffixPending && !failSuffix ? APPROVED_SUFFIXES.map(row => row.filename) : []);
      }
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("outer transaction normalization preserves comments and procedural BEGIN blocks", () => {
  const source = `-- retained\nbegin;\ncreate function public.sample() returns void language plpgsql as $$\nbegin\n  null;\nend;\n$$;\ncommit;`;
  const result = stripOuterTransaction(source, "sample.sql");
  assert.equal(result.stripped, true);
  assert.match(result.body, /^-- retained/u);
  assert.match(result.body, /\$\$\nbegin\n  null;/u);
  assert.doesNotMatch(result.body, /\ncommit;\s*$/iu);

  const unwrapped = stripOuterTransaction("create table public.sample(id integer);", "plain.sql");
  assert.equal(unwrapped.stripped, false);
});

test("outer transaction normalization fails closed on an incomplete wrapper", () => {
  assert.throws(
    () => stripOuterTransaction("-- migration\nbegin;\nselect 1;", "broken.sql"),
    /no final COMMIT/u,
  );
});

test("staging and production selections bind the certified 151 plus exact prelude", async () => {
  const staging = await loadPhase15Migrations("staging");
  const production = await loadPhase15Migrations("production");
  assert.equal(staging.length, PHASE15_COMMON_COUNT);
  assert.equal(production.length, PHASE15_COMMON_COUNT + PRODUCTION_PRELUDE.length);
  assert.deepEqual(production.slice(0, PRODUCTION_PRELUDE.length).map((row) => row.filename), PRODUCTION_PRELUDE);
  assert.deepEqual(production.slice(PRODUCTION_PRELUDE.length).map((row) => row.filename), staging.map((row) => row.filename));
  assert.equal(PHASE15_END, "20260920082200");
  assert.equal(staging.at(-1).filename, "20260920082200_phase15_close_database_advisor_findings_v1.sql");
  assert.equal(
    staging.some((row) => row.filename.includes("20260921044500_reconcile_internal_runner_nonce_service_role_authority_v1")),
    false,
  );
});

test("bundles are one fail-closed transaction with exact ledger sources and economic assertions", async () => {
  const migrations = await loadPhase15Migrations("staging");
  const rollback = buildForwardBundle({ environment: "staging", mode: "rollback", migrations });
  const apply = buildForwardBundle({ environment: "staging", mode: "apply", migrations });
  assert.match(rollback, /^\\set ON_ERROR_STOP on\nbegin isolation level repeatable read;/u);
  assert.match(rollback, /PHASE15_ECONOMIC_INVARIANT_DRIFT/u);
  assert.match(rollback, /pg_catalog\.trim_scale\(coalesce\(sum\(balance\), 0\)::numeric\)::text/u);
  assert.match(rollback, /phase15_account_balances_before/u);
  assert.match(rollback, /PHASE15_EXISTING_ACCOUNT_PROJECTION_DRIFT/u);
  assert.match(rollback, /PHASE15_INVALID_NEW_ACCOUNT_PROJECTION/u);
  assert.match(rollback, /current_row\.balance is distinct from 0::numeric/u);
  assert.match(rollback, /current_row\.bank_account_id is null/u);
  assert.match(rollback, /'existingEconomicFieldsMatched', true/u);
  assert.match(rollback, /'newRowsAreCanonicalUnpostedZeroBalances', true/u);
  assert.match(rollback, /PHASE15_EXPECTED_LEDGER_VERSION_ALREADY_PRESENT/u);
  assert.match(rollback, /economicInvariantsMatched/u);
  assert.match(rollback, /rollback;\s*$/u);
  assert.match(apply, /commit;\s*$/u);
  for (const migration of migrations) {
    assert.match(rollback, new RegExp(`values \\('${migration.version}',`, "u"));
    assert.match(rollback, new RegExp(`\\$phase15_${migration.version}_0\\$`, "u"));
  }
});

test("bundle construction accepts only a contiguous certified suffix", async () => {
  const migrations = await loadPhase15Migrations("staging");
  const suffix = migrations.slice(-1);
  const rollback = buildForwardBundle({
    environment: "staging",
    mode: "rollback",
    migrations: suffix,
    startIndex: migrations.length - 1,
    totalMigrationCount: migrations.length,
  });
  assert.match(rollback, new RegExp(`values \\('${suffix[0].version}',`, "u"));
  assert.doesNotMatch(rollback, new RegExp(migrations.at(-2).version, "u"));
  assert.match(rollback, /'migrationCount', 1/u);
  assert.match(rollback, /'certifiedMigrationCount', 151/u);
  assert.match(rollback, /'startIndex', 150/u);
  assert.throws(
    () => buildForwardBundle({
      environment: "staging",
      mode: "rollback",
      migrations: suffix,
      startIndex: migrations.length - 2,
      totalMigrationCount: migrations.length,
    }),
    /suffix migrations/u,
  );
});

test("ledger verifier rejects drift and accepts only an immutable contiguous prefix", () => {
  const manifest = {
    schemaVersion: 1,
    environment: "staging",
    migrations: [
      { filename: "first.sql", version: "20260920082100", name: "close", sourceSha256: "a".repeat(64) },
      { filename: "second.sql", version: "20260920082200", name: "advisor", sourceSha256: "b".repeat(64) },
    ],
  };
  const first = { version: "20260920082100", name: "close", sha256: "a".repeat(64), statementCount: 1 };
  const second = { version: "20260920082200", name: "advisor", sha256: "b".repeat(64), statementCount: 1 };
  assert.equal(verifyLedger(manifest, [first, second]).ok, true);
  assert.equal(verifyLedgerPrefix(manifest, [first]).verificationMode, "contiguous-prefix");
  assert.throws(() => verifyLedger(manifest, [{ ...first, name: "renamed" }, second]), /name mismatch/u);
  assert.throws(() => verifyLedger(manifest, [{ ...first, sha256: "c".repeat(64) }, second]), /digest mismatch/u);
  assert.throws(() => verifyLedger(manifest, [{ ...first, statementCount: 2 }, second]), /one immutable source/u);
  assert.throws(() => verifyLedgerPrefix(manifest, [second]), /contiguous certified prefix/u);
  assert.throws(() => verifyLedgerPrefix(manifest, [first, second]), /incomplete ledger/u);
});

test("live runner quiesces schedulers behind a self-restoring maintenance lease", async () => {
  const source = await readFile(
    "scripts/operations/live-migration-reconciliation/run-phase15-live-convergence.sh",
    "utf8",
  );
  assert.match(source, /phase15-scheduler-auto-restore-v1/u);
  assert.match(source, /cron\.alter_job\(jobid, active => false\)/u);
  assert.match(source, /cron\.alter_job\(job_row\.jobid, active => true\)/u);
  assert.match(source, /run_row\.status = 'running'/u);
  assert.match(source, /sleep 30/u);
  assert.match(source, /trap cleanup_runtime_schedulers EXIT/u);
  assert.match(source, /restore_runtime_schedulers\n/u);
  assert.doesNotMatch(source, /update\s+cron\.job/iu);
  assert.match(source, /--profile supabase-hosted-live-v1/u);
});

test("live-shaped rehearsal accepts only an exact ledger or immutable contiguous prefix", async () => {
  const rehearsal = await readFile(
    "scripts/operations/live-migration-reconciliation/rehearse-live-shaped-upgrade.sh",
    "utf8",
  );
  const stagingWorkflow = await readFile(
    ".github/workflows/phase15-controlled-staging.yml",
    "utf8",
  );
  assert.match(rehearsal, /default_transaction_read_only=on/u);
  assert.match(rehearsal, /verify-phase15-ledger\.mjs/u);
  assert.match(rehearsal, /PARTIAL_REMOTE_MIGRATION_LEDGER/u);
  assert.match(rehearsal, /execution_mode="forward-rehearsal"/u);
  assert.match(rehearsal, /execution_mode="forward-suffix-rehearsal"/u);
  assert.match(rehearsal, /--mode prefix/u);
  assert.match(rehearsal, /execution_mode="already-current"/u);
  assert.match(rehearsal, /certifiedMigrationCount/u);
  assert.match(stagingWorkflow, /value\.certifiedMigrationCount !== expectedApplied/u);
  assert.match(stagingWorkflow, /value\.remoteLedgerPresentCount === expectedApplied/u);
  assert.match(stagingWorkflow, /value\.remoteLedgerVerified === true/u);
  assert.match(stagingWorkflow, /value\.appliedMigrationCount === 0/u);
});

test("hosted schema normalization accepts only the exact Supabase-managed role topology", () => {
  const common = [
    { role: "anon", member: "authenticator", grantor: "supabase_admin", adminOption: false },
  ];
  const canonical = {
    authorization: {
      roleMemberships: [
        ...common,
        { role: "supabase_functions_admin", member: "postgres", grantor: "supabase_admin", adminOption: false },
        { role: "supabase_realtime_admin", member: "postgres", grantor: "supabase_admin", adminOption: false },
      ],
    },
  };
  const hosted = {
    authorization: {
      roleMemberships: [
        ...common,
        { role: "postgres", member: "cli_login_postgres", grantor: "supabase_admin", adminOption: false },
      ],
    },
  };
  const normalized = normalizeSupabaseHostedPair(canonical, hosted);
  assert.deepEqual(normalized.left, normalized.right);
  assert.equal(normalized.validation.profile, "supabase-hosted-live-v1");

  const unexpected = normalizeSupabaseHostedPair(canonical, {
      authorization: {
        roleMemberships: [
          ...hosted.authorization.roleMemberships,
          { role: "postgres", member: "unexpected_login", grantor: "supabase_admin", adminOption: false },
        ],
      },
    });
  assert.notDeepEqual(unexpected.left, unexpected.right);
  assert.throws(
    () => normalizeSupabaseHostedPair(canonical, {
      authorization: {
        roleMemberships: [
          ...common,
          { role: "postgres", member: "cli_login_postgres", grantor: "wrong_grantor", adminOption: false },
        ],
      },
    }),
    /role-membership topology mismatch/u,
  );
});


test("application restore normalization preserves exact application schema authority", () => {
  const structural = {
    schemas: [{ name: "public" }, { name: "private" }],
    relations: [],
    columns: [],
    constraints: [],
    indexes: [],
    routines: [],
    triggers: [],
  };
  const commonMembership = {
    role: "anon",
    member: "authenticator",
    grantor: "supabase_admin",
    adminOption: false,
  };
  const authorization = ({ memberships, superuser, globalAcl }) => ({
    schemaGrants: [],
    schemaOwners: [{ schema: "public", owner: "postgres" }],
    relationOwners: [],
    routineOwners: [],
    roleAttributes: [{ role: "postgres", superuser }],
    roleMemberships: [commonMembership, ...memberships],
    rowSecurity: [],
    policies: [],
    tableGrants: [],
    routineGrants: [],
    defaultPrivileges: [
      { role: "postgres", schema: "public", objectType: "r", acl: "{=r/postgres}" },
      { role: "postgres", schema: "", objectType: "r", acl: globalAcl },
    ],
  });
  const canonical = {
    schemaVersion: "v2",
    structural,
    authorization: authorization({
      superuser: true,
      globalAcl: "{canonical}",
      memberships: [
        {
          role: "supabase_functions_admin",
          member: "postgres",
          grantor: "supabase_admin",
          adminOption: false,
        },
        {
          role: "supabase_realtime_admin",
          member: "postgres",
          grantor: "supabase_admin",
          adminOption: false,
        },
      ],
    }),
  };
  const hosted = {
    schemaVersion: "v2",
    structural,
    authorization: authorization({
      superuser: false,
      globalAcl: "{hosted}",
      memberships: [
        {
          role: "postgres",
          member: "cli_login_postgres",
          grantor: "supabase_admin",
          adminOption: false,
        },
      ],
    }),
  };
  const normalized = normalizeSupabaseApplicationRestorePair(canonical, hosted);
  assert.deepEqual(normalized.left, normalized.right);
  assert.equal(normalized.validation.profile, "supabase-application-restore-v1");
  assert.equal(normalized.validation.hostedTopology.profile, "supabase-hosted-live-v1");
  assert.deepEqual(
    normalized.validation.excludedManagedAuthorizationKeys,
    ["roleAttributes", "roleMemberships"],
  );
  assert.deepEqual(
    normalized.validation.excludedGlobalDefaultPrivilegeRows,
    { canonical: 1, hosted: 1 },
  );

  const changedOwner = structuredClone(hosted);
  changedOwner.authorization.schemaOwners[0].owner = "different_owner";
  const different = normalizeSupabaseApplicationRestorePair(canonical, changedOwner);
  assert.notDeepEqual(different.left, different.right);
});

test("REF025c2-1 is an independently registered fourth suffix without rewriting prior identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(APPROVED_SUFFIXES[3].filename, "20261004221307_prepare_business_loan_bindings_v1.sql");
  assert.equal(APPROVED_SUFFIXES[3].order, 4);
  assert.equal(APPROVED_SUFFIXES[3].statementCount, 1);
});

test("REF025c2-2a registers only the private assessment fifth suffix", () => {
  assert.equal(APPROVED_SUFFIXES[4].filename, "20261004235046_add_private_business_loan_sales_assessment_v1.sql");
  assert.equal(APPROVED_SUFFIXES[4].order, 5);
  assert.equal(APPROVED_SUFFIXES[4].statementCount, 1);
});

test("REF025c2-2b registers the gated submission sixth suffix", () => {
  assert.equal(APPROVED_SUFFIXES[5].filename, "20261005004013_add_gated_business_loan_submission_v1.sql");
  assert.equal(APPROVED_SUFFIXES[5].order, 6);
  assert.equal(APPROVED_SUFFIXES[5].statementCount, 1);
});


test("system recovery is the sole seventh suffix and preserves all six prior identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 6))).digest("hex"),
    "cb7f435ac309f834abfeace4193b9165c8e843a538a01ca02a1cbaf2fde3780f");
  assert.deepEqual(APPROVED_SUFFIXES[6], {
    "order": 7,
    "filename": "20261005212732_system_account_recovery_v1.sql",
    "version": "20261005212732",
    "name": "system_account_recovery_v1",
    "sourceSha256": "eea1adcd5992a8bc6b40fe1d7f4ca196cd07fb38b0af4d1cf4698a17bda6b9fe",
    "rawSha256": "05bde9fe9bb9e6a0f3024e8f0ab2b189cc75e513e1bcc70fd933600f5a0e0d93",
    "statementCount": 1
});
});

test("individual recovery registers eighth suffix without rewriting prior seven identities", () => {
  assert.deepEqual(APPROVED_SUFFIXES[7], {
  "order": 8,
  "filename": "20261007221252_system_account_recovery_targets_v2.sql",
  "version": "20261007221252",
  "name": "system_account_recovery_targets_v2",
  "sourceSha256": "4a67f0a36dc310c1bc98a121364148bb9221923e173026e2b749a207866c6b0a",
  "rawSha256": "3f2fab06e884df2b463809f1e953f6d9926cd07314a108c52cfc74830284b474",
  "statementCount": 1
});
});


test("REF046c registers ninth suffix and preserves all eight prior identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 8))).digest("hex"),
    "c7a9f4db5d67f975dcb67926d5168abeab8ed31304211b4bd6a94324465c2d39");
  assert.deepEqual(APPROVED_SUFFIXES[8], {
    "order": 9,
    "filename": "20261009000000_fence_campaign_effect_acknowledgements_v2.sql",
    "version": "20261009000000",
    "name": "fence_campaign_effect_acknowledgements_v2",
    "sourceSha256": "d011ef91c21d9f8ce4ae93364c332e368a9f1101fb2decb74e91a8e368f7db7b",
    "rawSha256": "adc44f3ca4def361179c6610c0b952c200b26c697f0025aaf3724022ae1c27b7",
    "statementCount": 1
});
});

test("PR885 registers tenth suffix after Campaign and preserves all eight prior identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 8))).digest("hex"),
    "c7a9f4db5d67f975dcb67926d5168abeab8ed31304211b4bd6a94324465c2d39");
  assert.deepEqual(APPROVED_SUFFIXES[9], {
    "order": 10,
    "filename": "20261010040738_economic_core_request_claims_v1.sql",
    "version": "20261010040738",
    "name": "economic_core_request_claims_v1",
    "sourceSha256": "2b6e4533392550f497db25d3ffdd0cfe9a50bbfb91b335d6971c967d6ef30ada",
    "rawSha256": "4a324bd5d4395fe05a40347492f5c80f11cb9d701e509f1b0e67cb51edbbe5c2",
    "statementCount": 1
  });
});

test("password return correction is the eleventh exact suffix and preserves all original eight", async () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 8))).digest("hex"),
    "c7a9f4db5d67f975dcb67926d5168abeab8ed31304211b4bd6a94324465c2d39");
  assert.deepEqual(APPROVED_SUFFIXES[10], {
    order: 11,
    filename: "20261103082647_cast_staff_password_reset_permission_version_v2.sql",
    version: "20261103082647",
    name: "cast_staff_password_reset_permission_version_v2",
    sourceSha256: "cac8792d89e8de56effd83b0d6609d87ab6f7b0f57b898808c05d2bbbdb4ddb3",
    rawSha256: "27378476156232b0afa270f705195c4bc64613d874fb7f70301d3f06a882b708",
    statementCount: 1,
  });
  const sql = await readFile(`backend/supabase/migrations/${APPROVED_SUFFIXES[10].filename}`, "utf8");
  const historical = await readFile("backend/supabase/migrations/20260726096000_add_staff_password_reset_security_transition_v2.sql", "utf8");
  assert.equal(sql.slice(sql.indexOf("\n") + 1), historical.replace(
    "staff_users.permission_version,", "staff_users.permission_version::bigint,"));
});

test("loan review is the twelfth exact suffix with only the intended predicate correction", async () => {
  assert.equal(createHash("sha256").update(JSON.stringify([...APPROVED_SUFFIXES.slice(0, 8), { ...APPROVED_SUFFIXES[10], order: 9 }])).digest("hex"), "79bd9a55a56083f6c755e6a5dd6d45a652cc0028ac851c7b970755ac9afad7a3");
  assert.deepEqual(APPROVED_SUFFIXES[11], {"order": 12, "filename": "20261103082914_qualify_business_loan_review_status_v1.sql", "version": "20261103082914", "name": "qualify_business_loan_review_status_v1", "sourceSha256": "494723123a23bdbaf246ab67cb9ee99e380912f5f6af7b6f72aa5dd5fdf5f6ec", "rawSha256": "bed861c3953fabe0b3b38863607b9b257e20afc288e7ca3ce660f55323eb2d19", "statementCount": 1});
  const sql = await readFile(`backend/supabase/migrations/${APPROVED_SUFFIXES[11].filename}`, "utf8");
  const historical = await readFile("backend/supabase/migrations/20260721120000_add_business_banking_credit_runtime_v1.sql", "utf8");
  const routine = (value) => value.slice(value.indexOf("create or replace function public.review_player_loan_application_v1("), value.indexOf("\n$$;", value.indexOf("create or replace function public.review_player_loan_application_v1("))+4);
  assert.equal(routine(sql), routine(historical).replace("from public.business_entities where id=v_application.business_id and game_session_id=p_game_session_id and owner_player_id=v_application.player_id and status in", "from public.business_entities as business_row where id=v_application.business_id and game_session_id=p_game_session_id and owner_player_id=v_application.player_id and business_row.status in"));
});


test("Business player loop is the thirteenth exact suffix and preserves all ten original identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify([...APPROVED_SUFFIXES.slice(0, 8), ...APPROVED_SUFFIXES.slice(10, 12).map((suffix) => ({ ...suffix, order: suffix.order - 2 }))])).digest("hex"), "ba77a6dd12b03f596693be9194bf5bd7b44eb3f8cdec8b0a1f4548e9e0c4eb21");
  assert.deepEqual(APPROVED_SUFFIXES[12], {"order":13,"filename":"20261109120000_business_player_loop_commands_v1.sql","version":"20261109120000","name":"business_player_loop_commands_v1","sourceSha256":"8fe5a9af5723340315f01e0fbe844630ea8191c0015efd40deb8c15e5c73bd3d","rawSha256":"92199385e92dfacc6006ef8df21a2d69cb8e67deda538c4182d7f9183818c324","statementCount":1});
});


test("Business manufacturing repair is the fourteenth exact suffix and preserves all eleven original identities", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify([...APPROVED_SUFFIXES.slice(0, 8), ...APPROVED_SUFFIXES.slice(10, 13).map((suffix) => ({ ...suffix, order: suffix.order - 2 }))])).digest("hex"), "588d34bdbbd1aa1854d44cd894b741d02f5f66edcdd280cb59316284de1d06cc");
  assert.deepEqual(APPROVED_SUFFIXES[13], {"order":14,"filename":"20261109121000_repair_business_manufacturing_runtime_v2.sql","version":"20261109121000","name":"repair_business_manufacturing_runtime_v2","sourceSha256":"9940b224a8adfff4f88fa1259f9b9cdc10e0eeb19c6e249c25210f3c6aee743d","rawSha256":"c1ab9a4321cdc6e371d083687deb4bdca0339900c7be1090fa6e09adf79c68f0","statementCount":1});
});


test("roster suffix preserves all fourteen prior registrations and binds exact SQL", async () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 14))).digest("hex"), "f0ee6fbd4d82e93f9a7df7ad61ef7cceac102027c46f7a17c388465a2d965cd8");
  assert.deepEqual(APPROVED_SUFFIXES[14], {"order":15,"filename":"20261110180000_admin_import_player_roster_v1.sql","version":"20261110180000","name":"admin_import_player_roster_v1","sourceSha256":"b9a732c03fd1481f336d17e6a5acdaf676f1922357a58874e42cf5c9a3328575","rawSha256":"3597f9169f0baf98a8a813cb01a14348e081352e47e6b30ed16034af803a956c","statementCount":1});
});


test("private login lookup is the sixteenth exact suffix and preserves every prior identity", () => {
  assert.equal(APPROVED_SUFFIXES.length, 20);
  assert.equal(createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 15))).digest("hex"), "825039b5a2b5977ac7ae659dc4ddb0ec583c8788d4ea562e18ba00cba33d97e8");
  assert.deepEqual(APPROVED_SUFFIXES[15], {"order":16,"filename":"20261113025003_player_login_private_lookup_v1.sql","version":"20261113025003","name":"player_login_private_lookup_v1","sourceSha256":"f9d96baed3832c00a88df1580dc803582910a4406e585118e057995716cb7f12","rawSha256":"48ed5a9ed6abd59b69c23bef68a274e6fbe402a61bd35739d26b5b27afb00aa2","statementCount":1});
});

test("Story FX follow-ons preserve the original staging selection and bind all three forward migrations", () => {
  const prefixHash = createHash("sha256").update(JSON.stringify(APPROVED_SUFFIXES.slice(0, 16))).digest("hex");
  assert.equal(prefixHash, "5fae83df9300648f07f28be7b62a21eb2921aa83d3363f8a653118831d2482ec");
  assert.deepEqual(APPROVED_SUFFIXES.slice(16, 19).map(({ order, filename, rawSha256 }) => [order, filename, rawSha256]), [
    [17, "20261117050144_baseline_function_name_resolution_v1.sql", "6a5b35644f79fcddf285c911bfb398278c5c4b326c80cd87b7a545de601ee6d4"],
    [18, "20261117050145_fx_bootstrap_temporal_provenance.sql", "dc4e0571e1be9285bf64fff0dd28cb9cfd6e27e628e1d0e00b870e413d6d0608"],
    [19, "20261130085304_story_fx_readiness_at_claim.sql", "7ccf5cc9e3064eb11a32e21ed3e511b3a97498de5ee441fafd4276e616317db6"],
  ]);
});

test("Loan Review is the twentieth exact suffix and preserves all previous registrations", () => {
  const prior = JSON.stringify(APPROVED_SUFFIXES.slice(0, 19));
  assert.equal(createHash("sha256").update(prior).digest("hex"), "4849d1c470e33becaf417ce424b71f653389fb61534cdc34745867b44f8561aa");
  assert.deepEqual(APPROVED_SUFFIXES[19], {
    order: 20,
    filename: "20261202083418_qualify_loan_review_preserve_checking_v1.sql",
    version: "20261202083418",
    name: "qualify_loan_review_preserve_checking_v1",
    sourceSha256: "2a6673aac8c7ea64d97331b82a8a105cf922432ccf3a09fa753cf4488ccf203a",
    rawSha256: "365f4b3de209bbc10194578ba7910b4074eef0336910200813e88501b4b9bb3e",
    statementCount: 1,
  });
});
