import {
  type PlayerStoryDeliveryAction,
  PlayerStoryDeliveryError,
  type PlayerStoryDeliveryRecord,
  type PlayerStoryDeliveryRepository,
  type PlayerStoryDeliveryStateRecord,
} from "../contracts/playerStoryDeliveryContracts.ts";
import {
  DELIVERY_SELECT,
  MODAL_DISPLAY_MODES,
  NOTIFICATION_SELECT,
  type PlayerStoryDeliveryClient,
} from "./playerStoryDeliveryRows.ts";
import {
  assertDeliveryScope,
  assertNotificationScope,
  assertReadResponse,
  fieldForAction,
  fieldToColumn,
  isPending,
  mapPersistenceError,
  mergeDeliveryState,
  readFailed,
  requireUuid,
  terminalConflict,
  throwStoryResponseWriteError,
  toDeliveryRecord,
  toExactStoryBriefingState,
  toStateRecord,
  valuesForAction,
} from "./playerStoryDeliveryProjection.ts";

export class SupabasePlayerStoryDeliveryRepository
  implements PlayerStoryDeliveryRepository {
  constructor(private readonly client: PlayerStoryDeliveryClient) {}

  async listPendingDeliveries(input: {
    readonly gameId: string;
    readonly playerUuid: string;
    readonly playerSessionId: string;
    readonly limit: number;
  }): Promise<readonly PlayerStoryDeliveryRecord[]> {
    const limit = Math.trunc(Math.max(1, Math.min(10, input.limit)));
    if (Number.isNaN(limit)) return [];

    const result = await this.client.rpc("read_pending_story_deliveries_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_player_session_id: input.playerSessionId,
      p_limit: limit,
    });
    assertReadResponse(result);
    const rows = result.data ?? [];
    if (!Array.isArray(rows) || rows.length > limit) throw readFailed();
    return rows.map((row) => {
      const delivery = readStoryQueueRow(row?.delivery);
      const notification = readStoryQueueRow(row?.notification);
      assertDeliveryScope(delivery, input.gameId, input.playerUuid);
      assertNotificationScope([notification], input.gameId);
      if (requireUuid(notification.id) !== delivery.notification_id) {
        throw readFailed();
      }
      const record = toDeliveryRecord(delivery, notification);
      if (!isPending(record)) throw readFailed();
      return record;
    });
  }

  async readDeliveryState(input: {
    readonly gameId: string;
    readonly playerUuid: string;
    readonly publicDeliveryId: string;
  }): Promise<PlayerStoryDeliveryStateRecord> {
    const result = await this.client.rpc("read_story_briefing_state_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_delivery_ref: input.publicDeliveryId,
    });
    assertReadResponse(result);
    const rows = result.data ?? [];
    if (!Array.isArray(rows) || rows.length > 1) throw readFailed();
    if (rows.length === 0) {
      throw new PlayerStoryDeliveryError(
        "player_story_delivery_not_found",
        "Story delivery was not found.",
        404,
        false,
      );
    }
    const row = readStoryQueueRow(rows[0]);
    assertDeliveryScope(row, input.gameId, input.playerUuid);
    const record = toExactStoryBriefingState(row);
    if (record.publicDeliveryId !== input.publicDeliveryId) throw readFailed();
    return record;
  }

  async updateDeliveryState(input: {
    readonly gameId: string;
    readonly playerUuid: string;
    readonly publicDeliveryId: string;
    readonly action: PlayerStoryDeliveryAction;
    readonly markedAt: string;
  }): Promise<PlayerStoryDeliveryStateRecord> {
    const current = await this.readDelivery(
      input.gameId,
      input.playerUuid,
      input.publicDeliveryId,
    );
    if (current.dismissedAt) {
      if (input.action === "dismissed") return toStateRecord(current);
      throw terminalConflict();
    }
    if (current.acknowledgedAt) {
      if (input.action === "acknowledged") return toStateRecord(current);
      throw terminalConflict();
    }
    if (
      input.action === "dismissed" && current.requiresAcknowledgement
    ) {
      throw new PlayerStoryDeliveryError(
        "player_story_delivery_acknowledgement_required",
        "This story delivery must be acknowledged.",
        409,
        false,
      );
    }

    const field = fieldForAction(input.action);
    if (current[field]) return toStateRecord(current);

    const values = valuesForAction(
      input.action,
      input.markedAt,
      current.seenAt,
    );
    let updateBuilder = this.client
      .from("notification_deliveries")
      .update(values)
      .eq("public_delivery_id", input.publicDeliveryId)
      .eq("game_session_id", input.gameId)
      .eq("player_id", input.playerUuid)
      .is(fieldToColumn(field), null);
    if (input.action === "dismissed") {
      updateBuilder = updateBuilder.is("acknowledged_at", null);
    } else if (input.action === "acknowledged") {
      updateBuilder = updateBuilder.is("dismissed_at", null);
    }
    const updateResponse = await updateBuilder
      .select(DELIVERY_SELECT)
      .maybeSingle();
    if (updateResponse.error) {
      throwStoryResponseWriteError(updateResponse.error);
    }

    if (updateResponse.data) {
      const updated = mergeDeliveryState(current, updateResponse.data);
      return toStateRecord(updated);
    }

    const afterRace = await this.readDelivery(
      input.gameId,
      input.playerUuid,
      input.publicDeliveryId,
    );
    if (afterRace[field]) return toStateRecord(afterRace);
    throw new PlayerStoryDeliveryError(
      "player_story_delivery_conflict",
      "Story delivery state changed concurrently.",
      409,
      true,
    );
  }

  private async readDelivery(
    gameId: string,
    playerUuid: string,
    publicDeliveryId: string,
  ): Promise<PlayerStoryDeliveryRecord> {
    const deliveryResponse = await this.client
      .from("notification_deliveries")
      .select(DELIVERY_SELECT)
      .eq("public_delivery_id", publicDeliveryId)
      .eq("game_session_id", gameId)
      .eq("player_id", playerUuid)
      .maybeSingle();
    if (deliveryResponse.error) {
      throw mapPersistenceError(deliveryResponse.error);
    }
    if (!deliveryResponse.data) {
      throw new PlayerStoryDeliveryError(
        "player_story_delivery_not_found",
        "Story delivery was not found.",
        404,
        false,
      );
    }
    assertDeliveryScope(deliveryResponse.data, gameId, playerUuid);

    const notificationResponse = await this.client
      .from("notifications")
      .select(NOTIFICATION_SELECT)
      .eq("id", requireUuid(deliveryResponse.data.notification_id))
      .eq("game_session_id", gameId)
      .eq("notification_type", "story_cutscene")
      .in("display_mode", MODAL_DISPLAY_MODES)
      .maybeSingle();
    if (notificationResponse.error) {
      throw mapPersistenceError(notificationResponse.error);
    }
    if (!notificationResponse.data) {
      throw new PlayerStoryDeliveryError(
        "player_story_delivery_not_found",
        "Story delivery was not found.",
        404,
        false,
      );
    }
    assertNotificationScope([notificationResponse.data], gameId);
    return toDeliveryRecord(deliveryResponse.data, notificationResponse.data);
  }
}

function readStoryQueueRow(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw readFailed();
  }
  return value as Record<string, unknown>;
}
