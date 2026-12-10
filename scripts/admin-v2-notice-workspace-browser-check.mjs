import assert from "node:assert/strict";
import { ADMIN_V2_FIXTURE_GAME_ID as GAME } from "./admin-v2-browser-fixture-server.mjs";

const PROXY = "/functions/v1/web-session-api/proxy";
const NOTICE = `/games/${GAME}/notifications`;
const ORIGINAL = "Original loan review alert";
const UPDATED = "Updated loan review alert";
const ADDITIONAL = "Second loan review alert";
const OTHER_APPLICATION = "lna_1123456789abcdef0123456789abcdef";

export async function mountNoticeWorkspaceFixture(page, origin, { applicationId, reviewCompleted = () => false }) {
  const noticeUrl = `${origin}${PROXY}${NOTICE}`;
  const held = Promise.withResolvers();
  const traffic = [];
  let noticeReads = 0;
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin || !url.pathname.startsWith(`${PROXY}/`)) return;
    traffic.push({ method: request.method(), path: url.pathname.slice(PROXY.length), headers: request.headers() });
  });
  await page.route(noticeUrl, async (route) => {
    noticeReads += 1;
    const read = noticeReads;
    if (read === 2) await held.promise;
    const notification = (title, id) => ({ title, kind: "loan_application_review", applicationId: id });
    const notifications = read === 1 ? [notification(ORIGINAL, applicationId)]
      : reviewCompleted() ? [notification(ADDITIONAL, OTHER_APPLICATION)]
        : [notification(UPDATED, applicationId), notification(ADDITIONAL, OTHER_APPLICATION)];
    return route.fulfill({ json: { data: { notifications, notificationCount: notifications.length, implementationStatus: "available" } } });
  });

  const bell = page.locator("button.admin-topbar__notification");
  const drawer = page.getByRole("dialog", { name: "Notifications", exact: true, includeHidden: true });
  const original = drawer.getByText(ORIGINAL, { exact: true });
  const updated = drawer.getByText(UPDATED, { exact: true });
  const additional = drawer.getByText(ADDITIONAL, { exact: true });
  const close = async () => {
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
  };

  return {
    traffic() {
      for (const { headers } of traffic) {
        assert.equal(headers["x-econovaria-game-id"], GAME);
        assert.equal(headers.authorization, undefined);
      }
      return traffic.map(({ method, path }) => `${method} ${path}`);
    },
    async begin() {
      await bell.click();
      await original.waitFor({ state: "visible" });
      assert.equal(await bell.getAttribute("aria-label"), "Open notifications, 1 notification");
      await close();
      await Promise.all([page.waitForRequest(noticeUrl), bell.click()]);
      await original.waitFor({ state: "visible" });
      await close();
    },
    async publish() {
      held.resolve();
      await updated.waitFor({ state: "attached" });
      await additional.waitFor({ state: "attached" });
      assert.equal(await original.count(), 0);
      assert.equal(await drawer.isVisible(), false);
      assert.equal(await bell.getAttribute("aria-label"), "Open notifications, 2 notifications");
      assert.equal(await bell.locator(".admin-topbar__notification-count").textContent(), "2");
      assert.equal(await drawer.locator(`[data-loan-review="${applicationId}"]`).count(), 1);
      assert.equal(noticeReads, 2);
    },
    async confirmCompleted() {
      await updated.waitFor({ state: "detached" });
      assert.equal(await additional.count(), 1);
      assert.equal(await bell.getAttribute("aria-label"), "Open notifications, 1 notification");
      assert.equal(noticeReads, 3);
    },
    release: held.resolve,
  };
}
