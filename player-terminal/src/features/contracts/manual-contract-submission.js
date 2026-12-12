import { isEndpointEnabled } from "../../api/capabilities.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { firstInvalidPlayerField, showFormError } from "../../components/controls.js";
import { escapeHtml } from "../../core/format.js";
import { contractInstant } from "./contract-timing.js";

const FORM = "[data-player-manual-contract-form]";
const STATUS = "[data-player-contract-submission-message]";
const CHECK = "[data-player-contract-submission-check]";
const REVIEW = "[data-player-contract-review-refresh]";
const SUBMIT = `${FORM} button[type="submit"]`;
const RECORDED = new Set(["Submitted", "Revision Required", "Approved", "Completed", "Rejected"]);
const RECONCILE = new Set(["CONTRACT_PROGRESS_CHANGED", "CONTRACT_PROGRESS_LOCKED", "CONTRACT_PROGRESS_NOT_SUBMITTABLE", "CONTRACT_NOT_ACCEPTED", "CONTRACT_NOT_AVAILABLE"]);
const MESSAGES = {
  saving: "Sending your response…",
  checking: "Checking the recorded submission…",
  unconfirmed: "We couldn’t confirm your submission. Your draft is still here. Check its status before trying to send anything again.",
  confirmed: "Submission received. Check for the latest review status.",
  conflict: "The Contract changed before your response was saved. Check its current status.",
  different: "A different response is recorded for this Contract. Your draft is still here.",
  missing: "Your draft is still here. Check its status again if this Contract returns.",
  invalid: "Check your response and evidence link before submitting again.",
  denied: "You don’t have permission to submit this response.",
};

function selectedContract(state, id) {
  const items = state.data?.contracts?.items?.filter((item) => item.id === id) || [];
  return items.length === 1 ? items[0] : null;
}

export function isManualWrittenContract(contract) {
  return contract?.completionMode === "manual_review" && contract.interaction?.type === "written";
}

function canSubmit(contract) {
  return isManualWrittenContract(contract)
    && ["Active", "Revision Required"].includes(contract.status)
    && ["active", "accepted", "in_progress", "revision_requested", "request_revision", "needs_revision"].includes(contract.backendStatus);
}

function submissionVersion(contract) {
  return `${contract.status}|${contract.submission?.recordedAt || ""}`;
}

function freshRecord(previousAt, submittedAt) {
  const prior = contractInstant(previousAt);
  const received = contractInstant(submittedAt);
  if (!Number.isFinite(received)) return false;
  if (!Number.isFinite(prior)) return true;
  if (received !== prior) return received > prior;
  const fraction = (value) => (value.match(/:\d{2}\.(\d+)/)?.[1] || "").slice(0, 6).padEnd(6, "0");
  return fraction(submittedAt) > fraction(previousAt);
}

function sameEvidence(note, url, sent) {
  return typeof note === "string" && note === sent.note && (url ?? "") === (sent.submissionUrl ?? "");
}

function confirmsSubmission(result, attempt) {
  const progress = result?.progress;
  const evidence = progress?.evidencePayload;
  return result?.ok === true && progress?.contractKey === attempt.id && progress.status === "submitted"
    && freshRecord(attempt.previousAt, progress.submittedAt)
    && sameEvidence(evidence?.note, evidence?.submissionUrl, attempt.sent);
}

export function renderManualContractStatus(attempt, detached = false) {
  if (!attempt) return "";
  const check = ["unconfirmed", "confirmed", "conflict", "different", "missing"].includes(attempt.phase);
  const showDraft = (detached || attempt.detached) && attempt.draft.note;
  return `<section class="player-terminal-contract-section player-terminal-contract-submission-status" aria-label="Submission status">
    <p role="status" tabindex="-1" data-player-contract-submission-message>${MESSAGES[attempt.phase]}</p>
    ${showDraft ? `<details><summary>Read your draft</summary><p>${escapeHtml(attempt.draft.note).replace(/\r\n?|\n/g, "<br>")}</p>${attempt.draft.submissionUrl ? `<p>${escapeHtml(attempt.draft.submissionUrl)}</p>` : ""}</details>` : ""}
    ${check ? '<button type="button" class="player-terminal-secondary-button" data-player-contract-submission-check>Check submission status</button>' : ""}
  </section>`;
}

export function renderContractReviewRefresh(contract, manual) {
  if (!manual || !isManualWrittenContract(contract) || !RECORDED.has(contract.status) || locked(manual.attemptFor(contract))) return "";
  const phase = manual.reviewPhase(contract.id);
  return `<div class="player-terminal-contract-section">
    <button type="button" class="player-terminal-secondary-button" data-player-contract-review-refresh ${phase === "checking" ? 'disabled aria-busy="true"' : ""}>${phase === "checking" ? "Checking review status…" : "Refresh review status"}</button>
    ${phase === "unavailable" ? '<p role="status">Review status couldn’t refresh. Try again.</p>' : ""}
  </div>`;
}

