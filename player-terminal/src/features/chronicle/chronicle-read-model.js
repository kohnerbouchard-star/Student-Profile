import { ApiRequestError } from "../../api/errors.js";
import { parsePlayerInstant } from "../../core/date-time.js";
import { readStoredStoryPresentation, STORY_OPTION_KEY } from "../contracts/story-presentation.js";

const CONTRACT_KEY = /^[a-z0-9][a-z0-9._-]{1,127}$/u;
const INTERNAL_ID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/iu;
const CURSOR = /^[A-Za-z0-9_-]{1,175}$/u;
const DECISION_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const REVIEW_STATES = new Set(["submitted", "revision_requested", "approved", "rejected", "unknown"]);

function invalidChroniclePage() {
  return new ApiRequestError("The saved Story decisions could not be read safely.", {
    code: "INVALID_RESPONSE", endpointKey: "storyChronicle",
  });
}

function publicText(value) {
  if (typeof value !== "string" || Array.from(value).length > 4000 || INTERNAL_ID.test(value)) return null;
  return value.trim() || null;
}

function normalizedChoice(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalidChroniclePage();
  const { decisionKey, contractKey, optionKey, version, decidedAt, reviewState, trustAdjustmentRecorded } = raw;
  if (typeof decisionKey !== "string" || !STORY_OPTION_KEY.test(decisionKey) ||
    typeof contractKey !== "string" || !CONTRACT_KEY.test(contractKey) || INTERNAL_ID.test(contractKey) ||
    typeof optionKey !== "string" || !STORY_OPTION_KEY.test(optionKey) ||
    !Number.isSafeInteger(version) || version < 1 ||
    typeof decidedAt !== "string" || !DECISION_INSTANT.test(decidedAt) || !Number.isFinite(parsePlayerInstant(decidedAt)) ||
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

function choiceIdentity(choice) {
  return `${choice.decisionKey}:${choice.version}`;
}

export function normalizeChroniclePage(raw) {
  if (raw?.ok !== true || !Array.isArray(raw.choices) || raw.choices.length > 50 ||
    (raw.nextCursor !== null && (typeof raw.nextCursor !== "string" || !CURSOR.test(raw.nextCursor) || !raw.choices.length))) {
    throw invalidChroniclePage();
  }
  const choices = raw.choices.map(normalizedChoice);
  if (new Set(choices.map(choiceIdentity)).size !== choices.length) throw invalidChroniclePage();
  return { choices, nextCursor: raw.nextCursor };
}

export function appendChroniclePage(current, page) {
  const requested = current.nextCursor;
  const consumedCursors = [...(current.consumedCursors || []), requested];
  if (page.nextCursor && consumedCursors.includes(page.nextCursor)) throw invalidChroniclePage();
  const seen = new Set(current.choices.map(choiceIdentity));
  const added = page.choices.filter((choice) => !seen.has(choiceIdentity(choice)));
  if (page.nextCursor && !added.length) throw invalidChroniclePage();
  return { choices: [...current.choices, ...added], nextCursor: page.nextCursor, consumedCursors };
}
