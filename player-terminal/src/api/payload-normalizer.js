import { ApiRequestError } from "./errors.js";
import { readStoryContractRef } from "../features/contracts/story-presentation.js";
import { canonicalMarketFundingAmount, canonicalMarketTradePrice } from "../features/market/market-values.js";

const NUMBER_RULES = Object.freeze({
  amount: Object.freeze({ min: 0.01, max: 1_000_000_000_000 }),
  durationHours: Object.freeze({ min: 1, max: 8760 }),
  limitPrice: Object.freeze({ min: 0.000001, max: 1_000_000_000_000 }),
  price: Object.freeze({ min: 0.000001, max: 1_000_000_000_000 }),
  quantity: Object.freeze({ min: 1, max: 1_000_000 }),
  unitPrice: Object.freeze({ min: 0.000001, max: 1_000_000_000_000 })
});
const MAX_TEXT = 4000;
const IDENTIFIER_KEY = /(?:Id|Ids)$/;
const PUBLIC_THREAD_ID = /^thr_[0-9a-f]{32}$/;
const PUBLIC_PLAYER_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_LOCATION_ID = /^loc_[a-z0-9_]+$/;
const PUBLIC_QUOTE_ID = /^trq_[0-9a-f]{32}$/;
const PUBLIC_STOCK_BUY_QUOTE_KEY = /^sbq_[0-9a-f]{32}$/;
const PUBLIC_JOURNEY_ID = /^trj_[0-9a-f]{32}$/;
const PUBLIC_BANK_ACCOUNT_KEY = /^bac_[0-9a-f]{32}$/;
const MARKET_TICKER = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
const COUNTRY_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const TOKEN = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const STORY_OPTION = /^[a-z0-9_]{2,80}$/;
const STORY_PRESENTATION_VERSION = /^stp_[0-9a-f]{64}$/;
const TRAVEL_MODES = new Set(["land", "sea", "air", "meridian"]);

function invalidPayload(endpointKey, field) {
  return new ApiRequestError(`Enter a valid value for ${field}.`, { code: "INVALID_REQUEST", endpointKey });
}

function normalizeString(key, value, endpointKey) {
  const clean = String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (IDENTIFIER_KEY.test(key) && clean.length > 160) throw invalidPayload(endpointKey, key);
  if (key === "submissionUrl" && clean) {
    try {
      const url = new URL(clean);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("unsupported protocol");
      return url.href.slice(0, 2048);
    } catch {
      throw invalidPayload(endpointKey, key);
    }
  }
  return clean.slice(0, IDENTIFIER_KEY.test(key) ? 160 : MAX_TEXT);
}

function messageText(value, endpointKey) {
  const text = normalizeString("body", value, endpointKey);
  if (!text) throw invalidPayload(endpointKey, "body");
  return text;
}
function requirePattern(value, pattern, endpointKey, field) {
  const clean = normalizeString(field, value, endpointKey).toLowerCase();
  if (!pattern.test(clean)) throw invalidPayload(endpointKey, field);
  return clean;
}
function normalizeArrivalAnswers(raw, endpointKey) {
  if (!Array.isArray(raw) || raw.length < 6 || raw.length > 8) throw invalidPayload(endpointKey, "answers");
  const questionIds = new Set();
  return raw.map((answer) => {
    if (!answer || typeof answer !== "object" || Array.isArray(answer)) throw invalidPayload(endpointKey, "answers");
    const questionId = requirePattern(answer.questionId, TOKEN, endpointKey, "questionId");
    const optionId = requirePattern(answer.optionId, TOKEN, endpointKey, "optionId");
    if (questionIds.has(questionId)) throw invalidPayload(endpointKey, "answers");
    questionIds.add(questionId);
    return Object.freeze({ questionId, optionId });
  });
}
function normalizeContractChoiceAnswers(raw, endpointKey) {
  const answers = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith("contractChoice-")) continue;
    const questionKey = requirePattern(key.slice("contractChoice-".length), TOKEN, endpointKey, "questionKey");
    const optionKey = requirePattern(value, TOKEN, endpointKey, "optionKey");
    answers.push(Object.freeze({ questionKey, optionKey }));
  }
  if (answers.length > 50) throw invalidPayload(endpointKey, "answers");
  return answers;
}

function positiveNumber(value, endpointKey, field, { integer = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || (integer && !Number.isSafeInteger(number))) {
    throw invalidPayload(endpointKey, field);
  }
  return number;
}

