import {
  parsePlayerWorldRuntimeRoute,
  playerWorldRuntimeAllowedMethods,
} from "./playerWorldRuntimeRoutePaths.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

Deno.test("Player world runtime routes expose only reviewed public paths", () => {
  assertEquals(parsePlayerWorldRuntimeRoute("/players/me/world-runtime"), {
    operation: "context",
    journeyId: null,
  });
  assertEquals(
    parsePlayerWorldRuntimeRoute("/functions/v1/classroom-api/players/me/world-runtime"),
    {
      operation: "context",
      journeyId: null,
    },
  );
  assertEquals(parsePlayerWorldRuntimeRoute("/players/me/arrival-class/"), {
    operation: "arrivalClass",
    journeyId: null,
  });
  assertEquals(
    parsePlayerWorldRuntimeRoute("/classroom-api/players/me/travel/quotes"),
    {
      operation: "travelQuote",
      journeyId: null,
    },
  );
  assertEquals(parsePlayerWorldRuntimeRoute("/players/me/travel"), {
    operation: "travelExecute",
    journeyId: null,
  });
  assertEquals(parsePlayerWorldRuntimeRoute("/players/me/residency"), {
    operation: "residencyRequest",
    journeyId: null,
  });
  const journeyId = `trj_${"a".repeat(32)}`;
  assertEquals(parsePlayerWorldRuntimeRoute(`/players/me/travel/${journeyId}/complete`), {
    operation: "travelComplete",
    journeyId,
  });
  assertEquals(
    parsePlayerWorldRuntimeRoute(
      `/functions/v1/classroom-api/players/me/travel/${journeyId}/complete`,
    ),
    {
      operation: "travelComplete",
      journeyId,
    },
  );
  assertEquals(parsePlayerWorldRuntimeRoute("/games/internal-id/world-runtime"), null);
  assertEquals(parsePlayerWorldRuntimeRoute("/players/uuid/world-runtime"), null);
  assertEquals(parsePlayerWorldRuntimeRoute("/players/me/travel/not-public/complete"), null);
  assertEquals(parsePlayerWorldRuntimeRoute("/admin-api/players/me/world-runtime"), null);
});

Deno.test("route methods are bounded and operation-owned", () => {
  assertEquals(playerWorldRuntimeAllowedMethods("context"), ["GET"]);
  assertEquals(playerWorldRuntimeAllowedMethods("travelReceipt"), ["GET"]);
  for (const operation of [
    "arrivalClass",
    "travelQuote",
    "travelQuoteClose",
    "travelExecute",
    "travelComplete",
    "residencyRequest",
  ] as const) {
    assertEquals(playerWorldRuntimeAllowedMethods(operation), ["POST"]);
  }
});

Deno.test("Travel receipt route accepts only an exact public quote reference", () => {
  const quoteId = `trq_${"a".repeat(32)}`;
  for (const prefix of ["", "/functions/v1/player-api", "/functions/v1/classroom-api"]) {
    assertEquals(parsePlayerWorldRuntimeRoute(`${prefix}/players/me/travel/receipts/${quoteId}`), {
      operation: "travelReceipt",
      journeyId: null,
      quoteId,
    });
  }
  for (const value of ["", "00000000-0000-4000-8000-000000000001", quoteId.toUpperCase(),
    quoteId.slice(1), `${quoteId}/more`, `trj_${"a".repeat(32)}`]) {
    assertEquals(parsePlayerWorldRuntimeRoute(`/players/me/travel/receipts/${value}`), null);
  }
});

Deno.test("Closing an expired quote has its own exact public path in both runtimes", () => {
  const quoteId = `trq_${"a".repeat(32)}`;
  for (const prefix of ["", "/functions/v1/player-api", "/functions/v1/classroom-api"]) {
    assertEquals(parsePlayerWorldRuntimeRoute(`${prefix}/players/me/travel/quotes/${quoteId}/close-expired`), {
      operation: "travelQuoteClose", journeyId: null, quoteId,
    });
  }
  for (const invalid of [quoteId.toUpperCase(), `trj_${"a".repeat(32)}`, "00000000-0000-4000-8000-000000000001"]) {
    assertEquals(parsePlayerWorldRuntimeRoute(`/players/me/travel/quotes/${invalid}/close-expired`), null);
  }
});

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Actual ${JSON.stringify(actual)} Expected ${JSON.stringify(expected)}`);
  }
}
