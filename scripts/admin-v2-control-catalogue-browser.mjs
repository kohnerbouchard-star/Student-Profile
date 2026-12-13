import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://admin-catalogue.test";
const repository = fileURLToPath(new URL("../", import.meta.url));
const output = process.env.ADMIN_V2_CATALOGUE_EVIDENCE_DIR;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin component catalogue</title>
<link rel="stylesheet" href="/admin/v2/styles/reset.css">
<link rel="stylesheet" href="/admin/v2/styles/tokens.css">
<link rel="stylesheet" href="/admin/v2/styles/base.css">
<link rel="stylesheet" href="/admin/v2/styles/components.css">
<link rel="stylesheet" href="/admin/v2/styles/utilities.css">
<body data-admin-ui-version="2">
<main data-admin-v2-root style="max-width: 780px; margin: auto; padding: 16px">
  <h1>Admin controls and states</h1>
  <section id="controls" class="admin-route-stack" aria-label="Controls"></section>
  <section id="states" class="admin-route-stack" aria-label="Data states"></section>
</main><script type="module" src="/fixture.js"></script></body></html>`;
const fixture = `
import {
  AdminActionButton, AdminBadge, AdminDisclosure, AdminEmptyState, AdminErrorState,
  AdminField, AdminPagination, AdminSkeleton, AdminStaleState, AdminTabs, AdminToast, AdminValidationSummary,
} from "/admin/v2/src/components/index.js";
import { createElement } from "/admin/v2/src/components/dom.js";

