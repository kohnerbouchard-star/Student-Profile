export interface RawThread {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly title?: unknown;
  readonly contractKey?: unknown;
  readonly status?: unknown;
  readonly allowPlayerReplies?: unknown;
  readonly participantCount?: unknown;
  readonly unreadCount?: unknown;
  readonly updatedAt?: unknown;
  readonly retentionUntil?: unknown;
  readonly messages?: unknown;
  readonly nextMessageCursor?: unknown;
}

export interface PlayerMessageHistoryBoundary {
  readonly beforeCreatedAt: string;
  readonly beforeMessageId: string;
}
