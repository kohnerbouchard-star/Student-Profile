const MAX_FIELDS = 60;
const MAX_VALUE_LENGTH = 4000;
const SENSITIVE_NAME = /(?:access.?code|password|secret|token|authorization)/i;
const IDENTITY_ATTRIBUTES = Object.freeze([
  "contractId",
  "storyMode",
  "storyPresentationVersion",
  "storyContractRef",
  "productId",
  "listingId",
  "recipeId",
  "offerId",
  "loanId",
  "threadId",
  "ticker"
]);

function currentRoute() {
  return String(globalThis.location?.hash || "#dashboard").slice(1).split("?")[0] || "dashboard";
}

function formIdentity(form) {
  const parts = [currentRoute(), form.dataset.playerForm || "form", form.dataset.endpoint || ""];
  for (const attribute of IDENTITY_ATTRIBUTES) {
    const value = form.dataset[attribute];
    if (value) parts.push(`${attribute}:${value}`);
  }
  return parts.join("|");
}

function eligibleControl(control) {
  if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement)) return false;
  if (!control.name || control.disabled || control.dataset.noDraft === "true") return false;
  if (SENSITIVE_NAME.test(control.name)) return false;
  if (control instanceof HTMLInputElement && ["file", "password", "hidden", "submit", "button", "reset"].includes(control.type)) return false;
  return true;
}

function serializeControl(control) {
  if (control instanceof HTMLInputElement && ["checkbox", "radio"].includes(control.type)) {
    return { kind: control.type, checked: control.checked, value: control.value.slice(0, MAX_VALUE_LENGTH) };
  }
  if (control instanceof HTMLSelectElement && control.multiple) {
    return { kind: "multiple", values: [...control.selectedOptions].map((option) => option.value.slice(0, MAX_VALUE_LENGTH)) };
  }
  return { kind: "value", value: String(control.value || "").slice(0, MAX_VALUE_LENGTH) };
}

function captureForm(form) {
  const values = {};
  for (const control of [...form.elements].filter(eligibleControl).slice(0, MAX_FIELDS)) {
    const key = control.name;
    if (!values[key]) values[key] = [];
    values[key].push(serializeControl(control));
  }
  return values;
}

function savedValue(saved) {
  if (!saved) return "";
  if (saved.kind === "value") return String(saved.value || "");
  if (saved.kind === "checkbox" || saved.kind === "radio") return saved.checked ? String(saved.value || "") : "";
  if (saved.kind === "multiple") return Array.isArray(saved.values) ? [...saved.values] : [];
  return "";
}

function restoreControl(control, saved) {
  if (!saved) return false;
  if (saved.kind === "checkbox" || saved.kind === "radio") {
    const checked = saved.checked === true;
    if (control.checked === checked) return false;
    control.checked = checked;
    return true;
  }
  if (saved.kind === "multiple" && control instanceof HTMLSelectElement) {
    const values = new Set(saved.values || []);
    let changed = false;
    for (const option of control.options) {
      const selected = values.has(option.value);
      if (option.selected === selected) continue;
      option.selected = selected;
      changed = true;
    }
    return changed;
  }
  if (saved.kind !== "value" || control.value === saved.value) return false;
  const previous = control.value;
  control.value = saved.value;
  return control.value !== previous;
}

function restoreForm(form, draft) {
  let changed = false;
  const positions = new Map();
  for (const control of [...form.elements].filter(eligibleControl)) {
    const index = positions.get(control.name) || 0;
    if (restoreControl(control, draft[control.name]?.[index])) changed = true;
    positions.set(control.name, index + 1);
  }
  if (changed) form.dispatchEvent(new Event("input", { bubbles: true }));
}

function mutationForm(record) {
  const target = record.target?.nodeType === 1 ? record.target : record.target?.parentElement;
  return target?.closest?.("form[data-player-form]") || null;
}

export function installFormDraftPreserver(mount, {
  sessionReadyEvent = "",
  sessionInvalidEvent = ""
} = {}) {
  if (!(mount instanceof HTMLElement)) return { destroy() {}, clear() {}, value() { return ""; } };
  const drafts = new Map();
  let restoring = false;

  const capture = (event) => {
    if (restoring) return;
    const form = event.target.closest?.("[data-player-form]");
    if (!(form instanceof HTMLFormElement)) return;
    drafts.set(formIdentity(form), captureForm(form));
  };

  const clearCompletedForms = (records) => {
    for (const record of records) {
      const form = mutationForm(record);
      if (!(form instanceof HTMLFormElement)) continue;
      const submit = form.querySelector('button[type="submit"]');
      if (submit && /\bCompleted\b/i.test(String(submit.textContent || ""))) {
        drafts.delete(formIdentity(form));
      }
    }
  };

  const observer = new MutationObserver((records) => {
    clearCompletedForms(records);
    const forms = new Set();
    for (const record of records) {
      for (const added of record.addedNodes) {
        if (!(added instanceof HTMLElement) || !mount.contains(added)) continue;
        if (added.matches("form[data-player-form]")) forms.add(added);
        for (const form of added.querySelectorAll("form[data-player-form]")) forms.add(form);
        // A renderer can also replace controls inside a surviving form.
        if (added.matches("input, select, textarea, option") || added.querySelector("input, select, textarea, option")) {
          const owner = added.closest("form[data-player-form]");
          if (owner) forms.add(owner);
        }
      }
    }
    restoring = true;
    try {
      for (const form of forms) {
        const draft = drafts.get(formIdentity(form));
        if (draft) restoreForm(form, draft);
      }
    } finally {
      restoring = false;
    }
  });

  const clearAll = () => drafts.clear();
  mount.addEventListener("input", capture, true);
  mount.addEventListener("change", capture, true);
  if (sessionReadyEvent) globalThis.addEventListener(sessionReadyEvent, clearAll);
  if (sessionInvalidEvent) globalThis.addEventListener(sessionInvalidEvent, clearAll);
  observer.observe(mount, { childList: true, subtree: true });

  return {
    value(form, name, index = 0) {
      if (!(form instanceof HTMLFormElement) || !name || SENSITIVE_NAME.test(name)) return "";
      return savedValue(drafts.get(formIdentity(form))?.[name]?.[index]);
    },
    clear(form) {
      if (form instanceof HTMLFormElement) drafts.delete(formIdentity(form));
      else drafts.clear();
    },
    destroy() {
      observer.disconnect();
      mount.removeEventListener("input", capture, true);
      mount.removeEventListener("change", capture, true);
      if (sessionReadyEvent) globalThis.removeEventListener(sessionReadyEvent, clearAll);
      if (sessionInvalidEvent) globalThis.removeEventListener(sessionInvalidEvent, clearAll);
      drafts.clear();
    }
  };
}
