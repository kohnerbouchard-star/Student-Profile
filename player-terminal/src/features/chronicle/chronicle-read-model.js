import { isRouteEnabled } from "../../api/capabilities.js";
import { ApiRequestError } from "../../api/errors.js";
import { parsePlayerInstant } from "../../core/date-time.js";
import { isAwaitingFirstStoryChoice } from "../contracts/contract-read-model.js";
import { isStoryDecisionContract, readStoredStoryPresentation, readStoryContractRef, STORY_OPTION_KEY } from "../contracts/story-presentation.js";

const CONTRACT_KEY = /^[a-z0-9][a-z0-9._-]{1,127}$/u;
const INTERNAL_ID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/iu;
const DELIVERY_ID = /^ndl_[0-9a-f]{32}$/u;
const CASH_RECEIPT = /^schc_[0-9a-f]{32}$/u;
const ROUTE_RECEIPT = /^wrc_[0-9a-f]{32}$/u;
const LOCATION_RECEIPT = /^wlc_[0-9a-f]{32}$/u;
const FX_RECEIPT = /^fxs_[0-9a-f]{32}$/u;
const FX_FIXING = /^fxf_[0-9a-f]{32}$/u;
const MARKET_BULLETIN = /^mnb_[0-9a-f]{64}$/u;
const ROUTE_ID = /^rte_[a-z0-9_]+$/u;
const LOCATION_ID = /^loc_[a-z0-9_]+$/u;
const CASH_AMOUNT = /^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const ZERO_AMOUNT = /^-?0(?:\.0+)?$/u;
const CURRENCY_CODE = /^[A-Z0-9]{3,16}$/u;
const FX_CURRENCY_CODE = /^[A-Z]{3}$/u;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const TIME_ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/u;
const CURSOR = /^[A-Za-z0-9_-]{1,192}$/u;
const EXACT_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const REVIEW_STATES = new Set(["submitted", "revision_requested", "approved", "rejected", "unknown"]);
const ROUTE_STATUSES = new Set(["open", "restricted", "closed"]);
const ROUTE_REASONS = new Set(["normal", "shortage", "meridian_disruption", "war", "recovery"]);
const LOCATION_AVAILABILITY = new Set(["normal", "shortage", "conflict", "closed"]);
const EFFECT_STATES = new Set(["current", "superseded", "unknown"]);

function invalidChroniclePage() {
  return new ApiRequestError("The Story history could not be read safely.", {
    code: "INVALID_RESPONSE", endpointKey: "storyChronicle",
  });
}

function publicText(value, maxLength = 4000) {
  if (typeof value !== "string" || (Number.isFinite(maxLength) && Array.from(value).length > maxLength)
    || INTERNAL_ID.test(value)) return null;
  return value.trim() || null;
}

function exactInstant(value) {
  return typeof value === "string" && EXACT_INSTANT.test(value) && Number.isFinite(parsePlayerInstant(value));
}

function exactRecordInstant(value) {
  return exactInstant(value) && new Date(Date.parse(value)).toISOString().slice(0, 23) === value.slice(0, 23);
}

function normalizedChoice(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalidChroniclePage();
  const { decisionKey, contractKey, optionKey, version, decidedAt, reviewState, trustAdjustmentRecorded } = raw;
  if (typeof decisionKey !== "string" || !STORY_OPTION_KEY.test(decisionKey) ||
    typeof contractKey !== "string" || !CONTRACT_KEY.test(contractKey) || INTERNAL_ID.test(contractKey) ||
    typeof optionKey !== "string" || !STORY_OPTION_KEY.test(optionKey) ||
    !Number.isSafeInteger(version) || version < 1 ||
    !exactInstant(decidedAt) ||
    !REVIEW_STATES.has(reviewState) || typeof trustAdjustmentRecorded !== "boolean") {
    throw invalidChroniclePage();
  }
  const presentation = readStoredStoryPresentation(raw.presentation);
  return {
    decisionKey, contractKey, optionKey, version, decidedAt, reviewState, trustAdjustmentRecorded,
    presentation: presentation?.decisionKey === decisionKey && presentation.options.some((option) => option.optionKey === optionKey)
      ? presentation : null,
    explanation: publicText(raw.explanation),
    feedback: publicText(raw.feedback),
    rewardIssuedAt: Number.isFinite(parsePlayerInstant(raw.rewardIssuedAt)) ? raw.rewardIssuedAt : null,
  };
}

