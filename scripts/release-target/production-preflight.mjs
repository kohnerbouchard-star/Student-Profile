import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validateDatabaseUrlProjectRef } from "../release-integrity/database-binding.mjs";
import { TARGETS, digest, evidenceReceipt } from "./contract.mjs";

const caBundle = fileURLToPath(new URL("../release-integrity-v2/certs/supabase-ca-bundle.crt", import.meta.url));
const schemaSql = fileURLToPath(new URL("../release-integrity/export-schema-fingerprint.sql", import.meta.url));
const runtimeSql = fileURLToPath(new URL("./production-runtime-scope.sql", import.meta.url));
const productionRef = TARGETS.production;
const backupEndpoint = `https://api.supabase.com/v1/projects/${productionRef}/database/backups`;
const backupStatuses = new Set(["COMPLETED", "FAILED", "PENDING", "REMOVED", "ARCHIVED", "CANCELLED"]);
const ledgerQuery = `begin transaction read only;
select jsonb_agg(jsonb_build_object(
  'version', version,
  'name', coalesce(name, ''),
  'statementCount', cardinality(statements),
  'statementSha256', encode(sha256(convert_to(array_to_string(statements, E'\\n'), 'UTF8')), 'hex')
) order by version)::text from supabase_migrations.schema_migrations;
rollback;`;

export function databaseEnvironment(databaseUrl, executablePath) {
  validateDatabaseUrlProjectRef({ databaseUrl, expectedProjectRef: productionRef });
  const url = new URL(databaseUrl);
  if (
    url.pathname !== "/postgres" || url.hash ||
    !["", "5432", "6543"].includes(url.port) ||
    [...url.searchParams].some(([key, value]) => key !== "sslmode" || value !== "verify-full")
  ) {
    throw new Error("Unrecognized production database connection parameters");
  }
  return {
    PATH: executablePath,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGDATABASE: "postgres",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGCONNECT_TIMEOUT: "10",
    PGSSLMODE: "verify-full",
    PGGSSENCMODE: "disable",
    PGSSLROOTCERT: caBundle,
    PGOPTIONS: "-c default_transaction_read_only=on -c statement_timeout=30000 -c lock_timeout=5000",
  };
}

export function migrationEvidence(text) {
  const ledger = JSON.parse(text);
  if (!Array.isArray(ledger) || ledger.length === 0 || ledger.some((row, index) =>
    typeof row?.version !== "string" || !/^\d{14}$/u.test(row.version) ||
    typeof row.name !== "string" || !/^[a-z0-9_-]{0,160}$/iu.test(row.name) ||
    Object.keys(row).length !== 4 || (index > 0 && row.version <= ledger[index - 1].version) ||
    (row.statementCount !== null && (!Number.isSafeInteger(row.statementCount) || row.statementCount < 0)) ||
    (row.statementCount === null
      ? row.statementSha256 !== null
      : typeof row.statementSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(row.statementSha256))
  )) {
    throw new Error("Production migration evidence is malformed");
  }
  return { projectRef: productionRef, migrations: ledger };
}

function timestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) {
    throw new Error("Invalid backup timestamp");
  }
  return new Date(value).toISOString();
}

function unixTimestamp(value) {
  if (value === null || value === undefined || value === 0) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid recovery window timestamp");
  return new Date(value * 1000).toISOString();
}

export function backupMetadata(value) {
  if (
    typeof value?.pitr_enabled !== "boolean" || typeof value.walg_enabled !== "boolean" ||
    !Array.isArray(value.backups) || value.backups.length > 1000 || !Object.hasOwn(value, "physical_backup_data")
  ) {
    throw new Error("Invalid provider backup metadata");
  }
  const backups = value.backups.map((item) => {
    if (!Number.isSafeInteger(item?.id) || item.id < 1 ||
        typeof item.is_physical_backup !== "boolean" || !backupStatuses.has(item.status)) {
      throw new Error("Invalid provider backup record");
    }
    return {
      id: item.id,
      physical: item.is_physical_backup,
      status: item.status,
      insertedAt: timestamp(item.inserted_at),
    };
  });
  return {
    status: "observed",
    pitrEnabled: value.pitr_enabled,
    walgEnabled: value.walg_enabled,
    backups,
    physicalRecoveryWindow: {
      earliest: unixTimestamp(value.physical_backup_data?.earliest_physical_backup_date_unix),
      latest: unixTimestamp(value.physical_backup_data?.latest_physical_backup_date_unix),
    },
  };
}

