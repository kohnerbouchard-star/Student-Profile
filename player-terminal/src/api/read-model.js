import { marketPulseForAssets, normalizeMarket, normalizeMarketRead, normalizeMarketAssetRead } from "./market-read-model.js";
import { projectBankingBalanceAmounts } from "./banking-balance-values.js";
import { normalizeBankingRead } from "./banking-read-model.js";
import { normalizeStore, normalizeInventory, normalizeInventoryRead, storeListingCoverage } from "./store-inventory-read-model.js";
import { normalizeContracts } from "./contracts-read-model.js";
import { withExpiredWrittenReceipts } from "../features/contracts/contract-read-model.js";
import { normalizePortfolio } from "./portfolio-read-model.js";
import { list, object, text, number, optionalNumber } from "./read-model-values.js";
import { parsePlayerInstant } from "../core/date-time.js";
import {
  normalizeMarketNews,
  normalizeCountriesRead,
  normalizeWorldNewsRead,
  linkCountryRelations
} from "./country-news-read-model.js";

function initials(name) {
  const letters = text(name, "Player")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
  return letters || "PL";
}

function playerFacingId(...values) {
  for (const value of values) {
    const candidate = text(value);
    if (!candidate) continue;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate)) {
      return candidate;
    }
  }
  return "—";
}

function emptyTerminalData() {
  return {
    session: {
      playerId: "",
      displayName: "Player",
      initials: "PL",
      gameSessionId: "",
      playerSessionId: "",
      travelRecoveryScopeRef: "",
      gameName: "Econovaria",
      gameCode: "—",
      status: "LIVE",
      countryId: "",
      countryName: "Unassigned",
      capital: "Not assigned",
      currencyCode: "ECO",
      currencyName: "Credits",
      currencySymbolAsset: "",
      rank: 0,
      level: 0,
      xp: 0,
      nextLevelXp: 1
    },
    dashboard: {
      netWorth: null,
      liquidBalance: null,
      savingsBalance: null,
      portfolioValue: null,
      inventoryValue: null,
      liabilities: null,
      dailyChange: null,
      contractsActive: null,
      contractsDueSoon: null,
      unreadNotifications: 0,
      marketStatus: "CLOSED",
      economyPhase: "Unavailable",
      inflationRate: 0,
      baseRate: 0,
      countryScore: 0,
      marketPulse: [],
      worldEvents: []
    },
    countries: [],
    news: { categories: ["All"], selectedId: "", items: [] },
    market: { status: "CLOSED", nextClose: "Schedule unavailable", sectors: ["All"], selectedAssetId: "", assets: [] },
    portfolio: {
      netWorth: 0,
      totalAssets: 0,
      liabilities: null,
      dailyChange: 0,
      totalGain: 0,
      totalGainPercent: 0,
      history: [],
      allocation: [],
      countryExposure: []
    },
    store: { categories: ["All"], items: [] },
    contracts: {
      tabs: ["Active", "Available", "Submitted", "Completed"],
      lifecycle: ["Available", "Active", "Submitted", "Completed"],
      items: []
    },
    inventory: { capacity: null, capacityUsed: null, capacityMax: null, categories: ["All"], items: [] },
    banking: {
      checking: { accountId: "CHECKING", balance: null, available: null, pending: null },
      savings: { configured: false, accountId: "NOT CONFIGURED", balance: null, available: null, interestRate: null, interestEarned: null },
      creditConfigured: false,
      transfersConfigured: false,
      creditScore: null,
      transferLimit: null,
      balances: [],
      generatedAt: "",
      staleAt: "",
      stale: false,
      pagination: { cursor: null, nextCursor: null, hasMore: false, limit: 50 },
      transactions: []
    },
    business: {
      configured: false,
      company: {
        name: "Business not configured",
        registration: "—",
        status: "Unavailable",
        industry: "Not configured",
        headquarters: "Not configured",
        cash: 0,
        reputation: 0,
        reputationLabel: "No business profile",
        summary: "The player business service is not connected for this game."
      },
      operations: { employees: 0, output: 0, backlog: 0, capacityUse: 0, maxRun: 0, capacityNote: "No production capacity is configured." },
      products: [],
      suppliers: []
    },
    marketplace: { configured: false, categories: ["All"], volume: 0, activeSellers: 0, feeRate: 0, listings: [], myListings: [] },
    crafting: { workshopLevel: "Unavailable", workshopNote: "No workshop is configured.", materialSlotsUsed: 0, materialSlotsMax: 0, queue: [], recipes: [] },
    loans: { configured: false, creditScore: null, availableCredit: null, outstanding: null, nextPayment: null, onTimeRate: null, paymentsMade: null, offers: [], activeLoans: [], schedule: [] },
    messages: { unread: 0, threads: [] },
    progression: {
      configured: false,
      level: 0,
      title: "Progression not configured",
      playerName: "Player",
      summary: "The progression service is not connected for this game.",
      xp: 0,
      nextLevelXp: 1,
      skillPoints: 0,
      reputation: [],
      milestones: [],
      skills: [],
      achievements: [],
      licenses: []
    },
    notifications: []
  };
}

