import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const DIRECTORY = process.env.ADMIN_V2_EVIDENCE_DIR
  ? resolve(process.env.ADMIN_V2_EVIDENCE_DIR)
  : mkdtempSync(join(tmpdir(), "admin-v2-marketplace-"));
const GAME_PATH = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/marketplace`;
const LISTING = `lst_${"a".repeat(32)}`;
const OTHER_LISTING = `lst_${"b".repeat(32)}`;
const DISPUTE = `dsp_${"c".repeat(32)}`;
const ORDER = `ord_${"d".repeat(32)}`;
const AUDIT_RECORD = `mae_${"e".repeat(32)}`;
const SELLER_NAME = "한울 ".padEnd(110, "InternationalPartsCooperative");
const ITEM = "실습용 ".padEnd(84, "InternationalMarketParts");
const REASON = "Reviewed the listing evidence · 상품 조건을 검토했습니다.";
const NOW = "2026-08-07T02:30:00.000Z";
const CASES = [360, 390, 768, 1440].flatMap((width) => [100, 200].map((text) => ({
  viewport: { width, height: width < 768 ? 844 : 900 },
  filter: width < 768 ? "all" : "active",
  text,
})));
mkdirSync(DIRECTORY, { recursive: true });

function snapshot(held) {
  const listing = {
    id: LISTING, itemId: ITEM, seller: { displayName: SELLER_NAME }, status: held ? "moderation_hold" : "active",
    quantityInitial: 4, quantityAvailable: 3, unitPrice: "132.25", currencyCode: "ECO", version: held ? 6 : 5,
    moderationReason: held ? REASON : "",
  };
  return {
    policy: {}, reservations: [], postings: [],
    listings: [listing, { ...listing, id: OTHER_LISTING, itemId: "Other listing", status: "active", version: 2 }],
    orders: [{
      id: ORDER, listingId: `lst_${"f".repeat(32)}`, status: "completed", itemId: "Earlier order",
      buyer: { displayName: "Fixture Buyer" }, seller: { displayName: SELLER_NAME }, quantity: 2,
      currencyCode: "ECO", subtotal: 123456789.75, feeAmount: 0, taxAmount: 0.25,
      total: 123456790, sellerProceeds: 123456789.75, completedAt: NOW,
    }],
    disputes: [{ id: DISPUTE, orderId: ORDER, openedBy: { displayName: SELLER_NAME },
      reason: "배송 자료 검토 · Review the delivery record", status: "open", version: 2, openedAt: NOW }],
    audit: held ? [{ id: AUDIT_RECORD, listingId: LISTING, actorType: "admin", action: "listing_hold", createdAt: NOW }] : [],
  };
}

function table(route, caption) {
  return route.locator("table").filter({ has: route.page().locator("caption").filter({ hasText: caption }) });
}

async function measureDialog(dialog) {
  return dialog.evaluate(async (panel) => {
    await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
    const bounds = (element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth };
    };
    const body = panel.querySelector(".admin-dialog__body");
    const form = body.querySelector("form");
    const actions = [...panel.querySelectorAll(".admin-dialog__footer button")];
    return {
      panel: bounds(panel), body: bounds(body), form: bounds(form),
      context: bounds(form.querySelector("dl")),
      actions: actions.map(bounds),
      actionsReachable: actions.every((button) => {
        const { left, right, top, bottom } = button.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight
          && button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
      }),
    };
  });
}

function assertContainedReview(metrics, label) {
  for (const part of [metrics.panel, metrics.body, metrics.form]) {
    assert.ok(part.scrollWidth <= part.clientWidth + 1, `${label}: dialog overflow ${JSON.stringify(metrics)}`);
  }
  assert.equal(metrics.actions.length, 2, label);
  assert.equal(metrics.actionsReachable, true, label);
}

async function measureTable(tableElement, buttonName) {
  return tableElement.evaluate((table, text) => {
    const scroller = table.closest(".admin-data-table__scroll");
    const frame = table.closest(".admin-page-frame");
    const bounds = scroller.getBoundingClientRect();
    const button = [...table.querySelectorAll("button")].find((item) => item.textContent.trim() === text);
    const buttonBounds = button.getBoundingClientRect();
    return {
      frame: [frame.clientWidth, frame.scrollWidth], scroller: [scroller.clientWidth, scroller.scrollWidth],
      scrollerScreen: [bounds.left, bounds.right], actionScreen: [buttonBounds.left, buttonBounds.right],
      scrollerOverflow: getComputedStyle(scroller).overflowX,
    };
  }, buttonName);
}

async function runCase(browser, fixture, { viewport, filter, text }) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce", hasTouch: viewport.width < 768 });
  const release = Promise.withResolvers();
  const requests = [];
  const errors = [];
  const label = `${viewport.width}x${viewport.height}-${filter}-${text}`;
  let committed = false;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route((url) => url.origin === fixture.origin && url.pathname.startsWith(GAME_PATH), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.headers().authorization, undefined);
      if (request.method() === "GET" && url.pathname === GAME_PATH) {
        requests.push({ method: "GET", status: committed ? "moderation_hold" : "active" });
        return route.fulfill({ json: { data: snapshot(committed) } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(url.pathname, `${GAME_PATH}/listings/${LISTING}/hold`);
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const { reason, expectedVersion, idempotencyKey, ...extra } = request.postDataJSON();
      assert.deepEqual(extra, {});
      assert.equal(reason, REASON);
      assert.equal(expectedVersion, 5);
      assert.match(idempotencyKey, /^admin\.marketplace\.listing\.hold\.[0-9a-f-]{36}\.1$/u);
      assert.equal(request.headers()["idempotency-key"], idempotencyKey);
      requests.push({ method: "POST", action: "hold", expectedVersion });
      await release.promise;
      committed = true;
      return route.fulfill({ json: { data: { committed: true } } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#marketplace`, { waitUntil: "domcontentloaded" });
    const route = page.locator('.admin-marketplace-route[data-admin-v2-state="ready"]');
    await route.waitFor();
    if (text === 200) {
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).fontSize), "32px");
    }
    const listingState = route.getByLabel("Listing state");
    await listingState.selectOption(filter);
    const listings = table(route, "Marketplace listings");
    const disputes = table(route, "Marketplace disputes");
    const sort = listings.getByRole("button", { name: /Sort by Item/ });
    await sort.press("Enter");
    assert.equal(await sort.evaluate(node => document.activeElement === node), true);
    const order = table(route, "Marketplace settlement orders");
    const openRecord = order.getByRole("button", { name: "View record" });
    await openRecord.press("Enter");
    const record = page.getByRole("dialog", { name: "Settlement record" });
    await record.waitFor();
    await record.getByText("123,456,790.00 ECO", { exact: true }).waitFor();
    await record.getByText("0.00 ECO", { exact: true }).waitFor();
    await record.getByText(ORDER, { exact: true }).waitFor();
    assert.ok(await record.locator(".admin-dialog__body").evaluate(body => body.scrollWidth <= body.clientWidth + 1), label);
    await record.getByText("123,456,790.00 ECO", { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(DIRECTORY, `${label}-receipt.png`), animations: "disabled" });
    await record.getByRole("button", { name: "Close", exact: true }).press("Enter");
    await record.waitFor({ state: "detached" });
    assert.equal(await openRecord.evaluate(node => document.activeElement === node), true);
    const orderWidth = await order.evaluate(node => [node.parentElement.clientWidth, node.parentElement.scrollWidth]);
    assert.ok(orderWidth[1] <= orderWidth[0] + 1, label);

    const policyButton = route.getByRole("button", { name: "Edit policy" });
    await policyButton.press("Enter");
    const policy = page.getByRole("dialog", { name: "Marketplace policy" });
    await policy.waitFor();
    assert.ok(await policy.locator(".admin-dialog__body").evaluate(body => body.scrollWidth <= body.clientWidth + 1), label);
    await policy.getByLabel("Blocked country codes").fill("NORTHREACH_EXTENDED_REGION, OTHER_TERRITORY");
    await policy.getByRole("button", { name: "Save policy" }).press("Enter");
    await policy.getByText("Use valid country codes separated by commas.").waitFor();
    await policy.getByLabel("Blocked country codes").fill("NORTHREACH_LONG_REGION, OTHER_TERRITORY");
    await policy.getByRole("button", { name: "Save policy" }).press("Enter");
    const policyReview = page.getByRole("alertdialog", { name: "Review Marketplace policy changes" });
    await policyReview.waitFor();
    assert.ok(await policyReview.locator(".admin-dialog__body").evaluate(body => body.scrollWidth <= body.clientWidth + 1), label);
    await policyReview.getByRole("button", { name: "Cancel" }).press("Enter");
    await policyReview.waitFor({ state: "detached" });
    await policy.getByRole("button", { name: "Cancel" }).press("Enter");
    const policyDiscard = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    await policyDiscard.getByRole("button", { name: "Discard changes" }).press("Enter");
    await policy.waitFor({ state: "detached" });
    assert.equal(await policyButton.evaluate(node => document.activeElement === node), true);
    const listing = listings.locator(`tr[data-row-key="${LISTING}"]`);
    const unrelatedListing = listings.locator(`tr[data-row-key="${OTHER_LISTING}"]`);
    const dispute = disputes.locator(`tr[data-row-key="${DISPUTE}"]`);
    const disputeOpener = dispute.getByRole("button", { name: "Reject", exact: true });
    const listingOpener = listing.getByRole("button", { name: "Hold", exact: true });
    const listingsLayout = await measureTable(listings, "Hold");
    const disputesLayout = await measureTable(disputes, "Reject");
    for (const layout of [listingsLayout, disputesLayout]) {
      assert.ok(layout.frame[1] <= layout.frame[0] + 1, JSON.stringify({ label, layout }));
      assert.ok(layout.scroller[1] <= layout.scroller[0] + 1, JSON.stringify({ label, layout }));
      assert.ok(layout.actionScreen[0] >= layout.scrollerScreen[0] && layout.actionScreen[1] <= layout.scrollerScreen[1], JSON.stringify({ label, layout }));
      assert.ok(layout.scrollerScreen[0] >= -1 && layout.scrollerScreen[1] <= viewport.width + 1, JSON.stringify({ label, layout }));
    }

    await disputeOpener.press("Enter");
    const disputeDialog = page.getByRole("dialog", { name: "Reject dispute" });
    await disputeDialog.waitFor();
    const disputeGeometry = await measureDialog(disputeDialog);
    assertContainedReview(disputeGeometry, label);
    await disputeDialog.getByText(ORDER, { exact: true }).waitFor();
    await disputeDialog.getByText("123,456,790.00 ECO", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await disputeDialog.waitFor({ state: "detached" });
    const disputeCancelReturned = await disputeOpener.evaluate((button) => document.activeElement === button);
    assert.equal(disputeCancelReturned, true, label);
    assert.equal(requests.length, 1, label);

    if (viewport.width < 768) await listingOpener.tap();
    else await listingOpener.click();
    const dialog = page.getByRole("dialog", { name: "Hold listing" });
    await dialog.waitFor();
    const geometry = await measureDialog(dialog);
    assertContainedReview(geometry, label);
    const reason = dialog.getByRole("textbox", { name: "Administrator reason" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const confirm = dialog.getByRole("button", { name: "Hold", exact: true });
    assert.equal(await reason.evaluate((field) => document.activeElement === field), true);
    await page.screenshot({ path: join(DIRECTORY, `${label}-open.png`), animations: "disabled" });
    await reason.fill("   ");
    await confirm.press("Enter");
    await dialog.getByText("Enter a reason for this moderation action.").waitFor();
    const invalidReturned = await reason.evaluate((field) => document.activeElement === field);
    assert.equal(invalidReturned, true, label);
    assert.equal(requests.length, 1, label);
    if (viewport.width < 768) await cancel.tap();
    else await cancel.click();
    const discard = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    await discard.getByRole("button", { name: "Discard changes", exact: true }).click();
    await discard.waitFor({ state: "detached" });
    await dialog.waitFor({ state: "detached" });
    const cancelReturned = await listingOpener.evaluate((button) => document.activeElement === button);
    assert.equal(cancelReturned, true, label);
    assert.equal(requests.length, 1, label);
    await listingOpener.press("Enter");
    await reason.fill(REASON);
    if (viewport.width < 768) await confirm.tap();
    else await confirm.press("Enter");
    await dialog.and(page.locator('[aria-busy="true"]')).waitFor();
    const busy = { reason: await reason.isDisabled(), cancel: await cancel.isDisabled(), confirm: await confirm.isDisabled() };
    assert.deepEqual(busy, { reason: true, cancel: true, confirm: true }, label);
    await page.keyboard.press("Escape");
    assert.equal(await dialog.isVisible(), true, label);
    release.resolve();
    await dialog.waitFor({ state: "detached" });
    await route.getByText("Listing Hold", { exact: true }).waitFor();
    assert.equal(await listingState.inputValue(), filter, label);
    if (filter === "all") {
      assert.equal(await listing.getByText("Moderation Hold", { exact: true }).count(), 1);
      assert.equal(await listing.getByRole("button", { name: "Approve", exact: true }).count(), 1);
    } else assert.equal(await listing.count(), 0);
    assert.equal(await unrelatedListing.getByRole("button", { name: "Hold", exact: true }).count(), 1);
    const committedFocus = await page.evaluate(() => ({
      tag: document.activeElement.tagName, name: document.activeElement.name || null,
      row: document.activeElement.dataset.rowKey || null,
    }));
    assert.deepEqual(committedFocus, filter === "all"
      ? { tag: "TR", name: null, row: LISTING }
      : { tag: "SELECT", name: "status", row: null }, label);
    const documentWidth = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    assert.deepEqual(documentWidth, [viewport.width, viewport.width], label);
    assert.doesNotMatch(await route.innerText(), /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
    await page.screenshot({ path: join(DIRECTORY, `${label}-committed.png`), animations: "disabled" });
    assert.deepEqual(requests, [
      { method: "GET", status: "active" }, { method: "POST", action: "hold", expectedVersion: 5 },
      { method: "GET", status: "moderation_hold" },
    ], label);
    assert.deepEqual(errors, [], label);
    return { label, listingsLayout, disputesLayout, geometry, disputeGeometry, cancelReturned, disputeCancelReturned,
      invalidReturned, busy, committedFocus, documentWidth, requests };
  } finally {
    release.resolve();
    await context.close();
  }
}

const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const cases = [];
  for (const entry of CASES) {
    const result = await runCase(browser, fixture, entry);
    cases.push(result);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  }
  writeFileSync(join(DIRECTORY, "results.json"), `${JSON.stringify(cases, null, 2)}\n`);
} finally {
  await browser?.close();
  await fixture.close();
}
