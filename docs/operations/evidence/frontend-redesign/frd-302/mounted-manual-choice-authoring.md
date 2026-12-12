# FRD-302 Mounted Staff and Player multiple-choice Contracts

The installed Staff editor can add ordered questions and options to a manual-review Contract draft. It requires an explicit authoring capability and confirms the exact saved questions before treating the save as successful. Publication uses the existing Contract transition. Existing assignments retain their completion mode. The Staff review reads the submitted prompt and selected answer from the persisted record, with any Player note shown separately. [Staff form](../../../../../admin/v2/src/routes/contracts/ContractChoiceQuestions.js) · [Staff review](../../../../../admin/v2/src/routes/contracts/ContractSubmissionDetail.js) · [Published Player questions](../../../../../backend/src/domains/contracts/contracts/playerContractPublicListContracts.ts) · [Player recovery](../frd-108/manual-choice-submission-recovery.md)

Chromium 147.0.7727.15 at 320 × 568 and WebKit 26.4 at 1024 × 540 each ran an installed Staff and Player journey through guarded application handlers, PostgreSQL 17.6 and PostgREST 14.14. Staff created and published two bilingual questions, then requested a revision and approved it. Player accepted, made no write for incomplete answers, submitted the exact choice keys, retained them after the Staff revision, changed one answer and submitted once more. A reload showed the exact recorded answers and final feedback. Each profile made four Staff writes and three Player writes, excluded two other recipients through scope, and left balances and item holdings unchanged. Both Player detail panes fit their measured width. Browser session envelopes and seed data were synthetic and local. [Typed submission owner](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts) · [Scoped choices writer](../../../../../backend/supabase/migrations/20261212233014_add_staff_contract_review_choices_v1.sql)

Separate guarded HTTP checks proved draft visibility, lack of an answer-key projection, cross-class denial, five invalid payload cases without a write, exact replay without another write and rejection of a changed submission while it awaits review. Changes to questions were denied when the scheduled assignment was already due. The forward migration replayed with all 505 application migrations on a fresh PostgreSQL 17.6 database. The replay excluded five unavailable provider extension statements across three files. The original writer and both typed wrappers are executable only as the service role. Database teardown succeeded. Required Docker lint and replay and protected classroom qualification remain open.

The paired run is pinned to baseline `b23cf833ea5f2a5aa43a007b2afd1eb7f9d0e07b` and 3,126 verified source blobs. The fresh migration run uses the same base and migration overlay `6c46f9e9c41bc37e830cbc48fe7443cdca27660d`.

At the condensed fixture pace, the Staff create and publish notices briefly covered the upper review content at 320 px. The final capture waited for the notices to clear, then verified focus and hit testing for the review heading and confirmation. The final Staff and Player states were visually inspected.

The exact Staff fixture passed 46 focused source checks, 40 Chromium browser checks and three compact WebKit checks. The compact authoring and review scenarios passed at 320 × 568 and 1024 × 540 in both engines. They covered keyboard focus after adding and removing inputs, validation without losing the draft, explicit removal of questions, cash terms on the same assignment, and the published detail and recorded review. The fixture also checked that older settings remain readable when the typed authoring capability is unavailable. [Staff browser scenarios](../../../../../scripts/admin-v2-contracts-browser-smoke.mjs)

| Local evidence within `work/` | SHA-256 |
| --- | --- |
| `frd302-choice-paired-browser/snapshot.git-blobs` | `1adc3636b4bdd92cafb67913f24e912b1ba5e14deeec03e06cef92bd52c3e720` |
| `frd302-choice-paired-browser/review-matrix.log` | `6d35a1d993ec19d43a23a0f0b43f2d0271d15a976e4ca93f0227c6dcc4e70202` |
| `frd302-choice-paired-browser/run.5TZa1h/chromium-phone.json` | `1e73adb1965a0ea6105839b8a26120087a930f61fc844f667514c00157d99169` |
| `frd302-choice-paired-browser/run.5TZa1h/webkit-desktop.json` | `e52c34247fa56f0b109cffc22afd83e1ea7210380755c7cabcb7a8bf72a4e8d1` |
| `frd302-choice-paired-browser/run.5TZa1h/chromium-phone-staff-request_revision-evidence.png` | `a549f71a90ca5c33a73375f6e3bb06230c0a0dabd864e1d2d96d1dceb47d06e7` |
| `frd302-choice-paired-browser/run.5TZa1h/webkit-desktop-player-approved.png` | `12ed00deee382616295b11e3d18e49d1da514209e92ebd77ebb667f3b0a35d3c` |
| `frd302-staff-choice-http/run.Bt0uR9/receipt.json` | `062a658d33b4df3266e93850dbc98c6329b96b3a0969fd4090248cf2b4d0236a` |
| `frd302-staff-choice-full-replay/exact-full-replay.log` | `f33fe52ccf1695c1e544435c5e0c4067d16d12168b422be14fa02f24386d41d7` |
| `frd302-staff-choice-full-replay/full-replay.fg036Q/replay-receipts.sha256` | `fbed21780f06e868eab8fe165255fe02ecf88304a8819a08638453b586b7d3e7` |
| `frd207-choice-authoring/source.git-blobs` | `287d36df743bba8f9dc852eeb10eac9c1bfcc8dee592b44a7481e7d92ee8c410` |
| `frd207-choice-authoring/chromium-exact/admin-v2-contracts-browser-results.json` | `5ffbc754c2eae12d50bd78ca8f086e30eb849ca5fb4191034c3d288dc25df882` |
| `frd207-choice-authoring/chromium-exact-compact/admin-v2-contracts-browser-results.json` | `67739af1fa57c92b2c5434ad8b28d93bdd9ef45857b53f962fc744495a33e0d1` |
| `frd207-choice-authoring/webkit-exact/admin-v2-contracts-browser-results.json` | `5fb82153e6b3227d2e78255499b1e6638626961499ceccdbb115f5802fc80c96` |
