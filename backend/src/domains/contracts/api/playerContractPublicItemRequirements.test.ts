import { handlePlayerContractPublicListRequest } from "./playerContractPublicListHttpHandler.ts";
import type { ContractRepository } from "../contracts/contractRepositoryContracts.ts";
import {
  assert,
  assertEquals,
  contractRecord,
  dependencies,
  GAME_ID,
  NOW,
  request,
} from "./playerContractPublicListHttpHandler.test.fixtures.ts";

Deno.test("Player Contract requirements follow only visible same-class declarations and preserve unavailable quantities", async () => {
  const foreignGame = "00000000-0000-4000-8000-000000000002";
  const activeKey = `itm_${"a".repeat(32)}`,
    retiredKey = `itm_${"b".repeat(32)}`,
    missingKey = `itm_${"c".repeat(32)}`;
  const secretKey = `itm_${"d".repeat(32)}`;
  const base = contractRecord();
  const hidden = {
    ...base,
    id: "00000000-0000-4000-8000-000000000141",
    visibility: "hidden",
    contractKey: "private",
  };
  const foreign = {
    ...hidden,
    gameSessionId: foreignGame,
    visibility: "public",
    contractKey: "foreign",
  };
  const empty = {
    ...base,
    id: "00000000-0000-4000-8000-000000000142",
    contractKey: "same-class-empty",
  };
  const superseded = {
    ...base,
    id: "00000000-0000-4000-8000-000000000143",
    contractKey: "superseded",
  };
  const repository = {
    listPlayerAvailableContracts:
      async () => [base, hidden, foreign, empty, superseded],
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async () => [],
  } as unknown as ContractRepository;
  const declaration = (id: string, manual_item_requirements: unknown[]) => ({
    id,
    game_session_id: GAME_ID,
    updated_at: NOW,
    completion_mode: "manual_review",
    manual_item_requirements,
  });
  const item = (
    public_key: string,
    canonical_key: string,
    name: string,
    status = "active",
  ) => ({
    public_key,
    game_session_id: GAME_ID,
    canonical_key,
    name,
    status,
  });
  const requests: unknown[] = [];
  const service = {
    from(table: string) {
      return {
        select(fields: string) {
          const equality: unknown[] = [];
          const query = {
            eq(column: string, value: unknown) {
              equality.push([column, value]);
              return query;
            },
            in(column: string, values: unknown) {
              requests.push([table, fields, equality, column, values]);
              const data = table === "game_session_contracts"
                ? [
                  declaration(base.id, [{ itemKey: activeKey, quantity: 3 }, {
                    itemKey: retiredKey,
                    quantity: 1,
                  }, { itemKey: missingKey, quantity: 7 }]),
                  declaration(empty.id, []),
                  declaration(hidden.id, [{
                    itemKey: secretKey,
                    quantity: 10,
                  }]),
                  {
                    ...declaration(superseded.id, [{
                      itemKey: secretKey,
                      quantity: 10,
                    }]),
                    updated_at: "2026-07-20T00:00:00.000Z",
                  },
                ]
                : [
                  item(activeKey, "workshop-material", "Workshop material"),
                  item(retiredKey, "retired-stock", "Retired stock", "retired"),
                  {
                    ...item(missingKey, "foreign-stock", "Foreign item"),
                    game_session_id: foreignGame,
                  },
                  item(secretKey, "hidden-stock", "Hidden item"),
                ];
              return Promise.resolve({ data, error: null });
            },
          };
          return query;
        },
      };
    },
  };
  const response = await handlePlayerContractPublicListRequest(request(), {
    ...dependencies(repository),
    createServiceClient: () => service as never,
  });
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(
    body.contracts.map((contract: { contractKey: string }) =>
      contract.contractKey
    ),
    [base.contractKey, empty.contractKey, superseded.contractKey],
  );
  assertEquals(body.contracts[0].itemRequirementCoverage, "unavailable");
  assertEquals(body.contracts[0].itemReferences, [
    {
      relationship: "listed_requirement",
      quantity: 3,
      canonicalItemKey: "workshop-material",
      itemName: "Workshop material",
      availability: "active",
    },
    {
      relationship: "listed_requirement",
      quantity: 1,
      canonicalItemKey: "retired-stock",
      itemName: "Retired stock",
      availability: "unavailable",
    },
    {
      relationship: "listed_requirement",
      quantity: 7,
      canonicalItemKey: null,
      itemName: null,
      availability: "unavailable",
    },
  ]);
  assertEquals(body.contracts[1].itemRequirementCoverage, "available");
  assertEquals(body.contracts[1].itemReferences, []);
  assertEquals(body.contracts[2].itemRequirementCoverage, "unavailable");
  assertEquals(requests.map((request) => (request as unknown[]).slice(2)), [
    [
      [["game_session_id", GAME_ID], ["completion_mode", "manual_review"]],
      "id",
      [base.id, empty.id, superseded.id],
    ],
    [[["game_session_id", GAME_ID]], "public_key", [
      activeKey,
      retiredKey,
      missingKey,
    ]],
  ]);
  for (
    const value of [
      activeKey,
      retiredKey,
      missingKey,
      secretKey,
      "Foreign item",
      "Hidden item",
      foreignGame,
    ]
  ) {
    assert(
      !JSON.stringify(body).includes(value),
      `Contract requirements must not expose ${value}.`,
    );
  }
});

