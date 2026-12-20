import { expect, test } from "@playwright/test";

const THREAD = `thr_${"a".repeat(32)}`;
const MESSAGE = `msg_${"b".repeat(32)}`;

async function mountMessagingFixture(page, allowPlayerReplies = true) {
  await page.goto("/#messages");
  await expect(page.locator("#player-main-content .player-terminal-page")).toBeVisible();
  await expect(page.locator(".player-terminal-route-skeleton")).toHaveCount(0);
  await page.evaluate(async ({ threadId, messageId, allowPlayerReplies }) => {
    const { renderMessagesPage } = await import("/src/pages/messages-page.js");
    document.querySelector("#playerMessagingBrowserFixture")?.remove();
    const fixture = document.createElement("div");
    fixture.id = "playerMessagingBrowserFixture";
    fixture.className = "player-terminal-overview player-terminal-page-host";
    fixture.setAttribute("data-testid", "messaging-browser-fixture");
    fixture.innerHTML = renderMessagesPage({
      messages: {
        unread: 1,
        threads: [{
          id: threadId,
          type: "player",
          title: "<script>Trade</script>",
          preview: "Coordinate before close.",
          time: "Now",
          unread: 1,
          tone: "cyan",
          initials: "TC",
          rawStatus: "active",
          allowPlayerReplies,
          members: "2 participants",
          status: "Active",
          messages: [{
            id: messageId,
            self: false,
            initials: "P2",
            sender: "Player Two",
            time: "Now",
            body: "<img src=x onerror=alert(1)>",
          }],
        }],
      },
    }, { messageThreadId: threadId });
    document.body.append(fixture);
  }, { threadId: THREAD, messageId: MESSAGE, allowPlayerReplies });
  return page.getByTestId("messaging-browser-fixture");
}

test("Messages page selects accepted friends without exposing attachments", async ({ page }) => {
  const fixture = await mountMessagingFixture(page);
  await expect(fixture.getByRole("heading", { name: "Messages" })).toBeVisible();
  const disclosure = fixture.locator("details").filter({ hasText: "Message a friend" });
  await expect(disclosure).not.toHaveAttribute("open", "");
  await disclosure.locator("summary").press("Enter");
  await expect(disclosure).toHaveAttribute("open", "");
  const createForm = disclosure.locator('[data-endpoint="messageThreadCreate"]');
  await expect(createForm).toBeVisible();
  await expect(createForm.locator('select[name="recipientPlayerId"]')).toBeDisabled();
  await expect(createForm.locator('[name="body"]')).toHaveAttribute("maxlength", "1000");
  await expect(fixture.locator('[data-endpoint="messageSend"]')).toBeVisible();
  await expect(fixture.locator('[data-endpoint="messageRead"]')).toHaveCount(0);
  await expect(fixture.locator('[data-player-message-unread="true"]')).toHaveCount(1);
  const attachment = fixture.getByRole("button", { name: "Attachments are unavailable" });
  await expect(attachment).toBeDisabled();
  await expect(fixture).toContainText("Attachments are disabled");
  await expect(fixture).toContainText("<script>Trade</script>");
  await expect(fixture).toContainText("<img src=x onerror=alert(1)>");
  await expect(fixture.locator("script")).toHaveCount(0);
  await expect(fixture.locator("img[src='x']")).toHaveCount(0);
  await expect(fixture).not.toContainText(/00000000-0000-4000-8000-/);

  const recipient = createForm.locator('[name="recipientPlayerId"]');
  await page.evaluate(async () => {
    const { createMessageFriendControls } = await import("/src/features/messages/message-friend-controls.js");
    const mount = document.getElementById("playerMessagingBrowserFixture");
    createMessageFriendControls({ mount, api: { async execute(endpoint, payload) {
      if (endpoint !== "messageFriends" || payload.operation !== "list") throw new Error("Unexpected lookup");
      if (globalThis.messagingFixtureRateLimited) throw Object.assign(new Error("Rate limited"), { status: 429, retryAfterMs: 62_000 });
      return { result: { canRequest: globalThis.messagingFixtureCanRequest !== false, people: [
        { name: "Player Two", playerId: "PLAYER-002", relationship: "friend", revision: 2 },
        { name: "Player Three", playerId: "PLAYER-003", relationship: "outgoing", revision: 1 },
      ] } };
    } } });
  });
  await createForm.getByRole("button", { name: "Load friends" }).click();
  await expect(recipient).toBeEnabled();
  await expect(recipient.locator("option")).toHaveCount(2);
  await recipient.selectOption("PLAYER-002");
  await recipient.focus();
  await expect(recipient).toBeFocused();
  const policyStatus = createForm.getByText("New conversations aren’t available right now. You can still read your conversations.");
  await expect(policyStatus).toBeHidden();
  await page.evaluate(() => { globalThis.messagingFixtureCanRequest = false; });
  await createForm.getByRole("button", { name: "Load friends" }).click();
  await expect(policyStatus).toBeVisible();
  await expect(recipient).toBeDisabled();
  await expect(recipient).toHaveValue("PLAYER-002");
  await expect(createForm.getByRole("button", { name: "Send message" })).toBeDisabled();
  await expect(fixture.locator(".player-terminal-message-log")).toBeVisible();
  await page.evaluate(() => { globalThis.messagingFixtureCanRequest = true; });
  await createForm.getByRole("button", { name: "Load friends" }).click();
  await expect(policyStatus).toBeHidden();
  await expect(recipient).toBeEnabled();
  await page.evaluate(() => { globalThis.messagingFixtureRateLimited = true; });
  await createForm.getByRole("button", { name: "Load friends" }).press("Enter");
  await expect(fixture.getByText("Too many requests for Friends. Try again in 62 seconds.")).toBeVisible();
  await expect(recipient).toHaveValue("PLAYER-002");
  const overflow = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.body.scrollWidth - document.body.clientWidth,
  ));
  expect(overflow).toBeLessThanOrEqual(1);
});

