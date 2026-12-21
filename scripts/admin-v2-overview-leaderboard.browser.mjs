import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_KOREAN_PLAYER_NAME,
  ADMIN_V2_FIXTURE_SECOND_GAME_ID,
  ADMIN_V2_FIXTURE_SECOND_GAME_NAME,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const SCENARIO = "overview-leaderboard";
const FILTER = "경제 심화";
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const DASHBOARD_PATH = `/games/${ADMIN_V2_FIXTURE_GAME_ID}/dashboard`;
const PROFILES = [
  { viewport: { width: 320, height: 568 } },
  { viewport: { width: 768, height: 1024 }, hasTouch: true },
  { viewport: { width: 1024, height: 768 }, hasTouch: true },
  { viewport: { width: 1024, height: 540 } },
];

async function holdRefresh(page, refresh, search, after, { checkFocus = true } = {}) {
  let resume;
  const held = new Promise((resolve) => { resume = resolve; });
  await page.route(`**/proxy${DASHBOARD_PATH}`, async (route) => {
    await held;
    await route.continue();
  }, { times: 1 });
  await refresh();
  await page.locator('.admin-overview-route[data-admin-v2-state="refreshing"]').waitFor();
  try {
    assert.equal(await search.inputValue(), FILTER, "The active leaderboard query changed while the read was pending");
    if (checkFocus) {
      await search.focus();
      await search.evaluate((input) => input.setSelectionRange(1, 4, "forward"));
    }
  } finally {
    resume();
  }
  await page.locator(`.admin-overview-route[data-admin-v2-state="${after}"]`).waitFor();
  if (checkFocus) {
    assert.deepEqual(await search.evaluate((input) => [
      input.ownerDocument.activeElement === input, input.selectionStart, input.selectionEnd,
    ]), [true, 1, 4], "The replacement search field did not recover keyboard focus and selection");
  }
}

