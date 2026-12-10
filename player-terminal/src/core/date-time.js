const utcOptions = {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};
const utcMinuteFormatter = new Intl.DateTimeFormat(undefined, utcOptions);
const utcSecondFormatter = new Intl.DateTimeFormat(undefined, { ...utcOptions, second: "2-digit" });

export function parsePlayerInstant(value) {
  if (typeof value !== "string" || !/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return NaN;
  return Date.parse(value);
}

export function formatPlayerUtcDateTime(value, { fallback = "", seconds = false } = {}) {
  const timestamp = parsePlayerInstant(value);
  if (!Number.isFinite(timestamp)) return fallback;
  const formatter = seconds ? utcSecondFormatter : utcMinuteFormatter;
  return `${formatter.format(timestamp)} UTC`;
}