function normalizeAttendanceToday(rawAttendance) {
  const today = rawAttendance?.today;
  if (!today) return null;
  if (!["not_recorded", "recorded"].includes(today.state) ||
    typeof today.attendanceDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today.attendanceDate) ||
    typeof today.timezone !== "string" || !today.timezone || today.timezone.length > 80) return { state: "unavailable" };
  const { state, attendanceDate, timezone } = today;
  if (state === "not_recorded") {
    const recorded = today.recentCheckIn;
    const validCheckIn = typeof recorded?.attendanceDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(recorded.attendanceDate) && recorded.attendanceDate !== attendanceDate &&
      Number.isFinite(parsePlayerInstant(recorded.clockedInAt));
    return {
      state, attendanceDate, timezone,
      ...(validCheckIn ? { recentCheckIn: { attendanceDate: recorded.attendanceDate, clockedInAt: recorded.clockedInAt } } : {}),
    };
  }
  if (!["present", "late", "excused", "absent"].includes(today.status)) return { state: "unavailable" };
  return {
    state, attendanceDate, timezone, status: today.status,
    clockedInAt: Number.isFinite(parsePlayerInstant(today.clockedInAt)) ? today.clockedInAt : null,
  };
}

function normalizeSession(rawSession, rawDashboard, base) {
  const direct = object(rawSession);
  const attendanceToday = normalizeAttendanceToday(direct.attendance);
  const scopeRef = direct.session?.travelRecoveryScopeRef ?? direct.travelRecoveryScopeRef;
  const travelRecoveryScopeRef = typeof scopeRef === "string" && /^trs_[0-9a-f]{32}$/u.test(scopeRef) ? scopeRef : "";
  if (direct.playerId || direct.gameSessionId) {
    const displayName = text(direct.displayName, base.displayName);
    return {
      ...base,
      ...direct,
      attendanceToday,
      displayName,
      initials: text(direct.initials, initials(displayName)),
      playerSessionId: text(direct.playerSessionId, base.playerSessionId),
      travelRecoveryScopeRef
    };
  }

  const game = object(direct.gameSession);
  const player = object(direct.player);
  const session = object(direct.session);
  const dashboard = object(rawDashboard);
  const me = object(dashboard.me);
  const cash = object(me.cash);
  const balances = list(direct.balances);
  const primaryBalance = balances.find((entry) => text(entry.accountType).toLowerCase() === "checking") || {};
  const displayName = text(player.displayName || me.displayName, base.displayName);
  const assignment = object(player.countryAssignment);
  const countryAssignment = assignment.code && assignment.name && assignment.capital
    ? { code: assignment.code, name: assignment.name, capital: assignment.capital }
    : player.countryAssignment === null ? null : undefined;
  const countryCode = text(countryAssignment?.code || (countryAssignment === null ? "" : me.countryCode));
  const currencyCode = text(cash.primaryCurrencyCode || primaryBalance.currencyCode || player.currencyCode, base.currencyCode);

  return {
    ...base,
    attendanceToday,
    playerId: playerFacingId(player.playerIdentifier, player.playerId, me.playerIdentifier),
    displayName,
    initials: initials(displayName),
    gameSessionId: text(game.id || object(dashboard.gameSession).id),
    playerSessionId: text(session.id),
    travelRecoveryScopeRef,
    gameName: text(game.name || object(dashboard.gameSession).name, base.gameName),
    gameCode: text(direct.gameCode, base.gameCode),
    status: text(game.status || session.status, base.status).toUpperCase(),
    countryId: countryCode.toLowerCase(),
    countryName: text(countryAssignment?.name, countryCode || base.countryName),
    capital: text(countryAssignment?.capital, base.capital),
    ...(countryAssignment === undefined ? {} : { countryAssignment }),
    currencyCode,
    currencyName: currencyCode
  };
}

