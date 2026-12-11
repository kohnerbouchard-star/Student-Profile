import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import { readPlayerApiRouteSegments } from "../../../platform/supabase/playerApiRouteSegments.ts";
import {
  CHRONICLE_INTERNAL_UUID,
  decodeChronicleCursor,
  encodeChronicleCursor,
  invalidChroniclePage,
  readChronicleLimit,
  readChronicleText,
  readChronicleTime,
} from "../../../shared/chronicleRecordValues.ts";
import { readPublicStoryPresentation, type PublicStoryPresentation } from "./publicStoryPresentation.ts";

export const STORY_CHRONICLE_PATH = "/players/me/story-chronicle";
const DECISION_KEY = /^[a-z0-9_]{2,80}$/u;
const CONTRACT_KEY = /^[a-z0-9][a-z0-9_.-]{1,127}$/u;
const REVIEW_STATES = new Map<string, StoryChronicleChoice["reviewState"]>([
  ["submitted", "submitted"],
  ["in_progress", "revision_requested"],
  ["completed", "approved"],
  ["failed", "rejected"],
] as const);

export interface StoryChronicleCursor {
  readonly decidedAt: string;
  readonly decisionKey: string;
  readonly version: number;
}

export interface StoryChronicleQuery {
  readonly limit: number;
  readonly before: StoryChronicleCursor | null;
}

export interface StoryChronicleChoice extends StoryChronicleCursor {
  readonly contractKey: string;
  readonly optionKey: string;
  readonly explanation: string;
  readonly presentation: PublicStoryPresentation | null;
  readonly reviewState: "submitted" | "revision_requested" | "approved" | "rejected" | "unknown";
  readonly feedback: string | null;
  readonly rewardIssuedAt: string | null;
  readonly trustAdjustmentRecorded: boolean;
}

export interface StoryChroniclePage {
  readonly ok: true;
  readonly choices: readonly StoryChronicleChoice[];
  readonly nextCursor: string | null;
}

export function readPlayerStoryChronicleRoute(pathname: string): { kind: "list" } | null {
  const segments = readPlayerApiRouteSegments(pathname);
  return segments?.length === 3 && `/${segments.join("/")}` === STORY_CHRONICLE_PATH ? { kind: "list" } : null;
}

export function readStoryChronicleQuery(params: URLSearchParams): StoryChronicleQuery {
  const limit = readChronicleLimit(params, ["limit", "cursor"]);
  const rawCursor = params.get("cursor");
  return { limit, before: rawCursor === null ? null : decodeCursor(rawCursor) };
}

export function toStoryChroniclePage(rows: readonly unknown[], query: StoryChronicleQuery): StoryChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story Chronicle page size.");
  const choices = rows.slice(0, query.limit).map(readStoryChronicleChoice);
  const lastChoice = choices.at(-1);
  return {
    ok: true,
    choices,
    nextCursor: rows.length > query.limit && lastChoice ? encodeCursor(lastChoice) : null,
  };
}

export function readStoryChronicleChoice(row: unknown): StoryChronicleChoice {
  if (!isRecord(row)) throw new Error("Invalid Story Chronicle row.");
  const cursor = readCursor(row.decided_at, row.decision_key, row.version);
  const contractKey = row.contract_key;
  const optionKey = row.option_key;
  const explanation = readChronicleText(row.rationale, 4_000);
  if (!cursor || typeof contractKey !== "string" || !CONTRACT_KEY.test(contractKey) || contractKey.match(CHRONICLE_INTERNAL_UUID) ||
      typeof optionKey !== "string" || !DECISION_KEY.test(optionKey) || !explanation ||
      typeof row.trust_adjustment_recorded !== "boolean") {
    throw new Error("Invalid Story Chronicle choice.");
  }
  const presentation = readPublicStoryPresentation(row.reviewed_presentation);
  const reviewStatus = row.progress_status;
  const rewardIssuedAt = readChronicleTime(row.reward_issued_at);
  return {
    ...cursor,
    contractKey,
    optionKey,
    explanation,
    presentation: presentation?.decisionKey === cursor.decisionKey &&
        presentation.options.some((option) => option.optionKey === optionKey) ? presentation : null,
    reviewState: typeof reviewStatus === "string" ? REVIEW_STATES.get(reviewStatus) ?? "unknown" : "unknown",
    feedback: readChronicleText(row.review_feedback, 4_000),
    rewardIssuedAt,
    trustAdjustmentRecorded: row.trust_adjustment_recorded,
  };
}

function readCursor(time: unknown, key: unknown, version: unknown): StoryChronicleCursor | null {
  const decidedAt = readChronicleTime(time);
  return decidedAt && typeof key === "string" && DECISION_KEY.test(key) &&
      typeof version === "number" && Number.isInteger(version) && version > 0 && version <= 2_147_483_647
    ? { decidedAt, decisionKey: key, version }
    : null;
}

function encodeCursor(cursor: StoryChronicleCursor): string {
  return encodeChronicleCursor([cursor.decidedAt, cursor.decisionKey, cursor.version]);
}

function decodeCursor(value: string): StoryChronicleCursor {
  const [time, key, version] = decodeChronicleCursor(value);
  const cursor = readCursor(time, key, version);
  if (!cursor || encodeCursor(cursor) !== value) throw invalidChroniclePage();
  return cursor;
}
