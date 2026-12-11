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
