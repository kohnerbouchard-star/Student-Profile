import assert from "node:assert/strict";
import test from "node:test";

import "./admin-v2-banking.test.mjs";
import "./admin-v2-loans-api.test.mjs";
import "./admin-v2-game-lifecycle.test.mjs";

import {
  ADMIN_OVERVIEW_RESOURCE_KEYS,
  createAdminApiClient,
} from "../admin/v2/src/api/admin-api-client.js";
import {
  normalizeOverviewReadModel,
  sanitizeOverviewDisplayValue,
} from "../admin/v2/src/api/overview-read-model.js";
import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../admin/v2/src/core/data-state.js";
import {
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../admin/v2/src/core/error-envelope.js";
import {
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_NAVIGATION_ROUTE_IDS,
  ADMIN_NAVIGATION_ROUTES,
  getAdminNavigationRoute,
  isMigratedAdminRoute,
  normalizeAdminNavigationRouteId,
} from "../admin/v2/src/core/navigation-registry.js";
import {
  createLegacyAdminHandoffUrl,
  readCurrentAdminV2Route,
  resolveAdminRouteBoundary,
} from "../admin/v2/src/core/route-boundary.js";
import { ADMIN_ICON_NAMES } from "../admin/v2/src/components/AdminIcon.js";
import { createOverviewController } from "../admin/v2/src/routes/overview/OverviewController.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const OTHER_INTERNAL_ID = "20000000-0000-4000-8000-000000000002";

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}

function fulfilled(value) {
  return Object.freeze({ status: "fulfilled", value });
}

