import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import { readPlayerApiRouteSegments } from "../../../platform/supabase/playerApiRouteSegments.ts";
import { readPublicStoryPresentation, type PublicStoryPresentation } from "./publicStoryPresentation.ts";

export const STORY_CHRONICLE_PATH = "/players/me/story-chronicle";
const DECISION_KEY = /^[a-z0-9_]{2,80}$/u;
const CONTRACT_KEY = /^[a-z0-9][a-z0-9_.-]{1,127}$/u;
const EXACT_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const INTERNAL_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;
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
  for (const key of params.keys()) {
    if ((key !== "limit" && key !== "cursor") || params.getAll(key).length !== 1) throw invalidQuery();
  }
  const rawLimit = params.get("limit") ?? "12";
  if (!/^(?:[1-9]|[1-4]\d|50)$/u.test(rawLimit)) throw invalidQuery();
  const rawCursor = params.get("cursor");
  return { limit: Number(rawLimit), before: rawCursor === null ? null : decodeCursor(rawCursor) };
}

export function toStoryChroniclePage(rows: readonly unknown[], query: StoryChronicleQuery): StoryChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story Chronicle page size.");
  const choices = rows.slice(0, query.limit).map(readChoice);
  const lastChoice = choices.at(-1);
  return {
    ok: true,
    choices,
    nextCursor: rows.length > query.limit && lastChoice ? encodeCursor(lastChoice) : null,
  };
}

function readChoice(row: unknown): StoryChronicleChoice {
  if (!isRecord(row)) throw new Error("Invalid Story Chronicle row.");
  const cursor = readCursor(row.decided_at, row.decision_key, row.version);
  const contractKey = row.contract_key;
  const optionKey = row.option_key;
  const explanation = readText(row.rationale);
  if (!cursor || typeof contractKey !== "string" || !CONTRACT_KEY.test(contractKey) || contractKey.match(INTERNAL_UUID) ||
      typeof optionKey !== "string" || !DECISION_KEY.test(optionKey) || !explanation ||
      typeof row.trust_adjustment_recorded !== "boolean") {
    throw new Error("Invalid Story Chronicle choice.");
  }
  const presentation = readPublicStoryPresentation(row.reviewed_presentation);
  const reviewStatus = row.progress_status;
  const rewardIssuedAt = readExactTime(row.reward_issued_at);
  return {
    ...cursor,
    contractKey,
    optionKey,
    explanation,
    presentation: presentation?.decisionKey === cursor.decisionKey &&
        presentation.options.some((option) => option.optionKey === optionKey) ? presentation : null,
    reviewState: typeof reviewStatus === "string" ? REVIEW_STATES.get(reviewStatus) ?? "unknown" : "unknown",
    feedback: readText(row.review_feedback),
    rewardIssuedAt,
    trustAdjustmentRecorded: row.trust_adjustment_recorded,
  };
}

function readText(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > 4_000) return null;
  return value.replace(INTERNAL_UUID, "[reference omitted]");
}

function readExactTime(value: unknown): string | null {
  if (typeof value !== "string" || !EXACT_TIME.test(value)) return null;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 23) === value.slice(0, 23)
    ? value
    : null;
}

function readCursor(time: unknown, key: unknown, version: unknown): StoryChronicleCursor | null {
  const decidedAt = readExactTime(time);
  return decidedAt && typeof key === "string" && DECISION_KEY.test(key) &&
      typeof version === "number" && Number.isInteger(version) && version > 0 && version <= 2_147_483_647
    ? { decidedAt, decisionKey: key, version }
    : null;
}

function encodeCursor(cursor: StoryChronicleCursor): string {
  return btoa(JSON.stringify([cursor.decidedAt, cursor.decisionKey, cursor.version]))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function decodeCursor(value: string): StoryChronicleCursor {
  if (!/^[a-zA-Z0-9_-]{1,175}$/u.test(value)) throw invalidQuery();
  try {
    const tuple: unknown = JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/")));
    if (Array.isArray(tuple) && tuple.length === 3) {
      const cursor = readCursor(tuple[0], tuple[1], tuple[2]);
      if (cursor && encodeCursor(cursor) === value) return cursor;
    }
  } catch {
    throw invalidQuery();
  }
  throw invalidQuery();
}

function invalidQuery(): EdgeActivationError {
  return new EdgeActivationError("invalid_story_chronicle_request", "The requested Story history page is invalid.", 400);
}
