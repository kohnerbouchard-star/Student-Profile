import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BASE = "f3999266eef4634cbb9dcd6d23e1ee21ae68e7ee";
const DIR = "scripts/operations/story-fx-readiness";
const CORE_SQL = "backend/supabase/migrations/20260812120000_add_story_event_execution_lease_v1.sql";
const FX_SQL = `${DIR}/candidate/20261130085304_story_fx_readiness_at_claim.sql`;
const PATCH = `${DIR}/candidate/story-caller.patch.base64`;
const PATHS = [
  "contracts/storyEventExecutionContracts.ts",
  "contracts/storylineRunnerContracts.ts",
  "infrastructure/supabaseStoryEventExecutionRepository.test.ts",
  "infrastructure/supabaseStoryEventExecutionRepository.ts",
  "server/stockTickStorylineRunner.test.ts",
  "services/storylineEventResolution.ts",
  "services/storylineRunnerLease.test.ts",
].map((path) => `backend/src/domains/storylines/${path}`).sort();

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
}

const mode = process.argv.at(2);
assert(process.argv.length === 3 && ["check", "overlay", "fixture"].includes(mode));
assert.equal(git("rev-parse", "HEAD^").trim(), BASE, "Qualification parent drifted");
assert.equal(git("diff", "--name-only", "HEAD", "--").trim(), "", "Requires clean tracked files");
const baseToHead = git("diff", "--name-only", `${BASE}..HEAD`, "--").trim().split("\n");
assert(baseToHead.every((path) =>
  path.startsWith(`${DIR}/`) ||
  path === ".github/workflows/story-fx-readiness-capsule.yml" ||
  path === "vercel.json"
), "Capsule unexpectedly activates runtime or SQL");

const deploymentBefore = JSON.parse(git("show", `${BASE}:vercel.json`));
const deploymentAfter = JSON.parse(readFileSync("vercel.json", "utf8"));
deploymentBefore.git.deploymentEnabled["test/story-fx-readiness-capsule-20261130"] = false;
assert.deepEqual(deploymentAfter, deploymentBefore, "Only the exact preview opt-out is allowed");

for (const [path, digest] of [
  [FX_SQL, "7ccf5cc9e3064eb11a32e21ed3e511b3a97498de5ee441fafd4276e616317db6"],
  [`${DIR}/native-assertions.sql`, "64a13ee17b04be2a07b5f8e0d6a048fec203295c9f74df4c40f51c320062fabb"],
  [`${DIR}/native-fixture.sql`, "49a38c69a69329901b4c307fce248f3c9227f62566b3760a64047268412a74e2"],
]) {
  assert.equal(hash(readFileSync(path)), digest, `Capsule digest mismatch: ${path}`);
}

const patch = Buffer.from(readFileSync(PATCH, "utf8").replace(/\s+/gu, ""), "base64");
assert.equal(hash(patch), "f9e4b158a70d7e4e8a2200fa18a99efc8cac4afa3bd12c9a00dd03e6428f8495", "Overlay patch digest mismatch");
function apply(...args) {
  return execFileSync("git", ["apply", ...args], { input: patch, encoding: "utf8" });
}
const touched = apply("--numstat").trim().split("\n")
  .map((line) => /^\d+\t\d+\t(.+)$/u.exec(line)?.[1]).sort();
assert.deepEqual(touched, PATHS, "Unexpected overlay path");
apply("--check");

if (mode === "overlay") {
  apply();
  assert.deepEqual(git("diff", "--name-only", "HEAD", "--").trim().split("\n").sort(), PATHS);
} else if (mode === "fixture") {
  // Single-user PostgreSQL (-j) accepts one file batch at a blank-line delimiter.
  // These pinned files do not contain multiline literal values needing blank lines.
  for (const path of [`${DIR}/native-fixture.sql`, CORE_SQL, FX_SQL, `${DIR}/native-assertions.sql`]) {
    const contents = readFileSync(path, "utf8").split(/\r?\n/u)
      .filter((line) => line.trim()).join("\n");
    process.stdout.write(`${contents}\n\n`);
  }
} else {
  console.log("STORY_FX_CAPSULE_SOURCE_BOUND");
}
