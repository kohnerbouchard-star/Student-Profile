import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const TOKEN_HASH = "abcdefghijklmnopqrstuvwxyzABCDEFG_1234567890";
const STAGING_REF = "eecvbssdvarfcykcfrny";

function loadRecoveryStart({
  search = `?token_hash=${TOKEN_HASH}&type=recovery`,
  fetchImpl = async () => ({ ok: false, json: async () => ({}) }),
} = {}) {
  const listeners = new Map();
  const classes = new Set();
  const navigation = [];
  const historyCalls = [];
  const fetchCalls = [];
  const button = {
    hidden: true,
    disabled: false,
    textContent: "Continue to Password Reset",
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  const message = {
    textContent: "",
    classList: { toggle(name, active) { active ? classes.add(name) : classes.delete(name); } },
  };
  const intro = { textContent: "" };
  const document = {
    title: "Continue Econovaria Password Recovery",
    getElementById(id) {
      return { continueRecovery: button, recoveryMessage: message, recoveryIntro: intro }[id] || null;
    },
  };
  const location = {
    search,
    pathname: "/auth/recovery-start.html",
    href: `https://www.econovaria.com/auth/recovery-start.html${search}`,
    replace(value) { navigation.push(String(value)); },
  };
  const window = {
    document,
    history: { replaceState(...args) { historyCalls.push(args); } },
    location,
    async fetch(...args) { fetchCalls.push(args); return fetchImpl(...args); },
  };

  vm.runInNewContext(fs.readFileSync("auth/recovery-start.js", "utf8"), {
    window, document, URL, URLSearchParams, JSON, String, RegExp, Error,
  });

  return { button, classes, fetchCalls, historyCalls, intro, listeners, message, navigation };
}

test("scanner page load never consumes the recovery token", () => {
  const fixture = loadRecoveryStart();
  assert.equal(fixture.fetchCalls.length, 0);
  assert.equal(fixture.navigation.length, 0);
  assert.equal(fixture.historyCalls.length, 1);
  assert.equal(fixture.button.hidden, false);
  assert.match(fixture.message.textContent, /ready/i);
});

test("explicit continue reuses same-origin password-reset function and carries resolved project", async () => {
  const accessToken = "header.payload.signature";
  const fixture = loadRecoveryStart({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ ok: true, verified: true, type: "recovery", accessToken, projectRef: STAGING_REF }),
    }),
  });

  await fixture.listeners.get("click")();
  assert.equal(fixture.fetchCalls.length, 1);
  const [url, options] = fixture.fetchCalls[0];
  assert.equal(url, "/api/password-reset?operation=verify-auth");
  assert.equal(options.method, "POST");
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.redirect, "error");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.deepEqual(JSON.parse(options.body), {
    tokenHash: TOKEN_HASH,
    type: "recovery",
    projectRef: "",
  });

  assert.equal(fixture.navigation.length, 1);
  const target = new URL(fixture.navigation[0]);
  assert.equal(target.origin, "https://www.econovaria.com");
  assert.equal(target.pathname, "/auth/reset-password.html");
  const fragment = new URLSearchParams(target.hash.slice(1));
  assert.equal(fragment.get("access_token"), accessToken);
  assert.equal(fragment.get("type"), "recovery");
  assert.equal(fragment.get("project_ref"), STAGING_REF);
});

test("invalid recovery input is rejected without network activity", () => {
  const fixture = loadRecoveryStart({ search: "?token_hash=bad&type=recovery" });
  assert.equal(fixture.fetchCalls.length, 0);
  assert.equal(fixture.button.hidden, true);
  assert.equal(fixture.classes.has("is-error"), true);
});

test("recovery start rejects blank, malformed, and repeated project declarations before verification", () => {
  for (const projectQuery of ["", "malformed", `${STAGING_REF}&project_ref=${STAGING_REF}`]) {
    const fixture = loadRecoveryStart({ search: `?token_hash=${TOKEN_HASH}&type=recovery&project_ref=${projectQuery}` });
    assert.equal(fixture.button.hidden, true);
    assert.equal(fixture.fetchCalls.length, 0);
    assert.equal(fixture.historyCalls.length, 1);
  }
});

test("recovery start requires exact verified project and operation before handing off a bearer", async () => {
  const accessToken = "header.payload.signature";
  const success = { ok: true, verified: true, type: "recovery", accessToken, projectRef: STAGING_REF };
  for (const data of [
    { ...success, projectRef: "cgiukdjwicykrmtkhudh" },
    { ...success, projectRef: "missing" },
    { ...success, type: "magiclink" },
    { ...success, accessToken: "invalid" },
  ]) {
    const fixture = loadRecoveryStart({
      search: `?token_hash=${TOKEN_HASH}&type=recovery&project_ref=${STAGING_REF}`,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => data }),
    });
    await fixture.listeners.get("click")();
    assert.equal(JSON.parse(fixture.fetchCalls[0][1].body).projectRef, STAGING_REF);
    assert.deepEqual(fixture.navigation, []);
    assert.equal(fixture.button.hidden, true);
    assert.match(fixture.message.textContent, /invalid or has expired/u);
  }
});

