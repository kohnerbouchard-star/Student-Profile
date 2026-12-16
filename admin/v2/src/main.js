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

  const listed = session.activeGameSessions?.some(game => (game?.id || game?.gameId) === selectedGameId);
  if (!listed || selection.read() !== selectedGameId || session.authorizedGameId !== selectedGameId) {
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
