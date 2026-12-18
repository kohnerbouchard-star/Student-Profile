import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ADMIN_BFF_AUTH_HEADERS,
  ADMIN_BFF_LOCAL_SIGNING_MATERIAL,
  authorizeAdminBffRequest,
  buildAdminBffSignaturePayload,
} from "../backend/src/security/adminBffRequestAuth.ts";
import { expectedDeploymentEnvironment } from "../backend/src/security/adminBffTargetPolicy.ts";

const TOKEN = "header123456.payload123456.signature123456";
const NOW = new Date("2026-07-29T22:00:00Z");
const TIMESTAMP_SECONDS = Math.floor(NOW.getTime() / 1000);
const NONCE = "123e4567-e89b-42d3-a456-426614174000";
const BODY = Buffer.from(JSON.stringify({ email: "a@b.co", password: "test" }));
const SIGNING_KEY_CONTEXT = "econovaria-admin-bff-signing-key-v1";
const PRODUCTION = "https://cgiukdjwicykrmtkhudh.supabase.co";
const LEGACY_PREVIEW = "https://eecvbssdvarfcykcfrny.supabase.co";
const CLEAN_PREVIEW = "https://hyagywlfurjjscsfxhkr.supabase.co";
const RELEASE_CONFIGURATION = JSON.parse(readFileSync(
  new URL("../config/release/environments.json", import.meta.url), "utf8",
));

async function signedRequest({
  local = false,
  invalidSignature = false,
  strippedRuntimePath = false,
  tamperedIdempotencyKey = false,
  hostedOrigin = PRODUCTION,
  runtimeOrigin = hostedOrigin,
  oidcToken = TOKEN,
  nonce = NONCE,
} = {}) {
  const url = local
    ? strippedRuntimePath
      ? "http://kong:8000/web-session-api/login"
      : "http://127.0.0.1:54321/functions/v1/web-session-api/login"
    : `${runtimeOrigin}${strippedRuntimePath ? "" : "/functions/v1"}/web-session-api/login`;
  const origin = local
    ? "http://127.0.0.1:4173"
    : "https://econovaria.vercel.app";
  const headers = new Headers({
    "content-type": "application/json",
    origin,
    [ADMIN_BFF_AUTH_HEADERS.timestamp]: String(TIMESTAMP_SECONDS),
    [ADMIN_BFF_AUTH_HEADERS.nonce]: nonce,
    [ADMIN_BFF_AUTH_HEADERS.clientIp]: "203.0.113.25",
    "idempotency-key": "admin-command-001",
  });
  if (local) headers.set(ADMIN_BFF_AUTH_HEADERS.mode, "local");
  else headers.set("authorization", `Bearer ${oidcToken}`);

  const signatureUrl = local
    ? "http://kong:8000/functions/v1/web-session-api/login"
    : `${hostedOrigin}/functions/v1/web-session-api/login`;
  const canonicalPayload = await buildAdminBffSignaturePayload({
    timestampSeconds: TIMESTAMP_SECONDS,
    nonce,
    method: "POST",
    targetUrl: signatureUrl,
    browserOrigin: origin,
    clientIp: "203.0.113.25",
    headers,
    bodyBytes: BODY,
  });
  const signingMaterial = local ? ADMIN_BFF_LOCAL_SIGNING_MATERIAL : oidcToken;
  const signingKey = createHmac("sha256", Buffer.from(signingMaterial, "utf8"))
    .update(SIGNING_KEY_CONTEXT, "utf8")
    .digest();
  const signature = createHmac("sha256", signingKey)
    .update(canonicalPayload, "utf8")
    .digest("base64url");
  headers.set(
    ADMIN_BFF_AUTH_HEADERS.signature,
    `v1=${invalidSignature ? "A".repeat(43) : signature}`,
  );
  if (tamperedIdempotencyKey) {
    headers.set("idempotency-key", "admin-command-tampered");
  }
  headers.set("x-real-ip", "198.51.100.99");
  headers.set("x-forwarded-for", "198.51.100.1");
  return new Request(url, { method: "POST", headers, body: BODY });
}

