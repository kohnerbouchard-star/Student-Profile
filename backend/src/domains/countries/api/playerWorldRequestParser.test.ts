import { PlayerWorldReadError } from "../contracts/playerWorldReadContracts.ts";
import {
  decodePlayerWorldNewsCursor,
  encodePlayerWorldNewsCursor,
  parsePlayerWorldReadRequest,
} from "./playerWorldRequestParser.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

Deno.test("country requests accept public codes and reject UUID identifiers", () => {
  assertEquals(
    parsePlayerWorldReadRequest(
      request("/players/me/world/countries/nrc"),
      { kind: "country", countryIdentifier: "nrc" },
    ),
    { kind: "country", countryCode: "NRC" },
  );

  assertWorldError(
    () => parsePlayerWorldReadRequest(
      request("/players/me/world/countries/00000000-0000-4000-8000-000000000001"),
      { kind: "country", countryIdentifier: "00000000-0000-4000-8000-000000000001" },
    ),
    "invalid_player_world_request",
  );
});

Deno.test("news requests use bounded deterministic cursor pagination", () => {
  const position = { version: 2, createdTick: 41, bulletinRef: `mnb_${"a".repeat(64)}` } as const;
  const cursor = encodePlayerWorldNewsCursor(position);
  assertEquals(cursor, `v2.41.${position.bulletinRef}`);
  assertEquals(decodePlayerWorldNewsCursor(cursor), position);
  assertEquals(decodePlayerWorldNewsCursor("v1.41.story_market_news%3Ashock.nrc-41"), {
    version: 1, createdTick: 41, shockId: "story_market_news:shock.nrc-41",
  });

  assertEquals(
    parsePlayerWorldReadRequest(
      request(`/players/me/world/news?limit=10&category=macro&cursor=${encodeURIComponent(cursor)}`),
      { kind: "news" },
    ),
    {
      kind: "news",
      news: {
        limit: 10,
        category: "macro",
        cursor: position,
      },
    },
  );

  assertWorldError(
    () => parsePlayerWorldReadRequest(request("/players/me/world/news?limit=51"), { kind: "news" }),
    "invalid_player_world_request",
  );
});

Deno.test("news cursor rejects raw references in v2 and malformed versions without echoing them", () => {
  const reference = `mnb_${"a".repeat(64)}`;
  for (const value of [
    "v2.41.story_market_news:unsafe", "v2.41.00000000-0000-4000-8000-000000000001",
    `v2.41.${reference.toUpperCase()}`, `v2.041.${reference}`, `v2.41.${reference}\n`,
    `v2.9007199254740992.${reference}`, `v3.41.${reference}`, "v1.41.%", "v1.41.anchor%0A",
  ]) {
    assertWorldError(() => decodePlayerWorldNewsCursor(value), "invalid_player_world_request");
  }
});

Deno.test("exact World News selection requires one canonical bulletin ref and no paging fields", () => {
  const bulletinRef = `mnb_${"f".repeat(64)}`;
  const exact = (query: string) => parsePlayerWorldReadRequest(request(`/players/me/world/news?${query}`), { kind: "news" });
  assertEquals(exact(`bulletinRef=${bulletinRef}`), { kind: "news", news: { bulletinRef } });
  for (const query of [
    "bulletinRef=", "bulletinRef=00000000-0000-4000-8000-000000000001", "bulletinRef=story_market_news%3Ashock",
    `bulletinRef=${bulletinRef.toUpperCase()}`, `bulletinRef=${bulletinRef}%20`,
    `bulletinRef=${bulletinRef}&bulletinRef=${bulletinRef}`, `bulletinRef=${bulletinRef}&limit=1`,
    `bulletinRef=${bulletinRef}&category=macro`, `bulletinRef=${bulletinRef}&cursor=v2.1.${bulletinRef}`,
    `bulletinRef=${bulletinRef}&gameSessionId=00000000-0000-4000-8000-000000000001`,
  ]) {
    assertWorldError(() => exact(query), "invalid_player_world_request");
  }
});

Deno.test("world requests reject browser-selected game scope and unknown query fields", () => {
  assertWorldError(
    () => parsePlayerWorldReadRequest(
      request("/players/me/world/news?gameSessionId=00000000-0000-4000-8000-000000000001"),
      { kind: "news" },
    ),
    "invalid_player_world_request",
  );

  const headers = new Headers({ "x-econovaria-game-session-id": "00000000-0000-4000-8000-000000000001" });
  assertWorldError(
    () => parsePlayerWorldReadRequest(request("/players/me/world/countries", headers), { kind: "countries" }),
    "invalid_player_world_request",
  );

  assertWorldError(
    () => parsePlayerWorldReadRequest(request("/players/me/world/news?offset=20"), { kind: "news" }),
    "invalid_player_world_request",
  );
});

function request(path: string, headers = new Headers()): Request {
  return new Request(`https://example.test${path}`, { method: "GET", headers });
}

function assertWorldError(run: () => unknown, expectedCode: string): void {
  try {
    run();
  } catch (error) {
    if (!(error instanceof PlayerWorldReadError)) throw error;
    assertEquals(error.code, expectedCode);
    assertEquals(error.status, 400);
    return;
  }
  throw new Error(`Expected ${expectedCode}.`);
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Assertion failed: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}
