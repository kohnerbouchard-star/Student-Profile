import {
  buildPlayerCapabilityManifest,
  PLAYER_ACTION_CAPABILITY_KEYS,
  PLAYER_CAPABILITY_MANIFEST_VERSION,
  PLAYER_CAPABILITY_SCHEMA_VERSION,
  PLAYER_ROUTE_CAPABILITY_KEYS,
  type PlayerCapabilityEndpointKey,
} from "./playerCapabilityManifestContracts.ts";
import { readPlayerCapabilityManifestRoutePath } from "../api/playerCapabilityManifestRoutePaths.ts";
import { readPlayerBankingPublicRoutePath } from "../../economy/api/playerBankingPublicRoutePaths.ts";
import { readPlayerBankingFxRoutePath } from "../../banking-fx/index.ts";
import { readPlayerSessionLogoutRoutePath } from "../api/playerSessionLogoutRoutePaths.ts";
import { readPlayerWorldRoutePath } from "../../countries/api/playerWorldRoutePaths.ts";
import { parsePlayerWorldRuntimeRoute } from "../../world/api/playerWorldRuntimeRoutePaths.ts";
import { readPlayerContractAcceptanceRoutePath } from "../../contracts/api/playerContractAcceptanceRoutePaths.ts";
import { readPlayerContractRewardHistoryRoutePath } from "../../contracts/api/playerContractRewardHistoryRoutePaths.ts";
import { readPlayerContractPublicListRoutePath } from "../../contracts/api/playerContractPublicListRoutePaths.ts";
import { readPlayerContractPublicSubmitRoutePath } from "../../contracts/api/playerContractPublicSubmitRoutePaths.ts";
import { isPlayerInventoryCraftingAcquisitionsPath, isPlayerInventoryMarketplaceAcquisitionsPath, readPlayerInventoryRoutePath } from "../../inventory/api/playerInventoryRoutePaths.ts";
import { readPlayerInventoryRedemptionRoutePath } from "../../inventory/api/playerInventoryRedemptionRoutePaths.ts";
import { readPlayerMarketplaceRoutePath } from "../../marketplace/api/playerMarketplaceRoutePaths.ts";
import { readPlayerMessageThreadLifecycleRoutePath } from "../../messaging/api/playerMessageThreadLifecycleRoutePaths.ts";
import { readPlayerMessagingRoutePath } from "../../messaging/api/playerMessagingRoutePaths.ts";
import { readPlayerNotificationRoutePath } from "../../notifications/api/playerNotificationRoutePaths.ts";
import { readPlayerStoryDeliveryRoutePath } from "../../notifications/api/playerStoryDeliveryRoutePaths.ts";
import { readPlayerStoryChronicleRoute } from "../../storylines/index.ts";
import { readPlayerStockAssetListRoutePath } from "../../stocks/api/playerStockAssetListRoutePaths.ts";
import { readPlayerStockMarketPublicRoutePath } from "../../stocks/api/playerStockMarketPublicRoutePaths.ts";
import { readPlayerStorePublicRoutePath } from "../../store/api/playerStorePublicRoutePaths.ts";
import { readPlayerBusinessBankingRoutePath } from "../../business-banking/api/playerBusinessBankingRoutePaths.ts";
import { readPlayerBusinessRoutePath } from "../../business/index.ts";
import { readPlayerProgressionRoutePath } from "../../progression/api/playerProgressionRoutePaths.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const BUSINESS_ENDPOINTS = new Set<PlayerCapabilityEndpointKey>([
  "business",
  "businessWorkforce",
  "businessIpos",
  "businessIpoPropose",
  "businessIpoVote",
  "businessIpoSubscribe",
  "businessTreasury",
  "businessTreasuryAccountOpen",
  "businessTreasuryFxQuote",
  "businessTreasuryFxStandard",
  "businessTreasuryFxInstant",
  "businessTreasuryFxCancel",
  "businessStoreQuote",
  "businessStorePurchase",
  "businessCreate",
  "businessFormationPropose",
  "businessFormationRespond",
  "businessFormationActivate",
  "businessProductCreate",
  "businessManufacturingJobs",
  "businessManufacturingStart",
  "businessManufacturingCancel",
  "businessEquipmentInstall",
  "businessStoreOfferCreate",
  "businessStoreOfferStock",
  "businessStoreOfferPublish",
  "businessPrice",
  "businessCandidateHire",
  "businessTerminate",
  "businessStatus",
]);

