function countrySelector(country) {
  const value = String(country.dataset.playerCountry || "");
  if (!value) return "";
  const control = country.matches(".player-terminal-country-region") ? ".player-terminal-country-region" : "button";
  const map = country.closest('[data-player-country-map="world"]') ? '[data-player-country-map="world"] ' : "";
  return `${map}${control}[data-player-country="${CSS.escape(value)}"]`;
}

export function installCountryFocusController(mount, terminal) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };

  const { ownerDocument } = mount;
  const browser = ownerDocument.defaultView;
  const mainContent = () => mount.querySelector("#player-main-content");
  let returnPoint = null;
  let countryDialogOpen = false;
  let focusQueued = false;
  let followupTimer = 0;

  function restoreCountry(point) {
    const state = terminal?.getState();
    if (!point || returnPoint !== point || state && (
      state.status !== "ready" || state.route !== point.route || state.modal || !terminal.freshness.isCurrent(point.ticket)
    )) return;
    const target = mount.querySelector(point.selector);
    const active = ownerDocument.activeElement;
    if (typeof target?.focus !== "function" || (active !== ownerDocument.body && active !== target)) return;
    if (point.route === "world") {
      const main = mainContent();
      if (main) main.scrollTop = point.mainTop;
      if (browser.scrollY !== point.pageTop) browser.scrollTo({ top: point.pageTop, behavior: "instant" });
    }
    target.focus({ preventScroll: true });
  }

  function queueFocusRestore() {
    if (!returnPoint || focusQueued) return;
    const point = returnPoint;
    focusQueued = true;
    requestAnimationFrame(() => {
      focusQueued = false;
      restoreCountry(point);
      clearTimeout(followupTimer);
      followupTimer = setTimeout(() => {
        if (ownerDocument.activeElement === ownerDocument.body) restoreCountry(point);
        if (returnPoint === point) returnPoint = null;
      }, 120);
    });
  }

  function rememberCountry(event) {
    if (event.type === "keydown" && event.key !== "Enter" && event.key !== " ") return;
    const country = event.target.closest?.('.player-terminal-country-region[data-player-country], [data-player-country-map="world"] button[data-player-country]');
    if (!country) return;
    const selector = countrySelector(country);
    const state = terminal?.getState();
    if (!selector || state?.modal) return;
    returnPoint = {
      selector,
      route: state?.route,
      ticket: terminal?.freshness.capture(),
      mainTop: mainContent()?.scrollTop || 0,
      pageTop: browser.scrollY,
    };
  }

  const observer = new MutationObserver(() => {
    const isOpen = Boolean(mount.querySelector(".player-terminal-country-modal[role=\"dialog\"]"));
    if (countryDialogOpen && !isOpen) queueFocusRestore();
    countryDialogOpen = isOpen;
  });

  mount.addEventListener("click", rememberCountry, true);
  mount.addEventListener("keydown", rememberCountry, true);
  observer.observe(mount, { childList: true, subtree: true });

  return {
    destroy() {
      observer.disconnect();
      clearTimeout(followupTimer);
      mount.removeEventListener("click", rememberCountry, true);
      mount.removeEventListener("keydown", rememberCountry, true);
      returnPoint = null;
    }
  };
}