function nonNegativeInteger(value, endpointKey, field) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw invalidPayload(endpointKey, field);
  return number;
}

function marketTicker(value, endpointKey) {
  const ticker = normalizeString("ticker", value, endpointKey).toUpperCase();
  if (!MARKET_TICKER.test(ticker)) throw invalidPayload(endpointKey, "ticker");
  return ticker;
}

function bankAccountKey(value, endpointKey, field) {
  return requirePattern(value, PUBLIC_BANK_ACCOUNT_KEY, endpointKey, field);
}

export function hasMarketOrderDecimalTerms(raw) {
  return Object.hasOwn(raw, "expectedPriceDecimal") ||
    Object.keys(raw).some((key) => /^targetAmountDecimal[1-3]?$/u.test(key)) ||
    (Array.isArray(raw.allocations) && raw.allocations.some((row) => row && Object.hasOwn(row, "targetAmountDecimal")));
}

function normalizeExactMarketOrder(raw, action, endpointKey) {
  if (action !== "create_buy_quote" && action !== "settle_sell") throw invalidPayload(endpointKey, "action");
  if (Object.hasOwn(raw, "expectedPrice") || Object.keys(raw).some((key) => /^targetAmount(?:Decimal)?[1-3]?$/u.test(key))) {
    throw invalidPayload(endpointKey, "trade terms");
  }

  const expectedPriceDecimal = canonicalMarketTradePrice(raw.expectedPriceDecimal);
  if (expectedPriceDecimal === null) throw invalidPayload(endpointKey, "expected price");
  if (typeof raw.quantity !== "number" && typeof raw.quantity !== "string") throw invalidPayload(endpointKey, "quantity");
  const quantity = positiveNumber(raw.quantity, endpointKey, "quantity");
  if (quantity >= 1_000_000 || Number(quantity.toFixed(4)) !== quantity) throw invalidPayload(endpointKey, "quantity");
  if (typeof raw.expectedTickIndex !== "number" &&
    (typeof raw.expectedTickIndex !== "string" || !/^[0-9]+$/u.test(raw.expectedTickIndex))) {
    throw invalidPayload(endpointKey, "expectedTickIndex");
  }
  const terms = {
    action,
    ticker: marketTicker(raw.ticker, endpointKey),
    quantity,
    expectedPriceDecimal,
    expectedTickIndex: nonNegativeInteger(raw.expectedTickIndex, endpointKey, "expectedTickIndex")
  };
  if (action === "settle_sell") {
    if (Object.hasOwn(raw, "allocations")) throw invalidPayload(endpointKey, "funding allocation");
    return { ...terms, destinationAccountKey: bankAccountKey(raw.destinationAccountKey, endpointKey, "destinationAccountKey") };
  }

  if (!Array.isArray(raw.allocations) || !raw.allocations.length || raw.allocations.length > 3) {
    throw invalidPayload(endpointKey, "funding allocation");
  }
  const seen = new Set();
  const allocations = Array.from(raw.allocations, (row, offset) => {
    const field = `funding allocation ${offset + 1}`;
    if (!row || typeof row !== "object" || Array.isArray(row) || Object.hasOwn(row, "targetAmount")) {
      throw invalidPayload(endpointKey, field);
    }
    const sourceAccountKey = bankAccountKey(row.sourceAccountKey, endpointKey, field);
    const targetAmountDecimal = canonicalMarketFundingAmount(row.targetAmountDecimal);
    if (seen.has(sourceAccountKey) || targetAmountDecimal === null) throw invalidPayload(endpointKey, field);
    seen.add(sourceAccountKey);
    return { sourceAccountKey, targetAmountDecimal };
  });
  return { ...terms, allocations };
}

