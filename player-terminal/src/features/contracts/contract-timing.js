const utcFormatter = new Intl.DateTimeFormat(undefined, {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function contractInstant(value) {
  if (typeof value !== "string" || !/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return NaN;
  return Date.parse(value);
}

export function formatContractInstant(value, fallback = "") {
  const timestamp = contractInstant(value);
  return Number.isFinite(timestamp) ? `${utcFormatter.format(timestamp)} UTC` : fallback;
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
