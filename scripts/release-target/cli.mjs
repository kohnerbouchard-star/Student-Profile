import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { TARGETS, assertProtectedStaging, cleanManifest, cleanPolicy, evidenceReceipt, assertEvidence, bindEdgeReceipt, assertEdgeReceipt } from "./contract.mjs";

const json = async (file) => JSON.parse(await readFile(file, "utf8"));
const save = async (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");
const context = () => ({
  sourceCommit: process.env.GITHUB_SHA,
  runId: process.env.GITHUB_RUN_ID,
  runAttempt: process.env.GITHUB_RUN_ATTEMPT,
  projectRef: process.env.SUPABASE_PROJECT_REF,
});
const files = async (directory, environment) => ({
  ledger: await readFile(path.join(directory, environment + "-ledger.json"), "utf8"),
  schema: await readFile(path.join(directory, environment + "-schema.json"), "utf8"),
});
const [command, ...args] = process.argv.slice(2);
switch (command) {
  case "environment":
    assertProtectedStaging(await json(args[0]), await json(args[1]));
    break;
  case "manifest":
    await save(args[1], cleanManifest(await json(args[0])));
    break;
  case "policy":
    await save(args[0], cleanPolicy(await readdir("backend/supabase/migrations"), await json("scripts/release-integrity-v2/live-parity-policy.json")));
    break;
  case "capture":
    await save(path.join(args[1], "receipt.json"), evidenceReceipt(args[0], context(), await files(args[1], args[0])));
    break;
  case "verify":
    for (const environment of ["staging", "production"]) {
      const directory = path.join(args[0], environment);
      assertEvidence(await json(path.join(directory, "receipt.json")), environment, context(), await files(directory, environment));
    }
    break;
  case "bind-edge":
    await save(args[0], bindEdgeReceipt(await json(args[0]), context()));
    break;
  case "verify-edge":
    assertEdgeReceipt(await json(args[0]), await json(args[1]), process.env.SOURCE_COMMIT, process.env.GITHUB_REPOSITORY);
    break;
  default: throw new Error("Unknown release target operation");
}
