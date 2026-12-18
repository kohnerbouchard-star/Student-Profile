export const ROUTES = Object.freeze(["dashboard", "world", "news", "market", "portfolio", "business", "contracts", "store", "marketplace", "inventory", "crafting", "banking", "loans", "messages", "progression", "profile"]);

export function readRouteRequest(hash = globalThis.location?.hash) {
  const route = (hash || "#dashboard").slice(1).split("?")[0].toLowerCase();
  return ROUTES.includes(route) ? route : null;
}

export function readRoute() {
  return readRouteRequest() ?? "dashboard";
}

export function navigate(route) {
  const safeRoute = ROUTES.includes(route) ? route : "dashboard";
  if (location.hash === `#${safeRoute}`) {
    globalThis.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    location.hash = safeRoute;
  }
}
