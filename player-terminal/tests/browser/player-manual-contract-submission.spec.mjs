import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const key = "workshop-field-observations";
const other = "other-classroom-work";
const title = "Workshop field observations";
const material = "국제 교실 표본 · InternationalWorkshopSampleForClassroomEvidence";
const note = "교실 작업을 기록했습니다. The field notes include three samples and two market comparisons.";
const feedback = "표본의 날짜를 추가하세요.\n2. Explain the <recorded> London observation & compare it with the classroom baseline. InternationalWorkshopObservationsComparisonAcrossTwoLocalClassroomMarketsIdentifier.";
const link = "https://example.test/";
const contractPath = "/players/me/contracts";
const csrfToken = "R".repeat(43);
const nextCsrf = "S".repeat(43);
const firstStamp = "2026-12-11T03:20:01.000001Z";
const secondStamp = "2026-12-11T03:20:01.000002Z";

function progress(status, details = {}) {
  return { contractKey: key, status, ...details };
}

function recorded(evidencePayload, details = {}) {
  return progress("submitted", { submittedAt: firstStamp, evidencePayload, ...details });
}

function deferred() {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  return { pending, release };
}

async function mountSubmission(page, baseURL, testInfo, { startAvailable = false, choiceQuestions, completionMode = "manual_review" } = {}) {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const player = { playerIdentifier: "CARD-44", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const nextPlayer = { ...player, playerIdentifier: "CARD-55", displayName: "Other fixture student" };
  const gameSession = { name: "Workshop fixture class", status: "active" };
  const nextGame = { name: "Second workshop class", status: "active" };
  const defaultContract = {
    contractKey: key, title, status: "active", completionMode,
    requirementsPayload: { manualText: "Complete the worksheet.\nAdd the comparison." },
    itemReferences: [{ relationship: "listed_requirement", canonicalItemKey: "workshop-sample", itemName: material, quantity: 3, availability: "active" }],
    itemRequirementCoverage: "available",
    ...(choiceQuestions ? { metadata: { materials: [{ type: "quiz", questions: choiceQuestions }] } } : {}),
  };
  const contracts = [defaultContract, { ...defaultContract, contractKey: other, title: "Other classroom work", itemReferences: [] }];
  const state = { record: startAvailable ? null : progress("in_progress"), accepts: [], reads: [], writes: [] };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: "econovaria_player_session", value: "v1.manual-contract-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript(session => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, csrfToken, player, gameSession, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt, storedAt: expiresAt });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({ environment: "development", projectRef: "localdevelopment0000",
      supabaseUrl: baseURL, supabasePublishableKey: "sb_publishable_player_manual_contract_fixture" })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    const headers = await request.allHeaders();
    const currentClass = state.secondClass;
    const session = currentClass ? { player: nextPlayer, gameSession: nextGame } : { player, gameSession };
    const respond = json => route.fulfill({ json });
    if (path === "/players/me") return respond({ ok: true, ...session, session: { status: "active", expiresAt }, balances: [] });
    if (path === "/players/me/capabilities") return respond({
      ok: true, schemaVersion: 1, manifestVersion: "manual-contract-fixture", service: "classroom-api",
      capabilities: { routes: { dashboard: true, contracts: true }, actions: { contractAccept: startAvailable, contractSubmit: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: contractPath }] },
        ...(startAvailable ? [{ key: "contractAccept", operations: [{ method: "POST", pathTemplate: `${contractPath}/:contractKey/accept` }] }] : []),
        { key: "contractSubmit", operations: [{ method: "POST", pathTemplate: `${contractPath}/:contractKey/submit` }] },
      ],
    });
    if (path === "/players/me/game/dashboard") return respond({ ...session, me: session.player, public: {} });
    if (path === contractPath && request.method() === "GET") {
      const firstRecord = state.record;
      const extraRecord = state.otherRecord ?? progress("in_progress", { contractKey: other });
      state.reads.push({ query: url.search, currentClass });
      if (!currentClass && state.holdRead) await state.holdRead;
      if (!currentClass && state.readError) return route.fulfill({ status: 503, json: { error: { code: "read_unavailable" } } });
      const rows = currentClass ? [{ ...defaultContract, title: "Second class assignment" }] : state.retired ? [contracts[1]] : contracts;
      return respond({ ok: true, contracts: rows, progress: currentClass ? [progress("in_progress")] : [firstRecord, extraRecord].filter(Boolean) });
    }
    if (startAvailable && path === `${contractPath}/${key}/accept` && request.method() === "POST") {
      state.accepts.push({ path, csrf: headers["x-econovaria-csrf-token"] });
      state.record = progress("in_progress");
      return respond({ ok: true, alreadyAccepted: false,
        contract: { contractKey: key, status: "in_progress", acceptedAt: firstStamp } });
    }
    if (path.endsWith("/submit") && request.method() === "POST") {
      const body = request.postDataJSON();
      const sessionCookie = (await page.context().cookies(url.href)).find((cookie) => cookie.name === "econovaria_player_session");
      expect(sessionCookie?.httpOnly).toBe(true);
      // WebKit's request interception omits HttpOnly cookies from its reported headers.
      if (page.context().browser()?.browserType().name() !== "webkit") expect(headers.cookie).toContain("econovaria_player_session=");
      state.writes.push({ path, query: url.search, csrf: headers["x-econovaria-csrf-token"],
        player: headers["x-player-id"], game: headers["x-game-session-id"], token: headers["x-player-session-token"], body });
      if (state.holdWrite) await state.holdWrite;
      if (state.saveAndLose) {
        state.record = recorded(state.saveAndLose);
        return route.abort("failed");
      }
      if (state.reply) return route.fulfill(state.reply);
      state.record = recorded(body.evidencePayload, state.writes.length > 1 ? { submittedAt: secondStamp } : {});
      return respond({ ok: true, progress: state.record });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#contracts");
  if (startAvailable) await activate(page.locator('[data-player-contract-tab="Available"]'));
  const detail = page.locator(`[data-player-contract-detail-key="${key}"]`);
  await expect(detail.getByRole("heading", { name: title })).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).not.toContain("econovaria_player_session");
  return { detail, state };
}

