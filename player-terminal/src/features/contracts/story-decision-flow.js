import { ApiConnectionPendingError } from "../../api/errors.js";
import { PlayerApi } from "../../api/player-api.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { icon } from "../../components/icons.js";
import { escapeHtml } from "../../core/format.js";
import { focusFirstInteractive, setButtonProcessing } from "../../core/dom.js";
import { confirmsStoryDecision, readRecordedStoryDecision, storyDecisionRejection, storyPresentationChanged } from "./story-decision-result.js";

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

function renderRoleplayDialog(result, { revision, refreshWarning }) {
  const characterName = String(result?.characterName || "").trim();
  const dialogue = String(result?.dialogue || "").trim();
  const saved = revision ? "Your revised explanation was saved." : "Your choice was saved.";
  return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-connector-modal player-terminal-story-roleplay-dialog" data-player-story-decision-dialog role="dialog" aria-modal="true" aria-labelledby="storyDecisionReplyTitle">
      <header class="player-terminal-modal-head"><div><h3 id="storyDecisionReplyTitle">Story conversation</h3></div><button class="player-terminal-icon-button" type="button" data-player-story-decision-close aria-label="Close">${icon("close")}</button></header>
      <div class="player-terminal-modal-body" role="region" aria-label="Story response" tabindex="0">
        <p>${saved}</p>
        ${characterName && dialogue ? `<div class="player-terminal-story-roleplay-reply"><span>${icon("messages")}</span><div><h4>${escapeHtml(characterName)}</h4><p>${escapeHtml(dialogue)}</p></div></div>` : ""}
        ${refreshWarning ? `<p class="player-terminal-story-roleplay-note">Contracts could not refresh yet. Check the saved response when you close this conversation.</p>` : ""}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" tabindex="0" data-player-story-decision-close>Continue</button></footer>
    </section>
  </div>`;
}

export function installStoryDecisionFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.refreshResources !== "function") {
    throw new TypeError("The Story decision flow requires an active player terminal.");
  }

  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness });
  const submissions = new Map();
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

  function feedbackMessage(attempt) {
    if (attempt.phase === "saving") return attempt.revision ? "Sending your explanation…" : "Saving your choice…";
    if (attempt.phase === "rejected") return attempt.message;
    if (attempt.phase === "presentation-changed") {
      return attempt.checking ? "The Story changed before your choice was saved. Checking for updated choices…"
        : "The updated Story choices aren’t available yet. You can check again.";
    }
    if (attempt.checking) return "Checking the response saved in Contracts…";
    if (attempt.phase === "confirmed") {
      return attempt.revision ? "Your revised explanation was saved. Contracts could not refresh yet."
        : "Your choice was saved. Contracts could not refresh yet.";
    }
    if (attempt.checkResult === "unavailable") return "We couldn’t load your saved response. You can check again.";
    if (attempt.checkResult === "missing") return "Contracts hasn’t confirmed this response yet. You can check again.";
    return "We couldn’t confirm your response. Check what was saved in Contracts.";
  }

  function renderFeedback(form, attempt) {
    if (!form || !attempt) return;
    const panel = form.querySelector("[data-player-story-decision-feedback]");
    const status = panel.querySelector("[data-player-story-decision-message]");
    const check = panel.querySelector("[data-player-story-decision-check]");
    const reference = panel.querySelector("[data-player-story-decision-reference]");
    const submit = form.querySelector('button[type="submit"]');
    const options = form.querySelector(".player-terminal-story-decision-options");
    const rationale = form.elements.namedItem("storyRationale");
    const unavailable = form.getAttribute("aria-disabled") === "true";
    const locked = attempt.phase !== "rejected" || unavailable;
    const version = form.dataset.storyPresentationVersion;
    if (renderedAttempts.get(form) !== attempt && !unavailable) {
      renderedAttempts.set(form, attempt);
      if (attempt.reviewVersion === version) {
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
    const message = feedbackMessage(attempt);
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
      if (contract?.status !== "Active") {
        submissions.delete(attempt.contractId);
        if (viewCurrent(attempt)) {
          terminal.showToast?.("This Story is no longer open for choices.", "amber");
          returnToContract(attempt);
        }
        return;
      }
      const version = contract.interaction?.presentation?.presentationVersion;
      if (!version || version === attempt.response.presentationVersion) return;
      attempt.phase = "rejected";
      attempt.reviewVersion = version;
      attempt.draftOption = "";
      attempt.message = "The Story choices changed. Review them and choose an answer before saving.";
    } catch {
      // A failed or retired read leaves the rejected choice locked.
    } finally {
      attempt.checking = false;
      if (viewCurrent(attempt) && submissions.get(attempt.contractId) === attempt) {
        const form = contractForm(attempt.contractId);
        renderFeedback(form, attempt);
        if (attempt.phase === "rejected") form?.querySelector("[data-story-decision-question]")?.focus();
        else focusFeedback(form, "[data-player-story-decision-check]");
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
    if (attempt.reviewVersion !== form.dataset.storyPresentationVersion) {
      attempt.reviewVersion = form.dataset.storyPresentationVersion;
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

    let payload;
    try {
      payload = normalizeWritePayload("contractSubmit", raw);
    } catch {
      const attempt = {
        phase: "rejected", draftOption: raw.storyOption, draft: raw.storyRationale, reviewVersion: presentationVersion || "",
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
      contractId, storyContractRef: contract.storyContractRef,
      button: form.querySelector('button[type="submit"]'),
      ticket: session,
      viewVersion,
      phase: "saving",
    };
    submissions.set(contractId, attempt);
    const restoreButton = setButtonProcessing(attempt.button, "Sending response");
    renderFeedback(form, attempt);

    let operation;
    try {
      operation = await api.execute("contractSubmit", payload, { contractId });
    } catch (error) {
      if (!sessionCurrent(attempt.ticket) || dispatchInvalidSession(error, config)) return;
      attempt.message = error instanceof ApiConnectionPendingError ? "Reconnect to the game before sending your response." : storyDecisionRejection(error);
      attempt.phase = !revision && storyPresentationChanged(error) ? "presentation-changed"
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
    if (confirmsStoryDecision(result, contractId, attempt.response)) {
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
        void checkSavedResponse(attempt, ["contracts"]).then((result) => finishCheck(attempt, result));
      } else if (attempt?.phase === "presentation-changed" && !attempt.checking) {
        attempt.viewVersion = viewVersion;
        void checkUpdatedChoices(attempt);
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
