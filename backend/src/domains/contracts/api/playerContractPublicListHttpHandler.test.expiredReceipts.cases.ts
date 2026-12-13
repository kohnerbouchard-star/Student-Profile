import type {
  ContractRepository,
  GameSessionContractRecord,
  ListCompletedPlayerContractProgressInput,
  ListGameSessionContractsInput,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";
import { contractInstant } from "../services/playerContractAvailabilityService.ts";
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
  SESSION_ID,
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
  assertEquals(live.expiredWrittenReceipts, { availability: "available", receipts: [], nextCursor: null });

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
    nextCursor: null,
  };
  for (const now of [EXPIRY, AFTER]) {
    const archived = await read(now, fixture.repository);
    assertEquals(archived.contracts, []);
    assertEquals(archived.progress, []);
    assertEquals(archived.expiredWrittenReceipts, expected);
  }
  assertEquals(fixture.reads.filter((input) => input.contractIds), [1, 2, 3].map(() => ({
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
  assert(typeof history.nextCursor === "string", "A capped history needs an older-page cursor");
  assertEquals(history.receipts.length, 25);
  assertEquals(history.receipts[0].contractKey, "written-100");
  assertEquals(history.receipts.at(-1).contractKey, "written-76");

  const partial = repository(contracts.map((entry) => ({ ...entry, visibility: "hidden" })), entries);
  const partialPage = (await read(AFTER, partial.repository)).expiredWrittenReceipts;
  assertEquals(partialPage.availability, "available");
  assertEquals(partialPage.receipts, []);
  assertEquals(partialPage.moreAvailable, true);
  assert(typeof partialPage.nextCursor === "string", "Unscanned rows need an older-page cursor");

  const live = assignment({ id: id(602), contractKey: "current-written", expiresAt: null });
  const failed = repository([live, contracts[0]], [entries[0]], true);
  const response = await read(AFTER, failed.repository);
  assertEquals(response.contracts.map((entry: { contractKey: string }) => entry.contractKey), [live.contractKey]);
  assertEquals(response.expiredWrittenReceipts, { availability: "unavailable", receipts: [], nextCursor: null });
  assert(!JSON.stringify(response).includes("private database error"), "A private source error was exposed");
});

Deno.test("Player receipt continuation walks sparse windows and identical microsecond times without gaps", async () => {
  const rows = Array.from({ length: 131 }, (_, index) => assignment({
    id: id(index + 301),
    contractKey: `written-${index}`,
    visibility: index >= 30 ? "hidden" : "public",
  }));
  const records = rows.map((entry, index) => writtenProgress(entry, {
    completedAt: `2026-07-18T23:59:10.${index >= 30 ? "000223" : "000222"}Z`,
  }));
  const fixture = repository(rows, records);
  const first = await read(AFTER, fixture.repository);
  assertEquals(first.expiredWrittenReceipts.receipts, []);
  assertEquals(first.expiredWrittenReceipts.moreAvailable, true);
  let next = first.expiredWrittenReceipts.nextCursor;
  const collected = [];
  const lengths = [];
  while (next) {
    const continued = await read("2026-07-20T01:00:00.000038Z", fixture.repository, next);
    assertEquals(Object.keys(continued), ["ok", "expiredWrittenReceipts"]);
    const history = continued.expiredWrittenReceipts;
    assertEquals(history.availability, "available");
    lengths.push(history.receipts.length);
    collected.push(...history.receipts.map((item: { contractKey: string }) => item.contractKey));
    assert(history.nextCursor !== next, "The cursor did not advance");
    next = history.nextCursor;
  }
  assertEquals(lengths, [25, 5]);
  assertEquals(collected, Array.from({ length: 30 }, (_, index) => `written-${29 - index}`));
  assertEquals(fixture.ordinaryProgressReads, 1);
  assertEquals(fixture.completedReads.map(({ asOf, limit }) => ({ asOf, limit })), Array.from({ length: 3 }, () => ({
    asOf: AFTER, limit: 101,
  })));
  assertEquals(fixture.completedReads[2].after, { completedAt: "2026-07-18T23:59:10.000222Z", progressId: progressId(rows[5]) });
});

Deno.test("Player receipt continuation rejects forged scope, changed session and tampered cursors before querying", async () => {
  const contracts = Array.from({ length: 26 }, (_, index) => assignment({
    id: id(701 + index), contractKey: `owned-${index}`,
  }));
  const fixture = repository(contracts, contracts.map((contract) => writtenProgress(contract)));
  const cursor = (await read(AFTER, fixture.repository)).expiredWrittenReceipts.nextCursor;
  assert(/^pcr_[A-Za-z0-9_-]{150,230}$/u.test(cursor), "Expected an opaque valid cursor");
  const accepted = dependencies(fixture.repository);
  const session = await accepted.resolvePlayerSession();
  assert(session.ok, "Expected admitted synthetic session");
  const alteredCursor = `${cursor.slice(0, 9)}${cursor[9] === "A" ? "B" : "A"}${cursor.slice(10)}`;
  const single = (value: string) => new URLSearchParams({ receiptCursor: value }).toString();
  for (const input of [
    { query: single(alteredCursor) },
    { query: single("pcr_" + "a".repeat(231)) },
    { query: single(cursor), session: { ...session.session, id: id(751) } },
    { query: single(cursor), session: { ...session.session, game_session_id: OTHER_GAME } },
    { query: single(cursor), player: { ...session.player, id: OTHER_PLAYER } },
  ]) {
    const response = await handlePlayerContractPublicListRequest(request({ query: input.query }), {
      ...accepted,
      resolvePlayerSession: async () => ({
        ...session, session: input.session ?? session.session, player: input.player ?? session.player,
      }),
    });
    assertEquals(response.status, 400);
    assertEquals((await response.json()).error.code, "invalid_player_contract_receipt_cursor");
  }
  const extraQuery = await handlePlayerContractPublicListRequest(request({ query: `${single(cursor)}&playerId=${PLAYER_ID}` }), accepted);
  assertEquals(extraQuery.status, 400);
  assertEquals((await extraQuery.json()).error.code, "invalid_player_contract_list_request");
  assertEquals(fixture.completedReads.length, 1);
  assertEquals(session.session.id, SESSION_ID);
});

Deno.test("Player typed multiple-choice receipt preserves the exact captured wording, optional context and feedback", async () => {
  const options = {
    choiceQuestions: [{ questionKey: "signal", prompt: "What did both observers record?",
      options: [{ optionKey: "repeated", label: "The readings were repeated. 반복했습니다." },
        { optionKey: "once", label: "They measured it once." }] }],
  };
  const quiz = assignment({ sourceType: "teacher", contractKey: "observation-choice", metadata: options });
  const captured = { answers: [{ questionKey: "signal", optionKey: "repeated",
    prompt: "What did you observe during the archived workshop?", answer: "We repeated the original measurements. 반복했습니다." }] };
  const unknown = assignment({ id: id(822), sourceType: "teacher", contractKey: "old-generic-choice" });
  const malformed = assignment({ id: id(823), sourceType: "teacher", contractKey: "mismatched-choice", metadata: options });
  const fixture = repository([quiz, unknown, malformed], [
    writtenProgress(quiz, { evidencePayload: captured }),
    writtenProgress(unknown, { evidencePayload: captured }),
    writtenProgress(malformed, { evidencePayload: { note: "Cannot invent this wording",
      answers: [{ questionKey: "signal", optionKey: "repeated" }] } }),
  ]);
  const body = await read(AFTER, fixture.repository);
  assertEquals(body.expiredWrittenReceipts.receipts.length, 1);
  assertEquals(body.expiredWrittenReceipts.receipts[0].contractKey, quiz.contractKey);
  assertEquals(body.expiredWrittenReceipts.receipts[0].evidencePayload, captured);
  assertEquals(body.expiredWrittenReceipts.receipts[0].resultPayload, { feedback: "Read both sets of observations.\nAccepted as recorded." });
});

function assignment(overrides: Partial<GameSessionContractRecord> = {}): GameSessionContractRecord {
  return { ...contractRecord(), expiresAt: EXPIRY, ...overrides };
}

function writtenProgress(
  contract: GameSessionContractRecord,
  overrides: Partial<PlayerContractProgressRecord> = {},
): PlayerContractProgressRecord {
  return {
    id: progressId(contract),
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
  const completedReads: ListCompletedPlayerContractProgressInput[] = [];
  let ordinaryProgressReads = 0;
  return {
    reads,
    completedReads,
    get ordinaryProgressReads() { return ordinaryProgressReads; },
    repository: {
      listPlayerAvailableContracts: async () => contracts,
      listPlayerContractProgress: async () => { ordinaryProgressReads++; return progress; },
      listCompletedPlayerContractProgress: async (input: ListCompletedPlayerContractProgressInput) => {
        completedReads.push(input);
        return progress.filter((entry) => {
          const completed = contractInstant(entry.completedAt);
          if (!completed || completed > input.asOf || entry.gameSessionId !== input.gameSessionId ||
            entry.playerId !== input.playerId || entry.status !== "completed" || entry.submittedAt === null) return false;
          const after = input.after;
          return !after || completed < after.completedAt || (completed === after.completedAt && entry.id < after.progressId);
        }).sort((left, right) =>
          contractInstant(right.completedAt)!.localeCompare(contractInstant(left.completedAt)!) || right.id.localeCompare(left.id)
        ).slice(0, input.limit);
      },
      listGameSessionContracts: async (input: ListGameSessionContractsInput) => {
        reads.push(input);
        if (!input.contractIds) return [];
        if (failReceipts) throw new Error("private database error");
        return contracts.filter((entry) => input.contractIds?.includes(entry.id));
      },
    } as unknown as ContractRepository,
  };
}

async function read(now: string, repository: ContractRepository, cursor?: string) {
  const query = cursor ? new URLSearchParams({ receiptCursor: cursor }).toString() : undefined;
  const response = await handlePlayerContractPublicListRequest(request({ query }), { ...dependencies(repository), now: () => now });
  assertEquals(response.status, 200);
  return await response.json();
}

function progressId(contract: GameSessionContractRecord): string {
  return `10000000${contract.id.slice(8)}`;
}

function id(number: number): string {
  return CONTRACT_ID.slice(0, -4) + String(number).padStart(4, "0");
}