export function createManualContractSubmission({ mount, store, api, lifecycle, render, updateUi, preview }) {
  const attempts = new Map();
  const drafts = new Map();
  let scope = lifecycle.capture();
  let viewKey = "";
  let viewVersion = 0;
  let pinned = null;
  let follow = null;
  let review = null;

  const selection = (state) => JSON.stringify([state.route, state.ui.contractId, state.ui.contractTab, state.ui.contractInventoryContext?.contractKey]);

  function synchronize(state) {
    const key = selection(state);
    if (key !== viewKey) {
      viewKey = key;
      viewVersion++;
      pinned = null;
      review = null;
      if (follow?.selection !== key) follow = null;
    }
    if (!lifecycle.current(scope)) {
      attempts.clear();
      drafts.clear();
      pinned = null;
      follow = null;
      review = null;
      scope = lifecycle.capture();
    }
  }

  function view(state) {
    synchronize(state);
    if (preview || state.route !== "contracts" || state.status !== "ready") return null;
    return {
      pinnedKey: pinned?.id || follow?.id,
      pinnedAttempt: pinned,
      reviewPhase(id) { return review?.id === id ? review.phase : ""; },
      attemptFor(contract) { return attempts.get(contract.id); },
      draftFor(contract) { return drafts.get(contract.id)?.version === submissionVersion(contract) ? drafts.get(contract.id) : null; },
    };
  }

  function formDraft(form, contract) {
    return {
      version: submissionVersion(contract),
      note: form.elements.namedItem("note").value,
      submissionUrl: form.elements.namedItem("submissionUrl").value,
    };
  }

  function handleInput(event) {
    const form = event.target.closest?.(FORM);
    if (!form) return;
    const contract = selectedContract(store.getState(), form.dataset.contractId);
    if (canSubmit(contract) && !locked(attempts.get(contract.id))) drafts.set(contract.id, formDraft(form, contract));
  }

  function focus(attempt, target) {
    const state = store.getState();
    if (!attempt.focus || !lifecycle.current(attempt.ticket) || attempt.viewVersion !== viewVersion
      || state.modal || state.ui.mobileMenuOpen || state.ui.notificationsOpen) return;
    const section = mount.querySelector(`[data-player-contract-detail-key="${CSS.escape(attempt.id)}"]`);
    const element = section?.querySelector(target);
    if (!element) return;
    element.focus({ preventScroll: true });
    if (target === CHECK || target === STATUS) {
      element.closest(".player-terminal-contract-submission-status")?.scrollIntoView({ block: "center", behavior: "instant" });
    } else {
      element.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }

  function paint(attempt, target) {
    if (attempt.viewVersion !== viewVersion || !lifecycle.current(attempt.ticket)) return;
    render();
    lifecycle.queueFrame(() => focus(attempt, target));
  }

  function handleFocus(event) {
    const owner = pinned || review;
    if (owner?.focus && !event.target.closest?.(`${FORM}, ${STATUS}, ${CHECK}, ${REVIEW}`)) owner.focus = false;
  }

  function showRecorded(attempt, contract) {
    const state = store.getState();
    const sameView = state.route === "contracts" && attempt.viewVersion === viewVersion;
    attempts.delete(attempt.id);
    drafts.delete(attempt.id);
    if (!sameView) return;
    const restore = attempt.focus && !state.modal && !state.ui.mobileMenuOpen && !state.ui.notificationsOpen;
    pinned = null;
    const patch = { contractId: contract.id, contractTab: contract.status };
    follow = { id: contract.id, selection: selection({ ...state, ui: { ...state.ui, ...patch } }) };
    updateUi(patch);
    if (restore) {
      attempt.viewVersion = viewVersion;
      lifecycle.queueFrame(() => focus(attempt, "header h3"));
    }
  }

  async function readCurrent(id, resources) {
    try {
      const refreshed = await lifecycle.refreshResources(resources);
      if (!refreshed?.errors?.contracts && refreshed?.data?.contracts) return selectedContract({ data: refreshed.data }, id);
    } catch {
      // A failed or superseded read is never evidence that a write rolled back.
    }
    return undefined;
  }

  async function refreshReview(button) {
    const state = store.getState();
    const id = button.closest("[data-player-contract-detail-key]")?.dataset.playerContractDetailKey;
    const contract = selectedContract(state, id);
    if (!isManualWrittenContract(contract) || !RECORDED.has(contract.status) || review?.phase === "checking"
      || state.route !== "contracts" || state.status !== "ready" || state.modal || locked(attempts.get(id))) return;
    follow = { id, selection: selection(state) };
    const request = { id, phase: "checking", ticket: scope, viewVersion, focus: true };
    review = request;
    paint(request, "header h3");
    const observed = await readCurrent(id, ["contracts"]);
    if (!lifecycle.current(request.ticket) || review !== request || request.viewVersion !== viewVersion) return;
    request.phase = observed === undefined ? "unavailable" : "";
    paint(request, observed === null ? "header h3" : REVIEW);
  }

  async function check(attempt, resources) {
    const previousPhase = attempt.phase;
    attempt.phase = "checking";
    paint(attempt, STATUS);
    const current = await readCurrent(attempt.id, resources);
    if (!lifecycle.current(attempt.ticket)) return;
    if (current && RECORDED.has(current.status)
      && freshRecord(attempt.previousAt, current.submission?.recordedAt)) {
      const response = current.submission?.manualEvidence;
      if (sameEvidence(response?.note, response?.submissionUrl, attempt.sent)) {
        showRecorded(attempt, current);
        return;
      }
      attempt.phase = "different";
    } else if (attempt.rejected && canSubmit(current) && submissionVersion(current) === attempt.draft.version) {
      attempts.delete(attempt.id);
      paint(attempt, SUBMIT);
      pinned = null;
      return;
    } else {
      attempt.phase = current === null ? "missing" : previousPhase;
    }
    attempt.detached = Boolean(current === null || (current && !canSubmit(current)));
    paint(attempt, CHECK);
  }

  async function handleSubmit(event) {
    const form = event.target.closest?.(FORM);
    if (!form) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const state = store.getState();
    const contract = selectedContract(state, form.dataset.contractId);
    if (!canSubmit(contract) || state.route !== "contracts" || state.status !== "ready" || state.modal
      || locked(attempts.get(contract.id)) || !isEndpointEnabled(state.data.capabilities, "contractSubmit")) return;
    const note = form.elements.namedItem("note");
    const url = form.elements.namedItem("submissionUrl");
    note.setCustomValidity(note.value.trim() ? "" : "Enter a response.");
    url.setCustomValidity("");
    form.classList.add("was-validated");
    if (!form.checkValidity()) {
      const field = firstInvalidPlayerField(form);
      showFormError(form, field?.validationMessage || "Check your response and evidence link.", field);
      field?.focus();
      return;
    }
    const draft = formDraft(form, contract);
    let payload;
    try {
      payload = normalizeWritePayload("contractSubmit", draft);
    } catch {
      showFormError(form, "Enter a valid HTTP or HTTPS evidence link.", url);
      url.focus();
      return;
    }
    if (!payload.note) {
      showFormError(form, "Enter a response.", note);
      note.focus();
      return;
    }
    const attempt = {
      id: contract.id, draft, sent: payload, previousAt: contract.submission?.recordedAt, ticket: scope, viewVersion,
      phase: "saving", focus: true,
    };
    drafts.set(contract.id, draft);
    attempts.set(contract.id, attempt);
    pinned = attempt;
    paint(attempt, STATUS);
    let operation;
    try {
      operation = await api.execute("contractSubmit", payload, { contractId: attempt.id }, { inlineRecovery: true });
    } catch (error) {
      if (!lifecycle.current(attempt.ticket)) return;
      if (Number(error?.status) === 401) { lifecycle.handleInvalidSession(error); return; }
      const code = String(error?.code || "").toUpperCase();
      const status = Number(error?.status);
      attempt.rejected = RECONCILE.has(code) && [404, 409].includes(status);
      attempt.phase = attempt.rejected ? "conflict"
        : status === 400 && code === "INVALID_PLAYER_CONTRACT_SUBMIT_REQUEST" ? "invalid"
        : status === 403 ? "denied" : "unconfirmed";
      paint(attempt, ["invalid", "denied"].includes(attempt.phase) ? STATUS : CHECK);
      return;
    }
    if (!lifecycle.current(attempt.ticket)) return;
    if (confirmsSubmission(operation.result, attempt)) {
      attempt.phase = "confirmed";
      await check(attempt, operation.invalidatedResources);
    } else {
      attempt.phase = "unconfirmed";
      paint(attempt, CHECK);
    }
  }

  function handleClick(event) {
    if (event.target.closest?.("[data-player-contract-tab], [data-player-contract-select]")) {
      if (pinned || follow || review) viewVersion++;
      pinned = follow = review = null;
      return;
    }
    const button = event.target.closest?.(`${CHECK}, ${REVIEW}`);
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (button.matches(REVIEW)) return void refreshReview(button);
    const id = button.closest("[data-player-contract-detail-key]")?.dataset.playerContractDetailKey;
    const attempt = attempts.get(id);
    if (!attempt || !lifecycle.current(attempt.ticket) || !["unconfirmed", "confirmed", "conflict", "different", "missing"].includes(attempt.phase)) return;
    attempt.viewVersion = viewVersion;
    attempt.focus = true;
    pinned = attempt;
    void check(attempt, ["contracts"]);
  }

  mount.addEventListener("submit", handleSubmit, true);
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("input", handleInput);
  mount.addEventListener("focusin", handleFocus);
  return {
    view,
    destroy() {
      mount.removeEventListener("submit", handleSubmit, true);
      mount.removeEventListener("click", handleClick, true);
      mount.removeEventListener("input", handleInput);
      mount.removeEventListener("focusin", handleFocus);
      attempts.clear();
      drafts.clear();
    },
  };
}

export function locked(attempt) {
  return Boolean(attempt && !["invalid", "denied"].includes(attempt.phase));
}
