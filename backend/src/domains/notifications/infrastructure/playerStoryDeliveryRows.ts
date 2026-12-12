export interface QueryError {
  readonly message: string;
  readonly code?: string;
}

export interface QueryResponse<T> {
  readonly data: T | null;
  readonly error: QueryError | null;
}

export interface FilterBuilder
  extends PromiseLike<QueryResponse<readonly Record<string, unknown>[]>> {
  eq(column: string, value: unknown): FilterBuilder;
  in(column: string, values: readonly unknown[]): FilterBuilder;
  is(column: string, value: null): FilterBuilder;
  order(
    column: string,
    options?: { readonly ascending?: boolean },
  ): FilterBuilder;
  limit(count: number): FilterBuilder;
  maybeSingle(): PromiseLike<QueryResponse<Record<string, unknown>>>;
}

export interface UpdateBuilder {
  eq(column: string, value: unknown): UpdateBuilder;
  is(column: string, value: null): UpdateBuilder;
  select(columns: string): {
    maybeSingle(): PromiseLike<QueryResponse<Record<string, unknown>>>;
  };
}

export interface QueryBuilder {
  select(columns: string): FilterBuilder;
  update(values: unknown): UpdateBuilder;
}

export interface PlayerStoryDeliveryClient {
  from(tableName: "notifications" | "notification_deliveries"): QueryBuilder;
  rpc(
    fn: "read_pending_story_deliveries_v1",
    args: {
      readonly p_game_session_id: string;
      readonly p_player_id: string;
      readonly p_player_session_id: string;
      readonly p_limit: number;
    },
  ): PromiseLike<QueryResponse<readonly Record<string, unknown>[]>>;
  rpc(
    fn: "read_story_briefing_state_v1",
    args: {
      readonly p_game_session_id: string;
      readonly p_player_id: string;
      readonly p_delivery_ref: string;
    },
  ): PromiseLike<QueryResponse<readonly Record<string, unknown>[]>>;
}

export const DELIVERY_SELECT = [
  "id",
  "public_delivery_id",
  "notification_id",
  "game_session_id",
  "player_id",
  "delivered_at",
  "seen_at",
  "dismissed_at",
  "acknowledged_at",
].join(",");

export const NOTIFICATION_SELECT = [
  "id",
  "public_notification_id",
  "game_session_id",
  "notification_type",
  "title",
  "summary",
  "priority",
  "display_mode",
  "payload",
  "published_at",
].join(",");

export const MODAL_DISPLAY_MODES = [
  "modal_immediate",
  "modal_on_next_login",
] as const;
