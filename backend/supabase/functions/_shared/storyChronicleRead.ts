import {
  readStoryDeliveryChronicleQuery,
  type StoryDeliveryChronicleQuery,
} from "../../../src/domains/notifications/contracts/storyDeliveryChronicle.ts";
import { listStoryDeliveryChronicle } from "../../../src/domains/notifications/infrastructure/supabaseStoryDeliveryChronicle.ts";
import { readStoryChronicleQuery, type StoryChronicleQuery } from "../../../src/domains/storylines/contracts/storyChronicle.ts";
import { listStoryChronicle, type StoryChronicleClient } from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";

type StoryChronicleRead =
  | { readonly section: "decisions"; readonly query: StoryChronicleQuery }
  | { readonly section: "deliveries"; readonly query: StoryDeliveryChronicleQuery };

export function readStoryChronicleSelection(url: URL): StoryChronicleRead {
  if (url.searchParams.get("section") === "deliveries") {
    return { section: "deliveries", query: readStoryDeliveryChronicleQuery(url.searchParams) };
  }
  return { section: "decisions", query: readStoryChronicleQuery(url.searchParams) };
}

export function readStoryChronicleSection(
  service: StoryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  selection: StoryChronicleRead,
) {
  return selection.section === "deliveries"
    ? listStoryDeliveryChronicle(service, scope, selection.query)
    : listStoryChronicle(service, scope, selection.query);
}