test("recovery start uses local messages for provider refusals and service errors", async () => {
  for (const [status, expected] of [[400, /invalid or has expired/u], [503, /couldn’t verify/u]]) {
    const fixture = loadRecoveryStart({
      fetchImpl: async () => ({
        ok: false, status, json: async () => ({ error: { message: "Synthetic provider diagnostics" } }),
      }),
    });
    await fixture.listeners.get("click")();
    assert.match(fixture.message.textContent, expected);
    assert.doesNotMatch(fixture.message.textContent, /Synthetic provider diagnostics/u);
    assert.deepEqual(fixture.navigation, []);
  }
});

test("recovery review stays browser-hosted and never targets Supabase HTML functions", () => {
  const html = fs.readFileSync("auth/recovery-start.html", "utf8");
  const script = fs.readFileSync("auth/recovery-start.js", "utf8");
  assert.match(html, /src="\.\/recovery-start\.js"/u);
  assert.match(html, /id="continueRecovery"[^>]*hidden/u);
  assert.match(script, /window\.history\.replaceState/u);
  assert.match(script, /\/api\/password-reset\?operation=verify-auth/u);
  assert.doesNotMatch(script, /functions\/v1\/admin-password-recovery/u);
  assert.doesNotMatch(script, /\.supabase\.co\/auth\/v1\/verify/u);
});

function resetRequestFixture(fetchImpl, configured = true) {
  const calls = [];
  const email = { value: "teacher@example.invalid", focus() { this.focused = true; } };
  const attributes = new Map();
  const button = {
    setAttribute(name, value) { attributes.set(name, value); },
    removeAttribute(name) { attributes.delete(name); }
  };
  const notice = { textContent: "", scrollIntoView() {} };
  const loginNotice = { textContent: "", dataset: {} };
  const nodes = { adminEmail: email, adminMessage: loginNotice, adminResetMessage: notice, forgotAdminAccessCode: button };
  let expire;
  const window = {
    document: {
      baseURI: "https://example.invalid/?mode=admin", activeElement: button,
      getElementById: (id) => nodes[id] || null
    },
    setTimeout(handler) { expire = handler; return 1; },
    clearTimeout() { expire = undefined; },
    fetch(url, options) { calls.push({ url, options }); return fetchImpl(options); }
  };
  vm.runInNewContext(fs.readFileSync("frontend/src/core/login-account-enrollment.js", "utf8"), { window, URL, AbortController });
  const handlers = window.createLoginAccountEnrollment({
    runtime: window,
    constants: () => configured ? { SUPABASE_URL: "https://fixture.invalid/", SUPABASE_PUBLISHABLE_KEY: "fixture" } : {},
    text: (id) => nodes[id].value.trim(),
    clearMessage: node => { node.textContent = ""; },
    showMessage: (node, value) => { node.textContent = value; }
  });
  return { email, attributes, notice, loginNotice, calls, expire: () => expire(), ...handlers };
}

test("Admin recovery validates email and does not issue unconfigured requests", async () => {
  const fixture = resetRequestFixture(() => assert.fail(), false);
  fixture.email.value = "teacher";
  await fixture.requestAdminPasswordReset();
  assert.ok(fixture.email.focused);
  assert.match(fixture.notice.textContent, /admin email/);
  fixture.email.value = "teacher@example.invalid";
  await fixture.requestAdminPasswordReset();
  assert.match(fixture.notice.textContent, /unavailable/);
  assert.equal(fixture.calls.length, 0);
});

test("one reset request uses only email and gives no account or delivery confirmation", async () => {
  const pending = Promise.withResolvers();
  const fixture = resetRequestFixture(() => pending.promise);
  const first = fixture.requestAdminPasswordReset();
  assert.equal(fixture.attributes.get("aria-busy"), "true");
  assert.equal(fixture.attributes.get("aria-disabled"), "true");
  assert.match(fixture.notice.textContent, /Requesting/);
  await fixture.requestAdminPasswordReset();
  assert.equal(fixture.calls.length, 1);
  const { url, options } = fixture.calls[0];
  assert.equal(new URL(url).origin, "https://fixture.invalid");
  assert.equal(new URL(url).pathname, "/auth/v1/recover");
  assert.equal(new URL(url).searchParams.get("redirect_to"), "https://example.invalid/auth/reset-password.html");
  assert.equal(options.method, "POST");
  assert.deepEqual(JSON.parse(options.body), { email: fixture.email.value });
  pending.resolve({ ok: true, status: 200 });
  await first;
  assert.match(fixture.notice.textContent, /If this email matches an admin account/);
  assert.doesNotMatch(fixture.notice.textContent, /has been sent|teacher@/);
  assert.equal(fixture.attributes.size, 0);
});

