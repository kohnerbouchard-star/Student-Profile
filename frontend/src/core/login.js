window.Econovaria = window.Econovaria || {};
window.Econovaria.login = window.Econovaria.login || {};

(function installEconovariaLogin(runtime) {
  "use strict";

  const LOGIN_MODES = new Set(["player", "admin", "create"]);
  const VALID_DIFFICULTIES = new Set(["easy", "moderate", "hard", "insane"]);
  const STAFF_PASSWORD_MIN_LENGTH = 15;
  const STAFF_PASSWORD_MAX_LENGTH = 128;
  const SAFE_CSRF_PATTERN = /^[A-Za-z0-9_-]{43}$/;
  const CONTINUATION_HANDLE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
  const SIGNUP_PENDING_KEY = "econovaria.staff.signup.pending.v1";
  let loginMode = "player";
  let adminEntryVersion = 0;
  let clockTimer = 0;
  let adminGames = [];
  let adminGamePage = 0;
  let pendingGameIdempotencyKey = "";

  function constants() {
    return runtime.Econovaria?.core?.constants || {};
  }

  function api() {
    return runtime.Econovaria?.core?.api || {};
  }

  function text(id) {
    return String(runtime.document.getElementById(id)?.value || "").trim();
  }

  function messageNode(mode = loginMode) {
    return runtime.document.getElementById(`${mode}Message`) ||
      runtime.document.getElementById("playerMessage");
  }

  function clearMessage(node) {
    if (!node) return;
    node.textContent = "";
    node.classList.add("hidden");
    node.classList.remove("bad");
  }

  function showMessage(node, message, kind = "ok") {
    if (!node) return;
    node.textContent = String(message || "");
    node.classList.remove("hidden", "bad");
    node.classList.toggle("bad", kind === "bad");
  }

  function errorMessage(result, fallback) {
    const base = String(
      result?.error?.message || result?.message || fallback ||
        "The request could not be completed."
    );
    const retryAfter = Number(result?.retryAfterSeconds || 0);
    if (!Number.isFinite(retryAfter) || retryAfter <= 0) return base;
    return `${base} Try again in ${Math.ceil(retryAfter)} seconds.`;
  }

  function validateStaffPassword(password) {
    if (password.length < STAFF_PASSWORD_MIN_LENGTH) return `Password must be at least ${STAFF_PASSWORD_MIN_LENGTH} characters.`;
    if (password.length > STAFF_PASSWORD_MAX_LENGTH) return `Password must be no more than ${STAFF_PASSWORD_MAX_LENGTH} characters.`;
    if (!/[A-Z]/.test(password)) return "Password must include an uppercase letter.";
    if (!/[a-z]/.test(password)) return "Password must include a lowercase letter.";
    if (!/[0-9]/.test(password)) return "Password must include a number.";
    if (!/[^A-Za-z0-9\s]/.test(password)) return "Password must include a symbol.";
    if (/[\u0000-\u001f\u007f]/.test(password)) return "Password cannot contain control characters.";
    return "";
  }

  function setFormBusy(form, busy, label) {
    if (!form) return;
    const button = form.querySelector("button[type='submit']");
    form.querySelectorAll("input, select, textarea, button").forEach((control) => {
      if (busy) {
        control.dataset.loginWasDisabled = String(control.disabled);
        control.disabled = true;
      } else {
        control.disabled = control.dataset.loginWasDisabled === "true";
        delete control.dataset.loginWasDisabled;
      }
    });
    if (!button) return;
    if (busy) {
      button.dataset.loginIdleLabel = button.textContent || "Continue";
      button.textContent = label || "Working...";
      button.setAttribute("aria-busy", "true");
    } else {
      button.textContent = button.dataset.loginIdleLabel || button.textContent;
      delete button.dataset.loginIdleLabel;
      button.removeAttribute("aria-busy");
    }
  }

  function setMode(mode) {
    dismissPasswordReset?.();
    if (mode !== loginMode) adminEntryVersion += 1;
    loginMode = LOGIN_MODES.has(mode) ? mode : "player";
    const screen = runtime.document.getElementById("loginScreen");
    if (screen) screen.dataset.mode = loginMode;
    runtime.document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.dataset.mode === loginMode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    runtime.document.querySelectorAll(".mode-pane").forEach((pane) => {
      pane.classList.toggle("active", pane.id === `${loginMode}Pane`);
    });
    runtime.document.querySelectorAll(".login-message").forEach(clearMessage);
    if (loginMode === "create") restorePendingSignupView();
  }

  function playerStorageKey() {
    return constants().PLAYER_SESSION_STORAGE_KEY || "econovaria.player.auth.v1";
  }

  function adminStateKey() {
    return constants().ADMIN_SESSION_STORAGE_KEY || "econovaria.admin.auth.v1";
  }

  function persistPlayerSession(status) {
    const csrfToken = String(status?.csrfToken || "");
    if (status?.session?.authenticated !== true || !SAFE_CSRF_PATTERN.test(csrfToken)) {
      throw new Error("Player status response is invalid.");
    }
    const record = {
      authenticated: true,
      sessionExpiresAt: String(status.session.expiresAt || ""),
      absoluteExpiresAt: String(status.session.absoluteExpiresAt || ""),
      csrfToken,
      player: status.player || null,
      gameSession: status.gameSession || null,
      storedAt: new Date().toISOString()
    };
    runtime.sessionStorage.setItem(playerStorageKey(), JSON.stringify(record));
    return record;
  }

  function normalizedGameSession(value) {
    return {
      id: String(value?.id || value?.gameId || ""),
      name: String(value?.name || "Game session"),
      status: String(value?.status || value?.lifecycleState || "active")
    };
  }

  function persistSafeAdminStatus(status) {
    const csrfToken = String(status?.csrfToken || "");
    if (status?.session?.authenticated !== true || !SAFE_CSRF_PATTERN.test(csrfToken)) {
      throw new Error("Administrator status response is invalid.");
    }
    const user = status?.user && typeof status.user === "object"
      ? {
        id: String(status.user.id || ""),
        email: String(status.user.email || ""),
        displayName: String(status.user.displayName || ""),
        role: String(status.user.role || "game_admin"),
        permissionVersion: Number(status.user.permissionVersion || 0),
        securityVersion: Number(status.user.securityVersion || 0)
      }
      : null;
    const record = {
      authenticated: true,
      expiresAt: String(status.session.expiresAt || ""),
      absoluteExpiresAt: String(status.session.absoluteExpiresAt || ""),
      assuranceLevel: String(status.session.assuranceLevel || "aal1"),
      mfaRequired: status.session.mfaRequired !== false,
      user,
      csrfToken,
      activeGameSessions: Array.isArray(status.activeGameSessions)
        ? status.activeGameSessions.map(normalizedGameSession).filter((session) => session.id)
        : [],
      storedAt: new Date().toISOString()
    };
    runtime.sessionStorage.setItem(adminStateKey(), JSON.stringify(record));
    return record;
  }

  function clearAdminState() {
    runtime.sessionStorage.removeItem(adminStateKey());
    runtime.EconovariaAdminGameSelection?.clear?.();
  }

  function openPlayerTerminal() {
    runtime.location.assign(new URL("player-terminal/", runtime.document.baseURI).href);
  }

  function playerSignInMessage(result) {
    if (result?.code === "invalid_player_login") {
      return "Check your Game Code, Player ID or card, and Access Code.";
    }
    if (result?.status === 429) {
      return Number(result.retryAfterSeconds) > 0
        ? errorMessage({ retryAfterSeconds: result.retryAfterSeconds }, "Too many sign-in attempts.")
        : "Too many sign-in attempts. Try again later.";
    }
    if (result?.status === 401) return "Sign in again to open your game.";
    if (result?.status === 0) return "Couldn’t connect to Econovaria. Check your connection and try again.";
    return "We couldn’t sign you in. Try again.";
  }

  async function handlePlayerLogin(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const node = runtime.document.getElementById("playerMessage");
    const gameCode = text("gameCode");
    const playerIdentifier = text("playerId");
    const accessCode = text("playerAccessCode");
    clearMessage(node);
    if (!gameCode || !playerIdentifier || !accessCode) {
      showMessage(node, "Enter your Game Code, Player ID or card, and Access Code.", "bad");
      return;
    }
    setFormBusy(form, true, "Signing in…");
    try {
      runtime.sessionStorage.removeItem(playerStorageKey());
      const login = await api().callPlayerLoginApi?.(gameCode, playerIdentifier, accessCode);
      if (!login?.ok || login.session?.authenticated !== true) {
        showMessage(node, playerSignInMessage(login), "bad");
        return;
      }
      const status = await api().callPlayerBootstrapApi?.();
      if (!status?.ok || status.session?.authenticated !== true) {
        await api().callPlayerLogoutApi?.().catch?.(() => {});
        showMessage(node, playerSignInMessage(status), "bad");
        return;
      }
      persistPlayerSession(status);
      form.reset();
      showMessage(node, "Signed in. Opening your game…");
      openPlayerTerminal();
    } catch (error) {
      runtime.sessionStorage.removeItem(playerStorageKey());
      showMessage(node, playerSignInMessage(error), "bad");
    } finally {
      setFormBusy(form, false);
      if (form && node?.classList.contains("bad")) {
        const active = runtime.document.activeElement;
        const submit = form.querySelector("button[type='submit']");
        if (active === runtime.document.body) submit?.focus();
        else if (form.contains(active)) submit?.scrollIntoView({ block: "nearest" });
      }
    }
  }

  async function handleAdminLogin(event) {
    event.preventDefault();
    dismissPasswordReset?.();
    const form = event.currentTarget;
    const node = runtime.document.getElementById("adminMessage");
    const email = text("adminEmail");
    const password = String(runtime.document.getElementById("adminAccessCode")?.value || "");
    clearMessage(node);
    if (!email || !password) {
      showMessage(node, "Enter your admin email and password.", "bad");
      return;
    }
    setFormBusy(form, true, "Verifying access...");
    const entry = ++adminEntryVersion;
    let signIn, missingGames;
    try {
      signIn = await api().callSupabasePasswordSignIn?.(email, password, { isCurrent: () => entry === adminEntryVersion });
      if (entry !== adminEntryVersion) return;
      if (!signIn?.ok || signIn.session?.authenticated !== true) {
        if (signIn?.code !== "staff_mfa_required") showMessage(node, adminSignInMessage(signIn), "bad");
        return;
      }
      clearAdminState();
      if (!Array.isArray(signIn.activeGameSessions)) {
        missingGames = true;
        form.reset();
        showMessage(node, "We couldn’t load your games. Sign in again.", "bad");
        return;
      }
      persistSafeAdminStatus(signIn);
      renderGameSelection(signIn.activeGameSessions);
    } catch (error) {
      if (entry === adminEntryVersion) showMessage(node, adminSignInMessage(error), "bad");
    } finally {
      setFormBusy(form, false);
      if (missingGames) form.querySelector("#adminEmail")?.focus();
      else if (entry === adminEntryVersion) returnFromVerification(signIn);
    }
  }

  const {
    renderGameSelection, changeGamePage, openAdminTerminal, showAdminGameCreation, cancelAdminGameCreation,
    newGameIdempotencyKey, handleAdminCreateGame,
  } = window.createLoginGameSelection({
    runtime,
    get adminGames() { return adminGames; },
    set adminGames(value) { adminGames = value; },
    normalizedGameSession, clearAdminState,
    get adminEntryVersion() { return adminEntryVersion; },
    get adminGamePage() { return adminGamePage; },
    set adminGamePage(value) { adminGamePage = value; },
    clearMessage,
    showMessage,
    get pendingGameIdempotencyKey() { return pendingGameIdempotencyKey; },
    set pendingGameIdempotencyKey(value) { pendingGameIdempotencyKey = value; },
    text,
    VALID_DIFFICULTIES,
    setFormBusy,
    api,
    errorMessage,
    persistSafeAdminStatus,
  });

  async function resetAdminLogin() {
    const form = runtime.document.getElementById("adminForm");
    runtime.document.getElementById("adminGamesStep")?.classList.add("hidden");
    runtime.document.getElementById("adminGameList")?.replaceChildren();
    runtime.document.getElementById("adminLoginStep")?.classList.remove("hidden");
    form?.reset();
    setFormBusy(form, true, "Signing out…");
    adminGames = [];
    adminGamePage = 0;
    pendingGameIdempotencyKey = "";
    const result = await api().callAdminWebSessionLogout?.().catch(() => null);
    setFormBusy(form, false);
    showAdminExit(result?.ok === true);
  }

  const {
    adminSignInMessage, returnFromVerification, showAdminExit,
    requestAdminPasswordReset, dismissPasswordReset, readPendingSignup, savePendingSignup, showVerificationFace,
    restorePendingSignupView, handleCreateAccount, resendCreateVerification, cancelCreateVerification,
    backFromCreateVerification, resumeAdminSession,
  } = window.createLoginAccountEnrollment({
    text,
    runtime,
    clearMessage,
    showMessage,
    constants,
    SIGNUP_PENDING_KEY,
    CONTINUATION_HANDLE_PATTERN,
    get adminEntryVersion() { return adminEntryVersion; },
    validateStaffPassword,
    setFormBusy,
    api,
    errorMessage,
    setMode,
    clearAdminState,
    persistSafeAdminStatus,
    renderGameSelection,
  });

  function initializeStaffPasswordFields() {
    const adminPassword = runtime.document.getElementById("adminAccessCode");
    const createPassword = runtime.document.getElementById("createAccessCode");
    const confirmPassword = runtime.document.getElementById("confirmAccessCode");
    if (adminPassword) adminPassword.maxLength = STAFF_PASSWORD_MAX_LENGTH;
    [createPassword, confirmPassword].forEach((input) => {
      if (!input) return;
      input.minLength = STAFF_PASSWORD_MIN_LENGTH;
      input.maxLength = STAFF_PASSWORD_MAX_LENGTH;
    });
  }

  function populateTimeZoneSelect(select) {
    if (!select || typeof Intl.supportedValuesOf !== "function") return;
    const existing = new Set(Array.from(select.options).map((option) => option.value).filter(Boolean));
    const fragment = runtime.document.createDocumentFragment();
    Intl.supportedValuesOf("timeZone").forEach((timeZone) => {
      if (existing.has(timeZone)) return;
      const option = runtime.document.createElement("option");
      option.value = timeZone;
      option.textContent = timeZone.replaceAll("_", " ");
      fragment.append(option);
    });
    select.append(fragment);
  }

  function initializeTimeZones() {
    populateTimeZoneSelect(runtime.document.getElementById("adminNewGameTimeZone"));
  }

  function initializeClock() {
    const update = () => {
      const now = new Date();
      const time = runtime.document.getElementById("hudTime");
      const date = runtime.document.getElementById("hudDate");
      if (time) time.textContent = now.toLocaleTimeString("en-US", { hour12: false });
      if (date) date.textContent = now.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }).toUpperCase();
    };
    update();
    runtime.clearInterval(clockTimer);
    clockTimer = runtime.setInterval(update, 1000);
  }

  function initializeAudio() {
    const audio = runtime.document.getElementById("bgMusic");
    const button = runtime.document.getElementById("musicToggle");
    const slider = runtime.document.getElementById("musicVolume");
    if (!audio || !button || !slider) return;
    const apply = () => {
      const volume = Math.max(0, Math.min(1, Number(slider.value || 0) / 100));
      audio.volume = volume;
      audio.muted = volume === 0;
      button.classList.toggle("is-on", volume > 0 && !audio.paused);
      button.setAttribute("aria-pressed", String(volume > 0 && !audio.paused));
    };
    button.addEventListener("click", async () => {
      if (audio.paused) { try { await audio.play(); } catch (_) {} } else audio.pause();
      apply();
    });
    slider.addEventListener("input", async () => {
      apply();
      if (!audio.muted && audio.paused) { try { await audio.play(); } catch (_) {} apply(); }
    });
    apply();
  }

  function initializeReasonMessage() {
    const reason = new URLSearchParams(runtime.location.search).get("reason");
    if (loginMode === "admin" && ["signed-out", "sign-out-unconfirmed"].includes(reason)) {
      showAdminExit(reason === "signed-out");
    } else if (loginMode === "admin" && ["session-required", "session-expired", "session-invalid"].includes(reason)) {
      clearAdminState();
      showMessage(messageNode("admin"), "Your session ended. Sign in again to choose a game.", "bad");
      runtime.document.getElementById("adminEmail")?.focus();
    } else if (reason === "logged-out" || reason === "signed-out") {
      runtime.sessionStorage.removeItem(playerStorageKey());
      clearAdminState();
      showMessage(messageNode("player"), "You have been signed out securely.");
    } else if (reason === "session-expired" || reason === "session-invalid" || reason === "sign-out-unconfirmed") {
      runtime.sessionStorage.removeItem(playerStorageKey());
      clearAdminState();
      const message = reason === "sign-out-unconfirmed"
        ? "We couldn’t confirm sign-out. Close this browser and tell your teacher before sharing this device."
        : "Your session ended. Sign in again. Check any recent actions before repeating them.";
      showMessage(messageNode("player"), message, "bad");
      if (loginMode === "player") {
        const gameCode = runtime.document.getElementById("gameCode");
        gameCode?.focus({ preventScroll: true });
        gameCode?.form?.scrollIntoView({ block: "nearest" });
      }
    } else if (reason === "password-reset" && loginMode === "admin") {
      showMessage(messageNode("admin"), "Sign in with your new password.");
      runtime.document.getElementById("adminEmail")?.focus();
    } else if (reason === "email-verified") {
      runtime.sessionStorage.removeItem(SIGNUP_PENDING_KEY);
      setMode("admin");
      showMessage(runtime.document.getElementById("adminMessage"), "Email verified. Sign in to set up your authenticator and create a game.");
    }
  }

  function init() {
    runtime.document.getElementById("playerForm")?.addEventListener("submit", handlePlayerLogin);
    runtime.document.getElementById("adminForm")?.addEventListener("submit", handleAdminLogin);
    runtime.document.getElementById("createForm")?.addEventListener("submit", handleCreateAccount);
    runtime.document.getElementById("adminCreateGameForm")?.addEventListener("submit", handleAdminCreateGame);
    runtime.document.getElementById("forgotAdminAccessCode")?.addEventListener("click", requestAdminPasswordReset);
    runtime.document.getElementById("adminEmail")?.addEventListener("input", dismissPasswordReset);
    runtime.document.getElementById("backToAdminLogin")?.addEventListener("click", () => void resetAdminLogin());
    runtime.document.getElementById("createNewAdminGame")?.addEventListener("click", showAdminGameCreation);
    runtime.document.getElementById("cancelAdminGameCreation")?.addEventListener("click", cancelAdminGameCreation);
    runtime.document.getElementById("previousAdminGames")?.addEventListener("click", () => changeGamePage(-1));
    runtime.document.getElementById("nextAdminGames")?.addEventListener("click", () => changeGamePage(1));
    runtime.document.getElementById("resendCreateVerification")?.addEventListener("click", () => void resendCreateVerification());
    runtime.document.getElementById("cancelCreateVerification")?.addEventListener("click", () => void cancelCreateVerification());
    runtime.document.getElementById("backFromCreateVerification")?.addEventListener("click", backFromCreateVerification);
    runtime.document.getElementById("adminCreateGameForm")?.addEventListener("input", () => { pendingGameIdempotencyKey = ""; });
    runtime.document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => setMode(tab.dataset.mode));
    });

    initializeStaffPasswordFields();
    initializeTimeZones();
    initializeClock();
    initializeAudio();
    const requested = new URLSearchParams(runtime.location.search).get("mode");
    setMode(LOGIN_MODES.has(requested) ? requested : "player");
    initializeReasonMessage();
    void resumeAdminSession();
    runtime.document.documentElement.classList.remove("preload");
  }

  Object.assign(runtime.Econovaria.login, {
    init,
    setMode,
    handlePlayerLogin,
    handleAdminLogin,
    handleCreateAccount,
    handleAdminCreateGame,
    openPlayerTerminal,
    openAdminTerminal,
    validateStaffPassword
  });

  if (runtime.document.readyState === "loading") {
    runtime.document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})(window);
