import { AdminActionButton } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

export function scannerPanel({ model, scanner, onScan, onCheckScan }) {
  const locked = model?.lock.locked ?? true;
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
      "aria-describedby": "adminAttendanceScannerStatus",
    },
  });
  const submit = AdminActionButton({
    type: "submit",
    label: "Check In",
    icon: "attendance",
    busyLabel: "Checking…",
  });
  const recovery = AdminActionButton({
    label: "Check original scan",
    action: "check-original-scan",
    onClick: onCheckScan,
    icon: "refresh",
  });
  const status = createElement("div", {
    className: "admin-attendance-route__scanner-status",
    attrs: { id: "adminAttendanceScannerStatus", role: "status", "aria-live": "polite" },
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
    children: [form, status, recovery.element],
  });
  let current = null;
  let sending = false;

  function updateControls() {
    input.disabled = sending || !current.accepting || locked;
    submit.setDisabled(input.disabled);
    submit.setBusy(sending || current.status === "submitting");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (input.disabled || !value) return;
    input.value = "";
    sending = true;
    updateControls();
    try {
      await onScan(value);
    } finally {
      sending = false;
      if (input.isConnected) updateControls();
    }
  });

  function scannerHasFocus() {
    const active = document.activeElement;
    return !active || active === document.body || workspace.contains(active);
  }

  function setScanner(next) {
    const initial = current === null;
    const recovering = next.canCheck === true;
    const receiptHasFocus = next.showWithoutRoster === true && !next.accepting
      && (initial ? !model : [recovery.button, status].includes(document.activeElement));
    const focusStatus = receiptHasFocus || (recovering && current?.canCheck !== true);
    const focusInput = next.accepting && !current?.accepting && !locked;
    const moveFocus = (focusStatus || focusInput) && (initial || scannerHasFocus());
    current = next;
    updateControls();
    recovery.element.hidden = !recovering;
    if (recovering || focusStatus) status.setAttribute("tabindex", "-1");
    else status.removeAttribute("tabindex");
    status.dataset.scannerStatus = next.status;
    status.replaceChildren(...[
      createElement("strong", { text: next.message }),
      next.detail ? createElement("span", { text: next.detail }) : null,
      recovering ? createElement("span", {
        text: next.originalDay && next.originalZone
          ? `Original scanner day ${next.originalDay} · ${next.originalZone}. Check this scan before scanning another card.`
          : "Check this scan before scanning another card.",
      }) : null,
      next.storageNote ? createElement("span", { text: next.storageNote }) : null,
    ].filter(Boolean));

    if (moveFocus) {
      queueMicrotask(() => {
        const target = focusStatus ? status : input;
        if (!target.isConnected || current !== next || (!initial && !scannerHasFocus())) return;
        if (focusStatus) status.focus({ preventScroll: true });
        else input.focus({ preventScroll: true });
        if (document.activeElement !== target) return;
        const { left, top, width, height } = target.getBoundingClientRect();
        const focusedPoint = document.elementFromPoint(left + width / 2, top + height / 2);
        if (!target.contains(focusedPoint) || workspace.getBoundingClientRect().bottom > document.documentElement.clientHeight) {
          workspace.scrollIntoView({ block: "center" });
        }
      });
    }
  }

  setScanner(scanner);

  const element = createElement("section", {
    className: "admin-attendance-route__scanner",
    attrs: { "aria-label": "Attendance scanner" },
    children: [
      createElement("div", {
        className: "admin-attendance-route__section-heading",
        children: [
          createElement("div", { children: [
            createElement("h2", { text: "Scanner" }),
            createElement("p", {
              text: model ? (locked ? "This attendance day is locked."
                : "Scan or enter an existing player credential. Enter submits from the keyboard.")
                : "New scans require the attendance roster.",
            }),
          ] }),
          model ? createElement("span", {
            className: "admin-attendance-route__date",
            text: `${model.attendanceDate} · ${model.timezone ? `Class time zone ${model.timezone}` : "Class time zone unavailable"}`,
          }) : null,
        ],
      }),
      workspace,
    ],
  });
  return { element, setScanner };
}