function normalizeNotifications(snapshot) {
  return normalizeNotificationItems(snapshot.unseenCutscenes);
}

function normalizeNotificationItems(items) {
  return list(items).map((delivery) => ({
    id: text(delivery.deliveryId || delivery.id),
    notificationId: text(delivery.notificationId),
    title: text(delivery.title, "Notification"),
    detail: text(delivery.summary || delivery.detail),
    tone: ["critical", "high", "urgent"].includes(text(delivery.priority).toLowerCase())
      ? "warn"
      : text(delivery.priority).toLowerCase() === "low"
        ? "cyan"
        : "purple",
    status: text(delivery.status, delivery.seenAt ? "read" : "unread"),
    deliveredAt: text(delivery.deliveredAt),
    seenAt: text(delivery.seenAt)
  }));
}

function snapshotInventoryValue(snapshot) {
  if (object(snapshot.optionalPanels).store === "unavailable") return null;
  const store = object(object(snapshot.me).store);
  if (!Array.isArray(store.inventory)) return null;
  const prices = new Map(list(store.listings).map((item) => [item.id || item.itemId, optionalNumber(item.price)]));
  let total = 0;
  for (const holding of store.inventory) {
    const price = prices.get(holding.itemId);
    const quantity = optionalNumber(holding.quantityOwned);
    if (!Number.isFinite(price) || quantity === null) return null;
    total += price * quantity;
  }
  return Number.isFinite(total) ? total : null;
}

