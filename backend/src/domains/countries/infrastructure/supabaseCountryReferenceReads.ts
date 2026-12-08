type Row = Record<string, unknown>;
interface Response<T> {
  readonly data: T | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
}
interface ReferenceFilter extends PromiseLike<Response<readonly Row[]>> {
  eq(column: string, value: unknown): ReferenceFilter;
  limit(count: number): ReferenceFilter;
  maybeSingle(): PromiseLike<Response<Row>>;
}
interface CountryReferenceClient {
  from(table: "country_profiles"): { select(columns: string): ReferenceFilter };
}

export const COUNTRY_PROFILE_SELECT = [
  "id",
  "country_code",
  "country_name",
  "capital_name",
  "currency_code",
  "status",
  "metadata",
].join(",");

// Country profiles are shared references. The game snapshot is read separately
// for country detail and is never inferred from the existence of a profile.
export function readVisibleCountryReference(
  client: CountryReferenceClient,
  countryCode: string,
): PromiseLike<Response<Row>> {
  return client.from("country_profiles")
    .select(COUNTRY_PROFILE_SELECT)
    .eq("status", "active")
    .eq("country_code", countryCode)
    .limit(1)
    .maybeSingle();
}
