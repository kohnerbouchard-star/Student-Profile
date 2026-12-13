import { ApiConnectionPendingError } from "../../api/errors.js";
import { PlayerApi } from "../../api/player-api.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { renderRoleplayDialog, storyDecisionFeedback } from "./story-decision-view.js";
import { focusFirstInteractive, setButtonProcessing } from "../../core/dom.js";
import { confirmsStoryDecision, readRecordedStoryDecision, storyContractChanged, storyDecisionRejection, storyPresentationChanged } from "./story-decision-result.js";

export const STORY_DECISION_TRANSITION = "data-player-story-decision-transition";
const BLOCKING_DIALOG = '.player-terminal-modal[aria-modal="true"]';

function storyDecisionForm(target) {
  return target?.closest?.('.player-terminal-story-decision[data-endpoint="contractSubmit"]') || null;
}

function roleplayModalElement(mount) {
  return mount.querySelector("[data-player-story-decision-dialog]")?.closest(".player-terminal-modal-backdrop") || null;
}

function syncSelectedOption(form, option) {
  if (!form || !option) return;
  const followup = form.querySelector("[data-story-decision-followup]");
  const reaction = form.querySelector("[data-story-decision-reaction]");
  const prompt = form.querySelector("[data-story-decision-rationale-prompt]");
  const rationale = form.elements.namedItem("storyRationale");
  if (!followup || !(rationale instanceof HTMLTextAreaElement)) return;

  if (reaction) reaction.textContent = String(option.dataset.storyReaction || "").trim();
  if (prompt) prompt.textContent = String(option.dataset.storyRationalePrompt || "Explain your reasoning.").trim();
  followup.hidden = false;
  rationale.disabled = false;
  rationale.required = true;
  rationale.minLength = 20;
  rationale.maxLength = 4000;
  rationale.placeholder = String(option.dataset.storyRationalePrompt || "Explain why you chose this response.").trim();
}

