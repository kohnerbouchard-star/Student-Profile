import { usesPlayerCountryCashReward } from "./contractHttpContracts.ts";
import {
  toPublicPlayerContractListItemDto,
  toPublicPlayerContractProgressDto,
} from "./playerContractPublicListContracts.ts";
import type {
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "./contractRepositoryContracts.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const CONTRACT_ID = "00000000-0000-4000-8000-000000000101";
const GAME_ID = "00000000-0000-4000-8000-000000000001";
const PLAYER_ID = "00000000-0000-4000-8000-000000000021";
const PROGRESS_ID = "00000000-0000-4000-8000-000000000201";
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000301";
const STAFF_ID = "00000000-0000-4000-8000-000000000401";
const NOW = "2026-07-18T12:00:00.000Z";

Deno.test("cash alias projection describes only a valid implicit country currency rule", () => {
  assertEquals(usesPlayerCountryCashReward({ cash: { amount: 5.25, currencyCode: "ECO" } }), true);
  assertEquals(usesPlayerCountryCashReward({ cash: { amount: "12", currencyMode: "  " } }), true);
  for (const reward of [
    { cash: null }, { cash: { amount: 0 } }, { cash: { amount: -5 } }, { cash: { amount: "5.251" } },
    { cash: { amount: 5, currencyMode: "global" } }, { cash: { amount: 5, currencyMode: 1 } },
    { cash: { amount: 5 }, checking: null }, { checking: { amount: 5 } }, { cashAmount: 5 },
  ]) assertEquals(usesPlayerCountryCashReward(reward), false);
});

Deno.test("public Player Contract DTOs expose stable public keys and remove UUID-bearing fields", () => {
  const forgedItemKey = `itm_${"f".repeat(32)}`;
  const spoofedRequirement = { itemKey: forgedItemKey, quantity: 1 };
  const contract: GameSessionContractRecord = {
    id: CONTRACT_ID,
    gameSessionId: GAME_ID,
    contractTemplateId: TEMPLATE_ID,
    contractKey: "intro.trade-1",
    sourceType: "staff",
    sourceId: STAFF_ID,
    createdByStaffId: STAFF_ID,
    title: "Introductory trade mission",
    description: "Review the current trade environment.",
    instructions: "Submit a short response.",
    category: "Trade",
    status: "active",
    visibility: "targeted",
    targetingPayload: {
      playerIds: [PLAYER_ID],
      countryCodes: ["ELD"],
      rosterLabels: ["A-1"],
    },
    requirementsPayload: {
      manualText: "Include two references.",
      items: [{
        label: "Attach evidence",
        requirementId: CONTRACT_ID,
        itemReferences: [spoofedRequirement],
      }],
      itemRequirements: [spoofedRequirement],
      manual_item_requirements: [spoofedRequirement],
      detail: {
        material: "paper",
        manualItemRequirements: [spoofedRequirement],
        item_requirement_coverage: "available",
      },
      answerKey: "private-answer",
    },
    rewardPayload: {
      cashAmount: 50,
      currencyCode: "ECO",
      items: [{ itemId: TEMPLATE_ID, name: "Trade permit", quantity: 1 }],
    },
    completionMode: "manual_review",
    publishedAt: NOW,
    deadlineAt: "2026-07-20T12:00:00.000Z",
    expiresAt: "2026-07-21T12:00:00.000Z",
    metadata: {
      issuer: "Trade Ministry",
      summary: "Introductory mission",
      createdByStaffId: STAFF_ID,
    },
    createdAt: NOW,
    updatedAt: NOW,
  };
  const progress: PlayerContractProgressRecord = {
    id: PROGRESS_ID,
    gameSessionId: GAME_ID,
    contractId: CONTRACT_ID,
    playerId: PLAYER_ID,
    status: "submitted",
    evidencePayload: {
      submissionUrl: "https://example.test/evidence",
      note: "Completed work.",
      playerId: PLAYER_ID,
    },
    resultPayload: {
      feedback: "Add one comparison.",
      progressId: PROGRESS_ID,
      correctAnswer: "private-answer",
    },
    submittedAt: NOW,
    completedAt: null,
    rewardIssuedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const approved = {
    relationship: "listed_requirement",
    canonicalItemKey: "workshop-material",
    itemName: "Workshop material",
    quantity: 3,
    availability: "active",
  } as const;
  const item = toPublicPlayerContractListItemDto(contract, undefined, [
    approved,
  ], "available");
  const publicProgress = toPublicPlayerContractProgressDto(
    progress,
    contract.contractKey,
  );
  const serialized = JSON.stringify({ item, publicProgress });

  assertEquals(item.contractKey, "intro.trade-1");
  assertEquals(item.targetingPayload, {
    countryCodes: ["ELD"],
    rosterLabels: ["A-1"],
  });
  assertEquals(item.requirementsPayload, {
    manualText: "Include two references.",
    items: [{ label: "Attach evidence" }],
    detail: { material: "paper" },
  });
  assertEquals(item.itemReferences, [approved]);
  assertEquals(item.itemRequirementCoverage, "available");
  assertEquals(item.metadata, {
    issuer: "Trade Ministry",
    summary: "Introductory mission",
  });
  assertEquals(publicProgress.contractKey, "intro.trade-1");
  assertEquals(publicProgress.evidencePayload, {
    submissionUrl: "https://example.test/evidence",
    note: "Completed work.",
  });
  assertEquals(publicProgress.resultPayload, {
    feedback: "Add one comparison.",
  });

  for (
    const privateValue of [
      CONTRACT_ID,
      GAME_ID,
      PLAYER_ID,
      PROGRESS_ID,
      TEMPLATE_ID,
      STAFF_ID,
      "private-answer",
      forgedItemKey,
    ]
  ) {
    assert(
      !serialized.includes(privateValue),
      `Public Player Contract DTOs must not expose ${privateValue}.`,
    );
  }
});

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown): void {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(`Expected ${expectedJson}, received ${actualJson}.`);
  }
}
