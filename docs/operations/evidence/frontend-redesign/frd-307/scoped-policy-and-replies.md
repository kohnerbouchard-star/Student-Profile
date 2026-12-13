# FRD-114, FRD-215 and FRD-307 Class messaging policy and retained replies

The Player Messages workspace reads the existing class messaging policy separately from the inbox. Turning off new conversations disables the new-conversation send. After a rejected stale attempt, the original draft stays visible and **Check messaging settings** can load the current policy. Existing eligible conversations remain usable. The read-only history says **You can read this conversation, but you can’t reply.** An unsuccessful stale reply leaves an **Unsent draft** on that conversation. Switching class retires the previous conversation and draft. [Player messaging controls](../../../../../player-terminal/src/features/messages/message-composer-flow.js) · [Player Messages page](../../../../../player-terminal/src/pages/messages-page.js)

Admin uses the existing selected-class policy save and its confirmed receipt. The conversation review separates the stored reply setting from disabled, closed, or expired conversation states. It keeps the existing moderation controls and readable history. [Admin policy save recovery](../frd-215/policy-save-recovery.md) · [Admin conversation reply labels](../../../../../admin/v2/src/routes/messages/MessagesReadPanels.js)

[#1116](https://github.com/kohnerbouchard-star/Student-Profile/pull/1116) supplies the merged same-class friendship writer and direct-send check. The existing [#1127](https://github.com/kohnerbouchard-star/Student-Profile/pull/1127) owns the shared read projection for retained history. Its migration is carried byte for byte from `c67829dff08a313740ee929dbfbcbf3b5703a9ae`, with Git blob `5f41a408e648eb7e25e912d62c8bff4e7785cc3e`. It changes the read projection in the existing inbox and thread history RPCs. No new permission, public route or write owner was introduced. [Retained reply projection](../../../../../backend/supabase/migrations/20261210015230_project_direct_message_reply_authority_v1.sql)

Native PostgreSQL 17.6 and PostgREST 14.14 replayed 506 application migrations in order, with the existing five provider-extension declarations excluded. Synthetic role admission bootstrapped the installed pages. The authorized Admin policy, Player friendship, conversation creation, and reply handlers then used the real scoped writes and database reads. The independent server probe established one creation and one reply after repeating their original request keys, retained both historical views after removal, and refused another class's thread access. Mounted Chromium phone and WebKit laptop exercised the same scope with two installed Players and one installed Admin. Both original messages appeared once, each stale draft stayed on its allowed view, and neither stale request made a record. The Player and Admin class switches read the new scope. Disabled new conversations left the original conversation retention intact. Each run used a separate reset fixture.

The focused backend Messaging suite passed 138 cases. The UI text acceptance source is `f7312441f3d95979e677751abe0afaf23b68e28d` from merged #1132. The P1 Messages copy and the authorized Staff controls have targeted local evidence. Standard Docker replay and lint, protected role admission, and broader mounted moderation still need their own evidence. [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md)

The installed Admin checks covered active allowed, active read-only, disabled, closed and expired labels with keyboard access at 320 × 568, 1024 × 540 and 1440 × 900 in Chromium and WebKit. Disabled conversation history remained reachable. The three new mounted cases per browser performed one read and zero writes each.

Application source `9cfb11e2fbf4b9dd8ce945fd160b211c435d6e40`, tree `3c73b96b9a19cdc5e9d616d07b7a162f5ba49fdc`, migration tree `1d6492b985d53321682f6476b9cb6c5e82194424`. The repository suite, all 468 Admin tests, Player verification and all 28 Edge typechecks passed. The native paired flows verified the command and reply states. A later installed compact matrix verified the final stale-create notice focus, retained draft and visible hit target in all four browser profiles. Eleven of its twelve cases passed. WebKit phone moved focus to the newly enabled Send button after checking a re-enabled policy. The network witness observed no automatic send. Keep the check button focused through successful recovery and verify it in the installed Player before closing the child.

An independent native moderation run applied one hide, replayed its original action key, and restored the exact ordered history for both Players with reply access still read-only. A foreign-class stale target was refused without changing a record. The SQL reports `ADMIN_MESSAGE_THREAD_NOT_FOUND` for that scope, while the current Admin Edge mapping returns a generic 500. Reconcile that projection and qualify the same hide/restore through installed browsers next.

| Artifact within `work/frd307-messaging-policy-browser/` | SHA-256 |
| --- | --- |
| `paired-phone-v3/paired-messages.json` | `bf8439395a917cac7cba40074b68f02218f6babd4240ccaf8dad540d5de48c2d` |
| `run.GLF0DC/paired-database-state.json` | `278d40f08873178978ea3334298f9dc352604846a006c365fc693664d36f19d5` |
| `run.GLF0DC/paired-server-operations.json` | `d13593f694171a161aeacb6cd925d1477d1abe415954fff9ec985cabbd278a57` |
| `paired-webkit/paired-messages.json` | `b6e99eb2e4342fd0dcf477e95628f61ca34ad840c0a378a699021c7b0db06f57` |
| `run.nVHLfZ/paired-database-state.json` | `ed4b38897ebfe4983af8e8aea797c8e424b410ed4ba4351aca1911360e3d3c1f` |
| `run.nVHLfZ/paired-server-operations.json` | `1565fe3e92950c718e9b27f7247f89a9d6ce801f5a1dfd3e4cbe7e52f3ef8f6d` |
| `backend-messaging.log` | `b08343a7805ff9b5fc109d63f242278353ddb68dd17cd50dcd91022440481ef0` |
| `repository.log` | `a4fd1f99c52481170a87b65f1f7435eda73836fed354b359c813bfc18a96f835` |
| `admin-suite.log` | `7a47f47a4cb69d0c97773fab64bcad7a7707a28b447dffb7ab0953bc568a08cd` |
| `player-verify.log` | `8af22eb9671fc2d7785b991cb97cb4dacb29d464345467c8de5cc08155d50e46` |
| `backend-types.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4f4d720194fa` |
| `independent-moderation/moderation-v2.log` | `eff984695b693384091120465d5f3df7b78411b27321dca06ea78d6dd360f392` |
