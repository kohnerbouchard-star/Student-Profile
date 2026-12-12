import {
  buildGamePrivateStockTickMessage,
  parseStockObservationRevision,
} from "../../game-realtime/index.ts";
import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { handleStockMarketRunnerRequest } from "./stockMarketRunnerHttpHandler.ts";
import {
  assertEquals,
  dependencies,
  engineResult,
  GAME_SESSION_ID,
  MockRunnerRepository,
  request,
  SECRET,
} from "./stockMarketRunnerHttpHandler.test.fixtures.support.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const OTHER_GAME = "00000000-0000-4000-8000-000000000002";
const BEFORE = "9007199254740992";
const AFTER = "9007199254740993";

Deno.test("private stock tick DTO contains only exact, bounded public observation references", () => {
  const classRef = `smc_${"a".repeat(64)}`;
  const checkpoint = { classRef, revision: AFTER, playerId: "never project" };
  assertEquals(buildGamePrivateStockTickMessage(checkpoint, ["Z.9", "A-B"]), {
    private: true,
    channel: `game:stock:v2:${classRef}`,
    event: "stock_tick_v2",
    payload: { version: 2, classRef, revision: AFTER, tickers: ["A-B", "Z.9"] },
  });

  for (
    const tickers of [
      [],
      ["AURA", "AURA"],
      ["aura"],
      [GAME_SESSION_ID],
      Array.from({ length: 65 }, (_, index) => `S${index}`),
    ]
  ) {
    assertEquals(buildGamePrivateStockTickMessage(checkpoint, tickers), null);
  }
  for (const revision of ["0", "01", "1\n", "1e3", "9223372036854775808"]) {
    assertEquals(
      buildGamePrivateStockTickMessage({ ...checkpoint, revision }, ["AURA"]),
      null,
    );
  }
  assertEquals(parseStockObservationRevision("0")?.toString(), "0");
  assertEquals(
    parseStockObservationRevision("9223372036854775807")?.toString(),
    "9223372036854775807",
  );
  assertEquals(parseStockObservationRevision(1), null);
  assertEquals(
    buildGamePrivateStockTickMessage({
      ...checkpoint,
      classRef: GAME_SESSION_ID,
    }, ["AURA"]),
    null,
  );
});

Deno.test("configured stock preview forks one private send after the durable apply and preserves the public send", async () => {
  const fixture = makeFixture();
  const response = await fixture.send(GAME_SESSION_ID);
  const classRef = `smc_${await sha256Hex(
    `econovaria:stock-observation:v1:${GAME_SESSION_ID}`,
  )}`;
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    ok: true,
    gameSessionId: GAME_SESSION_ID,
    tickIndex: 1,
    assetsProcessed: 1,
    ticksInserted: 1,
    generatedAt: "tick-1",
  });
  assertEquals(fixture.stages, [
    "checkpoint",
    "apply",
    "legacy",
    "checkpoint",
    "private",
  ]);
  assertEquals(fixture.notices, [{
    endpoint:
      `https://example.supabase.co/realtime/v1/api/broadcast/game:stock:v2:${classRef}/events/stock_tick_v2`,
    query: "?private=true",
    contentType: "application/json",
    credentialInHeader: true,
    redirect: "error",
    payload: { version: 2, classRef, revision: AFTER, tickers: ["AURA"] },
  }]);
});

Deno.test("stock preview stays silent for unset, malformed, wrong class, closed and unauthorized requests", async () => {
  for (
    const previewGame of [undefined, "all", OTHER_GAME, GAME_SESSION_ID + " "]
  ) {
    const fixture = makeFixture({ previewGame });
    assertEquals((await fixture.send(GAME_SESSION_ID)).status, 200);
    assertEquals(fixture.stages, ["apply", "legacy"]);
  }
  const closed = makeFixture({ marketOpen: false });
  assertEquals((await closed.send(GAME_SESSION_ID)).status, 409);
  assertEquals(closed.stages, []);
  const rejected = makeFixture();
  assertEquals((await rejected.send(GAME_SESSION_ID, "wrong")).status, 401);
  assertEquals(rejected.stages, []);
});

