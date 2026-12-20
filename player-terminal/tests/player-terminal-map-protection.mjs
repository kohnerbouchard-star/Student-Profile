import assert from "node:assert/strict";
import { renderDashboardCountryMapLayers, renderWorldCountryMap } from "../src/components/world-country-map.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (relative) => readFile(path.join(root, relative), "utf8");
const sharedRouteFiles = [
  "css/routes/player-terminal-shared-layout.css",
  "css/routes/player-terminal-shared-cards.css",
  "css/routes/player-terminal-shared-lists.css",
  "css/routes/player-terminal-shared-states.css",
  "css/routes/player-terminal-shared-details.css",
  "css/routes/player-terminal-shared-responsive.css",
  "css/routes/player-terminal-shared-overlays.css"
];
const [mapSource, dashboardSource, rendererSource, appSource, foundationSource, sharedRouteSources, dashboardCss, mapCss, indexSource] = await Promise.all([
  read("src/data/map-regions.js"),
  read("src/pages/dashboard-page.js"),
  read("src/components/world-country-map.js"),
  read("src/app.js"),
  read("css/player-terminal-foundation.css"),
  Promise.all(sharedRouteFiles.map(read)),
  read("css/routes/player-terminal-dashboard.css"),
  read("css/routes/player-terminal-country-map.css"),
  read("index.html")
]);
const routeCss = sharedRouteSources.join("\n");
const countryIds = ["northreach", "yrethia", "thaloris", "solvend", "eldoran", "valerion", "lumenor", "xalvoria", "dravenlok", "syndalis"];
for (const countryId of countryIds) {
  if (!mapSource.includes(`\"id\":\"${countryId}\"`)) throw new Error(`Protected map region is missing: ${countryId}`);
}
const regionCount = (mapSource.match(/\{"id":"/g) || []).length;
if (regionCount !== countryIds.length) throw new Error(`Expected ${countryIds.length} protected map regions, found ${regionCount}.`);
for (const marker of ["ECONOVARIA_MAP_SIZE = Object.freeze({ width: 1672, height: 941 })", "ECONOVARIA_COUNTRY_REGIONS", "countryRegionPath", ".join(\" L\")} Z`"]) {
  if (!mapSource.includes(marker)) throw new Error(`Protected map geometry contract is missing: ${marker}`);
}
for (const marker of ["renderCountryOverlay", "ECONOVARIA_COUNTRY_REGIONS.map", "countryRegionPath(region.polygons)", "player-terminal-country-overlay", "playerCountryGlow", "player-terminal-country-region", "data-player-country", "role=\"button\"", "tabindex=\"0\"", "is-home-country", "./assets/images/econovaria-world-map.png"]) {
  if (!rendererSource.includes(marker)) throw new Error(`Protected map renderer contract is missing: ${marker}`);
}
for (const marker of ["keyboardCountry", "data-player-country", "closeTopOverlay"]) {
  if (!appSource.includes(marker)) throw new Error(`Protected map interaction contract is missing: ${marker}`);
}
if (/player-terminal-(?:command-map|world-map|country-|map-)/.test(foundationSource)) throw new Error("The Player shell foundation crossed into protected map ownership.");
const protectedSharedRouteMapSelector = /player-terminal-(?:command-map|world-map|country-(?:overlay|region|hit|fill|border|marker)|map-(?:hud|instruction|legend|footer|home|metrics))/;
if (protectedSharedRouteMapSelector.test(routeCss)) throw new Error("Shared route ownership crossed into protected map ownership.");
for (const marker of ["interactive-map chrome", ".player-terminal-map-hud", ".player-terminal-map-footer"]) {
  if (!dashboardCss.includes(marker)) throw new Error(`Dashboard map route owner is missing: ${marker}`);
}
for (const marker of [".player-terminal-country-overlay", ".player-terminal-country-hit", ".player-terminal-country-region:is(:hover, :focus-visible)", ".player-terminal-country-region.is-home-country"]) {
  if (!mapCss.includes(marker)) throw new Error(`Shared country map owner is missing: ${marker}`);
}
if (!dashboardSource.includes("renderDashboardCountryMapLayers(countries, session.countryId)")) throw new Error("Dashboard no longer renders the protected country map.");
if (/!important\b/u.test(mapCss)) throw new Error("Shared country map CSS must not introduce priority overrides.");
for (const destructivePattern of [/\.player-terminal-country-overlay\s*\{[^}]*display\s*:\s*none/s, /\.player-terminal-country-region\s*\{[^}]*pointer-events\s*:\s*none/s, /\.player-terminal-country-hit\s*\{[^}]*pointer-events\s*:\s*none/s]) {
  if (destructivePattern.test(dashboardCss + mapCss)) throw new Error(`Dashboard map route owner disables interaction: ${destructivePattern}`);
}
if (!sharedRouteFiles.every((file) => indexSource.includes(file))) throw new Error("Shared route ownership is not loaded by index.html.");
if (!indexSource.includes("css/routes/player-terminal-dashboard.css") || !indexSource.includes("css/routes/player-terminal-country-map.css")) throw new Error("Country map and Dashboard styles must load on the installed Terminal.");
for (const legacy of ["player-terminal-polish.css", "player-terminal-shell-compat.css", "player-terminal-route-compat.css"]) {
  if (indexSource.includes(legacy)) throw new Error(`Legacy map/cascade presentation is still loaded: ${legacy}`);
}
if (!rendererSource.includes("./assets/images/econovaria-world-map.png")) throw new Error("The protected Econovaria map asset is no longer referenced.");
const previewMap = renderDashboardCountryMapLayers([], "eldoran");
assert.equal((previewMap.match(/data-player-country="/gu) || []).length, 10, "Dashboard still renders its original authored map geometry.");
assert.match(previewMap, /is-home-country" data-player-country="eldoran"/u);
const exactMap = renderWorldCountryMap({
  playerCountryId: "ELDORAN",
  countries: [
    { id: "eldoran", name: "Eldoran <Capital>" },
    { id: "ELD", name: "Eldoran" },
    { id: "  valerion", name: "Valerion" },
    { id: "dravenloK", name: "Dravenlok" },
    { id: "northreach", name: "Northreach" },
    { id: "NORTHREACH", name: "Duplicate" },
    { id: "syndalis", availability: "unavailable" },
  ],
});
assert.deepEqual([...exactMap.matchAll(/data-player-country="([^"]+)"/gu)].map((match) => match[1]), ["eldoran"]);
assert.match(exactMap, /is-home-country" data-player-country="eldoran"/u);
assert.match(exactMap, /Eldoran &lt;Capital&gt;/u);
assert.equal((exactMap.match(/class="player-terminal-country-outline"/gu) || []).length, 9);
const staticMap = renderWorldCountryMap({ countries: [] });
assert.match(staticMap, /econovaria-world-map\.png/u);
assert.match(staticMap, /Country details are unavailable on this map/u);
assert.doesNotMatch(staticMap, /data-player-country="|data-player-country-map-action/u);

console.log(`Player map protection passed: ${countryIds.length} regions, geometry, renderer, keyboard hook, route-owned presentation, and interaction safety preserved without legacy CSS.`);
