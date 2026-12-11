import { projectDashboardPanels } from "./dashboardPanelProjection.ts";
import { readFailed } from "./dashboardReadFailure.ts";
import { readDashboardCountryAssignments } from "./dashboardCountryAssignmentRead.ts";
import {
  type AccountBalanceRow,
  normalizeCurrencyCode,
  type StockHoldingRow,
} from "./dashboardFinancialProjection.ts";
import type {
  PlayerGameDashboardMarketNewsDto,
  PlayerGameDashboardReadInput,
  PlayerGameDashboardRepository,
  PlayerGameDashboardSnapshot,
} from "../contracts/playerGameDashboardContracts.ts";
import {
  PlayerGameDashboardError,
} from "../contracts/playerGameDashboardContracts.ts";
import {
  type StockMarketBoardStockDto,
  type StockMarketOpenStateReadRepository,
  type StockMarketPlayerOrderDto,
  type StockMarketPlayerTradeDto,
  type StockMarketReadRepository,
  StockMarketReadError,
} from "../../stocks/index.ts";
import { marketBulletinReference } from "../../../shared/marketBulletinReference.ts";
import {
  DashboardStoreListingsReadError,
  type DashboardStoreListingsReadQuery,
} from "../../store/dashboardListingsContract.ts";
import type { PlayerContractsReadQuery } from "../../contracts/index.ts";

import {
  CASH_SELECT,
  type CountryInfo,
  GAME_SESSION_SELECT,
  type GameSessionRow,
  INVENTORY_SELECT,
  type InventoryHoldingRow,
  MARKET_NEWS_SELECT,
  ORDER_SELECT,
  PLAYER_SELECT,
  type PlayerRow,
  type StockMarketEventRow,
  type StockOrderRow,
  type StockTradeRow,
  STORE_PURCHASE_SELECT,
  type StorePurchaseRow,
  type SupabasePlayerGameDashboardClient,
  TRADE_SELECT,
} from "./dashboardReadRows.ts";
import {
  toMarketNewsDto,
  toOrderDto,
  toTradeDto,
} from "./dashboardReadProjection.ts";

export interface PlayerGameDashboardReadDependencies {
  readonly stockMarketReadRepository: StockMarketReadRepository;
  readonly stockMarketOpenStateReadRepository: StockMarketOpenStateReadRepository;
  readonly playerContractsReadQuery: PlayerContractsReadQuery;
  readonly storeListingsReadQuery: DashboardStoreListingsReadQuery;
}

