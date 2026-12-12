import { AdminActionButton } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

export function scannerPanel({ model, scanner, onScan, onCheckScan }) {
  const input = createElement("input", {
    className: "admin-attendance-route__scanner-input",
    attrs: {
      id: "adminAttendanceScannerInput",
      name: "attendanceScan",
      type: "text",
      autocomplete: "off",
      autocapitalize: "none",
      spellcheck: "false",
      placeholder: "Scan RFID / player code",
      disabled: !scanner.accepting || model.lock.locked,
      "aria-describedby": "adminAttendanceScannerStatus",
    },
  });
  const submit = AdminActionButton({
    type: "submit",
    label: "Check In",
    icon: "attendance",
    disabled: !scanner.accepting || model.lock.locked,
    busy: scanner.status === "submitting",
    busyLabel: "Checking…",
  });
  const recovery = scanner.status === "unconfirmed" ? AdminActionButton({
    label: "Check original scan",
    action: "check-original-scan",
    onClick: onCheckScan,
    icon: "refresh",
  }) : null;
  const status = createElement("div", {
    className: "admin-attendance-route__scanner-status",
    dataset: { scannerStatus: scanner.status },
    attrs: { id: "adminAttendanceScannerStatus", role: "status", "aria-live": "polite", tabindex: recovery ? "-1" : null },
    children: [
      createElement("strong", { text: scanner.message }),
      scanner.detail ? createElement("span", { text: scanner.detail }) : null,
      recovery ? createElement("span", {
        text: `Original scanner day ${scanner.originalDay} · ${scanner.originalZone}. Check this scan before scanning another card.`,
      }) : null,
    ],
  });
  const form = createElement("form", {
    className: "admin-attendance-route__scanner-form",
    children: [
      createElement("label", { attrs: { for: input.id }, text: "RFID / scanner input" }),
      createElement("div", { className: "admin-attendance-route__scanner-controls", children: [input, submit.element] }),
    ],
  });
  const workspace = createElement("div", {
    className: "admin-attendance-route__scanner-workspace",
    children: [form, status, recovery?.element],
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (input.disabled || !value) return;
    input.value = "";
    submit.setBusy(true);
    input.disabled = true;
    try {
      await onScan(value);
    } finally {
      if (input.isConnected) input.disabled = !scanner.accepting || model.lock.locked;
      if (submit.element.isConnected) submit.setBusy(false);
    }
  });

  if (recovery || (scanner.accepting && !model.lock.locked)) {
    queueMicrotask(() => {
      const target = recovery ? status : input;
      if (!target.isConnected) return;
      if (recovery) status.focus({ preventScroll: true });
      else input.focus({ preventScroll: true });
      if (document.activeElement !== target) return;
      const { left, top, width, height } = target.getBoundingClientRect();
      const focusedPoint = document.elementFromPoint(left + width / 2, top + height / 2);
      if (!target.contains(focusedPoint) || workspace.getBoundingClientRect().bottom > document.documentElement.clientHeight) {
        workspace.scrollIntoView({ block: "center" });
      }
    });
  }

  return createElement("section", {
    className: "admin-attendance-route__scanner",
    attrs: { "aria-label": "Attendance scanner" },
    children: [
      createElement("div", {
        className: "admin-attendance-route__section-heading",
        children: [
          createElement("div", { children: [
            createElement("h2", { text: "Scanner" }),
            createElement("p", { text: model.lock.locked ? "This attendance day is locked." : "Scan or enter an existing player credential. Enter submits from the keyboard." }),
          ] }),
          createElement("span", {
            className: "admin-attendance-route__date",
            text: `${model.attendanceDate} · ${model.timezone ? `Class time zone ${model.timezone}` : "Class time zone unavailable"}`,
          }),
        ],
      }),
      workspace,
    ],
  });
}
