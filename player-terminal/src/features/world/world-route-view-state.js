import { isResourceReady } from "../../api/resource-status.js";

export const WORLD_REFRESH_ADVISORY_MS = 60_000;

const DEFAULT_WORLD_ROUTE_VIEW = Object.freeze({
  model: null,
  countryOnly: false,
  arrivalDraft: [],
  arrivalMessage: "",
  arrivalRecovery: null,
  quote: null,
  travelDraft: undefined,
  departureRecovery: null,
  residency: undefined,
  residencyRecovery: null,
  residencyMessage: "",
  residencyIdentity: null,
  state: "idle",
  message: "",
  updatedAt: 0
});

// This module is the non-DOM handoff between the World interaction controller
// and the Player Terminal's single route renderer. It deliberately contains no
// subscriptions or rendering side effects.
let worldRouteView = DEFAULT_WORLD_ROUTE_VIEW;

export function confirmedWorldResource(data) {
  const source = data?.worldRuntime;
  return isResourceReady(data, "worldRuntime") && source && typeof source === "object" && !Array.isArray(source) ? source : null;
}

export function countryDirectoryWorldModel(data) {
  const countries = Array.isArray(data?.countries) ? data.countries : [];
  if (!countries.length) return null;
  return {
    runtimeAvailable: false, countries, campaign: null, arrival: { required: false },
    travel: { state: null, activeJourney: null }, residency: null, world: null,
  };
}

export function liveWorldModel(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...value, runtimeAvailable: true } : value;
}

export function getWorldRouteViewState() {
  return worldRouteView;
}

export function setWorldRouteViewState(next = {}) {
  const candidateModel = next.model === undefined ? worldRouteView.model : next.model;
  const authoritativeModel = candidateModel?.runtimeAvailable === false ? null : candidateModel;
  worldRouteView = Object.freeze({
    ...worldRouteView,
    ...next,
    model: authoritativeModel,
    countryOnly: next.model === undefined ? worldRouteView.countryOnly : candidateModel?.runtimeAvailable === false,
    quote: next.quote === undefined ? worldRouteView.quote : next.quote,
    state: String(next.state || worldRouteView.state || "idle"),
    message: String(next.message ?? worldRouteView.message ?? ""),
    updatedAt: Number(next.updatedAt ?? worldRouteView.updatedAt ?? 0)
  });
  return worldRouteView;
}

export function resetWorldRouteViewState() {
  worldRouteView = DEFAULT_WORLD_ROUTE_VIEW;
}
