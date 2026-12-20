import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const passwordResetProxy = require("../api/password-reset.js");
const TOKEN_HASH = "abcdefghijklmnopqrstuvwxyzABCDEFG_1234567890";
const STAGING_REF = "eecvbssdvarfcykcfrny";
const PRODUCTION_REF = "cgiukdjwicykrmtkhudh";
const CLEAN_REF = "hyagywlfurjjscsfxhkr";
const CLEAN_HOST = "econovaria-staging-clean-abc123def-econovaria.vercel.app";
const CLEAN_API = `https://${CLEAN_REF}.supabase.co`;
const CLEAN_RUNTIME = {
  VERCEL_URL: CLEAN_HOST,
  ECONOVARIA_ENVIRONMENT: "staging",
  ECONOVARIA_PROJECT_REF: CLEAN_REF,
  ECONOVARIA_SUPABASE_URL: CLEAN_API,
  ECONOVARIA_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_review_fixture",
};
const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_URL = process.env.ECONOVARIA_SUPABASE_URL;
const ORIGINAL_KEY = process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;

process.env.ECONOVARIA_SUPABASE_URL = `https://${PRODUCTION_REF}.supabase.co`;
process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_contract_fixture";

test.after(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  restoreEnv("ECONOVARIA_SUPABASE_URL", ORIGINAL_URL);
  restoreEnv("ECONOVARIA_SUPABASE_PUBLISHABLE_KEY", ORIGINAL_KEY);
});

function loadReview({
  search = `?token_hash=${TOKEN_HASH}&type=signup`,
  fetchImpl = async () => ({ ok: false, json: async () => ({}) }),
} = {}) {
  const listeners = new Map();
  const fetchCalls = [];
  const navigation = [];
  const historyCalls = [];
  const classes = new Set();
  const button = {
    hidden: true,
    disabled: false,
    textContent: "Continue",
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  const message = {
    textContent: "",
    classList: { toggle(name, active) { active ? classes.add(name) : classes.delete(name); } },
  };
  const intro = { textContent: "" };
  const title = { textContent: "" };
  const kicker = { textContent: "" };
  const document = {
    title: "Econovaria Account Security",
    getElementById(id) {
      return {
        continueReview: button,
        reviewMessage: message,
        reviewIntro: intro,
        reviewTitle: title,
        reviewKicker: kicker,
      }[id] || null;
    },
  };
  const location = {
    search,
    pathname: "/auth/security-review.html",
    replace(value) { navigation.push(String(value)); },
  };
  const window = {
    document,
    location,
    history: { replaceState(...args) { historyCalls.push(args); } },
    async fetch(...args) { fetchCalls.push(args); return fetchImpl(...args); },
    setTimeout(fn) { fn(); },
  };
  vm.runInNewContext(fs.readFileSync("auth/security-review.js", "utf8"), {
    window, document, URLSearchParams, JSON, String, RegExp, Error,
  });
  return { button, classes, fetchCalls, historyCalls, intro, listeners, message, navigation };
}

test("email scanner GET renders review UI without consuming signup token", () => {
  const fixture = loadReview();
  assert.equal(fixture.fetchCalls.length, 0);
  assert.equal(fixture.historyCalls.length, 1);
  assert.equal(fixture.button.hidden, false);
  assert.equal(typeof fixture.listeners.get("click"), "function");
});

test("explicit signup confirmation reuses only the same-origin password-reset function", async () => {
  const fixture = loadReview({
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, verified: true }) }),
  });
  await fixture.listeners.get("click")();
  assert.equal(fixture.fetchCalls.length, 1);
  const [url, options] = fixture.fetchCalls[0];
  assert.equal(url, "/api/password-reset?operation=verify-auth");
  assert.equal(options.method, "POST");
  assert.equal(options.credentials, "same-origin");
  assert.deepEqual(JSON.parse(options.body), {
    tokenHash: TOKEN_HASH,
    type: "signup",
    projectRef: "",
  });
  assert.equal(fixture.navigation[0], "../?mode=admin&reason=email-verified");
});

