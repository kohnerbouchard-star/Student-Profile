import { ROUTES } from "../core/router.js";

export const PLAYER_ACTION_CAPABILITIES = Object.freeze([
  "arrivalClassSubmit",
  "bankingExport",
  "bankTransfer",
  "bankingFxCancel",
  "bankingFxInstant",
  "bankingFxQuote",
  "bankingFxStandard",
  "businessCreate",
  "businessEquipmentInstall",
  "businessStoreOfferCreate",
  "businessStoreOfferStock",
  "businessStoreOfferPublish",
  "businessEmployeeTerminate",
  "businessIpoPropose",
  "businessIpoVote",
  "businessIpoSubscribe",
  "businessFormationActivate",
  "businessFormationPropose",
  "businessFormationRespond",
  "businessCandidateHire",
  "businessPrice",
  "businessProductCreate",
  "businessProduction",
  "businessStatus",
  "businessTreasuryAccountOpen",
  "businessTreasuryFxCancel",
  "businessTreasuryFxInstant",
  "businessTreasuryFxQuote",
  "businessTreasuryFxStandard",
  "chartRange",
  "contractAccept",
  "contractSubmit",
  "craftItem",
  "craftCancel",
  "craftClaim",
  "equipmentEquip",
  "itemEffectUse",
  "itemSalvage",
  "inventoryUse",
  "loanApply",
  "loanRepay",
  "logout",
  "marketOrder",
  "marketSearch",
  "marketWatchlist",
  "marketplaceActivate",
  "marketplaceCancel",
  "marketplaceDispute",
  "marketplaceListing",
  "marketplacePurchase",
  "messageAttachment",
  "messageSearch",
  "messageSend",
  "notificationsRead",
  "progressionClaim",
  "progressionUnlock",
  "residencyRequest",
  "savingsTransfer",
  "storePurchase",
  "storyDeliveryState",
  "travelComplete",
  "travelExecute",
  "travelQuote",
  "travelQuoteClose"
]);

const LOCAL_ACTION_CAPABILITIES = new Set([
  "bankingExport",
  "chartRange",
  "marketSearch"
]);

const ENDPOINT_ACTIONS = Object.freeze({
  ...Object.fromEntries(
    PLAYER_ACTION_CAPABILITIES
      .filter((key) => !["bankingExport", "chartRange", "marketSearch", "messageAttachment", "messageSearch"].includes(key))
      .map((key) => [key, key])
  ),
  arrivalClass: "arrivalClassSubmit",
  businessTerminate: "businessEmployeeTerminate",
  businessManufacturingStart: "businessProduction",
  businessManufacturingCancel: "businessProduction",
  businessStoreQuote: "storePurchase",
  businessStorePurchase: "storePurchase",
  businessStoreWithdrawal: "storePurchase",
  marketplaceSettlement: "marketplacePurchase",
  messageThreadCreate: "messageSend",
  messageRead: "messageSend",
  storeQuote: "storePurchase",
  storeOfferQuote: "storePurchase",
  storeOfferPurchase: "storePurchase",
  storeOfferReceipt: "storePurchase",
  storyDeliveries: "storyDeliveryState"
});

// Some public workflows expose more than one client operation beneath a
// single server-advertised capability descriptor. Keep the manifest check
// bound to that authoritative descriptor instead of requiring a synthetic
// client operation key that the server never advertises.
const ENDPOINT_MANIFEST_KEYS = Object.freeze({
  businessStoreWithdrawal: "businessStorePurchase",
  craftItem: "crafting",
  craftCancel: "craftingJobCancel",
  craftClaim: "craftingJobClaim",
  itemSalvage: "equipmentSalvage",
  inventoryUse: "inventoryRedemptions",
  marketplaceSettlement: "marketplacePurchase"
});

function capabilitySource(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value;
}

function explicitCapability(source, key, group) {
  if (Array.isArray(source[group])) return source[group].includes(key) ? true : undefined;
  const nested = capabilitySource(source[group]);
  if (typeof nested[key] === "boolean") return nested[key];
  if (typeof source[key] === "boolean") return source[key];
  return undefined;
}

function mergedCapability(sources, key, group) {
  for (const source of sources) {
    const value = explicitCapability(source, key, group);
    if (typeof value === "boolean") return value;
  }
  return false;
}

export function resolveCapabilities({ config, session, dashboard }) {
  const sources = [
    capabilitySource(config.capabilities),
    capabilitySource(dashboard?.capabilities),
    capabilitySource(session?.capabilities)
  ];
  const preview = config.usePreviewData === true;
  const routes = Object.fromEntries(ROUTES.map((route) => [
    route,
    route === "dashboard" || route === "profile" || preview
      ? true
      : mergedCapability(sources, route, "routes")
  ]));
  const actions = Object.fromEntries(PLAYER_ACTION_CAPABILITIES.map((action) => [
    action,
    LOCAL_ACTION_CAPABILITIES.has(action) || preview || mergedCapability(sources, action, "actions")
  ]));
  const manifestBound = Array.isArray(session?.capabilityEndpointKeys);
  const endpointKeys = manifestBound
    ? Object.freeze(Object.fromEntries(session.capabilityEndpointKeys
      .filter((key) => typeof key === "string" && key.trim())
      .map((key) => [key.trim(), true])))
    : null;

  return Object.freeze({
    routes: Object.freeze(routes),
    actions: Object.freeze(actions),
    endpointKeys,
  });
}

export function isRouteEnabled(capabilities, route) {
  return route === "dashboard" || route === "profile" || capabilities?.routes?.[route] === true;
}

export function isActionEnabled(capabilities, action) {
  return capabilities?.actions?.[action] === true;
}

export function isEndpointEnabled(capabilities, endpointKey) {
  const action = ENDPOINT_ACTIONS[endpointKey];
  if (!action || !isActionEnabled(capabilities, action)) return false;
  const manifestKey = ENDPOINT_MANIFEST_KEYS[endpointKey] || endpointKey;
  return capabilities?.endpointKeys === null || capabilities?.endpointKeys === undefined ||
    capabilities.endpointKeys?.[manifestKey] === true;
}