test("Opening unread conversation and replying use one central mutation dispatcher", async ({ page }) => {
  const fixture = await mountMessagingFixture(page);
  await page.evaluate(async ({ threadId }) => {
    const { installMessageIntentAdapter } = await import("/src/features/messages/message-intent-adapter.js");
    const mount = document.getElementById("playerMessagingBrowserFixture");
    globalThis.__messageReadDispatchCount = 0;
    globalThis.__messageSendDispatchCount = 0;
    globalThis.__messageSelectionCount = 0;
    globalThis.__messageReadCommittedCount = 0;

    mount.addEventListener("econovaria:player-message-read-committed", (event) => {
      if (event.detail?.threadId === threadId) globalThis.__messageReadCommittedCount += 1;
    });

    mount.addEventListener("submit", (event) => {
      const form = event.target.closest?.("[data-player-form]");
      if (!(form instanceof HTMLFormElement)) return;
      event.preventDefault();
      const endpointKey = form.dataset.endpoint;
      const values = Object.fromEntries(new FormData(form).entries());
      if (endpointKey === "messageRead") {
        if (values.threadId !== threadId) throw new Error("Central dispatcher received a different public thread.");
        globalThis.__messageReadDispatchCount += 1;
        queueMicrotask(() => {
          const control = mount.querySelector(`[data-player-message-thread="${threadId}"]`);
          control?.removeAttribute("data-player-message-unread");
          control?.querySelector("i")?.remove();
        });
        return;
      }
      if (endpointKey === "messageSend") {
        const body = String(values.body || "").trim();
        if (!body) throw new Error("Central dispatcher received an empty reply.");
        globalThis.__messageSendDispatchCount += 1;
        const paragraph = document.createElement("p");
        paragraph.textContent = body;
        mount.querySelector(".player-terminal-message-log")?.append(paragraph);
      }
    });

    mount.addEventListener("click", (event) => {
      const control = event.target.closest?.("[data-player-message-thread]");
      if (control) globalThis.__messageSelectionCount += 1;
    });

    globalThis.__messageIntentAdapter = installMessageIntentAdapter({ mount });
  }, { threadId: THREAD });

  const unread = fixture.locator('[data-player-message-unread="true"]');
  await unread.click();
  await expect.poll(() => page.evaluate(() => globalThis.__messageReadDispatchCount)).toBe(1);
  await expect.poll(() => page.evaluate(() => globalThis.__messageReadCommittedCount)).toBe(1);
  await expect.poll(() => page.evaluate(() => globalThis.__messageSelectionCount)).toBe(1);
  await expect(fixture.locator('[data-player-message-unread="true"]')).toHaveCount(0);
  await expect(fixture.locator('form[data-player-form="message-read-command"]')).toHaveCount(0);

  const reply = "Connected reply persisted";
  const form = fixture.locator(`form[data-endpoint="messageSend"][data-thread-id="${THREAD}"]`);
  await form.locator('[name="body"]').fill(reply);
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => page.evaluate(() => globalThis.__messageSendDispatchCount)).toBe(1);
  await expect(fixture.locator(".player-terminal-message-log p").filter({ hasText: reply })).toHaveCount(1);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => globalThis.__messageReadDispatchCount)).toBe(1);
  expect(await page.evaluate(() => globalThis.__messageSendDispatchCount)).toBe(1);
});

