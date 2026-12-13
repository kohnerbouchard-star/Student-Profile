# FRD-114 Player conversation search

The Messages workspace searches through the existing scoped read and opens a separate, fresh history read for the chosen conversation. Search and Back preserve the Inbox selection, unread count and per-conversation drafts. The continued read keeps earlier results visible through failure and retries the same cursor. A new query, route exit or loss of session or capability retires previous responses. Display text follows the [Messages text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md).

## Exact source

- Integrated Player source `1f224523b001ed57a6a7bdfd1daba5b9700a5197`, tree `17438e0b2dbddec1d22d8cb880cd3964ce5ce829`. All eight changed blobs match the independently verified `def7638f5af59fc5934d643bee4d8183191dbb45` candidate. The migration tree stays at `1d6492b985d53321682f6476b9cb6c5e82194424` for this Player slice.
- [Search state and request admission](../../../../../player-terminal/src/features/messages/message-search-flow.js) and the [search view](../../../../../player-terminal/src/features/messages/message-search-view.js) own partial results, focus and read recovery. [Messaging presentation](../../../../../player-terminal/src/pages/messages-page.js) uses the existing composer once the exact detail confirms permission. An unavailable detail can retain previously loaded history and its draft while requiring a check before editing or sending.
- The [Player response projection](../../../../../backend/src/domains/messaging/api/playerMessagingResponseProjection.ts) preserves the exact PostgreSQL microseconds in the existing `updated_at` and public ID continuation. Its blob is `4b01635aca91b4cc9ad8d6c45d832bbf44f39e4e`. No new endpoint or migration is required for the Player fix.

## Native and mounted evidence

PostgreSQL 17.6 and PostgREST 14.14 applied all 506 app migrations with recorded hosting-provider exclusions. The synthetic class fixture contained 27 authorized matches around adjacent microseconds and tied timestamps. The previous Edge returned 12 out of 27 at page size three and 24 out of 27 at page size twenty. The repaired Edge returned 27 out of 27 in the database order at both sizes, with distinct public references and the exact six-digit value forwarded to PostgREST. Direct detail returned both saved messages. A hidden-only term was excluded. An authenticated student outside the conversation and a student outside the class each saw their own result and received 404 for the selected conversation.

Installed Chromium 147 at 320 × 568 and WebKit 26.4 at 1024 × 540 used the current guarded Player HTTP route. The first 20 results stayed visible through an interrupted continuation, then the retry admitted the remaining seven with the same exact cursor. Both saved messages were reachable in the selected history. Back restored result focus. An earlier response was retired after a route change, the Inbox count remained 32, and the fixture recorded zero read or moderation writes. The selected title, return action and history were inspected in the captured layouts.

The full Player source gate passed. The exact backend focus suite had 63 passing cases. The existing and new installed messaging matrix passed 44 cases. The final search matrix passed 12 across Chromium and WebKit at 320 × 568 and 1024 × 540. It additionally covered detail retry and a server-refused reply with retained unsent text and a fresh eligibility read. [Mounted search cases](../../../../../player-terminal/tests/browser/player-messaging-search.spec.mjs) and [backend cases](../../../../../backend/src/domains/messaging/api/playerMessagingHttpHandler.test.ts).

| Local receipt | SHA-256 |
| --- | --- |
| Previous native search result | `8f91bbdff8e54444bbdddda3967484444b16afc0f72fad11579b01f22a85c6c2` |
| Repaired native search result | `154550d125aca18a7509b25f7519f20596760d3a8ff899c755c4a412b29648f3` |
| Mounted Chromium phone result | `3d38b879bcfcc361f68e51d2a86bb4a174ab35b862c4fdbfc41894b9badba5f5` |
| Mounted WebKit short-desktop result | `06a489a248adab55d54eb4290c54c5b5251434a4c8ce9bbc4594310d83325879` |
| Browser source receipt | `0841c40c94638336836ebe1811fd6ab2ec9e0e1b11d9776eb79af9387cdcdb16` |
| Complete native and mounted evidence receipt | `524297ec066f2f4f557ddfe108c96475fcc31b86001205c7113b1d0962d50065` |

The local search child is ready for protected Player qualification. [Retained reply ownership and policy evidence](../frd-307/scoped-policy-and-replies.md) remains part of the complete two-role journey. The large-message-history and protected class cases still require acceptance for the parent task.

## Older history baseline

At joined source `0efb97a73a3fb175b395571583e43f98b60df0ab`, a 105-message conversation could be found using an older matching body but its exact detail displayed only ranks 6–105. Both 320 × 568 Chromium and 1024 × 540 WebKit reproduced the missing older control with one exact GET and zero writes. The local baseline log SHA-256 is `bed67ef67e2f3566026086ad2e12e48f754cf27ffda2fa5fba62f112263f3a03`. Ordinary Inbox selection has its own initial preview window. The next implementation continues each initial window through the existing scoped history authority.

The supported policy fixes attachments to false and retains plain text and links. The composer presents that restriction. Protected acceptance should verify the same policy and display. [Stored policy constraint](../../../../../backend/supabase/migrations/20260721152000_complete_messaging_lifecycle_v1.sql) · [Player composer](../../../../../player-terminal/src/pages/messages-page.js).
