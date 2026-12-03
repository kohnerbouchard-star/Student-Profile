import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { recoveryDestination } from "../backend/supabase/functions/admin-password-recovery/returnTarget.ts";

const source = fs.readFileSync(
  "backend/supabase/functions/admin-password-recovery/index.ts",
  "utf8",
);
const config = fs.readFileSync("backend/supabase/config.toml", "utf8");

test("recovery GET is confirmation-only and does not verify a token", () => {
  const renderStart = source.indexOf("function renderConfirmation");
  const consumeStart = source.indexOf("async function consumeRecoveryRequest");
  assert.ok(renderStart >= 0 && consumeStart > renderStart);
  const renderSource = source.slice(renderStart, consumeStart);

  assert.match(renderSource, /method="post"/u);
  assert.match(renderSource, /Continue to Password Reset/u);
  assert.match(renderSource, /name="token_hash"/u);
  assert.match(renderSource, /name="challenge"/u);
  assert.match(renderSource, /const action = recoveryFunctionUrl\(runtime\)/u);
  assert.doesNotMatch(renderSource, /\/auth\/v1\/verify/u);
  assert.doesNotMatch(renderSource, /ConfirmationURL/u);
});

test("recovery POST is public-origin, challenge-bound, bounded and one-time", () => {
  assert.match(
    source,
    /const publicOrigin = new URL\(runtime\.supabaseUrl\)\.origin/u,
  );
  assert.match(
    source,
    /request\.headers\.get\("origin"\)[\s\S]*publicOrigin/u,
  );
  assert.match(
    source,
    /return `\$\{runtime\.supabaseUrl\}\$\{FUNCTION_PATH\}`/u,
  );
  assert.match(source, /application\/x-www-form-urlencoded/u);
  assert.match(source, /MAX_FORM_BYTES = 2_048/u);
  assert.match(source, /HttpOnly; Secure; SameSite=Strict/u);
  assert.match(source, /constantTimeEqual\(challenge, cookieChallenge\)/u);
  assert.match(source, /fetch\(`\$\{runtime\.supabaseUrl\}\/auth\/v1\/verify`/u);
  assert.match(source, /token_hash: tokenHash, type: "recovery"/u);
  assert.match(source, /status: 303/u);
  assert.match(source, /redirect\.hash = new URLSearchParams/u);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/u);
  assert.doesNotMatch(source, /service_role/u);
});

test("recovery responses are non-cacheable and browser-isolated", () => {
  assert.match(source, /Cache-Control": "private, no-store, max-age=0/u);
  assert.match(source, /Referrer-Policy": "no-referrer/u);
  assert.match(source, /frame-ancestors 'none'/u);
  assert.match(source, /form-action 'self'/u);
  assert.match(source, /X-Frame-Options": "DENY/u);
});

test("public function boundary is explicitly custom-authenticated", () => {
  assert.match(
    config,
    /\[functions\.admin-password-recovery\][\s\S]*?verify_jwt = false/u,
  );
  assert.match(
    config,
    /TokenHash is exchanged only after a same-origin POST/u,
  );
});

test("recovery targets are bound to production or an explicit clean-staging preview", () => {
  const prodDb = "https://cgiukdjwicykrmtkhudh.supabase.co";
  const stagingDb = "https://hyagywlfurjjscsfxhkr.supabase.co";
  const preview = "https://econovaria-staging-clean-123abc456-econovaria.vercel.app";
  assert.deepEqual(recoveryDestination(prodDb, preview), {
    resetUrl: "https://econovaria.vercel.app/auth/reset-password.html",
    signInUrl: "https://econovaria.vercel.app/?mode=admin",
  });
  assert.deepEqual(recoveryDestination(stagingDb, preview + "/"), {
    resetUrl: preview + "/auth/reset-password.html",
    signInUrl: preview + "/?mode=admin",
  });
  for (const wrong of [undefined, "https://econovaria.vercel.app", "https://econovaria-staging-clean.vercel.app", preview + "/other", preview + "?query=value", preview.replace("https", "http"), "not a URL"]) {
    assert.equal(recoveryDestination(stagingDb, wrong), null);
  }
  assert.equal(recoveryDestination("https://eecvbssdvarfcykcfrny.supabase.co", preview), null);
  assert.match(source, /new URL\(runtime\.resetUrl\)/u);
  assert.match(source, /signInLink\(runtime\.signInUrl\)/u);
});


test("clean staging rejects ambiguous origins and generated-deployment lookalikes", async (t) => {
  const stagingDb = "https://hyagywlfurjjscsfxhkr.supabase.co";
  const host = "econovaria-staging-clean-123abc456-econovaria.vercel.app";
  const origin = `https://${host}`;
  const rejected = {
    credentials: `https://fixture-user:fixture-password@${host}`,
    username: `https://fixture-user@${host}`,
    "explicit default port": `${origin}:443`,
    "nondefault port": `${origin}:8443`,
    fragment: `${origin}#return`,
    "empty fragment": `${origin}#`,
    "encoded path": `${origin}/%2fauth/reset-password.html`,
    "encoded dot path": `${origin}/%2e`,
    query: `${origin}/?next=https://untrusted.example.invalid`,
    "lookalike suffix": `${origin}.untrusted.example.invalid`,
    "branch alias": "https://econovaria-staging-clean-git-main-econovaria.vercel.app",
    "short deployment token": "https://econovaria-staging-clean-123abc45-econovaria.vercel.app",
    "long deployment token": "https://econovaria-staging-clean-123abc4567-econovaria.vercel.app",
    "protocol relative": `//${host}`,
    "insecure protocol": `http://${host}`,
    "backslash normalization": `https://${host}\\auth`,
  };
  for (const [name, value] of Object.entries(rejected)) {
    await t.test(name, () => assert.equal(recoveryDestination(stagingDb, value), null));
  }
});

test("production destinations ignore every preview configuration input", async (t) => {
  const expected = {
    resetUrl: "https://econovaria.vercel.app/auth/reset-password.html",
    signInUrl: "https://econovaria.vercel.app/?mode=admin",
  };
  const inputs = [undefined, "", "not a URL", "javascript:fixture", "https://untrusted.example.invalid", "https://fixture-user@untrusted.example.invalid", "https://econovaria-staging-clean-123abc456-econovaria.vercel.app", "https://econovaria-staging-clean-123abc456-econovaria.vercel.app:443", "//untrusted.example.invalid", "https://untrusted.example.invalid/#return"];
  for (const [index, value] of inputs.entries()) {
    await t.test(`untrusted preview input ${index}`, () => {
      assert.deepEqual(recoveryDestination("https://cgiukdjwicykrmtkhudh.supabase.co", value), expected);
    });
  }
});

test("preview configuration cannot select an unknown or retired database", () => {
  const preview = "https://econovaria-staging-clean-123abc456-econovaria.vercel.app";
  for (const db of ["https://eecvbssdvarfcykcfrny.supabase.co", "https://hyagywlfurjjscsfxhkr.supabase.co.untrusted.example.invalid", "https://cgiukdjwicykrmtkhudh.supabase.co/path", "https://unknown.example.invalid"]) {
    assert.equal(recoveryDestination(db, preview), null);
  }
});
