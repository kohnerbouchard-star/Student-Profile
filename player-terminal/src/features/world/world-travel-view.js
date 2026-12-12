import { selectedModes } from "./world-form-actions.js";

export const WORLD_TRAVEL_MODES = Object.freeze(["land", "sea", "air", "meridian"]);
export const DEFAULT_TRAVEL_DRAFT = Object.freeze({ destination: "", modes: WORLD_TRAVEL_MODES, locations: false, routes: false });

const QUOTE_FORM = '[data-world-form="travelQuote"]';
const DESTINATION = 'select[name="toLocationId"]';
const MODE = 'input[name="allowedModes"]';
const DISCLOSURE = "details[data-world-disclosure]";

export function worldTravelDestinations(model) {
  const locations = model?.world?.locations;
  const current = model?.travel?.state?.currentLocationId;
  if (!Array.isArray(locations)) return [];
  return locations.filter((location) => typeof location?.publicLocationId === "string"
    && /^loc_[a-z0-9_]+$/u.test(location.publicLocationId) && location.publicLocationId !== current
    && ["normal", "shortage", "conflict"].includes(location.availability));
}

export function installWorldTravelView({ mount, isCurrent, publish }) {
  let draft = DEFAULT_TRAVEL_DRAFT;

  function update(patch) {
    draft = { ...draft, ...patch };
    publish(draft);
  }

  function change(event) {
    const control = event.target;
    const form = control.closest?.(QUOTE_FORM);
    if (!form || !mount.contains(form) || !control.matches(`${DESTINATION}, ${MODE}`) || !isCurrent()) return;
    update(control.matches(DESTINATION) ? { destination: control.value } : { modes: selectedModes(form) });
  }

  function toggle(event) {
    const disclosure = event.target;
    if (!disclosure.matches?.(DISCLOSURE) || !mount.contains(disclosure) || !isCurrent()) return;
    const name = disclosure.dataset.worldDisclosure;
    if ((name === "locations" || name === "routes") && draft[name] !== disclosure.open) update({ [name]: disclosure.open });
  }

  mount.addEventListener("change", change);
  mount.addEventListener("toggle", toggle, true);

  return {
    reset() { draft = DEFAULT_TRAVEL_DRAFT; },
    read(model) {
      if (draft.destination && Array.isArray(model?.world?.locations)
        && !worldTravelDestinations(model).some((location) => location.publicLocationId === draft.destination)) {
        draft = { ...draft, destination: "" };
      }
      return draft;
    },
    render(renderPage) {
      const document = mount.ownerDocument;
      const focused = document?.activeElement;
      const selector = focused && mount.contains(focused) ? travelFocusSelector(focused) : "";
      renderPage();
      if (!selector || focused.isConnected || document.activeElement !== document.body) return;
      const replacement = mount.querySelector(selector);
      if (!replacement?.closest("[hidden], [inert]")) replacement?.focus({ preventScroll: true });
    },
    destroy() {
      mount.removeEventListener("change", change);
      mount.removeEventListener("toggle", toggle, true);
    },
  };
}

function travelFocusSelector(control) {
  if (control.matches(`${QUOTE_FORM} ${DESTINATION}`)) return `${QUOTE_FORM} ${DESTINATION}`;
  if (control.matches(`${QUOTE_FORM} ${MODE}`) && WORLD_TRAVEL_MODES.includes(control.value)) {
    return `${QUOTE_FORM} ${MODE}[value="${control.value}"]`;
  }
  if (control.matches(`${DISCLOSURE} > summary`)) {
    const name = control.parentElement.dataset.worldDisclosure;
    if (name === "locations" || name === "routes") return `details[data-world-disclosure="${name}"] > summary`;
  }
  return "";
}
