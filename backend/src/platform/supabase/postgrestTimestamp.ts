/**
 * Retain PostgreSQL's sub-millisecond digits alongside a previously normalized
 * UTC millisecond value. The caller supplies the normalized value for the
 * same validated timestamp.
 */
export function postgrestTimestampMicros(
  value: unknown,
  utcMilliseconds: string,
): string | undefined {
  const match = typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,3}(\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u
      .exec(value);
  return match
    ? `${utcMilliseconds.slice(0, -1)}${(match[1] ?? "").padEnd(3, "0")}Z`
    : undefined;
}