function normalizedDelivery(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalidChroniclePage();
  const { deliveryId, deliveredAt, seenAt, acknowledgedAt, dismissedAt, requiresAcknowledgement, awaitingAcknowledgement } = raw;
  const title = publicText(raw.title);
  if (typeof deliveryId !== "string" || !DELIVERY_ID.test(deliveryId) || !title || !exactInstant(deliveredAt) ||
    ![seenAt, acknowledgedAt, dismissedAt].every((value) => value === null || exactInstant(value)) ||
    typeof requiresAcknowledgement !== "boolean" || typeof awaitingAcknowledgement !== "boolean" ||
    (awaitingAcknowledgement && (!requiresAcknowledgement || acknowledgedAt !== null || dismissedAt !== null))) {
    throw invalidChroniclePage();
  }
  return {
    deliveryId, title, summary: publicText(raw.summary), deliveredAt, seenAt, acknowledgedAt, dismissedAt,
    requiresAcknowledgement, awaitingAcknowledgement,
  };
}

function choiceIdentity(choice) {
  return `${choice.decisionKey}:${choice.version}`;
}

function normalizedCashReceipt(raw) {
  const { receiptId, signedAmount, currencyCode, postedAt } = raw ?? {};
  if (typeof receiptId !== "string" || !CASH_RECEIPT.test(receiptId) ||
    typeof signedAmount !== "string" || !CASH_AMOUNT.test(signedAmount) || ZERO_AMOUNT.test(signedAmount) ||
    typeof currencyCode !== "string" || !CURRENCY_CODE.test(currencyCode) ||
    !exactRecordInstant(postedAt)) {
    throw invalidChroniclePage();
  }
  return { receiptId, signedAmount, currencyCode, postedAt };
}

function normalizedRouteReceipt(raw) {
  const { receiptId, routeId, fromLocationId, toLocationId, fromLocationName, toLocationName,
    appliedStatus, reason, costMultiplierBasisPoints, durationMultiplierBasisPoints, appliedAt, effectState } = raw ?? {};
  if (typeof receiptId !== "string" || !ROUTE_RECEIPT.test(receiptId) ||
    typeof routeId !== "string" || !ROUTE_ID.test(routeId) ||
    ![fromLocationId, toLocationId].every((id) => typeof id === "string" && LOCATION_ID.test(id)) || fromLocationId === toLocationId ||
    ![fromLocationName, toLocationName].every((name) => name === null || typeof name === "string") ||
    !ROUTE_STATUSES.has(appliedStatus) || !ROUTE_REASONS.has(reason) || !EFFECT_STATES.has(effectState) ||
    ![costMultiplierBasisPoints, durationMultiplierBasisPoints].every((value) => Number.isSafeInteger(value) && value >= 1000 && value <= 50000) ||
    !exactRecordInstant(appliedAt)) throw invalidChroniclePage();
  return {
    receiptId, routeId, fromLocationId, toLocationId, fromLocationName: publicText(fromLocationName, 180),
    toLocationName: publicText(toLocationName, 180), appliedStatus, reason,
    costMultiplierBasisPoints, durationMultiplierBasisPoints, appliedAt, effectState,
  };
}

