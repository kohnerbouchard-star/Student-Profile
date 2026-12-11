import { isRouteEnabled } from "./capabilities.js";
import { ApiRequestError } from "./errors.js";

const BULLETIN = /^mnb_[0-9a-f]{64}$/u;
const CURSOR = /^v2\.(0|[1-9][0-9]{0,15})\.(mnb_[0-9a-f]{64})$/u;

export function isPublicNewsReference(value) {
  return typeof value === "string" && value.length === 68 && BULLETIN.test(value);
}

export function isPublicNewsCursor(value) {
  const match = typeof value === "string" && CURSOR.exec(value);
  return Boolean(match && match[0] === value && Number.isSafeInteger(Number(match[1])));
}

export function canReadPlayerNews(capabilities) {
  return isRouteEnabled(capabilities, "news")
    && (capabilities?.endpointKeys == null || capabilities.endpointKeys.news === true);
}

export function publicNewsQuery(payload = {}) {
  const { bulletinRef, cursor, category, limit } = payload;
  if (bulletinRef !== undefined && (!isPublicNewsReference(bulletinRef)
    || cursor !== undefined || category !== undefined || limit !== undefined)) {
    throw new ApiRequestError("The news story reference is invalid.", {
      body: { code: "player_world_news_reference_invalid", endpointKey: "news" },
    });
  }
  if (cursor !== undefined && !isPublicNewsCursor(cursor)) {
    throw new ApiRequestError("The news page reference is invalid.", {
      body: { code: "player_world_news_cursor_invalid", endpointKey: "news" },
    });
  }
  return bulletinRef === undefined ? { limit: limit ?? 50, category, cursor } : { bulletinRef };
}

export function readPublicNewsPage(response) {
  const page = response?.page;
  if (response?.ok !== true || response.availability !== "available" || !Array.isArray(response.items)
    || !Number.isInteger(page?.limit) || page.limit < 1 || page.limit > 50
    || page.returned !== response.items.length || page.returned > page.limit
    || !response.items.every((item) => isPublicNewsReference(item?.id))
    || new Set(response.items.map((item) => item.id)).size !== page.returned) return null;
  if (page.nextCursor !== null && (!isPublicNewsCursor(page.nextCursor)
    || page.returned !== page.limit || !page.nextCursor.endsWith(`.${response.items.at(-1)?.id}`))) return null;
  return { limit: page.limit, returned: page.returned, nextCursor: page.nextCursor };
}
