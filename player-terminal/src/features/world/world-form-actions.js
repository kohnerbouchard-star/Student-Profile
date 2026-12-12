import { normalizeApiError } from "../../api/errors.js";

function statusNode(form) {
  return form?.querySelector("[data-world-form-status]") || null;
}

export function setFormStatus(form, message, invalid = false) {
  const node = statusNode(form);
  if (!node) return;
  node.textContent = message;
  node.setAttribute("role", invalid ? "alert" : "status");
}

export function setProcessing(form, processing, label = "Processing") {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return () => {};
  const original = button.textContent;
  button.disabled = processing;
  button.setAttribute("aria-busy", String(processing));
  if (processing) button.textContent = label;
  return (completedLabel = "") => {
    button.removeAttribute("aria-busy");
    button.disabled = false;
    button.textContent = completedLabel || original;
    if (completedLabel) setTimeout(() => { button.textContent = original; }, 1200);
  };
}

export function selectedAnswers(form) {
  return [...form.querySelectorAll('input[type="radio"]:checked')].map((input) => ({
    questionId: input.dataset.questionId || "",
    optionId: input.value,
  }));
}

export function selectedModes(form) {
  return [...form.querySelectorAll('input[name="allowedModes"]:checked')].map((input) => input.value);
}

export function worldStateMessage(error) {
  const normalized = normalizeApiError(error);
  if (normalized.code === "OFFLINE" || normalized.code === "NETWORK_ERROR") {
    return "Connection is unavailable. The last committed World view remains visible.";
  }
  if (normalized.status === 401) return "Your player session expired.";
  if (normalized.status === 404) return "Travel isn’t available.";
  if (normalized.code === "WORLD_TRAVEL_ARRIVAL_NOT_DUE") return "This trip is still in progress. Try again at or after the expected arrival time.";
  if (normalized.status === 409) return "World state changed. Refresh and review the current conditions.";
  if (normalized.status === 429) return "World actions are temporarily rate limited. Retry after the displayed interval.";
  return normalized.message || "The World service could not complete the request.";
}