async function activate(button) {
  await button.focus();
  await button.press("Enter");
}

function expectOnlyScopedWrite(state, draft = note) {
  expect(state.writes).toEqual([{ path: `${contractPath}/${key}/submit`, query: "", csrf: csrfToken,
    player: undefined, game: undefined, token: undefined,
    body: { evidencePayload: { note: draft, submissionUrl: link } } }]);
}

test("manual Contract submits once and refreshes exact Staff revision and approval", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo);
  await expect(detail.getByRole("region", { name: "Listed item requirements" })).toContainText(`${material} · 3 units`);
  await expect(detail.getByRole("region", { name: "Submission requirements" })).toContainText("Complete the worksheet.");
  const heading = detail.getByRole("heading", { name: title });
  const response = detail.getByRole("textbox", { name: "Submission response" });
  const submit = detail.getByRole("button", { name: "Submit for review" });
  await response.fill(note);
  await detail.getByRole("textbox", { name: /Submission link/ }).fill("https://example.test");
  const pending = deferred();
  state.holdWrite = pending.pending;
  await activate(submit);
  await expect(detail.getByRole("region", { name: "Submission status" })).toContainText("Sending your response");
  await expect(submit).toBeDisabled();
  await expect(response).toHaveValue(note);
  await expect.poll(() => state.writes.length).toBe(1);
  const initialReads = state.reads.length;
  pending.release();
  await expect(detail.getByText("Submission received")).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  expectOnlyScopedWrite(state);
  expect(state.reads.length).toBeGreaterThan(initialReads);
  const recordedSubmission = detail.getByRole("region", { name: "Recorded submission" });
  await expect(recordedSubmission).toContainText(note);
  await expect(recordedSubmission).toContainText(link);

  state.record = { ...state.record, status: "in_progress", resultPayload: { feedback } };
  await activate(detail.getByRole("button", { name: "Refresh review status" }));
  await expect(detail.getByText("Revision requested", { exact: true })).toBeVisible();
  const requestedFeedback = detail.locator(".player-terminal-review-banner p");
  expect(await requestedFeedback.innerText()).toBe(feedback);
  await expect(requestedFeedback.locator("recorded")).toHaveCount(0);
  await expect(response).toHaveValue(note);
  await expect(detail.getByRole("button", { name: "Resubmit for review" })).toBeEnabled();
  await requestedFeedback.scrollIntoViewIfNeeded();
  await expect(requestedFeedback).toBeInViewport({ ratio: 0.97 });
  expect(await detail.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("manual-contract-staff-revision.png"), animations: "disabled", scale: "css" });
  expectOnlyScopedWrite(state);

  await response.fill(`${note}\nAdded sample dates.`);
  await activate(detail.getByRole("button", { name: "Resubmit for review" }));
  await expect(detail.getByText("Submission received")).toBeVisible();
  await expect(recordedSubmission).toContainText("Added sample dates.");
  expect(state.writes).toHaveLength(2);
  state.record = { ...state.record, status: "completed", completedAt: "2026-12-11T03:35:00.000000Z",
    resultPayload: { feedback: "Approved after reviewing the added dates." } };
  await activate(detail.getByRole("button", { name: "Refresh review status" }));
  await expect(recordedSubmission.getByText("Approved after reviewing the added dates.", { exact: true })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Resubmit for review" })).toHaveCount(0);
  expect(state.writes).toHaveLength(2);
});

