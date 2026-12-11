import assert from "node:assert/strict";
import { createWebPlayerSessionPayload } from "../../../src/security/webPlayerSession.ts";
import { publicPlayerSessionBody } from "./playerSessionUpstream.ts";

Deno.test("Player web session forwards only a valid opaque travel recovery partition", () => {
  const player = {
    displayName: "Alex Rivera",
    rosterLabel: "Table 4",
    playerIdentifier: "CARD-200",
    status: "active",
    currencyCode: "ECO",
  };
  const gameSession = { name: "Period 2", status: "active" };
  const expiresAt = "2099-07-19T00:00:00.000Z";
  const payload = createWebPlayerSessionPayload({
    player, gameSession, sessionExpiresAt: expiresAt,
    sessionToken: `ps_${"a".repeat(43)}`, csrfToken: "B".repeat(43),
  });
  const bootstrap = {
    ok: true as const, player, gameSession, balances: [], availableActions: [],
    session: { status: "active", expiresAt, travelRecoveryScopeRef: `trs_${"c".repeat(32)}` },
  };
  const valid = publicPlayerSessionBody(payload, bootstrap);
  assert.equal(valid.session.travelRecoveryScopeRef, bootstrap.session.travelRecoveryScopeRef);
  assert.doesNotMatch(JSON.stringify(valid), /"sessionToken"|"token"/u);
  for (const scopeRef of [undefined, "00000000-0000-4000-8000-000000000011", "private-key"]) {
    const invalid = publicPlayerSessionBody(payload, {
      ...bootstrap, session: { ...bootstrap.session, travelRecoveryScopeRef: scopeRef },
    });
    assert.equal("travelRecoveryScopeRef" in invalid.session, false);
    assert.doesNotMatch(JSON.stringify(invalid), /"sessionToken"|"token"/u);
  }
});
