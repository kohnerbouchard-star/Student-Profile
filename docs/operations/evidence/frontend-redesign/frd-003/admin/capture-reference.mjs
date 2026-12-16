import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { release } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [repo, output] = process.argv.slice(2);
assert.ok(repo && output, "Usage: node capture-reference.mjs REPOSITORY_ROOT EVIDENCE_DIRECTORY");
const moduleUrl = pathToFileURL(path.resolve(repo, "node_modules/playwright/index.mjs"));
const { chromium } = await import(moduleUrl.href);
const playwright = JSON.parse(await readFile(path.resolve(repo, "node_modules/playwright/package.json"), "utf8")).version;
const index = new URL("./index.html", import.meta.url);
await mkdir(output, { recursive: true });

const scenarios = [
  ["overview", "", "Overview"],
  ["overview", "?state=unavailable", "Overview"],
  ["players", "", "Players"],
  ["players", "?detail=player", "Players"],
  ["attendance", "", "Attendance"],
  ["attendance", "?state=locked", "Attendance"],
  ["contracts", "", "Contracts"],
  ["contracts", "?detail=contract", "Contracts"],
  ["contracts", "?detail=contract-ko", "Contracts"],
];
const viewports = [{ width: 1366, height: 768 }, { width: 390, height: 844 }];
const browser = await chromium.launch();
const screenshots = [];
const interactionChecks = [];
try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport, locale: "en-US", timezoneId: "Asia/Seoul", deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(/^https?:\/\//, (route) => route.abort());
    for (const [route, variant, title] of scenarios) {
      await page.goto(`${index.href}${variant}#${route}`);
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const widths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }));
      assert.ok(widths.document <= widths.viewport, `${route}${variant} overflow at width ${viewport.width}`);
      const file = `${route}${variant.replace(/[?=]/g, "-")}-${viewport.width}x${viewport.height}.png`;
      const bytes = await page.screenshot({ path: path.join(output, file), animations: "disabled", fullPage: true });
      screenshots.push({ file, width: viewport.width, height: viewport.height, documentWidth: widths.document,
        sha256: createHash("sha256").update(bytes).digest("hex") });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }

  const page = await browser.newPage({ viewport: viewports[1], locale: "en-US", timezoneId: "Asia/Seoul" });
  await page.route(/^https?:\/\//, (route) => route.abort());
  await page.goto(`${index.href}#overview`);
  await page.getByRole("button", { name: "Open navigation" }).press("Enter");
  await page.getByRole("dialog", { name: "Admin navigation" }).getByRole("link", { name: "Players" }).press("Enter");
  await page.getByRole("heading", { name: "Players", exact: true }).waitFor();
  const search = page.getByRole("searchbox", { name: "Search roster" });
  await search.fill("Alexandra");
  await page.getByRole("button", { name: /Alexandra Montgomery/ }).press("Enter");
  await page.getByRole("heading", { name: /Alexandra Montgomery/ }).waitFor();
  await page.getByRole("button", { name: "Back to roster" }).press("Enter");
  assert.equal(await search.inputValue(), "Alexandra");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.player), "1");
  interactionChecks.push("Mobile keyboard navigation, roster filter, detail, back and focus restore");

  await page.goto(`${index.href}#attendance`);
  const scanner = page.getByRole("textbox", { name: "Player ID" });
  await scanner.fill("ECO-10B-012");
  await scanner.press("Enter");
  await page.getByRole("heading", { name: /Alexandra Montgomery/ }).waitFor();
  assert.equal(await scanner.inputValue(), "");
  assert.equal(await page.evaluate(() => document.activeElement.id), "scan-input");
  await scanner.fill("MISSING");
  await scanner.press("Enter");
  await page.getByText("Player ID not found", { exact: true }).waitFor();
  interactionChecks.push("Sample attendance result, error and resumed scanner focus");

  await page.goto(`${index.href}?detail=contract#contracts`);
  const feedback = page.getByRole("textbox", { name: "Feedback" });
  await feedback.fill("Support the comparison with a second class source.");
  const review = page.getByRole("button", { name: "Request revision" });
  await review.press("Enter");
  await page.getByRole("heading", { name: "Review revision request" }).waitFor();
  const modalFile = "contract-review-dialog-390x844.png";
  const modalBytes = await page.screenshot({ path: path.join(output, modalFile), animations: "disabled" });
  await page.keyboard.press("Escape");
  assert.equal(await feedback.inputValue(), "Support the comparison with a second class source.");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "revision");
  await page.setViewportSize({ width: 1366, height: 768 });
  assert.equal(await feedback.inputValue(), "Support the comparison with a second class source.");
  await review.press("Enter");
  await page.getByRole("button", { name: "Record sample outcome" }).press("Enter");
  await page.getByText("Sample review recorded · Revision requested").waitFor();
  interactionChecks.push("Contract review cancellation, draft retention across resize and local sample result");

  await page.goto(`${index.href}?state=unavailable#overview`);
  await page.getByText(/Loan notices unavailable/).waitFor();
  assert.equal(await page.getByRole("link", { name: /Loan application needs review/ }).count(), 0);
  await page.getByRole("link", { name: "Open Loans" }).press("Enter");
  await page.getByRole("heading", { name: "Loans", exact: true }).waitFor();
  interactionChecks.push("Unavailable notice state omits a fixture count and links to Loans");

  await page.setViewportSize({ width: 320, height: 568 });
  for (const [route, query, title] of scenarios) {
    await page.goto(`${index.href}${query}#${route}`);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320, `320px overflow: ${route}${query}`);
  }
  interactionChecks.push("320 CSS px reflow for all captured scenarios");
  await page.close();

  const manifest = {
    node: process.version, platform: process.platform, arch: process.arch, osRelease: release(),
    playwright, chromium: browser.version(),
    sourceFiles: Object.fromEntries(await Promise.all(["index.html", "reference.css", "reference.js"].map(async (name) =>
      [name, createHash("sha256").update(await readFile(new URL(name, index))).digest("hex")]))),
    screenshots,
    modal: { file: modalFile, sha256: createHash("sha256").update(modalBytes).digest("hex") },
    interactionChecks,
  };
  await writeFile(path.join(output, "receipt.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${screenshots.length} captures and ${interactionChecks.length} interaction checks passed.\n`);
} finally {
  await browser.close();
}
