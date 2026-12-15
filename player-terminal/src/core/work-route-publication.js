function unchangedExcept(before = {}, after = {}, allowed) {
  if (Object.is(before, after)) return true;
  if (!before || !after) return false;
  const keys = new Set([...Reflect.ownKeys(before), ...Reflect.ownKeys(after)]);
  for (const key of keys) {
    if (allowed.includes(key)) continue;
    if (Object.hasOwn(before, key) !== Object.hasOwn(after, key) || !Object.is(before[key], after[key])) return false;
  }
  return true;
}

// Work navigation belongs to the shell. A Contracts read can finish while
// Chronicle is already open, where its own reader owns even the pending list.
export function workRoutePublication(previous, state) {
  const route = state.route;
  if ((route !== "contracts" && route !== "chronicle") || previous?.status !== "ready" || !previous.data || !state.data
    || state.modal || state.ui?.mobileMenuOpen || state.ui?.notificationsOpen
    || !unchangedExcept(previous, state, ["routeLoading", "routeErrors", "data"])
    || !unchangedExcept(previous.data, state.data, ["contracts", "storyChronicleView", "resourceStatus"])
    || !unchangedExcept(previous.data.resourceStatus, state.data.resourceStatus, ["contracts"])
    || !unchangedExcept(previous.routeLoading, state.routeLoading, ["contracts", "chronicle"])
    || !unchangedExcept(previous.routeErrors, state.routeErrors, ["contracts", "chronicle"])) return "shell";

  if (previous.routeLoading?.[route] !== state.routeLoading?.[route]
    || previous.routeErrors?.[route] !== state.routeErrors?.[route]) return "page";
  if (route === "chronicle" && previous.data.storyChronicleView !== state.data.storyChronicleView) return "page";
  if (previous.data.contracts !== state.data.contracts
    || previous.data.resourceStatus?.contracts !== state.data.resourceStatus?.contracts
    || previous.routeLoading?.contracts !== state.routeLoading?.contracts
    || previous.routeErrors?.contracts !== state.routeErrors?.contracts) return route === "contracts" ? "page" : "unchanged";
  return "shell";
}
