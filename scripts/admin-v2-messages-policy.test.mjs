import test from "node:test";
import assert from "node:assert/strict";
import { createMessagesAdminClient } from "../admin/v2/src/routes/messages/MessagesApi.js";
import { normalizeMessagesPolicy } from "../admin/v2/src/routes/messages/MessagesPolicyPanel.js";
import { createMessagesRouteHarness } from "./fixtures/admin-messages-route-harness.mjs";
const gameId = "10000000-0000-4000-8000-000000000001";
const policyKey = "admin.messages.policy.update.fixture";
const payload = { data: { policy: { playerThreadsEnabled: true, defaultRetentionDays: 365, maxParticipants: 2, attachmentsEnabled: false } } };
function panel(options = {}) {
  const h = createMessagesRouteHarness();
  const calls = [];
  const api = { readPolicy: async (args) => { calls.push(["read", args]); return payload; },
    updatePolicy: async (args) => { calls.push(["write", args]); return withPolicy(args.policy); }, ...options.api };
  const view = h.createPolicyPanel({ api, gameId: options.gameId || gameId,
    createRequestKey: () => policyKey,
    hasPermission: options.hasPermission || (() => true), savedAttempt: options.savedAttempt, onAttemptChange: options.onAttemptChange });
  return { ...h, calls, view, form: h.nodes.find(n => n.tag === "form") };
}
function withPolicy(terms) {
  return { data: { policy: { ...payload.data.policy, ...terms } } };
}
function draft(h, days = "30") {
  h.fields.get("defaultRetentionDays").value = days;
  h.fields.get("playerThreadsEnabled").value = "false";
}
test("policy adapter sends only bounded settings to same-origin game BFF", async () => {
  const calls = [];
  const api = createMessagesAdminClient({ fetchImpl: async (...args) => { calls.push(args); return new Response(JSON.stringify(payload)); } });
  await api.readPolicy({ gameId });
  await api.updatePolicy({ gameId, policy: { playerThreadsEnabled: false, defaultRetentionDays: 30, privateId: "discard" }, idempotencyKey: policyKey });
  assert.equal(calls[0][0], `/api/admin/games/${gameId}/messages/policy`);
  assert.equal(calls[1][1].credentials, "include");
  assert.equal(calls[1][1].headers["Idempotency-Key"], policyKey);
  assert.deepEqual(JSON.parse(calls[1][1].body), { playerThreadsEnabled: false, defaultRetentionDays: 30 });
  for (const days of [0, 731, 1.5, "30", NaN]) await assert.rejects(api.updatePolicy({ gameId, policy: { playerThreadsEnabled: true, defaultRetentionDays: days }, idempotencyKey: policyKey }));
  await assert.rejects(api.updatePolicy({ gameId, policy: { playerThreadsEnabled: false, defaultRetentionDays: 30 } }));
  assert.equal(calls.length, 2);
});
test("policy projection fails closed and discards unknown fields", () => {
  assert.deepEqual(Object.keys(normalizeMessagesPolicy(payload)), ["playerThreadsEnabled", "defaultRetentionDays", "maxParticipants"]);
  for (const patch of [{ playerThreadsEnabled: "true" }, { attachmentsEnabled: true }, { defaultRetentionDays: 0 }, { defaultRetentionDays: 731 }, { maxParticipants: 1 }]) {
    assert.throws(() => normalizeMessagesPolicy({ data: { policy: { ...payload.data.policy, ...patch } } }));
  }
});
test("policy cannot load without moderation permission", async () => {
  const h = panel({ hasPermission: () => false }); await h.view.load(); assert.equal(h.calls.length, 0); h.view.destroy();
});
test("retention copy identifies future Player conversations and distinguishes expiry from deletion", async () => {
  const h = panel();
  const help = () => h.form.children.find((node) => node.textContent.includes("Attachments remain disabled")).textContent;
  const checkHelp = () => {
    assert.match(help(), /default expiry for new Player-created conversations in this game/);
    assert.match(help(), /existing expiry dates or the expiry used for teacher-created conversations/);
    assert.match(help(), /Expiry limits Player access; it does not by itself delete messages/);
  };
  assert.equal(h.fields.get("defaultRetentionDays").options.label, "Default retention for new Player conversations (days)");
  checkHelp();
  await h.view.load();
  checkHelp();
  draft(h);
  const submitting = h.form.dispatch("submit");
  const review = h.confirmations[0];
  assert.match(review.options.message, /Default retention for new Player-created conversations: 30 days/);
  assert.match(review.options.detail, /selected game/);
  assert.match(review.options.detail, /Existing expiry dates and teacher-created conversation expiry are unchanged/);
  assert.equal(await review.options.onConfirm(), true);
  checkHelp();
  assert.equal(h.nodes.find((node) => node.attrs.role === "status").textContent, "Messaging policy saved.");
  review.settle(true);
  await submitting;
  assert.equal(h.calls.length, 2);
  h.view.destroy();
});
test("policy requires loaded authoritative settings, valid days and explicit confirmation", async () => {
  const h = panel(); await h.form.dispatch("submit"); assert.equal(h.confirmations.length, 0);
  await h.view.load(); draft(h, ""); await h.form.dispatch("submit"); assert.equal(h.confirmations.length, 0);
  draft(h); const submitting = h.form.dispatch("submit"); assert.equal(h.calls.length, 1);
  await h.form.dispatch("submit"); assert.equal(h.confirmations.length, 1);
  await h.confirmations[0].options.onConfirm();
  assert.deepEqual(h.calls[1][1].policy, { playerThreadsEnabled: false, defaultRetentionDays: 30 });
  h.confirmations[0].settle(true); await submitting; h.view.destroy();
});
test("canceling policy review sends no mutation", async () => {
  const h = panel(); await h.view.load(); draft(h); const submitting = h.form.dispatch("submit");
  h.confirmations[0].settle(false); await submitting; assert.equal(h.calls.length, 1); h.view.destroy();
});
test("route exit aborts policy request and ignores its late result", async () => {
  let resolve, signal;
  const h = panel({ api: { readPolicy: args => { signal = args.signal; return new Promise(r => { resolve = r; }); } } });
  const loading = h.view.load(); h.view.destroy(); assert.equal(signal.aborted, true); resolve(payload); await loading;
  assert.equal(h.fields.get("defaultRetentionDays").control.value, "");
});
test("revoked permission at confirmation prevents policy mutation", async () => {
  let allowed = true; const h = panel({ hasPermission: () => allowed }); await h.view.load(); draft(h);
  const submitting = h.form.dispatch("submit"); allowed = false;
  assert.equal(await h.confirmations[0].options.onConfirm(), false); assert.equal(h.calls.length, 1);
  h.view.destroy(); await submitting;
});
test("failed load never enables default-value writes", async () => {
  const h = panel({ api: { readPolicy: async () => { throw new Error("private detail"); } } });
  await h.view.load(); draft(h); await h.form.dispatch("submit"); assert.equal(h.confirmations.length, 0);
  assert.ok(!JSON.stringify(h.nodes.map(n => n.textContent)).includes("private detail")); h.view.destroy();
});

