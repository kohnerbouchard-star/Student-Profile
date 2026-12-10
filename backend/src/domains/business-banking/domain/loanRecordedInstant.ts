// Normalize whole seconds with Date; preserve PostgreSQL's microseconds outside Date.
export function normalizeLoanRecordedInstant(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match =
    /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/u
      .exec(value);
  if (!match) return null;
  const time = Date.parse(`${match[1]}${match[3]}`);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString().replace(
    "000Z",
    `${(match[2] ?? "").padEnd(6, "0")}Z`,
  );
}