function normalizedLocationReceipt(raw) {
  const { receiptId, locationId, locationName, appliedAvailability, appliedAt, effectState } = raw ?? {};
  if (typeof receiptId !== "string" || !LOCATION_RECEIPT.test(receiptId) ||
    typeof locationId !== "string" || !LOCATION_ID.test(locationId) ||
    (locationName !== null && typeof locationName !== "string") ||
    !LOCATION_AVAILABILITY.has(appliedAvailability) || !EFFECT_STATES.has(effectState) || !exactRecordInstant(appliedAt)) {
    throw invalidChroniclePage();
  }
  const name = publicText(locationName, 180);
  return { receiptId, locationId, locationName: name && !LOCATION_ID.test(name.toLowerCase()) ? name : null,
    appliedAvailability, appliedAt, effectState };
}

function normalizedLinkedChoice(raw) {
  const { contractKey, state, deadlineAt, expiresAt } = raw ?? {};
  const title = publicText(raw?.title);
  const storyContractRef = readStoryContractRef(raw?.storyContractRef);
  if (!isStoryDecisionContract(contractKey) || !storyContractRef || !title ||
    ![deadlineAt, expiresAt].every((value) => value === null || Number.isFinite(parsePlayerInstant(value)))) {
    throw invalidChroniclePage();
  }
  if (state === "pending" && raw.choice === null) {
    return { contractKey, title, state, storyContractRef, deadlineAt, expiresAt, choice: null };
  }
  if (state !== "saved") throw invalidChroniclePage();
  const choice = normalizedChoice(raw.choice);
  if (choice.contractKey !== contractKey) throw invalidChroniclePage();
  return { contractKey, title, state, storyContractRef, deadlineAt, expiresAt, choice };
}