test("manual Contract retains an unconfirmed draft and reconciles only its own recorded response", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo);
  const response = detail.getByRole("textbox", { name: "Submission response" });
  const submit = detail.getByRole("button", { name: "Submit for review" });
  const check = detail.getByRole("button", { name: "Check submission status" });
  const notice = detail.getByRole("region", { name: "Submission status" });
  const evidencePayload = { note, submissionUrl: link };
  state.reply = { status: 503, json: { error: { code: "REMOTE_UNAVAILABLE" } } };
  await response.fill(note);
  await detail.getByRole("textbox", { name: /Submission link/ }).fill(link);
  await activate(submit);
  await expect(notice).toContainText("We couldn’t confirm your submission.");
  await expect(check).toBeFocused();
  await expect(check).toBeInViewport();
  await expect(submit).toBeDisabled();
  await expect(response).toHaveValue(note);
  await expect(detail.getByText("Submission received")).toHaveCount(0);
  const shellRecovery = page.getByText(/may have completed|retry this action/i);
  await expect(shellRecovery).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("manual-contract-unconfirmed-submit.png"), animations: "disabled", scale: "css" });

  state.readError = true;
  await activate(check);
  await expect(notice).toContainText("We couldn’t confirm your submission.");
  await expect(submit).toBeDisabled();
  state.readError = false;
  state.otherRecord = recorded(evidencePayload, { contractKey: other });
  await activate(check);
  await expect(notice).toContainText("We couldn’t confirm your submission.");
  await expect(response).toHaveValue(note);
  await expect(submit).toBeDisabled();
  expectOnlyScopedWrite(state);

  state.record = recorded(evidencePayload);
  await activate(check);
  await expect(detail.getByText("Submission received")).toBeVisible();
  await expect(detail.getByRole("region", { name: "Recorded submission" })).toContainText(note);
  await expect(submit).toHaveCount(0);
  expectOnlyScopedWrite(state);
  expect(state.reads.every(({ query }) => query === "")).toBe(true);
});

test("a saved attendance assignment keeps written review and recovers the exact submission", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo, { completionMode: "attendance_scan" });
  const response = detail.getByRole("textbox", { name: "Submission response" });
  const submit = detail.getByRole("button", { name: "Submit for review" });
  const check = detail.getByRole("button", { name: "Check submission status" });
  await expect.soft(detail.getByText("Your teacher will review your submission.", { exact: true })).toBeVisible({ timeout: 1500 });
  await response.fill(note);
  await detail.getByRole("textbox", { name: /Submission link/ }).fill(link);
  state.saveAndLose = { note, submissionUrl: link };
  await activate(submit);
  await expect(check).toBeFocused({ timeout: 3500 });
  await expect(submit).toBeDisabled();
  await expect(response).toHaveValue(note);
  await expect(detail.getByText("Submission received", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("saved-attendance-unconfirmed-response.png"), animations: "disabled", scale: "css" });
  await activate(check);
  const submission = detail.getByRole("region", { name: "Recorded submission" });
  await expect(submission).toContainText(note);
  await expect(submission).toContainText(link);
  await expect(detail.getByText("Your work is awaiting review.", { exact: true })).toBeVisible();
  expectOnlyScopedWrite(state);

  state.record = { ...state.record, status: "in_progress", resultPayload: { feedback } };
  await activate(detail.getByRole("button", { name: "Refresh review status" }));
  await expect(detail.getByText("Revision requested", { exact: true })).toBeVisible();
  await expect(response).toHaveValue(note);
  await expect(detail.getByRole("textbox", { name: /Submission link/ })).toHaveValue(link);
  expect(await detail.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expectOnlyScopedWrite(state);
});