function applyDashboardSnapshot(data, rawDashboard) {
  const snapshot = object(rawDashboard);
  if (!snapshot.gameSession || !snapshot.me || !snapshot.public) {
    data.dashboard = { ...data.dashboard, ...snapshot };
    return data;
  }

  const publicMarket = object(object(snapshot.public).market);
  const newsItems = normalizeMarketNews(publicMarket.news, publicMarket.stocks);
  data.news = {
    categories: ["All", ...new Set(newsItems.map((item) => item.category).filter(Boolean))],
    selectedId: newsItems[0]?.id || "",
    items: newsItems
  };
  data.market = normalizeMarket(snapshot, newsItems);
  data.portfolio = normalizePortfolio(snapshot);
  const optionalPanels = object(snapshot.optionalPanels);
  const storeUnavailable = optionalPanels.store === "unavailable";
  const contractsUnavailable = optionalPanels.contracts === "unavailable";
  if (!storeUnavailable) {
    data.store = normalizeStore(snapshot);
    data.inventory = normalizeInventory(snapshot);
  }
  if (!contractsUnavailable) data.contracts = normalizeContracts(snapshot);
  data.notifications = normalizeNotifications(snapshot);

  const cash = object(object(snapshot.me).cash);
  const primaryCurrency = text(cash.primaryCurrencyCode, data.session.currencyCode);
  const checkingBalances = list(cash.balances).filter((entry) => text(entry.accountType).toLowerCase() === "checking");
  const primaryBalance = checkingBalances.find((entry) => text(entry.currencyCode).toUpperCase() === primaryCurrency.toUpperCase()) || {};
  const currentChecking = object(data.banking.checking);
  const sameCurrencyLedger = Object.hasOwn(currentChecking, "configured") &&
    currentChecking.currencyCode === primaryCurrency.toUpperCase();
  if (!sameCurrencyLedger) {
    const amounts = projectBankingBalanceAmounts(primaryBalance, { deriveMissing: false });
    data.banking = {
      ...data.banking,
      checking: {
        accountId: text(primaryBalance.accountType, "CHECKING").toUpperCase(),
        ...amounts,
        pending: amounts.heldAmount,
        currencyCode: primaryCurrency.toUpperCase()
      }
    };
  }
  data.session.currencyCode = primaryCurrency;
  data.session.currencyName = primaryCurrency;
  const countryCode = text(object(snapshot.me).countryCode);
  if (data.session.countryAssignment === undefined) {
    data.session.countryId = countryCode.toLowerCase();
    data.session.countryName = countryCode || data.session.countryName;
  }

  const activeContracts = data.contracts.items.filter((item) => item.status === "Active");
  const marketPulse = marketPulseForAssets(data.market.assets);
  const worldEvents = newsItems.slice(0, 5).map((item) => ({
    id: item.id,
    title: item.title,
    region: item.countryIds[0]?.toUpperCase() || "Global",
    impact: item.summary,
    tone: item.tone
  }));
  const reportedMarketStatus = text(object(snapshot.gameSession).marketStatus).toUpperCase();
  data.dashboard = {
    ...data.dashboard,
    netWorth: optionalNumber(object(snapshot.me).netWorth),
    liquidBalance: optionalNumber(primaryBalance.balance) ?? optionalNumber(cash.totalBalance),
    portfolioValue: optionalNumber(object(object(object(snapshot.me).stocks).portfolio).holdingsMarketValue),
    // Only estimate when every owned item has a published price and quantity.
    inventoryValue: snapshotInventoryValue(snapshot),
    dailyChange: null,
    contractsActive: !contractsUnavailable && Array.isArray(object(object(snapshot.me).contracts).progress) ? activeContracts.length : null,
    contractsDueSoon: !contractsUnavailable && Array.isArray(object(object(snapshot.me).contracts).progress) ? activeContracts.filter((contract) => contract.urgency === "high").length : null,
    unreadNotifications: data.notifications.length,
    marketStatus: reportedMarketStatus || "CLOSED",
    ...(["OPEN", "CLOSED"].includes(reportedMarketStatus) ? { reportedMarketStatus } : {}),
    marketPulse,
    worldEvents
  };
  if (snapshot.optionalPanels) data.dashboard.optionalPanels = { ...optionalPanels };
  else delete data.dashboard.optionalPanels;
  data.progression.playerName = data.session.displayName;
  return data;
}

export function readSessionContext(rawSession) {
  const response = object(rawSession);
  if (response.gameSessionId || response.playerSessionId) {
    return {
      gameSessionId: text(response.gameSessionId),
      playerSessionId: text(response.playerSessionId)
    };
  }
  return {
    gameSessionId: text(object(response.gameSession).id),
    playerSessionId: text(object(response.session).id)
  };
}

export function normalizeTerminalBootstrap(rawSession, rawDashboard) {
  const data = emptyTerminalData();
  data.session = normalizeSession(rawSession, rawDashboard, data.session);
  data.progression.playerName = data.session.displayName;
  return applyDashboardSnapshot(data, rawDashboard);
}