export async function verifyOverviewLeaderboard({ browser, fixture, evidenceDirectory }) {
  const checks = [];
  for (const { viewport, hasTouch = false } of PROFILES) {
    const context = await browser.newContext({ viewport, hasTouch, reducedMotion: "reduce", colorScheme: "dark" });
    const errors = [];
    const failedReads = [];
    let page;
    try {
      const runId = randomUUID();
      await context.addCookies([
        { name: "admin-v2-scenario", value: SCENARIO, url: fixture.origin, sameSite: "Lax" },
        { name: "admin-v2-run", value: runId, url: fixture.origin, sameSite: "Lax" },
      ]);
      await context.addInitScript(({ session, deviceId }) => {
        sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
        localStorage.setItem("econovaria.device.v1", deviceId);
      }, { session: createAdminV2FixtureSession(SCENARIO), deviceId: DEVICE_ID });
      page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => {
        if (response.status() >= 400) failedReads.push([response.status(), new URL(response.url()).pathname]);
      });
      await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#overview`);
      const region = page.getByRole("region", { name: /Net worth standing|Player standing/u });
      const search = region.getByRole("searchbox", { name: "Filter leaderboard" });
      const match = region.getByRole("rowheader", { name: ADMIN_V2_FIXTURE_KOREAN_PLAYER_NAME, exact: true });
      const other = region.getByRole("rowheader", { name: "Jordan Kim", exact: true });
      const refresh = page.getByRole("button", { name: "Refresh overview", exact: true });
      const activate = (control) => hasTouch ? control.tap() : control.click();
      const refreshOverview = () => activate(refresh);
      await match.waitFor();
      await other.waitFor();
      await region.getByRole("heading", { name: "Net worth standing", exact: true }).waitFor();
      await activate(region.getByRole("button", { name: "Sort by Rank, ascending", exact: true }));
      await activate(region.getByRole("button", { name: "Sort by Rank, descending", exact: true }));
      const rankSort = () => region.getByRole("columnheader", { name: /Sort by Rank/u }).getAttribute("aria-sort");
      assert.equal(await rankSort(), "descending");
      assert.deepEqual(await region.locator("th[scope=\"row\"] .admin-data-table__record-value").allTextContents(), ["Jordan Kim", ADMIN_V2_FIXTURE_KOREAN_PLAYER_NAME]);
      await search.fill(FILTER.normalize("NFD"));
      assert.equal(await other.count(), 0, "The filter did not match an equivalent decomposed Hangul query");
      await search.fill(FILTER);
      assert.equal(await other.count(), 0, "The loaded leaderboard did not apply the Korean filter");

      await holdRefresh(page, refreshOverview, search, "ready");
      await region.getByText("2,345 ECO", { exact: true }).waitFor();
      assert.equal(await other.count(), 0);
      const sortAfterRefresh = await rankSort();

      await holdRefresh(page, refreshOverview, search, "stale");
      await match.waitFor();
      assert.equal(await search.inputValue(), FILTER);
      assert.equal(await other.count(), 0);
      const sortWhileStale = await rankSort();
      assert.equal(await region.getByText("No ranked players yet", { exact: true }).count(), 0);
      if (evidenceDirectory) await page.screenshot({ path: path.join(evidenceDirectory, `stale-${viewport.width}x${viewport.height}.png`) });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      const table = region.locator(".admin-data-table__scroll");
      assert.equal(await table.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true,
        "Leaderboard records must fit without horizontal scrolling");
      if (viewport.width === 320) {
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        try {
          const textLines = await table.evaluate((element) => {
            const range = new Range();
            const nodes = element.querySelectorAll("thead th:first-child button, tbody tr:first-child .admin-data-table__record-label");
            return [...nodes].map((node) => {
              const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
              const lines = new Set();
              while (walker.nextNode()) {
                if (!walker.currentNode.textContent.trim()) continue;
                range.selectNodeContents(walker.currentNode);
                for (const rect of range.getClientRects()) if (rect.width) lines.add(rect.top);
              }
              return lines.size;
            });
          });
          assert.deepEqual(textLines, [1, 1, 1, 1, 1], "Enlarged sort and record labels should stay intact on a phone");
          assert.equal(await table.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true);
        } finally {
          await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        }
      }
      const sort = region.getByRole("button", { name: /^Sort by Player/u });
      await sort.press("Enter");
      assert.equal(await sort.evaluate((element) => element === document.activeElement), true);

      const retry = page.locator(".admin-stale-state").getByRole("button", { name: "Retry", exact: true });
      const retryLineCount = await retry.evaluate((button) => {
        const label = document.createRange();
        label.selectNodeContents(button);
        return new Set([...label.getClientRects()].map((rect) => rect.top)).size;
      });
      assert.equal(retryLineCount, 1, "Retry label must fit on one line");
      await holdRefresh(page, () => activate(retry), search, "ready");
      await region.getByText("3,456 ECO", { exact: true }).waitFor();
      await search.fill("No matching fixture player");
      await region.getByText("No players match this search", { exact: true }).waitFor();
      assert.equal(await region.getByText("No ranked players yet", { exact: true }).count(), 0);
      await search.fill(FILTER);

      await holdRefresh(page, refreshOverview, search, "ready", { checkFocus: false });
      await region.getByText("We couldn’t load the leaderboard", { exact: true }).waitFor();
      assert.equal(await search.count(), 0);
      await refreshOverview();
      await region.getByText("No ranked players yet", { exact: true }).waitFor();
      assert.equal(await search.inputValue(), FILTER, "A partial read discarded the active class filter");

      await holdRefresh(page, refreshOverview, search, "ready");
      await match.waitFor();
      await refreshOverview();
      const settled = page.locator('.admin-overview-route:is([data-admin-v2-state="failed"], [data-admin-v2-state="stale"])');
      await settled.waitFor();
      assert.deepEqual({
        sortAfterRefresh,
        sortWhileStale,
        statusAfterDenial: await settled.getAttribute("data-admin-v2-state"),
        visiblePriorClassRows: await match.count(),
      }, {
        sortAfterRefresh: "descending",
        sortWhileStale: "descending",
        statusAfterDenial: "failed",
        visiblePriorClassRows: 0,
      });
      const deniedMessage = page.getByText(/You do not have permission/u);
      await deniedMessage.waitFor();
      assert.equal(await deniedMessage.evaluate((message) => {
        const bounds = message.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= window.innerHeight;
      }), true, "The access denial should be visible without scrolling past other controls");
      assert.equal(await search.count(), 0);
      if (evidenceDirectory) await page.screenshot({ path: path.join(evidenceDirectory, `denied-${viewport.width}x${viewport.height}.png`) });

      const openNavigation = page.getByRole("button", { name: "Open navigation", exact: true });
      if (await openNavigation.isVisible()) await activate(openNavigation);
      await activate(page.getByRole("button", { name: /^Select game,/u }));
      await activate(page.getByRole("button", { name: new RegExp(ADMIN_V2_FIXTURE_SECOND_GAME_NAME) }));
      await page.getByRole("heading", { name: ADMIN_V2_FIXTURE_SECOND_GAME_NAME, exact: true }).waitFor();
      await region.getByRole("rowheader", { name: "Second class Player", exact: true }).waitFor();
      assert.equal(await search.inputValue(), "", "The previous class's filter carried over after class selection");
      assert.equal(await rankSort(), "none", "The previous class's ordering carried over after class selection");
      assert.equal(await match.count(), 0, "The previous class's row carried over after class selection");
      assert.deepEqual(errors, []);
      assert.deepEqual(failedReads, [503, 403].map((status) => [status, `/functions/v1/web-session-api/proxy${DASHBOARD_PATH}`]));
      const reads = fixture.requestsFor(runId).filter((request) => request.pathname.endsWith("/dashboard"));
      assert.deepEqual(reads.map(({ gameId, method }) => [gameId, method]), [
        ...Array.from({ length: 8 }, () => [ADMIN_V2_FIXTURE_GAME_ID, "GET"]),
        [ADMIN_V2_FIXTURE_SECOND_GAME_ID, "GET"],
      ]);
      checks.push({ viewport, hasTouch, status: "passed", scopedDashboardReads: reads.length });
    } catch (error) {
      if (page && evidenceDirectory) await page.screenshot({ path: path.join(evidenceDirectory, `failure-${viewport.width}x${viewport.height}.png`) });
      console.error(JSON.stringify({ viewport, errors, failedReads,
        redirectReason: page ? new URL(page.url()).searchParams.get("reason") : null }));
      throw error;
    } finally {
      await context.close();
    }
  }
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { chromium, webkit } = await import("playwright");
  const evidenceDirectory = process.env.ADMIN_V2_EVIDENCE_DIR;
  if (evidenceDirectory) await mkdir(evidenceDirectory, { recursive: true });
  const fixture = await startAdminV2FixtureServer();
  let browser;
  try {
    const webkitExecutable = process.env.ADMIN_V2_WEBKIT_EXECUTABLE_PATH;
    browser = webkitExecutable ? await webkit.launch({ executablePath: webkitExecutable }) : await chromium.launch();
    const checks = await verifyOverviewLeaderboard({ browser, fixture, evidenceDirectory });
    if (evidenceDirectory) await writeFile(path.join(evidenceDirectory, "leaderboard-results.json"), JSON.stringify(checks, null, 2) + "\n");
    console.log(JSON.stringify(checks));
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
