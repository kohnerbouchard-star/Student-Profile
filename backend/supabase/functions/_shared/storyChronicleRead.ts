import {
  readStoryDeliveryChronicleQuery,
  type StoryDeliveryChronicleQuery,
} from "../../../src/domains/notifications/contracts/storyDeliveryChronicle.ts";
import { listStoryDeliveryChronicle } from "../../../src/domains/notifications/infrastructure/supabaseStoryDeliveryChronicle.ts";
import { readStoryCashChronicleQuery, type StoryCashChronicleQuery } from "../../../src/domains/storylines/contracts/storyCashChronicle.ts";
import { readStoryChronicleQuery, type StoryChronicleQuery } from "../../../src/domains/storylines/contracts/storyChronicle.ts";
import { listStoryCashChronicle } from "../../../src/domains/storylines/infrastructure/supabaseStoryCashChronicle.ts";
import { listStoryChronicle, type StoryChronicleClient } from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";

type StoryChronicleRead =
  | { readonly section: "decisions"; readonly query: StoryChronicleQuery }
  | { readonly section: "deliveries"; readonly query: StoryDeliveryChronicleQuery }
  | { readonly section: "cash"; readonly query: StoryCashChronicleQuery };

export function readStoryChronicleSelection(url: URL): StoryChronicleRead {
  switch (url.searchParams.get("section")) {
    case "cash":
      return { section: "cash", query: readStoryCashChronicleQuery(url.searchParams) };
    case "deliveries":
      return { section: "deliveries", query: readStoryDeliveryChronicleQuery(url.searchParams) };
    default:
      return { section: "decisions", query: readStoryChronicleQuery(url.searchParams) };
  }
}

export function readStoryChronicleSection(
  service: StoryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  selection: StoryChronicleRead,
) {
  switch (selection.section) {
    case "cash":
      return listStoryCashChronicle(service, scope, selection.query);
    case "deliveries":
      return listStoryDeliveryChronicle(service, scope, selection.query);
    case "decisions":
      return listStoryChronicle(service, scope, selection.query);
  }
}