const BANKING_ENDPOINTS = new Set<PlayerCapabilityEndpointKey>([
  "bankTransfer",
  "savingsTransfer",
  "loans",
  "loanApply",
  "loanRepay",
]);

Deno.test("player capability manifest is generated from the reviewed endpoint allowlist", () => {
  const manifest = buildPlayerCapabilityManifest();
  assertEquals(manifest.schemaVersion, PLAYER_CAPABILITY_SCHEMA_VERSION);
  assertEquals(manifest.manifestVersion, PLAYER_CAPABILITY_MANIFEST_VERSION);
  assertEquals(manifest.service, "classroom-api");
  assertEquals(manifest.servingService, "classroom-api");
  assertEquals(Object.keys(manifest.capabilities.routes), [
    ...PLAYER_ROUTE_CAPABILITY_KEYS,
  ]);
  assertEquals(Object.keys(manifest.capabilities.actions), [
    ...PLAYER_ACTION_CAPABILITY_KEYS,
  ]);

  for (
    const key of [
      "dashboard",
      "profile",
      "news",
      "market",
      "portfolio",
      "contracts",
      "inventory",
      "store",
      "banking",
      "bankingFx",
      "business",
      "loans",
      "world",
      "marketplace",
      "messages",
      "progression",
    ] as const
  ) assertEquals(manifest.capabilities.routes[key], true);

  for (
    const key of [
      "marketWatchlist",
      "notificationsRead",
      "logout",
      "contractAccept",
      "contractSubmit",
      "inventoryUse",
      "marketOrder",
      "storePurchase",
      "storyDeliveryState",
      "arrivalClassSubmit",
      "travelQuote",
      "travelQuoteClose",
      "travelExecute",
      "travelComplete",
      "residencyRequest",
      "bankTransfer",
      "savingsTransfer",
      "bankingFxQuote",
      "bankingFxStandard",
      "bankingFxInstant",
      "bankingFxCancel",
      "businessCreate",
      "businessFormationPropose",
      "businessFormationRespond",
      "businessFormationActivate",
      "businessTreasuryAccountOpen",
      "businessTreasuryFxQuote",
      "businessTreasuryFxStandard",
      "businessTreasuryFxInstant",
      "businessTreasuryFxCancel",
      "businessProductCreate",
      "businessProduction",
      "businessPrice",
      "businessCandidateHire",
      "businessEmployeeTerminate",
      "businessStatus",
      "loanApply",
      "loanRepay",
      "marketplaceListing",
      "marketplaceActivate",
      "marketplacePurchase",
      "marketplaceCancel",
      "marketplaceDispute",
      "messageSearch",
      "messageSend",
      "progressionUnlock",
      "progressionClaim",
    ] as const
  ) assertEquals(manifest.capabilities.actions[key], true);

  assertEquals(manifest.capabilities.actions.messageAttachment, false);
  assertEquals(
    "businessInputPurchase" in manifest.capabilities.actions,
    false,
  );
  assertEquals(
    JSON.stringify(manifest.endpoints).includes('"businessInputPurchase"'),
    false,
  );

  const endpointKeys = manifest.endpoints.map((endpoint) => endpoint.key);
  assertEquals(new Set(endpointKeys).size, endpointKeys.length);
  const marketplacePurchase = manifest.endpoints.find((endpoint) =>
    endpoint.key === "marketplacePurchase"
  );
  assertEquals(marketplacePurchase?.operations, [
    {
      method: "POST",
      pathTemplate: "/players/me/marketplace/listings/:listingId/quotes",
    },
    {
      method: "POST",
      pathTemplate:
        "/players/me/marketplace/reservations/:reservationId/settlements",
    },
  ]);
  const expectedEndpointKeys: readonly PlayerCapabilityEndpointKey[] = [
    "bootstrap",
    "capabilities",
    "banking",
    "contractAccept",
    "contractSubmit",
    "bankingFx",
    "bankingFxHistory",
    "bankingFxOrders",
    "bankingFxQuote",
    "bankingFxStandard",
    "bankingFxInstant",
    "bankingFxCancel",
    "contracts",
    "dashboard",
    "inventoryRedemptions",
    "marketOrder",
    "portfolio",
    "store",
    "storeQuote",
    "storePurchase",
    "storyDeliveries",
    "storyDeliveryStatus",
    "storyDeliveryState",
    "storyChronicle",
    "worldRuntime",
    "arrivalClass",
    "travelQuote",
    "travelExecute",
    "travelComplete",
    "travelReceipt",
    "travelQuoteClose",
    "residencyRequest",
    "marketplace",
    "marketplaceListing",
    "marketplaceActivate",
    "marketplacePurchase",
    "marketplaceCancel",
    "marketplaceDispute",
    "messages",
    "messageThread",
    "messagePolicy",
    "messageSearch",
    "messageFriends",
    "messageThreadCreate",
    "messageSend",
    "messageRead",
    "progression",
    "progressionUnlock",
    "progressionClaim",
    ...BUSINESS_ENDPOINTS,
    ...BANKING_ENDPOINTS,
  ];
  for (const endpoint of expectedEndpointKeys) {
    assertEquals(endpointKeys.includes(endpoint), true);
  }
});

