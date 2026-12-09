import { readPlayerApiRouteSegments } from "../../players/index.ts";

export type PlayerMessageThreadLifecycleRoute =
  | { readonly kind: "policy" }
  | { readonly kind: "friends" }
  | { readonly kind: "createThread" }
  | { readonly kind: "malformed" };

export function readPlayerMessageThreadLifecycleRoutePath(
  pathname: string,
): PlayerMessageThreadLifecycleRoute | null {
  const segments = readPlayerApiRouteSegments(pathname);
  if (
    !segments ||
    segments[0] !== "players" ||
    segments[1] !== "me" ||
    segments[2] !== "messages"
  ) {
    return null;
  }

  if (segments.length === 4 && segments[3] === "friends") return { kind: "friends" };

  if (segments.length === 4 && segments[3] === "policy") {
    return { kind: "policy" };
  }

  if (segments.length === 4 && segments[3] === "threads") {
    return { kind: "createThread" };
  }

  if (segments[3] === "policy") {
    return { kind: "malformed" };
  }

  return null;
}
