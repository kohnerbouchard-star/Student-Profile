import { marketBulletinReference } from "../../../src/shared/marketBulletinReference.ts";
import {
  type Input,
  isRecord,
  type OperationResult,
  UUID,
  type WorldRuntimeAdminService,
} from "./worldRuntimeContracts.ts";
import { errorResult, invalid, success } from "./worldRuntimeValidation.ts";

const EFFECT_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const UUID_IN_TEXT =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu;
const POSTGRES_INSTANT =
  /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/u;

export async function readCampaignPublication(
  service: WorldRuntimeAdminService,
  input: Input,
  effectId: string,
): Promise<OperationResult> {
  if (new URL(input.request.url).searchParams.size) {
    return invalid(
      "The recorded publication read does not accept query parameters.",
    );
  }
  const unavailable = () =>
    success({ ok: true, publication: { effectId, state: "unavailable" } });

  try {
    const command = await service.from("campaign_effect_commands")
      .select(
        "game_session_id,public_id,idempotency_key,effect_kind,payload,status",
      )
      .eq("game_session_id", input.gameId)
      .eq("public_id", effectId)
      .limit(2);
    if (command.error) return publicationReadFailed();

    const effect = command.data?.length === 1 ? command.data[0] : null;
    if (
      !isRecord(effect) || effect.game_session_id !== input.gameId ||
      effect.public_id !== effectId || effect.status !== "completed" ||
      effect.effect_kind !== "publish_news" || !isRecord(effect.payload) ||
      effect.payload.audience !== "all_players" ||
      typeof effect.idempotency_key !== "string" ||
      !EFFECT_KEY.test(effect.idempotency_key)
    ) return unavailable();

    const key = effect.idempotency_key;
    const bulletin = await service.from("stock_market_events")
      .select(
        "id,game_session_id,shock_id,source,visibility,metadata,headline,explanation,created_at,is_active",
      )
      .eq("game_session_id", input.gameId)
      .eq("shock_id", key)
      .eq("visibility", "public")
      .limit(2);
    if (bulletin.error) return publicationReadFailed();

    const row = bulletin.data?.length === 1 ? bulletin.data[0] : null;
    if (
      !isRecord(row) || row.game_session_id !== input.gameId ||
      row.shock_id !== key || row.source !== "system" ||
      row.visibility !== "public" || !isRecord(row.metadata) ||
      row.metadata.sourceType !== "campaign" ||
      row.metadata.campaignEffectKey !== key ||
      typeof row.id !== "string" || !UUID.test(row.id) ||
      typeof row.is_active !== "boolean" ||
      !isRecordedText(row.headline, 300) ||
      !isRecordedText(row.explanation, 4000)
    ) return unavailable();

    const postedAt = recordedInstant(row.created_at);
    if (!postedAt) return unavailable();
    return success({
      ok: true,
      publication: {
        effectId,
        state: "recorded",
        bulletinRef: await marketBulletinReference(input.gameId, row.id),
        headline: row.headline,
        explanation: row.explanation,
        postedAt,
        playerAvailable: row.is_active,
      },
    });
  } catch {
    return publicationReadFailed();
  }
}

function isRecordedText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 &&
    [...value].length <= maxLength && !UUID_IN_TEXT.test(value);
}

function recordedInstant(value: unknown): string | null {
  const match = typeof value === "string" && POSTGRES_INSTANT.exec(value);
  if (!match) return null;
  const [, seconds, fraction = "", offset] = match;
  // Date converts the zone at whole-second precision. Preserve the stored
  // PostgreSQL fractional part independently of Date's millisecond rounding.
  const local = seconds.replace(" ", "T");
  const instant = Date.parse(local + offset);
  if (!Number.isFinite(instant)) return null;
  const normalized = new Date(instant).toISOString();
  if (
    normalized.length !== 24 ||
    new Date(Date.parse(local + "Z")).toISOString().slice(0, 19) !== local
  ) {
    return null;
  }
  return normalized.replace(
    "000Z",
    fraction.padEnd(6, "0") + "Z",
  );
}

function publicationReadFailed(): OperationResult {
  return errorResult(
    503,
    "campaign_publication_unavailable",
    "The recorded publication could not be loaded right now.",
    true,
  );
}
