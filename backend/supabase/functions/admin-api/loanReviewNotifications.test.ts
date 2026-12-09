import assert from "node:assert/strict";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs";
import { createAdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import { handleBusinessBankingAdminOperation } from "./businessBankingOperations.ts";
import { handleGameRead } from "./gameRoutes.ts";

const gameA = { id: "game-a", status: "active", name: "Class A" };
const gameB = { id: "game-b", status: "active", name: "Class B" };
const staffUserId = "fixture-teacher";
const createdAt = "2026-12-09T11:00:00.000Z";
const applicationA = "lna_" + "a".repeat(32);
const applicationB = "lna_" + "b".repeat(32);
const dashboardDependencies = {
  loadPlayers: () => Promise.resolve([]),
  loadAttendance: () => Promise.resolve({ attendance: [] }),
  loadContracts: () =>
    Promise.resolve([{ id: "draft-contract", status: "draft" }]),
};

function appContext(game = gameA, reviewer = true) {
  return createAdminRequestApplicationContext({
    requestId: "fixture-request",
    staffUserId,
    ownedGame: game,
    security: {
      ok: true,
      assuranceLevel: "aal2",
      requiredPermission: "game.read",
      permissions: reviewer ? ["game.read", "economy.adjust"] : ["game.read"],
    },
  });
}

function fixtureApplication(
  game: typeof gameA,
  public_key: string,
  status = "pending_review",
) {
  return {
    game: game.id,
    public_key,
    created_at: createdAt,
    status,
    purpose: "private-fixture-purpose",
    playerId: "private-fixture-player",
  };
}

function makeService(
  rows: ReturnType<typeof fixtureApplication>[] = [],
  fail = false,
) {
  const reads: string[] = [];
  const reviews: unknown[] = [];
  const service = createClient("https://database.example.test", "fixture-key", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === "/rest/v1/rpc/review_player_loan_application_v1") {
          const args = await request.json();
          reviews.push(args);
          const row = rows.find((row) =>
            row.game === args.p_game_session_id &&
            row.public_key === args.p_application_key
          );
          assert.ok(row);
          row.status = args.p_decision === "approve" ? "approved" : "declined";
          return Response.json([{
            application_key: row.public_key,
            status: row.status,
          }]);
        }

        assert.equal(request.method, "GET");
        assert.equal(url.pathname, "/rest/v1/loan_applications");
        assert.equal(url.searchParams.get("select"), "public_key,created_at");
        assert.equal(url.searchParams.get("status"), "eq.pending_review");
        assert.equal(
          url.searchParams.get("order"),
          "created_at.desc,public_key.asc",
        );
        assert.equal(url.searchParams.get("limit"), "25");
        assert.equal(request.headers.get("Prefer"), "count=exact");
        const gameId = url.searchParams.get("game_session_id")?.slice(3);
        assert.ok(gameId);
        reads.push(gameId);
        if (fail) {
          return Response.json(
            { message: "private fixture database failure" },
            {
              status: 400,
            },
          );
        }
        const pending = rows.filter((row) =>
          row.game === gameId && row.status === "pending_review"
        );
        const payload = pending.slice(0, 25).map((
          { public_key, created_at },
        ) => ({
          public_key,
          created_at,
        }));
        return Response.json(payload, {
          headers: {
            "content-range": payload.length
              ? `0-${payload.length - 1}/${pending.length}`
              : "*/0",
          },
        });
      },
    },
  });
  return { service, reads, reviews };
}

async function readRoute(
  service: ReturnType<typeof makeService>["service"],
  game = gameA,
  suffix = "/notifications",
  context = appContext(game),
) {
  const url = new URL(
    `https://example.test/admin-api/games/${game.id}${suffix}`,
  );
  const response = await handleGameRead(
    new Request(url, { headers: { "x-econovaria-game-id": gameB.id } }),
    { service },
    url,
    game,
    game.id,
    suffix,
    context,
    dashboardDependencies,
  );
  assert.ok(response);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return (await response.json()).data;
}

