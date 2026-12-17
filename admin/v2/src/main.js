import { isolateModalLayer } from "./components/dom.js";
import { mountAdminV2 } from "./app.js";
import { attachAdminShellUx } from "./shell-ux-enhancements.js";

const mount = document.getElementById("adminPreview");
let application = null;
let shellUx = null;

function showSafeBootFailure() {
  window.EconovariaAdminSessionGate?.showError(
    "The administrator console could not start. Reload this page or return to sign in.",
  );
}

function redirectToSignIn(reason) {
  const destination = new URL("../", window.location.href);
  destination.searchParams.set("mode", "admin");
  destination.searchParams.set("reason", reason);
  window.location.replace(destination.href);
}

function confirmsGame(session, selection, gameId) {
  return selection.read() === gameId && session.authorizedGameId === gameId &&
    session.activeGameSessions?.some(game => (game?.id || game?.gameId) === gameId);
}

// Controllers retain the permissions and game they were mounted with.
function guardReturn(manager, selection, gameId, original) {
  const gate = document.createElement("dialog");
  gate.className = "admin-session-gate";
  gate.setAttribute("aria-labelledby", "adminReturnMessage");
  gate.addEventListener("cancel", event => event.preventDefault());
  const panel = document.createElement("div");
  panel.className = "admin-session-gate__panel";
  const message = document.createElement("p");
  message.id = "adminReturnMessage";
  message.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "admin-session-gate__actions";
  panel.append(message, actions);
  gate.append(panel);
  let previousFocus;
  let releaseIsolation;
  let generation = 0;
  let checking = false;
  let retired = false;

  function cover() {
    generation++;
    if (gate.open) return;
    previousFocus = document.activeElement;
    mount.hidden = true;
    message.textContent = "Checking your access to this game…";
    document.body.append(gate);
    releaseIsolation = isolateModalLayer(gate);
    gate.showModal();
  }

  function offer(text, label, action) {
    gate.classList.add("is-error");
    message.textContent = text;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);
    actions.replaceChildren(button);
    button.focus();
  }

  function retire() {
    retired = true;
    shellUx?.destroy?.();
    application?.destroy?.();
    mount.replaceChildren();
  }

  function leave(reason) {
    retire();
    redirectToSignIn(reason);
  }

  async function resume() {
    if (document.hidden || !gate.open || checking || retired) return;
    checking = true;
    const current = generation;
    gate.classList.remove("is-error");
    message.textContent = "Checking your access to this game…";
    actions.replaceChildren();
    try {
      const fresh = await manager.refresh();
      if (current !== generation || document.hidden) return;
      if (!fresh || manager.isExpired(fresh, 0)) return leave("session-required");
      if (!confirmsGame(fresh, selection, gameId)) return leave("game-unavailable");
      if (!original.user?.id || fresh.user?.id !== original.user.id ||
          original.assuranceLevel !== fresh.assuranceLevel || original.mfaRequired !== fresh.mfaRequired ||
          fresh.permissions.length !== original.permissions.length ||
          !original.permissions.every(permission => fresh.permissions.includes(permission))) {
        retire();
        offer("Your access changed. Choose your game again.", "Back to games", () => redirectToSignIn("select-game"));
        return;
      }
      gate.close();
      gate.remove();
      mount.hidden = false;
      releaseIsolation();
      previousFocus?.focus?.({ preventScroll: true });
    } catch (error) {
      if (current !== generation || document.hidden) return;
      if (manager.describeFailure(error)?.status === 403) return leave("game-unavailable");
      offer("We couldn’t check your access to this game.", "Try again", resume);
    } finally {
      checking = false;
      // refresh() coalesces requests. Wait for a superseded read to settle first.
      if (current !== generation) void resume();
    }
  }

  // The sign-out owner alone can distinguish revocation from a lost reply.
  window.addEventListener("econovaria:admin-signing-out", () => {
    cover();
    retire();
    gate.classList.remove("is-error");
    actions.replaceChildren();
    message.textContent = "Signing out…";
  }, { once: true });
  document.addEventListener("visibilitychange", () => document.hidden ? cover() : resume());
  window.addEventListener("pagehide", event => { if (event.persisted) cover(); });
  window.addEventListener("pageshow", event => { if (event.persisted) void resume(); });
  if (document.hidden) cover();
}

async function attach() {
  const sessionManager = window.EconovariaAdminAuthSession;
  if (!mount || !sessionManager || typeof sessionManager.refresh !== "function") {
    showSafeBootFailure();
    return;
  }

  // Force a fresh HttpOnly session/status and authorization bootstrap on every
  // document load. The Admin mount remains hidden until this completes.
  const selection = window.EconovariaAdminGameSelection;
  const selectedGameId = String(selection?.read?.() || "").trim();
  let session;
  try {
    session = await sessionManager.refresh();
  } catch (error) {
    const denied = sessionManager.describeFailure?.(error)?.status === 403;
    window.EconovariaAdminSessionGate?.showError(
      denied
        ? "You don’t have permission to open this game."
        : "We couldn’t check your access. Reload to try again or go back to your games.",
      { backToGames: true, denied },
    );
    return;
  }
  if (!session) {
    redirectToSignIn("session-required");
    return;
  }

  if (!selectedGameId) {
    redirectToSignIn("select-game");
    return;
  }

  if (!confirmsGame(session, selection, selectedGameId)) {
    sessionManager.clear({ includeSelectedGame: false });
    redirectToSignIn("game-unavailable");
    return;
  }
  if (window.EconovariaAdminSessionGate?.failed) return;

  const compositionRoot = document.createElement("div");
  compositionRoot.dataset.adminV2CompositionRoot = "";
  try {
    application = mountAdminV2({ mount: compositionRoot, session, selectedGameId });
    mount.replaceChildren(compositionRoot);
    try {
      shellUx = attachAdminShellUx({ mount: compositionRoot, session, selectedGameId });
    } catch (_error) {
      // Shell affordance enhancements are progressive. A failure here must not
      // take the authenticated administrator route surface offline.
      shellUx = null;
    }
    mount.hidden = false;
    window.EconovariaAdminSessionGate?.release({ route: "Overview", initial: true });
    guardReturn(sessionManager, selection, selectedGameId, session);
  } catch (_error) {
    shellUx?.destroy?.();
    shellUx = null;
    application?.destroy?.();
    application = null;
    compositionRoot.remove();
    showSafeBootFailure();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", attach, { once: true });
} else {
  attach();
}