test("clean staging accepts only an exact provider project root as its BFF target", () => {
  assert.equal(expectedDeploymentEnvironment(PRODUCTION), "production");
  assert.equal(expectedDeploymentEnvironment(LEGACY_PREVIEW), "preview");
  assert.equal(expectedDeploymentEnvironment(`${CLEAN_PREVIEW}/`), "clean-staging-preview");
  for (const origin of [
    CLEAN_PREVIEW.replace("https:", "http:"),
    `${CLEAN_PREVIEW}.example.com`,
    `${CLEAN_PREVIEW}:8443`,
    `${CLEAN_PREVIEW}/functions/v1`,
    `${CLEAN_PREVIEW}/?anything=true`,
    `${CLEAN_PREVIEW}/#fragment`,
    CLEAN_PREVIEW.replace("https://", "https://other@"),
  ]) assert.equal(expectedDeploymentEnvironment(origin), null);
});

test("real OIDC verification binds canonical clean staging and Preview to their exact project", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const issuer = "https://oidc.vercel.com/econovaria";
  const audience = "https://vercel.com/econovaria";
  const kid = "offline-task05-key";
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `${issuer}/.well-known/jwks`);
    assert.equal(options.redirect, "error");
    return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }] });
  });
  const projects = {
    production: { origin: PRODUCTION, name: "econovaria", id: "prj_xdyYj6NclqUD8XwTrXX6ueXJseV9", environment: "production" },
    preview: { origin: LEGACY_PREVIEW, name: "econovaria", id: "prj_xdyYj6NclqUD8XwTrXX6ueXJseV9", environment: "preview" },
    "clean-staging-preview": { origin: CLEAN_PREVIEW, name: "econovaria-staging-clean", id: "prj_QPRd2543XxG322QQPc0ldpZ4egNY", environment: "preview" },
  };
  const canonicalStaging = {
    ...projects["clean-staging-preview"],
    origin: RELEASE_CONFIGURATION.environments.staging.supabase.url,
    id: RELEASE_CONFIGURATION.environments.staging.vercel.projectId,
    environment: RELEASE_CONFIGURATION.environments.staging.vercel.target,
  };
  function tokenFor(project, overrides = {}) {
    const header = Buffer.from(JSON.stringify({ typ: "JWT", alg: "RS256", kid })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({
      iss: issuer, aud: audience,
      sub: `owner:econovaria:project:${project.name}:environment:${project.environment}`,
      owner_id: "team_PRsNkw4DHrGsUHl6ikKw2XyJ", project_id: project.id, environment: project.environment,
      iat: TIMESTAMP_SECONDS - 10, nbf: TIMESTAMP_SECONDS - 10, exp: TIMESTAMP_SECONDS + 100,
      ...overrides,
    })).toString("base64url");
    const message = `${header}.${payload}`;
    return `${message}.${sign("RSA-SHA256", Buffer.from(message), privateKey).toString("base64url")}`;
  }
  const claimed = new Set();
  let nonceSequence = 0;
  const nextNonce = () => `123e4567-e89b-42d3-a456-${String(++nonceSequence).padStart(12, "0")}`;
  async function invoke(target, token, { nonce = nextNonce(), ...requestOptions } = {}) {
    return authorizeAdminBffRequest(await signedRequest({
      hostedOrigin: target.origin,
      runtimeOrigin: "https://edge-runtime.supabase.com",
      strippedRuntimePath: true,
      oidcToken: token,
      nonce,
      ...requestOptions,
    }), {
      supabaseUrl: target.origin,
      dependencies: {
        now: () => NOW,
        claimNonce: async ({ runnerName, nonceHash }) => {
          assert.equal(runnerName, "admin-bff-vercel");
          if (claimed.has(nonceHash)) return false;
          claimed.add(nonceHash);
          return true;
        },
      },
    });
  }

  await t.test("accepts the actual canonical staging deployment configuration", async () => {
    assert.equal(canonicalStaging.environment, "production");
    const result = await invoke(canonicalStaging, tokenFor(canonicalStaging));
    assert.equal(result.ok, true, "The canonical staging Vercel target must authenticate to its configured Supabase project.");
    assert.equal(result.deploymentEnvironment, "clean-staging-preview");
  });

  await t.test("preserves clean Preview and rejects every cross-project target", async () => {
    const before = claimed.size;
    const tokenProjects = { ...projects, "clean-staging-canonical": canonicalStaging };
    for (const [targetName, target] of Object.entries(projects)) {
      for (const [tokenName, tokenProject] of Object.entries(tokenProjects)) {
        const result = await invoke(target, tokenFor(tokenProject));
        const expected = targetName === tokenName ||
          (targetName === "clean-staging-preview" && tokenName === "clean-staging-canonical");
        assert.equal(result.ok, expected, `${tokenName} token for ${targetName}`);
        if (result.ok) assert.equal(result.deploymentEnvironment, targetName);
        else assert.equal(result.response.status, 401);
      }
    }
    assert.equal(claimed.size - before, 4);
  });

  await t.test("rejects mismatched signed claims in both clean staging deployment modes", async () => {
    const before = claimed.size;
    for (const clean of [projects["clean-staging-preview"], canonicalStaging]) {
      const otherEnvironment = clean.environment === "production" ? "preview" : "production";
      for (const overrides of [
        { iss: "https://oidc.vercel.com" },
        { aud: "https://vercel.com/other" },
        { owner_id: "team_other" },
        { project_id: projects.preview.id },
        { sub: `owner:econovaria:project:econovaria:environment:${clean.environment}` },
        { environment: otherEnvironment },
        { sub: `owner:econovaria:project:${clean.name}:environment:${otherEnvironment}` },
        { environment: "development", sub: `owner:econovaria:project:${clean.name}:environment:development` },
        { environment: null },
        { exp: TIMESTAMP_SECONDS - 31 },
        { nbf: TIMESTAMP_SECONDS + 31 },
        { iat: TIMESTAMP_SECONDS + 61 },
      ]) {
        const result = await invoke(clean, tokenFor(clean, overrides));
        assert.equal(result.ok, false, `${clean.environment}: ${JSON.stringify(overrides)}`);
        assert.equal(result.response.status, 401);
      }
    }
    assert.equal(claimed.size, before, "Untrusted claims must not consume a replay nonce.");
  });

  await t.test("requires real RSA and request signatures for the canonical staging target", async () => {
    const before = claimed.size;
    const token = tokenFor(canonicalStaging);
    const parts = token.split(".");
    const signature = Buffer.from(parts[2], "base64url");
    signature[0] ^= 1;
    const invalidToken = `${parts[0]}.${parts[1]}.${signature.toString("base64url")}`;
    for (const [candidateToken, requestOptions] of [
      [invalidToken, {}],
      [token, { invalidSignature: true }],
      [token, { tamperedIdempotencyKey: true }],
      [token, { hostedOrigin: PRODUCTION }],
    ]) {
      const result = await invoke(canonicalStaging, candidateToken, requestOptions);
      assert.equal(result.ok, false);
      assert.equal(result.response.status, 401);
    }
    assert.equal(claimed.size, before);
  });

  await t.test("keeps the stored nonce namespace and rejects cross-mode replay", async () => {
    const cleanPreview = projects["clean-staging-preview"];
    const nonce = nextNonce();
    const first = await invoke(cleanPreview, tokenFor(cleanPreview), { nonce });
    assert.equal(first.ok, true);
    assert.ok(claimed.has(createHash("sha256")
      .update(`admin-bff:clean-staging-preview:${nonce}`).digest("hex")));
    for (const clean of [cleanPreview, canonicalStaging]) {
      const replay = await invoke(clean, tokenFor(clean), { nonce });
      assert.equal(replay.ok, false);
      assert.equal(replay.response.status, 409);
    }
    const canonicalNonce = nextNonce();
    const canonicalFirst = await invoke(canonicalStaging, tokenFor(canonicalStaging), { nonce: canonicalNonce });
    assert.equal(canonicalFirst.ok, true);
    const canonicalReplay = await invoke(canonicalStaging, tokenFor(canonicalStaging), { nonce: canonicalNonce });
    assert.equal(canonicalReplay.ok, false);
    assert.equal(canonicalReplay.response.status, 409);
  });
  assert.equal(mock.mock.callCount(), 1);
});

