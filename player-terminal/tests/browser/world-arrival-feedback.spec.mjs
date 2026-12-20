import { expect, test } from "@playwright/test";
import { openWorldMapFixture } from "../fixtures/world-map-browser.mjs";

const questions = Array.from({ length: 8 }, (_, index) => ({
  questionId: `arrival-question-${index + 1}`,
  prompt: `질문 ${index + 1} · Which approach would you take in this class exercise?`,
  options: [
    { optionId: "compare", label: "측정값 비교 · Compare the recorded observations" },
    { optionId: "test", label: "가설 실험 · Test the proposed hypothesis" },
  ],
}));

const requiredArrival = {
  required: true,
  questionnaire: { questionnaireId: "arrival-class-feedback", version: "1.0.0", questions },
  assignment: null,
};
const confirmedArrival = {
  required: false,
  questionnaire: null,
  assignment: { classId: "analyst", countryId: "eldora", source: "questionnaire", revision: 1, explanation: "Your answers favored analysis." },
};

async function selectAnswers(groups, page, isMobile) {
  await expect(groups).toHaveCount(8);
  for (const group of await groups.all()) {
    const answer = group.getByRole("radio").first();
    if (isMobile) await answer.locator("..").tap();
    else {
      await answer.focus();
      await page.keyboard.press("Space");
    }
    await expect(answer).toBeChecked();
  }
}

async function expectReachableFocus(locator) {
  await expect(locator).toBeFocused();
  await expect.poll(() => locator.evaluate(element => {
    const { top, bottom, left, width } = element.getBoundingClientRect();
    const nav = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    const visibleBottom = nav?.height ? nav.top : innerHeight;
    return top >= 0 && bottom <= visibleBottom
      && element.contains(document.elementFromPoint(left + width / 2, (top + bottom) / 2));
  })).toBe(true);
}

test("Arrival rejection shows the saved draft and a reachable next action", async ({ page, baseURL, browserName, isMobile }, testInfo) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  let release;
  const reply = new Promise(resolve => { release = resolve; });
  const state = await openWorldMapFixture(page, baseURL, {
    countries: [],
    arrivalModel: requiredArrival,
    arrivalReply: () => reply,
    startRoute: "dashboard",
  });
  await page.getByRole("region", { name: "What needs your attention" }).getByRole("button", { name: /Complete Arrival Class/ }).click();
  const panel = page.locator('[aria-labelledby="world-arrival-title"]');
  await expect(page.locator(".player-world-layout > :first-child")).toHaveAttribute("aria-labelledby", "world-arrival-title");
  await expect.poll(() => panel.evaluate(element => Math.max(element.scrollWidth - element.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth))).toBeLessThanOrEqual(1);
  await selectAnswers(panel.getByRole("group"), page, isMobile);

  const submit = panel.getByRole("button", { name: "Submit answers" });
  // Submit with the keyboard while the long form is still scrolling. The
  // replacement heading can be visible for a frame before the scroll ends.
  if (!isMobile) {
    await submit.evaluate(button => {
      button.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await expect(submit).toBeFocused();
  }
  const scroll = await submit.evaluateHandle((button, mobile) => {
    const state = { settled: mobile };
    if (!mobile) document.addEventListener("scrollend", function onEnd() {
      if (button.isConnected) return;
      state.settled = true;
      document.removeEventListener("scrollend", onEnd);
    });
    button.scrollIntoView({ block: "center", behavior: mobile ? "auto" : "smooth" });
    return state;
  }, isMobile);
  try {
    if (isMobile) await submit.tap();
    else {
      await submit.press("Enter");
      await expect.poll(() => scroll.evaluate(state => state.settled)).toBe(true);
    }
    await expectReachableFocus(panel.getByRole("heading", { name: "Submitting answers" }));
  } finally {
    release({ status: 400, json: { error: { code: "arrival_answers_invalid", message: "Fixture-only diagnostic" } } });
    await scroll.dispose();
  }

  const feedback = panel.getByRole("alert");
  await expect(feedback).toHaveText("Your answers weren’t accepted. Review them and submit again.");
  await expectReachableFocus(feedback);
  await expect(panel.getByRole("radio", { checked: true })).toHaveCount(8);
  await expect(panel).not.toContainText("Fixture-only diagnostic");
  await expect(panel.getByRole("button", { name: "Check your Arrival Class" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("arrival-answer-rejection.png"), animations: "disabled", scale: "css" });

  const next = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(next);
  await expectReachableFocus(submit);
  expect(state.arrivalWrites).toHaveLength(1);
  expect(state.arrivalWrites[0]).toMatchObject({
    payload: { answers: questions.map(({ questionId }) => ({ questionId, optionId: "compare" })) },
    idempotencyKey: expect.any(String),
  });
});


test("an unconfirmed Arrival is checked before retrying the original submission", async ({ page, baseURL, isMobile }) => {
  test.setTimeout(60_000);
  await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 1024, height: 720 });
  const state = await openWorldMapFixture(page, baseURL, {
    countries: [],
    arrivalModel: requiredArrival,
    arrivalReply: state => {
      if (state.arrivalWrites.length === 1) return isMobile ? null : { json: { ok: true } };
      state.setArrival(confirmedArrival);
      return { json: { ok: true, arrival: confirmedArrival } };
    },
  });
  const panel = page.locator('[aria-labelledby="world-arrival-title"]');
  await selectAnswers(panel.getByRole("group"), page, isMobile);
  await panel.getByRole("button", { name: "Submit answers" }).click();

  await expect(panel.getByRole("heading", { name: "Check your result" })).toBeVisible();
  await expectReachableFocus(panel.getByRole("button", { name: "Check your Arrival Class" }));
  const retry = panel.getByRole("button", { name: "Retry original answers" });
  await expect(retry).toHaveCount(0);
  const reads = state.reads;
  await panel.getByRole("button", { name: "Check your Arrival Class" }).click();
  await expect(panel.getByRole("status")).toHaveText("No Arrival Class is recorded yet.");
  expect(state.reads).toBeGreaterThan(reads);
  expect(state.arrivalWrites).toHaveLength(1);
  await retry.click();

  await expect(panel.getByRole("heading", { name: "Analyst" })).toBeVisible();
  expect(state.arrivalWrites).toHaveLength(2);
  expect(state.arrivalWrites[0].idempotencyKey).toBeTruthy();
  expect(state.arrivalWrites[1]).toEqual(state.arrivalWrites[0]);
  await page.reload();
  await expect(panel.getByRole("heading", { name: "Analyst" })).toBeVisible();
  expect(state.arrivalWrites).toHaveLength(2);
});