test("Admin v2 navigation is canonical, unique, permission-bound, and migrates source-owned routes", () => {
  const expectedRouteIds = [
    "overview",
    "players",
    "attendance",
    "market",
    "banking",
    "loans",
    "contracts",
    "business",
    "crafting",
    "store",
    "marketplace",
    "inventory",
    "world-management",
    "news-events",
    "messages",
    "progression",
    "settings",
    "logs",
  ];
  assert.deepEqual(
    ADMIN_NAVIGATION_GROUPS.map(({ id, label }) => ({ id, label })),
    [
      { id: "overview", label: "Overview" },
      { id: "operations", label: "Operations" },
      { id: "finance", label: "Finance" },
      { id: "work", label: "Work" },
      { id: "trade", label: "Trade" },
      { id: "world", label: "World" },
      { id: "engagement", label: "Engagement" },
      { id: "system", label: "System" },
    ],
  );
  assert.deepEqual(ADMIN_NAVIGATION_ROUTE_IDS, expectedRouteIds);
  assert.deepEqual(ADMIN_NAVIGATION_ROUTES.map((route) => route.id), expectedRouteIds);
  assert.deepEqual(
    ADMIN_NAVIGATION_ROUTES.map(({ id, label }) => [id, label]),
    [
      ["overview", "Overview"],
      ["players", "Players"],
      ["attendance", "Attendance"],
      ["market", "Market Monitor"],
      ["banking", "Banking"],
      ["loans", "Loans"],
      ["contracts", "Contracts"],
      ["business", "Business Oversight"],
      ["crafting", "Crafting Operations"],
      ["store", "Store"],
      ["marketplace", "Marketplace"],
      ["inventory", "Inventory"],
      ["world-management", "World Management"],
      ["news-events", "News & Event Monitor"],
      ["messages", "Messages"],
      ["progression", "Progression"],
      ["settings", "Settings"],
      ["logs", "Logs"],
    ],
  );
  assert.deepEqual(
    ADMIN_NAVIGATION_ROUTES.map((route) => [route.id, route.permission.allOf[0]]),
    [
      ["overview", "game.read"],
      ["players", "players.manage"],
      ["attendance", "attendance.manage"],
      ["market", "market.manage"],
      ["banking", "economy.adjust"],
      ["loans", "economy.adjust"],
      ["contracts", "contracts.manage"],
      ["business", "business.manage"],
      ["crafting", "inventory.redeem"],
      ["store", "store.manage"],
      ["marketplace", "marketplace.moderate"],
      ["inventory", "inventory.redeem"],
      ["world-management", "world.manage"],
      ["news-events", "world.manage"],
      ["messages", "messaging.moderate"],
      ["progression", "progression.review"],
      ["settings", "settings.manage"],
      ["logs", "audit.read"],
    ],
  );

  const migratedRoutes = ADMIN_NAVIGATION_ROUTES.filter((route) => route.migrated);
  assert.deepEqual(migratedRoutes.map((route) => route.id), ["overview", "players", "attendance", "market", "banking", "loans", "contracts", "business", "crafting", "store", "marketplace", "inventory", "world-management", "news-events", "messages", "progression", "settings", "logs"]);
  assert.deepEqual(
    ADMIN_NAVIGATION_ROUTES.filter((route) => route.migration === "legacy").map((route) => route.id),
    [],
  );
  assert.deepEqual(
    ADMIN_NAVIGATION_ROUTES.filter((route) => route.migration === "planned").map((route) => route.id),
    [],
  );
  assert.equal(isMigratedAdminRoute("overview"), true);
  assert.equal(isMigratedAdminRoute("players"), true);
  assert.equal(isMigratedAdminRoute("attendance"), true);
  assert.equal(isMigratedAdminRoute("contracts"), true);
  assert.equal(isMigratedAdminRoute("store"), true);
  assert.equal(isMigratedAdminRoute("marketplace"), true);
  assert.equal(isMigratedAdminRoute("inventory"), true);
  assert.equal(isMigratedAdminRoute("market"), true);
  assert.equal(isMigratedAdminRoute("business"), true);
  assert.equal(isMigratedAdminRoute("crafting"), true);
  assert.equal(isMigratedAdminRoute("banking"), true);
  assert.equal(isMigratedAdminRoute("loans"), true);
  assert.equal(isMigratedAdminRoute("world-management"), true);
  assert.equal(isMigratedAdminRoute("news-events"), true);
  assert.equal(isMigratedAdminRoute("messages"), true);
  assert.equal(isMigratedAdminRoute("progression"), true);
  assert.equal(isMigratedAdminRoute("settings"), true);
  assert.equal(isMigratedAdminRoute("logs"), true);

  const market = getAdminNavigationRoute("market");
  const marketplace = getAdminNavigationRoute("marketplace");
  assert.notEqual(market.id, marketplace.id);
  assert.notEqual(market.href, marketplace.href);
  assert.deepEqual(market.permission.allOf, ["market.manage"]);
  assert.deepEqual(marketplace.permission.allOf, ["marketplace.moderate"]);
  assert.equal(market.migration, "v2");
  assert.equal(market.legacyDestination, null);
  assert.equal(marketplace.migration, "v2");
  assert.equal(marketplace.legacyDestination, null);

  const banking = getAdminNavigationRoute("banking");
  assert.equal(banking.groupId, "finance");
  assert.deepEqual(banking.permission.allOf, ["economy.adjust"]);
  assert.equal(banking.migration, "v2");
  assert.equal(banking.legacyDestination, null);

  const loans = getAdminNavigationRoute("loans");
  assert.equal(loans.groupId, "finance");
  assert.deepEqual(loans.permission.allOf, ["economy.adjust"]);
  assert.equal(loans.migration, "v2");
  assert.equal(loans.legacyDestination, null);

  const world = getAdminNavigationRoute("world-management");
  assert.equal(world.label, "World Management");
  assert.equal(world.groupId, "world");
  assert.deepEqual(world.permission.allOf, ["world.manage"]);
  assert.equal(world.migration, "v2");
  assert.equal(world.legacySection, null);

  const newsEvents = getAdminNavigationRoute("news-events");
  assert.equal(newsEvents.label, "News & Event Monitor");
  assert.equal(newsEvents.groupId, "world");
  assert.deepEqual(newsEvents.permission.allOf, ["world.manage"]);
  assert.equal(newsEvents.migration, "v2");
  assert.equal(newsEvents.legacyDestination, null);

  const messages = getAdminNavigationRoute("messages");
  assert.equal(messages.label, "Messages");
  assert.equal(messages.groupId, "engagement");
  assert.deepEqual(messages.permission.allOf, ["messaging.moderate"]);
  assert.equal(messages.migration, "v2");
  assert.equal(messages.legacyDestination, null);

  const progression = getAdminNavigationRoute("progression");
  assert.equal(progression.label, "Progression");
  assert.equal(progression.groupId, "engagement");
  assert.deepEqual(progression.permission.allOf, ["progression.review"]);
  assert.equal(progression.migration, "v2");
  assert.equal(progression.legacyDestination, null);

  const logs = getAdminNavigationRoute("logs");
  assert.equal(logs.label, "Logs");
  assert.equal(logs.groupId, "system");
  assert.deepEqual(logs.permission.allOf, ["audit.read"]);
  assert.equal(logs.migration, "v2");
  assert.equal(logs.legacyDestination, null);

  const routeIds = ADMIN_NAVIGATION_ROUTES.map((route) => route.id);
  const routeHrefs = ADMIN_NAVIGATION_ROUTES.map((route) => route.href);
  const legacyFragments = ADMIN_NAVIGATION_ROUTES
    .map((route) => route.legacyDestination?.fragment)
    .filter(Boolean);
  assert.equal(new Set(routeIds).size, routeIds.length);
  assert.equal(new Set(routeHrefs).size, routeHrefs.length);
  assert.equal(new Set(legacyFragments).size, legacyFragments.length);
  assert.equal(routeIds.includes("portfolio"), false);
  assert.equal(routeIds.includes("account"), false);

  const groupedRoutes = ADMIN_NAVIGATION_GROUPS.flatMap((group) => group.routes);
  assert.deepEqual(groupedRoutes.map((route) => route.id), expectedRouteIds);
  for (const route of ADMIN_NAVIGATION_ROUTES) {
    assert.equal(
      ADMIN_NAVIGATION_GROUPS.filter((group) => group.routes.includes(route)).length,
      1,
      `${route.id} does not belong to exactly one navigation group`,
    );
    assert.equal(route.permission.allOf.length, 1, `${route.id} has no explicit permission`);
    assert.equal(route.permission.anyOf.length, 0);
    assert.ok(ADMIN_ICON_NAMES.includes(route.icon), `${route.id} references a missing icon`);
    if (route.migration === "legacy") {
      assert.ok(route.legacyDestination?.section);
      assert.ok(route.legacyDestination?.fragment);
      assert.ok(route.legacyHref);
    } else {
      assert.equal(route.legacyDestination, null);
      assert.equal(route.legacyHref, null);
    }
  }

  assert.equal(normalizeAdminNavigationRouteId("unknown-or-injected"), "overview");
  assert.ok(Object.isFrozen(ADMIN_NAVIGATION_GROUPS));
  assert.ok(ADMIN_NAVIGATION_ROUTES.every((route) => Object.isFrozen(route)));
  assert.ok(ADMIN_NAVIGATION_ROUTES.every((route) => Object.isFrozen(route.permission)));
});

