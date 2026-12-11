import { readPendingStoryChoices } from "../../../src/domains/contracts/index.ts";
import { isStoryDecisionContract, STORY_DECISION_CONTRACT_KEYS } from "../../../src/domains/storylines/index.ts";
import { isStoryContractReference } from "../../../src/domains/storylines/contracts/storyContractReference.ts";
import {
  readStoryChronicleChoice,
  type StoryChronicleChoice,
} from "../../../src/domains/storylines/contracts/storyChronicle.ts";
import type { StoryChronicleClient } from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";
import { isRecord } from "../../../src/platform/supabase/edgeParsing.ts";
import { EdgeActivationError } from "../../../src/platform/supabase/edgeResponse.ts";
import type { EdgeSupabaseClient } from "../../../src/platform/supabase/edgeStaffSession.ts";

type ContractLink = {
  readonly contractKey: string;
  readonly storyContractRef: string;
  readonly choice: StoryChronicleChoice | null;
};

type PublicContractLink = ContractLink & {
  readonly title: string;
  readonly state: "pending" | "saved";
  readonly deadlineAt: string | null;
  readonly expiresAt: string | null;
};

export async function listStoryDeliveryContractLinks(
  client: StoryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  deliveryRef: string,
) {
  try {
    const result = await client.rpc("read_story_delivery_contract_links_v1", {
      p_game_session_id: scope.gameId,
      p_player_id: scope.playerId,
      p_delivery_ref: deliveryRef,
    });
    if (result.error || !Array.isArray(result.data) || result.data.length > STORY_DECISION_CONTRACT_KEYS.length) {
      throw new Error("Invalid Story Contract links.");
    }
    const rows = result.data.map(readContractLink);
    if (new Set(rows.map((row) => row.contractKey)).size !== rows.length) {
      throw new Error("Ambiguous Story Contract links.");
    }
    const awaitingChoice = new Map(rows.filter((row) => row.choice === null)
      .map((row) => [row.contractKey, row.storyContractRef]));
    const { pending } = await readPendingStoryChoices(
      client as Pick<EdgeSupabaseClient, "from" | "rpc">,
      { gameSessionId: scope.gameId, playerId: scope.playerId },
      undefined,
      awaitingChoice,
    );
    const pendingByKey = new Map(pending.map((row) => [row.contractKey, row]));
    const linked = rows.flatMap<PublicContractLink>((row) => {
      if (row.choice) {
        return [{
          ...row,
          title: row.choice.presentation?.sceneTitle ?? "Saved Story decision",
          state: "saved" as const,
          deadlineAt: null,
          expiresAt: null,
        }];
      }
      const available = pendingByKey.get(row.contractKey);
      return available ? [{ ...row, ...available, state: "pending" as const }] : [];
    });
    return { ok: true as const, linked, nextCursor: null };
  } catch {
    throw new EdgeActivationError(
      "linked_story_contracts_unavailable", "Related Story choices couldn’t load. Try again.", 503, true,
    );
  }
}

function readContractLink(row: unknown): ContractLink {
  if (!isRecord(row) || typeof row.contract_key !== "string" || !isStoryDecisionContract(row.contract_key) ||
      !isStoryContractReference(row.story_contract_ref)) {
    throw new Error("Invalid Story Contract link.");
  }
  const choice = row.saved_choice === null ? null : readStoryChronicleChoice(row.saved_choice);
  if (choice && choice.contractKey !== row.contract_key) throw new Error("Unexpected saved Story choice.");
  return { contractKey: row.contract_key, storyContractRef: row.story_contract_ref, choice };
}
