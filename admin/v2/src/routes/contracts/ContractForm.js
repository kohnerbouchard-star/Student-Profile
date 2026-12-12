import {
  AdminField,
  AdminValidationSummary,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { normalizeContractTimeZone, resolveContractLocalDateTime } from "../../core/contract-time-zone.js";
import {
  toAdminDateTimeLocalValue,
} from "../../core/date-time.js";
import { ContractItemRequirements } from "./ContractItemRequirements.js";
import { ContractChoiceQuestions, savedCompletionSetting } from "./ContractChoiceQuestions.js";

const COUNTRY_CODE_PATTERN = /^[A-Z0-9_-]{2,24}$/;
const REWARD_ITEM_ERROR_CODES = new Set(["CONTRACT_ITEM_REWARD_UNAVAILABLE", "CONTRACT_ITEM_REWARDS_INVALID"]);

function field(options) {
  return AdminField({ autocomplete: "off", ...options });
}

function countryCodes(value) {
  return [...new Set(
    String(value || "")
      .split(/[\s,;]+/)
      .map((entry) => entry.trim().toUpperCase())
      .filter(Boolean),
  )];
}

function button(label, { quiet = false, onClick, action = "" } = {}) {
  const element = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: "button" },
    dataset: { dialogAction: action || label.toLowerCase().replace(/\s+/g, "-") },
    text: label,
  });
  element.addEventListener("click", onClick);
  return element;
}