test("only a typed policy rejection at HTTP 400 proves the request was rejected before writing", async () => {
  for (const [status, code, definite] of [
    [400, "invalid_admin_message_request", true],
    [400, "invalid_request", false],
    [503, "invalid_admin_message_request", false],
    [403, "insufficient_permission", false],
  ]) {
    const api = createMessagesAdminClient({ fetchImpl: async () => new Response(JSON.stringify({ error: { code } }), { status }) });
    await assert.rejects(api.updatePolicy({ gameId, policy: { playerThreadsEnabled: false, defaultRetentionDays: 30 }, idempotencyKey: policyKey }), (error) => {
      assert.equal(api.isPolicyUpdateRejected(error), definite);
      return true;
    });
  }
});

test("an unconfirmed policy update blocks repeat writes and preserves the reviewed draft until a successful read", async () => {
  for (const checkedDays of [30, 60]) {
    let reads = 0;
    let writes = 0;
    const h = panel({ api: {
      async readPolicy() {
        reads += 1;
        if (reads === 1) return payload;
        if (reads === 2) throw new Error("read unavailable");
        return withPolicy({ playerThreadsEnabled: false, defaultRetentionDays: checkedDays });
      },
      async updatePolicy({ policy }) {
        writes += 1;
        if (writes === 1) throw new Error("response lost");
        return withPolicy(policy);
      },
    } });
    const status = h.nodes.find((node) => node.attrs.role === "status");
    const save = h.nodes.find((node) => node.textContent === "Review policy changes");
    await h.view.load();
    assert.equal(save.disabled, true);
    draft(h);
    const submitting = h.form.dispatch("submit");
    const original = h.confirmations[0];
    assert.equal(await original.options.onConfirm(), false);
    await submitting;
    assert.match(status.textContent, /couldn’t confirm the save/);
    assert.equal(h.fields.get("defaultRetentionDays").getValue(), "30");
    assert.equal(h.fields.get("defaultRetentionDays").control.disabled, true);
    assert.equal(save.disabled, true);
    assert.equal(await original.options.onConfirm(), false);
    await h.form.dispatch("submit");
    assert.equal(h.confirmations.length, 1);
    assert.equal(writes, 1);
    const check = h.nodes.find((node) => node.textContent === "Check current policy");
    assert.equal(check.focuses.length, 1);
    await h.view.load();
    assert.match(status.textContent, /couldn’t check the current policy/);
    assert.equal(save.disabled, true);
    await h.view.load();
    assert.equal(writes, 1);
    assert.equal(h.fields.get("defaultRetentionDays").getValue(), "30");
    if (checkedDays === 30) {
      assert.equal(status.textContent, "The current policy matches your draft.");
      assert.equal(save.disabled, true);
    } else {
      const comparison = h.nodes.find((node) => node.attrs["aria-label"] === "Policy check result");
      assert.equal(comparison.hidden, false);
      assert.match(comparison.children[1].textContent, /60 days/);
      assert.match(comparison.children[3].textContent, /30 days/);
      assert.equal(save.disabled, false);
      const newReview = h.form.dispatch("submit");
      assert.equal(writes, 1);
      const confirmation = h.confirmations[1];
      assert.deepEqual(confirmation.options.changes, [{ label: "Default retention", before: "60 days", after: "30 days" }]);
      assert.equal(await confirmation.options.onConfirm(), true);
      confirmation.settle(true);
      await newReview;
      assert.equal(writes, 2);
    }
    h.view.destroy();
  }
});

