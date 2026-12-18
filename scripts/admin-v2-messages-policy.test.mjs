import test from "node:test";
import assert from "node:assert/strict";
import { createMessagesAdminClient } from "../admin/v2/src/routes/messages/MessagesApi.js";
import { normalizeMessagesPolicy } from "../admin/v2/src/routes/messages/MessagesPolicyPanel.js";
import { createMessagesRouteHarness } from "./fixtures/admin-messages-route-harness.mjs";
const idempotencyKey = "admin.messages.policy.fixture.1";
const gameId = "10000000-0000-4000-8000-000000000001";
const payload = { data: { policy: { playerThreadsEnabled: true, defaultRetentionDays: 365, maxParticipants: 2, attachmentsEnabled: false } } };
function panel(options = {}) {
  const h = createMessagesRouteHarness();
  const calls = [];
  const api = { readPolicy: async (args) => { calls.push(["read", args]); return payload; },
    updatePolicy: async (args) => { calls.push(["write", args]); return payload; }, ...options.api };
  const view = h.createPolicyPanel({ api, gameId, hasPermission: options.hasPermission || (() => true), nextSaveKey: () => idempotencyKey });
  return { ...h, calls, view, form: h.nodes.find(n => n.tag === "form") };
}
function draft(h, days = "30") {
  h.fields.get("defaultRetentionDays").value = days;
  h.fields.get("playerThreadsEnabled").value = "false";
}
test("policy adapter sends only bounded settings to same-origin game BFF", async () => {
  const calls = [];
  const api = createMessagesAdminClient({ fetchImpl: async (...args) => { calls.push(args); return new Response(JSON.stringify(payload)); } });
  await api.readPolicy({ gameId });
  await api.updatePolicy({ gameId, idempotencyKey, policy: { playerThreadsEnabled: false, defaultRetentionDays: 30, privateId: "discard" } });
  assert.equal(calls[0][0], `/api/admin/games/${gameId}/messages/policy`);
  assert.equal(calls[1][1].credentials, "include");
  assert.equal(calls[1][1].headers["Idempotency-Key"], idempotencyKey);
  assert.equal(calls[1][1].headers["X-Request-Id"], idempotencyKey);
  assert.deepEqual(JSON.parse(calls[1][1].body), { playerThreadsEnabled: false, defaultRetentionDays: 30 });
  for (const days of [0, 731, 1.5, "30", NaN]) await assert.rejects(api.updatePolicy({ gameId, policy: { playerThreadsEnabled: true, defaultRetentionDays: days } }));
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
    assert.match(help(), /default expiry for new player-created conversations in this class/);
    assert.match(help(), /Existing and teacher-created conversations keep their own expiry dates/);
    assert.match(help(), /Expiry limits player access\. Deletion is a separate action/);
  };
  assert.equal(h.fields.get("defaultRetentionDays").options.label, "Default retention for new Player conversations (days)");
  checkHelp();
  await h.view.load();
  checkHelp();
  draft(h);
  const submitting = h.form.dispatch("submit");
  const review = h.confirmations[0];
  assert.match(review.options.message, /Default retention for new Player-created conversations: 30 days/);
  assert.match(review.options.detail, /selected class/);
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
  assert.equal(h.calls[1][1].idempotencyKey, idempotencyKey);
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

test("an uncertain save preserves the draft and requires a successful read before another review", async () => {
  let reads = 0, writes = 0;
  const h = panel({ api: {
    readPolicy: async () => {
      reads += 1;
      if (reads === 2) throw new Error("unavailable");
      return payload;
    },
    updatePolicy: async () => { writes += 1; throw new Error("reply lost"); },
  } });
  const status = h.nodes.find(node => node.attrs.role === "status");
  const save = h.nodes.find(node => node.textContent === "Review policy changes");
  await h.view.load();
  draft(h);
  const submitting = h.form.dispatch("submit");
  const review = h.confirmations[0];
  assert.equal(await review.options.onConfirm(), false);
  await submitting;
  const reload = h.nodes.find(node => node.textContent === "Reload messaging settings");
  assert.equal(reload.focuses.length, 1);
  assert.match(status.textContent, /We couldn’t confirm the save/);
  assert.equal(save.disabled, true);
  assert.equal(await review.options.onConfirm(), false);
  await h.form.dispatch("submit");
  assert.equal(writes, 1);
  assert.equal(h.confirmations.length, 1);
  await reload.dispatch("click");
  assert.match(status.textContent, /couldn’t load the active policy/);
  assert.equal(h.fields.get("defaultRetentionDays").getValue(), "30");
  assert.equal(save.disabled, true);
  await reload.dispatch("click");
  assert.match(status.textContent, /Active policy.*365 days.*Your draft is still here/);
  assert.equal(h.fields.get("defaultRetentionDays").getValue(), "30");
  assert.equal(save.disabled, false);
  const nextReview = h.form.dispatch("submit");
  assert.equal(h.confirmations.length, 2);
  h.confirmations[1].settle(false);
  await nextReview;
  h.view.destroy();
});
