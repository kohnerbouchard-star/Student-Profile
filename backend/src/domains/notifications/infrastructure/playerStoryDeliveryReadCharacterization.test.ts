import {
  DELIVERY,
  delivery,
  equal,
  errorCode,
  fail,
  GAME,
  harness,
  listInput,
  notification,
  NOW,
  ok,
  PLAYER,
  SESSION,
} from "./playerStoryDeliveryCharacterizationSupport.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

function batch(owed = delivery(), notice = notification()) {
  return ok([{ delivery: owed, notification: notice }]);
}

Deno.test("story batch reads one RPC with exact class, player, stored session and limit", async () => {
  const h = harness([batch()]);
  await h.repo.listPendingDeliveries(listInput);
  equal(h.trace, [["rpc", "read_pending_story_deliveries_v1", {
    p_game_session_id: GAME,
    p_player_id: PLAYER,
    p_player_session_id: SESSION,
    p_limit: 10,
  }]]);
});

for (const data of [null, []]) {
  Deno.test(`story batch empty result ${JSON.stringify(data)} completes without other reads`, async () => {
    const h = harness([ok(data)]);
    equal(await h.repo.listPendingDeliveries(listInput), []);
    equal(h.consumed(), 1);
  });
}

for (
  const [message, code, expected] of [
    ["missing", "42P01", "schema_not_applied"],
    ["missing", "42703", "schema_not_applied"],
    ["missing function", "PGRST202", "schema_not_applied"],
    ["Relation DOES NOT EXIST", undefined, "schema_not_applied"],
    ["SCHEMA CACHE outdated", undefined, "schema_not_applied"],
    ["timeout", "57014", "read_failed"],
  ] as const
) {
  Deno.test(`story batch error ${message}/${code} is private and stops recovery`, async () => {
    const h = harness([fail(message, code)]);
    const error = await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      `player_story_delivery_${expected}`,
    );
    equal(error.message, "Story deliveries could not be loaded.");
    equal(h.consumed(), 1);
  });
}

for (
  const [field, value] of [["game_session_id", PLAYER], [
    "game_session_id",
    null,
  ], ["id", "bad"]] as const
) {
  Deno.test(`story rows invalid notification ${field}/${value} fails closed`, async () => {
    const h = harness([batch(delivery(), notification({ [field]: value }))]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_read_failed",
    );
    equal(h.consumed(), 1);
  });
}

for (
  const [field, value] of [
    ["game_session_id", PLAYER],
    ["player_id", GAME],
    ["id", "bad"],
    ["public_delivery_id", "ndl_invalid"],
    ["notification_id", GAME],
    ["delivered_at", "not a date"],
    ["seen_at", false],
    ["dismissed_at", "bad"],
    ["acknowledged_at", 12],
  ] as const
) {
  Deno.test(`story rows invalid delivery ${field} fails closed`, async () => {
    const h = harness([batch(delivery({ [field]: value }))]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_read_failed",
    );
  });
}

for (
  const [field, value] of [
    ["public_notification_id", "ntf_invalid"],
    ["title", "  "],
    ["summary", false],
    ["priority", "not valid"],
    ["display_mode", "other"],
    ["published_at", "bad"],
  ] as const
) {
  Deno.test(`story rows invalid projection ${field} fails closed`, async () => {
    const h = harness([batch(delivery(), notification({ [field]: value }))]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_read_failed",
    );
  });
}

for (const payload of [null, [], false, "payload"]) {
  Deno.test(`story rows invalid payload container ${JSON.stringify(payload)}`, async () => {
    const h = harness([batch(delivery(), notification({ payload }))]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_payload_invalid",
    );
  });
}

const invalidPayloadFields: readonly [string, unknown][] = [
  ["videoAssetKey", undefined],
  ["videoAssetKey", ""],
  ["videoAssetKey", "  "],
  ["videoAssetKey", "../secret"],
  ["videoAssetKey", "a".repeat(161)],
  ["posterAssetKey", 123],
  ["tone", false],
  ["tone", " "],
  ["tone", "bad token"],
  ["act", -1],
  ["act", 1001],
  ["act", 1.5],
  ["sequence", 100001],
  ["sequence", "no"],
  ["requiresAcknowledgement", "true"],
];
for (const [field, value] of invalidPayloadFields) {
  Deno.test(`story rows invalid content ${field}/${JSON.stringify(value)}`, async () => {
    const h = harness([
      batch(
        delivery(),
        notification({ payload: { videoAssetKey: "good", [field]: value } }),
      ),
    ]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_payload_invalid",
    );
  });
}