test("a mismatched successful write response still needs a check and the in-flight class attempt survives leaving the route", async () => {
  let snapshot = null;
  let writeSignal;
  const sent = Promise.withResolvers();
  const hold = Promise.withResolvers();
  const first = panel({
    onAttemptChange: (attempt) => { snapshot = attempt; },
    api: { async updatePolicy({ signal }) { writeSignal = signal; sent.resolve(); return hold.promise; } },
  });
  await first.view.load();
  draft(first);
  const editing = first.form.dispatch("submit");
  const confirming = first.confirmations[0].options.onConfirm();
  await sent.promise;
  assert.deepEqual(snapshot.desired, { playerThreadsEnabled: false, defaultRetentionDays: 30 });
  first.view.destroy();
  assert.equal(writeSignal.aborted, true);
  hold.resolve(withPolicy({ playerThreadsEnabled: false, defaultRetentionDays: 30 }));
  assert.equal(await confirming, false);
  await editing;
  const reopened = panel({ savedAttempt: snapshot, onAttemptChange: (attempt) => { snapshot = attempt; } });
  assert.equal(reopened.fields.get("defaultRetentionDays").getValue(), "30");
  await reopened.form.dispatch("submit");
  assert.equal(reopened.confirmations.length, 0);
  await reopened.view.load();
  draft(reopened);
  const reviewingAgain = reopened.form.dispatch("submit");
  reopened.confirmations[0].close();
  await reviewingAgain;
  reopened.view.destroy();
  assert.equal(snapshot.checked, null);

  const mismatch = panel({ api: { async updatePolicy() { return payload; } } });
  await mismatch.view.load();
  draft(mismatch);
  const pending = mismatch.form.dispatch("submit");
  assert.equal(await mismatch.confirmations[0].options.onConfirm(), false);
  await pending;
  assert.match(mismatch.nodes.find((node) => node.attrs.role === "status").textContent, /couldn’t confirm the save/);
  mismatch.view.destroy();
});

test("a proven pre-write rejection keeps editing available without an unconfirmed receipt", async () => {
  const api = createMessagesAdminClient({ fetchImpl: async (_url, init) => new Response(JSON.stringify(init.method === "GET"
    ? payload : { error: { code: "invalid_admin_message_request" } }), { status: init.method === "GET" ? 200 : 400 }) });
  const h = panel({ api });
  await h.view.load();
  draft(h);
  const submitting = h.form.dispatch("submit");
  const dialog = h.confirmations[0];
  await assert.rejects(dialog.options.onConfirm(), (error) => api.isPolicyUpdateRejected(error));
  assert.equal(h.nodes.find((node) => node.textContent === "Review policy changes").disabled, false);
  assert.equal(h.fields.get("defaultRetentionDays").getValue(), "30");
  assert.match(h.nodes.find((node) => node.attrs.role === "status").textContent, /update was rejected/);
  dialog.close();
  await submitting;
  h.view.destroy();
});
