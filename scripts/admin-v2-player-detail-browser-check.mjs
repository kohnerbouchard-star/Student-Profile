import assert from "node:assert/strict";

// Locator actions auto-scroll before acting. Use native input so a clipped
// opener or Close control cannot be rescued by Playwright during the check.
async function bounds(locator) {
  return locator.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const start = node.closest('[role="dialog"]') ? 0 : document.querySelector(".admin-topbar").getBoundingClientRect().bottom;
    const style = getComputedStyle(node);
    const outline = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    return {
      x, y, top: box.top, bottom: box.bottom, start, height: innerHeight,
      visible: box.left >= 0 && box.right <= innerWidth && box.top >= start && box.bottom <= innerHeight,
      hit: node.contains(document.elementFromPoint(x, y)),
      focused: node === document.activeElement,
      font: parseFloat(style.fontSize),
      outline, clearance: Math.min(box.left, innerWidth - box.right, box.top - start, innerHeight - box.bottom) - outline,
    };
  });
}

async function tab(page, reverse = false) {
  // On macOS, Option+Tab includes buttons in WebKit's keyboard traversal.
  const option = process.platform === "darwin" && page.context().browser().browserType().name() === "webkit";
  await page.keyboard.press((option ? "Alt+" : "") + (reverse ? "Shift+" : "") + "Tab");
}

async function tabTo(page, control) {
  for (let step = 0; step < 35; step += 1) {
    if ((await bounds(control)).focused) return;
    await tab(page);
  }
  assert.fail("Keyboard traversal did not reach " + control);
}

async function swipe(session, start, distance) {
  const send = (type, y) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: y === undefined ? [] : [{ x: 150, y, id: 1 }],
  });
  await send("touchStart", start);
  for (let i = 1; i <= 8; i += 1) {
    await send("touchMove", start - distance * i / 8);
  }
  // End the gesture at rest to avoid momentum past the selected row.
  await new Promise((resolve) => setTimeout(resolve, 120));
  await send("touchEnd");
}

async function swipeTo(session, control) {
  for (let step = 0; step < 20; step += 1) {
    const box = await bounds(control);
    if (box.visible && box.hit) return;
    const distance = box.bottom > box.height ? box.bottom - box.height + 32 : box.top - box.start - 32;
    await swipe(session, distance > 0 ? 490 : 195, Math.max(-260, Math.min(260, distance)));
  }
  assert.fail("Touch traversal did not reach " + control);
}

async function tap(page, control) {
  const box = await bounds(control);
  assert.ok(box.visible && box.hit, JSON.stringify(box));
  await page.touchscreen.tap(Math.round(box.x), Math.round(box.y));
}

async function checkView(view, name, target, keyboard, assertVisibleFocus) {
  const [action, identity] = await Promise.all([bounds(view), bounds(name)]);
  assert.ok(action.visible && action.hit, "The View button must be reachable");
  if (keyboard) {
    await assertVisibleFocus(view);
    assert.ok(action.outline > 0 && action.clearance >= 0, "View focus outline is clipped: " + JSON.stringify(action));
    assert.ok(identity.visible, "Tab must leave the selected name above View");
  }
  assert.ok(identity.bottom > identity.start && identity.top < action.top);
  assert.equal(await view.evaluate((button) => {
    const description = document.getElementById(button.getAttribute("aria-describedby"));
    return button.closest("tr").contains(description) ? description.textContent : null;
  }), target.displayName, "View must describe its own Player");
  return { size: identity.font, outlineClearance: keyboard ? action.clearance : null };
}

async function checkStaffLabels({ page, drawer, keyboard, target, assertVisibleFocus, capture }) {
  const opener = drawer.getByRole("button", { name: "Edit staff labels", exact: true });
  if (keyboard) {
    await assertVisibleFocus(opener);
    await page.keyboard.press("Enter");
  } else await tap(page, opener);
  const editor = page.getByRole("dialog", { name: "Edit staff labels", exact: true });
  await editor.waitFor();
  await editor.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  const field = editor.getByLabel("Staff display label");
  const close = editor.getByRole("button", { name: "Close dialog", exact: true });
  const save = editor.getByRole("button", { name: "Save staff labels", exact: true });
  const heading = editor.getByRole("heading", { name: "Edit staff labels", exact: true });
  await capture();
  for (const control of [heading, close, field, save]) {
    const box = await bounds(control);
    assert.ok(box.visible && box.hit, "Staff editor must keep " + control + " reachable");
  }
  assert.equal(await field.inputValue(), target.displayName);
  assert.ok(await field.evaluate((node) => {
    const frame = node.closest(".admin-dialog__body").getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return box.top >= frame.top && box.bottom <= frame.bottom + 1;
  }), "The initial field must clear the header and footer");
  assert.ok((await bounds(field)).focused, "The first editable field receives focus");
  assert.ok(await editor.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), "Staff editor fits its panel");
  if (keyboard) {
    await tab(page, true);
    await assertVisibleFocus(close);
    await page.keyboard.press("Escape");
  } else await tap(page, close);
  await editor.waitFor({ state: "hidden" });
  const restored = await bounds(opener);
  assert.ok(restored.focused && restored.visible && restored.hit, "Closing the editor returns focus to Edit staff labels");
}