export function ContractForm({
  mode = "create",
  contract = null,
  timeZone = null,
  choiceAuthoring = false,
  readItemOptions,
  onCancel = () => {},
  onSubmit = async () => ({ ok: false }),
} = {}) {
  const editing = mode === "edit";
  const gameTimeZone = normalizeContractTimeZone(timeZone);
  const dateOptions = { timeZone: gameTimeZone };
  const localDate = (value) => gameTimeZone ? toAdminDateTimeLocalValue(value, dateOptions) : "";
  const utcDate = (value, original) => {
    // Preserve seconds and either persisted instant of a repeated DST hour.
    if (gameTimeZone && editing && value && original && localDate(original) === value) return { instant: new Date(original).toISOString(), problem: null };
    return resolveContractLocalDateTime(value, gameTimeZone);
  };
  const hasStoredDates = editing && Boolean(contract?.publishedAt || contract?.deadlineAt || contract?.expiresAt);
  const timeZoneNotice = gameTimeZone
    ? `All contract times use ${gameTimeZone}, the selected game timezone.`
    : "Game timezone could not be confirmed. Dateless contracts remain available; dated changes require a confirmed game timezone.";
  const advancedTargeting = editing && contract?.targetingEditable === false;
  const initialStatus = editing && ["draft", "scheduled"].includes(contract?.status) ? contract.status : "draft";
  const initialVisibility = contract?.visibility || "public";
  const completionMode = editing ? contract?.completionMode || "manual_review" : "manual_review";
  const savedSetting = savedCompletionSetting(completionMode);
  const storedQuestions = editing ? contract?.choiceQuestions || [] : [];
  const savedChoiceFormat = editing && contract?.savedChoiceFormat;
  const unknownFormat = editing && choiceAuthoring && !Array.isArray(contract?.choiceQuestions);
  const choiceEditable = choiceAuthoring && !savedSetting && !savedChoiceFormat && !unknownFormat;
  const savedFormatNotice = savedSetting
    ? `Saved completion setting (${savedSetting}). This editor keeps the setting when you make other changes.`
    : "This draft has a saved submission format. This editor keeps it when you make other changes.";
  const fields = {
    title: field({ name: "title", label: "Title", required: true, placeholder: "e.g. Market Evidence Review", value: contract?.title || "" }),
    description: field({ name: "description", label: "Objective", type: "textarea", rows: 4, required: true, hint: "What the player is expected to accomplish.", value: contract?.description || "" }),
    instructions: field({ name: "instructions", label: "Instructions", type: "textarea", rows: 5, required: true, hint: "What the player must do.", value: contract?.instructions || "" }),
    category: field({ name: "category", label: "Category", value: contract?.category || "general", placeholder: "general" }),
    status: field({
      name: "status",
      label: editing ? "Lifecycle state" : "Initial lifecycle state",
      type: "select",
      value: initialStatus,
      options: editing
        ? [{ value: "draft", label: "Draft" }, { value: "scheduled", label: "Scheduled", disabled: !gameTimeZone }]
        : [
          { value: "draft", label: "Draft" },
          { value: "active", label: "Publish now" },
          { value: "scheduled", label: "Scheduled", disabled: !gameTimeZone },
        ],
    }),
    scheduledAt: field({
      name: "scheduledAt",
      label: "Scheduled publish time",
      type: "datetime-local",
      value: initialStatus === "scheduled" ? localDate(contract?.publishedAt) : "",
      hint: `Required only for a scheduled contract. ${timeZoneNotice}`,
    }),
    visibility: field({
      name: "visibility",
      label: "Visibility",
      type: "select",
      value: initialVisibility,
      options: [
        { value: "public", label: "Public · all players" },
        { value: "targeted", label: "Targeted" },
        { value: "hidden", label: "Hidden" },
      ],
    }),
    countryCodes: field({
      name: "countryCodes",
      label: "Target country codes",
      value: (contract?.targetCountryCodes || []).join(", "),
      placeholder: "NORTHREACH, YRETHIA",
      hint: "For Targeted visibility. Separate country codes with commas.",
    }),
    submissionFormat: field({
      name: "submissionFormat",
      label: "Submission format",
      type: "select",
      value: storedQuestions.length || savedChoiceFormat ? "multiple_choice" : "written",
      hint: storedQuestions.length
        ? "Switching to Written response removes the saved questions when you save."
        : "Staff review submissions in either format.",
      options: [
        { value: "written", label: "Written response" },
        { value: "multiple_choice", label: "Multiple choice" },
      ],
    }),
    deadlineAt: field({ name: "deadlineAt", label: "Due time", type: "datetime-local", value: localDate(contract?.deadlineAt) }),
    expiresAt: field({ name: "expiresAt", label: "Expiration time", type: "datetime-local", value: localDate(contract?.expiresAt), hint: "Optional hard expiration after the due time." }),
    requirementsText: field({ name: "requirementsText", label: "Evidence / submission requirements", type: "textarea", rows: 4, required: true, hint: "What evidence the player must submit or satisfy.", value: contract?.requirementsText || "" }),
    rewardAmount: field({ name: "rewardAmount", label: "Cash reward", type: "number", min: 0, step: 0.01, value: contract?.reward?.cashAmount ?? "", placeholder: "0" }),
    difficulty: field({
      name: "difficulty",
      label: "Difficulty metadata",
      type: "select",
      value: contract?.metadata?.difficulty || "",
      options: [
        { value: "", label: "Not specified" },
        { value: "Introductory", label: "Introductory" },
        { value: "Intermediate", label: "Intermediate" },
        { value: "Advanced", label: "Advanced" },
      ],
    }),
    reviewNote: field({ name: "reviewNote", label: "Reviewer note", type: "textarea", rows: 3, hint: "Staff-facing guidance stored with the contract.", value: contract?.metadata?.reviewNote || "" }),
  };

  fields.submissionFormat.element.hidden = !choiceEditable;
  const savedFormat = createElement("p", { text: savedFormatNotice });
  savedFormat.hidden = choiceEditable || !(savedSetting || savedChoiceFormat || unknownFormat || storedQuestions.length);
  const choiceQuestions = ContractChoiceQuestions(storedQuestions);
  const itemRequirements = ContractItemRequirements({
    initial: editing && !savedSetting ? contract?.itemRequirements ?? null : [],
    readOptions: readItemOptions,
    focusCompletionMode: () => fields.requirementsText.focus(),
  });
  const rewardItems = ContractItemRequirements({
    purpose: "reward", initial: editing ? contract?.rewardItems ?? null : [], readOptions: readItemOptions,
  });
  const itemSections = {
    itemRequirements: { picker: itemRequirements, label: "Listed items" },
    rewardItems: { picker: rewardItems, label: "Item rewards" },
  };
  const validation = AdminValidationSummary({ title: "Review the contract fields", errors: [] });
  validation.element.hidden = true;
  const saveError = createElement("p", { className: "admin-field__error admin-contract-form__save-error", attrs: { role: "alert" } });
  saveError.hidden = true;

  function clearErrors() {
    Object.values(fields).forEach((entry) => entry.setError(""));
    itemRequirements.clearErrors();
    rewardItems.clearErrors();
    choiceQuestions.clearErrors();
    validation.setErrors([]);
    validation.element.hidden = true;
  }

  function validate() {
    clearErrors();
    const errors = [];
    const title = fields.title.getValue().trim();
    const objective = fields.description.getValue().trim();
    const instructions = fields.instructions.getValue().trim();
    const requirementsText = fields.requirementsText.getValue().trim();
    const status = fields.status.getValue();
    const scheduled = utcDate(fields.scheduledAt.getValue(), contract?.publishedAt);
    const scheduledAt = scheduled.instant;
    const visibility = fields.visibility.getValue();
    const codes = countryCodes(fields.countryCodes.getValue());
    const deadline = utcDate(fields.deadlineAt.getValue(), contract?.deadlineAt);
    const expiry = utcDate(fields.expiresAt.getValue(), contract?.expiresAt);
    const deadlineAt = deadline.instant;
    const expiresAt = expiry.instant;
    const rewardText = fields.rewardAmount.getValue().trim();
    const rewardAmount = rewardText === "" ? 0 : Number(rewardText);

    const addError = (fieldName, label, message) => {
      fields[fieldName].setError(message);
      errors.push({ field: fieldName, fieldId: fields[fieldName].control.id, label, message });
    };
    const needsZone = hasStoredDates || status === "scheduled" || ["scheduledAt", "deadlineAt", "expiresAt"].some((key) => fields[key].getValue());
    if (!gameTimeZone && needsZone) addError("title", "Game timezone", timeZoneNotice);
    const dateError = (result, invalidMessage) => result.problem === "ambiguous"
      ? `This local time occurs twice in ${gameTimeZone}. Choose a different time outside the repeated hour. Unchanged saved timestamps are preserved.`
      : invalidMessage;
    if (!title) addError("title", "Title", "Contract title is required.");
    if (!objective) addError("description", "Objective", "Objective is required.");
    if (!instructions) addError("instructions", "Instructions", "Instructions are required.");
    if (!requirementsText) addError("requirementsText", "Evidence / submission requirements", "Evidence or submission requirements are required.");
    if (status === "scheduled" && !scheduledAt) addError("scheduledAt", "Scheduled publish time", dateError(scheduled, "Scheduled contracts need a valid publish time."));
    if (!advancedTargeting && visibility === "targeted" && codes.length === 0) addError("countryCodes", "Target country codes", "Targeted contracts need at least one target country.");
    if (codes.some((code) => !COUNTRY_CODE_PATTERN.test(code))) addError("countryCodes", "Target country codes", "Use letters, numbers, underscores, or hyphens only.");
    if (fields.deadlineAt.getValue() && !deadlineAt) addError("deadlineAt", "Due time", dateError(deadline, "The due time is invalid."));
    if (fields.expiresAt.getValue() && !expiresAt) addError("expiresAt", "Expiration time", dateError(expiry, "The expiration time is invalid."));
    if (deadlineAt && expiresAt && Date.parse(expiresAt) < Date.parse(deadlineAt)) addError("expiresAt", "Expiration time", "Expiration must be at or after the due time.");
    if (!Number.isFinite(rewardAmount) || rewardAmount < 0) addError("rewardAmount", "Cash reward", "Cash reward must be zero or greater.");
    const itemRequirementPatch = itemRequirements.validate(errors);
    const rewardItemPatch = rewardItems.validate(errors);
    const choicePatch = choiceQuestions.validate({ editable: choiceEditable, multipleChoice: fields.submissionFormat.getValue() === "multiple_choice", errors });

    if (errors.length) {
      validation.setErrors(errors, { focus: true });
      validation.element.hidden = false;
      return null;
    }

    const difficulty = fields.difficulty.getValue();
    const reviewNote = fields.reviewNote.getValue().trim();
    const payload = {
      ...(editing && contract?.contractKey ? { contractKey: contract.contractKey } : {}),
      title,
      description: objective,
      instructions,
      category: fields.category.getValue().trim() || "general",
      status,
      visibility,
      completionMode,
      ...(!advancedTargeting ? {
        targetingPayload: visibility === "public"
          ? { allPlayers: true }
          : { allPlayers: false, ...(codes.length ? { countryCodes: codes } : {}) },
      } : {}),
      requirementsPayload: requirementsText ? { manualText: requirementsText } : {},
      ...(itemRequirementPatch === undefined ? {} : { itemRequirements: itemRequirementPatch }),
      ...(rewardItemPatch === undefined ? {} : { rewardItems: rewardItemPatch }),
      ...(choicePatch === undefined ? {} : { choiceQuestions: choicePatch }),
      rewardPayload: {
        cash: rewardAmount > 0 ? { amount: Math.round(rewardAmount * 100) / 100 } : null,
      },
      metadata: {
        difficulty: difficulty || null,
        reviewNote: reviewNote || null,
      },
      ...(scheduledAt ? { scheduledAt } : {}),
      ...(deadlineAt ? { deadlineAt } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    };
    // SQL merges reward keys shallowly. Leave unchanged cash untouched, and
    // retain its server-provided destination when only its amount is edited.
    if (editing) {
      if (rewardAmount === (contract?.reward?.cashAmount ?? 0)) {
        payload.rewardPayload = {};
      } else if (payload.rewardPayload.cash) {
        Object.assign(payload.rewardPayload.cash, {
          currencyCode: contract?.reward?.currencyCode || "ECO",
          accountType: contract?.reward?.accountType || "checking",
        });
      }
    }
    return payload;
  }

  function syncConditionalFields() {
    const scheduled = fields.status.getValue() === "scheduled";
    submit.disabled = !gameTimeZone && (hasStoredDates || scheduled);
    fields.scheduledAt.element.hidden = !scheduled;
    fields.scheduledAt.control.required = scheduled;
    for (const key of ["scheduledAt", "deadlineAt", "expiresAt"]) fields[key].setDisabled(!gameTimeZone);
    if (!scheduled) fields.scheduledAt.setValue("");
    const targeted = fields.visibility.getValue() === "targeted";
    fields.countryCodes.element.hidden = !targeted;
    fields.countryCodes.control.required = targeted && !advancedTargeting;
    if (!targeted) fields.countryCodes.setValue("");
    itemRequirements.setCompletionMode(completionMode);
    choiceQuestions.setVisible(choiceEditable && fields.submissionFormat.getValue() === "multiple_choice");
  }
  if (advancedTargeting) {
    fields.visibility.setReadOnly(true, "This contract includes player, roster, or story targeting that is not safely exposed by this editor. Duplicate the contract to define a new target set.");
    fields.countryCodes.setReadOnly(true, "Country codes are shown only as context; the full targeting rule remains unchanged.");
  }
  fields.status.control.addEventListener("change", syncConditionalFields);
  fields.visibility.control.addEventListener("change", syncConditionalFields);
  fields.submissionFormat.control.addEventListener("change", syncConditionalFields);

  const groups = [
    ["Core", fields.title, fields.description, fields.instructions, fields.category],
    ["Lifecycle", fields.status, fields.scheduledAt, fields.visibility, fields.countryCodes, fields.deadlineAt, fields.expiresAt],
    ["Requirements & cash reward", fields.requirementsText, fields.submissionFormat, fields.rewardAmount, { element: savedFormat }],
    ["Metadata", fields.difficulty, fields.reviewNote],
  ].map(([legend, ...entries]) => createElement("fieldset", {
    className: "admin-contract-form__group",
    children: [
      createElement("legend", { text: legend }),
      createElement("div", { className: "admin-contract-form__grid", children: entries.map((entry) => entry.element) }),
    ],
  }));
  groups.splice(3, 0, choiceQuestions.element, itemRequirements.element, rewardItems.element);

  const element = createElement("form", {
    className: "admin-contract-form",
    attrs: { novalidate: true },
    children: [validation.element, createElement("p", { attrs: { role: "status" }, text: timeZoneNotice }), ...groups],
  });

  const cancel = button("Cancel", { quiet: true, onClick: onCancel, action: "cancel" });
  const submit = button(editing ? "Save changes" : "Create Contract", {
    action: "submit",
    async onClick() {
      saveError.hidden = true;
      saveError.textContent = "";
      const payload = validate();
      if (!payload) return;
      const result = await onSubmit(payload);
      if (result?.ok !== true && result?.error?.userMessage) {
        saveError.textContent = result.error.userMessage;
        saveError.hidden = false;
      }
      if (result?.ok !== true && result?.error?.fieldErrors) {
        const fieldErrors = { ...result.error.fieldErrors };
        if (REWARD_ITEM_ERROR_CODES.has(result.error.code)) fieldErrors.rewardItems = result.error.userMessage;
        const serverErrors = Object.entries(fieldErrors).map(([fieldName, message]) => ({
          field: fieldName,
          fieldId: itemSections[fieldName]?.picker.searchControl.id ?? fields[fieldName]?.control?.id,
          label: itemSections[fieldName]?.label ?? (fields[fieldName]?.label?.textContent?.replace(/Required/g, "").trim() || fieldName),
          message,
        }));
        serverErrors.forEach(({ field: fieldName, message }) => {
          (itemSections[fieldName]?.picker ?? fields[fieldName])?.setError(message);
        });
        if (serverErrors.length) {
          validation.setErrors(serverErrors, { focus: true });
          validation.element.hidden = false;
        }
      }
    },
  });
  element.addEventListener("submit", (event) => {
    event.preventDefault();
    submit.click();
  });

  const footer = createElement("div", { className: "admin-contract-form__footer", children: [cancel, submit, saveError] });
  syncConditionalFields();
  return {
    element, footer, fields, validate,
    loadItemLabels: () => Promise.all([itemRequirements.start(), rewardItems.start()]),
    destroy() {
      itemRequirements.destroy();
      rewardItems.destroy();
    },
    focus: () => fields.title.focus(),
  };
}
