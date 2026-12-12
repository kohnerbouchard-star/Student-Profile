import { normalizeApiError } from "../../api/errors.js";
import { WRITE_INVALIDATIONS } from "../../api/resource-plan.js";
import { confirmedArrivalAssignment } from "./arrival-assignment.js";
import { selectedAnswers, setFormStatus } from "./world-form-actions.js";

const CHECK = '[data-world-action="arrival-check"]';
const TITLE = "#world-arrival-title";
const FORM = '[data-world-form="arrivalClass"]';

export function createWorldArrivalFlow({ mount, api, terminal, active, getScope, enabled, record, scheduleRender, check }) {
  let attempt = null;
  let draft = [];
  let message = "";

  function reset() {
    attempt = null;
    draft = [];
    message = "";
  }

  function settle(arrival) {
    reset();
    record(arrival);
    void terminal.refreshResources(WRITE_INVALIDATIONS.arrivalClass).catch(scheduleRender);
    scheduleRender();
  }

  function canRetry(checking) {
    return !checking && attempt?.status === "unconfirmed" && attempt.checkedAbsent &&
      enabled() && api.retainedWriteState("arrivalClass", attempt.payload) === "retryable";
  }

  async function send(original) {
    if (!active() || !enabled()) return;
    const scope = getScope();
    const retrying = original.status === "unconfirmed";
    original.status = "submitting";
    original.checkedAbsent = false;
    attempt = original;
    message = "";
    scheduleRender();
    try {
      const { result } = await api.execute("arrivalClass", original.payload, {}, { inlineRecovery: true });
      if (scope === getScope() && attempt === original) settle(result.arrival);
    } catch (error) {
      if (scope !== getScope() || attempt !== original) return;
      const failure = normalizeApiError(error);
      if (Number(failure.status) === 401) {
        await terminal.refresh().catch(scheduleRender);
        return;
      }
      if (!retrying && [400, 403, 404, 422, 429].includes(Number(failure.status))) {
        attempt = null;
        message = failure.message;
      } else original.status = "unconfirmed";
      scheduleRender();
    }
  }

  function change(event) {
    const form = event.target.closest?.(FORM);
    if (form && mount.contains(form) && active()) draft = selectedAnswers(form);
  }

  mount.addEventListener("change", change);
  return {
    reset,
    destroy() { mount.removeEventListener("change", change); },
    view(checking) {
      return {
        arrivalDraft: draft,
        arrivalMessage: message,
        arrivalRecovery: attempt ? {
          status: attempt.status, checking, checkedAbsent: attempt.checkedAbsent, canRetry: canRetry(checking),
        } : null,
      };
    },
    async submit(form) {
      if (attempt) return;
      const answers = selectedAnswers(form);
      if (answers.length !== form.querySelectorAll("fieldset").length || answers.length < 6) {
        setFormStatus(form, "Answer every Arrival Class question.", true);
        return;
      }
      draft = answers;
      await send({ payload: { answers } });
    },
    handleAction(action, checking) {
      if (action === "arrival-check") {
        if (!checking && attempt?.status === "unconfirmed") void check().catch(scheduleRender);
      } else if (action === "arrival-retry") {
        if (canRetry(checking)) void send(attempt);
      } else return false;
      return true;
    },
    beginCheck() {
      if (attempt?.status !== "unconfirmed") return null;
      attempt.checkedAbsent = false;
      return attempt;
    },
    observe(checked, arrival) {
      if (!checked || attempt !== checked) return false;
      if (confirmedArrivalAssignment(arrival)) {
        settle(arrival);
        return true;
      }
      checked.checkedAbsent = arrival?.required === true && arrival.assignment === null;
      return false;
    },
    render(renderPage) {
      const document = mount.ownerDocument;
      const focused = document?.activeElement;
      const ownsFocus = focused?.closest(TITLE + ", " + FORM + ", [data-world-arrival-control]");
      renderPage();
      if (!ownsFocus || focused.isConnected || document.activeElement !== document.body) return;
      const answer = focused.matches('[data-question-id][type="radio"]') ? mount.querySelector(
        '[data-question-id="' + CSS.escape(focused.dataset.questionId) + '"][value="' + CSS.escape(focused.value) + '"]',
      ) : null;
      (answer || mount.querySelector(CHECK) || mount.querySelector(TITLE))?.focus();
    },
  };
}
