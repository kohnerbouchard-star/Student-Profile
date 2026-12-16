import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import { chromium, webkit } from "playwright";
const proxy = createRequire(import.meta.url)("../api/password-reset.js");
const project = "eecvbssdvarfcykcfrny";
const low = "header123.payload123.signature123", high = "header456.payload456.signature456";
const factor = `mfa1.${"a".repeat(16)}.${"b".repeat(80)}`;
const phone = { width: 320, height: 568 };
const shortDesktop = { width: 1024, height: 540 };

async function assertRecoveryFits(page) {
  const fits = await page.locator(".reset-card").evaluate(card => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width &&
      [...card.querySelectorAll("input, select, button, img, code, a")].every(control => {
        const box = control.getBoundingClientRect();
        if (!box.width) return true;
        return box.left >= 0 && box.right <= width + 1 &&
          (!control.matches("button, a") || box.height >= 44) &&
          (!control.matches("code") || control.scrollWidth <= control.clientWidth + 1);
      });
  });
  assert.ok(fits, "recovery controls and the complete setup key must fit without horizontal scrolling");
}

function launchRecoveryBrowser() {
  const useWebKit = process.env.ECONOVARIA_RECOVERY_BROWSER === "webkit";
  const browserType = useWebKit ? webkit : chromium;
  const executablePath = useWebKit
    ? process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH
    : process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  return browserType.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
}

test("disposable browser recovery: MFA, isolation, expiry, missing/lost factors and memory-only handoff", async () => {
  const originalFetch = globalThis.fetch;
  let mode = "valid", calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    assert.ok(url.startsWith(`https://${project}.supabase.co/`), "no cross-project fallback");
    const body = options.body ? JSON.parse(options.body) : {};
    if (url.endsWith("password-reset-api")) {
      return options.headers.Authorization === `Bearer ${high}`
        ? Response.json({ ok: true, passwordReset: true, sessionsRevoked: true })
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
    browser = await launchRecoveryBrowser();
    const page = await browser.newPage({ viewport: phone });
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
    await assertRecoveryFits(page);
    await page.keyboard.press("Shift+Tab");
    assert.ok(await page.locator("#recoveryMfaForm select").evaluate(select =>
      document.activeElement === select && getComputedStyle(select).outlineStyle !== "none"
    ), "the authenticator selector must show keyboard focus");
    await page.keyboard.press("Tab");
    assert.ok(await page.locator('#recoveryMfaForm [name="code"]').evaluate(input => input === document.activeElement));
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
    await start("x".repeat(20));
    await page.getByText("The password reset request was not accepted.", { exact: true }).waitFor();
    assert.equal(calls.length, 0, "a shaped but unsupported ref is denied by the same-origin proxy before upstream");
    assert.equal(await page.locator("#recoveryMfaForm").isVisible(), false);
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
      return Response.json({ok:true,factor:{handle:factor,qrCode:'data:image/svg+xml;base64,PHN2Zy8+',secret:'A'.repeat(enrolled===1?32:128)}});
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
    const path = req.url.split("?")[0];
    res.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/html");
    try {res.end(await readFile(new URL(`..${path}`,import.meta.url)));}
    catch {res.statusCode=404;res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await launchRecoveryBrowser();
    const page=await browser.newPage({ viewport: shortDesktop });
    await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    await page.setViewportSize(phone);
    await page.goto(`${origin}/auth/recovery-start.html?type=recovery&token_hash=${'t'.repeat(32)}&project_ref=${project}`);
    await page.locator("#continueRecovery").waitFor({ state: "visible" });
    await assertRecoveryFits(page);
    assert.equal(calls.length, 0, "viewing a recovery email must not consume the link");
    await page.setViewportSize(shortDesktop);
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
    await assertRecoveryFits(page);
    await page.getByRole('button',{name:'Continue approved account recovery'}).click();
    for(let i=0;i<2;i++) {
      await page.locator('#systemRecoveryForm').waitFor({state:'visible'});
      assert.equal(await page.locator("#resetMessage").textContent(), i === 0 ? "Email verified." : "Replacement authenticator verified.");
      assert.equal(await page.locator("#systemRecoverySecret").evaluate(node => node.textContent.length), i === 0 ? 32 : 128);
      for (const viewport of [phone, { width: 768, height: 1024 }, { width: 1366, height: 768 }, shortDesktop]) {
        await page.setViewportSize(viewport);
        await assertRecoveryFits(page);
        assert.ok(await page.locator('#systemRecoveryForm [name="code"]').evaluate(input => input === document.activeElement));
      }
      await page.locator('#systemRecoveryForm [name="code"]').fill('123456');
      await page.getByRole('button',{name:i===0?'Verify replacement authenticator':'Verify backup authenticator',exact:true}).click();
      if(i===0)await page.getByText(/backup authenticator you keep separately/).waitFor();
    }
    await page.getByText('Both authenticators verified. Choose your new password.').waitFor();
    assert.equal(await page.locator('#systemRecoverySecret').textContent(),'');
    assert.ok(await page.locator('#resetPasswordForm [name="password"]').evaluate(input => input === document.activeElement));
    assert.equal(calls.filter(c=>c.url.endsWith('password-reset-api')).length,0);
    await page.locator('[name="password"]').fill('SyntheticPassword456!');
    await page.locator('[name="confirmPassword"]').fill('SyntheticPassword456!');
    await page.getByRole('button',{name:'Update Password'}).click();
    await page.getByText(/Password updated and existing administrator sessions revoked/).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal(verified,2);
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));globalThis.fetch=originalFetch;
    if(priorUrl===undefined)delete process.env.ECONOVARIA_SUPABASE_URL;else process.env.ECONOVARIA_SUPABASE_URL=priorUrl;
    if(priorKey===undefined)delete process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;else process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY=priorKey;
  }
});

