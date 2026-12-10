import assert from "node:assert/strict";
import { readEdgeRuntimeSource as readFile } from "./helpers/edge-runtime-source.mjs";
import test from "node:test";
import "./login-card-auth-ui-contract.test.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("web-session BFF owns Staff MFA and exact Admin service authority", async () => {
  const [source, authSource, staffLoginSource] = await Promise.all([
    read("backend/supabase/functions/web-session-api/index.ts"),
    Promise.all([
      read("backend/src/security/adminBffRequestAuth.ts"),
      read("backend/src/security/adminBffOidcVerification.ts"),
      read("backend/src/security/adminBffTargetPolicy.ts"),
      read("backend/src/security/adminBffCrypto.ts"),
    ]).then((sources) => sources.join("\n")),
    read("backend/src/domains/auth/api/staffLoginHttpHandler.ts"),
  ]);

  assert.match(source, /route === "\/mfa" \|\| route\.startsWith\("\/mfa\/"\)/);
  assert.match(source, /\/functions\/v1\/staff-mfa-api/);
  assert.match(source, /constantTimeTextEqual\(suppliedCsrf, current\.payload\.csrfToken\)/);
  assert.match(source, /authorizeAdminBffRequest\(incomingRequest/);
  assert.match(source, /claim_internal_runner_nonce_v2/);
  assert.match(source, /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(source, /if \(!serviceRoleKey\) return serviceUnavailable\(incomingRequest\)/);
  assert.match(
    source,
    /const adminServiceClient = createServiceRoleClient\(\s*env\.value\.supabaseUrl,\s*serviceRoleKey,/,
  );
  assert.match(source, /"econovaria-admin-bff-service-role-v1"/);
  assert.ok(
    source.indexOf("const adminServiceClient = createServiceRoleClient(") <
      source.indexOf("claim_internal_runner_nonce_v2"),
    "Admin service access must bind the built-in service-role key before the nonce claim.",
  );
  assert.match(source, /handleLogin\(request, key, adminServiceClient\)/);
  assert.match(source, /createServiceClient: \(\) => adminServiceClient/);
  assert.doesNotMatch(source, /^\s*createServiceClient,\s*$/m);
  assert.match(source, /handleStatus\(request, key, adminServiceClient\)/);
  assert.match(
    source,
    /handleMfa\([\s\S]*?env\.value\.supabaseAnonKey,[\s\S]*?adminServiceClient,/,
  );
  assert.match(
    source,
    /loadStaffBootstrap\([\s\S]*?adminServiceClient[\s\S]*?createServiceClient: \(\) => adminServiceClient/,
  );
  assert.equal(
    source.match(
      /loadStaffBootstrap\(\s*[^,]+,\s*adminServiceClient,\s*\)/g,
    )?.length,
    3,
    "Login, status and MFA verification must all bootstrap through the exact Admin client.",
  );
  assert.equal(
    source.match(/createServiceClient: \(\) => adminServiceClient/g)?.length,
    2,
    "Login and bootstrap must both use the exact Admin client factory.",
  );
  assert.match(source, /createAuthClient,[\s\S]*?createServiceClient: \(\) => adminServiceClient/);
  assert.match(
    staffLoginSource,
    /const serviceClient = dependencies\.createServiceClient\(envResult\.value\)/,
  );
  assert.match(staffLoginSource, /enforceVolumetric\([\s\S]*?\}, serviceClient\)/);
  assert.match(staffLoginSource, /checkThrottle\(serviceClient, buckets\)/);
  assert.match(staffLoginSource, /recordFailure\(serviceClient, buckets\)/);
  assert.match(staffLoginSource, /recordSuccess\(serviceClient, buckets\)/);
  assert.match(staffLoginSource, /const initialStaffResult = await serviceClient/);
  assert.match(staffLoginSource, /await serviceClient\.rpc<ActivatedStaffRow\[\]>/);
  assert.match(staffLoginSource, /serviceClient\.auth\.admin\.updateUserById/);
  assert.match(source, /const INTERNAL_TRUSTED_IP_HEADER = "x-real-ip" as const/);
  assert.match(source, /readTrustedClientIp\(request, INTERNAL_TRUSTED_IP_HEADER\)/);
  assert.match(source, /\[clientIp\.header\]: clientIp\.address/);
  assert.doesNotMatch(source, /readPlayerRateLimitConfig\(\)\.trustedIpHeader/);
  assert.match(authSource, /payload\.owner_id === VERCEL_OWNER_ID/);
  assert.match(authSource, /const project = cleanStaging \? VERCEL_CLEAN_STAGING_PROJECT : VERCEL_PROJECT/);
  assert.match(authSource, /id: "prj_xdyYj6NclqUD8XwTrXX6ueXJseV9"/);
  assert.match(authSource, /id: "prj_QPRd2543XxG322QQPc0ldpZ4egNY"/);
  assert.match(authSource, /payload\.project_id === project\.id/);
  assert.match(authSource, /claimNonce/);
  assert.match(authSource, /headers\.delete\("authorization"\)/);
  assert.match(authSource, /headers\.delete\(BFF_SIGNATURE_HEADER\)/);
  assert.match(source, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.match(source, /const elevated: WebAdminSessionPayload/);
  assert.match(source, /accessToken,/);
  assert.match(source, /refreshToken,/);
  assert.match(source, /csrfToken: randomWebAdminCsrfToken\(\)/);
  assert.match(source, /session: publicSession\(elevated, "aal2", true\)/);
  assert.match(source, /await appendSessionCookie\(headers, current\.payload, key, request\)/);
  assert.doesNotMatch(
    source,
    /sessionJson\([\s\S]{0,500}accessToken:\s*accessToken/,
    "MFA verification must not return the elevated access token to the browser.",
  );
  assert.doesNotMatch(
    source,
    /sessionJson\([\s\S]{0,500}refreshToken:\s*refreshToken/,
    "MFA verification must not return the elevated refresh token to the browser.",
  );
});

test("browser API completes password sign-in through statically loaded memory-only MFA state", async () => {
  const source = `${await read("frontend/src/core/api-session-state.js")}\n${await read("frontend/src/core/api.js")}`;

  assert.match(source, /let inMemoryAdminCsrfToken = ""/);
  assert.match(source, /function loadAdminMfaModule\(\)/);
  assert.match(source, /const module = window\.Econovaria\?\.adminMfa/);
  assert.match(source, /const mfa = await loadAdminMfaModule\(\)/);
  assert.match(source, /const elevated = await mfa\.ensureAal2\(status\)/);
  assert.match(source, /callAdminMfaStatus/);
  assert.match(source, /callAdminMfaEnroll/);
  assert.match(source, /callAdminMfaVerify/);
  assert.match(source, /requireCsrf: true/);
  assert.match(source, /credentials: "include"/);
  assert.doesNotMatch(source, /document\.createElement\("script"\)/);
  assert.doesNotMatch(source, /\.src\s*=\s*new URL\(/);
  assert.doesNotMatch(source, /sessionStorage\.setItem/);
  assert.doesNotMatch(source, /localStorage\.setItem\([^\n]*mfa/i);
  assert.doesNotMatch(source, /Authorization/);
  assert.doesNotMatch(source, /accessToken/);
  assert.doesNotMatch(source, /refreshToken/);
});

test("MFA UI keeps enrollment material in page memory only", async () => {
  const source = await read("frontend/src/core/admin-mfa.js");

  assert.match(source, /FACTOR_HANDLE_PATTERN/);
  assert.match(source, /QR_DATA_PATTERN/);
  assert.match(source, /SECRET_PATTERN/);
  assert.match(source, /input\.pattern = "\[0-9\]\{6\}"/);
  assert.match(source, /callAdminMfaVerify/);
  assert.match(source, /callAdminWebSessionLogout/);
  assert.match(source, /view\.secretNode\.textContent = ""/);
  assert.match(source, /view\.factorHandle = ""/);
  assert.doesNotMatch(source, /sessionStorage/);
  assert.doesNotMatch(source, /localStorage/);
  assert.doesNotMatch(source, /innerHTML/);
  assert.doesNotMatch(source, /Authorization/);
  assert.doesNotMatch(source, /accessToken/);
  assert.doesNotMatch(source, /refreshToken/);
});

test("Staff MFA direct service and disposable local TOTP remain enabled", async () => {
  const [config, source] = await Promise.all([
    read("backend/supabase/config.toml"),
    read("backend/supabase/functions/staff-mfa-api/index.ts"),
  ]);

  assert.match(config, /\[auth\.mfa\.totp\]\s*enroll_enabled = true\s*verify_enabled = true/s);
  assert.match(config, /\[functions\.staff-mfa-api\]\s*verify_jwt = true/s);
  assert.match(source, /resolveStaffSessionForRequest/);
  assert.match(source, /requiredRole: "game_admin"/);
  assert.match(source, /requiredAssuranceLevel: requiredAal/);
  assert.match(source, /mfa\.challengeAndVerify/);
  assert.match(source, /createFactorHandle/);
  assert.match(source, /ECONOVARIA_MFA_HANDLE_KEY/);
});