test("server review resolves staging token only after explicit POST and revokes temporary session", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes(`${PRODUCTION_REF}.supabase.co/auth/v1/verify`)) {
      return new Response(JSON.stringify({ error: "invalid" }), { status: 400 });
    }
    if (String(url).includes(`${STAGING_REF}.supabase.co/auth/v1/verify`)) {
      return new Response(JSON.stringify({
        access_token: "header12345.payload12345.signature12345",
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (String(url).includes(`${STAGING_REF}.supabase.co/auth/v1/logout`)) {
      return new Response(null, { status: 204 });
    }
    throw new Error(`unexpected URL ${url}`);
  };

  const response = mockResponse();
  await passwordResetProxy({
    method: "POST",
    url: "/api/password-reset?operation=verify-auth",
    body: { tokenHash: TOKEN_HASH, type: "signup", projectRef: "" },
    headers: {
      host: "www.econovaria.com",
      "x-forwarded-host": "www.econovaria.com",
      origin: "https://www.econovaria.com",
      "content-type": "application/json",
    },
  }, response);

  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.text());
  assert.equal(body.ok, true);
  assert.equal(body.verified, true);
  assert.equal(body.projectRef, STAGING_REF);
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, new RegExp(PRODUCTION_REF));
  assert.match(calls[1].url, new RegExp(STAGING_REF));
  assert.match(calls[2].url, /logout/u);
});

async function cleanReview({ env = {}, headers = {}, body = {}, method = "POST", verifyStatus = 200, logoutStatus = 204 } = {}) {
  const runtime = { ...CLEAN_RUNTIME, ...env };
  const saved = Object.keys(runtime).map(name => [name, process.env[name]]);
  const previousFetch = globalThis.fetch;
  const calls = [];
  const response = mockResponse();
  try {
    for (const [name, value] of Object.entries(runtime)) restoreEnv(name, value);
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      if (url === `${CLEAN_API}/auth/v1/verify`) {
        if (verifyStatus === null) throw new Error("provider offline");
        return Response.json({ access_token: "header12345.payload12345.signature12345" }, { status: verifyStatus });
      }
      if (url === `${CLEAN_API}/auth/v1/logout?scope=local`) {
        if (!logoutStatus) throw new Error("simulated cleanup failure");
        return new Response(null, { status: logoutStatus });
      }
      throw new Error("unexpected authentication target");
    };
    await passwordResetProxy({
      method,
      url: "/api/password-reset?operation=verify-auth",
      headers: { host: CLEAN_HOST, origin: `https://${CLEAN_HOST}`, "content-type": "application/json", ...headers },
      body: { tokenHash: TOKEN_HASH, type: "signup", projectRef: CLEAN_REF, ...body },
    }, response);
    return { response, calls };
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of saved) restoreEnv(name, value);
  }
}

test("clean staging confirms only the selected project and revokes the temporary session", async () => {
  for (const type of ["signup", "magiclink"]) {
    const { response, calls } = await cleanReview({
      body: { type }, headers: { "x-forwarded-host": CLEAN_HOST },
      env: { ECONOVARIA_SUPABASE_URL: CLEAN_API + "/" },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.text()), { ok: true, verified: true, projectRef: CLEAN_REF, type });
    assert.match(response.headers.get("cache-control"), /no-store/u);
    assert.deepEqual(calls.map(call => call.url), [`${CLEAN_API}/auth/v1/verify`, `${CLEAN_API}/auth/v1/logout?scope=local`]);
    for (const { options } of calls) {
      assert.equal(options.method, "POST");
      assert.equal(options.headers.apikey, CLEAN_RUNTIME.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY);
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
    }
    assert.deepEqual(JSON.parse(calls[0].options.body), { type, token_hash: TOKEN_HASH });
    assert.equal(calls[1].options.headers.Authorization, "Bearer header12345.payload12345.signature12345");
  }
});

test("clean review rejects scanner requests, recovery, omitted or foreign targets and invalid fields before verification", async () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    const { response, calls } = await cleanReview({ method });
    assert.equal(response.statusCode, method === "OPTIONS" ? 204 : 405);
    assert.equal(calls.length, 0);
  }
  for (const body of [
    ...[undefined, "", null, [CLEAN_REF], PRODUCTION_REF, STAGING_REF].map(projectRef => ({ projectRef })),
    { type: "recovery" }, { type: ["signup"] }, { tokenHash: [TOKEN_HASH] }, { tokenHash: "invalid" }, { redirect: "/" },
  ]) {
    const { response, calls } = await cleanReview({ body });
    assert.equal(response.statusCode, 400);
    assert.equal(calls.length, 0);
  }
});