function isNamedTimeZone(value) {
  if (typeof value !== "string" || value.length > 128 || !TIME_ZONE.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function normalizedFxReceipt(raw) {
  const { receiptId, authorizedAt, eligibleAt, currencyCodes, fixing } = raw ?? {};
  if (typeof receiptId !== "string" || !FX_RECEIPT.test(receiptId) || !exactRecordInstant(authorizedAt) ||
    !exactRecordInstant(eligibleAt) || !Array.isArray(currencyCodes) || !currencyCodes.length ||
    !currencyCodes.every((code, index) => typeof code === "string" && FX_CURRENCY_CODE.test(code) && code !== "ECO" &&
      (index === 0 || currencyCodes[index - 1] < code))) throw invalidChroniclePage();
  if (fixing === null) return { receiptId, authorizedAt, eligibleAt, currencyCodes, fixing };
  const { publicId, effectiveAt, localDate, timeZone } = fixing ?? {};
  if (typeof publicId !== "string" || !FX_FIXING.test(publicId) || !exactRecordInstant(effectiveAt) ||
    effectiveAt < authorizedAt || effectiveAt < eligibleAt ||
    typeof localDate !== "string" || !LOCAL_DATE.test(localDate) || !exactRecordInstant(`${localDate}T00:00:00.000000Z`) ||
    !isNamedTimeZone(timeZone)) throw invalidChroniclePage();
  return { receiptId, authorizedAt, eligibleAt, currencyCodes, fixing: { publicId, effectiveAt, localDate, timeZone } };
}

const receiptIdentity = ({ receiptId }) => receiptId;

function normalizedMarketBulletin(raw) {
  const { receiptId, postedAt } = raw ?? {};
  const headline = publicText(raw?.headline, Number.POSITIVE_INFINITY);
  const explanation = publicText(raw?.explanation, Number.POSITIVE_INFINITY);
  if (typeof receiptId !== "string" || !MARKET_BULLETIN.test(receiptId)
    || !exactRecordInstant(postedAt) || !headline || !explanation) throw invalidChroniclePage();
  return { receiptId, headline, explanation, postedAt };
}

const CHRONICLE_ROWS = Object.freeze({
  choices: { normalize: normalizedChoice, identify: choiceIdentity },
  deliveries: { normalize: normalizedDelivery, identify: ({ deliveryId }) => deliveryId },
  cash: { normalize: normalizedCashReceipt, identify: receiptIdentity },
  routes: { normalize: normalizedRouteReceipt, identify: receiptIdentity },
  locations: { normalize: normalizedLocationReceipt, identify: receiptIdentity },
  linked: { normalize: normalizedLinkedChoice, identify: ({ storyContractRef }) => storyContractRef },
  fx: { normalize: normalizedFxReceipt, identify: receiptIdentity },
  bulletins: { normalize: normalizedMarketBulletin, identify: receiptIdentity },
});

export function normalizeChroniclePage(raw, { section, filter } = {}) {
  const key = Object.hasOwn(CHRONICLE_ROWS, section) ? section : "choices";
  const { normalize, identify } = CHRONICLE_ROWS[key];
  const rows = raw?.[key];
  if (raw?.ok !== true || !Array.isArray(rows) || rows.length > 50 ||
    (key === "linked" && raw.nextCursor !== null) ||
    (raw.nextCursor !== null && (typeof raw.nextCursor !== "string" || !CURSOR.test(raw.nextCursor) || !rows.length))) {
    throw invalidChroniclePage();
  }
  const items = rows.map(normalize);
  if (new Set(items.map(identify)).size !== items.length ||
    (key === "linked" && new Set(items.map(({ contractKey }) => contractKey)).size !== items.length) ||
    (key === "deliveries" && filter === "required" && items.some((item) => !item.awaitingAcknowledgement))) throw invalidChroniclePage();
  return { [key]: items, nextCursor: raw.nextCursor };
}

export function applyChronicleDeliveryEligibility(page, filter, unavailable) {
  const rows = page?.deliveries;
  const isIneligible = (row) => row.awaitingAcknowledgement && unavailable.has(row.deliveryId);
  if (!rows?.some(isIneligible)) return page;
  return {
    ...page,
    deliveries: filter === "required" ? rows.filter((row) => !isIneligible(row))
      : rows.map((row) => isIneligible(row) ? { ...row, awaitingAcknowledgement: false } : row),
  };
}

export function unavailableChronicleDeliveryReference(detail) {
  return ["expired", "prerequisite_pending"].includes(detail?.eligibility) && typeof detail.deliveryId === "string"
    && DELIVERY_ID.test(detail.deliveryId) ? detail.deliveryId : "";
}

export function appendChroniclePage(current, page) {
  const requested = current.nextCursor;
  const consumedCursors = [...(current.consumedCursors || []), requested];
  if (page.nextCursor && consumedCursors.includes(page.nextCursor)) throw invalidChroniclePage();
  const key = Object.keys(CHRONICLE_ROWS).find((section) => Array.isArray(current[section]));
  if (!key || !Array.isArray(page[key])) throw invalidChroniclePage();
  const { identify } = CHRONICLE_ROWS[key];
  const seen = new Set(current[key].map(identify));
  const added = page[key].filter((item) => !seen.has(identify(item)));
  if (page.nextCursor && !added.length) throw invalidChroniclePage();
  return { [key]: [...current[key], ...added], nextCursor: page.nextCursor, consumedCursors };
}

export const INITIAL_CHRONICLE_VIEW = Object.freeze({ section: "choices", filter: "all", lanes: Object.freeze({}) });

export function chronicleLaneKey({ section, filter }) {
  return section === "deliveries" ? filter : section;
}

export function canReadPendingStoryChoices(capabilities) {
  return isRouteEnabled(capabilities, "contracts") &&
    (capabilities.endpointKeys == null || capabilities.endpointKeys.contracts === true);
}

export function readPendingStoryChoices(contracts) {
  const candidates = contracts.items.filter(isAwaitingFirstStoryChoice);
  const pendingChoices = candidates.filter((contract) => contract.interaction.presentation)
    .map(({ id, title, storyContractRef }) => ({ contractKey: id, title, ...(storyContractRef ? { storyContractRef } : {}) }));
  return { pendingChoices, unavailablePresentation: pendingChoices.length < candidates.length };
}
