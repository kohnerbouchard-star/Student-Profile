import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import {
  createStoryPresentationReader,
  isStoryDecisionContract,
  STORY_DECISION_CONTRACT_KEYS,
  storyContractReference,
  type StoryPresentationClient,
} from "../../storylines/index.ts";
import { listPlayerContractsAvailableNow } from "../services/playerContractAvailabilityService.ts";
import { resolveActivePlayerCountryCode } from "./supabaseContractAvailabilityReadRepository.ts";
import { SupabaseContractRepository } from "./supabaseContractRepository.ts";

type PendingChoiceClient = Pick<EdgeSupabaseClient, "from" | "rpc">;

interface PendingStoryChoice {
  readonly contractKey: string;
  readonly title: string;
  readonly deadlineAt: string | null;
  readonly expiresAt: string | null;
}

interface PendingStoryChoicesPage {
  readonly ok: true;
  readonly pending: readonly PendingStoryChoice[];
  readonly nextCursor: null;
}

const EMPTY_PAGE: PendingStoryChoicesPage = { ok: true, pending: [], nextCursor: null };

export async function readPendingStoryChoices(
  client: PendingChoiceClient,
  scope: { readonly gameSessionId: string; readonly playerId: string },
  nowIso = new Date().toISOString(),
  linkedContracts?: ReadonlyMap<string, string>,
): Promise<PendingStoryChoicesPage> {
  if (linkedContracts?.size === 0) return EMPTY_PAGE;
  try {
    const player = await client.from("players")
      .select("status,roster_label")
      .eq("game_session_id", scope.gameSessionId)
      .eq("id", scope.playerId)
      .maybeSingle();
    if (player.error) throw new Error("Player could not be read for pending Story choices.");
    if (!player.data || player.data.status !== "active") return EMPTY_PAGE;

    const repository = new SupabaseContractRepository(client);
    const countryCode = await resolveActivePlayerCountryCode(client, scope.gameSessionId, scope.playerId, { requireRead: true });
    const available = await listPlayerContractsAvailableNow(repository, {
      ...scope, nowIso, countryCode: countryCode ?? undefined, rosterLabel: player.data.roster_label || undefined,
      contractKeys: linkedContracts ? [...linkedContracts.keys()] : STORY_DECISION_CONTRACT_KEYS,
    });
    const storyContracts = available.filter((entry) => isStoryDecisionContract(entry.contractKey));
    const exactMatches = linkedContracts
      ? await Promise.all(storyContracts.map((entry) => storyContractReference(entry)))
      : null;
    const eligible = exactMatches && linkedContracts
      ? storyContracts.filter((entry, index) => exactMatches[index] === linkedContracts.get(entry.contractKey))
      : storyContracts;
    const progressRows = await Promise.all(eligible.map((entry) =>
      repository.getPlayerContractProgress({ ...scope, contractId: entry.id })
    ));
    const candidates = eligible.filter((contract, index) => {
      const progress = progressRows[index];
      return progress?.gameSessionId === scope.gameSessionId && progress.playerId === scope.playerId &&
        progress.contractId === contract.id && progress.status === "in_progress" &&
        progress.submittedAt === null && progress.evidencePayload.storyDecision == null;
    });
    if (!candidates.length) return EMPTY_PAGE;

    const story = createStoryPresentationReader(client as StoryPresentationClient);
    const saved = await story.listContractIdsWithSavedChoices({
      ...scope, contractIds: candidates.map((entry) => entry.id),
    });
    const waiting = candidates.filter((entry) => !saved.has(entry.id));
    const keys = waiting.map((entry) => entry.contractKey);
    if (!keys.length) return EMPTY_PAGE;
    if (new Set(keys).size !== keys.length) throw new Error("Pending Story Contract keys are ambiguous.");
    const presentations = new Map((await story.listCurrentStoryPresentations(keys))
      .map(({ contractKey, presentation }) => [contractKey, presentation]));

    const pending = waiting.map(({ contractKey, deadlineAt, expiresAt }) => {
      const presentation = presentations.get(contractKey);
      if (!presentation) throw new Error("A pending Story presentation is unavailable.");
      return { contractKey, title: presentation.sceneTitle, deadlineAt, expiresAt };
    });
    return { ok: true, pending, nextCursor: null };
  } catch {
    throw new EdgeActivationError("pending_story_choices_unavailable", "Pending Story choices couldn’t load. Try again.", 503, true);
  }
}
