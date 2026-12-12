import {
  PLAYER_CRAFTING_ACQUISITIONS_LIMIT,
  type PlayerCraftingAcquisition,
  type PlayerInventoryCraftingAcquisitions,
} from "../contracts/playerInventoryCraftingAcquisitions.ts";

import {
  isUuid,
  type InventoryAcquisitionReadClient,
  type InventoryAcquisitionScope,
  LINE_SELECT,
  readOwnedAcquisitionHolding,
  readPositiveQuantity,
  readRows,
  record,
  TIMESTAMP,
  TRANSACTION_KEY,
} from "./supabasePlayerInventoryAcquisitionScope.ts";

const OUTPUT_ID = /:output:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
const JOB_KEY = /^cft_[0-9a-f]{32}$/u;
const UNAVAILABLE: PlayerInventoryCraftingAcquisitions = { ok: true, coverage: "unavailable", receipts: [] };

export type PlayerCraftingAcquisitionReadClient = InventoryAcquisitionReadClient<"crafting_jobs" | "crafting_job_outputs">;

export async function readPlayerCraftingAcquisitions(
  client: PlayerCraftingAcquisitionReadClient,
  scope: InventoryAcquisitionScope,
): Promise<PlayerInventoryCraftingAcquisitions> {
  const { gameId, playerUuid, canonicalItemKey } = scope;
  const holding = await readOwnedAcquisitionHolding(client, scope);
  if (!holding) return UNAVAILABLE;
  const { game_item_id: itemId, inventory_account_id: accountId } = holding;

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
