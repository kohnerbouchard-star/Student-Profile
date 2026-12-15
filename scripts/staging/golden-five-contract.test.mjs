import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const SCRIPT_PATHS = Object.freeze([
  "scripts/staging/golden-five-verify.mjs",
  "scripts/staging/golden-five-browser-acceptance.mjs",
  "scripts/staging/codespace-preview.mjs",
]);

const TEXT_PATHS = Object.freeze([
  ...SCRIPT_PATHS,
  ".github/workflows/deploy-staging.yml",
  ".github/workflows/staging-golden-five-contract.yml",
  ".devcontainer/devcontainer.json",
]);

test("Golden Five scripts parse under the repository Node runtime", () => {
  for (const path of SCRIPT_PATHS) {
    const result = spawnSync(process.execPath, ["--check", path], {
      encoding: "utf8",
    });
    assert.equal(
      result.status,
      0,
      `${path} failed syntax validation:\n${result.stderr || result.stdout}`,
    );
  }
});

test("Golden Five auth gate preserves device identity and private evidence contracts", () => {
  const result = spawnSync(process.execPath, ["scripts/staging/player-auth-gate.mjs", "--self-test"], {
    encoding: "utf8", timeout: 10_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Player auth gate mocked contracts passed/u);
});

test("Golden Five package commands remain registered", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  for (const name of [
    "staging:golden:verify",
    "test:staging",
    "test:staging:scripts",
    "preview:staging:codespace",
  ]) {
    assert.equal(typeof packageJson.scripts?.[name], "string", `Missing package command ${name}.`);
  }
});

test("Golden Five verifier preserves domain checks while canonical staging consumes protected persona fixtures", async () => {
  const verifier = await readFile("scripts/staging/golden-five-verify.mjs", "utf8");
  for (const pattern of [/contracts: 35,/u, /storyEvents: 15,/u, /joinCodeStatus/u, /joinCodeHashMatches/u, /newsIdentifiersValid/u, /fxAuthorityReady/u, /balance_row\.currency_code = country_row\.currency_code/u]) {
    assert.match(verifier, pattern);
  }
  const workflow = await readFile(".github/workflows/deploy-staging.yml", "utf8");
  assert.match(workflow, /environment: staging/u);
  assert.match(workflow, /cli\.mjs staging --candidate/u);
  assert.match(workflow, /group: econovaria-release-staging/u);
  assert.match(workflow, /cancel-in-progress: false/u);
  for (const name of ["RELEASE_PLAYER_GAME_CODE", "RELEASE_PLAYER_ID", "RELEASE_PLAYER_ACCESS_CODE", "RELEASE_STAFF_EMAIL", "RELEASE_STAFF_PASSWORD", "RELEASE_STAFF_TOTP_SECRET", "RELEASE_STAFF_GAME_ID"]) {
    assert.ok(workflow.includes(`${name}: \${{ secrets.${name} }}`));
  }
  const adapters = await readFile("scripts/release-pipeline/adapters.mjs", "utf8");
  assert.match(adapters, /PGSSLMODE: 'verify-full'/u);
  assert.doesNotMatch(workflow, /transition_game_lifecycle_atomic_v1|initialize_fx_authority_for_game_v1/u,
    "Release acceptance must not rewrite the independently provisioned fixture's game state.");
});

test("Golden Five browser acceptance handles authoritative story briefings", async () => {
  const source = await readFile(
    "scripts/staging/golden-five-browser-acceptance.mjs",
    "utf8",
  );
  assert.match(source, /dismissPendingStoryCutscenes/u);
  assert.match(source, /data-player-story-action/u);
  assert.match(source, /pendingAction\.disabled/u);
  assert.match(source, /storyCutscenesHandled/u);
  assert.match(source, /assertNoFailedRequests/u);
});

test("Golden Five browser acceptance traverses grouped Player navigation", async () => {
  const source = await readFile(
    "scripts/staging/golden-five-browser-acceptance.mjs",
    "utf8",
  );
  assert.match(source, /ROUTE_GROUP_ENTRY/u);
  assert.match(source, /banking: "market"/u);
  assert.match(source, /inventory: "store"/u);
  assert.match(source, /progression: "profile"/u);
  assert.match(source, /revealRouteControl/u);
  assert.match(source, /visitRoute\(session, "profile"\)/u);
  assert.match(source, /journey\.routes\.pop/u);
});

test("Golden Five source never commits plaintext fixture access codes", async () => {
  const plaintextAccessCode = /GOLD-[1-5]-[A-Z0-9]{8}/;
  for (const path of TEXT_PATHS) {
    const source = await readFile(path, "utf8");
    assert.doesNotMatch(source, plaintextAccessCode, `${path} contains a plaintext fixture Access Code.`);
  }
});

test("canonical staging target validation rejects production selection", async () => {
  const workflow = await readFile(".github/workflows/deploy-staging.yml", "utf8");
  const configuration = JSON.parse(await readFile("config/release/environments.json", "utf8"));
  const { validateConfiguration } = await import("../release-pipeline/configuration.mjs");
  validateConfiguration(configuration);
  assert.equal(configuration.environments.staging.supabase.projectRef, "hyagywlfurjjscsfxhkr");
  const wrong = structuredClone(configuration);
  wrong.environments.staging.supabase = wrong.environments.production.supabase;
  assert.throws(() => validateConfiguration(wrong), /reviewed environment/);
  assert.match(workflow, /environment: staging/);
  assert.doesNotMatch(workflow, /environment: production|SUPABASE_SERVICE_ROLE_KEY/);
});

test("Codespaces preview accepts only browser-safe staging identity", async () => {
  const source = await readFile("scripts/staging/codespace-preview.mjs", "utf8");
  assert.match(source, /sb_publishable_/);
  assert.match(source, /Production project selection is prohibited\./);
  assert.doesNotMatch(source, /SERVICE_ROLE|service_role|SUPABASE_DB_PASSWORD|POOLER_URL/);
});