test("manual Contract confirms exact chosen answers after a lost reply and preserves them for a revision", async ({ page, baseURL }, testInfo) => {
  const questions = [
    { questionKey: "field_sample", prompt: "Which classroom sample did you use?",
      options: [{ optionKey: "pond", label: "Pond sample" }, { optionKey: "market", label: material }] },
    { questionKey: "next_step", prompt: "What do you do next?",
      options: [{ optionKey: "measure", label: "Measure a second sample" }, { optionKey: "repeat", label: "Repeat the observation" }] },
  ];
  const { detail, state } = await mountSubmission(page, baseURL, testInfo, { choiceQuestions: questions });
  const sample = detail.getByRole("radio", { name: new RegExp(material) });
  const repeat = detail.getByRole("radio", { name: /Repeat the observation/ });
  const submit = detail.getByRole("button", { name: "Submit answers" });
  const check = detail.getByRole("button", { name: "Check submission status" });
  const sampleCard = detail.locator(".player-terminal-v2-choice-card").filter({ hasText: material });
  const sampleLabel = sampleCard.getByText(material, { exact: true });
  await sampleLabel.scrollIntoViewIfNeeded();
  expect(await sampleCard.evaluate((card) => card.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(await sampleLabel.evaluate((label) => label.scrollWidth - label.clientWidth)).toBeLessThanOrEqual(1);
  expect(await detail.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("manual-contract-choice-labels.png"), animations: "disabled", scale: "css" });
  await sample.check();
  await activate(submit);
  await expect(repeat).not.toBeChecked();
  expect(state.writes).toHaveLength(0);
  await repeat.check();
  const answers = [{ questionKey: "field_sample", optionKey: "market" }, { questionKey: "next_step", optionKey: "repeat" }];
  const savedAnswers = answers.map((answer, index) => ({
    ...answer, prompt: questions[index].prompt, answer: questions[index].options[1].label,
  }));
  state.saveAndLose = { answers: savedAnswers };
  await activate(submit);
  await expect(check).toBeFocused();
  await expect(sample).toBeChecked();
  await expect(repeat).toBeChecked();
  await expect(sample).toBeDisabled();
  await expect(submit).toBeDisabled();
  expect(state.writes.map(({ body }) => body)).toEqual([{ evidencePayload: { answers } }]);

  state.readError = true;
  await activate(check);
  await expect(detail.getByText(/We couldn’t confirm/)).toBeVisible();
  await expect(check).toBeFocused();
  state.readError = false;
  await activate(check);
  const submission = detail.getByRole("region", { name: "Recorded submission" });
  await expect(submission).toContainText(material);
  await expect(submission).toContainText("Repeat the observation");
  await expect(detail.getByText("Submission received", { exact: true })).toBeVisible();
  await expect(check).toHaveCount(0);
  expect(state.writes).toHaveLength(1);

  state.record = { ...state.record, status: "in_progress", resultPayload: { feedback: "Measure a second sample." } };
  await activate(detail.getByRole("button", { name: "Refresh review status" }));
  await expect(detail.getByText("Revision requested", { exact: true })).toBeVisible();
  await expect(sample).toBeChecked();
  await expect(repeat).toBeChecked();
  await expect(submission).toContainText("Repeat the observation");
  await detail.getByRole("radio", { name: /Measure a second sample/ }).check();
  await detail.getByRole("textbox", { name: "Add context (optional)" }).fill(note);
  await expect(submission).toContainText("Repeat the observation");
  state.saveAndLose = null;
  await activate(detail.getByRole("button", { name: "Resubmit answers" }));
  await expect(submission).toContainText("Measure a second sample");
  await expect(submission).toContainText(note);
  await expect(submission).not.toContainText("Repeat the observation");
  expect(state.writes.map(({ body }) => body)).toEqual([
    { evidencePayload: { answers } },
    { evidencePayload: { answers: [answers[0], { questionKey: "next_step", optionKey: "measure" }], note } },
  ]);
});

test("Contract acceptance and unconfirmed submission have distinct feedback", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo, { startAvailable: true });
  await activate(detail.getByRole("button", { name: "Accept contract" }));
  await expect(page.locator(".player-terminal-toast")).toHaveText("Contract accepted.");
  assertSingleAcceptance();
  await activate(page.locator('[data-player-contract-tab="Active"]'));
  await activate(page.locator(`[data-player-contract-select="${key}"]`));
  const response = detail.getByRole("textbox", { name: "Submission response" });
  await response.fill(note);
  await detail.getByRole("textbox", { name: /Submission link/ }).fill(link);
  state.reply = { status: 503, json: { error: { code: "REMOTE_UNAVAILABLE" } } };
  const submit = detail.getByRole("button", { name: "Submit for review" });
  await activate(submit);
  await expect(detail.getByRole("region", { name: "Submission status" })).toContainText("We couldn’t confirm your submission.");
  await expect(submit).toBeDisabled();
  await expect(response).toHaveValue(note);
  await expect(page.getByText("Action completed and current information refreshed.", { exact: true })).toHaveCount(0);
  expectOnlyScopedWrite(state);
  assertSingleAcceptance();

  function assertSingleAcceptance() {
    expect(state.accepts).toEqual([{ path: `${contractPath}/${key}/accept`, csrf: csrfToken }]);
  }
});

