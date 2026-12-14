import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { checkedReceipt, stripWrapper, verifyPurger } from "./december-migration-apply.mjs";
import { TARGETS } from "./contract.mjs";

const policy = JSON.parse(readFileSync(new URL("./ledger-provenance.json", import.meta.url), "utf8"));
const now = Date.parse("2026-12-14T04:30:00Z");
const source = "a".repeat(40);
const url = "https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/12345";
const receipt = {
  sourceCommit: source, projectRef: TARGETS.production,
  migrationSourceSha256: policy.canonicalSource.sourceSha256,
  backupSha256: "b".repeat(64), stagingLedgerSha256: "c".repeat(64),
  stagingEvidence: url, restoreEvidence: url, rollbackEvidence: url, callerAndWorkerEvidence: url,
  operator: "operator", rollbackOwner: "rollback-owner",
  windowStart: "2026-12-14T04:00:00Z", callersQuiescentSince: "2026-12-14T04:15:00Z",
  windowEnd: "2026-12-14T05:30:00Z",
  purger: { id: "00000000-0000-4000-8000-000000000000", version: 31, updatedAt: 1760000000000, bundleSha256: "d".repeat(64) },
};
const environment = {
  GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/main",
  GITHUB_REPOSITORY: "kohnerbouchard-star/Student-Profile", GITHUB_RUN_ATTEMPT: "1",
  GITHUB_SHA: source, DECEMBER_APPLY_SOURCE: source, DECEMBER_APPLY_CONFIRM: "APPLY DECEMBER 8 PRODUCTION",
  DECEMBER_APPLY_RECEIPT: JSON.stringify(receipt),
};
test("only the exact, first, reviewed production dispatch can enter the migration writer", () => {
  assert.deepEqual(checkedReceipt(environment, now), receipt);
  for (const [key, value] of Object.entries({
    GITHUB_RUN_ATTEMPT: "2", GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/other",
    DECEMBER_APPLY_SOURCE: "b".repeat(40), DECEMBER_APPLY_CONFIRM: "", DECEMBER_APPLY_RECEIPT: "",
  })) {
    assert.throws(() => checkedReceipt({ ...environment, [key]: value }, now));
  }
});
test("rejects stale windows, incomplete recovery, worker drift in receipt shape, and unqualified callers", () => {
  for (const patch of [
    { windowEnd: "2026-12-14T04:40:00Z" }, { callersQuiescentSince: "2026-12-14T04:25:00Z" },
    { rollbackEvidence: "https://example.com/not-reviewed" }, { purger: {} },
    { purger: { ...receipt.purger, bundleSha256: "" } },
    { projectRef: TARGETS.staging }, { migrationSourceSha256: "0".repeat(64) }, { stagingLedgerSha256: "" },
  ]) {
    assert.throws(() => checkedReceipt({ ...environment, DECEMBER_APPLY_RECEIPT: JSON.stringify({ ...receipt, ...patch }) }, now));
  }
});
test("wraps only pinned source bodies; duplicate transaction boundaries and psql commands are rejected", () => {
  assert.equal(stripWrapper("begin;\nselect 1;\ncommit;\n").trim(), "select 1;");
  assert.throws(() => stripWrapper("begin;\ncommit;\nbegin;\ncommit;\n"));
  assert.throws(() => stripWrapper("begin;\n\\i another.sql\ncommit;\n"));
  assert.throws(() => stripWrapper("begin;\ncommit;\nselect 1;"));
  assert.throws(() => stripWrapper("begin;\nrollback;\n"));
});

test("production writer requires the live reviewed purger bundle, not just its function name", async () => {
  const env = { SUPABASE_ACCESS_TOKEN: "fake" };
  const expected = receipt.purger;
  const deployment = { id: expected.id, slug: "game-data-purger", status: "ACTIVE",
    version: expected.version, updated_at: expected.updatedAt, ezbr_sha256: expected.bundleSha256 };
  const request = (patch) => async (url, opts) => {
    assert.equal(url, "https://api.supabase.com/v1/projects/" + TARGETS.production + "/functions/game-data-purger");
    assert.equal(opts.redirect, "error");
    return { ok: true, json: async () => ({ ...deployment, ...patch }) };
  };
  await verifyPurger(env, expected, request({}));
  await assert.rejects(verifyPurger(env, expected, request({ ezbr_sha256: "e".repeat(64) })));
  await assert.rejects(verifyPurger(env, expected, request({ updated_at: expected.updatedAt + 1 })));
});
