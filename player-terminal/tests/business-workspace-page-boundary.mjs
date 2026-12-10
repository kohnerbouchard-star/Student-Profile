import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  renderBusinessProductionIntents,
  renderBusinessWorkspacePage,
} from "../src/pages/business-workspace-page.js";

const businessKey = `biz_${"a".repeat(32)}`;
const readyProductKey = `bpr_${"1".repeat(32)}`;
const blockedProductKey = `bpr_${"2".repeat(32)}`;
const base = {
  capabilities: {
    actions: { businessProduction: true },
    endpointKeys: null,
  },
  business: {
    company: { id: businessKey },
    products: [
      { id: readyProductKey, name: "Ready Widget" },
      { id: blockedProductKey, name: "Blocked Widget" },
    ],
    productionReadiness: [],
  },
};

const blocked = structuredClone(base);
blocked.business.productionReadiness = [
  {
    productKey: blockedProductKey,
    productName: "Blocked Widget",
    recipeKey: "recipe-blocked-widget-v1",
    nextRunReady: false,
    maxRunnableUnits: 8,
  },
];
const blockedHtml = renderBusinessProductionIntents(blocked);
assert.match(blockedHtml, /data-business-production-intent="blocked"/u);
assert.match(blockedHtml, /No runnable production intent/u);
assert.doesNotMatch(blockedHtml, /data-player-form="business-manufacturing-start"/u);
assert.doesNotMatch(blockedHtml, /Blocked Widget/u, "Blocked products belong in readiness evidence, not an enabled intent.");

const ready = structuredClone(base);
ready.business.productionReadiness = [
  {
    productKey: readyProductKey,
    productName: "Ready Widget",
    recipeKey: "recipe-ready-widget-v1",
    nextRunReady: true,
    maxRunnableUnits: 6,
  },
  {
    productKey: blockedProductKey,
    productName: "Blocked Widget",
    recipeKey: "recipe-blocked-widget-v1",
    nextRunReady: false,
    maxRunnableUnits: 20,
  },
];
const readyHtml = renderBusinessProductionIntents(ready);
assert.match(readyHtml, /data-business-production-intent="ready"/u);
assert.match(readyHtml, /data-player-form="business-manufacturing-start"/u);
assert.match(readyHtml, new RegExp(`name="productKey"[^>]+value="${readyProductKey}"`, "u"));
assert.match(readyHtml, /name="quantity"[^>]+min="1"[^>]+max="6"[^>]+value="6"/u);
assert.match(readyHtml, /Start Ready Widget/u);
assert.doesNotMatch(readyHtml, /Blocked Widget/u);
assert.doesNotMatch(readyHtml, /max="10000"/u);

const largerRun = structuredClone(ready);
largerRun.business.productionReadiness[0].maxRunnableUnits = 18;
const largerRunHtml = renderBusinessProductionIntents(largerRun);
assert.match(largerRunHtml, /name="quantity"[^>]+min="1"[^>]+max="18"[^>]+value="10"/u);

const invalidMaximum = structuredClone(ready);
invalidMaximum.business.productionReadiness[0].maxRunnableUnits = 0;
const invalidMaximumHtml = renderBusinessProductionIntents(invalidMaximum);
assert.match(invalidMaximumHtml, /data-business-production-intent="blocked"/u);
assert.doesNotMatch(invalidMaximumHtml, /business-manufacturing-start/u);

const routeSource = await readFile(new URL("../src/core/route-renderer.js", import.meta.url), "utf8");
const pageSource = await readFile(new URL("../src/pages/business-workspace-page.js", import.meta.url), "utf8");
const sectionsSource = await readFile(new URL("../src/pages/business-workspace-sections.js", import.meta.url), "utf8");
const controlsSource = await readFile(new URL("../src/pages/business-production-controls.js", import.meta.url), "utf8");
assert.match(routeSource, /business-workspace\.js/u);
assert.doesNotMatch(routeSource, /STOCKROOM_ORDER/u);
assert.doesNotMatch(routeSource, /function production\(/u);
assert.doesNotMatch(routeSource, /max="10000"/u);
assert.match(controlsSource, /nextRunReady !== true/u);
assert.match(controlsSource, /maxRunnableUnits/u);
assert.match(pageSource, /renderBusinessProductionIntents/u);
assert.doesNotMatch(pageSource, /(?:indexOf|slice)\(/u);
assert.doesNotMatch(sectionsSource, /PAGE_RENDERERS|ROUTE_TITLES|max="10000"/u);

ready.business.configured = true;
ready.business.operations = { employees: 0, output: 0, backlog: 0 };
const workspace = renderBusinessWorkspacePage(ready);
assert.equal(workspace.split('data-business-production-intent="ready"').length - 1, 1);
assert.equal(workspace.split('data-business-manufacturing-jobs').length - 1, 1);
assert.equal(workspace.split('data-endpoint="businessManufacturingStart"').length - 1, 1);
assert.match(workspace, /data-business-production-intent="ready"[\s\S]*data-business-manufacturing-jobs/u);

const stockroomNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const costCases = [
  { averageUnitCost: 0.0049, costCurrencyCode: "ECO", expected: `ECO ${stockroomNumber.format(0.0049)}` },
  { averageUnitCost: 0, costCurrencyCode: "ECO", expected: `ECO ${stockroomNumber.format(0)}` },
  { averageUnitCost: 1250.0049, costCurrencyCode: "C_CLASS", expected: `C_CLASS ${stockroomNumber.format(1250.0049)}` },
  { averageUnitCost: 0.0049, costCurrencyCode: null, expected: "Cost unavailable" },
  { averageUnitCost: 0.0049, costCurrencyCode: "invalid currency", expected: "Cost unavailable" },
  { averageUnitCost: null, costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: undefined, costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: "0.0049", costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: -0.0049, costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: 0.00001, costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: 100000000000000, averageUnitCostDecimal: "99999999999999.9999", costCurrencyCode: "ECO",
    expected: `ECO ${stockroomNumber.format("99999999999999.9999")}` },
  { averageUnitCost: 0, averageUnitCostDecimal: "0.0000", costCurrencyCode: "ECO", expected: `ECO ${stockroomNumber.format(0)}` },
  { averageUnitCost: 0, averageUnitCostDecimal: null, costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: 0, averageUnitCostDecimal: "0.00001", costCurrencyCode: "ECO", expected: "Cost unavailable" },
  { averageUnitCost: 0.0049, averageUnitCostDecimal: "0.0049", costCurrencyCode: null, expected: "Cost unavailable" },
];
const stocked = structuredClone(ready);
stocked.resourceStatus = { businessStockroom: { state: "ready" } };
stocked.businessStockroom = {
  locations: [{ locationKey: "warehouse", quantityOwned: costCases.length, quantityAvailable: costCases.length }],
  items: costCases.map(({ expected, ...cost }, index) => ({
    itemKey: `itm_${(index + 1).toString(16).repeat(32)}`, locationKey: "warehouse", name: `Fixture item ${index + 1}`,
    quantityOwned: 1, quantityReserved: 0, quantityAvailable: 1, ...cost,
  })),
};
const stockedWorkspace = renderBusinessWorkspacePage(stocked);
const renderedCosts = [...stockedWorkspace.matchAll(/<dt>AVG UNIT COST<\/dt><dd>([^<]*)<\/dd>/gu)].map(([, value]) => value);
assert.deepEqual(renderedCosts, costCases.map(({ expected }) => expected));

process.stdout.write("Business workspace page boundary and production intent enforcement passed.\n");
