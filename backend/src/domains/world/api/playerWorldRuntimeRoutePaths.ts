import { readPlayerApiRouteSegments } from "../../../platform/supabase/playerApiRouteSegments.ts";

export type PlayerWorldRuntimeOperation =
  | "context"
  | "arrivalClass"
  | "travelQuote"
  | "travelExecute"
  | "travelComplete"
  | "travelReceipt"
  | "travelQuoteClose"
  | "residencyRequest";

type QuoteScopedOperation = "travelReceipt" | "travelQuoteClose";

export type ParsedPlayerWorldRuntimeRoute =
  | {
    readonly operation: Exclude<PlayerWorldRuntimeOperation, QuoteScopedOperation>;
    readonly journeyId: string | null;
  }
  | {
    readonly operation: QuoteScopedOperation;
    readonly journeyId: null;
    readonly quoteId: string;
  };

export function parsePlayerWorldRuntimeRoute(
  pathname: string,
): ParsedPlayerWorldRuntimeRoute | null {
  const segments = readPlayerApiRouteSegments(normalize(pathname));
  if (!segments || segments[0] !== "players" || segments[1] !== "me") {
    return null;
  }

  const routePath = `/${segments.join("/")}`;
  if (routePath === "/players/me/world-runtime") {
    return Object.freeze({ operation: "context", journeyId: null });
  }
  if (routePath === "/players/me/arrival-class") {
    return Object.freeze({ operation: "arrivalClass", journeyId: null });
  }
  if (routePath === "/players/me/travel/quotes") {
    return Object.freeze({ operation: "travelQuote", journeyId: null });
  }
  if (routePath === "/players/me/travel") {
    return Object.freeze({ operation: "travelExecute", journeyId: null });
  }
  if (routePath === "/players/me/residency") {
    return Object.freeze({ operation: "residencyRequest", journeyId: null });
  }
  const receipt = routePath.match(/^\/players\/me\/travel\/receipts\/(trq_[0-9a-f]{32})$/u);
  if (receipt?.[1]) {
    return Object.freeze({ operation: "travelReceipt", journeyId: null, quoteId: receipt[1] });
  }
  const close = routePath.match(/^\/players\/me\/travel\/quotes\/(trq_[0-9a-f]{32})\/close-expired$/u);
  if (close?.[1]) {
    return Object.freeze({ operation: "travelQuoteClose", journeyId: null, quoteId: close[1] });
  }
  const completion = routePath.match(
    /^\/players\/me\/travel\/(trj_[0-9a-f]{32})\/complete$/,
  );
  if (completion) {
    return Object.freeze({
      operation: "travelComplete",
      journeyId: completion[1] ?? null,
    });
  }
  return null;
}

export function playerWorldRuntimeAllowedMethods(
  operation: PlayerWorldRuntimeOperation,
): readonly string[] {
  return operation === "context" || operation === "travelReceipt"
    ? Object.freeze(["GET"])
    : Object.freeze(["POST"]);
}

function normalize(pathname: string): string {
  const trimmed = pathname.trim().replace(/\/{2,}/g, "/");
  if (trimmed.length > 1 && trimmed.endsWith("/")) return trimmed.slice(0, -1);
  return trimmed || "/";
}