Deno.test("story rows preserve normalization, bounded content, coercion and input immutability", async () => {
  const row = notification({
    public_notification_id: " NTF_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA ",
    title: ` ${"t".repeat(181)} `,
    summary: ` ${"s".repeat(1201)} `,
    priority: " MAJOR ",
    display_mode: " MODAL_IMMEDIATE ",
    published_at: "2026-07-20",
    payload: {
      videoAssetKey: " VIDEO.1 ",
      posterAssetKey: null,
      tone: ` ${"T".repeat(65)} `,
      act: "1000",
      sequence: true,
      requiresAcknowledgement: null,
      private: "never",
    },
  });
  const del = delivery({
    public_delivery_id: " NDL_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA ",
    seen_at: "",
    acknowledged_at: undefined,
  });
  const before = JSON.stringify([row, del]);
  const h = harness([batch(del, row)]);
  const [record] = await h.repo.listPendingDeliveries(listInput);
  equal(record.title, "t".repeat(180));
  equal(record.summary, "s".repeat(1200));
  equal(record.priority, "major");
  equal(record.displayMode, "modal_immediate");
  equal(record.publishedAt, "2026-07-20");
  equal(record.requiresAcknowledgement, false);
  equal(record.publicDeliveryId, "ndl_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  equal(record.publicNotificationId, "ntf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  equal(record.content, {
    videoAssetKey: "video.1",
    posterAssetKey: null,
    tone: "t".repeat(64),
    act: 1000,
    sequence: 1,
  });
  equal([record.seenAt, record.acknowledgedAt], [null, null]);
  equal(JSON.stringify([row, del]), before);
  equal(Object.isFrozen(record), false);
});

for (const value of [null, undefined, ""]) {
  Deno.test(`story rows optional content defaults ${JSON.stringify(value)}`, async () => {
    const h = harness([batch(
      delivery(),
      notification({
        payload: {
          videoAssetKey: "video",
          posterAssetKey: value,
          tone: value,
          act: value,
          sequence: value,
        },
      }),
    )]);
    const [record] = await h.repo.listPendingDeliveries(listInput);
    equal(record.content, {
      videoAssetKey: "video",
      posterAssetKey: null,
      tone: null,
      act: null,
      sequence: null,
    });
    equal(record.requiresAcknowledgement, false);
  });
}

Deno.test("story batch preserves the authoritative database order", async () => {
  const h = harness([ok([3, 1, 2].map((number) => ({
    delivery: delivery({
      public_delivery_id: `ndl_${String(number).padStart(32, "0")}`,
    }),
    notification: notification({
      priority: number === 1 ? "critical" : "normal",
    }),
  })))]);
  const records = await h.repo.listPendingDeliveries(listInput);
  equal(records.map((r) => Number(r.publicDeliveryId.slice(4))), [3, 1, 2]);
});

for (
  const [limit, expected] of [[0, 1], [-3, 1], [1.9, 1], [3, 3], [20, 10], [
    NaN,
    0,
  ], [Infinity, 10]]
) {
  Deno.test(`story batch preserves caller limit ${limit}`, async () => {
    const h = harness([ok([])]);
    equal(await h.repo.listPendingDeliveries({ ...listInput, limit }), []);
    equal(
      h.trace,
      expected === 0 ? [] : [["rpc", "read_pending_story_deliveries_v1", {
        p_game_session_id: GAME,
        p_player_id: PLAYER,
        p_player_session_id: SESSION,
        p_limit: expected,
      }]],
    );
  });
}

Deno.test("story batch fails closed for terminal or excessive rows", async () => {
  for (
    const rows of [
      [{
        delivery: delivery({ acknowledged_at: NOW }),
        notification: notification(),
      }],
      Array.from(
        { length: 11 },
        () => ({ delivery: delivery(), notification: notification() }),
      ),
    ]
  ) {
    const h = harness([ok(rows)]);
    await errorCode(
      () => h.repo.listPendingDeliveries(listInput),
      "player_story_delivery_read_failed",
    );
  }
});

Deno.test("story batch retains independent records for the same notification", async () => {
  const another = "ndl_00000000000000000000000000000002";
  const h = harness([ok([DELIVERY, another].map((public_delivery_id) => ({
    delivery: delivery({ public_delivery_id }),
    notification: notification({ title: "Briefing" }),
  })))]);
  const records = await h.repo.listPendingDeliveries(listInput);
  equal(records.map((r) => [r.publicDeliveryId, r.title]), [
    [DELIVERY, "Briefing"],
    [another, "Briefing"],
  ]);
});
