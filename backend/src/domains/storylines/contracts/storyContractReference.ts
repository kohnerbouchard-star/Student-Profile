import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { isStoryDecisionContract } from "./publicStoryPresentation.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const STORY_CONTRACT_REFERENCE = /^scl_[0-9a-f]{64}$/u;

export function isStoryContractReference(value: unknown): value is string {
  return typeof value === "string" && STORY_CONTRACT_REFERENCE.test(value);
}

export async function storyContractReference(contract: {
  readonly gameSessionId: string;
  readonly id: string;
  readonly contractKey: string;
  readonly sourceType: string;
  readonly sourceId: string | null;
}): Promise<string | null> {
  const { gameSessionId, id, contractKey, sourceType, sourceId } = contract;
  if (sourceType !== "story_event" || !isStoryDecisionContract(contractKey) ||
      !sourceId || !UUID.test(sourceId) || !UUID.test(id) || !UUID.test(gameSessionId)) {
    return null;
  }
  const scope = [gameSessionId, id, sourceId].map((value) => value.toLowerCase()).join(":");
  return `scl_${await sha256Hex(`econovaria:story-chronicle:contract:v1:${scope}`)}`;
}
