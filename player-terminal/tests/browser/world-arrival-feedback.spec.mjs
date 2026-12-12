import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const questions = Array.from({ length: 8 }, (_, index) => ({
  questionId: `arrival-question-${index + 1}`,
  prompt: `질문 ${index + 1} · Which approach would you take in this class exercise?`,
  options: [
    { optionId: "compare", label: "측정값 비교 · Compare the recorded observations" },
    { optionId: "test", label: "가설 실험 · Test the proposed hypothesis" },
  ],
}));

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
  const state = await openConnectedDepartureFixture(page, baseURL, {
    arrivalModel: { required: true, questionnaire: { questionnaireId: "arrival-class-feedback", version: "1.0.0", questions }, assignment: null },
    arrivalResponse: () => reply,
  });
  const panel = page.locator('[aria-labelledby="world-arrival-title"]');
  const groups = panel.getByRole("group");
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

  const submit = panel.getByRole("button", { name: "Submit answers" });
  await submit.evaluate(button => button.scrollIntoView({ block: "center" }));
  try {
    if (isMobile) await submit.tap();
    else await submit.press("Enter");
    await expectReachableFocus(panel.getByRole("heading", { name: "Submitting answers" }));
  } finally {
    release({ status: 400, json: { error: { code: "arrival_answers_invalid", message: "Fixture-only diagnostic" } } });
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
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]).toMatchObject({
    path: "/players/me/arrival-class",
    payload: { answers: questions.map(({ questionId }) => ({ questionId, optionId: "compare" })) },
    idempotencyKey: expect.any(String),
  });
});
