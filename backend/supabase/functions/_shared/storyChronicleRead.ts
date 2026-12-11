import { listStoryFxChronicle, readStoryFxChronicleQuery } from "../../../src/domains/banking-fx/index.ts";
import {
  readStoryDeliveryChronicleQuery,
  type StoryDeliveryChronicleQuery,
} from "../../../src/domains/notifications/contracts/storyDeliveryChronicle.ts";
import { listStoryDeliveryChronicle } from "../../../src/domains/notifications/infrastructure/supabaseStoryDeliveryChronicle.ts";
import { readStoryMarketBulletinChronicleQuery } from "../../../src/domains/stocks/contracts/storyMarketBulletinChronicle.ts";
import { listStoryMarketBulletinChronicle } from "../../../src/domains/stocks/infrastructure/supabaseStoryMarketBulletinChronicle.ts";
import { readStoryCashChronicleQuery } from "../../../src/domains/storylines/contracts/storyCashChronicle.ts";
import { readStoryChronicleQuery, type StoryChronicleQuery } from "../../../src/domains/storylines/contracts/storyChronicle.ts";
import { listStoryCashChronicle } from "../../../src/domains/storylines/infrastructure/supabaseStoryCashChronicle.ts";
import { listStoryChronicle, type StoryChronicleClient } from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";
import { readStoryLocationChronicleQuery } from "../../../src/domains/world/contracts/storyLocationChronicle.ts";
import { readStoryRouteChronicleQuery } from "../../../src/domains/world/contracts/storyRouteChronicle.ts";
import { listStoryLocationChronicle } from "../../../src/domains/world/infrastructure/supabaseStoryLocationChronicle.ts";
import { listStoryRouteChronicle } from "../../../src/domains/world/infrastructure/supabaseStoryRouteChronicle.ts";
import {
  type ChronicleDeliveryDetailQuery,
  invalidChroniclePage,
  isChronicleDeliveryReference,
} from "../../../src/shared/chronicleRecordValues.ts";
import { listStoryDeliveryContractLinks } from "./storyDeliveryContractLinks.ts";

type StoryChronicleRead =
  | { readonly section: "decisions"; readonly query: StoryChronicleQuery }
  | { readonly section: "deliveries"; readonly query: StoryDeliveryChronicleQuery }
  | { readonly section: "linked"; readonly deliveryRef: string }
  | { readonly section: "cash" | "routes" | "locations" | "fx" | "bulletins"; readonly query: ChronicleDeliveryDetailQuery };

export function readStoryChronicleSelection(url: URL): StoryChronicleRead {
  switch (url.searchParams.get("section")) {
    case "linked": {
      const deliveryRef = url.searchParams.get("delivery");
      if (url.searchParams.size !== 2 || !isChronicleDeliveryReference(deliveryRef)) throw invalidChroniclePage();
      return { section: "linked", deliveryRef };
    }
    case "cash":
      return { section: "cash", query: readStoryCashChronicleQuery(url.searchParams) };
    case "routes":
      return { section: "routes", query: readStoryRouteChronicleQuery(url.searchParams) };
    case "locations":
      return { section: "locations", query: readStoryLocationChronicleQuery(url.searchParams) };
    case "fx":
      return { section: "fx", query: readStoryFxChronicleQuery(url.searchParams) };
    case "bulletins":
      return { section: "bulletins", query: readStoryMarketBulletinChronicleQuery(url.searchParams) };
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
    case "linked":
      return listStoryDeliveryContractLinks(service, scope, selection.deliveryRef);
    case "cash":
      return listStoryCashChronicle(service, scope, selection.query);
    case "routes":
      return listStoryRouteChronicle(service, scope, selection.query);
    case "locations":
      return listStoryLocationChronicle(service, scope, selection.query);
    case "fx":
      return listStoryFxChronicle(service, scope, selection.query);
    case "bulletins":
      return listStoryMarketBulletinChronicle(service, scope, selection.query);
    case "deliveries":
      return listStoryDeliveryChronicle(service, scope, selection.query);
    case "decisions":
      return listStoryChronicle(service, scope, selection.query);
  }
}
