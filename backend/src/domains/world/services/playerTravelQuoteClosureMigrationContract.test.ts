export {};

declare const Deno: {
  test(name: string, run: () => Promise<void>): void;
  readTextFile(path: URL): Promise<string>;
};

const MIGRATIONS = new URL("../../../../supabase/migrations/", import.meta.url);
const CHECKOUT = new URL("20260727102000_fix_player_travel_checking_account_v1.sql", MIGRATIONS);
const CLOSURE = new URL("20261212085853_close_expired_player_travel_quote_v1.sql", MIGRATIONS);

Deno.test("Travel quote closure uses checkout's scoped lock order before reading the database clock", async () => {
  const [checkout, closure] = await Promise.all([Deno.readTextFile(CHECKOUT), Deno.readTextFile(CLOSURE)]);
  const player = "where player_row.game_session_id = p_game_session_id\n" +
    "    and player_row.id = p_player_id\n" +
    "    and player_row.status = 'active'\n" +
    "    and game_row.status = 'active'\n" +
    "  for update of player_row;";
  const quote = "where quote_row.game_session_id = p_game_session_id\n" +
    "    and quote_row.player_id = p_player_id\n" +
    "    and quote_row.public_id = p_quote_public_id\n" +
    "  for update;";
  ordered(checkout, player, quote);
  ordered(closure, player, quote, "v_quote.expires_at > clock_timestamp()", "set status = 'expired'");
});

Deno.test("Travel quote closure classifies only exact retained journeys and can write only quote expiry", async () => {
  const closure = await Deno.readTextFile(CLOSURE);
  ordered(closure,
    "where journey_row.quote_id = v_quote.id",
    "limit 2",
    "v_quote.status = 'consumed' and v_journey_count = 1 and v_matching_journey_count = 1",
    "return 'committed';",
    "v_journey_count <> 0 or v_quote.status = 'consumed'",
    "return 'unresolved';",
    "update public.player_travel_quotes as quote_row",
    "set status = 'expired'");
  const writes = [...closure.matchAll(/^\s*(?:insert into|update|delete from)\s+(public\.\w+)/gim)].map((match) => match[1]);
  if (writes.join() !== "public.player_travel_quotes") throw new Error(`Unexpected writes: ${writes.join()}`);
  ordered(closure, "security invoker", "revoke all on function public.close_expired_player_travel_quote_v1",
    "from public, anon, authenticated;", "grant execute on function public.close_expired_player_travel_quote_v1",
    "to service_role;");
});

function ordered(source: string, ...fragments: string[]): void {
  let after = 0;
  for (const fragment of fragments) {
    const position = source.indexOf(fragment, after);
    if (position < 0) throw new Error(`Missing or out-of-order fragment: ${fragment}`);
    after = position + fragment.length;
  }
}