Deno.test("stock preview skips unverified revision attribution and nonmatching or failed writes", async () => {
  for (
    const [revisions, stages] of [
      [[BEFORE, "9007199254740994"], [
        "checkpoint",
        "apply",
        "legacy",
        "checkpoint",
      ]],
      [[BEFORE, BEFORE], ["checkpoint", "apply", "legacy", "checkpoint"]],
      [[BEFORE, null], ["checkpoint", "apply", "legacy", "checkpoint"]],
      [[null, AFTER], ["checkpoint", "apply", "legacy"]],
    ] as const
  ) {
    const fixture = makeFixture({ revisions });
    assertEquals((await fixture.send(GAME_SESSION_ID)).status, 200);
    assertEquals(fixture.stages, stages);
    assertEquals(fixture.notices, []);
  }

  const partial = makeFixture({ stored: 0 });
  assertEquals((await partial.send(GAME_SESSION_ID)).status, 200);
  assertEquals(partial.stages, ["checkpoint", "apply", "legacy"]);
  assertEquals(partial.notices, []);

  const mismatched = makeFixture({ ticker: "SWAP" });
  assertEquals((await mismatched.send(GAME_SESSION_ID)).status, 200);
  assertEquals(mismatched.stages, ["apply", "legacy"]);
  assertEquals(mismatched.notices, []);

  const rolledBack = makeFixture({ applyFails: true });
  assertEquals((await rolledBack.send(GAME_SESSION_ID)).status, 500);
  assertEquals(rolledBack.stages, ["checkpoint", "apply"]);
  assertEquals(rolledBack.notices, []);
});

Deno.test("private stock preview provider failures never retry or fall back to a public send", async () => {
  for (const providerStatus of [404, 503]) {
    const failed = makeFixture({ providerStatus });
    assertEquals((await failed.send(GAME_SESSION_ID)).status, 200);
    assertEquals(failed.stages, [
      "checkpoint",
      "apply",
      "legacy",
      "checkpoint",
      "private",
    ]);
    assertEquals(failed.notices.length, 1);
  }
});

function makeFixture(config: {
  readonly previewGame?: string;
  readonly marketOpen?: boolean;
  readonly revisions?: readonly (string | null)[];
  readonly stored?: number;
  readonly ticker?: string;
  readonly applyFails?: boolean;
  readonly providerStatus?: number;
} = {}) {
  const stages: string[] = [];
  const notices: unknown[] = [];
  const seedRepository = new MockRunnerRepository();
  let readCount = 0;
  const service = {
    async rpc(name: string, args: unknown) {
      assertEquals(name, "read_stock_observation_revision_v1");
      assertEquals(args, { p_game_session_id: GAME_SESSION_ID });
      stages.push("checkpoint");
      return {
        data: (config.revisions ?? [BEFORE, AFTER])[readCount++],
        error: null,
      };
    },
  };

  return {
    stages,
    notices,
    send: (gameSessionId: string, secret = SECRET) =>
      handleStockMarketRunnerRequest(request({ gameSessionId }, secret), {
        ...dependencies({
          createServiceClient: () => service,
          repository: {
            load: (input) => seedRepository.load(input),
            async apply() {
              stages.push("apply");
              if (config.applyFails) throw new Error("Synthetic rollback");
              return {
                assetsUpdated: config.stored ?? 1,
                ticksInserted: config.stored ?? 1,
              };
            },
          },
          readMarketOpenState: async () => config.marketOpen ?? true,
          calculateNextTick: (input) => {
            const result = engineResult(input);
            if (!config.ticker) return result;
            return {
              ...result,
              rows: result.rows.map((row) => ({
                ...row,
                ticker: config.ticker!,
              })),
              ticks: result.ticks.map((tick) => ({
                ...tick,
                ticker: config.ticker!,
              })),
            };
          },
          publicRealtimePublisher: {
            async publish(envelope) {
              stages.push("legacy");
              assertEquals(envelope.channel, `game:${GAME_SESSION_ID}:public`);
              assertEquals(envelope.eventType, "stock_tick");
              return {
                ok: true,
                message: {
                  channel: envelope.channel,
                  event: envelope.eventType,
                  payload: envelope,
                },
              };
            },
          },
        }),
        readPrivateTickPreviewGame: () =>
          "previewGame" in config ? config.previewGame : GAME_SESSION_ID,
        async fetchPrivateTickPreview(input, init) {
          stages.push("private");
          const request = new Request(input, init);
          const url = new URL(request.url);
          const query = url.search;
          url.search = "";
          notices.push({
            endpoint: decodeURIComponent(url.toString()),
            query,
            contentType: request.headers.get("content-type"),
            credentialInHeader:
              request.headers.get("apikey") === "service-role",
            redirect: request.redirect,
            payload: await request.json(),
          });
          return new Response(null, { status: config.providerStatus ?? 202 });
        },
      }),
  };
}
