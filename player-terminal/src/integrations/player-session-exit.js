import { abortPlayerApiSessionRequests } from "../api/player-api.js";

// Stop publication before detaching the view. Cancelling a browser request
// cannot tell us whether the server has already committed it.
export function prepareTerminalForSessionExit(terminal, config, mount, runtime, signingOut = false) {
  try {
    terminal.prepareForSessionExit?.(signingOut);
  } catch {
    // Host cleanup must never prevent locking or server-side sign-out.
  }
  try {
    abortPlayerApiSessionRequests(config);
  } catch {
    // A transport error does not change the outcome of a submitted action.
  }
  try {
    if (mount) lockTerminal(mount, runtime, signingOut);
  } catch {
    // Navigation is still required if a host has removed the view.
  }
}

function lockTerminal(mount, runtime, signingOut) {
  if (mount.dataset?.playerSessionExiting === "true") return;
  mount.inert = true;
  mount.hidden = true;
  mount.setAttribute("aria-busy", "true");
  mount.setAttribute("data-player-session-exiting", "true");
  mount.replaceChildren();

  // A live region inside an inert or busy subtree cannot announce the exit.
  const notice = mount.ownerDocument.createElement("main");
  notice.className = "player-terminal-session-exit";
  notice.setAttribute("role", signingOut ? "status" : "alert");
  notice.setAttribute("aria-atomic", "true");
  mount.after(notice);
  const title = signingOut ? "Signing out" : "Returning to sign in";
  runtime.document.title = `${title} · Econovaria`;
  notice.innerHTML = `
    <strong>Econovaria</strong>
    <h1>${title}</h1>
    <p>${signingOut
      ? "Please wait while we sign you out."
      : "Your player session is no longer active. Sign in again and check any recent actions before repeating them."}</p>`;
}
