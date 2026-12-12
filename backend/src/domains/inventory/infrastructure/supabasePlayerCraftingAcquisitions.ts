import {
  PLAYER_CRAFTING_ACQUISITIONS_LIMIT,
  type PlayerCraftingAcquisition,
  type PlayerInventoryCraftingAcquisitions,
} from "../contracts/playerInventoryCraftingAcquisitions.ts";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const OUTPUT_ID = /:output:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
const JOB_KEY = /^cft_[0-9a-f]{32}$/u;
const TRANSACTION_KEY = /^itx_[0-9a-f]{32}$/u;
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;
const UNAVAILABLE: PlayerInventoryCraftingAcquisitions = { ok: true, coverage: "unavailable", receipts: [] };

const HOLDING_SELECT = [
  "game_session_id,player_id,game_item_id,inventory_account_id,quantity_owned",
  "item:game_items!inventory_holdings_game_item_scope_fk!inner(id,game_session_id,canonical_key)",
  "account:inventory_accounts!inventory_holdings_account_scope_fk!inner(id,game_session_id,account_kind,location_key,party_id," +
    "party:economic_parties!inventory_accounts_party_scope_fk!inner(id,game_session_id,party_kind,player_id))",
].join(",");
const LINE_SELECT = [
  "id,game_session_id,transaction_id,inventory_account_id,game_item_id,quantity_delta::text,reservation_delta::text",
  "credit:inventory_transactions!inventory_transaction_lines_transaction_scope_fk!inner(" +
    "id,game_session_id,public_key,transaction_type,source_domain,source_action,source_id,status,committed_at,idempotency_key,metadata)",
].join(",");

interface ReadResponse {
  readonly data: unknown;
  readonly error: unknown;
}

interface Filter extends PromiseLike<ReadResponse> {
  eq(column: string, value: string | number): Filter;
  gt(column: string, value: number): Filter;
  is(column: string, value: null): Filter;
  in(column: string, values: readonly string[]): Filter;
  order(column: string, options: { readonly ascending: boolean }): Filter;
  limit(count: number): Filter;
}

export interface PlayerCraftingAcquisitionReadClient {
  from(table: "inventory_holdings" | "inventory_transaction_lines" | "crafting_jobs" | "crafting_job_outputs"):
    { select(columns: string): Filter };
}

interface Scope {
  readonly gameId: string;
  readonly playerUuid: string;
  readonly canonicalItemKey: string;
}

