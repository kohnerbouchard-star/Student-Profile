// Task 05 metadata smoke for a protected run with a disposable staging Player session.
// The controller must attest both served Edge artifacts separately.
import { Buffer } from "node:buffer";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const target = "hyagywlfurjjscsfxhkr";
const candidate = "47aabff5805c3dfb5a9a1a9bc3ef0750015dcbaa";
const maxResponseBytes = 96 * 1024;
const route = "/players/me/businesses/:businessKey/manufacturing/jobs";
const expectedOperations = new Map([
  ["businessManufacturingJobs", { method: "GET", pathTemplate: route }],
  ["businessManufacturingStart", { method: "POST", pathTemplate: route }],
  ["businessManufacturingCancel", { method: "POST", pathTemplate: route + "/:jobKey/cancel" }],
  ["messageRead", { method: "POST", pathTemplate: "/players/me/messages/threads/:threadId/read" }],
  ["messageFriends", { method: "POST", pathTemplate: "/players/me/messages/friends" }],
]);

function requireCondition(condition, code) {
  if (!condition) throw new Error(code);
}

export function requireCleanStagingAnonJwt(token) {
  let valid = false;
  if (typeof token === "string" && token.length <= 8192 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(token)) {
    try {
      const [encodedHeader, encodedClaims] = token.split(".");
      const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8"));
      const claims = JSON.parse(Buffer.from(encodedClaims, "base64url").toString("utf8"));
      valid = header?.alg === "HS256" && claims?.ref === target && claims.role === "anon"
        && Number.isSafeInteger(claims.exp) && claims.exp > Date.now() / 1000;
    } catch {
      // The gateway authenticates the signature. Input checks constrain its project and role.
    }
  }
  requireCondition(valid, "TASK05_CAPABILITIES_STAGING_ANON_JWT_INVALID");
}

async function jsonBody(response) {
  const reader = response.body?.getReader();
  requireCondition(reader, "TASK05_CAPABILITIES_RESPONSE_MISSING");
  const decoder = new TextDecoder();
  let bytes = 0;
  let value = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(value + decoder.decode());
      bytes += chunk.value.byteLength;
      if (bytes > maxResponseBytes) {
        void reader.cancel().catch(() => {});
        throw new Error();
      }
      value += decoder.decode(chunk.value, {stream: true});
    }
  } catch {
    throw new Error("TASK05_CAPABILITIES_RESPONSE_INVALID");
  } finally {
    reader.releaseLock();
  }
}

function checkManifest(body, service) {
  requireCondition(body?.ok === true && body.schemaVersion === 1 && body.manifestVersion === "2026-08-31.2"
    && body.service === "classroom-api" && body.servingService === service,
  "TASK05_CAPABILITIES_SERVING_IDENTITY_INVALID");
  requireCondition(Array.isArray(body.endpoints) && body.endpoints.every(endpoint =>
    typeof endpoint?.key === "string" && Array.isArray(endpoint.operations)),
  "TASK05_CAPABILITIES_ENDPOINTS_INVALID");
  const actual = new Map(body.endpoints.map(endpoint => [endpoint.key, endpoint.operations]));
  requireCondition(actual.size === body.endpoints.length && !actual.has("businessProduction")
    && [...expectedOperations].every(([key, operation]) => isDeepStrictEqual(actual.get(key), [operation]))
    && !body.endpoints.some(endpoint => endpoint.operations.some(operation =>
      ["/players/me/business/production-runs", "/players/me/messages/read"].includes(operation?.pathTemplate))),
  "TASK05_CAPABILITIES_OPERATION_MISMATCH");
  const actions = body.capabilities?.actions;
  requireCondition(actions?.businessProduction === true
    && ["bankingExport", "chartRange", "marketSearch"].every(action => actions[action] === false),
  "TASK05_CAPABILITIES_ACTION_MISMATCH");
  const { servingService, ...shared } = body;
  return shared;
}

export async function runTask05PlayerCapabilities({ environment = process.env, fetchImpl = fetch } = {}) {
  const publishableKey = environment.SUPABASE_PUBLISHABLE_KEY ?? "";
  const sessionToken = environment.TASK05_SYNTHETIC_PLAYER_SESSION ?? "";
  const classroomGatewayAnonJwt = environment.TASK05_CLASSROOM_GATEWAY_ANON_JWT;
  requireCondition(environment.TASK05_PROTECTED_STAGE_READ === target
    && /^sb_publishable_[A-Za-z0-9_-]{8,128}$/u.test(publishableKey)
    && /^[A-Za-z0-9_-]{32,128}$/u.test(sessionToken), "TASK05_CAPABILITIES_STAGING_INPUTS_REQUIRED");
  requireCleanStagingAnonJwt(classroomGatewayAnonJwt);

  async function read(service, headers) {
    const url = `https://${target}.supabase.co/functions/v1/${service}/players/me/capabilities`;
    return await fetchImpl(url, {
      method: "GET", redirect: "error",
      headers: { apikey: publishableKey,
        ...(service === "classroom-api" ? { authorization: `Bearer ${classroomGatewayAnonJwt}` } : {}),
        ...headers },
      signal: AbortSignal.timeout(10000),
    });
  }

  const manifests = [];
  for (const service of ["player-api", "classroom-api"]) {
    const response = await read(service, { "x-player-session-token": sessionToken });
    requireCondition(response.status === 200 && response.headers.get("cache-control") === "private, no-store",
      "TASK05_CAPABILITIES_NOT_PRIVATE_SUCCESS");
    manifests.push(checkManifest(await jsonBody(response), service));
  }
  requireCondition(isDeepStrictEqual(manifests[0], manifests[1]), "TASK05_CAPABILITIES_ROOT_DIVERGENCE");
  for (const service of ["player-api", "classroom-api"]) {
    const denied = await read(service, {});
    requireCondition(denied.status === 401 && (await jsonBody(denied))?.error?.code === "missing_player_session",
      "TASK05_CAPABILITIES_MISSING_SESSION_ACCEPTED");
  }
  return {
    case: "task05-staging-player-capabilities", sourceCandidate: candidate, stagingTarget: target,
    servingRoots: ["player-api", "classroom-api"], equivalentManifests: true, reviewedOperations: expectedOperations.size,
    localActionsRemainDisabled: true, missingSessionDenied: true,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await runTask05PlayerCapabilities()));
  } catch (error) {
    const code = /^TASK05_CAPABILITIES_[A-Z_]+$/u.test(error?.message) ? error.message : "TASK05_CAPABILITIES_STAGE_FAILED";
    console.error(JSON.stringify({ status: "FAIL", code }));
    process.exitCode = 1;
  }
}