test("Admin v2 route resolution fails closed and preserves only a validated game selector", () => {
  const locationLike = {
    hash: "#/players?untrusted=true",
    search: `?game=${GAME_ID}&returnTo=https://attacker.invalid&debug=1`,
  };

  assert.equal(readCurrentAdminV2Route(locationLike), "players");
  assert.equal(createLegacyAdminHandoffUrl("players", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("attendance", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("contracts", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("market", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("banking", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("loans", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("overview", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("messages", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("marketplace", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("inventory", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("world-management", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("news-events", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("progression", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("settings", locationLike), null);
  assert.equal(createLegacyAdminHandoffUrl("logs", locationLike), null);
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "players", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("players"),
      moduleKey: "players",
    },
  );
  assert.equal(
    createLegacyAdminHandoffUrl("players", { search: "?game=../../another-game" }),
    null,
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "marketplace", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("marketplace"),
      moduleKey: "marketplace",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "inventory", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("inventory"),
      moduleKey: "inventory",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "world-management", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("world-management"),
      moduleKey: "world-management",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "news-events", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("news-events"),
      moduleKey: "news-events",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "messages", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("messages"),
      moduleKey: "messages",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "progression", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("progression"),
      moduleKey: "progression",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "settings", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("settings"),
      moduleKey: "settings",
    },
  );
  assert.deepEqual(
    resolveAdminRouteBoundary({ routeId: "logs", locationLike }),
    {
      kind: "migrated",
      route: getAdminNavigationRoute("logs"),
      moduleKey: "logs",
    },
  );
  assert.equal(readCurrentAdminV2Route({ hash: "#<script>" }), "overview");
  assert.equal(resolveAdminRouteBoundary({ routeId: "overview" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "players" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "attendance" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "contracts" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "store" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "marketplace" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "inventory" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "market" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "business" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "crafting" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "banking" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "loans" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "world-management" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "news-events" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "messages" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "progression" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "settings" }).kind, "migrated");
  assert.equal(resolveAdminRouteBoundary({ routeId: "logs" }).kind, "migrated");
});

test("Admin data states retain resolved content for refresh failures and ignore old responses", () => {
  let state = createAdminDataState();
  assert.equal(state.status, ADMIN_DATA_STATES.INITIAL_LOADING);
  assert.ok(Object.isFrozen(state));

  state = beginAdminDataLoad(state, { requestVersion: 1 });
  assert.equal(state.status, ADMIN_DATA_STATES.INITIAL_LOADING);

  const firstModel = Object.freeze({ game: { name: "Northreach" } });
  state = resolveAdminDataLoad(state, firstModel, {
    requestVersion: 1,
    updatedAt: 100,
  });
  assert.equal(state.status, ADMIN_DATA_STATES.READY);
  assert.equal(state.data, firstModel);
  assert.equal(state.hasResolved, true);

  state = beginAdminDataLoad(state, { requestVersion: 2 });
  assert.equal(state.status, ADMIN_DATA_STATES.REFRESHING);
  assert.equal(state.data, firstModel);

  const safeError = normalizeAdminError({ status: 503 });
  state = rejectAdminDataLoad(state, safeError, { requestVersion: 2 });
  assert.equal(state.status, ADMIN_DATA_STATES.STALE);
  assert.equal(state.data, firstModel);
  assert.equal(state.error, safeError);
  assert.equal(state.updatedAt, 100);

  const ignored = resolveAdminDataLoad(state, { game: { name: "Old response" } }, {
    requestVersion: 1,
  });
  assert.equal(ignored, state);
  assert.equal(ignored.data, firstModel);

  const empty = resolveAdminDataLoad(beginAdminDataLoad(state, { requestVersion: 3 }), {}, {
    requestVersion: 3,
    empty: true,
  });
  assert.equal(empty.status, ADMIN_DATA_STATES.EMPTY);
});

test("Admin errors expose only the safe envelope and suppress backend diagnostics", () => {
  const rawFailure = {
    status: 500,
    code: "postgres_query_failed",
    message: "SELECT * FROM private.staff_users using service_role",
    stack: "Error at backend/supabase/functions/admin-api/index.ts:99",
    body: {
      requestId: "req-safe_42",
      details: "SUPABASE_SERVICE_ROLE_KEY=never-render-this",
      fieldErrors: {
        name: "duplicate key value violates unique constraint",
        internalUuid: OTHER_INTERNAL_ID,
      },
    },
  };
  const envelope = normalizeAdminError(rawFailure, {
    fieldErrors: rawFailure.body.fieldErrors,
  });

  assert.deepEqual(Object.keys(envelope), [
    "code",
    "userMessage",
    "fieldErrors",
    "retryable",
    "requestId",
    "retryAfterSeconds",
  ]);
  assert.equal(envelope.code, "SERVICE_UNAVAILABLE");
  assert.equal(envelope.userMessage, "The administrator service is temporarily unavailable. Try again shortly.");
  assert.deepEqual(envelope.fieldErrors, { name: "Review this field and try again." });
  assert.equal(envelope.retryable, true);
  assert.equal(envelope.requestId, "req-safe_42");
  assert.equal(envelope.retryAfterSeconds, null);
  assert.equal(isAdminErrorEnvelope(envelope), true);

  const serialized = JSON.stringify(envelope);
  for (const forbidden of [
    "SELECT *",
    "service_role",
    "SUPABASE_SERVICE_ROLE_KEY",
    "backend/supabase",
    OTHER_INTERNAL_ID,
    "unique constraint",
  ]) {
    assert.doesNotMatch(serialized, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  }

  assert.equal(normalizeAdminError({ status: 403, message: "owner mismatch" }).code, "PERMISSION_DENIED");
  const rateLimited = normalizeAdminError({
    status: 429,
    retryAfterSeconds: 7,
    message: rawFailure.message,
  });
  assert.equal(rateLimited.code, "RATE_LIMITED");
  assert.equal(rateLimited.retryable, true);
  assert.equal(rateLimited.retryAfterSeconds, 7);
  assert.equal(JSON.stringify(rateLimited).includes(rawFailure.message), false);
  assert.equal(normalizeAdminError(new TypeError("Failed to fetch"), { networkError: true }).code, "NETWORK_ERROR");
  assert.equal(normalizeAdminError(new DOMException("cancelled", "AbortError")).code, "REQUEST_ABORTED");
});

test("Overview display normalization strips ownership identifiers and preserves authoritative emptiness", () => {
  const displayValue = sanitizeOverviewDisplayValue({
    title: "Public reward",
    ownerId: OTHER_INTERNAL_ID,
    player_id: OTHER_INTERNAL_ID,
    nested: {
      uuid: OTHER_INTERNAL_ID,
      amount: 25,
      note: OTHER_INTERNAL_ID,
      diagnostic: `Internal reference ${OTHER_INTERNAL_ID} must not render`,
    },
  });
  assert.deepEqual(displayValue, {
    title: "Public reward",
    nested: { amount: 25 },
  });

  const model = normalizeOverviewReadModel({
    panels: {
      dashboard: fulfilled({
        data: {
          game: {
            id: GAME_ID,
            ownerId: OTHER_INTERNAL_ID,
            name: "Northreach Classroom Economy",
            status: "active",
            gameCode: "NORTH7",
          },
          totalPlayers: 1,
          attendance: [{
            id: OTHER_INTERNAL_ID,
            playerId: OTHER_INTERNAL_ID,
            displayName: "Alex Morgan",
            status: "present",
          }],
          leaderboard: [{
            id: OTHER_INTERNAL_ID,
            playerId: OTHER_INTERNAL_ID,
            displayName: "Alex Morgan",
            rank: 1,
            netWorth: 250,
          }],
          contracts: [{
            id: OTHER_INTERNAL_ID,
            title: "Supply briefing",
            status: "active",
            targeting: { playerId: OTHER_INTERNAL_ID, cohort: "All players" },
          }],
        },
        error: null,
        meta: { requestId: "req-dashboard" },
      }),
      games: fulfilled({
        data: { games: [{ id: GAME_ID, name: "Northreach Classroom Economy" }] },
        error: null,
        meta: {},
      }),
      notifications: fulfilled({
        data: { notifications: [], notificationCount: 0 },
        error: null,
        meta: {},
      }),
      store: fulfilled({
        data: { items: [] },
        error: null,
        meta: {},
      }),
    },
  });

  assert.equal(model.game.name, "Northreach Classroom Economy");
  assert.equal(model.leaderboard[0].displayName, "Alex Morgan");
  assert.deepEqual(model.contracts[0].targeting, { cohort: "All players" });
  assert.deepEqual(model.notifications, []);
  assert.deepEqual(model.storeItems, []);
  assert.equal(model.emptyPanels.notifications, true);
  assert.equal(model.emptyPanels.store, true);
  assert.equal(model.isEmpty, false);
  assert.equal(JSON.stringify(model).includes(GAME_ID), false);
  assert.equal(JSON.stringify(model).includes(OTHER_INTERNAL_ID), false);
  assert.ok(Object.isFrozen(model));
  assert.ok(Object.isFrozen(model.availablePanels));

  const partialFailure = normalizeOverviewReadModel({
    panels: {
      dashboard: { status: "rejected", reason: normalizeAdminError({ status: 500 }) },
      games: fulfilled({ data: { games: [] }, error: null, meta: {} }),
      notifications: fulfilled({ data: { notifications: [] }, error: null, meta: {} }),
      store: fulfilled({ data: { items: [] }, error: null, meta: {} }),
    },
  });
  assert.equal(partialFailure.availablePanels.dashboard, false);
  assert.equal(partialFailure.leaderboard, null);
  assert.equal(partialFailure.attendance, null);
  assert.equal(partialFailure.isEmpty, false);
});

test("Overview separates unconfigured, unverified, configured-empty, and populated notification data", () => {
  const empty = { notifications: [], notificationCount: 0 };
  const unconfigured = { ...empty, implementationStatus: "not_configured" };
  const rejected = { status: "rejected", reason: normalizeAdminError({ status: 503 }) };
  const read = (notifications, dashboard) => normalizeOverviewReadModel({
    panels: {
      notifications,
      dashboard: fulfilled({ data: dashboard }),
    },
  });

  for (const model of [read(fulfilled({ data: unconfigured }), empty), read(rejected, unconfigured)]) {
    assert.equal(model.notificationImplementationStatus, "not_configured");
    assert.equal(model.notifications, null);
    assert.equal(model.notificationCount, null);
    assert.equal(model.emptyPanels.notifications, null);
    assert.equal(model.availablePanels.notifications, false);
  }

  const oldDashboard = read(rejected, empty);
  assert.equal(oldDashboard.notificationImplementationStatus, null);
  assert.equal(oldDashboard.notifications, null);
  assert.equal(oldDashboard.availablePanels.notifications, false);

  for (const model of [
    read(fulfilled({ data: { ...empty, implementationStatus: "available" } }), unconfigured),
    read(rejected, { ...empty, implementationStatus: "configured" }),
  ]) {
    assert.deepEqual(model.notifications, []);
    assert.equal(model.notificationCount, 0);
    assert.equal(model.emptyPanels.notifications, true);
    assert.equal(model.availablePanels.notifications, true);
  }

  const populated = read(fulfilled({ data: {
    implementationStatus: "available",
    notifications: [{ title: "Attendance review", ownerId: OTHER_INTERNAL_ID }],
    notificationCount: 3,
  } }), unconfigured);
  assert.equal(populated.notifications[0].title, "Attendance review");
  assert.equal(populated.notificationCount, 3);
  assert.equal(populated.emptyPanels.notifications, false);
  assert.equal(JSON.stringify(populated).includes(OTHER_INTERNAL_ID), false);
});

test("Overview keeps only canonical public loan-review action identifiers", () => {
  const applicationId = `lna_${"a".repeat(32)}`;
  const notice = { kind: "loan_application_review", title: "Loan application needs review" };
  const model = normalizeOverviewReadModel({
    panels: {
      notifications: fulfilled({ data: {
        implementationStatus: "available",
        notificationCount: 10,
        notifications: [
          { ...notice, applicationId, href: "https://outside.invalid" },
          { ...notice, applicationId: OTHER_INTERNAL_ID },
          { ...notice, applicationId: [applicationId] },
          { ...notice, applicationId, kind: "unreviewed_kind" },
        ],
      } }),
    },
  });
  assert.equal(model.notificationCount, 10);
  assert.equal(model.notifications[0].applicationId, applicationId);
  assert.equal(model.notifications[0].href, undefined);
  assert.equal(JSON.stringify(model).includes(OTHER_INTERNAL_ID), false);
  assert.ok(model.notifications.slice(1).every((row) => !row.applicationId));
});

test("Overview and its separate notifications reader use the same read-only Admin BFF", async () => {
  const calls = [];
  const rawLeak = "SELECT secret FROM auth.users WITH service_role";
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/store/items")) {
      return jsonResponse({
        data: null,
        error: { code: "postgres_failed", message: rawLeak, details: rawLeak },
        meta: { requestId: "req-store" },
      }, {
        status: 503,
        headers: { "x-request-id": "req-store" },
      });
    }
    return jsonResponse({ data: {}, error: null, meta: {} });
  };
  const client = createAdminApiClient({ fetchImpl, timeoutMs: 1_000 });
  const [result, notifications] = await Promise.all([
    client.readOverview({ gameId: GAME_ID }),
    client.readOverviewNotifications({ gameId: GAME_ID }),
  ]);

  assert.deepEqual(ADMIN_OVERVIEW_RESOURCE_KEYS, ["dashboard", "games", "store"]);
  assert.equal(result.requestVersion, 1);
  assert.equal(result.current, true);
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      `/api/admin/games/${GAME_ID}/dashboard`,
      "/api/admin/games",
      `/api/admin/games/${GAME_ID}/store/items?include=stock,prices,purchaseStats`,
      `/api/admin/games/${GAME_ID}/notifications`,
    ],
  );
  for (const call of calls) {
    assert.equal(call.options.method, "GET");
    assert.equal(call.options.credentials, "include");
    assert.equal(call.options.cache, "no-store");
    assert.equal(call.options.redirect, "error");
    assert.deepEqual(call.options.headers, { Accept: "application/json" });
    assert.equal("Authorization" in call.options.headers, false);
  }
  assert.equal(result.panels.dashboard.status, "fulfilled");
  assert.equal(result.panels.store.status, "rejected");
  assert.equal(isAdminErrorEnvelope(result.panels.store.reason), true);
  assert.equal(result.panels.store.reason.code, "SERVICE_UNAVAILABLE");
  assert.equal(JSON.stringify(result.panels.store.reason).includes(rawLeak), false);
  assert.equal(result.panels.store.reason.requestId, "req-store");

  const invalid = await client.readOverview({ gameId: "../../another-game" });
  assert.equal(invalid.panels.dashboard.status, "rejected");
  assert.equal(invalid.panels.dashboard.reason.code, "GAME_CONTEXT_REQUIRED");
  assert.equal(invalid.panels.store.status, "rejected");
  assert.equal(invalid.panels.store.reason.code, "GAME_CONTEXT_REQUIRED");
  assert.equal(invalid.panels.games.status, "fulfilled");
  assert.equal(result.panels.notifications, undefined);
  assert.equal(notifications.status, "fulfilled");
  const invalidNotifications = await client.readOverviewNotifications({ gameId: "../../another-game" });
  assert.equal(invalidNotifications.status, "rejected");
  assert.equal(invalidNotifications.reason.code, "GAME_CONTEXT_REQUIRED");
});

test("Overview publishes notifications ahead of Dashboard and fences reads started before loan review", async () => {
  const dashboard = Promise.withResolvers();
  const requests = [];
  const counts = [];
  const controller = createOverviewController({
    api: {
      getRequestVersion: () => 0,
      readOverview: () => dashboard.promise,
      cancelOverviewRequest() {},
      readOverviewNotifications({ gameId, signal }) {
        assert.equal(gameId, GAME_ID);
        const pending = Promise.withResolvers();
        requests.push({ ...pending, signal });
        return pending.promise;
      },
    },
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "game.read",
    onNotificationsChange: (model) => counts.push(model?.notificationCount ?? null),
  });
  const notice = (count) => fulfilled({
    data: { implementationStatus: "available", notificationCount: count, notifications: [] },
  });

  const overview = controller.load();
  const first = controller.refreshNotifications();
  assert.equal(controller.refreshNotifications(), first);
  assert.equal(requests.length, 1);
  requests[0].resolve(notice(2));
  const existing = await first;
  assert.deepEqual(counts, [2]);
  assert.equal(controller.getState().status, ADMIN_DATA_STATES.INITIAL_LOADING);

  const old = controller.refreshNotifications();
  const reviewed = controller.refreshNotifications({ afterMutation: true });
  assert.equal(requests[1].signal.aborted, true);
  assert.equal(controller.refreshNotifications(), reviewed);
  requests[2].resolve(notice(1));
  const updated = await reviewed;
  requests[1].resolve(notice(9));
  await old;
  assert.deepEqual(counts, [2, 1]);

  const same = controller.refreshNotifications();
  requests[3].resolve(notice(1));
  assert.equal((await same).data, updated.data);
  assert.deepEqual(counts, [2, 1]);
  assert.notEqual(existing.data, updated.data);

  const outage = controller.refreshNotifications();
  requests[4].resolve(fulfilled({ data: { implementationStatus: "unavailable" } }));
  const stale = await outage;
  assert.equal(stale.status, ADMIN_DATA_STATES.STALE);
  assert.equal(stale.error.retryable, true);
  assert.equal(stale.data, updated.data);

  dashboard.resolve({ current: true, requestVersion: 1, panels: {
    dashboard: { status: "rejected", reason: normalizeAdminError({ status: 503 }) },
  } });
  await overview;
  assert.equal(controller.getState().status, ADMIN_DATA_STATES.FAILED);
  assert.deepEqual(counts, [2, 1]);

  const missingClass = controller.refreshNotifications();
  requests.at(-1).resolve({ status: "rejected", reason: normalizeAdminError({ code: "game_not_found", status: 404 }) });
  const removed = await missingClass;
  assert.equal(removed.error.code, "NOT_FOUND");
  assert.equal(removed.data, null);
  assert.deepEqual(counts, [2, 1, null]);

  const restored = controller.refreshNotifications();
  requests.at(-1).resolve(notice(3));
  await restored;

  const denied = controller.refreshNotifications();
  requests.at(-1).resolve({ status: "rejected", reason: normalizeAdminError({ status: 403 }) });
  const locked = await denied;
  assert.equal(locked.error.code, "PERMISSION_DENIED");
  assert.equal(locked.data, null);
  assert.deepEqual(counts, [2, 1, null, 3, null]);

  const ending = controller.refreshNotifications();
  controller.destroy();
  assert.equal(requests.at(-1).signal.aborted, true);
  requests.at(-1).resolve(notice(4));
  await ending;
  assert.deepEqual(counts, [2, 1, null, 3, null]);
});
