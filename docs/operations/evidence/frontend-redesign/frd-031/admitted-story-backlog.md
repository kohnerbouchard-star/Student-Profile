# FRD-031 Active Player Story queue

The already admitted Player briefings keep their order and their place in the ten-entry queue during the active document. A disjoint full batch waits for capacity, including while the Player reviews a Store purchase or another choice. A matching later read can supply the server's recorded seen timestamp without causing a second seen write. The existing response owner records and confirms each acknowledgement. [Player queue](../../../../../player-terminal/src/features/notifications/story-delivery-records.js) · [Mounted interruption tests](../../../../../player-terminal/tests/browser/player-story-active-delivery.spec.mjs).

The local source commit is `c46f7041e3fd6ad1253fa7cef8f35c3aad26cadb` (tree `ab591771003f0ded3062a5680e9f646c4e3b9225`). All 44 Story and Store cases and eight Market-to-Story-to-Chronicle cases passed in Chromium and WebKit across desktop and compact profiles. In the full-batch case all ten admitted briefings played in order, each acknowledgement posted once and another batch could arrive after capacity freed. The protected choice stayed mounted in the separate interruption case. Full Player verification passed. Geometry probes and settled captures confirmed the illustrated briefing, heading and focused acknowledgement stayed visible during Chromium's compact focus scroll.

The active read takes the most recent 50 class notification candidates before checking the Player's own pending delivery status. It returns up to ten and accepts a plain GET. Required records outside the candidate window can stay hidden even after recent records are acknowledged. Chronicle's required filter aids journal review, while the modal queue requires the scoped delivery, authored order, media and display semantics. DEP-23 tracks a bounded server continuation under the existing delivery owner. Durable re-admission of the complete required backlog, expiry semantics and final adapter qualification remain open. The unchanged server contract passed 69 focused tests. [Active handler](../../../../../backend/src/domains/notifications/api/playerStoryDeliveryHttpHandler.ts) · [Scoped repository](../../../../../backend/src/domains/notifications/infrastructure/supabasePlayerStoryDeliveryRepository.ts) · [Chronicle projection](../../../../../backend/src/domains/notifications/infrastructure/supabaseStoryDeliveryChronicle.ts).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-admitted-story-backlog/player-source-blobs.txt` | `6fecb609c10f1bc42801c19e17290cf23db405a014c1c44a523d68be574d59af` |
| `frd031-admitted-story-backlog/baseline-queue.json` | `ee577f77994327f34978a12946e98ca48888cf9401aaf8af17103cea231c7509` |
| `frd031-admitted-story-backlog/exact-matrix.log` | `eb71a5176d2ac667199fba1c24ccab4e07bccd2a297068cb0bd99d04e086e2d8` |
| `frd031-admitted-story-backlog/market-story.log` | `b244f4cd5a956cd9b22aeb777854bfc8eac0b576da7a3c08ec20f10261553891` |
| `frd031-admitted-story-backlog/player-verify.log` | `a1d002f3f8703d11f93dd025813f8691f1315ba216f9ee23d21cefaed829b7ea` |
| `frd031-admitted-story-backlog/geometry.log` | `d56400a65c18c2b85de646c5da7f632558f23397740f3d465ecc10a925af32af` |
| `frd031-admitted-story-backlog/existing-story-read-contract.log` | `e722ef886430e32952172ef5f1f4a74bd39fb7e154165da4d7e1d64dd2a9156a` |