Deno.test("class inbox and Dashboard project only scoped pending review notices", async () => {
  const { service, reads } = makeService([
    fixtureApplication(gameA, applicationA),
    fixtureApplication(gameA, "lna_" + "c".repeat(32), "approved"),
    fixtureApplication(gameA, "lna_" + "d".repeat(32), "declined"),
    fixtureApplication(gameA, "lna_" + "e".repeat(32), "cancelled"),
    fixtureApplication(gameB, applicationB),
  ]);
  const expected = {
    implementationStatus: "available",
    notificationCount: 1,
    notifications: [{
      kind: "loan_application_review",
      applicationId: applicationA,
      title: "Loan application needs review",
      description: "Review this application in Loans.",
      createdAt,
      status: "pending_review",
    }],
  };
  assert.deepEqual(await readRoute(service), expected);
  const dashboard = await readRoute(service, gameA, "/dashboard");
  assert.deepEqual(dashboard.notifications, expected.notifications);
  assert.equal(dashboard.notificationCount, 1);
  assert.equal(dashboard.implementationStatus, "available");
  assert.equal(dashboard.contracts[0].id, "draft-contract");
  const other = await readRoute(service, gameB);
  assert.equal(other.notifications[0].applicationId, applicationB);
  assert.deepEqual(reads, [gameA.id, gameA.id, gameB.id]);
});

Deno.test("inbox does not query for another game's context, readers without review permission, or paused/archived games", async () => {
  const { service, reads } = makeService([
    fixtureApplication(gameA, applicationA),
  ]);
  for (
    const [game, context] of [
      [gameA, appContext(gameB)],
      [gameA, appContext(gameA, false)],
      [{ ...gameA, status: "disabled" }, appContext()],
      [{ ...gameA, status: "archived" }, appContext()],
    ] as const
  ) {
    assert.deepEqual(
      await readRoute(service, game, "/notifications", context),
      {
        implementationStatus: "not_configured",
        notificationCount: 0,
        notifications: [],
      },
    );
  }
  assert.deepEqual(reads, []);
});

Deno.test("the canonical review dispatch clears the notice on the next read without another write", async () => {
  const { service, reviews } = makeService([
    fixtureApplication(gameA, applicationA),
    fixtureApplication(gameB, applicationB),
  ]);
  assert.equal((await readRoute(service)).notificationCount, 1);
  const suffix = `/economy/loan-applications/${applicationA}/review`;
  type ReviewService = Parameters<
    typeof handleBusinessBankingAdminOperation
  >[0];
  const review = await handleBusinessBankingAdminOperation(
    service as unknown as ReviewService,
    {
      request: new Request(
        `https://example.test/admin-api/games/${gameA.id}${suffix}`,
        {
          method: "POST",
          body: JSON.stringify({
            decision: "decline",
            reason: "Fixture review completed",
            idempotencyKey: "loan-review-notice-1",
          }),
        },
      ),
      gameId: gameA.id,
      staffUserId,
      suffix,
    },
  );
  assert.equal(review.status, 200);
  assert.deepEqual(await readRoute(service), {
    implementationStatus: "available",
    notificationCount: 0,
    notifications: [],
  });
  assert.equal((await readRoute(service, gameB)).notificationCount, 1);
  assert.equal(reviews.length, 1);
});

Deno.test("inbox carries an exact count beyond the bounded list and leaves failures distinguishable from zero", async () => {
  const { service } = makeService(
    Array.from(
      { length: 30 },
      (_, index) =>
        fixtureApplication(
          gameA,
          `lna_${index.toString(16).padStart(32, "0")}`,
        ),
    ),
  );
  const inbox = await readRoute(service);
  assert.equal(inbox.notifications.length, 25);
  assert.equal(inbox.notificationCount, 30);
  const failed = makeService([], true);
  assert.deepEqual(await readRoute(failed.service), {
    implementationStatus: "unavailable",
  });
  const degradedDashboard = await readRoute(
    failed.service,
    gameA,
    "/dashboard",
  );
  assert.equal(degradedDashboard.implementationStatus, "unavailable");
  assert.equal(degradedDashboard.notificationCount, undefined);
  assert.equal(degradedDashboard.contracts[0].id, "draft-contract");
});