export function mergeTerminalRead(data, endpointKey, response) {
  const next = { ...data };
  if (endpointKey === "dashboard") return applyDashboardSnapshot(next, response);
  if (endpointKey === "countries") {
    next.countries = normalizeCountriesRead(response, data);
    const playerCountry = next.countries.find((country) => country.isPlayerCountry);
    if (playerCountry) {
      next.session = {
        ...data.session,
        countryId: playerCountry.id,
        countryName: playerCountry.name,
        capital: playerCountry.capital,
        currencyCode: playerCountry.currencyCode || data.session.currencyCode,
        currencyName: playerCountry.currencyCode || data.session.currencyName
      };
      next.dashboard = {
        ...data.dashboard,
        economyPhase: playerCountry.condition,
        inflationRate: playerCountry.inflation,
        baseRate: playerCountry.baseRate,
        countryScore: playerCountry.stability
      };
    }
  }
  if (endpointKey === "news") {
    next.news = normalizeWorldNewsRead(response, data);
    next.countries = linkCountryRelations(data.countries, data.market.assets, next.news.items);
    next.dashboard = {
      ...data.dashboard,
      worldEvents: next.news.items.slice(0, 5).map((item) => ({
        id: item.id,
        title: item.title,
        region: item.countryIds[0]?.toUpperCase() || "Global",
        impact: item.summary,
        tone: item.tone
      }))
    };
  }
  if (endpointKey === "market") {
    next.market = normalizeMarketRead(response, data.market);
    next.dashboard = {
      ...data.dashboard,
      marketPulse: marketPulseForAssets(next.market.assets)
    };
  }
  if (endpointKey === "marketAsset") {
    next.market = normalizeMarketAssetRead(response, data.market);
  }
  if (endpointKey === "marketWatchlist") {
    const body = object(response);
    next.market = {
      ...data.market,
      assets: data.market.assets.map((asset) => asset.id === body.assetId
        ? { ...asset, watchlisted: body.isWatchlisted === true }
        : asset)
    };
  }
  if (endpointKey === "store") {
    const body = object(response);
    const snapshot = { me: { store: { listings: list(body.items), products: list(body.products), inventory: data.inventory.items.map((item) => ({
      inventoryId: item.id,
      itemId: item.storeItemId,
      itemName: item.name,
      quantityOwned: item.quantity,
      quantityReserved: item.state === "Reserved" ? item.quantity : 0
    })) } } };
    next.store = { ...normalizeStore(snapshot), listingCoverage: storeListingCoverage(body) };
  }
  if (endpointKey === "contracts") {
    const body = object(response);
    const snapshot = { me: { contracts: { available: list(body.contracts), progress: list(body.progress) } } };
    next.contracts = withExpiredWrittenReceipts(normalizeContracts(snapshot), body);
  }
  if (endpointKey === "portfolio") {
    const portfolio = object(response);
    next.portfolio = normalizePortfolio({ me: {
      netWorth: object(portfolio.summary).totalEquity,
      cash: { totalBalance: object(portfolio.cash).balance },
      stocks: { portfolio: object(portfolio.summary), holdings: list(portfolio.holdings) }
    } });
  }
  if (endpointKey === "inventory") {
    next.inventory = normalizeInventoryRead(response);
  }
  if (endpointKey === "banking") {
    next.banking = normalizeBankingRead(response, data.banking, data.session?.currencyCode);
    next.dashboard = {
      ...data.dashboard,
      liquidBalance: next.banking.checking.balance,
      savingsBalance: next.banking.savings.configured ? next.banking.savings.balance : null
    };
  }
  if (endpointKey === "notifications") {
    next.notifications = normalizeNotificationItems(object(response).items);
    next.dashboard = {
      ...data.dashboard,
      unreadNotifications: next.notifications.length
    };
  }
  if (endpointKey === "notificationsRead") {
    const processedIds = new Set(list(object(response).deliveries).map((delivery) =>
      text(delivery.deliveryId)
    ).filter(Boolean));
    next.notifications = data.notifications.filter((notification) =>
      !processedIds.has(notification.id)
    );
    next.dashboard = {
      ...data.dashboard,
      unreadNotifications: next.notifications.length
    };
  }
  return next;
}
