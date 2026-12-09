import type { PlayerRequestScope } from "../../players/index.ts";
import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import type { PlayerMessagePolicyReadRepository } from "../application/readPlayerMessagePolicy.ts";
import type { PlayerMessageThreadRepository } from "../application/createPlayerMessageThread.ts";

export function createSupabasePlayerMessageThreadRepository(
  client: Pick<EdgeSupabaseClient, "rpc">,
) {
  return {
    readFriends(scope: PlayerRequestScope, prefix: string | null) {
      return client.rpc<unknown>("read_player_message_friends_v1", {
        p_game: scope.gameId, p_actor: scope.playerUuid, p_prefix: prefix,
      });
    },
    changeFriend(scope: PlayerRequestScope, peer: string, action: string, revision: number) {
      return client.rpc<unknown>("change_player_message_friend_v1", {
        p_game: scope.gameId, p_actor: scope.playerUuid, p_peer: peer, p_action: action, p_revision: revision,
      });
    },
    readPolicy(scope: Parameters<PlayerMessagePolicyReadRepository["readPolicy"]>[0]) {
      return client.rpc<Record<string, unknown>>("read_player_message_policy_v1", {
        p_game_session_id: scope.gameId,
        p_player_id: scope.playerUuid,
      });
    },
    createThread(...[scope, command]: Parameters<PlayerMessageThreadRepository["createThread"]>) {
      // Ownership comes from the resolved session; the recipient remains a public identifier.
      return client.rpc<readonly unknown[]>("create_player_message_thread_atomic_v1", {
        p_game_session_id: scope.gameId,
        p_player_id: scope.playerUuid,
        p_recipient_player_identifier: command.recipientPlayerId,
        p_title: command.title,
        p_initial_body: command.body,
        p_idempotency_key: command.idempotencyKey,
      });
    },
  };
}
