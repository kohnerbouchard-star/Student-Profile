(function initEconovariaAdminSessionGate() {
  "use strict";

  const SELECTED_GAME_KEY = "econovaria.admin.selected-game.v1";
  const ADMIN_MOUNTED_EVENT = "econovaria:admin-route-mounted";
  const sessionManager = window.EconovariaAdminAuthSession;
  const MINIMUM_GATE_VISIBLE_MS = 120;
  const MOUNT_TIMEOUT_MS = 10000;
  const initializedAt = performance.now();
  let released = false;
  let failed = false;
  let redirecting = false;
  let mountTimeout = null;
  let releaseTimeout = null;
  let listeningForMount = false;

  function mainLoginUrl(reason) {
    const url = new URL("../", window.location.href);
    url.searchParams.set("mode", "admin");
    if (reason) url.searchParams.set("reason", reason);
    return url.href;
  }

  function redirectToMainLogin(reason) {
    if (redirecting) return;
    redirecting = true;
    window.location.replace(mainLoginUrl(reason));
  }

  function adminMount() {
    return document.getElementById("adminPreview");
  }

  function mountIsReady(mount = adminMount()) {
    return Boolean(mount && !mount.hidden && mount.childElementCount > 0);
  }

  function stopWatchingForMount() {
    if (listeningForMount) {
      document.removeEventListener(ADMIN_MOUNTED_EVENT, handleAdminMounted);
      listeningForMount = false;
    }
    if (mountTimeout) {
      window.clearTimeout(mountTimeout);
      mountTimeout = null;
    }
  }

  function completeRelease() {
    if (released) return false;
    released = true;
    stopWatchingForMount();
    const remainingVisibleMs = Math.max(
      0,
      MINIMUM_GATE_VISIBLE_MS - (performance.now() - initializedAt),
    );
    releaseTimeout = window.setTimeout(() => {
      document.getElementById("adminSessionGate")?.remove();
      releaseTimeout = null;
    }, remainingVisibleMs);
    return true;
  }

  function handleAdminMounted(event) {
    const mount = adminMount();
    if (!mount || event.target !== mount || !mountIsReady(mount)) return;
    completeRelease();
  }

  function signalMounted(detail = {}) {
    const mount = adminMount();
    if (!mountIsReady(mount)) return false;
    mount.dispatchEvent(new CustomEvent(ADMIN_MOUNTED_EVENT, {
      bubbles: true,
      detail: {
        route: "Overview",
        initial: true,
        mountId: "adminPreview",
        ...((detail && typeof detail === "object") ? detail : {}),
      },
    }));
    return true;
  }

  function showError(message, { backToGames = false, denied = false } = {}) {
    if (released || failed) return;
    failed = true;
    stopWatchingForMount();
    if (releaseTimeout) window.clearTimeout(releaseTimeout);

    const gate = document.getElementById("adminSessionGate");
    if (!gate) return;

    gate.classList.add("is-error");
    gate.replaceChildren();

    const panel = document.createElement("div");
    panel.className = "admin-session-gate__panel";

    const text = document.createElement("p");
    text.textContent = message || "The administrator console could not start.";

    const actions = document.createElement("div");
    actions.className = "admin-session-gate__actions";

    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "Reload";
    reload.addEventListener("click", () => window.location.reload());

    const signIn = document.createElement("button");
    signIn.type = "button";
    signIn.textContent = "Return to sign in";
    signIn.addEventListener("click", () => redirectToMainLogin("console-start-failed"));

    if (backToGames) {
      const games = document.createElement("button");
      games.type = "button";
      games.textContent = "Back to games";
      games.addEventListener("click", () => redirectToMainLogin("select-game"));
      if (!denied) actions.append(reload);
      actions.append(games);
    } else {
      actions.append(reload, signIn);
    }
    panel.append(text, actions);
    gate.appendChild(panel);
    gate.setAttribute?.("aria-label", "Game access");
    actions.firstElementChild?.focus();
  }

  window.EconovariaAdminSessionGate = {
    get failed() { return failed; },
    release: signalMounted,
    showError,
    mountedEvent: ADMIN_MOUNTED_EVENT,
  };

  function beginMountWatch() {
    if (released || listeningForMount) return;
    if (mountIsReady()) {
      completeRelease();
      return;
    }

    listeningForMount = true;
    document.addEventListener(ADMIN_MOUNTED_EVENT, handleAdminMounted);
    mountTimeout = window.setTimeout(() => {
      stopWatchingForMount();
      showError("The administrator console took too long to start. Reload this page or return to sign in.");
    }, MOUNT_TIMEOUT_MS);
  }

  function watchForAdminMount() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", beginMountWatch, { once: true });
    } else {
      beginMountWatch();
    }
  }

  async function verifyTransferredSession() {
    if (!sessionManager) {
      showError("The administrator session service could not start.");
      return;
    }

    let session;
    try {
      // The HttpOnly cookie is authoritative. When navigation intentionally
      // carries no browser summary, the manager rebuilds a sanitized summary
      // from /status and the scoped BFF bootstrap before this gate decides.
      session = await sessionManager.getUsableSession();
    } catch (error) {
      const failure = sessionManager.describeFailure?.(error);
      showError(
        failure?.retryable === true
          ? "The administrator service is temporarily unavailable. Your authenticated session has been preserved. Reload this page to retry or return to sign in."
          : "Administrator access could not be verified. Your authenticated session has been preserved. Reload this page to retry or return to sign in.",
      );
      return;
    }
    if (!session) {
      redirectToMainLogin("session-required");
      return;
    }

    const selectedGameId = String(window.EconovariaAdminGameSelection?.read?.() || "").trim();
    if (!selectedGameId) {
      redirectToMainLogin("select-game");
      return;
    }

    watchForAdminMount();
  }

  // V2 checks fresh status and the selected game in main.js. A second
  // independent request here could redirect after the first has succeeded.
  if (document.body?.dataset?.adminUiVersion === "2") watchForAdminMount();
  else void verifyTransferredSession();
})();