Deno.test("player capability manifest contains no UUID-shaped identifiers", () => {
  const serialized = JSON.stringify(buildPlayerCapabilityManifest());
  if (
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i
      .test(serialized)
  ) {
    throw new Error(`UUID leaked in capability manifest: ${serialized}`);
  }
});

Deno.test("every advertised endpoint path is recognized by the authoritative dispatch boundary", () => {
  const operations = buildPlayerCapabilityManifest().endpoints.flatMap((
    endpoint,
  ) =>
    endpoint.operations.map((operation) => ({
      key: endpoint.key,
      path: operation.pathTemplate
        .replace(":contractKey", "arrival-orientation")
        .replace(":countryCode", "NR")
        .replace(":ticker", "AURA")
        .replace(":itemId", "meal-pass")
        .replace(":requestId", `red_${"a".repeat(32)}`)
        .replace(":listingId", `lst_${"b".repeat(32)}`)
        .replace(":reservationId", `mpr_${"d".repeat(32)}`)
        .replace(":orderId", `ord_${"c".repeat(32)}`)
        .replace(":threadId", `thr_${"a".repeat(32)}`)
        .replace(":deliveryId", `ndl_${"a".repeat(32)}`)
        .replace(":journeyId", `trj_${"a".repeat(32)}`)
        .replace(":quoteId", `trq_${"a".repeat(32)}`)
        .replace(":ipoKey", `bgp_${"a".repeat(32)}`)
        .replace(":formationKey", `bfp_${"f".repeat(32)}`)
        .replace(":businessKey", `biz_${"e".repeat(32)}`)
        .replace(":jobKey", `mfg_${"7".repeat(32)}`)
        .replace(":productKey", `bpr_${"a".repeat(32)}`)
        .replace(":candidateKey", `wfc_${"d".repeat(32)}`)
        .replace(":employeeKey", `emp_${"a".repeat(32)}`)
        .replace(":offerKey", `${endpoint.key.startsWith("businessStoreOffer") ? "sof" : "lop"}_${"a".repeat(32)}`)
        .replace(":loanKey", `lon_${"a".repeat(32)}`)
        .replace(":orderKey", `fxo_${"9".repeat(32)}`)
        .replace(":skillId", "skl_market_literacy_v1")
        .replace(":rewardId", `rwd_${"b".repeat(32)}`)
        .replace(":receiptKey", `spr_${"c".repeat(32)}`),
    }))
  );

  for (const operation of operations) {
    const parsed = operation.key === "bootstrap"
      ? operation.path === "/players/me" ? { kind: "bootstrap" } : null
      : operation.key === "dashboard"
      ? operation.path === "/players/me/game/dashboard"
        ? { kind: "dashboard" }
        : null
      : operation.key === "capabilities"
      ? readPlayerCapabilityManifestRoutePath(operation.path)
      : [
          "worldRuntime",
          "arrivalClass",
          "travelQuote",
          "travelExecute",
          "travelComplete",
          "travelReceipt",
          "travelQuoteClose",
          "residencyRequest",
        ].includes(operation.key)
      ? parsePlayerWorldRuntimeRoute(operation.path)
      : BUSINESS_ENDPOINTS.has(operation.key)
      ? readPlayerBusinessRoutePath(operation.path)
      : BANKING_ENDPOINTS.has(operation.key)
      ? readPlayerBusinessBankingRoutePath(operation.path)
      : operation.key === "banking"
      ? readPlayerBankingPublicRoutePath(operation.path)
      : operation.key.startsWith("bankingFx")
      ? readPlayerBankingFxRoutePath(operation.path)
      : operation.key === "contractAccept"
      ? readPlayerContractAcceptanceRoutePath(operation.path)
      : operation.key === "contractSubmit"
      ? readPlayerContractPublicSubmitRoutePath(operation.path)
      : operation.key === "contractRewardHistory"
      ? readPlayerContractRewardHistoryRoutePath(operation.path)
      : operation.key === "contracts"
      ? readPlayerContractPublicListRoutePath(operation.path)
      : operation.key === "countries" || operation.key === "country" ||
          operation.key === "news"
      ? readPlayerWorldRoutePath(operation.path)
      : operation.key === "market" || operation.key === "marketAsset" ||
          operation.key === "marketWatchlist"
      ? readPlayerStockAssetListRoutePath(operation.path)
      : operation.key === "marketOrder" || operation.key === "portfolio"
      ? readPlayerStockMarketPublicRoutePath(operation.path)
      : operation.key === "store" || operation.key === "storeQuote" ||
          operation.key === "storePurchase"
      ? readPlayerStorePublicRoutePath(operation.path)
      : operation.key === "inventory"
      ? readPlayerInventoryRoutePath(operation.path)
      : operation.key === "inventoryCraftingAcquisitions"
      ? isPlayerInventoryCraftingAcquisitionsPath(operation.path)
        ? { kind: "inventoryCraftingAcquisitions" }
        : null
      : operation.key === "inventoryMarketplaceAcquisitions"
      ? isPlayerInventoryMarketplaceAcquisitionsPath(operation.path)
        ? { kind: "inventoryMarketplaceAcquisitions" }
        : null
      : operation.key === "inventoryRedemptions"
      ? readPlayerInventoryRedemptionRoutePath(operation.path)
      : operation.key === "marketplace" ||
          operation.key === "marketplaceListing" ||
          operation.key === "marketplaceActivate" ||
          operation.key === "marketplacePurchase" ||
          operation.key === "marketplaceCancel" ||
          operation.key === "marketplaceDispute"
      ? readPlayerMarketplaceRoutePath(operation.path)
      : operation.key === "messagePolicy" ||
          operation.key === "messageThreadCreate" ||
          operation.key === "messageFriends"
      ? readPlayerMessageThreadLifecycleRoutePath(operation.path)
      : operation.key === "messages" || operation.key === "messageThread" ||
          operation.key === "messageSearch" ||
          operation.key === "messageSend" ||
          operation.key === "messageRead"
      ? readPlayerMessagingRoutePath(operation.path)
      : operation.key === "progression" ||
          operation.key === "progressionUnlock" ||
          operation.key === "progressionClaim"
      ? readPlayerProgressionRoutePath(operation.path)
      : operation.key === "notifications" ||
          operation.key === "notificationsRead"
      ? readPlayerNotificationRoutePath(operation.path)
      : operation.key === "storyDeliveries" ||
          operation.key === "storyDeliveryStatus" ||
          operation.key === "storyDeliveryState"
      ? readPlayerStoryDeliveryRoutePath(operation.path)
      : operation.key === "storyChronicle"
      ? readPlayerStoryChronicleRoute(operation.path)
      : operation.key === "logout"
      ? readPlayerSessionLogoutRoutePath(operation.path)
      : null;

    if (operation.key === "messageFriends") {
      assertEquals(parsed, { kind: "friends" });
    }

    if (!parsed || ("kind" in parsed && parsed.kind === "malformed")) {
      throw new Error(
        `Advertised endpoint ${operation.key} is not dispatchable: ${operation.path}`,
      );
    }
  }
});