const controls = document.querySelector("#controls");
const states = document.querySelector("#states");
const amount = AdminField({
  id: "adjustment", type: "number", inputMode: "decimal", label: "Adjustment amount · 거래 상세 조정 금액",
  hint: "Enter a precise amount in the account currency.", min: 0, step: 0.01, required: true, value: "25.00",
});
const customSelect = createElement("select", {
  attrs: { "aria-describedby": "class-context-hint" },
  children: [createElement("option", { text: "Northreach" }), createElement("option", { text: "Yrethia" })],
});
const scope = AdminField({
  id: "class-scope", label: "Country", control: customSelect, compact: true,
  readOnly: true, readOnlyReason: "Country follows the selected class.",
});
const summary = AdminValidationSummary();
const review = AdminActionButton({ label: "Review adjustment", compact: true });
const close = AdminActionButton({ label: "Close example", icon: "close", iconOnly: true });
const badge = AdminBadge({ label: "Review required", tone: "warning" });
const help = AdminDisclosure({
  label: "Settlement help",
  content: createElement("p", { text: "The request remains open until a confirmed outcome." }),
});
const tabs = AdminTabs({
  label: "Practice views",
  tabs: [
    { id: "summary", label: "Summary", content: createElement("p", { text: "Four active requests." }) },
    { id: "evidence", label: "Review evidence · 검토 자료", content: createElement("p", { text: "One authorised class record." }) },
  ],
});
let pageOffset = 0;
const pagination = AdminPagination({
  label: "Example pages", status: "Showing 1–25", hasNext: true, onNext() { pageOffset += 25; },
});
const toast = AdminToast({ container: states });
const retry = AdminActionButton({
  label: "Finish example", onClick: () => toast.push({ tone: "success", title: "Example recorded", duration: 0 }),
});
controls.append(
  createElement("p", { attrs: { id: "class-context-hint" }, text: "Selected class · 국제경제 탐구 2학년" }),
  amount.element, scope.element, summary.element,
  createElement("div", { className: "admin-pagination__actions", children: [review.element, close.element, badge] }),
  help, tabs, pagination, retry.element,
);
states.append(
  AdminSkeleton({ label: "Loading class records", count: 2, shape: "row" }),
  AdminEmptyState({ title: "No adjustments", message: "There are no records for this class.", compact: true }),
  AdminEmptyState({ title: "Evidence unavailable", message: "Check again once the source returns.", unavailable: true, compact: true }),
  AdminErrorState({ title: "Could not load", compact: true, retryAfterSeconds: 7, retry: { label: "Retry", onClick() { pageOffset = 0; } } }),
  AdminStaleState({ content: createElement("p", { text: "Last saved class record" }) }),
);
window.catalogue = { amount, scope, summary, review, close, get pageOffset() { return pageOffset; } };
`;

async function serveFixture(request) {
  const url = new URL(request.request().url());
  if (url.origin !== origin) return request.abort();
  if (url.pathname === "/") return request.fulfill({ contentType: "text/html", body: html });
  if (url.pathname === "/fixture.js") return request.fulfill({ contentType: "text/javascript", body: fixture });
  if (!url.pathname.startsWith("/admin/v2/")) return request.abort();
  const contentType = url.pathname.endsWith(".css") ? "text/css" : "text/javascript";
  return request.fulfill({ contentType, body: await readFile(path.join(repository, url.pathname)) });
}

const browser = await chromium.launch();
try {
  if (output) await mkdir(output, { recursive: true });
  for (const { width, height, touch } of [{ width: 1366, height: 768, touch: false }, { width: 390, height: 844, touch: true }]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", serveFixture);
    await page.goto(origin);
    const amount = page.getByRole("spinbutton", { name: /Adjustment amount/ });
    const scope = page.getByRole("combobox", { name: /Country/ });
    await amount.waitFor();
    assert.equal(await amount.inputValue(), "25.00");
    assert.equal(await amount.getAttribute("step"), "0.01");
    assert.match(await scope.getAttribute("aria-describedby"), /class-context-hint class-scope-state/);
    await scope.press("ArrowDown");
    assert.equal(await scope.inputValue(), "Northreach");
    await scope.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "");

    await page.evaluate(() => {
      const { amount, scope, summary } = window.catalogue;
      scope.setAvailability({ readonly: true, readonlyReason: "Class policy owns this value." });
      scope.setDisabled(true);
      scope.setDisabled(false);
      amount.setError("Enter a supported amount.");
      summary.setErrors([{ fieldId: "adjustment", label: "Amount", message: "Enter a supported amount." }], { focus: true });
    });
    assert.equal(await scope.getAttribute("aria-readonly"), "true");
    assert.equal(await amount.getAttribute("aria-invalid"), "true");
    assert.match(await amount.getAttribute("aria-describedby"), /adjustment-hint adjustment-error/);
    assert.equal(await page.evaluate(() => document.activeElement.className), "admin-validation-summary");
    await page.getByRole("button", { name: /Amount: Enter a supported amount/ }).press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "adjustment");

    const review = page.getByRole("button", { name: "Review adjustment" });
    const reviewHeight = (await review.boundingBox()).height;
    assert.ok(touch ? reviewHeight >= 42 : reviewHeight < 42, `Density at ${width}px was ${reviewHeight}px`);
    await page.evaluate(() => window.catalogue.review.setBusy(true, "Waiting for class review…"));
    const pending = page.getByRole("button", { name: "Waiting for class review…" });
    assert.equal(await pending.isDisabled(), true);
    assert.equal(await pending.getAttribute("aria-busy"), "true");
    assert.equal(await pending.evaluate((button) => getComputedStyle(button).opacity), "1");
    assert.equal(await page.getByRole("button", { name: "Close example" }).getAttribute("aria-label"), "Close example");
    if (output) {
      await pending.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `admin-pending-${width}x${height}.png`), animations: "disabled" });
    }
    await page.evaluate(() => window.catalogue.review.setBusy(false));

    const help = page.locator("summary").filter({ hasText: "Settlement help" });
    if (touch) await help.tap();
    else await help.press("Enter");
    assert.equal(await page.getByText(/request remains open/).isVisible(), true);
    const firstTab = page.getByRole("tab", { name: "Summary" });
    const evidenceTab = page.getByRole("tab", { name: /Review evidence/ });
    await firstTab.press("ArrowRight");
    assert.equal(await evidenceTab.evaluate((element) => document.activeElement === element), true);
    assert.equal(await firstTab.getAttribute("aria-selected"), "true");
    await evidenceTab.press("Enter");
    assert.equal(await evidenceTab.getAttribute("aria-selected"), "true");
    assert.equal(await page.getByRole("tabpanel", { name: /Review evidence/ }).isVisible(), true);
    assert.equal(await page.getByText("Four active requests.").isVisible(), false);

    const nav = page.getByRole("navigation", { name: "Example pages" });
    assert.equal(await nav.getByRole("button", { name: "Previous" }).isDisabled(), true);
    await nav.getByRole("button", { name: "Next" }).press("Enter");
    assert.equal(await page.evaluate(() => window.catalogue.pageOffset), 25);
    await page.getByRole("button", { name: "Retry" }).press("Enter");
    assert.equal(await page.evaluate(() => window.catalogue.pageOffset), 0);
    if (output) await page.screenshot({ path: path.join(output, `admin-controls-${width}x${height}.png`), fullPage: true, animations: "disabled" });
    await page.getByRole("button", { name: "Finish example" }).press("Enter");
    await page.getByText("Example recorded", { exact: true }).waitFor();
    if (output) await page.locator(".admin-toast").screenshot({ path: path.join(output, `admin-success-${width}x${height}.png`), animations: "disabled" });
    assert.equal(await page.getByText("Last saved class record").isVisible(), true);
    assert.equal(await page.getByRole("heading", { name: "Evidence unavailable" }).isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    await page.close();
    process.stdout.write(`Admin control catalogue passed at ${width}×${height}${touch ? " (touch)" : ""}.\n`);
  }
} finally {
  await browser.close();
}