export class SupabasePlayerGameDashboardRepository
  implements PlayerGameDashboardRepository {
  private readonly dependencies: PlayerGameDashboardReadDependencies;

  constructor(
    private readonly client: SupabasePlayerGameDashboardClient,
    dependencies: PlayerGameDashboardReadDependencies,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.dependencies = {
      stockMarketReadRepository: dependencies.stockMarketReadRepository,
      stockMarketOpenStateReadRepository: dependencies.stockMarketOpenStateReadRepository,
      playerContractsReadQuery: dependencies.playerContractsReadQuery,
      storeListingsReadQuery: dependencies.storeListingsReadQuery,
    };
  }

  async read(
    input: PlayerGameDashboardReadInput,
  ): Promise<PlayerGameDashboardSnapshot> {
    const [
      gameSession,
      marketOpen,
      publicMarket,
      players,
      countryByPlayerId,
      financialBalances,
      holdings,
      orders,
      trades,
      storePanel,
      inventory,
      purchases,
      marketNews,
      contractsPanel,
    ] = await Promise.all([
      this.readGameSession(input.gameSessionId),
      this.dependencies.stockMarketOpenStateReadRepository.read(input.gameSessionId, this.now()),
      this.readPublicStockMarket(input.gameSessionId),
      this.readActivePlayers(input.gameSessionId),
      this.readCountryAssignments(input.gameSessionId),
      this.readFinancialBalances(input.gameSessionId),
      this.readStockHoldings(input.gameSessionId),
      this.readStockOrders(input),
      this.readStockTrades(input),
      readOptionalPanel(() => this.readStoreListings(input.gameSessionId), []),
      this.readInventory(input),
      this.readRecentPurchases(input),
      this.readMarketNews(input.gameSessionId),
      readOptionalPanel(() => this.dependencies.playerContractsReadQuery.read({
        gameSessionId: input.gameSessionId,
        playerId: input.playerId,
      }), { available: [], progress: [] }),
    ]);

    const storeListings = storePanel.value;
    const playerContracts = contractsPanel.value;
    const optionalPanels = { store: storePanel.state, contracts: contractsPanel.state };
    return projectDashboardPanels({ input, gameSession, marketOpen, publicMarket, players, countryByPlayerId, financialBalances, holdings, orders, trades, storeListings, inventory, purchases, marketNews, playerContracts, optionalPanels });
  }

  private async readGameSession(
    gameSessionId: string,
  ): Promise<GameSessionRow> {
    const response = await this.client
      .from("game_sessions")
      .select(GAME_SESSION_SELECT)
      .eq("id", gameSessionId)
      .maybeSingle();

    if (response.error) {
      throw readFailed();
    }

    const row = response.data as GameSessionRow | null;

    if (!row?.id) {
      throw new PlayerGameDashboardError(
        "game_dashboard_game_session_not_found",
        "Game dashboard game session could not be found.",
        404,
      );
    }

    return row;
  }

  private async readPublicStockMarket(
    gameSessionId: string,
  ): Promise<{
    readonly tickIndex: number;
    readonly stocks: readonly StockMarketBoardStockDto[];
  }> {
    try {
      const result = await this.dependencies.stockMarketReadRepository.read({
        gameSessionId,
        includeHistory: false,
        historyLimit: 1,
      });

      return {
        tickIndex: result.tickIndex,
        stocks: result.stocks,
      };
    } catch (error) {
      if (error instanceof StockMarketReadError) {
        throw new PlayerGameDashboardError(
          error.code === "game_session_not_found"
            ? "game_dashboard_game_session_not_found"
            : "game_dashboard_read_failed",
          error.message,
          error.status,
        );
      }

      throw error;
    }
  }

  private async readActivePlayers(
    gameSessionId: string,
  ): Promise<readonly PlayerRow[]> {
    const response = await this.client
      .from("players")
      .select(PLAYER_SELECT)
      .eq("game_session_id", gameSessionId)
      .eq("status", "active")
      .order("display_name", { ascending: true });

    if (response.error) {
      throw readFailed();
    }

    return (response.data ?? []) as PlayerRow[];
  }

  private async readCountryAssignments(
    gameSessionId: string,
  ): Promise<ReadonlyMap<string, CountryInfo>> {
    return await readDashboardCountryAssignments(this.client, gameSessionId);
  }

  private async readFinancialBalances(
    gameSessionId: string,
  ): Promise<readonly AccountBalanceRow[]> {
    const response = await this.client
      .from("account_balances")
      .select(CASH_SELECT)
      .eq("game_session_id", gameSessionId)
      .in("account_type", ["checking", "savings"])
      .order("account_type", { ascending: true })
      .order("currency_code", { ascending: true });

    if (response.error) {
      throw readFailed();
    }

    return (response.data ?? []) as AccountBalanceRow[];
  }

  private async readStockHoldings(
    gameSessionId: string,
  ): Promise<readonly StockHoldingRow[]> {
    const response = await this.client.rpc("read_game_stock_positions_v1", {
      p_game_session_id: gameSessionId,
    });
    if (response.error || !Array.isArray(response.data)) throw readFailed();
    const rows = response.data as StockHoldingRow[];
    if (
      rows.some((row) =>
        !row || row.game_session_id !== gameSessionId ||
        !normalizeCurrencyCode(row.listing_currency_code)
      )
    ) throw readFailed();
    return rows;
  }

  private async readStockOrders(
    input: PlayerGameDashboardReadInput,
  ): Promise<readonly StockMarketPlayerOrderDto[]> {
    const response = await this.client
      .from("stock_orders")
      .select(ORDER_SELECT)
      .eq("game_session_id", input.gameSessionId)
      .eq("player_id", input.playerId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (response.error) {
      throw readFailed();
    }

    return ((response.data ?? []) as StockOrderRow[]).map(toOrderDto);
  }

  private async readStockTrades(
    input: PlayerGameDashboardReadInput,
  ): Promise<readonly StockMarketPlayerTradeDto[]> {
    const response = await this.client
      .from("stock_trades")
      .select(TRADE_SELECT)
      .eq("game_session_id", input.gameSessionId)
      .eq("player_id", input.playerId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (response.error) {
      throw readFailed();
    }

    return ((response.data ?? []) as StockTradeRow[]).map(toTradeDto);
  }

  private async readStoreListings(gameSessionId: string) {
    try {
      return await this.dependencies.storeListingsReadQuery.read(gameSessionId);
    } catch (error) {
      if (error instanceof DashboardStoreListingsReadError) throw readFailed();
      throw error;
    }
  }

  private async readInventory(
    input: PlayerGameDashboardReadInput,
  ): Promise<readonly InventoryHoldingRow[]> {
    const response = await this.client
      .from("inventory_holdings")
      .select(INVENTORY_SELECT)
      .eq("game_session_id", input.gameSessionId)
      .eq("player_id", input.playerId)
      .order("updated_at", { ascending: false });

    if (response.error) {
      throw readFailed();
    }

    return (response.data ?? []) as InventoryHoldingRow[];
  }

  private async readRecentPurchases(
    input: PlayerGameDashboardReadInput,
  ): Promise<readonly StorePurchaseRow[]> {
    const response = await this.client
      .from("store_purchases")
      .select(STORE_PURCHASE_SELECT)
      .eq("game_session_id", input.gameSessionId)
      .eq("player_id", input.playerId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (response.error) {
      throw readFailed();
    }

    return (response.data ?? []) as StorePurchaseRow[];
  }

  private async readMarketNews(
    gameSessionId: string,
  ): Promise<readonly PlayerGameDashboardMarketNewsDto[]> {
    const response = await this.client
      .from("stock_market_events")
      .select(MARKET_NEWS_SELECT)
      .eq("game_session_id", gameSessionId)
      .eq("visibility", "public")
      .eq("is_active", true)
      .order("created_tick", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(25);

    if (response.error) {
      throw readFailed();
    }

    return await Promise.all(
      ((response.data ?? []) as StockMarketEventRow[]).map(async (row) =>
        toMarketNewsDto(row, await marketBulletinReference(gameSessionId, row.id))
      ),
    );
  }
}


// Only the two convenience reads enter this boundary. Game/session/financial
// reads remain in the rejecting Promise.all, and authorization errors propagate.
async function readOptionalPanel<T>(read: () => Promise<T>, unavailable: T): Promise<{
  readonly state: "ready" | "unavailable"; readonly value: T;
}> {
  try {
    return { state: "ready", value: await read() };
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error
      ? error.status : null;
    if (status === 401 || status === 403) throw error;
    return { state: "unavailable", value: unavailable };
  }
}
