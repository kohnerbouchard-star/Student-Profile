import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import {
  handleStockMarketRunnerRequest,
} from "../../../src/domains/stocks/api/stockMarketRunnerHttpHandler.ts";
import {
  RuntimeCursorStockMarketRunnerRepository,
} from "../../../src/domains/stocks/infrastructure/runtimeCursorStockMarketRepositories.ts";
import {
  createStorylineRunnerAfterTick,
} from "../stock-market-runner/storylineRunnerAfterTick.ts";

const SCHEDULER_NAME = "econovaria-stock-runtime-scheduler-v1";
const SCHEDULER_HEADER = "x-econovaria-scheduler-token";
const INTERNAL_RUNNER_HEADER = "x-stock-market-runner-secret";
const MAX_DUE_GAMES = 100;
const MAX_LISTING_PERIOD_CHECKS = 100;

type DueGame = {
  game_session_id?: string;
  simulation_seed?: string;
  current_tick_index?: number | string;
};

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return json(405, {
      ok: false,
      error: { code: "method_not_allowed", message: "Use POST." },
    });
  }

  const supabaseUrl = environmentValue("SUPABASE_URL");
  const serviceRoleKey = environmentValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, {
      ok: false,
      error: {
        code: "scheduler_runtime_config_missing",
        message: "Required scheduler runtime configuration is missing.",
      },
    });
  }

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: { "x-client-info": "econovaria-stock-market-orchestrator-v3" },
    },
  });

  const schedulerToken = String(request.headers.get(SCHEDULER_HEADER) || "").trim();
  if (!/^[0-9a-f]{64}$/iu.test(schedulerToken)) return unauthorized();

  const schedulerTokenHash = await sha256Hex(schedulerToken.toLowerCase());
  const authorization = await client.rpc("verify_runtime_scheduler_token_v1", {
    p_scheduler_name: SCHEDULER_NAME,
    p_token_sha256: schedulerTokenHash,
  });
  if (authorization.error || authorization.data !== true) return unauthorized();

  // Ended windows are independent of games that can run a new stock tick.
  let listingPeriodsSealed: number | null = null;
  try {
    const periods = await client.rpc(
      "maintain_stock_market_listing_periods_v1",
      { p_limit: MAX_LISTING_PERIOD_CHECKS },
    );
    if (
      !periods.error && Number.isSafeInteger(periods.data) && periods.data >= 0
    ) {
      listingPeriodsSealed = periods.data;
    }
  } catch (_error) {
    // A failed maintenance call must not prevent the existing tick work.
  }
  if (listingPeriodsSealed === null) {
    console.error("stock_market_listing_period_maintenance_failed");
  }

  const due = await client.rpc("list_due_stock_market_games_v2", {
    p_now: new Date().toISOString(),
    p_limit: MAX_DUE_GAMES,
  });
  if (due.error) {
    return json(500, {
      ok: false,
      error: {
        code: "due_game_discovery_failed",
        message: "Could not enumerate due Stock Runtime V2 games.",
      },
    });
  }

  const candidates = ((due.data || []) as DueGame[]).flatMap((row) => {
    const gameSessionId = String(row.game_session_id || "").trim();
    const currentTick = Number(row.current_tick_index);
    if (!gameSessionId || !Number.isSafeInteger(currentTick) || currentTick < 0) return [];
    const seed = String(row.simulation_seed || "").trim();
    return [{ gameSessionId, tickIndex: currentTick + 1, seed: seed || undefined }];
  });

  const results: Array<Record<string, unknown>> = [];
  let ticked = 0;
  let closed = 0;
  let failed = 0;

  for (const candidate of candidates) {
    const { gameSessionId, tickIndex, seed } = candidate;
    const internalSecret = crypto.randomUUID();
    const storylineFailures: Array<Record<string, unknown>> = [];
    try {
      const runnerRequest = new Request(
        "https://scheduler.internal/stock-market-runner",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [INTERNAL_RUNNER_HEADER]: internalSecret,
          },
          body: JSON.stringify({
            action: "run_tick",
            gameSessionId,
            tickIndex,
            ...(seed ? { seed } : {}),
          }),
        },
      );

      const runnerResponse = await handleStockMarketRunnerRequest(runnerRequest, {
        createServiceClient: (env) => createClient(
          env.supabaseUrl,
          env.supabaseServiceRoleKey,
          {
            auth: { autoRefreshToken: false, persistSession: false },
            global: {
              headers: {
                "x-client-info": "econovaria-stock-market-orchestrator-runner-v3",
              },
            },
          },
        ) as any,
        createRepository: (serviceClient) =>
          new RuntimeCursorStockMarketRunnerRepository(serviceClient as any),
        readRunnerSecret: () => internalSecret,
        createStorylineRunnerAfterTick,
        logStorylineRunnerFailure: (failure) => {
          storylineFailures.push({
            code: failure.code,
            message: failure.message,
            retryable: failure.retryable,
          });
          console.warn("stock_market_orchestrator_storyline_after_tick_failed", {
            gameSessionId,
            code: failure.code,
            message: failure.message,
            retryable: failure.retryable,
          });
        },
      });
      const payload = await readJson(runnerResponse);

      if (
        runnerResponse.status === 409 &&
        payload?.error?.code === "stock_market_closed"
      ) {
        closed += 1;
        results.push({ gameSessionId, outcome: "closed" });
        continue;
      }

      if (!runnerResponse.ok || payload?.ok !== true) {
        failed += 1;
        console.error("stock_market_orchestrator_game_failed", {
          gameSessionId,
          code: payload?.error?.code || `http_${runnerResponse.status}`,
        });
        results.push({ gameSessionId, outcome: "failed", storylineFailures });
        continue;
      }

      ticked += 1;
      results.push({
        gameSessionId,
        outcome: "ticked",
        tickIndex: Number(payload.tickIndex || 0),
        ticksInserted: Number(payload.ticksInserted || 0),
        storylineFailures,
      });
    } catch (error) {
      failed += 1;
      console.error("stock_market_orchestrator_game_failed", {
        gameSessionId,
        message: error instanceof Error ? error.message : String(error),
      });
      results.push({ gameSessionId, outcome: "failed", storylineFailures });
    }
  }

  const ok = failed === 0 && listingPeriodsSealed !== null;
  return json(ok ? 200 : 500, {
    ok,
    listingPeriodsSealed,
    candidateGames: candidates.length,
    ticked,
    closed,
    failed,
    results,
  });
});

function unauthorized(): Response {
  return json(401, {
    ok: false,
    error: {
      code: "invalid_scheduler_token",
      message: "Scheduler authentication failed.",
    },
  });
}

function environmentValue(name: string): string {
  try {
    return String(Deno.env.get(name) || "").trim();
  } catch {
    return "";
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function readJson(response: Response): Promise<any> {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
