import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { handleWorldRuntimeAdminOperation } from "./worldRuntimeOperations.ts";

const GAME = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000002";
const FOREIGN_GAME = "00000000-0000-4000-8000-000000000011";
const BULLETIN = "00000000-0000-4000-8000-000000000012";
const EFFECT = "cec_" + "b".repeat(32);
const KEY = "campaign:fixture:meridian:publish_news";
const SUFFIX = `/world/campaign/effects/${EFFECT}/publication`;

const EFFECT_ROW = {
  game_session_id: GAME,
  public_id: EFFECT,
  idempotency_key: KEY,
  effect_kind: "publish_news",
  payload: {
    audience: "all_players",
    newsDefinitionId: "news.changed-definition",
  },
  status: "completed",
};
const BULLETIN_ROW = {
  id: BULLETIN,
  game_session_id: GAME,
  shock_id: KEY,
  source: "system",
  visibility: "public",
  metadata: {
    sourceType: "campaign",
    campaignEffectKey: KEY,
    publishedAt: "2026-12-11T07:59:00Z",
  },
  headline: "Meridian 창고 공지",
  explanation: "The originally published briefing.\n저장된 공지의 원문입니다.",
  created_at: "2026-12-11T00:01:42.123456+09:00",
  is_active: true,
};
const RECORDED = {
  effectId: EFFECT,
  state: "recorded",
  bulletinRef:
    "mnb_7023bed942ad0ebe7b9117107f59e920bd26eb63bb728ae8e317c9e37c526eec",
  headline: BULLETIN_ROW.headline,
  explanation: BULLETIN_ROW.explanation,
  postedAt: "2026-12-10T15:01:42.123456Z",
  playerAvailable: true,
};

Deno.test("Staff publication returns the exact stored public bulletin in two scoped reads", async () => {
  const fixture = createFixture();
  const result = await readPublication(fixture);
  assertEquals(result.status, 200);
  assertEquals(result.body, { data: { ok: true, publication: RECORDED } });
  assertEquals(
    fixture.selects.map(({ table, scope, limit }) => ({ table, scope, limit })),
    [
      {
        table: "campaign_effect_commands",
        scope: { game_session_id: GAME, public_id: EFFECT },
        limit: 2,
      },
      {
        table: "stock_market_events",
        scope: { game_session_id: GAME, shock_id: KEY, visibility: "public" },
        limit: 2,
      },
    ],
  );
  assertEquals(
    [GAME, KEY, BULLETIN, STAFF, "changed-definition"].some((value) =>
      JSON.stringify(result.body).includes(value)
    ),
    false,
  );
});

Deno.test("Staff inactive public bulletin retains recorded contents and date", async () => {
  const fixture = createFixture({
    bulletins: [{
      ...BULLETIN_ROW,
      created_at: "2026-12-11T00:01:42Z",
      is_active: false,
    }],
  });
  const result = await readPublication(fixture);
  assertEquals(result.status, 200);
  assertEquals(result.body, {
    data: {
      ok: true,
      publication: {
        ...RECORDED,
        postedAt: "2026-12-11T00:01:42.000000Z",
        playerAvailable: false,
      },
    },
  });
});

Deno.test("Staff publication stops before the bulletin read for absent, ambiguous or unrelated effects", async () => {
  for (
    const effects of [
      [],
      [EFFECT_ROW, EFFECT_ROW],
      [{ ...EFFECT_ROW, game_session_id: FOREIGN_GAME }],
      [{ ...EFFECT_ROW, public_id: "cec_" + "c".repeat(32) }],
      [{ ...EFFECT_ROW, status: "failed" }],
      [{ ...EFFECT_ROW, effect_kind: "apply_market_shock" }],
      [{ ...EFFECT_ROW, payload: { audience: "affected_players" } }],
      [{ ...EFFECT_ROW, idempotency_key: "invalid retained key" }],
    ]
  ) {
    const fixture = createFixture({ effects });
    assertUnavailable(await readPublication(fixture));
    assertEquals(fixture.selects.map((read) => read.table), [
      "campaign_effect_commands",
    ]);
  }
});

