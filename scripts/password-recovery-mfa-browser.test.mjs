import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import { chromium } from "playwright";
import { sendStaffSignupVerificationEmail } from "../backend/src/domains/auth/application/staffSignupVerificationEmail.ts";
const proxy = createRequire(import.meta.url)("../api/password-reset.js");
const project = "eecvbssdvarfcykcfrny";
const low = "header123.payload123.signature123", high = "header456.payload456.signature456";
const factor = `mfa1.${"a".repeat(16)}.${"b".repeat(80)}`;

test("disposable browser recovery: MFA, isolation, expiry, missing/lost factors and memory-only handoff", async () => {
  const originalFetch = globalThis.fetch;
  let mode = "valid", calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    assert.ok(url.startsWith(`https://${project}.supabase.co/`), "no cross-project fallback");
    const body = options.body ? JSON.parse(options.body) : {};
    if (url.endsWith("password-reset-api")) {
      return options.headers.Authorization === `Bearer ${high}`
        ? Response.json({ ok: true })
        : Response.json({ error: { code: "staff_mfa_required" } }, { status: 403 });
    }
    if (mode === "expired") return Response.json({ error: { code: "session_expired" } }, { status: 401 });
    if (url.endsWith("/verify")) {
      assert.equal(body.factorHandle, factor);
      return body.code === "123456" ? Response.json({ ok: true, session: {
        assuranceLevel: "aal2", accessToken: high, refreshToken: "must-not-reach-browser"
      } }) : Response.json({ error: { code: "mfa_verification_failed" } }, { status: 401 });
    }
    return Response.json({ ok: true, factors: mode === "missing" ? [] : [
      { handle: factor, friendlyName: "Recovery authenticator", factorType: "totp", status: "verified" }
    ] });
  };
  const server = createServer(async (req, res) => {
    if (req.url.startsWith("/api/password-reset")) {
      let body = "";
      for await (const chunk of req) body += chunk;
      req.body = body;
      return proxy(req, res);
    }
    if (req.url === "/runtime-config.env.js") {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(`window.EconovariaRuntimeConfig={projectRef:"${project}",passwordResetApiUrl:"/api/password-reset"};`);
    }
    if (req.url === "/frontend/src/core/runtime-config.js") return res.end("");
    if (!["/auth/reset-password.html", "/auth/reset-password.js", "/auth/reset-password.css"].includes(req.url)) {
      res.statusCode = 404; return res.end();
    }
    res.setHeader("Content-Type", req.url.endsWith(".js") ? "text/javascript" : req.url.endsWith(".css") ? "text/css" : "text/html");
    res.end(await readFile(`.${req.url}`));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
    const page = await browser.newPage();
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.route("**/*", route => route.request().url().startsWith(origin) &&
      !(mode === "offline" && route.request().url().includes("operation=mfa-status")) ? route.continue() : route.abort());
    const start = async (ref = project) => {
      calls = [];
      await page.goto("about:blank");
      await page.goto(`${origin}/auth/reset-password.html#access_token=${low}&type=recovery&project_ref=${ref}`);
      await page.locator("#resetPasswordForm").waitFor({ state: "visible" });
      assert.equal(new URL(page.url()).hash, "");
      await page.locator('[name="password"]').fill("SyntheticPassword123!");
      await page.locator('[name="confirmPassword"]').fill("SyntheticPassword123!");
      await page.getByRole("button", { name: "Update Password" }).click();
    };
    await start();
    await page.locator("#recoveryMfaForm").waitFor({ state: "visible" });
    assert.equal(await page.locator('[name="password"]').inputValue(), "");
    await page.locator('#recoveryMfaForm [name="code"]').fill("000000");
    await page.getByRole("button", { name: "Verify authenticator", exact: true }).click();
    await page.getByText("The authenticator code is invalid or expired.", { exact: true }).waitFor();
    await page.locator('#recoveryMfaForm [name="code"]').fill("123456");
    await page.getByRole("button", { name: "Verify authenticator", exact: true }).click();
    await page.getByText("Authenticator verified. Choose your new password.", { exact: true }).waitFor();
    assert.equal(calls.filter(c => c.url.endsWith("password-reset-api")).length, 1, "no automatic password submission");
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await page.locator('[name="password"]').fill("SyntheticPassword456!");
    await page.locator('[name="confirmPassword"]').fill("SyntheticPassword456!");
    await page.getByRole("button", { name: "Update Password" }).click();
    await page.getByText(/Password updated and existing administrator sessions revoked/).waitFor();
    assert.equal(calls.at(-1).options.headers.Authorization, `Bearer ${high}`);
    for (const scenario of ["missing", "expired", "lost", "offline"]) {
      mode = scenario;
      await start();
      if (scenario === "lost") {
        await page.getByRole("button", { name: "I can’t access this authenticator" }).click();
      }
      await page.getByText(scenario === "expired" ? /Recovery expired/ : /Contact your administrator/).waitFor();
      assert.equal(await page.locator("#resetPasswordForm").isVisible(), false);
      assert.equal(await page.locator("#recoveryMfaForm").isVisible(), false);
    }
    mode = "valid";
    await start();
    await page.locator("#recoveryMfaForm").waitFor({ state: "visible" });
    const count = calls.length;
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.evaluate(() => document.getElementById("recoveryMfaForm").dispatchEvent(new Event("submit", { cancelable: true })));
    assert.equal(calls.length, count, "discarded token cannot initiate verification");
    await page.goto("about:blank");
    await page.goto(`${origin}/auth/reset-password.html#access_token=${low}&type=recovery&project_ref=wrongproject`);
    await page.getByText(/invalid or has expired/).waitFor();
    assert.equal(calls.length, count);
  } finally {
    globalThis.fetch = originalFetch;
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

for (const project of ["eecvbssdvarfcykcfrny","cgiukdjwicykrmtkhudh"]) test(`system-approved ${project} recovery enrolls exact primary and backup before password`, async () => {
  const priorUrl=process.env.ECONOVARIA_SUPABASE_URL,priorKey=process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;
  process.env.ECONOVARIA_SUPABASE_URL=`https://${project}.supabase.co`;
  process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY="sb_publishable_disposable_recovery_fixture";
  const originalFetch=globalThis.fetch;
  const calls=[];
  let enrolled=0,verified=0;
  globalThis.fetch=async(url,options)=>{
    assert.ok(url.startsWith(`https://${project}.supabase.co/`));
    const body=JSON.parse(options.body||'{}');
    calls.push({url,body});
    if(url.endsWith('/auth/v1/verify')) return Response.json({access_token:low});
    assert.equal(body.grant,'g'.repeat(43));
    if(url.endsWith('/claim')) return Response.json({ok:true,primaryVerified:false,backupVerified:false});
    if(url.endsWith('/enroll')) {
      assert.equal(body.slot,enrolled===0?'primary':'backup');
      assert.equal(verified,enrolled);
      enrolled++;
      return Response.json({ok:true,factor:{handle:factor,qrCode:'data:image/svg+xml;base64,PHN2Zy8+',secret:'A'.repeat(32)}});
    }
    if(url.endsWith('/verify')) {
      assert.equal(body.factorHandle,factor);
      assert.equal(body.slot,verified===0?'primary':'backup');
      if(body.code!=='123456') return Response.json({error:{code:'mfa_verification_failed'}},{status:401});
      verified++;
      return Response.json({ok:true,accessToken:high});
    }
    assert.ok(url.endsWith('password-reset-api'));
    assert.equal(verified,2);
    assert.equal(body.password,'SyntheticPassword456!');
    return Response.json({ok:true,passwordReset:true,sessionsRevoked:true});
  };
  const server=createServer(async(req,res)=>{
    if(req.url.startsWith('/api/password-reset')) {
      let body='';for await(const chunk of req)body+=chunk;req.body=body;return proxy(req,res);
    }
    if(req.url==='/runtime-config.env.js')return res.end(`window.EconovariaRuntimeConfig={projectRef:"${project}",passwordResetApiUrl:"/api/password-reset"};`);
    if(req.url==='/frontend/src/core/runtime-config.js')return res.end('');
    try {res.end(await readFile(new URL(`../${req.url.split('?')[0].slice(1)}`,import.meta.url)));}
    catch {res.statusCode=404;res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  try {
    const page=await browser.newPage();
    await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    for(const suffix of ['',`&project_ref=${project}&project_ref=${project}`]) {
      await page.goto(`${origin}/auth/reset-password.html#recovery_grant=${'g'.repeat(43)}&token_hash=${'t'.repeat(32)}&type=recovery${suffix}`);
      await page.getByText('This approved recovery link is invalid.',{exact:true}).waitFor();
      assert.equal(calls.length,0,'missing or ambiguous target never consumes a token');
      assert.equal(await page.getByRole('button',{name:'Continue approved account recovery'}).isVisible(),false);
      assert.equal(new URL(page.url()).hash,'');
      await page.goto('about:blank');
    }
    await page.goto(`${origin}/auth/reset-password.html#recovery_grant=${'g'.repeat(43)}&token_hash=${'t'.repeat(32)}&type=recovery&project_ref=${project}`);
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(calls.length,0,'email scanners do not consume the link');
    await page.getByRole('button',{name:'Continue approved account recovery'}).click();
    for(let i=0;i<2;i++) {
      await page.locator('#systemRecoveryForm').waitFor({state:'visible'});
      await page.locator('#systemRecoveryForm [name="code"]').fill('123456');
      await page.getByRole('button',{name:'Verify replacement authenticator'}).click();
      if(i===0)await page.getByText(/separate backup factor/).waitFor();
    }
    await page.getByText('Both authenticators verified. Choose your new password.').waitFor();
    assert.equal(await page.locator('#systemRecoverySecret').textContent(),'');
    assert.equal(calls.filter(c=>c.url.endsWith('password-reset-api')).length,0);
    await page.locator('[name="password"]').fill('SyntheticPassword456!');
    await page.locator('[name="confirmPassword"]').fill('SyntheticPassword456!');
    await page.getByRole('button',{name:'Update Password'}).click();
    await page.getByText(/Password updated and existing administrator sessions revoked/).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal(verified,2);
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));globalThis.fetch=originalFetch;
    if(priorUrl===undefined)delete process.env.ECONOVARIA_SUPABASE_URL;else process.env.ECONOVARIA_SUPABASE_URL=priorUrl;
    if(priorKey===undefined)delete process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;else process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY=priorKey;
  }
});

test("clean staging confirmation stays in the browser until a deliberate same-origin POST", async (t) => {
  const origin = "https://econovaria-staging-clean-123abcdef-econovaria.vercel.app";
  const form = "/auth/security-review.html";
  const clean = "hyagywlfurjjscsfxhkr";
  const proof = "fixture".repeat(6);
  const fields = "type=signup&project_ref=" + clean + "&token_hash=" + proof;
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block" });
  const requests = [];
  const submissions = [];
  let wrongBinding = false;
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push(request.url());
    if (url.origin !== origin) return route.abort();
    if (["/auth/security-review.html", "/auth/security-review.js", "/auth/reset-password.css"].includes(url.pathname)) {
      return route.fulfill({ path: "." + url.pathname });
    }
    if (url.pathname + url.search === "/api/password-reset?operation=verify-auth" && request.method() === "POST") {
      submissions.push(request.postDataJSON());
      return route.fulfill({ json: { ok:true, verified:true, type:"signup", projectRef:wrongBinding ? project : clean } });
    }
    if (url.pathname === "/") return route.fulfill({ status: 200, body: "Admin" });
    return route.abort();
  });
  const button = page.locator("#continueReview");
  for (const suffix of ["?" + fields, "?type=signup#" + fields, "#" + fields + "&type=magiclink",
    "#" + fields.replace(clean, project), "#" + fields.replace("signup","recovery"), "#" + fields + "&extra=1"]) {
    await page.goto("about:blank");
    await page.goto(origin + form + suffix);
    assert.equal(await button.isVisible(), false);
    assert.equal(page.url(), origin + form);
  }
  await page.goto("about:blank");
  requests.length = 0;
  await page.goto(origin + form + "#" + fields);
  assert.equal(page.url(), origin + form);
  assert.equal(await button.isVisible(), true);
  assert.equal(submissions.length, 0);
  assert.equal((await page.content()).includes(proof), false);
  assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]), [0,0]);
  wrongBinding = true;
  await button.click();
  await page.waitForSelector("#continueReview", { state: "hidden", timeout: 3000 });
  assert.match(await page.locator("#reviewMessage").innerText(), /invalid|expired/i);
  assert.equal(page.url(), origin + form);
  wrongBinding = false;
  await page.goto("about:blank");
  await page.goto(origin + form + "#" + fields);
  await button.click();
  await page.waitForURL(origin + "/?mode=admin&reason=email-verified", { timeout: 3000 });
  assert.equal(submissions.length, 2);
  assert.ok(submissions.every(item => item.projectRef === clean && item.type === "signup" && item.tokenHash === proof));
  assert.ok(requests.every(url => !url.includes(proof) && new URL(url).origin === origin));
});

