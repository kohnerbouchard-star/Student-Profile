import assert from "node:assert/strict";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const settled = (dialog) => dialog.evaluate((node) => Promise.all(node.getAnimations().map((effect) => effect.finished)));

async function openReview(page, drawer, assertVisibleFocus) {
  await page.keyboard.press("Shift+Tab");
  await assertVisibleFocus(button(drawer, "Update credentials"));
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: "Sign-in details", exact: true });
  const id = review.getByLabel("New Player ID / RFID card");
  const code = review.getByLabel("New Access Code");
  await id.waitFor();
  await settled(review);
  await assertVisibleFocus(id);
  assert.equal(await id.inputValue(), "");
  assert.equal(await code.inputValue(), "");
  assert.equal(await code.getAttribute("type"), "password");
  assert.equal(await id.getAttribute("autocomplete"), "off");
  const description = (control) => control.evaluate((node) => node.getAttribute("aria-describedby")
    .split(/\s+/).map((key) => document.getElementById(key)?.innerText).join(" "));
  assert.match(await description(id), /Changing only the ID keeps the current code/);
  assert.match(await description(code), /signs this player out of this class on all devices/);
  assert.ok(await review.evaluate((node) => node.scrollWidth <= node.clientWidth));
  return { review, id, code };
}

export async function verifyPlayerSignInReview({ browser, fixture, runtime, state, shot, assertVisibleFocus, safeDom }) {
  for (const width of [320, 768, 820, 1366]) {
    const height = width === 320 ? 568 : width === 768 ? 1024 : width === 820 ? 1180 : 768;
    const { context, page, roster, calls } = await runtime(browser, fixture, "many", { width, height });
    try {
      await state(page, "ready");
      if (width === 320) await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      const target = roster[1];
      await page.getByRole("row").filter({ hasText: target.displayName }).getByRole("button", { name: "View" }).click();
      const drawer = page.getByRole("dialog", { name: target.displayName, exact: true });
      await drawer.waitFor();
      await settled(drawer);
      const { review, id, code } = await openReview(page, drawer, assertVisibleFocus);
      const scope = await review.evaluate((node) => document.getElementById(node.getAttribute("aria-describedby"))?.textContent);
      assert.ok(scope.startsWith(target.displayName + " in ") && scope.endsWith("Roster label " + target.rosterLabel + "."));
      await shot(page, "sign-in-" + width);
      if (width === 320) {
        const heading = review.locator(".admin-dialog__heading-group");
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Shift+Tab");
        await assertVisibleFocus(heading);
        await page.keyboard.press("End");
        await page.waitForFunction(() => {
          const node = document.activeElement;
          return node.scrollTop > 0 && node.scrollHeight - node.clientHeight - node.scrollTop < 1;
        });
        await shot(page, "sign-in-scope-" + width);
        await page.keyboard.press("Home");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await assertVisibleFocus(id);
      }
      await page.keyboard.press("Tab");
      await assertVisibleFocus(code);
      await page.keyboard.type("REVIEW-ONLY");
      await page.keyboard.press("Escape");
      const discard = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
      await discard.waitFor();
      await settled(discard);
      await assertVisibleFocus(button(discard, "Keep editing"));
      await shot(page, "sign-in-discard-" + width);
      await page.keyboard.press("Enter");
      await discard.waitFor({ state: "hidden" });
      assert.equal(await code.inputValue(), "REVIEW-ONLY");
      await page.keyboard.press("Escape");
      await discard.waitFor();
      await settled(discard);
      await page.keyboard.press("Tab");
      await assertVisibleFocus(button(discard, "Discard changes"));
      await page.keyboard.press("Enter");
      await review.waitFor({ state: "hidden" });
      await assertVisibleFocus(button(drawer, "Update credentials"));
      assert.deepEqual(calls.map(({ method }) => method), ["GET"]);

      await page.keyboard.press("Enter");
      await review.waitFor();
      assert.equal(await code.inputValue(), "");
      await page.keyboard.press("Enter");
      await review.getByText("Enter a new Player ID or a new Access Code.", { exact: true }).waitFor();
      assert.equal(calls.length, 1);
      await id.fill("CARD-REVIEW");
      const writes = [];
      await page.route("**/access-code/reset", async (route) => {
        const request = route.request();
        writes.push({ method: request.method(), body: request.postDataJSON(), path: new URL(request.url()).pathname });
        if (width === 320) return route.abort("failed");
        if (width === 768) return route.fulfill({ status: 404, json: { error: { code: "player_not_found", retryable: false } } });
        if (width === 820) return route.fulfill({ status: 409, json: { code: "CONFLICT" } });
        return route.fallback();
      });
      await button(review, "Update credentials").press("Enter");
      if (width === 1366) {
        await review.waitFor({ state: "hidden" });
        await drawer.getByText("Sign-in details updated", { exact: true }).waitFor();
      } else {
        const unknown = width === 320;
        const alert = review.getByRole("alert", { name: unknown ? "Change unconfirmed" : "Sign-in details unchanged" });
        await alert.waitFor();
        assert.ok(await alert.evaluate((node) => document.activeElement === node));
        if (width === 768) {
          assert.match(await alert.innerText(), /Check the selected class and refresh the roster/);
          assert.equal(await button(review, "Update credentials").count(), 0);
          assert.equal(await review.locator("input").count(), 0);
          await shot(page, "sign-in-retired-" + width);
          await page.keyboard.press("Enter");
          await page.keyboard.press("Escape");
          await review.waitFor({ state: "hidden" });
          await assertVisibleFocus(button(drawer, "Update credentials"));
        } else if (unknown) {
          assert.match(await alert.innerText(), /try signing in privately/);
          assert.equal(await button(review, "Update credentials").count(), 0);
          assert.equal(await review.locator("input").count(), 0);
          assert.doesNotMatch(await review.innerText(), /Unsaved changes|not saved|try again/i);
          assert.ok(await alert.evaluate((node) => {
            const frame = node.closest(".admin-dialog__body").getBoundingClientRect();
            const box = node.getBoundingClientRect();
            return box.top >= frame.top && box.bottom <= frame.bottom && node.scrollWidth <= node.clientWidth;
          }), "The entire unconfirmed result and next step must be visible");
          await shot(page, "sign-in-unconfirmed-" + width);
          await page.keyboard.press("Escape");
          await review.waitFor({ state: "hidden" });
          await assertVisibleFocus(button(drawer, "Update credentials"));
        } else {
          assert.equal(await id.inputValue(), "CARD-REVIEW");
          assert.ok(await button(review, "Update credentials").isEnabled());
          await shot(page, "sign-in-declined-" + width);
        }
      }
      assert.equal(writes.length, 1);
      assert.equal(writes[0].method, "POST");
      assert.ok(writes[0].path.endsWith("/players/" + target.id + "/access-code/reset"));
      assert.deepEqual(writes[0].body, { playerIdentifier: "CARD-REVIEW" });
      assert.doesNotMatch(await page.locator("body").innerText(), /REVIEW-ONLY|CARD-REVIEW|internal Player UUID/);
      await safeDom(page);
    } finally {
      await context.close();
    }
  }
}