export async function verifyCompactPlayerDetail({ browser, fixture, runtime, state, shot, assertVisibleFocus, safeDom }) {
  const results = [];
  // Swipe injection requires Chromium's CDP session.
  for (const keyboard of browser.browserType().name() === "webkit" ? [true] : [true, false]) {
    let normalSize;
    for (const scale of [100, 200]) {
      const viewport = { width: 320, height: 568 };
      const run = await runtime(browser, fixture, "many", viewport, { hasTouch: !keyboard });
      const { page, context, roster, calls } = run;
      try {
        await state(page, "ready");
        if (scale === 200) await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        const session = keyboard ? null : await context.newCDPSession(page);
        const target = roster[1];
        const search = page.getByLabel("Search Players", { exact: true });
        if (keyboard) await tabTo(page, search);
        else {
          await swipeTo(session, search);
          await tap(page, search);
        }
        await page.keyboard.type("Alexandria");
        const row = page.getByRole("row").filter({ has: page.getByText(target.displayName, { exact: true }) });
        const name = row.getByText(target.displayName, { exact: true });
        const view = row.getByRole("button", { name: "View", exact: true });
        // WebKit can apply inherited font changes over several frames. Traverse
        // the resized row only once its name is actually at 200%.
        if (scale === 200) await page.waitForFunction(({ label, size }) =>
          Math.abs(parseFloat(getComputedStyle(label).fontSize) - size) < 0.1,
        { label: await name.elementHandle(), size: normalSize * 2 });
        if (keyboard) await tabTo(page, view);
        else await swipeTo(session, view);
        const { size, outlineClearance } = await checkView(view, name, target, keyboard, assertVisibleFocus);
        if (scale === 100) normalSize = size;
        else assert.ok(Math.abs(size - 2 * normalSize) < 0.1, "The selected name must render at double size");
        if (keyboard) await page.keyboard.press("Enter");
        else await tap(page, view);
        const drawer = page.getByRole("dialog", { name: target.displayName, exact: true });
        await drawer.waitFor();
        await drawer.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
        const close = drawer.getByRole("button", { name: "Close dialog", exact: true });
        const heading = drawer.getByRole("heading", { name: target.displayName, exact: true });
        const title = await bounds(heading);
        assert.ok(title.visible && title.hit, "The selected Player heading is reachable");
        const button = await bounds(close);
        assert.ok(button.visible && button.hit && button.focused, "Close must receive focus within the drawer");
        const body = drawer.locator(".admin-dialog__body");
        const recordedName = body.getByText(target.displayName, { exact: true });
        assert.equal(await recordedName.textContent(), target.displayName);
        assert.ok(await recordedName.evaluate((element) => element.scrollWidth <= element.clientWidth + 1
          && element.scrollHeight <= element.clientHeight + 1), "The full roster name must wrap without clipping");
        await body.getByRole("heading", { name: "Staff labels and notes", exact: true }).waitFor();
        await body.getByText("Staff labels and notes don’t change this player’s name, account status or country.", { exact: true }).waitFor();
        const bodyHeight = await body.evaluate((element) => element.clientHeight);
        assert.ok(bodyHeight > 0 && await body.evaluate((element) => element.scrollHeight > element.clientHeight));
        const mode = keyboard ? "keyboard" : "touch";
        await shot(page, `detail-320-${mode}-${scale}`);
        if (keyboard) {
          await assertVisibleFocus(close);
          for (const label of ["Update credentials", "Edit staff labels"]) {
            await tab(page, true);
            await assertVisibleFocus(drawer.getByRole("button", { name: label, exact: true }));
          }
        }
        await checkStaffLabels({
          page, drawer, keyboard, target, assertVisibleFocus,
          capture: () => shot(page, `staff-labels-320-${mode}-${scale}`),
        });
        if (keyboard) {
          await tab(page);
          await tab(page);
          await assertVisibleFocus(close);
          await page.keyboard.press("Escape");
        } else {
          if (await heading.evaluate((node) => node.scrollHeight > node.clientHeight + 1)) {
            await swipe(session, title.bottom - 12, Math.min(100, title.bottom - title.top - 24));
            assert.ok(await heading.evaluate((element) => element.scrollTop > 0), "Touch can reveal the rest of the name");
          }
          const box = await body.boundingBox();
          await swipe(session, box.y + box.height - 16, Math.min(120, box.height - 32));
          assert.ok(await body.evaluate((element) => element.scrollTop > 0), "Touch can read the drawer contents");
          await tap(page, close);
        }
        await drawer.waitFor({ state: "hidden" });
        assert.equal(await search.inputValue(), "Alexandria");
        assert.ok((await bounds(view)).focused, "Return to the original View button");
        const restored = await checkView(view, name, target, keyboard, assertVisibleFocus);
        await safeDom(page);
        await shot(page, `detail-return-320-${mode}-${scale}`);
        assert.deepEqual(calls.map((request) => request.method), ["GET"]);
        results.push({ viewport, mode, scale, size, bodyHeight, identityAndFocusRestored: true, writes: 0,
          outlineClearance, restoredOutlineClearance: restored.outlineClearance });
      } finally {
        await context.close();
      }
    }
  }
  return results;
}

export async function verifyWebKitPlayerDetail({ webkit, saveFrame, ...options }) {
  const browser = await webkit.launch({ headless: true });
  // Capture the page without injecting screenshot styles into the fixture.
  async function shot(page, name) {
    const frame = Promise.withResolvers();
    await page.screencast.start({ size: page.viewportSize(), quality: 92, onFrame: ({ data }) => frame.resolve(data) });
    const timer = setTimeout(() => frame.reject(new Error("No WebKit roster frame")), 5000);
    try { saveFrame(name, await frame.promise); }
    finally { clearTimeout(timer); await page.screencast.stop(); }
  }
  try {
    const results = await verifyCompactPlayerDetail({ ...options, browser, shot });
    assert.equal(results.length, 2);
    return { version: browser.version(), results };
  } finally {
    await browser.close();
  }
}
