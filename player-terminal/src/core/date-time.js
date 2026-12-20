const dateTimeOptions = {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};
export function parsePlayerInstant(value) {
  if (typeof value !== "string" || !/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return NaN;
  return Date.parse(value);
}

export function formatPlayerZonedDateTime(value, timeZone) {
  const timestamp = parsePlayerInstant(value);
  if (!Number.isFinite(timestamp)) return "";
  try {
    const formatter = new Intl.DateTimeFormat(undefined, { ...dateTimeOptions, timeZone, second: "2-digit" });
    return `${formatter.format(timestamp)} · ${formatter.resolvedOptions().timeZone}`;
  } catch {
    return "";
  }
}