test("clean staging signup and resend buttons reach the web handler and revoke the one-time session", async (t) => {
  const host = "econovaria-staging-clean-abc123def-econovaria.vercel.app";
  const origin = "https://" + host;
  const ref = "hyagywlfurjjscsfxhkr";
  const db = "https://" + ref + ".supabase.co";
  const settings = {
    VERCEL_URL: host,
    ECONOVARIA_ENVIRONMENT: "staging",
    ECONOVARIA_PROJECT_REF: ref,
    ECONOVARIA_SUPABASE_URL: db,
    ECONOVARIA_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_review_fixture",
  };
  const prior = Object.keys(settings).map(key => [key, process.env[key]]);
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, settings);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const csp = JSON.parse(await readFile("vercel.json", "utf8")).headers
    .find(entry => entry.source === "/(.*)").headers.find(h => h.key === "Content-Security-Policy").value;
  for (const type of ["signup", "magiclink"]) {
    const tokenHash = "synthetic_token_for_" + type;
    const env = { SUPABASE_URL: db, ECONOVARIA_BROWSER_ORIGIN: origin,
      ECONOVARIA_AUTH_EMAIL_FROM: "security@example.test", RESEND_API_KEY: "fixture" };
    let mail;
    assert.equal(await sendStaffSignupVerificationEmail({
      email: "staff@example.test", displayName: "Test", verificationType: type, tokenHash,
      signupRequestId: "00000000-0000-4000-8000-000000000001", deliveryVersion: type === "signup" ? 1 : 2,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }, {
      environmentValue: key => env[key] ?? "",
      fetchImpl: async (_url, options) => {
        mail = JSON.parse(options.body);
        return new Response(null, { status: 200 });
      },
    }), true);
    const calls = [], requests = [], results = [];
    globalThis.fetch = async (url, options) => {
      calls.push([url, options]);
      if (url === db + "/auth/v1/verify") return Response.json({ access_token: low, refresh_token: "private" });
      if (url === db + "/auth/v1/logout?scope=local") return new Response(null, { status: 204 });
      throw new Error("unexpected provider call");
    };
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      requests.push(request.url());
      if (url.origin !== origin) return route.abort();
      if (["/auth/security-review.html", "/auth/security-review.js", "/auth/reset-password.css"].includes(url.pathname)) {
        return route.fulfill({ path: "." + url.pathname, headers: { "Content-Security-Policy": csp } });
      }
      if (url.pathname === "/api/password-reset" && request.method() === "POST") {
        const headers = {};
        let body;
        const response = { setHeader(key,value) { headers[key] = value; }, end(value) { body = value; } };
        await proxy({ method: request.method(), url: url.pathname + url.search,
          headers: { ...request.headers(), host: url.host }, body: request.postData() }, response);
        results.push(JSON.parse(body));
        return route.fulfill({ status: response.statusCode, headers, body });
      }
      if (url.pathname === "/") return route.fulfill({ body: "Admin" });
      return route.abort();
    });
    await page.setContent(mail.html);
    await page.locator("a.email-button").click();
    await page.waitForSelector("#continueReview", { timeout: 4000 });
    assert.equal(page.url(), origin + "/auth/security-review.html");
    assert.equal(await page.locator("#continueReview").textContent(), "Confirm Email Address");
    assert.equal(calls.length, 0);
    await page.locator("#continueReview").click();
    await page.waitForURL(origin + "/?mode=admin&reason=email-verified", { timeout: 4000 });
    assert.deepEqual(results, [{ ok: true, verified: true, projectRef: ref, type }]);
    assert.deepEqual(calls.map(([url]) => url), [db + "/auth/v1/verify", db + "/auth/v1/logout?scope=local"]);
    assert.deepEqual(JSON.parse(calls[0][1].body), { type, token_hash: tokenHash });
    assert.equal(calls[1][1].headers.Authorization, "Bearer " + low);
    assert.ok(requests.every(url => !url.includes(tokenHash) && new URL(url).origin === origin));
    await page.close();
  }
});
