window.createLoginGameSelection = function createLoginGameSelection(ownerScope) {
  "use strict";

  const {
    runtime, normalizedGameSession, clearMessage, showMessage, text, VALID_DIFFICULTIES,
    setFormBusy, api, errorMessage, persistSafeAdminStatus,
  } = ownerScope;
  const GAME_PAGE_SIZE = 3;

  function renderGameSelection(gameSessions, notice = "", kind = "ok") {
    const loginStep = runtime.document.getElementById("adminLoginStep");
    const gamesStep = runtime.document.getElementById("adminGamesStep");
    const createStep = runtime.document.getElementById("adminCreateGameStep");
    const list = runtime.document.getElementById("adminGameList");
    const node = runtime.document.getElementById("selectedGameMessage");
    if (!loginStep || !gamesStep || !list) return;

    ownerScope.adminGames = Array.isArray(gameSessions)
      ? gameSessions.map(normalizedGameSession).filter((session) => session.id)
      : [];
    const pageCount = Math.max(1, Math.ceil(ownerScope.adminGames.length / GAME_PAGE_SIZE));
    ownerScope.adminGamePage = Math.min(ownerScope.adminGamePage, pageCount - 1);
    list.replaceChildren();
    clearMessage(node);
    node?.setAttribute("role", "status");
    node?.setAttribute("aria-atomic", "true");

    if (!ownerScope.adminGames.length) {
      showMessage(node, notice || "You have no active games. Create a game to get started.", kind);
    } else {
      const start = ownerScope.adminGamePage * GAME_PAGE_SIZE;
      ownerScope.adminGames.slice(start, start + GAME_PAGE_SIZE).forEach((session) => {
        const button = runtime.document.createElement("button");
        const name = runtime.document.createElement("strong");
        const detail = runtime.document.createElement("span");
        button.type = "button";
        button.className = "game-row";
        button.dataset.gameId = session.id;
        name.textContent = session.name;
        detail.textContent = `${session.status} session`;
        button.append(name, detail);
        button.addEventListener("click", () => openAdminTerminal(session.id));
        list.append(button);
      });
      if (notice) showMessage(node, notice, kind);
    }

    const pagination = runtime.document.getElementById("adminGamePagination");
    const pageLabel = runtime.document.getElementById("adminGamePageLabel");
    const previous = runtime.document.getElementById("previousAdminGames");
    const next = runtime.document.getElementById("nextAdminGames");
    pagination?.classList.toggle("hidden", pageCount <= 1);
    if (pageLabel) pageLabel.textContent = `${ownerScope.adminGamePage + 1} / ${pageCount}`;
    if (previous) previous.disabled = ownerScope.adminGamePage <= 0;
    if (next) next.disabled = ownerScope.adminGamePage >= pageCount - 1;

    loginStep.classList.add("hidden");
    createStep?.classList.add("hidden");
    gamesStep.classList.remove("hidden");
  }

  function changeGamePage(delta) {
    ownerScope.adminGamePage = Math.max(0, ownerScope.adminGamePage + delta);
    renderGameSelection(ownerScope.adminGames);
    const list = runtime.document.getElementById("adminGameList");
    list.scrollTop = 0;
    list.querySelector(".game-row")?.focus();
  }

  function openAdminTerminal(gameSessionId) {
    const id = String(gameSessionId || "").trim();
    if (!id) return;
    const destination = new URL("admin/", runtime.document.baseURI).href;
    const scopedDestination = runtime.EconovariaAdminGameSelection?.urlFor?.(
      id,
      destination,
    );
    if (!scopedDestination) {
      throw new Error("The administrator game route could not be created.");
    }
    runtime.location.assign(scopedDestination);
  }

  function showAdminGameCreation() {
    runtime.document.getElementById("adminGamesStep")?.classList.add("hidden");
    runtime.document.getElementById("adminCreateGameStep")?.classList.remove("hidden");
    clearMessage(runtime.document.getElementById("adminNewGameMessage"));
    runtime.document.getElementById("adminNewLicenseCode")?.focus();
  }

  function cancelAdminGameCreation() {
    ownerScope.pendingGameIdempotencyKey = "";
    runtime.document.getElementById("adminCreateGameForm")?.reset();
    renderGameSelection(ownerScope.adminGames);
  }

  function newGameIdempotencyKey() {
    const uuid = String(runtime.crypto?.randomUUID?.() || "");
    if (!uuid) throw new Error("A secure game request identifier could not be generated.");
    return `game:${uuid}`;
  }

  function returnAfterCreation() {
    ownerScope.clearAdminState();
    ownerScope.adminGames = [];
    ownerScope.adminGamePage = 0;
    const byId = id => runtime.document.getElementById(id);
    byId("adminGameList").replaceChildren();
    byId("adminCreateGameStep").classList.add("hidden");
    byId("adminGamesStep").classList.add("hidden");
    byId("adminLoginStep").classList.remove("hidden");
    byId("adminForm").reset();
    showMessage(byId("adminMessage"), "Game created. Sign in again to see your updated games.", "bad");
    byId("adminEmail").focus();
  }

  async function handleAdminCreateGame(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const node = runtime.document.getElementById("adminNewGameMessage");
    const input = {
      licenseCode: text("adminNewLicenseCode"),
      sessionName: text("adminNewGameName"),
      timeZone: text("adminNewGameTimeZone"),
      difficulty: text("adminNewGameDifficulty")
    };
    clearMessage(node);
    if (!input.licenseCode || !input.sessionName || !input.timeZone || !VALID_DIFFICULTIES.has(input.difficulty)) {
      showMessage(node, "Complete every game field and select a valid difficulty.", "bad");
      return;
    }
    if (!ownerScope.pendingGameIdempotencyKey) ownerScope.pendingGameIdempotencyKey = newGameIdempotencyKey();
    const back = runtime.document.getElementById("cancelAdminGameCreation");
    if (back.disabled) return;
    const entry = ownerScope.adminEntryVersion;
    const isCurrent = () => ownerScope.adminEntryVersion === entry;
    function explainRetry(result) {
      const outcome = result?.code === "staff_onboarding_completion_failed"
        ? "Game created, but your access is still pending."
        : "We couldn’t confirm whether the game was created.";
      const message = outcome + " Keep the same details and try again.";
      showMessage(node, errorMessage({ retryAfterSeconds: result?.retryAfterSeconds }, message), "bad");
      node.tabIndex = -1;
      node.focus();
    }
    let created = false;
    back.disabled = true;
    setFormBusy(form, true, "Creating game…");
    try {
      const result = await api().callLicensingActivationApi?.(null, {
        ...input,
        idempotencyKey: ownerScope.pendingGameIdempotencyKey
      });
      if (result?.ok !== true) {
        if (!(result?.status >= 400 && result.status < 500) || result.status === 408) {
          return explainRetry(result);
        }
        ownerScope.pendingGameIdempotencyKey = "";
        showMessage(node, errorMessage(result, "The game could not be created."), "bad");
        return;
      }
      created = true;
      const createdId = String(result.activation?.gameSessionId || result.data?.game?.id || "").trim();
      ownerScope.pendingGameIdempotencyKey = "";
      form.reset();
      if (!isCurrent()) return returnAfterCreation();
      const status = await api().callAdminWebSessionStatus?.({ isCurrent });
      if (!isCurrent() || status?.ok !== true || status.session?.authenticated !== true ||
          !Array.isArray(status.activeGameSessions)) return returnAfterCreation();

      // Use the same normalized membership order as the chooser, never the requested name.
      const games = status.activeGameSessions.map(normalizedGameSession).filter(game => game.id);
      const index = games.findIndex(game => game.id === createdId);
      if (index < 0) return returnAfterCreation();
      persistSafeAdminStatus(status);
      ownerScope.adminGamePage = Math.floor(index / GAME_PAGE_SIZE);
      renderGameSelection(games, "Game created. Select it to open Overview.");
      runtime.document.querySelectorAll("#adminGameList .game-row")[index % GAME_PAGE_SIZE]?.focus();
    } catch {
      if (created) return returnAfterCreation();
      explainRetry();
    } finally {
      back.disabled = false;
      setFormBusy(form, false);
    }
  }

  return {
    renderGameSelection, changeGamePage, openAdminTerminal, showAdminGameCreation, cancelAdminGameCreation,
    newGameIdempotencyKey, handleAdminCreateGame,
  };
};