test("manual Contract conflict restores the exact draft and a held old read retires on session change", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo);
  const response = detail.getByRole("textbox", { name: "Submission response" });
  const url = detail.getByRole("textbox", { name: /Submission link/ });
  const submit = detail.getByRole("button", { name: "Submit for review" });
  const check = detail.getByRole("button", { name: "Check submission status" });
  state.reply = { status: 409, json: { error: { code: "contract_progress_changed" } } };
  await response.fill(note);
  await url.fill(link);
  await activate(submit);
  await expect(detail.getByRole("region", { name: "Submission status" })).toContainText("The Contract changed");
  await expect(submit).toBeDisabled();
  await activate(check);
  await expect(submit).toBeEnabled();
  await expect(response).toHaveValue(note);
  expectOnlyScopedWrite(state);

  state.reply = { status: 503, json: { error: { code: "REMOTE_UNAVAILABLE" } } };
  await activate(submit);
  await expect(check).toBeVisible();
  state.record = recorded({ note, submissionUrl: link });
  const oldRead = deferred();
  state.holdRead = oldRead.pending;
  const request = page.waitForRequest((entry) => entry.method() === "GET" && entry.url().includes(`/proxy${contractPath}`));
  await activate(check);
  await request;
  state.secondClass = true;
  try {
    await page.evaluate(({ csrfToken }) => globalThis.Econovaria.playerTerminal.connectSession({
      authenticated: true, csrfToken, gameSessionId: "workshop-second-class",
    }), { csrfToken: nextCsrf });
  } finally {
    oldRead.release();
  }
  await expect(detail.getByRole("heading", { name: "Second class assignment" })).toBeVisible();
  await expect(response).toHaveValue("");
  await expect(submit).toBeEnabled();
  await expect(detail.getByRole("region", { name: "Submission status" })).toHaveCount(0);
  expect(state.writes).toHaveLength(2);
});

test("manual Contract requires exact acknowledgement and keeps a withdrawn Contract separate", async ({ page, baseURL }, testInfo) => {
  const { detail, state } = await mountSubmission(page, baseURL, testInfo);
  state.reply = { status: 200, json: { ok: true, progress: recorded({ note, submissionUrl: link }, { contractKey: other }) } };
  await detail.getByRole("textbox", { name: "Submission response" }).fill(note);
  await detail.getByRole("textbox", { name: /Submission link/ }).fill(link);
  const submit = detail.getByRole("button", { name: "Submit for review" });
  const check = detail.getByRole("button", { name: "Check submission status" });
  await activate(submit);
  await expect(detail.getByText(/We couldn’t confirm your submission/)).toBeVisible();
  await expect(detail.getByText("Submission received")).toHaveCount(0);
  await expect(submit).toBeDisabled();
  state.retired = true;
  await activate(check);
  await expect(detail.getByRole("heading", { name: "Contract unavailable" })).toBeVisible();
  await expect(detail.getByText(/no longer available in your current list/)).toBeVisible();
  await expect(submit).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Other classroom work" })).toHaveCount(0);
  await activate(detail.getByText("Read your draft", { exact: true }));
  await expect(detail.getByText(note, { exact: true })).toBeVisible();
  expectOnlyScopedWrite(state);
});
