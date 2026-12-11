import {
  type CurrentStoryPresentation,
  isStoryDecisionContract,
  readPublicStoryPresentation,
  type RecordedStoryPresentation,
  type RecordedStoryPresentationScope,
} from "../contracts/publicStoryPresentation.ts";

type StoryReadResult = {
  readonly data: readonly unknown[] | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
};

interface StoryReadQuery extends PromiseLike<StoryReadResult> {
  eq(column: string, value: unknown): StoryReadQuery;
  in(column: string, values: readonly string[]): StoryReadQuery;
}

export interface StoryPresentationClient {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<StoryReadResult>;
  from(table: string): { select(columns: string): StoryReadQuery };
}

type CurrentRow = {
  readonly contract_key?: string;
  readonly presentation?: unknown;
};
type RecordedRow = {
  readonly game_session_id?: string;
  readonly contract_id?: string;
  readonly progress_id?: string;
  readonly player_id?: string;
  readonly option_key?: string;
  readonly reviewed_presentation?: unknown;
};

export function createStoryPresentationReader(client: StoryPresentationClient) {
  return {
    async listContractIdsWithSavedChoices(
      scope: {
        readonly gameSessionId: string;
        readonly playerId: string;
        readonly contractIds: readonly string[];
      },
    ): Promise<ReadonlySet<string>> {
      if (!scope.contractIds.length) return new Set();
      const { data, error } = await client.from("player_story_decisions")
        .select("contract_id")
        .eq("game_session_id", scope.gameSessionId)
        .eq("player_id", scope.playerId)
        .in("contract_id", scope.contractIds);
      if (error || !Array.isArray(data)) throw new Error("Saved Story choices could not be read.");
      const saved = new Set<string>();
      for (const value of data) {
        const contractId = (value as RecordedRow | null)?.contract_id;
        if (!contractId || !scope.contractIds.includes(contractId)) throw new Error("Unexpected recorded Story Contract.");
        saved.add(contractId);
      }
      return saved;
    },

    async listCurrentStoryPresentations(
      contractKeys: readonly string[],
    ): Promise<readonly CurrentStoryPresentation[]> {
      const keys = new Set(contractKeys.filter(isStoryDecisionContract));
      if (!keys.size) return [];
      const { data, error } = await client.rpc(
        "read_story_decision_presentations_v1",
        {
          p_contract_keys: [...keys],
        },
      );
      // An older database has no presentation capability. The client can still load ordinary Contracts.
      if (error?.code === "PGRST202") return [];
      if (error) throw new Error("Story presentations could not be read.");
      return (data ?? []).flatMap((value) => {
        const row = value as CurrentRow | null;
        const key = row?.contract_key;
        if (!key || !keys.has(key)) return [];
        const presentation = readPublicStoryPresentation(row.presentation);
        return presentation ? [{ contractKey: key, presentation }] : [];
      });
    },

    async listRecordedStoryPresentations(
      scope: RecordedStoryPresentationScope,
    ): Promise<readonly RecordedStoryPresentation[]> {
      const contracts = [...new Set(scope.contractIds)];
      const progress = [...new Set(scope.progressIds)];
      if (!contracts.length || !progress.length) return [];
      const recorded: RecordedStoryPresentation[] = [];
      for (let index = 0; index < progress.length; index += 100) {
        const ids = progress.slice(index, index + 100);
        let query = client.from("player_story_decisions")
          .select(
            "game_session_id,contract_id,progress_id,player_id,option_key,reviewed_presentation",
          )
          .eq("game_session_id", scope.gameSessionId)
          .in("contract_id", contracts)
          .in("progress_id", ids)
          .eq("version", 1);
        if (scope.playerId) query = query.eq("player_id", scope.playerId);
        const { data, error } = await query;
        if (
          error?.code === "42703" &&
          error.message.includes("reviewed_presentation")
        ) return [];
        if (error) {
          throw new Error("Recorded Story presentations could not be read.");
        }
        for (const value of data ?? []) {
          const row = value as RecordedRow | null;
          const contractId = row?.contract_id;
          const progressId = row?.progress_id;
          const optionKey = row?.option_key;
          if (
            !contractId || !contracts.includes(contractId) || !progressId ||
            !ids.includes(progressId) ||
            !optionKey || row.game_session_id !== scope.gameSessionId ||
            (scope.playerId && row.player_id !== scope.playerId)
          ) continue;
          const presentation = readPublicStoryPresentation(
            row.reviewed_presentation,
          );
          if (
            !presentation ||
            !presentation.options.some((option) =>
              option.optionKey === optionKey
            )
          ) continue;
          recorded.push({ progressId, contractId, optionKey, presentation });
        }
      }
      return recorded;
    },
  };
}
