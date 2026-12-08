import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  PlayerCraftingError,
  type PlayerCraftingRepository,
} from "../contracts/playerCraftingContracts.ts";

interface QueryError {
  readonly code?: string;
  readonly message: string;
}
interface QueryResponse {
  readonly data: unknown;
  readonly error: QueryError | null;
}
interface CraftingClient {
  rpc(functionName: string, args?: unknown): PromiseLike<QueryResponse>;
}

export class SupabasePlayerCraftingRepository implements PlayerCraftingRepository {
  constructor(private readonly client: CraftingClient) {}

  async read(input: Parameters<PlayerCraftingRepository["read"]>[0]) {
    const scope = {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
    };
    const [crafting, workshopBasics] = await Promise.all([
      this.rpc("read_player_crafting_v1", scope),
      this.client.rpc("has_player_workshop_basics_v1", scope).then(
        ({ data, error }) => !error && data === true,
        () => false,
      ),
    ]);
    if (!workshopBasics || !isRecord(crafting) || !Array.isArray(crafting.recipes)) {
      return crafting;
    }
    return {
      ...crafting,
      recipes: crafting.recipes.map((recipe: unknown) => {
        if (!isRecord(recipe) || recipe.enabled !== true || recipe.unlockStatus !== "Unlocked") {
          return recipe;
        }
        const materialPlan = planDefaultCraftingMaterials(recipe.ingredients);
        return materialPlan ? { ...recipe, materialPlan } : recipe;
      }),
    };
  }

  startJob(input: Parameters<PlayerCraftingRepository["startJob"]>[0]) {
    return this.rpc("start_player_crafting_job_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_recipe_key: input.command.recipeKey,
      p_quantity: input.command.quantity,
      p_substitutions: input.command.substitutions,
      p_idempotency_key: input.command.idempotencyKey,
    });
  }

  cancelJob(input: Parameters<PlayerCraftingRepository["cancelJob"]>[0]) {
    return this.rpc("cancel_player_crafting_job_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_job_public_id: input.jobKey,
      p_idempotency_key: input.idempotencyKey,
    });
  }

  claimJob(input: Parameters<PlayerCraftingRepository["claimJob"]>[0]) {
    return this.rpc("claim_player_crafting_job_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_job_public_id: input.jobKey,
      p_idempotency_key: input.idempotencyKey,
    });
  }

  useItem(input: Parameters<PlayerCraftingRepository["useItem"]>[0]) {
    return this.rpc("use_player_inventory_item_effect_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_item_key: input.itemKey,
      p_target_key: input.targetKey,
      p_idempotency_key: input.idempotencyKey,
    });
  }

  equip(input: Parameters<PlayerCraftingRepository["equip"]>[0]) {
    return this.rpc("set_player_equipment_slot_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_equipment_public_id: input.equipmentKey,
      p_slot: input.slot,
      p_idempotency_key: input.idempotencyKey,
    });
  }

  salvage(input: Parameters<PlayerCraftingRepository["salvage"]>[0]) {
    return this.rpc("salvage_player_equipment_v1", {
      p_game_session_id: input.gameId,
      p_player_id: input.playerUuid,
      p_equipment_public_id: input.equipmentKey,
      p_idempotency_key: input.idempotencyKey,
    });
  }

  private async rpc(name: string, args: unknown): Promise<unknown> {
    const response = await this.client.rpc(name, args);
    if (response.error) throw mapError(response.error);
    const value = Array.isArray(response.data) && response.data.length === 1
      ? response.data[0]
      : response.data;
    if (!value || typeof value !== "object") throw failed();
    return value;
  }
}

function planDefaultCraftingMaterials(ingredients: unknown) {
  if (!Array.isArray(ingredients) || ingredients.length === 0) return null;

  const materials = new Map<string, { name: string; required: number; available: number }>();
  for (const ingredient of ingredients) {
    if (!isRecord(ingredient) || typeof ingredient.itemKey !== "string" || !ingredient.itemKey) {
      return null;
    }
    const required = stockCount(ingredient.required);
    const available = stockCount(ingredient.owned);
    if (required === null || required === 0 || available === null) return null;

    // Distinct recipe lines for the same item draw from one available holding.
    const previous = materials.get(ingredient.itemKey);
    const totalRequired = required + (previous?.required ?? 0);
    if (!Number.isSafeInteger(totalRequired) || (previous && previous.available !== available)) return null;
    const name = typeof ingredient.name === "string" && ingredient.name.trim()
      ? ingredient.name
      : ingredient.itemKey;
    materials.set(ingredient.itemKey, { name: previous?.name ?? name, required: totalRequired, available });
  }

  const coverage = Array.from(materials.values(), ({ name, required, available }) => ({
    name,
    crafts: Math.floor(available / required),
  }));
  const craftsCovered = Math.min(...coverage.map((material) => material.crafts));
  return {
    craftsCovered,
    limitingMaterials: coverage.filter((material) => material.crafts === craftsCovered).map((material) => material.name),
  };
}

function stockCount(value: unknown): number | null {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function mapError(error: QueryError): PlayerCraftingError {
  const message = error.message.toUpperCase();
  const lower = error.message.toLowerCase();

  if (
    error.code === "42P01" || error.code === "42703" || error.code === "42883" ||
    lower.includes("does not exist") || lower.includes("schema cache")
  ) {
    return new PlayerCraftingError(
      "player_crafting_schema_not_applied",
      "Crafting is not available in this runtime.",
      503,
      true,
    );
  }

  if (
    message.includes("IDEMPOTENCY_CONFLICT") ||
    message.includes("ALREADY_ACTIVE") ||
    message.includes("COOLDOWN_ACTIVE") ||
    message.includes("RESERVATION_PROJECTION_INVALID") ||
    message.includes("OUTPUT_ALREADY_GRANTED") ||
    message.includes("JOB_NOT_READY") ||
    message.includes("RECRAFT_COOLDOWN_ACTIVE")
  ) {
    return new PlayerCraftingError(
      "player_crafting_conflict",
      "The crafting action conflicts with current authoritative state.",
      409,
      false,
    );
  }

  if (
    message.includes("NOT_FOUND") ||
    message.includes("UNAVAILABLE") ||
    message.includes("PACK_INACTIVE") ||
    message.includes("SCOPE_INACTIVE")
  ) {
    return new PlayerCraftingError(
      "player_crafting_unavailable",
      "The requested crafting resource is not available.",
      404,
      false,
    );
  }

  if (
    message.includes("INVALID") ||
    message.includes("LOCKED") ||
    message.includes("UNSUPPORTED")
  ) {
    return new PlayerCraftingError(
      "invalid_player_crafting_request",
      "The crafting request is invalid or unsupported.",
      400,
      false,
    );
  }

  return failed();
}

function failed(): PlayerCraftingError {
  return new PlayerCraftingError(
    "player_crafting_failed",
    "Crafting could not be completed.",
    500,
    false,
  );
}
