import assert from "node:assert/strict";
import {
  INTERNAL_RUNNER_NONCE_HEADER,
  INTERNAL_RUNNER_SIGNATURE_HEADER,
  INTERNAL_RUNNER_TIMESTAMP_HEADER,
} from "../../../src/security/internalRunnerAuth.ts";

const STAGE = "hyagywlfurjjscsfxhkr";
const PROD = "cgiukdjwicykrmtkhudh";
const FUNCTION_ID = "c5ed814d-3541-47b3-bff6-7dbf31eea8f9";
const PROJECT_URL = `https://${STAGE}.supabase.co`;
const RUNTIME_URL = "https://edge-runtime.supabase.com/business-operations-worker";
const DUMMY_NONCE = "00000000-0000-4000-8000-000000000089";
const DUMMY_SIGNATURE = `v1=${"A".repeat(43)}`;
const KEY = "sb_publishable_diagnostics_fixture";
const ENV = {
  DENO_DEPLOYMENT_ID: `${STAGE}_${FUNCTION_ID}_15`,
  SUPABASE_URL: PROJECT_URL,
  SUPABASE_PUBLISHABLE_KEY: KEY,
  SUPABASE_SECRET_KEY: "sb_secret_diagnostics_fixture",
  STOCK_MARKET_RUNNER_SECRET: "synthetic-diagnostics-fixture-secret",
};

type Handler = (request: Request) => Response | Promise<Response>;

Deno.test("Business signature diagnostics observe only the exact clean-staging deployment", async () => {
  const previous = Object.keys(ENV).map((key) => [key, Deno.env.get(key)] as const);
  const originalServe = Deno.serve;
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const logs: string[] = [];
  let handler: Handler | undefined;

  try {
    for (const [key, value] of Object.entries(ENV)) Deno.env.set(key, value);
    Deno.serve = ((registered: Handler) => {
      handler = registered;
      return {};
    }) as typeof Deno.serve;
    globalThis.fetch = () => {
      throw new Error("Rejected diagnostics attempted outbound transport");
    };
    console.warn = (message) => logs.push(String(message));
    await import("./index.ts");
    assert(handler);

    async function rejected(
      path: string,
      headers: Record<string, string> = {},
      body?: string,
    ) {
      const response = await handler!(new Request(path, {
        method: "POST",
        headers: { apikey: KEY, ...headers },
        body,
      }));
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: {
          code: "invalid_internal_runner_signature",
          message: "Internal runner signature is missing or invalid.",
          retryable: false,
        },
      });
    }

    const signedShape = {
      [INTERNAL_RUNNER_TIMESTAMP_HEADER]: String(Math.floor(Date.now() / 1000)),
      [INTERNAL_RUNNER_NONCE_HEADER]: DUMMY_NONCE,
      [INTERNAL_RUNNER_SIGNATURE_HEADER]: DUMMY_SIGNATURE,
    };
    const privateQuery = "private-diagnostics-query";
    const privateBody = "private-diagnostics-body";
    // Do not infer staging from the public origin or SUPABASE_URL alone.
    for (const deployment of [`${PROD}_${FUNCTION_ID}_15`, `${STAGE}_different-function_15`, ""]) {
      if (deployment) Deno.env.set("DENO_DEPLOYMENT_ID", deployment);
      else Deno.env.delete("DENO_DEPLOYMENT_ID");
      await rejected(`${RUNTIME_URL}?probe=${privateQuery}`);
      await rejected(RUNTIME_URL);
      await rejected(RUNTIME_URL, signedShape);
    }
    assert.deepEqual(logs, []);

    Deno.env.set("DENO_DEPLOYMENT_ID", ENV.DENO_DEPLOYMENT_ID);
    await rejected(`${RUNTIME_URL}?probe=${privateQuery}`);
    await rejected(new URL("/", RUNTIME_URL).href);
    await rejected(RUNTIME_URL, { [INTERNAL_RUNNER_SIGNATURE_HEADER]: "malformed-signature-fixture" });
    await rejected(RUNTIME_URL, signedShape, privateBody);
    Deno.env.set("SUPABASE_URL", `https://${PROD}.supabase.co`);
    await rejected(RUNTIME_URL, signedShape);

    const base = {
      event: "business_worker_signature_diagnostic",
      origin: "managed_https",
      path: "short",
      configuredProject: "stage_public",
      hasQuery: false,
      hasFragment: false,
      canonicalTargetMatches: true,
    };
    assert.deepEqual(logs.map((row) => JSON.parse(row)), [
      { ...base, gate: "canonical_url", hasQuery: true, canonicalTargetMatches: false },
      { ...base, gate: "canonical_url", path: "root", canonicalTargetMatches: false },
      {
        ...base,
        gate: "header_shape",
        headers: {
          timestampPresent: false,
          timestampValid: false,
          noncePresent: false,
          nonceValid: false,
          signaturePresent: true,
          signatureValid: false,
        },
      },
      { ...base, gate: "hmac_mismatch", bodyIsEmpty: false },
      { ...base, gate: "hmac_mismatch", configuredProject: "other_project", canonicalTargetMatches: false, bodyIsEmpty: true },
    ]);
    const joined = logs.join("\n");
    for (const value of [STAGE, PROD, FUNCTION_ID, PROJECT_URL, RUNTIME_URL, DUMMY_NONCE,
      DUMMY_SIGNATURE, KEY, privateQuery, privateBody, "malformed-signature-fixture",
      ENV.SUPABASE_SECRET_KEY, ENV.STOCK_MARKET_RUNNER_SECRET]) assert(!joined.includes(value));
  } finally {
    globalThis.fetch = originalFetch;
    Deno.serve = originalServe;
    console.warn = originalWarn;
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