test("disposable browser direct recovery uses only the approved runtime project and Edge body", async () => {
  const localRef = "localdevelopment0000";
  const publishableKey = "sb_publishable_direct_recovery_fixture";
  const password = "SyntheticPassword123!";
  const providerMessage = "Synthetic provider diagnostics %";
  const acceptedCommands = [];
  const resetPath = "/functions/v1/password-reset-api";
  const staticPaths = new Set([
    "/auth/reset-password.html", "/auth/reset-password.js", "/auth/reset-password.css",
    "/frontend/src/core/runtime-config.js",
  ]);
  let mode = "unavailable";
  let origin;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, origin).pathname;
    if (path === "/runtime-config.env.js") {
      const config = { environment: "development", projectRef: localRef, supabaseUrl: origin, supabasePublishableKey: publishableKey };
      res.setHeader("Content-Type", "text/javascript");
      return res.end(`window.__ECONOVARIA_RUNTIME_CONFIG__=${JSON.stringify(config)};`);
    }
    if (path === resetPath && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      acceptedCommands.push({ body: JSON.parse(body), headers: req.headers });
      res.setHeader("Content-Type", "application/json");
      if (mode === "unavailable") {
        res.statusCode = 503;
        return res.end(JSON.stringify({ error: { message: providerMessage } }));
      }
      if (mode === "partial") return res.end(JSON.stringify({ ok: true, passwordReset: true }));
      return res.end(JSON.stringify({ ok: true, passwordReset: true, sessionsRevoked: true }));
    }
    if (staticPaths.has(path)) {
      res.setHeader("Content-Type", path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : "text/javascript");
      return res.end(await readFile(`.${path}`));
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await launchRecoveryBrowser();
    const page = await browser.newPage({ viewport: phone });
    const scriptErrors = [];
    const unexpectedRequests = [];
    page.on("pageerror", error => scriptErrors.push(error));
    await page.route("**/*", route => {
      const request = new URL(route.request().url());
      if (request.origin === origin && request.pathname !== "/api/password-reset") return route.continue();
      unexpectedRequests.push(request.href);
      return route.abort();
    });
    const load = async (fragment, query = "") => {
      await page.goto("about:blank");
      await page.goto(`${origin}/auth/reset-password.html${query}#${fragment}`);
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(new URL(page.url()).search, "");
    };
    const link = `access_token=${low}&type=recovery`;
    for (const [fragment, query] of [
      [`${link}&project_ref=${project}`, ""],
      [`${link}&project_ref=${localRef}`, `?project_ref=${localRef}`],
      [`${link}&error_description=${encodeURIComponent(providerMessage)}`, ""],
    ]) {
      await load(fragment, query);
      await page.getByText(/invalid or has expired/u).waitFor();
      assert.equal(await page.locator("#resetPasswordForm").isVisible(), false);
      assert.equal(acceptedCommands.length, 0);
      assert.equal(await page.getByText(providerMessage, { exact: false }).count(), 0);
    }
    for (const outcome of ["unavailable", "partial", "success"]) {
      mode = outcome;
      await load(`${link}&project_ref=${localRef}`);
      await page.locator('[name="password"]').fill(password);
      await page.locator('[name="confirmPassword"]').fill(password);
      await page.getByRole("button", { name: "Update Password" }).click();
      await page.getByText(outcome === "success" ? /Password updated and existing administrator sessions revoked/u
        : "We couldn’t confirm the password update. Contact your administrator before trying again.").waitFor();
      assert.equal(await page.locator("#resetPasswordForm").isVisible(), false);
      assert.equal(await page.getByText(providerMessage, { exact: false }).count(), 0);
    }
    assert.equal(acceptedCommands.length, 3);
    for (const command of acceptedCommands) {
      assert.deepEqual(command.body, { password });
      assert.equal(command.headers.authorization, `Bearer ${low}`);
      assert.equal(command.headers.apikey, publishableKey);
    }
    assert.deepEqual(unexpectedRequests, []);
    assert.deepEqual(scriptErrors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
