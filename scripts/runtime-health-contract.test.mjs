import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const { checkRuntimeHealth, readConfiguration } = require("../api/_runtime-health.js").__test;

const productionEnvironment = Object.freeze({
  ECONOVARIA_ENVIRONMENT: "production",
  ECONOVARIA_PROJECT_REF: "cgiukdjwicykrmtkhudh",
  ECONOVARIA_SUPABASE_URL: "https://cgiukdjwicykrmtkhudh.supabase.co",
  ECONOVARIA_SOURCE_SHA: "a".repeat(40),
});

test("runtime health binds the exact environment, project ref, URL, and source SHA", () => {
  assert.deepEqual(readConfiguration(productionEnvironment), {
    environment: "production",
    projectRef: "cgiukdjwicykrmtkhudh",
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    sourceCommit: "a".repeat(40),
  });
  assert.throws(
    () => readConfiguration({
      ...productionEnvironment,
      ECONOVARIA_SUPABASE_URL: "https://eecvbssdvarfcykcfrny.supabase.co",
    }),
    /does not match the project ref/u,
  );
});

test("runtime health prefers the explicitly promoted source SHA", () => {
  const environment = {
    ...productionEnvironment,
    ECONOVARIA_SOURCE_SHA: "b".repeat(40),
    VERCEL_GIT_COMMIT_SHA: "c".repeat(40),
  };
  assert.equal(readConfiguration(environment).sourceCommit, "b".repeat(40));
});

test("runtime health requires both Staff and Player session boundaries", async () => {
  const requests = [];
  const result = await checkRuntimeHealth({
    environment: productionEnvironment,
    fetchImpl: async (url) => {
      requests.push(String(url));
      return new Response(JSON.stringify({ ok: true, status: "ready" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, "ready");
  assert.deepEqual(requests, [
    "https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/web-session-api/health",
    "https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/player-web-session-api/health",
  ]);
});

test("runtime health fails closed when either boundary is unavailable", async () => {
  const result = await checkRuntimeHealth({
    environment: productionEnvironment,
    fetchImpl: async (url) => new Response(
      JSON.stringify({ ok: !String(url).includes("player-web-session-api"), status: "ready" }),
      { status: String(url).includes("player-web-session-api") ? 503 : 200 },
    ),
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, "degraded");
});

test("login connectivity indicator consumes only the same-origin health route", async () => {
  const source = await readFile(
    new URL("../frontend/src/core/constants.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /runtimeConfig\.apiProxyUrl/u);
  assert.match(source, /window\.fetch\("\/api\/health"/u);
  assert.doesNotMatch(source, /functions\/v1\/.*health/u);
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /role="status" aria-atomic="true" data-runtime-health="unchecked"/u);
  assert.match(html, /data-connection-label>Connection not checked</u);
  assert.doesNotMatch(html, /SUPABASE CONNECTED|PLAYER TERMINAL CUTOVER/iu);
});

test("sign-in reports connection health only when the check supports it", async () => {
  const source = await readFile(new URL("../frontend/src/core/constants.js", import.meta.url), "utf8");
  for (const [state, label, response] of [
    ["gateway", "Connection not checked"],
    ["ready", "Connected", Response.json({ ok: true, status: "ready" })],
    ["degraded", "Service may be limited", Response.json({ ok: true, status: "ready" }, { status: 503 })],
    ["degraded", "Service may be limited", Response.json({ ok: false, status: "ready" })],
    ["degraded", "Service may be limited", Response.json({ ok: true, status: "degraded" })],
    ["degraded", "Service may be limited", new Response("invalid")],
    ["unavailable", "Connection check failed"]
  ]) {
    const requests = [];
    const message = {};
    const dot = { classList: { toggle(name, active) { dot[name] = active; } } };
    const indicator = {
      dataset: {},
      querySelector: selector => ({ ".status-dot": dot, "[data-connection-label]": message })[selector]
    };
    const document = {
      querySelector: selector => selector === ".panel-footer [data-runtime-health]" ? indicator : null,
      getElementById: () => null
    };
    const window = {
      document, location: { href: "https://example.test/" }, setTimeout, clearTimeout,
      EconovariaRuntimeConfig: { apiProxyUrl: state === "gateway" ? "https://example.test" : "" },
      async fetch(request) {
        requests.push(request);
        if (!response) throw new Error("Offline");
        return response;
      }
    };
    runInNewContext(source, { window, document, HTMLInputElement: class {}, Request, Headers, URL, AbortController });
    if (state === "gateway") {
      assert.equal(requests.length, 0);
    } else {
      assert.equal(message.textContent, "Checking connection…");
      assert.equal(dot.green, false);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].url, "https://example.test/api/health");
      assert.equal(requests[0].credentials, "same-origin");
      assert.equal(requests[0].cache, "no-store");
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(indicator.dataset.runtimeHealth, state);
    assert.equal(message.textContent, label);
    assert.equal(dot.green, state === "ready");
  }
});