export function installStoryDecisionFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.refreshResources !== "function") {
    throw new TypeError("The Story decision flow requires an active player terminal.");
  }

  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness });
  const submissions = new Map();
  const transitions = new Set();
  const lockedButtons = new WeakSet();
  const renderedAttempts = new WeakMap();
  let session = freshness?.capture();
  let view = viewKey(terminal.getState());
  let viewVersion = 0;
  let reply = null;
  let destroyed = false;

  function viewKey(state) {
    return JSON.stringify([state.route, state.ui?.contractId, state.ui?.contractTab]);
  }

  function sessionCurrent(ticket) {
    return !destroyed && (!ticket || freshness.isCurrent(ticket));
  }

  function viewCurrent(attempt) {
    return sessionCurrent(attempt.ticket) && attempt.viewVersion === viewVersion
      && terminal.getState().route === "contracts" && terminal.getState().status === "ready";
  }

  async function protect(attempt, operation) {
    transitions.add(attempt);
    mount.setAttribute(STORY_DECISION_TRANSITION, "");
    try { return await operation(); }
    finally {
      transitions.delete(attempt);
      if (!transitions.size) mount.removeAttribute(STORY_DECISION_TRANSITION);
    }
  }

  function contractForm(contractId) {
    return mount.querySelector(`.player-terminal-story-decision[data-contract-id="${CSS.escape(contractId)}"]`);
  }

  function returnToContract({ button, contractId }) {
    if (button?.isConnected && !button.disabled) { button.focus(); return; }
    const check = contractForm(contractId)?.querySelector("[data-player-story-decision-check]");
    if (check && !check.hidden && !check.disabled) {
      focusFeedback(check.form, "[data-player-story-decision-check]");
      return;
    }
    const status = terminal.getState().data?.contracts?.items.find(({ id }) => id === contractId)?.status;
    const target = mount.querySelector(`[data-player-contract-select="${CSS.escape(contractId)}"]`)
      || (status && mount.querySelector(`[data-player-contract-tab="${CSS.escape(status)}"]`))
      || mount.querySelector("#player-main-content");
    target?.focus();
  }

  function blockingDialog() {
    const state = terminal.getState();
    return state.modal || state.ui?.mobileMenuOpen || mount.querySelector(BLOCKING_DIALOG)
      || document.querySelector(`[data-player-terminal-transaction-overlay-host] ${BLOCKING_DIALOG}`);
  }

  function closeRoleplay({ restoreFocus = true } = {}) {
    if (!reply) return;
    const { node, attempt } = reply;
    const wasMounted = node.isConnected;
    reply = null;
    node.remove();
    if (wasMounted && !blockingDialog()) {
      const root = mount.querySelector(".player-terminal-app-root");
      if (root) { root.inert = false; root.removeAttribute("aria-hidden"); }
    }
    if (restoreFocus && viewCurrent(attempt)) returnToContract(attempt);
  }

  function attachReply() {
    if (!reply || reply.node.isConnected || blockingDialog()) return;
    mount.append(reply.node);
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) { root.inert = true; root.setAttribute("aria-hidden", "true"); }
    if (reply.focus?.isConnected) reply.focus.focus({ preventScroll: true });
    else focusFirstInteractive(reply.node);
  }

  function showRoleplay(attempt, result, refreshWarning) {
    if (!viewCurrent(attempt) || blockingDialog()) return false;
    const template = document.createElement("template");
    template.innerHTML = renderRoleplayDialog(attempt.revision ? null : result, {
      revision: attempt.revision, refreshWarning,
    }).trim();
    reply = { node: template.content.firstElementChild, attempt };
    attachReply();
    return true;
  }

  function renderFeedback(form, attempt) {
    if (!form || !attempt) return;
    const panel = form.querySelector("[data-player-story-decision-feedback]");
    const status = panel.querySelector("[data-player-story-decision-message]");
    const check = panel.querySelector("[data-player-story-decision-check]");
    const reference = panel.querySelector("[data-player-story-decision-reference]");
    const submit = form.querySelector('button[type="submit"]');
    const options = form.querySelector(".player-terminal-story-decision-options");
    const replacement = attempt.storyContractRef && attempt.reviewContractRef !== attempt.storyContractRef;
    if (replacement && panel.nextElementSibling !== options) options.before(panel);
    const rationale = form.elements.namedItem("storyRationale");
    const unavailable = form.getAttribute("aria-disabled") === "true";
    const locked = attempt.phase !== "rejected" || unavailable;
    const version = form.dataset.storyPresentationVersion;
    if (renderedAttempts.get(form) !== attempt && !unavailable) {
      renderedAttempts.set(form, attempt);
      if (attempt.reviewVersion === version && attempt.reviewContractRef === form.dataset.storyContractRef) {
        const option = [...form.querySelectorAll('input[name="storyOption"]')]
          .find(({ value }) => value === attempt.draftOption);
        if (option && !option.disabled) {
          option.checked = true;
          syncSelectedOption(form, option);
        }
      }
      rationale.value = attempt.draft;
    }
    options.disabled = locked;
    rationale.readOnly = locked;
    if (locked && !submit.disabled) {
      lockedButtons.add(submit);
      submit.disabled = true;
    } else if (!locked && lockedButtons.delete(submit)) {
      submit.disabled = false;
    }
    panel.hidden = false;
    const message = storyDecisionFeedback(attempt);
    if (status.textContent !== message) status.textContent = message;
    check.hidden = attempt.phase === "saving" || attempt.phase === "rejected";
    check.disabled = attempt.checking;
    check.textContent = attempt.phase === "presentation-changed" ? "Check for updated choices" : "Check saved response";
    if (attempt.requestId) reference.textContent = `Request reference ${attempt.requestId}`;
    reference.closest("details").hidden = !attempt.requestId;
  }
  function synchronize(state = terminal.getState()) {
    const nextView = viewKey(state);
    if (nextView !== view) {
      view = nextView;
      viewVersion += 1;
      closeRoleplay({ restoreFocus: false });
    }
    if (!sessionCurrent(session)) {
      submissions.clear();
      transitions.clear();
      mount.removeAttribute(STORY_DECISION_TRANSITION);
      closeRoleplay({ restoreFocus: false });
      session = freshness?.capture();
    }
    if (state.status !== "ready") return;
    if (reply && viewCurrent(reply.attempt)) attachReply();
    if (state.route !== "contracts") return;
    for (const [contractId, attempt] of submissions) renderFeedback(contractForm(contractId), attempt);
  }

  async function checkSavedResponse(attempt, keys) {
    if (attempt.checking) return "";
    attempt.checking = true;
    renderFeedback(contractForm(attempt.contractId), attempt);
    try {
      const refresh = await terminal.refreshResources(keys);
      if (!sessionCurrent(attempt.ticket)) return "";
      if (!refresh?.data?.contracts || refresh.errors?.contracts) {
        attempt.checkResult = "unavailable";
        return "";
      }
      const result = readRecordedStoryDecision(refresh.data.contracts, attempt);
      attempt.checkResult = result || "missing";
      return result;
    } catch {
      attempt.checkResult = "unavailable";
      return "";
    } finally {
      attempt.checking = false;
      if (viewCurrent(attempt)) renderFeedback(contractForm(attempt.contractId), attempt);
    }
  }

  function finishCheck(attempt, result) {
    if (!sessionCurrent(attempt.ticket)) return;
    if (result) submissions.delete(attempt.contractId);
    if (!viewCurrent(attempt)) return;
    if (result) {
      if (contractForm(attempt.contractId)) terminal.requestRender?.();
      terminal.showToast?.(result === "confirmed"
        ? (attempt.revision ? "Your revised explanation was saved." : "Your choice was saved.")
        : "A different response is saved in Contracts. Review that record.", result === "confirmed" ? "green" : "amber");
      returnToContract(attempt);
    } else {
      focusFeedback(contractForm(attempt.contractId), "[data-player-story-decision-check]");
    }
  }

  async function checkUpdatedChoices(attempt) {
    if (attempt.checking) return;
    attempt.checking = true;
    renderFeedback(contractForm(attempt.contractId), attempt);
    try {
      const refreshed = await terminal.refreshResources(["contracts"]);
      if (!sessionCurrent(attempt.ticket) || refreshed?.errors?.contracts || !refreshed?.data?.contracts) return;
      const contracts = refreshed.data.contracts;
      const recorded = readRecordedStoryDecision(contracts, attempt);
      if (recorded) {
        finishCheck(attempt, recorded);
        return;
      }
      const contract = contracts.items.find(({ id }) => id === attempt.contractId);
      const reference = contract?.storyContractRef;
      if (contract && attempt.storyContractRef && !reference) return;
      const assignmentChanged = Boolean(attempt.storyContractRef && reference && reference !== attempt.storyContractRef);
      if (contract?.status !== "Active" || attempt.revision) {
        submissions.delete(attempt.contractId);
        if (viewCurrent(attempt)) {
          terminal.showToast?.(assignmentChanged
            ? "This Story assignment changed. Open Contracts to review the current Story."
            : "This Story is no longer open for choices.", "amber");
          returnToContract(attempt);
        }
        return;
      }
      const version = contract.interaction?.presentation?.presentationVersion;
      if (!version || (version === attempt.response.presentationVersion && !assignmentChanged)) return;
      attempt.phase = "rejected";
      attempt.reviewVersion = version;
      attempt.reviewContractRef = reference || "";
      attempt.draftOption = "";
      attempt.message = assignmentChanged
        ? "This Story assignment changed. Review it and choose an answer before saving."
        : "The Story choices changed. Review them and choose an answer before saving.";
    } catch {
      // A failed or retired read leaves the rejected choice locked.
    } finally {
      attempt.checking = false;
      if (viewCurrent(attempt) && submissions.get(attempt.contractId) === attempt) {
        const form = contractForm(attempt.contractId);
        renderFeedback(form, attempt);
        if (attempt.phase === "rejected") {
          terminal.requestRender?.();
          requestAnimationFrame(() => {
            if (viewCurrent(attempt) && submissions.get(attempt.contractId) === attempt) {
              const question = contractForm(attempt.contractId)?.querySelector("[data-story-decision-question]");
              question?.focus({ preventScroll: true });
              question?.scrollIntoView({ block: "center", behavior: "instant" });
            }
          });
        } else focusFeedback(form, "[data-player-story-decision-check]");
      }
    }
  }
  function focusFeedback(form, selector) {
    const target = form?.querySelector(selector);
    if (!target?.isConnected) return;
    target.focus({ preventScroll: true });
    target.closest("[data-player-story-decision-feedback]").scrollIntoView({ block: "center", behavior: "instant" });
  }
  function handleInput(event) {
    const form = storyDecisionForm(event.target);
    if (form && event.target === form) {
      syncSelectedOption(form, form.querySelector('input[name="storyOption"]:checked'));
      return;
    }
    const attempt = submissions.get(form?.dataset.contractId);
    if (!attempt || attempt.phase !== "rejected") return;
    if (attempt.reviewVersion !== form.dataset.storyPresentationVersion || attempt.reviewContractRef !== form.dataset.storyContractRef) {
      attempt.reviewVersion = form.dataset.storyPresentationVersion;
      attempt.reviewContractRef = form.dataset.storyContractRef;
      attempt.draftOption = "";
    }
    if (event.target.name === "storyOption") attempt.draftOption = event.target.value;
    if (event.target.name === "storyRationale") attempt.draft = event.target.value;
  }
  function handleChange(event) {
    const option = event.target.closest?.("[data-story-reaction][data-story-rationale-prompt]");
    if (!(option instanceof HTMLInputElement) || option.type !== "radio" || !option.checked) return;
    syncSelectedOption(storyDecisionForm(option), option);
  }

  async function handleSubmit(event) {
    const form = storyDecisionForm(event.target);
    if (!form) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    const contractId = form.dataset.contractId;
    const contract = terminal.getState().data?.contracts?.items.find(({ id }) => id === contractId);
    const existing = submissions.get(contractId);
    if (!contract || form.getAttribute("aria-disabled") === "true" || (existing && existing.phase !== "rejected")) return;

    const selected = form.querySelector('input[name="storyOption"]:checked');
    const revision = form.dataset.storyMode === "revision";
    const presentationVersion = form.dataset.storyPresentationVersion || undefined;
    const storyContractRef = form.dataset.storyContractRef || undefined;
    const submission = contract.submission;
    if (revision) {
      if (contract.status !== "Revision Required" || submission?.storyDecision?.optionKey !== selected?.value
        || presentationVersion !== submission?.recordedStoryPresentation?.presentationVersion
        || !submission?.storyDecisionRevisionSupported) return;
    } else if (contract.status !== "Active" || submission?.recordedAt || !presentationVersion) return;
    if (selected instanceof HTMLInputElement) syncSelectedOption(form, selected);
    form.classList.add("was-validated");
    if (!form.checkValidity()) {
      form.classList.add("has-validation-error");
      form.querySelector(":invalid")?.focus();
      return;
    }
    const raw = Object.fromEntries(new FormData(form).entries());
    raw.storyPresentationVersion = presentationVersion;
    raw.storyContractRef = storyContractRef;
    let payload;
    try {
      payload = normalizeWritePayload("contractSubmit", raw);
    } catch {
      const attempt = {
        phase: "rejected", draftOption: raw.storyOption, draft: raw.storyRationale, reviewVersion: presentationVersion || "",
        reviewContractRef: storyContractRef || "",
        message: "Choose an answer and check that your explanation is 20–4,000 characters.",
      };
      submissions.set(contractId, attempt);
      renderFeedback(form, attempt);
      focusFeedback(form, "[data-player-story-decision-message]");
      return;
    }

    api.setSession(config);
    session = freshness?.capture();
    const attempt = {
      revision,
      previousRecordedAt: contract.submission?.recordedAt,
      response: payload.evidencePayload.storyDecision,
      draftOption: raw.storyOption,
      draft: raw.storyRationale,
      reviewVersion: presentationVersion || "",
      reviewContractRef: storyContractRef || "",
      contractId, storyContractRef,
      button: form.querySelector('button[type="submit"]'),
      ticket: session,
      viewVersion,
      phase: "saving",
    };
    submissions.set(contractId, attempt);
    await protect(attempt, () => sendSubmission(form, attempt, payload));
  }

  async function sendSubmission(form, attempt, payload) {
    const { contractId, revision } = attempt;
    const restoreButton = setButtonProcessing(attempt.button, "Sending response");
    renderFeedback(form, attempt);
    let operation;
    try {
      operation = await api.execute("contractSubmit", payload, { contractId });
    } catch (error) {
      if (!sessionCurrent(attempt.ticket) || dispatchInvalidSession(error, config)) return;
      attempt.message = error instanceof ApiConnectionPendingError ? "Reconnect to the game before sending your response." : storyDecisionRejection(error);
      attempt.phase = storyContractChanged(error) || (!revision && storyPresentationChanged(error)) ? "presentation-changed"
        : attempt.message ? "rejected" : "unconfirmed";
      if (/^[a-z0-9_-]{1,100}$/iu.test(error?.requestId || "")) attempt.requestId = error.requestId;
    } finally {
      restoreButton();
    }
    if (!sessionCurrent(attempt.ticket)) return;
    if (attempt.phase === "presentation-changed") {
      await checkUpdatedChoices(attempt);
      return;
    }
    const result = operation?.result;
    if (confirmsStoryDecision(result, contractId, attempt.response, attempt.storyContractRef)) {
      attempt.phase = "confirmed";
      const replyEligible = viewCurrent(attempt) && Boolean(contractForm(contractId));
      const checked = await checkSavedResponse(attempt, operation.invalidatedResources);
      if (!sessionCurrent(attempt.ticket)) return;
      if (checked) submissions.delete(contractId);
      if (replyEligible && viewCurrent(attempt) && !showRoleplay(attempt, result.storyRoleplay, !checked)) {
        terminal.showToast?.(attempt.revision ? "Your revised explanation was saved." : "Your choice was saved.", "green");
      }
      return;
    }

    if (attempt.phase === "saving") attempt.phase = "unconfirmed";
    if (viewCurrent(attempt)) {
      const currentForm = contractForm(contractId);
      renderFeedback(currentForm, attempt);
      focusFeedback(currentForm, attempt.phase === "rejected"
        ? "[data-player-story-decision-message]" : "[data-player-story-decision-check]");
    }
  }

  function handleClick(event) {
    const check = event.target.closest?.("[data-player-story-decision-check]");
    if (check) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const attempt = submissions.get(storyDecisionForm(check)?.dataset.contractId);
      if (attempt && !attempt.checking && ["unconfirmed", "confirmed"].includes(attempt.phase)) {
        attempt.viewVersion = viewVersion;
        void protect(attempt, async () => finishCheck(attempt, await checkSavedResponse(attempt, ["contracts"])));
      } else if (attempt?.phase === "presentation-changed" && !attempt.checking) {
        attempt.viewVersion = viewVersion;
        void protect(attempt, () => checkUpdatedChoices(attempt));
      }
      return;
    }
    const backdrop = event.target.closest?.(".player-terminal-modal-backdrop");
    if (!backdrop?.querySelector?.("[data-player-story-decision-dialog]")) return;
    if (event.target === backdrop || event.target.closest("[data-player-story-decision-close]")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRoleplay();
    }
  }

  function handleKeyDown(event) {
    const modal = roleplayModalElement(mount);
    if (!modal) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRoleplay();
    } else if (event.key === "Tab") {
      const [close, continueButton] = modal.querySelectorAll("[data-player-story-decision-close]");
      const boundary = event.shiftKey ? close : continueButton;
      if (document.activeElement !== boundary) return;
      event.preventDefault();
      (event.shiftKey ? continueButton : close).focus();
    }
  }

  function rememberReplyFocus(event) {
    if (reply?.node.contains(event.target)) reply.focus = event.target;
  }

  const unsubscribe = terminal.subscribeShellRender?.(synchronize) ?? terminal.subscribe?.(synchronize);
  mount.addEventListener("focusin", rememberReplyFocus);
  mount.addEventListener("input", handleInput, true);
  mount.addEventListener("change", handleChange, true);
  mount.addEventListener("submit", handleSubmit, true);
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("keydown", handleKeyDown, true);

  return {
    destroy() {
      destroyed = true;
      unsubscribe?.();
      submissions.clear();
      mount.removeAttribute(STORY_DECISION_TRANSITION);
      api.abortSessionRequests(false);
      mount.removeEventListener("focusin", rememberReplyFocus);
      mount.removeEventListener("input", handleInput, true);
      mount.removeEventListener("change", handleChange, true);
      mount.removeEventListener("submit", handleSubmit, true);
      mount.removeEventListener("click", handleClick, true);
      mount.removeEventListener("keydown", handleKeyDown, true);
      closeRoleplay({ restoreFocus: false });
    }
  };
}
