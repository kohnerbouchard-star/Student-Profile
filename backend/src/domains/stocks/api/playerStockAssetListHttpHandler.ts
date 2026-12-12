/// <reference lib="dom" />

import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import {
  EdgeActivationError,
  jsonError,
  jsonResponse,
} from "../../../platform/supabase/edgeResponse.ts";
import {
  type EdgeSupabaseClient,
  readSupabaseEnv,
  type SupabaseEnv,
} from "../../../platform/supabase/edgeStaffSession.ts";
import { resolveActivePlayerSession } from "../../players/index.ts";
import {
  type PlayerRequestApplicationContext,
  resolvePlayerRequestScope,
} from "../../players/index.ts";
import {
  PlayerStockAssetDetailError,
  type PlayerStockAssetDetailRepository,
  type PlayerStockAssetDetailResponseBody,
} from "../contracts/playerStockAssetDetailContracts.ts";
import {
  PlayerStockAssetListError,
  type PlayerStockAssetListRepository,
  type PlayerStockAssetListResponseBody,
  type PlayerStockAssetRoute,
} from "../contracts/playerStockAssetListContracts.ts";
import type {
  PlayerStockWatchlistRoute,
} from "../contracts/playerStockWatchlistContracts.ts";
import {
  SupabasePlayerStockAssetDetailRepository,
} from "../infrastructure/supabasePlayerStockAssetDetailRepository.ts";
import {
  SupabasePlayerStockAssetListRepository,
} from "../infrastructure/supabasePlayerStockAssetListRepository.ts";
import { readStockObservationCheckpoint } from "../infrastructure/supabaseStockObservationCheckpoint.ts";
import { PlayerStockAssetDetailService } from "../services/playerStockAssetDetailService.ts";
import { PlayerStockAssetListService } from "../services/playerStockAssetListService.ts";
import { parsePlayerStockAssetDetailRequest } from "./playerStockAssetDetailRequestParser.ts";
import { parsePlayerStockAssetListRequest } from "./playerStockAssetListRequestParser.ts";
import {
  handlePlayerStockWatchlistRequest,
} from "./playerStockWatchlistHttpHandler.ts";

export interface PlayerStockAssetListHttpHandlerDependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readSupabaseEnv?: typeof readSupabaseEnv;
  readonly hashSessionToken?: (token: string) => Promise<string>;
  readonly resolvePlayerSession?: (
    client: EdgeSupabaseClient,
    tokenHash: string,
  ) => ReturnType<typeof resolveActivePlayerSession>;
  readonly createRepository?: (
    client: EdgeSupabaseClient,
  ) => PlayerStockAssetListRepository;
  readonly createDetailRepository?: (
    client: EdgeSupabaseClient,
  ) => PlayerStockAssetDetailRepository;
  readonly now?: () => Date;
}

export async function handlePlayerStockMarketPublicRequest(
  request: Request,
  route: PlayerStockAssetRoute | PlayerStockWatchlistRoute,
  dependencies: PlayerStockAssetListHttpHandlerDependencies,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  if (isWatchlistRoute(request, route)) {
    return handlePlayerStockWatchlistRequest(
      request,
      route as PlayerStockWatchlistRoute,
      {
        createServiceClient: dependencies.createServiceClient,
        readSupabaseEnv: dependencies.readSupabaseEnv,
        hashSessionToken: dependencies.hashSessionToken,
        resolvePlayerSession: dependencies.resolvePlayerSession,
        now: dependencies.now,
      },
    );
  }

  if (request.method !== "GET") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load player-visible stock assets.",
      retryable: false,
    });
  }

  if (request.headers.has("x-stock-market-runner-secret")) {
    return jsonError(400, {
      code: "stock_runner_secret_not_allowed",
      message:
        "Player market reads must not send a stock market runner secret.",
      retryable: false,
    });
  }

  try {
    const envResult = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!envResult.ok) {
      return jsonError(500, {
        code: "missing_edge_runtime_config",
        message: "Classroom API runtime configuration is incomplete.",
        retryable: false,
      });
    }

    const client = dependencies.createServiceClient(envResult.value);
    const now = dependencies.now?.() ?? new Date();
    const scope = applicationContext ??
      await resolvePlayerRequestScope(request, {
        hashSessionToken: dependencies.hashSessionToken ?? sha256Hex,
        resolvePlayerSession: (tokenHash) =>
          (dependencies.resolvePlayerSession ?? resolveActivePlayerSession)(
            client,
            tokenHash,
          ),
        now: () => now,
      });
    if (route.kind === "checkpoint") {
      if (new URL(request.url).search) {
        return jsonError(400, {
          code: "invalid_stock_observation_checkpoint_request",
          message: "The Market checkpoint does not accept filters.",
          retryable: false,
        });
      }
      const checkpoint = await readStockObservationCheckpoint(
        client,
        scope.gameId,
      );
      return checkpoint
        ? playerMarketJsonResponse({ ok: true, checkpoint })
        : jsonError(503, {
          code: "stock_observation_checkpoint_unavailable",
          message: "The Market checkpoint is temporarily unavailable.",
          retryable: true,
        });
    }
    const readScope = {
      gameId: scope.gameId,
      playerUuid: scope.playerUuid,
      effectiveAt: now.toISOString(),
    };
    const assetRoute = route as PlayerStockAssetRoute;

    if (assetRoute.kind === "assets") {
      const query = parsePlayerStockAssetListRequest(request, assetRoute);
      const repository = dependencies.createRepository
        ? dependencies.createRepository(client)
        : new SupabasePlayerStockAssetListRepository(client as never);
      const service = new PlayerStockAssetListService(repository);
      const body = await service.listAssets(readScope, query);
      return playerMarketJsonResponse<PlayerStockAssetListResponseBody>(body);
    }

    const query = parsePlayerStockAssetDetailRequest(request, assetRoute);
    const repository = dependencies.createDetailRepository
      ? dependencies.createDetailRepository(client)
      : new SupabasePlayerStockAssetDetailRepository(client as never);
    const service = new PlayerStockAssetDetailService(repository);
    const body = await service.readAsset(readScope, query);
    return playerMarketJsonResponse<PlayerStockAssetDetailResponseBody>(body);
  } catch (error) {
    if (
      error instanceof EdgeActivationError ||
      error instanceof PlayerStockAssetListError ||
      error instanceof PlayerStockAssetDetailError
    ) {
      return jsonError(error.status, {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
      });
    }

    return jsonError(500, {
      code: "player_stock_asset_read_failed",
      message: "Player stock assets could not be loaded.",
      retryable: false,
    });
  }
}

export const handlePlayerStockAssetListRequest =
  handlePlayerStockMarketPublicRequest;
export const handlePlayerStockAssetReadRequest =
  handlePlayerStockMarketPublicRequest;

function isWatchlistRoute(
  request: Request,
  route: PlayerStockAssetRoute | PlayerStockWatchlistRoute,
): boolean {
  return route.kind === "watchlist" ||
    route.kind === "watchlist_asset" ||
    (route.kind === "malformed" &&
      new URL(request.url).pathname.split("/").includes("watchlist"));
}

function playerMarketJsonResponse<TBody>(body: TBody): Response {
  const response = jsonResponse<TBody>(200, body);
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "authorization, x-player-session-token");
  return response;
}