export async function readBackupInventory(token, fetchMetadata = fetch) {
  if (!token) return { status: "unavailable", reason: "management_credential_missing" };
  let response;
  try {
    response = await fetchMetadata(backupEndpoint, {
      method: "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { status: "unavailable", reason: "provider_request_failed" };
  }
  if (response.status !== 200) {
    return { status: "unavailable", reason: "provider_response_failed", httpStatus: response.status };
  }
  try {
    return backupMetadata(await response.json());
  } catch {
    return { status: "unavailable", reason: "provider_metadata_invalid" };
  }
}

function psql(environment, args, input) {
  const result = spawnSync("psql", ["-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", ...args], {
    env: environment,
    encoding: "utf8",
    input,
    timeout: 40000,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0 || !result.stdout?.trim()) throw new Error("Read-only production database capture failed");
  return result.stdout;
}

async function execute(command, env) {
  const context = {
    sourceCommit: env.GITHUB_SHA,
    runId: env.GITHUB_RUN_ID,
    runAttempt: env.GITHUB_RUN_ATTEMPT,
    projectRef: productionRef,
  };
  const output = join(env.RUNNER_TEMP, "econovaria-production-release-preflight");
  const backupPath = join(output, "production-backup-inventory.json");
  const writeJson = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  if (command === "database") {
    const connection = databaseEnvironment(env.SUPABASE_DB_URL, env.PATH);
    const ledger = `${JSON.stringify(migrationEvidence(psql(connection, ["-f", "-"], ledgerQuery)), null, 2)}\n`;
    const schema = psql(connection, ["-f", schemaSql]);
    if (JSON.parse(schema)?.schemaVersion !== "econovaria.release-integrity.raw-schema-evidence.v1") {
      throw new Error("Missing canonical production schema fingerprint");
    }
    const runtime = psql(connection, ["-f", runtimeSql]);
    if (typeof JSON.parse(runtime)?.capturedAt !== "string") {
      throw new Error("Missing production runtime scope snapshot");
    }
    const receipt = {
      ...evidenceReceipt("production", context, { ledger, schema }),
      runtimeSha256: digest(runtime),
      schemaEvidence: "digest_only",
    };
    await mkdir(output, { recursive: true, mode: 0o700 });
    await writeFile(join(output, "production-ledger.json"), ledger, { mode: 0o600 });
    await writeFile(join(output, "production-runtime-scope.json"), runtime, { mode: 0o600 });
    await writeJson(join(output, "production-database-receipt.json"), receipt);
    return;
  }
  if (command === "backups") {
    await writeJson(backupPath, {
      schemaVersion: 1,
      kind: "production-provider-backup-inventory",
      ...context,
      capturedAt: new Date().toISOString(),
      ...await readBackupInventory(env.SUPABASE_ACCESS_TOKEN),
    });
    return;
  }
  if (command === "require-backups") {
    const receipt = JSON.parse(await readFile(backupPath, "utf8"));
    if (receipt.status === "observed") return;
    const knownReasons = ["management_credential_missing", "provider_request_failed", "provider_response_failed", "provider_metadata_invalid"];
    const reason = knownReasons.includes(receipt.reason) ? receipt.reason : "unexpected_status";
    process.stderr.write(`Production provider backup inventory unavailable (${reason}).\n`);
    process.exitCode = 1;
    return;
  }
  throw new Error("Unknown production preflight command");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await execute(process.argv[2], process.env);
  } catch {
    process.stderr.write("Production release evidence capture failed.\n");
    process.exitCode = 1;
  }
}