Deno.test("Business Store operations reuse the retained Store capability keys", () => {
  const manifest = buildPlayerCapabilityManifest();
  const storeQuote = manifest.endpoints.find((endpoint) =>
    endpoint.key === "storeQuote"
  );
  const storePurchase = manifest.endpoints.find((endpoint) =>
    endpoint.key === "storePurchase"
  );

  assertEquals(storeQuote?.operations, [
    { method: "POST", pathTemplate: "/players/me/store/quotes" },
    { method: "POST", pathTemplate: "/players/me/store/offer-quotes" },
  ]);
  assertEquals(storePurchase?.operations, [
    { method: "GET", pathTemplate: "/players/me/store/purchases" },
    { method: "POST", pathTemplate: "/players/me/store/purchases" },
    { method: "POST", pathTemplate: "/players/me/store/offer-purchases" },
    { method: "GET", pathTemplate: "/players/me/store/receipts/:receiptKey" },
  ]);
  assertEquals(manifest.capabilities.routes.store, true);
  assertEquals(manifest.capabilities.actions.storePurchase, true);
  assertEquals("storeOfferPurchase" in manifest.capabilities.actions, false);
});

Deno.test("manifest exposes active manufacturing and thread-scoped messaging operations", () => {
  const manifest = buildPlayerCapabilityManifest("player-api");
  const endpoints = new Map<string, readonly unknown[]>(
    manifest.endpoints.map(({ key, operations }) => [key, operations]),
  );
  assertEquals(manifest.service, "classroom-api");
  assertEquals(manifest.servingService, "player-api");
  assertEquals(manifest.capabilities.actions.businessProduction, true);
  assertEquals(endpoints.has("businessProduction"), false);
  assertEquals(endpoints.get("businessManufacturingJobs"), [{
    method: "GET",
    pathTemplate: "/players/me/businesses/:businessKey/manufacturing/jobs",
  }]);
  assertEquals(endpoints.get("businessManufacturingStart"), [{
    method: "POST",
    pathTemplate: "/players/me/businesses/:businessKey/manufacturing/jobs",
  }]);
  assertEquals(endpoints.get("businessManufacturingCancel"), [{
    method: "POST",
    pathTemplate: "/players/me/businesses/:businessKey/manufacturing/jobs/:jobKey/cancel",
  }]);
  assertEquals(endpoints.get("messageRead"), [{
    method: "POST",
    pathTemplate: "/players/me/messages/threads/:threadId/read",
  }]);
  for (const action of ["bankingExport", "chartRange", "marketSearch"] as const) {
    assertEquals(manifest.capabilities.actions[action], false);
  }
});

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`,
    );
  }
}
