import { createAdminErrorEnvelope } from "../core/error-envelope.js";

export const GAME_LIFECYCLE_ACTIONS = Object.freeze({
  start: { label: "Start game", message: "Open this game for play. Players need an active join code to sign in." },
  pause: { label: "Pause game", message: "Players can’t sign in or use this game while it’s paused. Their saved progress is kept." },
  resume: { label: "Resume game", message: "Reopen this game for play. Players who sign in will need an active join code." },
  end: { label: "End game", message: "Play ends permanently. Players are signed out and the current join code stops working. Game records are kept.", phrase: "END" },
  archive: { label: "Archive game", message: "Move this ended game to the archive and keep its records.", phrase: "ARCHIVE" },
  revoke_sessions: { label: "Sign out Players", message: "Sign out all Players currently signed in to this game. They can sign in again with an active join code while the game is open.", phrase: "REVOKE" },
});
export const GAME_LIFECYCLE_LABELS = Object.freeze({
  draft: "Not started", active: "Active", paused: "Paused", ended: "Ended", archived: "Archived",
});

export function normalizeGameLifecycle(value) {
  const invalid = () => { throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE" }); };
  if (!value || !Object.hasOwn(GAME_LIFECYCLE_LABELS, value.state)
    || !["active", "disabled", "archived"].includes(value.operationalStatus)
    || !Number.isSafeInteger(value.version) || value.version < 1
    || !["pending", "active", "revoked"].includes(value.joinCodeStatus)
    || !Array.isArray(value.allowedActions)
    || value.allowedActions.some((action) => !Object.hasOwn(GAME_LIFECYCLE_ACTIONS, action))) invalid();
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  return Object.freeze({
    state: value.state,
    operationalStatus: value.operationalStatus,
    version: value.version,
    joinCodeStatus: value.joinCodeStatus,
    allowedActions: Object.freeze([...new Set(value.allowedActions)]),
    activePlayerSessions: count(value.activePlayerSessions),
    sessionsRevoked: count(value.sessionsRevoked),
  });
}

export function normalizeGameLifecycleResult(payload, action = null) {
  const data = payload?.data;
  const lifecycle = normalizeGameLifecycle(data?.lifecycle);
  if (action && (data.action !== action || !["applied", "already_current", "replayed"].includes(data.outcome))) {
    throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE" });
  }
  return action ? Object.freeze({ action, outcome: data.outcome, lifecycle }) : lifecycle;
}