test("clean review fails closed for inconsistent deployment, URL, publishable key or browser origin", async () => {
  for (const env of [
    { ECONOVARIA_ENVIRONMENT: "production" }, { ECONOVARIA_ENVIRONMENT: undefined },
    { ECONOVARIA_PROJECT_REF: PRODUCTION_REF }, { ECONOVARIA_PROJECT_REF: undefined },
    { ECONOVARIA_SUPABASE_URL: undefined }, { ECONOVARIA_SUPABASE_URL: `https://${STAGING_REF}.supabase.co` },
    { ECONOVARIA_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co` },
    { ECONOVARIA_SUPABASE_URL: CLEAN_API + ".invalid" }, { ECONOVARIA_SUPABASE_URL: CLEAN_API + "/auth" },
    { ECONOVARIA_SUPABASE_PUBLISHABLE_KEY: undefined }, { ECONOVARIA_SUPABASE_PUBLISHABLE_KEY: "non-publishable" },
    { VERCEL_URL: undefined }, { VERCEL_URL: "" },
    { VERCEL_URL: CLEAN_HOST.replace("abc123def", "def456abc") },
  ]) {
    const { response, calls } = await cleanReview({ env });
    assert.equal(response.statusCode, 503);
    assert.equal(calls.length, 0);
  }
  for (const host of ["www.econovaria.com", "econovaria-staging-clean.vercel.app", CLEAN_HOST + ".invalid", CLEAN_HOST + ":443"]) {
    const { response, calls } = await cleanReview({ headers: { host, origin: `https://${host}` }, env: { VERCEL_URL: host } });
    assert.ok(response.statusCode >= 400);
    assert.equal(calls.length, 0);
  }
  for (const headers of [{ origin: "" }, { origin: `http://${CLEAN_HOST}` },
    { host: "www.econovaria.com", "x-forwarded-host": CLEAN_HOST },
    { "x-forwarded-host": "www.econovaria.com", origin: "https://www.econovaria.com" }]) {
    const { response, calls } = await cleanReview({ headers });
    assert.ok(response.statusCode >= 400);
    assert.equal(calls.length, 0);
  }
});

test("a clean project reference cannot be presented on production or legacy staging", async () => {
  for (const projectRef of [PRODUCTION_REF, STAGING_REF]) {
    const host = "www.econovaria.com";
    const { response, calls } = await cleanReview({
      env: { VERCEL_URL: host, ECONOVARIA_ENVIRONMENT: projectRef === PRODUCTION_REF ? "production" : "staging",
        ECONOVARIA_PROJECT_REF: projectRef, ECONOVARIA_SUPABASE_URL: `https://${projectRef}.supabase.co` },
      headers: { host, origin: `https://${host}` },
    });
    assert.equal(response.statusCode, 400);
    assert.equal(calls.length, 0);
  }
});

test("a temporary clean staging provider failure does not mislabel a link as expired", async () => {
  for (const verifyStatus of [429, 503, null]) {
    const { response, calls } = await cleanReview({ verifyStatus });
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.text()).error.retryable, true);
    assert.doesNotMatch(response.text(), /expired|token_hash|access_token|header12345/u);
    assert.deepEqual(calls.map(call => call.url), [`${CLEAN_API}/auth/v1/verify`]);
  }
});

test("invalid clean tokens never fall through and unconfirmed temporary-session cleanup never returns success", async () => {
  const denied = await cleanReview({ verifyStatus: 400 });
  assert.equal(denied.response.statusCode, 400);
  assert.deepEqual(denied.calls.map(call => call.url), [`${CLEAN_API}/auth/v1/verify`]);
  for (const logoutStatus of [401, 403, 500, null]) {
    const { response, calls } = await cleanReview({ logoutStatus });
    assert.equal(calls.length, 2);
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.text()).error.code, "auth_review_cleanup_pending");
    assert.doesNotMatch(response.text(), /accessToken|header12345|token_hash/u);
  }
});

test("review page is served by the application rather than Supabase Edge HTML", () => {
  const html = fs.readFileSync("auth/security-review.html", "utf8");
  const script = fs.readFileSync("auth/security-review.js", "utf8");
  assert.match(html, /src="\.\/security-review\.js"/u);
  assert.match(html, /id="continueReview"[^>]*hidden/u);
  assert.match(script, /window\.history\.replaceState/u);
  assert.match(script, /\/api\/password-reset\?operation=verify-auth/u);
  assert.doesNotMatch(script, /\.supabase\.co\/functions\/v1/u);
});

function mockResponse() {
  const chunks = [];
  return {
    statusCode: 0,
    headers: new Map(),
    setHeader(name, value) { this.headers.set(String(name).toLowerCase(), value); },
    end(value) { if (value !== undefined) chunks.push(Buffer.from(value)); },
    text() { return Buffer.concat(chunks).toString("utf8"); },
  };
}

function restoreEnv(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
