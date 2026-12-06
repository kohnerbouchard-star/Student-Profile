import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { check, sha256 } from './evidence.mjs';

const ORIGINAL_SQL_FUNCTION_SHA256 = '0466f95e9dfc7e2bf13a336f79853410d163e5b8e27e4f8c15f0aca40367edd8';
const START = 'async function runSql(';
const END = '\nasync function readJson';
const STDIN_SQL = `async function runSql(sql, { label = "database operation" } = {}) {
  requireCondition(verifiedDatabase, "Local provisioning database was not verified.");
  const result = spawnSync(
    "psql",
    [verifiedDatabase.url, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"],
    { input: sql.trim() + "\\n", encoding: "utf8", timeout: 120_000, maxBuffer: 20 * 1024 * 1024, env: verifiedDatabase.env },
  );
  if (result.status !== 0) throw new Error("Canonical provisioning SQL failed.");
  return String(result.stdout || "").trim();
}
`;

export function adaptProvisioning(source) {
  check(source.split(START).length === 2 && source.split(END).length === 2, 'provisioning-seam-count');
  const start = source.indexOf(START), end = source.indexOf(END,start);
  check(end > start, 'provisioning-seam-order');
  const original = source.slice(start,end);
  check(sha256(original) === ORIGINAL_SQL_FUNCTION_SHA256, 'provisioning-seam-hash');
  const adapted = source.slice(0,start) + STDIN_SQL + source.slice(end);
  // This inverse check covers every SQL statement, caller, assertion and import.
  check(adapted.replace(STDIN_SQL,original) === source, 'provisioning-inverse-equality');
  return adapted;
}
export async function materializeProvisioning(workspace) {
  const sourcePath = 'scripts/game-creation-provisioning-local-acceptance.mjs';
  const adaptedPath = 'scripts/.roster-canonical-provisioning-stdin.mjs';
  const source = await readFile(join(workspace,sourcePath),'utf8');
  const adapted = adaptProvisioning(source);
  await writeFile(join(workspace,adaptedPath),adapted,{mode:0o600});
  return {sourcePath,adaptedPath,sourceSha256:sha256(source),adaptedSha256:sha256(adapted),
    purpose:'canonical-fixture-SQL-stdin-only',originalSqlFunctionSha256:ORIGINAL_SQL_FUNCTION_SHA256};
}
