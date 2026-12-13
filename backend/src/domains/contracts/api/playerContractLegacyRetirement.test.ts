import { readPlayerContractPublicListRoutePath } from "./playerContractPublicListRoutePaths.ts";
import { readPlayerContractAcceptanceRoutePath } from "./playerContractAcceptanceRoutePaths.ts";
import { readPlayerContractPublicSubmitRoutePath } from "./playerContractPublicSubmitRoutePaths.ts";
declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
  readTextFile(path: URL): Promise<string>;
};
const runtimeRoots = ["player-api", "classroom-api"];
const retiredHandlers = [
  "readPlayerContractRoutePath",
  "handlePlayerContractRequest",
];
const supportedHandlers = [
  "handlePlayerContractAcceptanceRequest",
  "handlePlayerContractPublicListRequest",
  "handlePlayerContractPublicSubmitRequest",
];

Deno.test("Both runtime roots use the shared public Contract handlers", async () => {
  const root = new URL("../../../../supabase/functions/", import.meta.url);
  const shared = await Deno.readTextFile(
    new URL("_shared/dispatchPlayerEconomyRoutes.ts", root),
  );
  for (const handler of supportedHandlers) {
    if (!shared.includes(handler + "(")) {
      throw new Error(`Missing shared call to ${handler}`);
    }
  }

  for (const directory of [...runtimeRoots, "_shared"]) {
    const source = directory === "_shared" ? shared : await Deno.readTextFile(
      new URL(`${directory}/dispatchPlayerEconomyRoutes.ts`, root),
    );
    for (const handler of retiredHandlers) {
      if (source.includes(handler)) {
        throw new Error(`Retired ${handler} reintroduced in ${directory}`);
      }
    }
    if (
      directory !== "_shared" &&
      !source.includes("return dispatchSharedPlayerEconomyRoutes(")
    ) {
      throw new Error(
        `${directory} no longer delegates to the shared economy dispatcher`,
      );
    }
  }
});

Deno.test("Canonical public Contract route parsers remain authoritative", () => {
  if (!readPlayerContractPublicListRoutePath("/players/me/contracts")) {
    throw new Error("Missing list");
  }
  const key = "con_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  if (
    readPlayerContractAcceptanceRoutePath(`/players/me/contracts/${key}/accept`)
      ?.kind !== "accept"
  ) throw new Error("Missing accept");
  if (
    readPlayerContractPublicSubmitRoutePath(
      `/players/me/contracts/${key}/submit`,
    )?.kind !== "submit"
  ) throw new Error("Missing submit");
});
