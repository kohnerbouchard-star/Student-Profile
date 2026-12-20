import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { release } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [sourceDirectory, evidenceDirectory, mode, expectedFile] = process.argv.slice(2);
assert.ok(sourceDirectory && evidenceDirectory && ["capture", "compare"].includes(mode),
  "Usage: node capture-baseline.mjs SOURCE_ROOT EVIDENCE_DIR capture|compare [EXPECTED_JSON]");
const sourceRoot = path.resolve(sourceDirectory);
const evidenceRoot = path.resolve(evidenceDirectory);
const expected = mode === "compare"
  ? JSON.parse(await readFile(expectedFile ?? new URL("./baseline.json", import.meta.url), "utf8"))
  : null;

function load(relativePath) {
  return import(pathToFileURL(path.join(sourceRoot, relativePath)));
}

const { chromium } = await load("node_modules/playwright/index.mjs");
const { version: playwright } = JSON.parse(await readFile(path.join(sourceRoot, "node_modules/playwright/package.json"), "utf8"));
const { startAdminV2FixtureServer, createAdminV2FixtureSession, ADMIN_V2_FIXTURE_GAME_ID } =
  await load("scripts/admin-v2-browser-fixture-server.mjs");
const syntheticClock = "2026-12-10T01:00:00.000Z";
const previewMarketModule = await readFile(path.join(sourceRoot, "player-terminal/src/data/preview-data.js"), "utf8");
const previewMarketWithDatedObservations = previewMarketModule + `
const asset = previewData.market.assets[0];
const start = Date.parse("2026-12-10T00:00:00.000Z");
asset.history = Array.from({ length: 30 }, (_, index) => ({
  tickIndex: index + 1,
  price: 173.2 + (index % 4) * 0.6 + index * 0.35,
  createdAt: new Date(start + (index < 12 ? index : index + 1) * 60_000).toISOString(),
}));
`;
const scenarios = [
  { name: "admin-overview", route: "/admin/v2.html?fixture=ready&game=" + ADMIN_V2_FIXTURE_GAME_ID + "#overview", heading: "Overview" },
  { name: "player-dashboard", route: "/player-terminal/index.html?preview=1#dashboard", selector: "main .player-terminal-dashboard-page" },
  { name: "player-market", route: "/player-terminal/index.html?preview=1#market", heading: "Market Terminal" },
];
const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];
const environment = {
  playwright, platform: process.platform, cpu: process.arch, osRelease: release(), node: process.version,
  syntheticClock, locale: "en-US", timezone: "Asia/Seoul",
  animations: "disabled", reducedMotion: "reduce", colorScheme: "dark",
};

await mkdir(evidenceRoot, { recursive: true });
const fixture = await startAdminV2FixtureServer({ repositoryRoot: sourceRoot });
let browser;
try {
  browser = await chromium.launch();
  environment.chromium = browser.version();
  if (expected) {
    for (const [key, value] of Object.entries(environment)) {
      assert.equal(value, expected[key], `Visual comparison requires matching ${key}`);
    }
  }
  const expectedScreens = new Map(expected?.evidence.map((sample) => [sample.file, sample.sha256]));
  const evidence = [];
  for (const scenario of scenarios) {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 1,
        hasTouch: viewport.width <= 390,
        isMobile: viewport.width <= 390,
          locale: environment.locale,
          timezoneId: environment.timezone,
          colorScheme: environment.colorScheme,
          reducedMotion: environment.reducedMotion,
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", (route) => {
          const request = route.request();
          const url = new URL(request.url());
          if (url.origin !== fixture.origin || !["GET", "HEAD"].includes(request.method())) {
            return route.abort("blockedbyclient");
          }
          if (scenario.name === "player-market" && url.pathname === "/player-terminal/src/data/preview-data.js") {
            return route.fulfill({ contentType: "text/javascript", body: previewMarketWithDatedObservations });
          }
          return route.continue();
        });
        if (scenario.name.startsWith("admin-")) {
          await context.addCookies([
            { name: "admin-v2-scenario", url: fixture.origin, value: "ready", sameSite: "Lax" },
            { name: "admin-v2-run", url: fixture.origin, value: "frd-visual-" + viewport.width, sameSite: "Lax" },
          ]);
          await context.addInitScript(({ session, deviceId }) => {
            sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
            localStorage.setItem("econovaria.device.v1", deviceId);
          }, { session: createAdminV2FixtureSession(), deviceId: "a0000000-0000-4000-8000-00000000000a" });
        } else {
          await context.addInitScript(() => {
            globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = { usePreviewData: true, preserveProductSurface: true };
          });
        }
        const page = await context.newPage();
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));
        await page.clock.setFixedTime(new Date(syntheticClock));
        await page.goto(new URL(scenario.route, fixture.origin).href);
        if (scenario.heading) {
          await page.getByRole("main").getByRole("heading", { name: scenario.heading, exact: true }).waitFor();
        } else {
          await page.locator(scenario.selector).waitFor();
        }
        if (scenario.name === "admin-overview") {
          await page.locator("#adminSessionGate").waitFor({ state: "detached" });
          await page.locator('[data-admin-v2-state="ready"]').first().waitFor({ state: "attached" });
          assert.match(await page.getByRole("main").innerText(), /32/);
        }
        if (scenario.name === "player-market") {
          const chart = page.locator(".player-terminal-chart-line");
          await chart.waitFor({ state: "attached" });
          assert.ok(await chart.evaluate((line) => line.getTotalLength()) > 0, "Market needs actual plotted observations");
          assert.match(await page.locator("[data-player-market-chart-coverage]").innerText(), /30 recorded observations.*1 gap/);
        }
        const layout = await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled(Array.from(document.images, (image) => image.decode()));
          return {
            clientWidth: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
            fontFamily: getComputedStyle(document.querySelector("main")).fontFamily,
            imageCount: document.images.length,
            dpr: devicePixelRatio,
          };
        });
        assert.deepEqual(pageErrors, []);
        assert.equal(layout.clientWidth, viewport.width);
        layout.hasHorizontalOverflow = layout.scrollWidth > viewport.width + 1 || layout.bodyWidth > viewport.width + 1;
        const filename = `${scenario.name}-${viewport.width}x${viewport.height}.png`;
        const screenshot = await page.screenshot({ animations: environment.animations, caret: "hide", scale: "css" });
        const target = path.join(evidenceRoot, filename);
        const sha256 = createHash("sha256").update(screenshot).digest("hex");
        await writeFile(target, screenshot, { flag: "wx" });
        if (expected && expectedScreens.get(filename) !== sha256) {
          console.error(`Screenshot changed: ${filename}`);
          process.exitCode = 1;
        }
        evidence.push({ file: filename, sha256, layout });
        console.log(JSON.stringify({ file: filename, sha256, ...layout }));
      } finally {
        await context.close();
      }
    }
  }
  if (expected) assert.equal(evidence.length, expectedScreens.size, "Screenshot inventory changed.");
  const receipt = { ...environment, evidence };
  await writeFile(path.join(evidenceRoot, mode + ".json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
} finally {
  await browser?.close();
  await fixture.close();
}
