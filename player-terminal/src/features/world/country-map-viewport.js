const MAP = '[data-player-country-map="world"]';
const VIEWPORT = "[data-player-country-map-viewport]";
const ACTION_KEY = "data-player-country-map-action";
const ACTION = `[${ACTION_KEY}]`;
const COUNTRY = ".player-terminal-country-region[data-player-country]";
const ZOOM_LEVELS = [1, 1.5, 2, 2.5, 3];
const KEY_PAN_STEP = 0.14;
const DRAG_THRESHOLD = 6;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function installCountryMapViewport({ mount, terminal } = {}) {
  if (!mount?.querySelector) return { refresh() {}, destroy() {} };
  const owner = mount.ownerDocument;
  const freshness = terminal?.freshness;
  let scope = freshness?.capture();
  let level = 0;
  let x = 0;
  let y = 0;
  let map = null;
  let viewport = null;
  let drag = null;
  let suppressClick = null;
  let lastFocus = null;

  const actionButton = (action) => map?.querySelector(`[${ACTION_KEY}="${action}"]`);

  function paint() {
    if (!viewport) return;
    const scale = ZOOM_LEVELS[level];
    const limit = (scale - 1) / 2;
    x = clamp(x, -limit, limit);
    y = clamp(y, -limit, limit);
    viewport.style.setProperty("--player-map-scale", scale);
    viewport.style.setProperty("--player-map-pan-x", `${x * 100}%`);
    viewport.style.setProperty("--player-map-pan-y", `${y * 100}%`);
    viewport.classList.toggle("can-pan", level > 0);
    const output = map.querySelector("[data-player-country-map-scale]");
    const percent = `${scale * 100}%`;
    if (output && output.textContent !== percent) output.textContent = percent;
    actionButton("out")?.setAttribute("aria-disabled", String(level === 0));
    actionButton("in")?.setAttribute("aria-disabled", String(level === ZOOM_LEVELS.length - 1));
    actionButton("reset")?.setAttribute("aria-disabled", String(level === 0));
  }

  function retireDrag() {
    const active = drag;
    drag = null;
    if (active?.viewport.hasPointerCapture?.(active.pointerId)) active.viewport.releasePointerCapture(active.pointerId);
    active?.viewport.classList.remove("is-panning");
  }

  function refresh() {
    if (freshness && !freshness.isCurrent(scope)) {
      scope = freshness.capture();
      level = x = y = 0;
      retireDrag();
      suppressClick = lastFocus = null;
    }
    const next = mount.querySelector(MAP);
    if (next !== map) {
      retireDrag();
      suppressClick = null;
      map = next;
      viewport = map?.querySelector(VIEWPORT);
      if (viewport) {
        for (const node of map.querySelectorAll("[data-player-country-map-controls], [data-player-country-map-guide]")) node.hidden = false;
      } else {
        lastFocus = null;
      }
    }
    paint();
    if (!lastFocus || lastFocus.element.isConnected || owner.activeElement !== owner.body || viewport?.closest("[inert]")) return;
    const previous = lastFocus;
    lastFocus = null;
    const target = previous.action ? actionButton(previous.action) : previous.country
      ? [...(map?.querySelectorAll(COUNTRY) || [])].find((region) => region.dataset.playerCountry === previous.country)
      : viewport;
    target?.focus({ preventScroll: true });
  }

  function zoom(action) {
    if (action === "reset") {
      level = x = y = 0;
    } else {
      const next = clamp(level + (action === "in" ? 1 : -1), 0, ZOOM_LEVELS.length - 1);
      const ratio = ZOOM_LEVELS[next] / ZOOM_LEVELS[level];
      x *= ratio;
      y *= ratio;
      level = next;
    }
    paint();
  }

  function handleClick(event) {
    if (suppressClick && event.detail > 0 && viewport?.contains(event.target)) {
      const recentDrag = event.timeStamp - suppressClick.time <= 500;
      suppressClick = null;
      if (recentDrag) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    const button = event.target.closest?.(ACTION);
    if (!button || !map?.contains(button) || !viewport) return;
    event.preventDefault();
    if (button.getAttribute("aria-disabled") !== "true") zoom(button.dataset.playerCountryMapAction);
  }

  function handleKeyDown(event) {
    if (!viewport?.contains(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = {
      ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
    }[event.key];
    if (direction && level > 0) {
      event.preventDefault();
      x += direction[0] * KEY_PAN_STEP;
      y += direction[1] * KEY_PAN_STEP;
      paint();
    } else if (event.key === "+" || event.key === "=" || event.key === "-" || event.key === "0") {
      event.preventDefault();
      zoom(event.key === "0" ? "reset" : event.key === "-" ? "out" : "in");
    }
  }

  function handleFocus(event) {
    if (!map?.contains(event.target) || !viewport) {
      lastFocus = null;
      return;
    }
    const button = event.target.closest?.(ACTION);
    const country = event.target.closest?.(COUNTRY);
    lastFocus = { element: event.target, action: button?.dataset.playerCountryMapAction, country: country?.dataset.playerCountry };
    if (!country || level === 0 || drag) return;
    const frame = viewport.getBoundingClientRect();
    const point = country.querySelector(".player-terminal-country-marker")?.getBoundingClientRect();
    if (!point || !frame.width || !frame.height) return;
    const padding = 10;
    const centerX = point.left + point.width / 2;
    const centerY = point.top + point.height / 2;
    x += (clamp(centerX, frame.left + padding, frame.right - padding) - centerX) / frame.width;
    y += (clamp(centerY, frame.top + padding, frame.bottom - padding) - centerY) / frame.height;
    paint();
  }

  function handlePointerDown(event) {
    suppressClick = null;
    if (!viewport?.contains(event.target) || level === 0 || event.button !== 0 || !event.isPrimary) return;
    const { width, height } = viewport.getBoundingClientRect();
    if (!width || !height) return;
    drag = { viewport, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x, y, width, height, moved: false };
  }

  function handlePointerMove(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.viewport.setPointerCapture?.(event.pointerId);
      drag.viewport.classList.add("is-panning");
    }
    event.preventDefault();
    x = drag.x + dx / drag.width;
    y = drag.y + dy / drag.height;
    paint();
  }

  function handlePointerEnd(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved && event.type === "pointerup") suppressClick = { time: event.timeStamp };
    retireDrag();
  }

  const unbind = terminal?.subscribeShellRender?.(refresh);
  const Observer = owner.defaultView?.MutationObserver;
  const observer = unbind || !Observer ? null : new Observer(refresh);
  observer?.observe(mount, { childList: true, subtree: true });
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("keydown", handleKeyDown);
  owner.addEventListener("focusin", handleFocus);
  mount.addEventListener("pointerdown", handlePointerDown);
  mount.addEventListener("pointermove", handlePointerMove, { passive: false });
  mount.addEventListener("pointerup", handlePointerEnd);
  mount.addEventListener("pointercancel", handlePointerEnd);
  refresh();

  return {
    refresh,
    destroy() {
      retireDrag();
      observer?.disconnect();
      unbind?.();
      mount.removeEventListener("click", handleClick, true);
      mount.removeEventListener("keydown", handleKeyDown);
      owner.removeEventListener("focusin", handleFocus);
      mount.removeEventListener("pointerdown", handlePointerDown);
      mount.removeEventListener("pointermove", handlePointerMove);
      mount.removeEventListener("pointerup", handlePointerEnd);
      mount.removeEventListener("pointercancel", handlePointerEnd);
    },
  };
}
