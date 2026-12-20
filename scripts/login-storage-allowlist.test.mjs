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
  assert.equal(Object.hasOwn(record, "csrfToken"), false);
  assert.equal(record.user.email, "staff@example.invalid");
  assert.deepEqual(record.activeGameSessions, [{ id: "game", name: "Classroom", status: "active" }]);
  assert.throws(() => persist({ session: { authenticated: false }, csrfToken: "a".repeat(43) }));
  assert.throws(() => persist({ session: { authenticated: true }, csrfToken: "invalid" }));
  assert.equal(stored.get("econovaria.admin.auth.v1"), serialized);
});

test("Player landing clears stored state and distinguishes unconfirmed sign-out", () => {
  const source = readFileSync(new URL("../frontend/src/core/login.js", import.meta.url), "utf8");
  for (const [reason, expected, warning] of [
    ["sign-out-unconfirmed", "We couldn’t confirm sign-out. Close this browser and tell your teacher before sharing this device.", true],
    ["logged-out", "You have been signed out securely.", false],
    ["session-invalid", "Your session ended. Sign in again.", true],
  ]) {
    const removed = new Set();
    const classes = new Set(["hidden"]);
    const message = {
      classList: {
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
      },
    };
    const window = {
      location: { search: `?mode=player&reason=${reason}` },
      document: {
        readyState: "complete",
        documentElement: { classList: { remove() {} } },
        getElementById: (id) => id === "playerMessage" ? message : null,
        querySelectorAll: () => [],
      },
      sessionStorage: { removeItem: (key) => removed.add(key) },
      createLoginGameSelection: () => ({}),
      createLoginAccountEnrollment: () => ({ resumeAdminSession() {} }),
      setInterval() {},
      clearInterval() {},
    };
    vm.runInNewContext(source, { window, URLSearchParams });
    assert.equal(message.textContent, expected, reason);
    assert.equal(classes.has("hidden"), false, reason);
    assert.equal(classes.has("bad"), warning, reason);
    assert.ok(removed.has("econovaria.player.auth.v1"), reason);
    assert.ok(removed.has("econovaria.admin.auth.v1"), reason);
  }
});