export async function readPlayerCraftingAcquisitions(
  client: PlayerCraftingAcquisitionReadClient,
  scope: Scope,
): Promise<PlayerInventoryCraftingAcquisitions> {
  const { gameId, playerUuid, canonicalItemKey } = scope;
  const holdings = readRows(await client.from("inventory_holdings").select(HOLDING_SELECT)
    .eq("game_session_id", gameId).eq("player_id", playerUuid).gt("quantity_owned", 0)
    .eq("item.game_session_id", gameId).eq("item.canonical_key", canonicalItemKey)
    .eq("account.game_session_id", gameId).eq("account.account_kind", "personal").is("account.location_key", null)
    .eq("account.party.game_session_id", gameId).eq("account.party.party_kind", "player")
    .eq("account.party.player_id", playerUuid).limit(2));
  const [holding] = holdings;
  if (holdings.length !== 1 || !validHolding(holding, scope)) return UNAVAILABLE;
  const itemId = holding.game_item_id;
  const accountId = holding.inventory_account_id;

  const lines = readRows(await client.from("inventory_transaction_lines").select(LINE_SELECT)
    .eq("game_session_id", gameId).eq("game_item_id", itemId).eq("inventory_account_id", accountId)
    .gt("quantity_delta", 0).eq("reservation_delta", 0)
    .eq("credit.game_session_id", gameId).eq("credit.transaction_type", "production").eq("credit.status", "committed")
    .eq("credit.source_domain", "crafting").eq("credit.source_action", "output_granted")
    .order("credit(committed_at)", { ascending: false }).order("id", { ascending: false })
    .limit(PLAYER_CRAFTING_ACQUISITIONS_LIMIT + 1));
  if (lines.length > PLAYER_CRAFTING_ACQUISITIONS_LIMIT + 1) return UNAVAILABLE;
  if (lines.length === 0) return { ok: true, coverage: "retained", receipts: [] };

  const proof = [];
  const refs = new Set<string>(), outputIds = new Set<string>();
  for (const line of lines) {
    const credit = record(line.credit);
    const metadata = record(credit.metadata);
    const outputId = typeof credit.idempotency_key === "string" ? OUTPUT_ID.exec(credit.idempotency_key)?.[1] : undefined;
    const quantity = readPositiveQuantity(line.quantity_delta);
    const timestamp = credit.committed_at;
    if (
      line.game_session_id !== gameId || line.game_item_id !== itemId || line.inventory_account_id !== accountId ||
      credit.game_session_id !== gameId || !isUuid(credit.id) || line.transaction_id !== credit.id ||
      !isUuid(credit.source_id) || !outputId || typeof credit.public_key !== "string" || !TRANSACTION_KEY.test(credit.public_key) ||
      refs.has(credit.public_key) || outputIds.has(outputId) ||
      credit.status !== "committed" || credit.transaction_type !== "production" ||
      credit.source_domain !== "crafting" || credit.source_action !== "output_granted" ||
      !/^0(?:\.0+)?$/u.test(String(line.reservation_delta)) || quantity === null ||
      typeof metadata.jobKey !== "string" || !JOB_KEY.test(metadata.jobKey) ||
      metadata.itemKey !== canonicalItemKey || metadata.quantity !== quantity ||
      (metadata.outputKind !== "stackable" && metadata.outputKind !== "equipment") ||
      typeof timestamp !== "string" || !TIMESTAMP.test(timestamp) || !Number.isFinite(Date.parse(timestamp))
    ) return UNAVAILABLE;
    refs.add(credit.public_key);
    outputIds.add(outputId);
    proof.push({
      receiptRef: credit.public_key, jobKey: metadata.jobKey, jobId: credit.source_id,
      outputId, outputKind: metadata.outputKind, quantity, receivedAt: timestamp,
    });
  }

  const jobIds = [...new Set(proof.map(({ jobId }) => jobId))];
  const [jobData, outputData] = await Promise.all([
    client.from("crafting_jobs").select("id,game_session_id,player_id,public_id,status,claimed_at,output_granted_at")
      .eq("game_session_id", gameId).eq("player_id", playerUuid).eq("status", "claimed")
      .in("id", jobIds).limit(jobIds.length + 1),
    client.from("crafting_job_outputs").select(
      "id,job_id,game_item_id,output_kind,granted_quantity,granted_at," +
        "job:crafting_jobs!crafting_job_outputs_job_id_fkey!inner(game_session_id,player_id)",
    )
      .eq("game_item_id", itemId).eq("job.game_session_id", gameId).eq("job.player_id", playerUuid)
      .in("id", [...outputIds]).limit(outputIds.size + 1),
  ]);
  const jobs = readRows(jobData);
  const outputs = readRows(outputData);
  if (jobs.length !== jobIds.length || outputs.length !== outputIds.size) return UNAVAILABLE;
  const jobById = new Map(jobs.map((row) => [row.id, row]));
  const outputById = new Map(outputs.map((row) => [row.id, row]));
  const receipts: PlayerCraftingAcquisition[] = [];
  for (const { receiptRef, jobId, jobKey, outputId, outputKind, quantity, receivedAt } of proof) {
    const job = jobById.get(jobId);
    const output = outputById.get(outputId);
    if (
      !job || job.game_session_id !== gameId || job.player_id !== playerUuid || job.public_id !== jobKey ||
      job.status !== "claimed" || job.claimed_at !== receivedAt || job.output_granted_at !== receivedAt ||
      !output || output.job_id !== jobId || output.game_item_id !== itemId || output.output_kind !== outputKind ||
      output.granted_quantity !== quantity || output.granted_at !== receivedAt
    ) return UNAVAILABLE;
    if (receipts.length < PLAYER_CRAFTING_ACQUISITIONS_LIMIT) receipts.push({ receiptRef, jobKey, quantity, receivedAt });
  }
  return {
    ok: true,
    coverage: proof.length > PLAYER_CRAFTING_ACQUISITIONS_LIMIT ? "bounded" : "retained",
    receipts,
  };
}

function validHolding(
  row: Record<string, unknown>,
  { gameId, playerUuid, canonicalItemKey }: Scope,
): row is Record<string, unknown> & { game_item_id: string; inventory_account_id: string } {
  const item = record(row.item);
  const account = record(row.account);
  const party = record(account.party);
  return row.game_session_id === gameId && row.player_id === playerUuid && readPositiveQuantity(row.quantity_owned) !== null &&
    isUuid(row.game_item_id) && item.id === row.game_item_id && item.game_session_id === gameId &&
    item.canonical_key === canonicalItemKey && isUuid(row.inventory_account_id) && account.id === row.inventory_account_id &&
    account.game_session_id === gameId && account.account_kind === "personal" && account.location_key === null &&
    isUuid(account.party_id) && party.id === account.party_id && party.game_session_id === gameId &&
    party.party_kind === "player" && party.player_id === playerUuid;
}

function readRows({ data, error }: ReadResponse): Record<string, unknown>[] {
  if (error || !Array.isArray(data) || data.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error("Crafting acquisition evidence is unavailable.");
  }
  return data;
}

function readPositiveQuantity(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (!/^\d+(?:\.0+)?$/u.test(String(value))) return null;
  const result = Number(value);
  return Number.isInteger(result) && result > 0 && result <= 2_147_483_647 ? result : null;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
