export const WORLD_TRAVEL_MODES = Object.freeze(["land", "sea", "air", "meridian"]);
export const DEFAULT_TRAVEL_DRAFT = Object.freeze({ destination: "", modes: WORLD_TRAVEL_MODES, locations: false, routes: false });

const QUOTE_FORM = '[data-world-form="travelQuote"]';
const DESTINATION = 'select[name="toLocationId"]';
const MODE = 'input[name="allowedModes"]';
const DISCLOSURE = "details[data-world-disclosure]";
const REFRESH = '[data-world-action="refresh"]';

export function selectedModes(form) {
  return [...form.querySelectorAll(`${MODE}:checked`)].map((input) => input.value);
}

export function worldTravelDestinations(model) {
  const locations = model?.world?.locations;
  const current = model?.travel?.state?.currentLocationId;
  if (!Array.isArray(locations)) return [];
  return locations.filter((location) => typeof location?.publicLocationId === "string"
    && /^loc_[a-z0-9_]+$/u.test(location.publicLocationId) && location.publicLocationId !== current
    && ["normal", "shortage", "conflict"].includes(location.availability));
}

export function installWorldTravelView({ mount, subscribeShellRender, isCurrent, publish }) {
  const document = mount.ownerDocument;
  let draft = DEFAULT_TRAVEL_DRAFT;
  let refreshFocus = null;

  function update(patch) {
    draft = { ...draft, ...patch };
    publish(draft);
  }

  function change(event) {
    const control = event.target;
    const form = control.closest?.(QUOTE_FORM);
    if (!form || !mount.contains(form) || !control.matches(`${DESTINATION}, ${MODE}`) || !isCurrent()) return;
    if (control.matches(DESTINATION)) {
      update({ destination: control.value });
      const selection = form.querySelector("[data-world-destination-selection]");
      if (selection) {
        selection.textContent = control.value ? control.selectedOptions[0]?.textContent ?? "" : "";
        selection.hidden = !selection.textContent;
      }
      return;
    }
    update({ modes: selectedModes(form) });
  }

  function toggle(event) {
    const disclosure = event.target;
    if (!disclosure.matches?.(DISCLOSURE) || !mount.contains(disclosure) || !isCurrent()) return;
    const name = disclosure.dataset.worldDisclosure;
    if ((name === "locations" || name === "routes") && draft[name] !== disclosure.open) update({ [name]: disclosure.open });
  }

  function rememberRefreshFocus(event) {
    const control = event.target;
    refreshFocus = control.matches?.(REFRESH) && mount.contains(control) ? control : null;
  }

  const stopRefreshFocus = subscribeShellRender?.(() => {
    if (!refreshFocus || refreshFocus.isConnected || document.activeElement !== document.body) return;
    const replacement = mount.querySelector(REFRESH);
    refreshFocus = null;
    if (isCurrent() && !replacement?.closest("[hidden], [inert]")) replacement?.focus({ preventScroll: true });
  });

  mount.addEventListener("change", change);
  mount.addEventListener("toggle", toggle, true);
  document?.addEventListener("focusin", rememberRefreshFocus);

  return {
    reset() { draft = DEFAULT_TRAVEL_DRAFT; refreshFocus = null; },
    read(model) {
      if (draft.destination && Array.isArray(model?.world?.locations)
        && !worldTravelDestinations(model).some((location) => location.publicLocationId === draft.destination)) {
        draft = { ...draft, destination: "" };
      }
      return draft;
    },
    render(renderPage) {
      const focused = document?.activeElement;
      const selector = focused && mount.contains(focused) ? travelFocusSelector(focused) : "";
      renderPage();
      if (!selector || focused.isConnected || document.activeElement !== document.body) return;
      const replacement = mount.querySelector(selector);
      if (!replacement?.closest("[hidden], [inert]")) replacement?.focus({ preventScroll: true });
    },
    destroy() {
      stopRefreshFocus?.();
      document?.removeEventListener("focusin", rememberRefreshFocus);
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
