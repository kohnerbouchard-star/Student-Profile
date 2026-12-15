import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { sendStaffSignupVerificationEmail } from "../backend/src/domains/auth/application/staffSignupVerificationEmail.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [directMailer, canonicalConfirmation] = await Promise.all([
  readFile(
    path.join(
      repoRoot,
      "backend/src/domains/auth/application/staffSignupVerificationEmail.ts",
    ),
    "utf8",
  ),
  readFile(
    path.join(
      repoRoot,
      "backend/supabase/auth-email-templates/confirmation.html",
    ),
    "utf8",
  ),
]);

const brandTokens = ["#020617", "#0f172a", "#334155", "#f97316", "#93c5fd"];

test("direct Resend signup delivery uses the canonical Econovaria security design", () => {
  for (const token of brandTokens) {
    assert.match(directMailer, new RegExp(token, "iu"));
    assert.match(canonicalConfirmation, new RegExp(token, "iu"));
  }

  for (const text of [
    "ECONOVARIA",
    "Administrator account verification",
    "Review and confirm email",
    "Econovaria Account Security",
    "SECURE AUTHENTICATION MESSAGE",
  ]) {
    assert.match(directMailer, new RegExp(text, "u"));
    assert.match(canonicalConfirmation, new RegExp(text, "u"));
  }

  assert.ok(directMailer.includes('width="600"'));
  assert.ok(directMailer.includes('class="email-shell"'));
  assert.ok(directMailer.includes('class="email-button"'));
  assert.match(directMailer, /display:none;max-height:0;overflow:hidden/u);
  assert.doesNotMatch(directMailer, /<img\b|<script\b|<iframe\b|<form\b/iu);
  assert.doesNotMatch(directMailer, /javascript:|(?:[?&]utm_|[?&](?:click|tracking)_id=)/iu);
});

test("direct signup delivery retains scanner-safe token and provider controls", () => {
  assert.ok(
    directMailer.includes('searchParams.set("token_hash", input.tokenHash)'),
  );
  assert.ok(
    directMailer.includes('searchParams.set("type", input.verificationType)'),
  );
  assert.match(directMailer, /does not confirm the account until you press the confirmation button/u);
  assert.match(directMailer, /protects the single-use confirmation token from automated email scanners/u);
  assert.match(directMailer, /Authentication-link click tracking must be disabled/u);
  assert.match(directMailer, /Idempotency-Key/u);
  assert.doesNotMatch(directMailer, /\{\{ \.ConfirmationURL \}\}/u);
});

test("direct signup delivery requires protected sender identity and distinguishes staging", () => {
  assert.ok(
    directMailer.includes('AUTH_EMAIL_SENDER_NAME = "Econovaria Security"'),
  );
  assert.ok(
    directMailer.includes('environmentValue("ECONOVARIA_AUTH_EMAIL_FROM")'),
  );
  assert.match(directMailer, /normalizeAuthEmailFrom/u);
  assert.doesNotMatch(directMailer, /no-reply@econovaria\.com/iu);
  assert.match(directMailer, /STAGING ENVIRONMENT — TEST ACCOUNT MESSAGE/u);
  assert.match(directMailer, /eecvbssdvarfcykcfrny/u);
  assert.ok(
    directMailer.includes(
      'const subjectPrefix = environmentNotice ? "[STAGING] " : "";',
    ),
  );
  assert.match(directMailer, /ECONOVARIA_DEPLOYMENT_ENVIRONMENT/u);
});

const cleanRef = "hyagywlfurjjscsfxhkr";
const cleanDatabase = `https://${cleanRef}.supabase.co`;
const cleanBrowser = "https://econovaria-staging-clean-a12b34c56-econovaria.vercel.app";
const reviewPage = `${cleanBrowser}/auth/security-review.html`;
const edgePath = "/functions/v1/admin-email-verification";
const tokenHash = "synthetic_hash-for-signup-only";