function normalizeMarketOrder(raw, endpointKey) {
  const action = normalizeString("action", raw.action, endpointKey).toLowerCase();
  if (hasMarketOrderDecimalTerms(raw)) return normalizeExactMarketOrder(raw, action, endpointKey);
  if (action === "settle_buy_quote") {
    return {
      action,
      quoteKey: requirePattern(raw.quoteKey, PUBLIC_STOCK_BUY_QUOTE_KEY, endpointKey, "quoteKey")
    };
  }

  const common = {
    ticker: marketTicker(raw.ticker, endpointKey),
    quantity: positiveNumber(raw.quantity, endpointKey, "quantity"),
    expectedPrice: positiveNumber(raw.expectedPrice, endpointKey, "expectedPrice"),
    expectedTickIndex: nonNegativeInteger(raw.expectedTickIndex, endpointKey, "expectedTickIndex")
  };
  if (action === "create_buy_quote" || action === "buy_now") {
    const allocations = [];
    const seen = new Set();
    const rawAllocations = Array.isArray(raw.allocations)
      ? raw.allocations
      : Array.from({ length: 3 }, (_, offset) => ({
        sourceAccountKey: raw[`sourceAccountKey${offset + 1}`],
        targetAmount: raw[`targetAmount${offset + 1}`]
      }));
    for (const [offset, row] of rawAllocations.entries()) {
      const index = offset + 1;
      const keyValue = row?.sourceAccountKey;
      const amountValue = row?.targetAmount;
      const hasKey = String(keyValue || "").trim().length > 0;
      const hasAmount = String(amountValue || "").trim().length > 0;
      if (!hasKey && !hasAmount) continue;
      if (!hasKey || !hasAmount) throw invalidPayload(endpointKey, `funding allocation ${index}`);
      const sourceAccountKey = bankAccountKey(keyValue, endpointKey, `sourceAccountKey${index}`);
      if (seen.has(sourceAccountKey)) throw invalidPayload(endpointKey, `sourceAccountKey${index}`);
      seen.add(sourceAccountKey);
      allocations.push({
        sourceAccountKey,
        targetAmount: positiveNumber(amountValue, endpointKey, `targetAmount${index}`)
      });
    }
    if (!allocations.length || allocations.length > 3) throw invalidPayload(endpointKey, "funding allocation");
    return { action, ...common, allocations };
  }
  if (action === "settle_sell") {
    return {
      action,
      ...common,
      destinationAccountKey: bankAccountKey(raw.destinationAccountKey, endpointKey, "destinationAccountKey")
    };
  }
  throw invalidPayload(endpointKey, "action");
}

