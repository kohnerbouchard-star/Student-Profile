import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const place = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(place, "../../../../../..");
const mount = "/docs/operations/evidence/frontend-redesign/frd-003/player/index.html";
const dependencyRoot = resolve(process.env.ECONOVARIA_REFERENCE_PLAYWRIGHT_ROOT || root);
const require = createRequire(resolve(dependencyRoot, "package.json"));
const { chromium } = require("playwright");
assert.ok(process.argv[2], "Pass a directory for the visual captures.");
const out = resolve(process.argv[2]);
const types = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".png": "image/png", ".webp": "image/webp" };
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const absolute = resolve(root, "." + path);
  if (request.method !== "GET" || !absolute.startsWith(root + sep) || !types[extname(absolute)]) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(absolute);
    response.writeHead(200, { "Content-Type": types[extname(absolute)], "Content-Length": body.length });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});

await mkdir(out, { recursive: true });
await new Promise((done) => server.listen(0, "127.0.0.1", done));
let browser;
const results = [];
const failures = [];
try {
  browser = await chromium.launch();
  const url = `http://127.0.0.1:${server.address().port}${mount}`;
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "en-US" });
    page.on("pageerror", (error) => failures.push(String(error)));
    await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
    async function snap(name) {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
      });
      const metrics = await page.evaluate(() => {
        const chart = document.querySelector(".chart-frame svg");
        const main = document.querySelector("main");
        return {
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: innerWidth,
          chartBottom: chart?.getBoundingClientRect().bottom ?? null,
          mainOverflow: main.scrollWidth - main.clientWidth,
        };
      });
      assert.equal(metrics.documentWidth, metrics.viewportWidth, `${name} ${viewport.width} page overflow`);
      assert.equal(metrics.mainOverflow, 0, `${name} ${viewport.width} main overflow`);
      if (!name.endsWith("-review")) {
        const context = await page.locator(".class-context").boundingBox();
        assert.ok(context.y >= 0 && context.y + context.height < viewport.height);
      }
      if (name === "market" && viewport.width === 390) assert.ok(metrics.chartBottom < 770, "mobile chart should fit before bottom navigation");
      const filename = `${name}-${viewport.width}.png`;
      const png = await page.screenshot({ path: join(out, filename), animations: "disabled" });
      results.push({ filename, viewport, ...metrics, sha256: createHash("sha256").update(png).digest("hex") });
    }
    await page.goto(url + "#dashboard");
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    await snap("dashboard");
    await page.getByRole("link", { name: "View in Market" }).click();
    await page.getByRole("heading", { name: "Market", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => scrollY), 0);
    await snap("market");
    await page.getByRole("button", { name: "Last 24" }).click();
    await page.getByText("24 recorded observations").waitFor();
    assert.equal(await page.getByRole("button", { name: "Last 24" }).getAttribute("aria-pressed"), "true");
    await page.getByRole("searchbox").fill("aurora");
    assert.equal(await page.locator(".asset-row").count(), 1);
    await page.getByRole("button", { name: /Aurora Spire Research/ }).click();
    await page.getByText("Recorded history unavailable").waitFor();
    await page.getByRole("searchbox").fill("");
    await page.getByRole("button", { name: /Northreach Fabrication/ }).click();
    assert.equal(await page.getByRole("button", { name: "Last 24" }).getAttribute("aria-pressed"), "true");
    await page.getByRole("spinbutton", { name: "Shares" }).fill("4");
    await page.getByRole("button", { name: "Review order" }).click();
    await page.getByRole("dialog").getByText("Buy 4 shares · B111111111111111").waitFor();
    assert.ok(await page.getByRole("button", { name: "Order unavailable" }).isDisabled());
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("spinbutton", { name: "Shares" }).inputValue(), "4");
    assert.equal(await page.getByRole("button", { name: "Review order" }).evaluate((el) => el === document.activeElement), true);
    await page.getByRole("button", { name: /Aurora Spire Research/ }).click();
    assert.equal(await page.getByRole("spinbutton", { name: "Shares" }).inputValue(), "");
    await page.getByRole("button", { name: /Northreach Fabrication/ }).click();
    assert.equal(await page.getByRole("spinbutton", { name: "Shares" }).inputValue(), "4");
    await page.locator('a[href="#contracts"]:visible').click();
    await page.getByRole("heading", { name: "Which shipment should leave first?" }).waitFor();
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.locator('input[name="response"]:checked').count(), 0);
    await snap("story-decision");
    await page.getByRole("radio", { name: /Keep the published order/ }).check();
    await page.getByLabel("Your reasoning").fill("The posted schedule is the same for everyone.");
    await page.getByRole("button", { name: "Review decision" }).click();
    await page.getByRole("dialog").getByText("Keep the published order").waitFor();
    assert.ok(await page.getByRole("button", { name: "Commit unavailable" }).isDisabled());
    await snap("story-review");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Pending", exact: true }).click();
    await page.getByRole("heading", { name: "Waiting for confirmation" }).waitFor();
    await snap("story-pending");
    await page.getByRole("button", { name: "Outcome" }).click();
    await page.getByRole("heading", { name: /Chronicle/ }).waitFor();
    await snap("story-outcome");
    await page.getByRole("button", { name: "Decision" }).click();
    assert.ok(await page.getByRole("radio", { name: /Keep the published order/ }).isChecked());
    assert.equal(await page.getByLabel("Your reasoning").inputValue(), "The posted schedule is the same for everyone.");
    await page.route("**/northreach-cargo-pier*.webp", (route) => route.abort());
    await page.reload();
    await page.getByText("Scene illustration unavailable.").waitFor();
    await page.getByRole("heading", { name: "Which shipment should leave first?" }).waitFor();
    await page.goto(url + "#unknown-reference-route");
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    const dashboardLinks = page.locator('.navigation a[href="#dashboard"]');
    assert.ok((await dashboardLinks.count()) > 0);
    assert.ok((await dashboardLinks.evaluateAll((links) => links.every((link) => link.getAttribute("aria-current") === "page"))));
    await page.close();
  }
  assert.deepEqual(failures, []);
  const receipt = { browser: browser.version(), node: process.version, os: process.platform, arch: process.arch, results };
  await writeFile(join(out, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  process.stdout.write(JSON.stringify(receipt, null, 2) + "\n");
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
