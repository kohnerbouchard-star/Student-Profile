import { escapeHtml } from "../core/format.js";
import { ECONOVARIA_COUNTRY_REGIONS, ECONOVARIA_MAP_SIZE, countryRegionPath } from "../data/map-regions.js";

const MAP_ASSET = "./assets/images/econovaria-world-map.png";
const MAP_VIEWBOX = `0 0 ${ECONOVARIA_MAP_SIZE.width} ${ECONOVARIA_MAP_SIZE.height}`;
const MAPPED_IDS = new Set(ECONOVARIA_COUNTRY_REGIONS.map(({ id }) => id));
const publicCountryId = (value) => typeof value === "string" && /^[A-Za-z]+$/u.test(value) ? value.toLowerCase() : "";

function readMappedCountries(countries) {
  const mapped = new Map();
  const duplicates = new Set();
  for (const country of Array.isArray(countries) ? countries : []) {
    const id = publicCountryId(country?.id);
    if (!MAPPED_IDS.has(id) || duplicates.has(id)) continue;
    if (mapped.has(id)) {
      duplicates.add(id);
      mapped.delete(id);
      continue;
    }
    mapped.set(id, country);
  }
  return mapped;
}

function renderCountryMarker(region, world) {
  const position = `translate(${Number(region.centroid[0])} ${Number(region.centroid[1])})`;
  const dots = '<circle r="10"></circle><circle r="3.2"></circle>';
  if (world) return `<g transform="${position}"><g class="player-terminal-country-marker">${dots}</g></g>`;
  return `<g class="player-terminal-country-marker" transform="${position}">${dots}</g>`;
}

function renderCountryOverlay(countryById, playerCountryId, world = false) {
  const glowId = world ? "playerWorldCountryGlow" : "playerCountryGlow";
  const semantics = world && !countryById.size ? 'aria-hidden="true"' : 'aria-label="Interactive country map" role="group"';
  const layers = ECONOVARIA_COUNTRY_REGIONS.map((region) => {
    const liveCountry = countryById.get(region.id);
    const path = countryRegionPath(region.polygons);
    if (world && !liveCountry) return `<path class="player-terminal-country-outline" d="${path}" aria-hidden="true"></path>`;
    const countryId = liveCountry?.id || region.id;
    const countryName = liveCountry?.name || region.name;
    const tone = liveCountry?.tone || "cyan";
    const isHome = String(countryId) === String(playerCountryId);
    return `<g class="player-terminal-country-region is-${escapeHtml(tone)}${isHome ? " is-home-country" : ""}" data-player-country="${escapeHtml(countryId)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(countryName)} ${world ? "details" : "intelligence"}"><title>${escapeHtml(countryName)}</title><path class="player-terminal-country-hit" d="${path}"></path><path class="player-terminal-country-fill" d="${path}" style="--country-color:${escapeHtml(region.color)}"></path><path class="player-terminal-country-border" d="${path}" style="--country-color:${escapeHtml(region.color)}"></path>${renderCountryMarker(region, world)}</g>`;
  }).join("");
  return `<svg class="player-terminal-country-overlay" viewBox="${MAP_VIEWBOX}" preserveAspectRatio="xMidYMid meet" ${semantics}><defs><filter id="${glowId}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2" result="blur"></feGaussianBlur><feMerge><feMergeNode in="blur"></feMergeNode><feMergeNode in="SourceGraphic"></feMergeNode></feMerge></filter></defs>${layers}</svg>`;
}

function renderMapLayers(countryById, playerCountryId, world = false) {
  return `<img class="player-terminal-world-map" src="${MAP_ASSET}" alt="Map of the nations of Econovaria" draggable="false" /><div class="player-terminal-world-vignette" aria-hidden="true"></div>${renderCountryOverlay(countryById, playerCountryId, world)}`;
}

export function renderDashboardCountryMapLayers(countries, playerCountryId) {
  const rows = new Map((Array.isArray(countries) ? countries : []).filter(Boolean)
    .map((country) => [String(country.id).toLowerCase(), country]));
  return renderMapLayers(rows, playerCountryId);
}

export function renderWorldCountryMap({ countries, playerCountryId } = {}) {
  const rows = readMappedCountries(countries);
  for (const [key, country] of rows) {
    if (country.availability !== undefined && country.availability !== "available") rows.delete(key);
  }
  const homeId = rows.get(publicCountryId(playerCountryId))?.id;
  const layers = renderMapLayers(rows, homeId, true);
  const available = rows.size > 0;
  return `<figure class="player-terminal-world-country-map" data-player-country-map="world">
    <div class="player-terminal-command-map player-terminal-world-map-viewport"${available ? ' data-player-country-map-viewport tabindex="0" role="group" aria-label="Map viewport" aria-describedby="world-map-viewport-guide"' : ""}>
      <div data-player-country-map-stage>${layers}</div>
    </div>
    ${available ? `<figcaption>
      <div class="player-terminal-world-map-controls" data-player-country-map-controls role="group" aria-label="Map controls" hidden>
        <button type="button" data-player-country-map-action="out" aria-label="Zoom out" aria-disabled="true">−</button>
        <button type="button" data-player-country-map-action="in" aria-label="Zoom in">+</button>
        <button type="button" data-player-country-map-action="reset" aria-label="Reset map view" aria-disabled="true">Reset</button>
        <output data-player-country-map-scale aria-label="Map zoom" aria-live="polite">100%</output>
      </div>
      <p id="world-map-viewport-guide">Open a highlighted country to see its details.<span data-player-country-map-guide hidden> Zoom in, then drag or use the arrow keys to move.</span></p>
    </figcaption>` : '<figcaption><p>Country details are unavailable on this map.</p></figcaption>'}
  </figure>`;
}
