import assert from "node:assert/strict";
import { test } from "node:test";
import { requireDisposableProvisioningDatabase as verify, verifiedLocalProvisioningTarget as target } from "./local-provisioning-db.mjs";

const local = "postgresql://postgres:synthetic@127.0.0.1:54322/postgres";
const report = (value) => `DB_URL="${value}"\n`;
test("matches the active local Supabase database and uses its canonical address", () => {
  assert.equal(verify(local, report(local)), local);
  assert.equal(verify(local.replace("127.0.0.1", "localhost"), report(local)), local);
  const ipv6 = local.replace("127.0.0.1", "[::1]");
  assert.equal(verify(ipv6, report(ipv6)), ipv6);
});
for (const [name, value] of Object.entries({
  remoteHost: local.replace("127.0.0.1", "example.invalid"),
  wildcard: local.replace("127.0.0.1", "0.0.0.0"),
  otherPort: local.replace("54322", "54323"),
  wrongDatabase: local.replace("/postgres", "/other"),
  query: local + "?host=example.invalid",
  fragment: local + "#value",
  missingPort: local.replace(":54322", ""),
  wrongPassword: local.replace("synthetic", "different"),
  hiddenWhitespace: local.replace("127", "1\t27"),
})) {
  test(`rejects ${name} without including connection details`, () =>
    assert.throws(() => verify(value, report(local)), error => !error.message.includes(value) && !error.message.includes("synthetic")));
}
test("rejects missing, ambiguous, or nonlocal Supabase status", () => {
  assert.throws(() => verify(local, ""));
  assert.throws(() => verify(local, report(local) + report(local)));
  assert.throws(() => verify(local, report(local) + `DB_URL=${local}\n`));
  assert.throws(() => verify(local, report(local.replace("127.0.0.1", "example.invalid"))));
});
test("status failures never expose output and psql receives no PG presets", () => {
  assert.throws(() => target({ requested: local, spawn: () => ({ status: 1, stdout: report(local), stderr: "private" }) }),
    { message: "Could not verify the active local Supabase project for provisioning." });
  const result = target({
    requested: local, root: "/fixture",
    env: { PATH: "/tools", PGSERVICE: "ignore", PGHOSTADDR: "ignore", pgoptions: "ignore" },
    spawn: (cmd, args, options) => {
      assert.equal(cmd, "npx");
      assert.deepEqual(args, ["--no-install", "supabase", "status", "--workdir", "backend", "-o", "env"]);
      assert.equal(options.cwd, "/fixture");
      return { status: 0, stdout: report(local) };
    },
  });
  assert.deepEqual(result, { url: local, env: { PATH: "/tools" } });
});