async function deliver(env = {}, verificationType = "signup") {
  const settings = {
    SUPABASE_URL: cleanDatabase,
    ECONOVARIA_BROWSER_ORIGIN: cleanBrowser,
    ECONOVARIA_AUTH_EMAIL_FROM: "security@example.test",
    RESEND_API_KEY: "synthetic",
    ...env,
  };
  const messages = [];
  const sent = await sendStaffSignupVerificationEmail({
    email: "staff@example.test",
    displayName: "Test Administrator",
    tokenHash,
    verificationType,
    signupRequestId: "00000000-0000-4000-8000-000000000001",
    deliveryVersion: 1,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, {
    environmentValue: (name) => settings[name] ?? "",
    fetchImpl: async (_url, request) => {
      messages.push(JSON.parse(request.body));
      return new Response(null, { status: 200 });
    },
  });
  assert.equal(messages.length, sent ? 1 : 0);
  return messages[0];
}

test("clean staging signup and resend use only the pinned web review fragment", async () => {
  for (const type of ["signup", "magiclink"]) {
    for (const configured of ["", cleanDatabase + edgePath, reviewPage]) {
      const message = await deliver({
        ECONOVARIA_EMAIL_VERIFICATION_URL: configured,
      }, type);
      assert.match(message.subject, /^\[STAGING\] /u);
      const link = `${reviewPage}#project_ref=${cleanRef}&type=${type}&token_hash=${tokenHash}`;
      assert.deepEqual(message.text.split("\n").filter((line) => line.startsWith("https://")), [link]);
      const links = [...message.html.matchAll(/href="([^"]+)"/gu)]
        .map(([, href]) => href.replaceAll("&amp;", "&"));
      assert.deepEqual(links, [link, link]);
      for (const body of [message.text, message.html]) {
        assert.match(body, /STAGING ENVIRONMENT — TEST ACCOUNT MESSAGE/u);
        assert.doesNotMatch(body, /admin-email-verification|\?(?:project_ref|token_hash|type)=/u);
      }
    }
  }
});

test("clean staging refuses to send when the browser or verification URL is unbound", async () => {
  for (const invalid of [
    "",
    "https://econovaria.vercel.app",
    cleanBrowser.replace("https:", "http:"),
    cleanBrowser.replace("a12b34c56", "a12b34c5"),
    cleanBrowser.replace("a12b34c56", "a12b34c567"),
    cleanBrowser.replace("a12b34c56", "a12b34c-6"),
    cleanBrowser.replace("https://", "https://user@"),
    cleanBrowser + ".example.test",
    cleanBrowser + ":443",
    cleanBrowser + "/other",
    cleanBrowser + "?other=1",
    cleanBrowser + "#other",
  ]) {
    assert.equal(await deliver({ ECONOVARIA_BROWSER_ORIGIN: invalid }), undefined, invalid);
  }
  for (const invalid of [
    "https://eecvbssdvarfcykcfrny.supabase.co" + edgePath,
    "https://cgiukdjwicykrmtkhudh.supabase.co" + edgePath,
    "https://example.test" + edgePath,
    cleanDatabase + edgePath + "?next=other",
    reviewPage.replace("a12b34c56", "b12b34c56"),
    reviewPage + "#other",
  ]) {
    assert.equal(await deliver({ ECONOVARIA_EMAIL_VERIFICATION_URL: invalid }), undefined, invalid);
  }
  for (const invalid of [
    "",
    "https://eecvbssdvarfcykcfrny.supabase.co",
    "https://cgiukdjwicykrmtkhudh.supabase.co",
    cleanDatabase + ".example.test",
    cleanDatabase + ":443",
    cleanDatabase + "/other",
    cleanDatabase.replace("https://", "https://user@"),
  ]) {
    assert.equal(await deliver({ SUPABASE_URL: invalid }), undefined, invalid);
  }
  for (const configured of [cleanDatabase + edgePath, reviewPage]) {
    assert.equal(await deliver({
      SUPABASE_URL: "https://cgiukdjwicykrmtkhudh.supabase.co",
      ECONOVARIA_BROWSER_ORIGIN: "",
      ECONOVARIA_EMAIL_VERIFICATION_URL: configured,
    }), undefined);
  }
  assert.equal(await deliver({
    SUPABASE_URL: cleanDatabase + "/other",
    ECONOVARIA_BROWSER_ORIGIN: "",
    ECONOVARIA_EMAIL_VERIFICATION_URL: "https://example.test" + edgePath,
  }), undefined);
  assert.equal(await deliver({}, "recovery"), undefined);
});

test("other projects retain the original verification endpoint and staging notice policy", async () => {
  for (const [project, staging] of [
    ["cgiukdjwicykrmtkhudh", false],
    ["eecvbssdvarfcykcfrny", true],
  ]) {
    const database = `https://${project}.supabase.co`;
    const message = await deliver({ SUPABASE_URL: database, ECONOVARIA_BROWSER_ORIGIN: "" });
    assert.equal(message.subject.startsWith("[STAGING] "), staging);
    assert.ok(message.text.split("\n").includes(`${database}${edgePath}?token_hash=${tokenHash}&type=signup`));
  }
});
