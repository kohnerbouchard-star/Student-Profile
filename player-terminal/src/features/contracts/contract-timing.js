import { formatPlayerUtcDateTime } from "../../core/date-time.js";
export { parsePlayerInstant as contractInstant } from "../../core/date-time.js";

export function formatContractInstant(value, fallback = "") {
  return formatPlayerUtcDateTime(value, { fallback });
}

export function readContractTiming(contract, progress) {
  return {
    due: formatContractInstant(contract.deadlineAt),
    expiry: formatContractInstant(contract.expiresAt),
    completion: formatContractInstant(progress?.completedAt),
  };
}

export function contractScheduleLabel(contract) {
  if (contract.due) return `Due ${contract.due}`;
  if (contract.expiry) return `Expires ${contract.expiry}`;
  return "No deadline";
}
