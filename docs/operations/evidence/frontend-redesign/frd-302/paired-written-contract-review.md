# FRD-108/207/302 Installed written Contract review

The same published written Contract connected the installed Player and Staff terminals on `c6873e40fd28ddc34803213990e7007d858c4889`, tree `4460295e2ba4343ba40b4ce8cdf41a651e75fa8d`. The browser fixture served an isolated snapshot and verified all 3,116 extracted source files against the commit before and after the run. The fixture used disposable PostgreSQL 17.6, PostgREST 14.14, production SQL excerpts and the existing guarded Contract operations. [Earlier Player recovery and native Staff review](../frd-108/connected-written-submission-recovery.md).

## Connected journey

The fixture created and published a targeted assignment through the existing Staff authority. The installed Player read the original multiline requirements, accepted the assignment and submitted a bilingual note with a link. The Player submit handler saved the note before the fixture interrupted its browser response. A native scoped read found the exact persisted note, link, submission time and progress revision. On screen, **Contract accepted.** remained distinct from the unconfirmed submission. The draft stayed intact, the send button was disabled and **Check submission status** received focus. The check recovered the original response without another submit request or progress update. [Player submission controller](../../../../../player-terminal/src/features/contracts/manual-contract-submission.js#L55) · [Player submit handler](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts#L76).

The installed Staff drawer loaded the same Contract through the class-scoped list, progress and submissions reads. The review dialog focused **Submitted evidence** and displayed the original note and link. The tested keyboard sequence reached **Feedback**, **Cancel** and the visible confirmation button. Both the revision request and final approval were issued from their own dialog. Each carried the exact progress ID, original browser idempotency header and the microsecond timestamp for the submission displayed at the time of review. The Staff drawer showed each recorded feedback message on re-entry. [Staff routes](../../../../../backend/supabase/functions/admin-api/gameRoutes.ts#L287) · [Staff review dialog](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L273) · [Browser review request](../../../../../admin/v2/src/api/contracts-api-client.js#L433).

The Player received the recorded revision feedback through **Refresh review status**, resubmitted once and saw the final feedback and revised note after a full reload. An intervening Staff request with the old revision returned 409 and added no progress update. A same-class peer and a Player in another class could read their own lists without seeing this assignment or submission. A Staff account from another class received 404. The database recorded four progress updates after acceptance, one per Player submission and Staff decision. The ledger remained unchanged. [Scoped review operation](../../../../../backend/supabase/functions/admin-api/contractReviewOperation.ts#L127) · [Scoped Player Contract read](../../../../../backend/src/domains/contracts/api/playerContractPublicListHttpHandler.ts#L60).

## Verification

Chromium 147.0.7727.15 and WebKit 26.4 each passed at 320 × 568 and 1024 × 540. The compact Staff evidence and confirmation captures and the Player approval capture were visually checked. The installed Mac WebKit used the repository's Option+Tab convention to reach the footer controls. The 41 focused Staff API and Player Contracts source checks also passed. The fixture stopped the local services and removed its database.

The run used synthetic browser sessions, local request routing and a fixture rate-limit response. It covered Staff authoring and publication through their guarded commands and Staff review through the installed browser. Protected classroom authentication, the mounted authoring and scheduling actions, separate reward issuance in the installed pair and the wider Contract modes still need qualification.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd302-paired-written-contract-browser/final-matrix-keyboard.log` | `b23ca8639b413cbf5cde0cb2649e7076aae61330b44f4ce6f240f3717c9d529b` |
| `frd302-paired-written-contract-browser/focused-source.log` | `f2e0863eb71202a30b285cccb732499d2c52334c3a5cf9cc45bba537ae42b9b8` |
| `frd302-paired-written-contract-browser/run.IAqQ83/native-receipts.sha256` | `fa2e3dd780b3db26eee15937683e84ed13fccdd6520a0de1cd95cb6bd45c44dd` |
| `frd302-paired-written-contract-browser/run.IAqQ83/source-after.git-blobs` | `ea72bb8fc5637c530fd6970d4706766a2902f9e276ddba928f12ec2b0c134979` |
| `frd302-paired-written-contract-browser/run.IAqQ83/fixture-sha256.txt` | `56406d0e80246c84365f3e77e9d8ce6504aaa31798b554e78f5e5ad9671fafd1` |
| `frd302-paired-written-contract-browser/run.IAqQ83/webkit-phone-staff-request_revision-evidence.png` | `af410c927c33c02dcb16e2f8d1816ea28035cc3e56dcf1adf754d729744cb786` |
| `frd302-paired-written-contract-browser/run.IAqQ83/chromium-phone-staff-request_revision-confirm.png` | `2069178f93e05f12dcbedfdfc983132ae0cf8b11e159d9645066067473ee37f5` |
| `frd302-paired-written-contract-browser/run.IAqQ83/webkit-desktop-staff-approve-confirm.png` | `c40db15e68062596dc2c7cd7bfcf014a1d3ee42da0c9ea64d77f1ae04b5bffae` |
| `frd302-paired-written-contract-browser/run.IAqQ83/chromium-phone-recorded-approval.png` | `b7a6b8c9cc0974576ce81f5b3e688e7955d94c6b12d03e8b915f97aa59ec4d14` |
