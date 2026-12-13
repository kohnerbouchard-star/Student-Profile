import { postgrestTimestampMicros } from "../../../platform/supabase/postgrestTimestamp.ts";
import type { PlayerMessageHistoryBoundary } from "../contracts/playerMessageThreadRead.ts";

const CURSOR = /^(thr_[0-9a-f]{32})\|(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|(msg_[0-9a-f]{32})$/u;

export function parseMessageHistoryCursor(value: string, threadId: string): PlayerMessageHistoryBoundary | null {
  const match = CURSOR.exec(value);
  if (!match || match[0] !== value || match[1] !== threadId) return null;
  const [, , beforeCreatedAt, beforeMessageId] = match;
  const time = Date.parse(beforeCreatedAt);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== beforeCreatedAt.slice(0, -4) + "Z") return null;
  return { beforeCreatedAt, beforeMessageId };
}

export function projectMessageHistoryCursor(
  value: unknown,
  threadId: string,
  oldest: { readonly id?: unknown; readonly createdAt?: unknown } | null,
): string | null {
  if (value === null) return null;
  const cursor = typeof value === "string" ? parseMessageHistoryCursor(value, threadId) : null;
  const rawTime = typeof oldest?.createdAt === "string" ? oldest.createdAt : "";
  const time = Date.parse(rawTime);
  if (!cursor || oldest?.id !== cursor.beforeMessageId || !Number.isFinite(time) ||
    postgrestTimestampMicros(rawTime, new Date(time).toISOString()) !== cursor.beforeCreatedAt) {
    throw new Error("invalid message history cursor");
  }
  return value as string;
}