test("accepting adds a recipient and removal clears it without hiding conversation history", async ({ page }) => {
  const fixture = await mountMessagingFixture(page);
  await page.evaluate(async () => {
    const { createMessageFriendControls } = await import("/src/features/messages/message-friend-controls.js");
    const mount = document.getElementById("playerMessagingBrowserFixture");
    let relationship = "incoming";
    globalThis.__replyPolicyRefreshes = [];
    createMessageFriendControls({ mount, onPolicyChanged: (operation) => globalThis.__replyPolicyRefreshes.push(operation),
      api: { async execute(_endpoint, payload) {
      if (payload.operation === "accept") {
        if (payload.recipientPlayerId !== "PLAYER-002" || payload.revision !== 1) throw new Error("Unexpected accept");
        relationship = "friend";
      }
      if (payload.operation === "remove") {
        if (payload.recipientPlayerId !== "PLAYER-002" || payload.revision !== 2) throw new Error("Unexpected remove");
        relationship = "none";
      }
      return { result: { canRequest: true, updated: payload.operation !== "list",
        people: relationship === "none" ? [] : [{ name: "Player Two", playerId: "PLAYER-002",
          relationship, revision: relationship === "friend" ? 2 : 1 }] } };
    } } });
  });
  const friends = fixture.locator("details").filter({ hasText: "Both players must agree" });
  await friends.locator("summary").click();
  await friends.getByRole("button", { name: "Refresh friends and requests" }).click();
  const create = fixture.locator('[data-endpoint="messageThreadCreate"]');
  await create.locator("..").locator("summary").click();
  const recipient = create.locator("select");
  await expect(recipient).toBeDisabled();
  await friends.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(recipient).toBeEnabled();
  await recipient.selectOption("PLAYER-002");
  await friends.getByRole("button", { name: "Remove friend" }).click();
  await expect(recipient).toBeDisabled();
  await expect(recipient).toHaveValue("");
  expect(await page.evaluate(() => globalThis.__replyPolicyRefreshes)).toEqual(["accept", "remove"]);
  await expect(fixture.locator(".player-terminal-message-log")).toContainText("<img src=x onerror=alert(1)>");
});

test("a historical Player thread with denied replies retains history and removes the composer", async ({ page }) => {
  const fixture = await mountMessagingFixture(page, false);
  await expect(fixture.locator(".player-terminal-message-log")).toContainText("<img src=x onerror=alert(1)>");
  await expect(fixture.getByText("You can read this conversation, but you can’t reply.")).toBeVisible();
  await expect(fixture.locator('form[data-endpoint="messageSend"]')).toHaveCount(0);
});

test("Friends search survives a Messages rerender and is cleared on session change", async ({ page }) => {
  const fixture = await mountMessagingFixture(page);
  await page.evaluate(async () => {
    const { createMessageFriendControls } = await import("/src/features/messages/message-friend-controls.js");
    const mount = document.getElementById("playerMessagingBrowserFixture");
    const freshMarkup = mount.innerHTML;
    let session = 1;
    let resolveSearch;
    const friendControls = createMessageFriendControls({
      mount, capture: () => session, current: (ticket) => ticket === session,
      api: { execute: () => new Promise((resolve) => { resolveSearch = resolve; }) },
    });
    globalThis.__rerenderFriendsFixture = (rotate = false) => {
      if (rotate) session++;
      friendControls.beforeRender(true);
      mount.innerHTML = freshMarkup;
      friendControls.afterRender();
    };
    globalThis.__finishFriendsSearch = () => resolveSearch({ result: {
      canRequest: true, people: [{ name: "Player Two", playerId: "PLAYER-002", relationship: "none", revision: 0 }],
    } });
  });
  const friends = fixture.locator("details").filter({ hasText: "Both players must agree" });
  await friends.locator("summary").click();
  await friends.locator('[name="prefix"]').fill("Pl");
  await friends.getByRole("button", { name: "Search", exact: true }).click();
  await page.evaluate(() => {
    globalThis.__rerenderFriendsFixture();
    globalThis.__finishFriendsSearch();
  });
  await expect(friends.getByRole("button", { name: "Add friend", exact: true })).toBeVisible();
  await page.evaluate(() => globalThis.__rerenderFriendsFixture());
  await expect(friends.getByRole("button", { name: "Add friend", exact: true })).toBeVisible();
  await page.evaluate(() => globalThis.__rerenderFriendsFixture(true));
  await expect(fixture.locator("[data-player-friend-list] li")).toHaveCount(0);
  await expect(fixture.locator("[data-player-friend-recipient]")).toBeDisabled();
});