test("accepts an exact hosted Vercel request and rewrites trusted IP", async () => {
  let nonceClaim = null;
  const result = await authorizeAdminBffRequest(await signedRequest(), {
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    dependencies: {
      now: () => NOW,
      verifyOidc: async (_token, expectedEnvironment) =>
        expectedEnvironment === "production",
      claimNonce: async (claim) => {
        nonceClaim = claim;
        return true;
      },
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.request.headers.get("x-real-ip"), "203.0.113.25");
  assert.equal(result.request.headers.has("authorization"), false);
  assert.equal(result.request.headers.has("x-forwarded-for"), false);
  assert.equal(result.request.headers.get("idempotency-key"), "admin-command-001");
  assert.equal(result.request.headers.has("x-idempotency-key"), false);
  assert.equal(result.request.headers.has(ADMIN_BFF_AUTH_HEADERS.signature), false);
  assert.equal(nonceClaim.runnerName, "admin-bff-vercel");
});

test("rejects a request missing the signed BFF envelope as malformed", async () => {
  let claimed = false;
  const result = await authorizeAdminBffRequest(new Request(
    "https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/web-session-api/login",
    {
      method: "POST",
      headers: {
        origin: "https://econovaria.vercel.app",
        "content-type": "application/json",
      },
      body: BODY,
    },
  ), {
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    dependencies: {
      now: () => NOW,
      verifyOidc: async () => true,
      claimNonce: async () => {
        claimed = true;
        return true;
      },
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.response.status, 400);
  assert.equal(claimed, false);
});

test("rejects a modified request before claiming its nonce", async () => {
  let claimed = false;
  const result = await authorizeAdminBffRequest(
    await signedRequest({ invalidSignature: true }),
    {
      supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
      dependencies: {
        now: () => NOW,
        verifyOidc: async () => true,
        claimNonce: async () => {
          claimed = true;
          return true;
        },
      },
    },
  );

  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
  assert.equal(claimed, false);
});

test("rejects a canonical Idempotency-Key changed after signing", async () => {
  let claimed = false;
  const result = await authorizeAdminBffRequest(
    await signedRequest({ tamperedIdempotencyKey: true }),
    {
      supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
      dependencies: {
        now: () => NOW,
        verifyOidc: async () => true,
        claimNonce: async () => {
          claimed = true;
          return true;
        },
      },
    },
  );

  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
  assert.equal(claimed, false);
});

test("denies a replay after signature verification", async () => {
  const result = await authorizeAdminBffRequest(await signedRequest(), {
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    dependencies: {
      now: () => NOW,
      verifyOidc: async () => true,
      claimNonce: async () => false,
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.response.status, 409);
});

test("rejects a stale signed request", async () => {
  const result = await authorizeAdminBffRequest(await signedRequest(), {
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    dependencies: {
      now: () => new Date(NOW.getTime() + 121_000),
      verifyOidc: async () => true,
      claimNonce: async () => true,
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.response.status, 401);
});

test("accepts runtime-stripped hosted and local paths using one canonical target", async () => {
  const hosted = await authorizeAdminBffRequest(await signedRequest({
    strippedRuntimePath: true,
  }), {
    supabaseUrl: "https://cgiukdjwicykrmtkhudh.supabase.co",
    dependencies: {
      now: () => NOW,
      verifyOidc: async () => true,
      claimNonce: async () => true,
    },
  });
  const local = await authorizeAdminBffRequest(await signedRequest({
    local: true,
    strippedRuntimePath: true,
  }), {
    supabaseUrl: "http://kong:8000",
    dependencies: {
      now: () => NOW,
      claimNonce: async () => true,
    },
  });

  assert.equal(hosted.ok, true);
  assert.equal(local.ok, true);
});

test("accepts local mode only at the loopback boundary", async () => {
  const result = await authorizeAdminBffRequest(await signedRequest({ local: true }), {
    supabaseUrl: "http://kong:8000",
    dependencies: {
      now: () => NOW,
      claimNonce: async () => true,
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.deploymentEnvironment, "local");
});
