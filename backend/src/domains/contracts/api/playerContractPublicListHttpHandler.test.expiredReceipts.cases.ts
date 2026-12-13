import type {
  ContractRepository,
  GameSessionContractRecord,
  ListGameSessionContractsInput,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";
import { handlePlayerContractPublicListRequest } from "./playerContractPublicListHttpHandler.ts";
import {
  assert,
  assertEquals,
  CONTRACT_ID,
  contractRecord,
  dependencies,
  GAME_ID,
  PLAYER_ID,
  request,
} from "./playerContractPublicListHttpHandler.test.fixtures.ts";

const EXPIRY = "2026-07-19T09:00:00.000137+09:00";
const BEFORE = "2026-07-19T00:00:00.000136Z";
const AFTER = "2026-07-19T00:00:00.000138Z";
const SUBMITTED = "2026-07-18T23:58:02.352119+00:00";
const COMPLETED = "2026-07-18T23:59:10.812207+00:00";
const OTHER_GAME = "00000000-0000-4000-8000-000000000003";
const OTHER_PLAYER = "00000000-0000-4000-8000-000000000023";
const PRIVATE_REFERENCE = "3d5461ca-3e62-433f-a688-c71f51b9a781";

Deno.test("Player list switches own saved written response to a separate receipt at the exact expiry instant", async () => {
  const contract = assignment({ completionMode: "attendance_scan" });
  const progress = writtenProgress(contract);
  const fixture = repository([contract], [progress]);
  const live = await read(BEFORE, fixture.repository);
  assertEquals(live.contracts[0].contractKey, contract.contractKey);
  assertEquals(live.progress[0].evidencePayload, progress.evidencePayload);
  assertEquals(live.expiredWrittenReceipts, { availability: "available", receipts: [] });
  assertEquals(fixture.reads.filter((input) => input.contractIds), []);

  const expected = {
    availability: "available",
    receipts: [{
      contractKey: contract.contractKey,
      title: contract.title,
      status: "completed",
      expiresAt: EXPIRY,
      submittedAt: SUBMITTED,
      completedAt: COMPLETED,
      rewardIssuedAt: null,
      updatedAt: progress.updatedAt,
      evidencePayload: progress.evidencePayload,
      resultPayload: { feedback: "Read both sets of observations.\nAccepted as recorded." },
    }],
  };
  for (const now of [EXPIRY, AFTER]) {
    const archived = await read(now, fixture.repository);
    assertEquals(archived.contracts, []);
    assertEquals(archived.progress, []);
    assertEquals(archived.expiredWrittenReceipts, expected);
  }
  assertEquals(fixture.reads.filter((input) => input.contractIds), [1, 2].map(() => ({
    gameSessionId: GAME_ID,
    contractIds: [contract.id],
    statuses: ["active", "scheduled"],
  })));
});

Deno.test("Player expired written receipts enforce current visibility, class, player and original written evidence", async () => {
  const allowed = assignment({
    title: `Field notes ${PRIVATE_REFERENCE}`,
    visibility: "targeted",
    targetingPayload: { playerIds: [PLAYER_ID] },
  });
  const withheld = [
    assignment({ id: id(2), visibility: "hidden" }),
    assignment({ id: id(3), visibility: "targeted", targetingPayload: { playerIds: [OTHER_PLAYER] } }),
    assignment({ id: id(4), gameSessionId: OTHER_GAME }),
    assignment({ id: id(5), status: "archived" }),
    assignment({ id: id(6) }),
    assignment({ id: id(7) }),
    assignment({ id: id(8) }),
    assignment({ id: id(9) }),
    assignment({ id: id(10), contractKey: `contract-${PRIVATE_REFERENCE}` }),
    assignment({ id: id(11) }),
    assignment({ id: id(12) }),
    assignment({ id: id(13), publishedAt: "2026-07-19T00:00:00.000138Z" }),
  ];
  const progress = [
    writtenProgress(allowed, {
      evidencePayload: {
        note: `Your original response.\nPrivate ${PRIVATE_REFERENCE}.`,
        submissionUrl: `https://example.test/records/${PRIVATE_REFERENCE}`,
        hiddenReference: PRIVATE_REFERENCE,
      },
      resultPayload: { feedback: `Feedback for ${PRIVATE_REFERENCE}.`, privateId: PRIVATE_REFERENCE },
    }),
    ...withheld.slice(0, 4).map((entry) => writtenProgress(entry)),
    writtenProgress(withheld[4], { playerId: OTHER_PLAYER }),
    writtenProgress(withheld[5], { gameSessionId: OTHER_GAME }),
    writtenProgress(withheld[6], { status: "submitted" }),
    writtenProgress(withheld[7], { evidencePayload: { note: "Choice", answers: [] } }),
    writtenProgress(withheld[8]),
    writtenProgress(withheld[9], { submittedAt: EXPIRY, completedAt: EXPIRY }),
    writtenProgress(withheld[10], { completedAt: null }),
    writtenProgress(withheld[11]),
  ];
  const fixture = repository([allowed, ...withheld], progress);
  const body = await read(EXPIRY, fixture.repository);
  const receipts = body.expiredWrittenReceipts.receipts;
  assertEquals(receipts.length, 1);
  assertEquals(receipts[0].contractKey, allowed.contractKey);
  assertEquals(receipts[0].title, "Field notes [reference omitted]");
  assertEquals(receipts[0].evidencePayload, { note: "Your original response.\nPrivate [reference omitted]." });
  assertEquals(receipts[0].resultPayload, { feedback: "Feedback for [reference omitted]." });
  assert(!JSON.stringify(body).includes(PRIVATE_REFERENCE), "A private reference was exposed");
  const ids = fixture.reads.find((input) => input.contractIds)?.contractIds ?? [];
  for (const excluded of [6, 7, 8, 9, 12]) {
    assert(!ids.includes(id(excluded)), "Foreign or nonwritten progress reached the bounded lookup");
  }
});

Deno.test("Player expired written receipt coverage distinguishes bounded lookup and independent failure", async () => {
  const contracts = Array.from({ length: 101 }, (_, index) => assignment({
    id: id(index + 201),
    contractKey: `written-${index}`,
  }));
  const entries = contracts.map((entry, index) => writtenProgress(entry, {
    completedAt: `2026-07-18T23:59:10.${String(index).padStart(6, "0")}Z`,
  }));
  const capped = repository(contracts, entries);
  const history = (await read(AFTER, capped.repository)).expiredWrittenReceipts;
  assertEquals(capped.reads.find((input) => input.contractIds)?.contractIds?.length, 100);
  assertEquals(history.moreAvailable, true);
  assertEquals(history.receipts.length, 25);
  assertEquals(history.receipts[0].contractKey, "written-100");
  assertEquals(history.receipts.at(-1).contractKey, "written-76");

  const partial = repository(contracts.map((entry) => ({ ...entry, visibility: "hidden" })), entries);
  assertEquals((await read(AFTER, partial.repository)).expiredWrittenReceipts, {
    availability: "available", receipts: [], moreAvailable: true,
  });

  const live = assignment({ id: id(602), contractKey: "current-written", expiresAt: null });
  const failed = repository([live, contracts[0]], [entries[0]], true);
  const response = await read(AFTER, failed.repository);
  assertEquals(response.contracts.map((entry: { contractKey: string }) => entry.contractKey), [live.contractKey]);
  assertEquals(response.expiredWrittenReceipts, { availability: "unavailable", receipts: [] });
  assert(!JSON.stringify(response).includes("private database error"), "A private source error was exposed");
});

function assignment(overrides: Partial<GameSessionContractRecord> = {}): GameSessionContractRecord {
  return { ...contractRecord(), expiresAt: EXPIRY, ...overrides };
}

function writtenProgress(
  contract: GameSessionContractRecord,
  overrides: Partial<PlayerContractProgressRecord> = {},
): PlayerContractProgressRecord {
  return {
    id: id(501),
    gameSessionId: GAME_ID,
    contractId: contract.id,
    playerId: PLAYER_ID,
    status: "completed",
    evidencePayload: { note: "첫 관찰 기록입니다.\nSecond observation included.", submissionUrl: "https://example.test/observations" },
    resultPayload: { feedback: "Read both sets of observations.\nAccepted as recorded.", privateRecordId: PRIVATE_REFERENCE },
    submittedAt: SUBMITTED,
    completedAt: COMPLETED,
    rewardIssuedAt: null,
    createdAt: SUBMITTED,
    updatedAt: COMPLETED,
    ...overrides,
  };
}

function repository(
  contracts: readonly GameSessionContractRecord[],
  progress: readonly PlayerContractProgressRecord[],
  failReceipts = false,
) {
  const reads: ListGameSessionContractsInput[] = [];
  return {
    reads,
    repository: {
      listPlayerAvailableContracts: async () => contracts,
      listPlayerContractProgress: async () => progress,
      listGameSessionContracts: async (input: ListGameSessionContractsInput) => {
        reads.push(input);
        if (!input.contractIds) return [];
        if (failReceipts) throw new Error("private database error");
        return contracts.filter((entry) => input.contractIds?.includes(entry.id));
      },
    } as unknown as ContractRepository,
  };
}

async function read(now: string, repository: ContractRepository) {
  const response = await handlePlayerContractPublicListRequest(request(), { ...dependencies(repository), now: () => now });
  assertEquals(response.status, 200);
  return await response.json();
}

function id(number: number): string {
  return CONTRACT_ID.slice(0, -4) + String(number).padStart(4, "0");
}