Deno.test("Player Contract requirements keep proven rows across bounded batches and partial dependency failures", async () => {
  const publicKey = (index: number) =>
    `itm_${index.toString(16).padStart(32, "0")}`;
  const contracts = Array.from({ length: 1_001 }, (_, index) => ({
    ...contractRecord(),
    id: `00000000-0000-4000-8000-${String(2_000 + index).padStart(12, "0")}`,
    contractKey: `field-work-${index}`,
  }));
  const repository = {
    listPlayerAvailableContracts: async () => contracts,
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async () => [],
  } as unknown as ContractRepository;
  const declaration = (id: string) => {
    const index = Number(id.slice(-12)) - 2_000;
    const requirements = index === 310
      ? []
      : [{ itemKey: publicKey(index), quantity: 4 }];
    if (index === 0) {
      requirements.push(
        { itemKey: publicKey(2_000), quantity: 1 },
        { itemKey: publicKey(2_001), quantity: 2 },
      );
    }
    return {
      id,
      game_session_id: GAME_ID,
      updated_at: NOW,
      completion_mode: "manual_review",
      manual_item_requirements: requirements,
    };
  };
  for (const partial of [false, true]) {
    const reads = {
      game_session_contracts: [] as string[][],
      game_items: [] as string[][],
    };
    const service = {
      from(table: keyof typeof reads) {
        return {
          select() {
            const query = {
              eq() {
                return query;
              },
              async in(_column: string, values: string[]) {
                reads[table].push(values);
                if (table === "game_session_contracts") {
                  if (
                    partial && values.includes(contracts[200].id)
                  ) throw new Error("declarations unavailable");
                  return {
                    data: values.map(declaration).reverse(),
                    error: null,
                  };
                }
                if (partial && values.includes(publicKey(102))) {
                  return {
                    data: null,
                    error: new Error("catalog unavailable"),
                  };
                }
                return {
                  data: values.map((key) => ({
                    public_key: key,
                    game_session_id: GAME_ID,
                    status: "active",
                    name: "Workshop material",
                    canonical_key: `workshop-${
                      Number.parseInt(key.slice(4), 16)
                    }`,
                  })),
                  error: null,
                };
              },
            };
            return query;
          },
        };
      },
    };
    const response = await handlePlayerContractPublicListRequest(request(), {
      ...dependencies(repository),
      createServiceClient: () => service as never,
    });
    const body = await response.json();
    assertEquals(response.status, 200);
    assertEquals(body.contracts.length, 1_001);
    assertEquals(
      body.contracts[0].itemReferences.map((
        item: { canonicalItemKey: string },
      ) => item.canonicalItemKey),
      [
        "workshop-0",
        "workshop-2000",
        "workshop-2001",
      ],
    );
    assertEquals(body.contracts[0].itemRequirementCoverage, "available");
    assertEquals(
      body.contracts[102].itemRequirementCoverage,
      partial ? "unavailable" : "available",
    );
    assertEquals(
      body.contracts[102].itemReferences[0].canonicalItemKey,
      partial ? null : "workshop-102",
    );
    assertEquals(body.contracts[102].itemReferences[0].quantity, 4);
    assertEquals(
      body.contracts[200].itemRequirementCoverage,
      partial ? "unavailable" : "available",
    );
    assertEquals(body.contracts[310].itemRequirementCoverage, "available");
    assertEquals(body.contracts[310].itemReferences, []);
    assertEquals(
      body.contracts[999].itemRequirementCoverage,
      partial ? "available" : "unavailable",
    );
    assertEquals(body.contracts[1000].itemRequirementCoverage, "unavailable");
    assertEquals(body.contracts[1000].itemReferences, []);
    assertEquals(reads.game_session_contracts.length, 10);
    assertEquals(reads.game_items.flat().length, partial ? 901 : 1_000);
    assert(
      Object.values(reads).flat().every((batch) => batch.length <= 100),
      "Use bounded scoped query batches.",
    );
  }
});