export function normalizeWritePayload(endpointKey, raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalidPayload(endpointKey, "request");
  if (endpointKey === "progressionUnlock" || endpointKey === "progressionClaim") return {};
  if (endpointKey === "businessEquipmentInstall") return {
    equipmentKey: requirePattern(raw.equipmentKey, /^eqp_[0-9a-f]{32}$/, endpointKey, "equipmentKey"),
  };
  if (endpointKey === "businessStoreOfferCreate") return {
    itemKey: requirePattern(raw.itemKey, /^[a-z0-9_-]{1,64}$/, endpointKey, "itemKey"),
    unitPrice: positiveNumber(raw.unitPrice, endpointKey, "unitPrice"),
  };
  if (endpointKey === "businessStoreOfferStock" || endpointKey === "businessStoreOfferPublish") return {
    offerKey: requirePattern(raw.offerKey, /^sof_[0-9a-f]{32}$/, endpointKey, "offerKey"),
    expectedOfferVersion: positiveNumber(raw.expectedOfferVersion, endpointKey, "expectedOfferVersion", { integer: true }),
    ...(endpointKey === "businessStoreOfferStock" ? {
      quantity: positiveNumber(raw.quantity, endpointKey, "quantity", { integer: true }),
    } : {}),
  };
  if (endpointKey === "marketOrder") return normalizeMarketOrder(raw, endpointKey);
  if (endpointKey === "arrivalClass") return { answers: normalizeArrivalAnswers(raw.answers, endpointKey) };
  if (endpointKey === "travelQuote") {
    const allowedModes = Array.isArray(raw.allowedModes) ? [...new Set(raw.allowedModes.map((mode) => String(mode).trim().toLowerCase()))] : [];
    if (!allowedModes.length || allowedModes.length > 4 || allowedModes.some((mode) => !TRAVEL_MODES.has(mode))) throw invalidPayload(endpointKey, "allowedModes");
    return { toLocationId: requirePattern(raw.toLocationId, PUBLIC_LOCATION_ID, endpointKey, "toLocationId"), allowedModes };
  }
  if (endpointKey === "travelQuoteClose") return {};
  if (endpointKey === "travelExecute") return { quoteId: requirePattern(raw.quoteId, PUBLIC_QUOTE_ID, endpointKey, "quoteId") };
  if (endpointKey === "travelComplete") return { journeyId: requirePattern(raw.journeyId, PUBLIC_JOURNEY_ID, endpointKey, "journeyId") };
  if (endpointKey === "residencyRequest") {
    const expectedRevision = Number(raw.expectedRevision);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw invalidPayload(endpointKey, "expectedRevision");
    return { countryId: requirePattern(raw.countryId, COUNTRY_ID, endpointKey, "countryId"), expectedRevision };
  }
  if (endpointKey === "storyDeliveryState") {
    const action = normalizeString("action", raw.action, endpointKey).toLowerCase();
    if (!new Set(["seen", "dismissed", "acknowledged"]).has(action)) throw invalidPayload(endpointKey, "action");
    return { action };
  }
  if (endpointKey === "messageSend") return { body: messageText(raw.body, endpointKey) };
  if (endpointKey === "messageRead") {
    const threadId = normalizeString("threadId", raw.threadId, endpointKey).toLowerCase();
    if (!PUBLIC_THREAD_ID.test(threadId)) throw invalidPayload(endpointKey, "threadId");
    return { threadId };
  }
  if (endpointKey === "messageThreadCreate") {
    const recipientPlayerId = normalizeString("recipientPlayerId", raw.recipientPlayerId, endpointKey);
    const title = normalizeString("title", raw.title, endpointKey);
    if (!PUBLIC_PLAYER_ID.test(recipientPlayerId) || UUID.test(recipientPlayerId)) throw invalidPayload(endpointKey, "recipientPlayerId");
    if (!title || title.length > 160) throw invalidPayload(endpointKey, "title");
    return { recipientPlayerId, title, body: messageText(raw.body, endpointKey) };
  }
  if (endpointKey === "contractAccept") return {};
  if (endpointKey === "contractSubmit") {
    if ([raw.storyOption, raw.storyRationale, raw.storyPresentationVersion, raw.storyContractRef].some((value) => value !== undefined)) {
      const optionKey = requirePattern(raw.storyOption, STORY_OPTION, endpointKey, "storyOption");
      const rationale = normalizeString("storyRationale", raw.storyRationale, endpointKey);
      if (rationale.length < 20) throw invalidPayload(endpointKey, "storyRationale");
      const presentationVersion = raw.storyPresentationVersion;
      if (presentationVersion !== undefined
        && (typeof presentationVersion !== "string" || presentationVersion.length !== 68 || !STORY_PRESENTATION_VERSION.test(presentationVersion))) {
        throw invalidPayload(endpointKey, "storyPresentationVersion");
      }
      const storyContractRef = readStoryContractRef(raw.storyContractRef);
      if (raw.storyContractRef !== undefined && !storyContractRef) {
        throw invalidPayload(endpointKey, "storyContractRef");
      }
      return {
        evidencePayload: { storyDecision: {
          optionKey, rationale, ...(presentationVersion === undefined ? {} : { presentationVersion }),
        } },
        ...(storyContractRef ? { storyContractRef } : {}),
      };
    }
    const answers = normalizeContractChoiceAnswers(raw, endpointKey);
    if (answers.length) {
      const evidencePayload = { answers };
      if (raw.submissionUrl !== undefined && raw.submissionUrl !== null && raw.submissionUrl !== "") evidencePayload.submissionUrl = normalizeString("submissionUrl", raw.submissionUrl, endpointKey);
      if (raw.note !== undefined && raw.note !== null && raw.note !== "") evidencePayload.note = normalizeString("note", raw.note, endpointKey);
      return { evidencePayload };
    }
    const payload = {};
    if (raw.submissionUrl !== undefined && raw.submissionUrl !== null && raw.submissionUrl !== "") payload.submissionUrl = normalizeString("submissionUrl", raw.submissionUrl, endpointKey);
    if (raw.note !== undefined && raw.note !== null && raw.note !== "") payload.note = normalizeString("note", raw.note, endpointKey);
    return payload;
  }
  const payload = {};
  for (const [key, value] of Object.entries(raw).slice(0, 80)) {
    if (value === undefined || value === null || value === "") continue;
    const rule = NUMBER_RULES[key];
    if (rule) {
      const number = Number(value);
      if (!Number.isFinite(number) || number < rule.min || number > rule.max) throw invalidPayload(endpointKey, key);
      payload[key] = number;
      continue;
    }
    if (Array.isArray(value)) {
      payload[key] = value.slice(0, 500).map((item) => normalizeString(key, item, endpointKey)).filter(Boolean);
      continue;
    }
    if (typeof value === "string") payload[key] = normalizeString(key, value, endpointKey);
    else if (typeof value === "boolean") payload[key] = value;
  }
  return payload;
}