test("recovery distinguishes a denied, rate-limited or uncertain result without disclosing provider messages", async () => {
  for (const [status, expected] of [[400, /Check your email address/], [429, /Too many requests/],
    [408, /before trying again/], [503, /before trying again/], [0, /before trying again/]]) {
    const fixture = resetRequestFixture(async () => {
      if (!status) throw Error("internal provider error");
      return { ok: false, status, message: "internal provider error" };
    });
    fixture.loginNotice.textContent = "Active sign-in wait";
    fixture.loginNotice.dataset.retryCountdownActive = "true";
    await fixture.requestAdminPasswordReset();
    assert.match(fixture.notice.textContent, expected);
    assert.doesNotMatch(fixture.notice.textContent, /internal provider error/);
    assert.equal(fixture.loginNotice.textContent, "Active sign-in wait");
    assert.equal(fixture.calls.length, 1);
    assert.equal(fixture.attributes.size, 0);
  }
});

test("recovery timeout retires one attempt and a late result cannot follow a changed email or form", async () => {
  const timeout = resetRequestFixture(({ signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  const request = timeout.requestAdminPasswordReset();
  timeout.expire();
  await request;
  assert.equal(timeout.calls.length, 1);
  assert.match(timeout.notice.textContent, /Check your inbox before trying again/);
  assert.equal(timeout.attributes.size, 0);
  for (const change of ["email", "form"]) {
    const pending = Promise.withResolvers();
    const fixture = resetRequestFixture(() => pending.promise);
    const first = fixture.requestAdminPasswordReset();
    if (change === "email") fixture.email.value = "other@example.invalid";
    else fixture.dismissPasswordReset();
    fixture.notice.textContent = "New context";
    pending.resolve({ ok: true, status: 200 });
    await first;
    assert.equal(fixture.notice.textContent, "New context");
    assert.equal(fixture.attributes.size, 0);
  }
});

test("a silent field change retires the outstanding reset notice without showing another email's result", async () => {
  const pending = Promise.withResolvers();
  const fixture = resetRequestFixture(() => pending.promise);
  const request = fixture.requestAdminPasswordReset();
  fixture.email.value = "changed@example.invalid";
  pending.resolve({ ok: true, status: 200 });
  await request;
  assert.equal(fixture.notice.textContent, "");
  assert.equal(fixture.attributes.size, 0);
  assert.equal(fixture.calls.length, 1);
});

test("Admin sign-in gives one retry instruction and keeps provider details out of the form", async () => {
  for (const [response, expected] of [
    [{ status: 401, code: "invalid_staff_credentials" }, "Check your admin email and password."],
    [{ status: 403, code: "staff_authorization_outdated" }, "Ask your administrator to review your access."],
    [{ status: 403, code: "staff_recovery_restricted" }, "Finish account recovery before signing in."],
    [{ status: 403, code: "staff_email_verification_required" }, "Verify your email address before signing in."],
    [{ status: 401, code: "staff_mfa_required" }, "Sign in again to finish two-step verification."],
    [{ status: 429, retryAfterSeconds: 8.5 }, "Too many sign-in attempts. Try again in 9 seconds."],
    [{ status: 429 }, "Too many sign-in attempts. Try again later."],
    [{ status: 503, code: "staff_login_unavailable" }, "Staff sign-in is unavailable. Try again later."],
    [{ status: 0 }, "Check your connection and try signing in again."],
    [null, "We couldn’t confirm sign-in. Try again."]
  ]) {
    const notice = { classList: { add() {}, remove() {}, toggle() {} } };
    const fields = { adminEmail: { value: "teacher@example.invalid" }, adminAccessCode: { value: "example" }, adminMessage: notice };
    const window = {
      document: { readyState: "loading", addEventListener() {}, getElementById: id => fields[id] },
      createLoginGameSelection: () => ({}),
      Econovaria: { core: { api: { async callSupabasePasswordSignIn() {
        if (!response) throw Error("Private provider detail");
        return { ...response, ok: false, error: { message: "Private provider detail. Try again later." } };
      } } } }
    };
    for (const file of ["login-account-enrollment", "login"]) {
      vm.runInNewContext(fs.readFileSync(`frontend/src/core/${file}.js`, "utf8"), { window });
    }
    await window.Econovaria.login.handleAdminLogin({ preventDefault() {}, currentTarget: null });
    assert.equal(notice.textContent, expected);
  }
});