Deno.test("Staff publication hides ambiguous, malformed and unrelated bulletin records", async () => {
  for (
    const bulletins of [
      [],
      [BULLETIN_ROW, BULLETIN_ROW],
      [{ ...BULLETIN_ROW, game_session_id: FOREIGN_GAME }],
      [{ ...BULLETIN_ROW, shock_id: "unrelated" }],
      [{ ...BULLETIN_ROW, visibility: "hidden" }],
      [{ ...BULLETIN_ROW, source: "runner" }],
      [{ ...BULLETIN_ROW, metadata: null }],
      [{
        ...BULLETIN_ROW,
        metadata: { sourceType: "storyline", campaignEffectKey: KEY },
      }],
      [{
        ...BULLETIN_ROW,
        metadata: { sourceType: "campaign", campaignEffectKey: "other" },
      }],
      [{ ...BULLETIN_ROW, id: "not-an-id" }],
      [{ ...BULLETIN_ROW, is_active: null }],
      [{ ...BULLETIN_ROW, headline: " " }],
      [{ ...BULLETIN_ROW, headline: "x".repeat(301) }],
      [{ ...BULLETIN_ROW, explanation: "x".repeat(4001) }],
      [{ ...BULLETIN_ROW, explanation: `Private reference ${STAFF}` }],
      [{ ...BULLETIN_ROW, created_at: "unrecorded" }],
      [{ ...BULLETIN_ROW, created_at: "2026-02-31T00:00:00Z" }],
    ]
  ) {
    const fixture = createFixture({ bulletins });
    assertUnavailable(await readPublication(fixture));
    assertEquals(fixture.selects.length, 2);
  }
});

Deno.test("Staff publication sanitizes either storage failure as a retryable 503", async () => {
  for (
    const failureTable of ["campaign_effect_commands", "stock_market_events"]
  ) {
    const fixture = createFixture({ failureTable });
    const result = await readPublication(fixture);
    assertEquals(result.status, 503);
    assertEquals(result.body, {
      code: "campaign_publication_unavailable",
      message: "The recorded publication could not be loaded right now.",
      retryable: true,
    });
    assertEquals(
      fixture.selects.length,
      failureTable === "campaign_effect_commands" ? 1 : 2,
    );
  }
});

Deno.test("Staff publication rejects raw references, write methods and query overrides before reading", async () => {
  const fixture = createFixture();
  const rawSuffix = `/world/campaign/effects/${BULLETIN}/publication`;
  const raw = await readPublication(fixture, { suffix: rawSuffix });
  assertEquals(raw.status, 400);
  assertEquals(JSON.stringify(raw.body).includes(BULLETIN), false);
  const write = await readPublication(fixture, { method: "POST" });
  assertEquals(write.status, 405);
  const query = await readPublication(fixture, {
    query: `?gameId=${FOREIGN_GAME}&${BULLETIN}=1`,
  });
  assertEquals(query.status, 400);
  assertEquals(JSON.stringify(query.body).includes(BULLETIN), false);
  assertEquals(fixture.selects, []);
});

function createFixture({
  effects = [EFFECT_ROW],
  bulletins = [BULLETIN_ROW],
  failureTable = "",
}: {
  effects?: Record<string, unknown>[];
  bulletins?: Record<string, unknown>[];
  failureTable?: string;
} = {}) {
  const selects: {
    table: string;
    scope: Record<string, unknown>;
    limit: number;
  }[] = [];
  const service = {
    from(table: string) {
      if (
        table !== "campaign_effect_commands" && table !== "stock_market_events"
      ) {
        throw new Error("Read outside of Campaign publication ownership");
      }
      const read = { table, scope: {} as Record<string, unknown>, limit: 0 };
      const query = {
        select() {
          selects.push(read);
          return query;
        },
        eq(field: string, value: unknown) {
          read.scope[field] = value;
          return query;
        },
        limit(count: number) {
          read.limit = count;
          return Promise.resolve(
            table === failureTable
              ? {
                data: null,
                error: {
                  code: "XX001",
                  message: `Private diagnostic for ${GAME}`,
                },
              }
              : {
                data: table === "campaign_effect_commands"
                  ? effects
                  : bulletins,
                error: null,
              },
          );
        },
      };
      return query;
    },
    rpc() {
      throw new Error("Publication route must use only read queries");
    },
  };
  return { service, selects };
}

function readPublication(
  fixture: ReturnType<typeof createFixture>,
  { suffix = SUFFIX, method = "GET", query = "" } = {},
) {
  return handleWorldRuntimeAdminOperation(fixture.service, {
    request: new Request(
      `https://example.test/admin-api/games/${GAME}${suffix}${query}`,
      { method },
    ),
    gameId: GAME,
    staffUserId: STAFF,
    suffix,
  });
}

function assertUnavailable(
  result: Awaited<ReturnType<typeof readPublication>>,
) {
  assertEquals(result.status, 200);
  assertEquals(result.body, {
    data: { ok: true, publication: { effectId: EFFECT, state: "unavailable" } },
  });
}
