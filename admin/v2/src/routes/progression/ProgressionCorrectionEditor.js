import { AdminConfirmDialog } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

function signedNumber(value) {
  if (!Number.isSafeInteger(value)) return "Not available";
  return `${value > 0 ? "+" : ""}${value.toLocaleString("en-US")}`;
}

function lifecycleMessage(error) {
  switch (error?.progressionCode) {
    case "progression_game_paused":
      return "Corrections are paused for this game. Review remains available, but progression writes are temporarily closed.";
    case "progression_game_ended":
      return "This game has ended. Progression history remains reviewable, but corrections are closed.";
    case "progression_game_unavailable":
      return "Progression corrections are unavailable for the current game lifecycle state.";
    case "progression_idempotency_conflict":
      return "This correction request identity is already associated with another command. Refresh before trying again.";
    default:
      return error?.userMessage || "The progression request could not be completed.";
  }
}

export function ProgressionCorrectionEditor({ selectedPlayer, onCorrect }) {
  const root = createElement("section", {
    className: "progression-v2-panel progression-v2-correction-panel",
    attrs: { "aria-label": "Audited progression correction" },
  });
  const heading = createElement("h2", { text: selectedPlayer.displayName, attrs: { tabindex: "-1" } });
  root.append(createElement("div", {
    className: "progression-v2-panel__heading",
    children: [
      createElement("div", { children: [
        createElement("p", { className: "progression-v2-kicker", text: "AUDITED CORRECTION" }),
        heading,
      ] }),
      createElement("span", { className: "progression-v2-player-id", text: selectedPlayer.playerId }),
    ],
  }));

  const form = createElement("form", { className: "progression-v2-form" });
  const correctionType = createElement("select", {
    className: "progression-v2-control",
    attrs: { name: "correctionType", required: true },
    children: [
      createElement("option", { attrs: { value: "experience" }, text: "Experience" }),
      createElement("option", { attrs: { value: "reputation" }, text: "Reputation" }),
    ],
  });
  const amount = createElement("input", {
    className: "progression-v2-control",
    attrs: { name: "amount", type: "number", min: "-5000", max: "5000", step: "1", required: true, inputmode: "numeric" },
  });
  const reputationType = createElement("select", {
    className: "progression-v2-control",
    attrs: { name: "reputationType" },
    children: ["country", "career", "story", "relationship"].map((value) => createElement("option", {
      attrs: { value },
      text: value[0].toUpperCase() + value.slice(1),
    })),
  });
  const reputationScope = createElement("input", {
    className: "progression-v2-control",
    attrs: { name: "reputationScope", maxlength: "160", value: "general", pattern: "[A-Za-z0-9][A-Za-z0-9._:\\-]{0,159}" },
  });
  const reason = createElement("textarea", {
    className: "progression-v2-control progression-v2-control--textarea",
    attrs: { name: "reason", minlength: "3", maxlength: "1000", rows: "4", required: true, placeholder: "Explain why the player’s record needs a correction." },
  });
  const reputationTypeField = createElement("label", {
    className: "progression-v2-field",
    children: [createElement("span", { text: "Reputation type" }), reputationType],
  });
  const reputationScopeField = createElement("label", {
    className: "progression-v2-field",
    children: [createElement("span", { text: "Reputation scope" }), reputationScope],
  });
  reputationTypeField.hidden = true;
  reputationScopeField.hidden = true;

  const validation = createElement("p", { className: "progression-v2-form-error", attrs: { role: "alert" } });
  validation.hidden = true;
  const submit = createElement("button", { className: "admin-button", attrs: { type: "submit" }, text: "Review correction" });

  form.append(
    createElement("label", { className: "progression-v2-field", children: [createElement("span", { text: "Correction" }), correctionType] }),
    createElement("label", { className: "progression-v2-field", children: [createElement("span", { text: "Amount" }), amount] }),
    reputationTypeField,
    reputationScopeField,
    createElement("label", { className: "progression-v2-field progression-v2-field--wide", children: [createElement("span", { text: "Reason" }), reason] }),
    validation,
    createElement("div", {
      className: "progression-v2-form-actions",
      children: [
        createElement("p", { text: "Enter a whole amount from −5,000 to 5,000, excluding zero. Your reason goes in correction history." }),
        submit,
      ],
    }),
  );

  let pendingCommand = null;
  const confirmError = createElement("p", { className: "progression-v2-form-error", attrs: { role: "alert" } });
  const confirm = AdminConfirmDialog({
    title: "Apply progression correction?",
    message: "This changes the player’s progression and records your reason.",
    detail: "",
    confirmLabel: "Apply correction",
    tone: "danger",
    failureMessage: "The correction could not be completed.",
    async onConfirm() {
      validation.hidden = true;
      const result = await onCorrect(selectedPlayer.playerId, pendingCommand);
      if (!result?.ok) {
        confirmError.textContent = lifecycleMessage(result?.error);
        confirmError.hidden = false;
        return false;
      }
      form.reset();
      reputationTypeField.hidden = true;
      reputationScopeField.hidden = true;
      reputationType.required = false;
      reputationScope.required = false;
      pendingCommand = null;
      return true;
    },
  });

  correctionType.addEventListener("change", () => {
    const reputation = correctionType.value === "reputation";
    reputationTypeField.hidden = !reputation;
    reputationScopeField.hidden = !reputation;
    reputationType.required = reputation;
    reputationScope.required = reputation;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    validation.hidden = true;
    if (!form.reportValidity()) return;
    const numericAmount = Number(amount.value);
    if (!Number.isSafeInteger(numericAmount) || numericAmount === 0) {
      validation.textContent = "Amount must be a whole, non-zero value between -5,000 and 5,000.";
      validation.hidden = false;
      amount.focus();
      return;
    }
    const reviewedReason = reason.value.trim();
    if (reviewedReason.length < 3) {
      validation.textContent = "Enter a reason of at least 3 characters.";
      validation.hidden = false;
      reason.focus();
      return;
    }
    const reputation = correctionType.value === "reputation";
    pendingCommand = {
      correctionType: correctionType.value,
      amount: numericAmount,
      reputationType: reputation ? reputationType.value : null,
      reputationScope: reputation ? reputationScope.value.trim() : null,
      reason: reviewedReason,
    };
    const change = reputation ? `${pendingCommand.reputationType} reputation (${pendingCommand.reputationScope})` : "XP";
    confirm.setDetail(`${selectedPlayer.displayName} · ${selectedPlayer.playerId} · ${signedNumber(numericAmount)} ${change}`);
    confirmError.hidden = true;
    confirm.setContent([
      createElement("dl", {
        className: "progression-v2-confirm__reason",
        children: [
          createElement("dt", { text: "Reason" }),
          createElement("dd", { text: pendingCommand.reason }),
        ],
      }),
      confirmError,
    ]);
    if (reputation) {
      const displayedTotal = selectedPlayer.reputation?.[pendingCommand.reputationType];
      confirm.setChanges([
        { label: "Displayed total", after: Number.isSafeInteger(displayedTotal) ? signedNumber(displayedTotal) : "Unavailable" },
        { label: "Scoped adjustment", after: signedNumber(numericAmount) },
      ]);
    } else {
      const before = selectedPlayer.experience;
      // Match apply_admin_progression_correction_atomic_v1. The server records the actual result.
      const after = Number.isSafeInteger(before) ? Math.max(0, Math.min(1_000_000_000, before + numericAmount)) : null;
      confirm.setChanges([{
        label: "XP estimate",
        before: Number.isSafeInteger(before) ? before.toLocaleString("en-US") : "Unavailable",
        after: after == null ? "Calculated when applied" : after.toLocaleString("en-US"),
      }]);
    }
    void confirm.open(submit);
  });

  root.append(
    createElement("p", { className: "progression-v2-panel__note", text: "Correct this player’s XP or reputation." }),
    form,
  );
  confirm.element.classList.add("progression-v2-confirm");
  return { element: root, focus: () => heading.focus(), destroy() { confirm.destroy(); } };
}
