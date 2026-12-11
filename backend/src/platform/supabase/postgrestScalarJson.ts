/** Read the JSON cell from PostgREST's CSV representation of a scalar RPC result. */
export function parsePostgrestScalarJson(csv: unknown): {
  readonly value: unknown;
  decimalText(row: Record<string, unknown>, key: string): string | undefined;
} {
  if (typeof csv !== "string") {
    throw new Error("Expected a scalar CSV response.");
  }
  const match = /^pgrst_scalar\r?\n(?:"((?:[^"]|"")*)"|null)?(?:\r?\n)?$/u
    .exec(csv);
  if (!match || match[0] !== csv) {
    throw new Error("Invalid scalar CSV response.");
  }

  const numberSources = new WeakMap<object, Map<string, string>>();
  const json = match[1]?.replaceAll('""', '"') ?? "null";
  const value: unknown = JSON.parse(
    json,
    function (
      this: Record<string, unknown>,
      key: string,
      value: unknown,
      context?: { readonly source?: string },
    ) {
      if (typeof value === "number" && typeof context?.source === "string") {
        let fields = numberSources.get(this);
        if (!fields) {
          fields = new Map();
          numberSources.set(this, fields);
        }
        fields.set(key, context.source);
      }
      return value;
    },
  );
  return {
    value,
    decimalText(row, key) {
      const field = row[key];
      return typeof field === "string"
        ? field
        : numberSources.get(row)?.get(key);
    },
  };
}
