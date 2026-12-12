import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("admin status storage allowlist discards nested and top-level credentials", () => {
  const stored = new Map();
  let persist;
  const window = {
    Econovaria: {},
    document: { readyState: "loading", addEventListener() {} },
    sessionStorage: { setItem: (key, value) => stored.set(key, value) },
    createLoginGameSelection: (dependencies) => { persist = dependencies.persistSafeAdminStatus; return {}; },
    createLoginAccountEnrollment: () => ({}),
  };
  vm.runInNewContext(readFileSync(new URL("../frontend/src/core/login.js", import.meta.url), "utf8"), { window });
  const credentials = { password: "PASSWORD_SENTINEL", accessToken: "ACCESS_SENTINEL", refreshToken: "REFRESH_SENTINEL", sessionCookie: "COOKIE_SENTINEL" };
  persist({
    ...credentials,
    session: { ...credentials, authenticated: true, expiresAt: "expiry" },
    csrfToken: "a".repeat(43),
    user: { ...credentials, id: "staff", email: "staff@example.invalid", role: "game_admin" },
    activeGameSessions: [{ ...credentials, id: "game", name: "Classroom", status: "active" }],
  });
  assert.equal(stored.size, 1);
  const serialized = stored.get("econovaria.admin.auth.v1");
  for (const credential of Object.values(credentials)) assert.equal(serialized.includes(credential), false);
  const record = JSON.parse(serialized);
  assert.equal(record.csrfToken, "a".repeat(43));
  assert.equal(record.user.email, "staff@example.invalid");
  assert.deepEqual(record.activeGameSessions, [{ id: "game", name: "Classroom", status: "active" }]);
  assert.throws(() => persist({ session: { authenticated: false }, csrfToken: "a".repeat(43) }));
  assert.throws(() => persist({ session: { authenticated: true }, csrfToken: "invalid" }));
  assert.equal(stored.get("econovaria.admin.auth.v1"), serialized);
});

test("Player sign-in gives distinct next steps and retires an interrupted session", async () => {
  const scenarios = [
    [{ ok: false, status: 401, code: "invalid_player_login" }, null,
      "Check your Game Code, Player ID or card, and Access Code."],
    [{ ok: false, status: 429, retryAfterSeconds: 9 }, null,
      "Too many sign-in attempts. Try again in 9 seconds."],
    [{ ok: false, status: 0 }, null,
      "Couldn’t connect to Econovaria. Check your connection and try again."],
    [{ ok: true, session: { authenticated: true } },
      { ok: false, status: 503, error: { message: "Internal bootstrap detail" } },
      "We couldn’t sign you in. Try again."],
    [{ ok: true, session: { authenticated: true } }, { ok: false, status: 401 },
      "Sign in again to open your game."],
  ];

  for (const [login, status, expected] of scenarios) {
    let logoutCalls = 0;
    const message = { classList: { add() {}, remove() {}, toggle() {} } };
    const fields = new Map([
      ["gameCode", { value: "CLASS" }], ["playerId", { value: "CARD" }],
      ["playerAccessCode", { value: "ACCESS" }], ["playerMessage", message],
    ]);
    const window = {
      Econovaria: { core: { api: {
        async callPlayerLoginApi() { return login; },
        async callPlayerBootstrapApi() { return status; },
        async callPlayerLogoutApi() { logoutCalls += 1; },
      } } },
      document: { readyState: "loading", addEventListener() {}, getElementById: (id) => fields.get(id) },
      sessionStorage: { removeItem() {} },
      createLoginGameSelection: () => ({}),
      createLoginAccountEnrollment: () => ({}),
    };
    vm.runInNewContext(readFileSync(new URL("../frontend/src/core/login.js", import.meta.url), "utf8"), { window });
    await window.Econovaria.login.handlePlayerLogin({ preventDefault() {}, currentTarget: null });
    assert.equal(message.textContent, expected);
    assert.equal(logoutCalls, status === null ? 0 : 1);
  }
});
