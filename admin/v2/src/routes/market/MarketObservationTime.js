const RECORDED_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;

export function recordedInstant(value) {
  const match = typeof value === "string" && RECORDED_INSTANT.exec(value);
  if (!match) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  const seconds = new Date(milliseconds).toISOString().slice(0, 19);
  return { milliseconds, utc: seconds + (match[1] || "") + "Z" };
}

export function formatUtc(instant) {
  return instant.utc.replace("T", " ").replace(/Z$/u, "") + " UTC";
}
