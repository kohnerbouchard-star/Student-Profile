# FRD-108 and FRD-302 Older completed Contract receipts

Completed Contracts offers **Show older completed receipts** when the scoped read has more records to check. The read appends to the list and keeps the current receipt selected. A failed page keeps the rows and offers **Retry older receipts**. The Completed count appears when the source is exhausted. A retired class or route read cannot add rows to the current view.

The first native desktop return exposed a race between a cached route entry and its fresh background list. The Player could click the older-page button just before the list replaced the cursor. Entering Contracts now uses the existing forced route read, which owns freshness for that navigation. The pager appears with the new list.

The existing `GET /players/me/contracts` owns this read. Its optional `receiptCursor` is opaque and bound to the active Player session and class. The continuation carries only expired completed receipts, using exact completion time and a stable tie-breaker. Each request reads one bounded set of progress and class records. Current Contracts stay in the ordinary list. The continuation offers no submission, review, or reward command. Written receipts keep the saved note and link. Typed Staff choice receipts keep the recorded question and selected answer, with optional context and the same saved feedback. [Scoped Contracts list](../../../../../backend/src/domains/contracts/api/playerContractPublicListHttpHandler.ts) · [Receipt projection](../../../../../backend/src/domains/contracts/services/expiredWrittenContractReceipts.ts) · [Player receipt paging](../../../../../player-terminal/src/features/contracts/contract-receipt-paging.js)

This follows the UI text audit for unavailable, incomplete, and confirmed results. The earlier written expiry receipt remains part of the acceptance baseline. Automatic evaluation remains with DEP-24. [Completed written receipt after expiry](completed-written-receipt-after-expiry.md) · [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Master ledger](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-108)

The guarded native run used PostgreSQL 17.6 and PostgREST 14.14 with synthetic local admissions and a controlled expiry clock. Staff authored, published, requested a revision and approved the actual typed submission. After the exact expiry, Player read the saved revised wording, optional context, original times and feedback. A separate stored corpus populated 201 hidden and 30 eligible older rows. The same reader returned page sizes 1, 0, 25 and 5, including an exact completion-time tie across pages. Forged and borrowed cursors were refused. The history reads left progress, rewards and ledger facts unchanged.

| Artifact within `work/frd302-completed-receipt-pagination-native/` | SHA-256 |
| --- | --- |
| `candidate-overlays.git-blobs` against `90fde5d57d71fd6a582d5fc39ec1787341f16af9` | `65f5794f0c59e0ce78bbb7249a814a85ba5107be330a2f0ed87e589f56f92dd7` |
| `run.pLRhSZ/receipt.json` | `2c09ff50121a850e6dc5cda69fd6f34df4027725932ee16cf85a32a8b2061354` |
| `native-pagination-final.log` | `7d7000cbe8a04b8c59f46a599ece9dd14389aca817aa50c7c3a2c5e8e812f725` |
| `backend-contract-tests.log` with 78 passing cases | `87fa76fcb3d451fb606c094d62341e8b967556bbb8c0523d761441eba0266134` |

The installed Player passed against the native scoped handler in Chromium 147 and WebKit 26.4 at 320 × 568 and 1024 × 540. The source manifest matches the Player and backend files in `892b30f7c9c2cc1b06d6e3d1cdf02807af2c60f2`. The matched stored rows included 25 initial and three earlier receipts. Their exact timestamp tie crossed the page boundary. A real query failure left the existing selection and was recovered using the same cursor. The return during a held refresh retired the old page, waited for the fresh list and needed one continuation request. The mounted fixture saw zero writes, and all six database fingerprints matched before and after the run. The inspected phone captures showed legible bilingual evidence and a reachable retry with no horizontal overflow. [Maintained mounted regression](../../../../../player-terminal/tests/browser/player-contract-expired-receipt-paging.spec.mjs)

The combined installed suite passed 12 checks, including the earlier written receipt at expiry. A prior concurrent run missed one WebKit phone heading visibility assertion. Three isolated runs each passed on the candidate and the pre-paging baseline. The final combined run passed the same assertion.

| Artifact within `work/frd302-expired-receipt-paging-browser/` | SHA-256 |
| --- | --- |
| `native-v6.log` | `525ffb7066eb532057594e739dc2a5b9203bb1faa65632eb686d52add1d0b0f3` |
| `maintained-serialized.log` | `0ef1cbbc200b44aa0b84bd7c70c9aad353a16c1d89a0590d4ca8545301a8839b` |
| `run.XR9hh1/snapshot.git-blobs` | `8f8d7da1a951802898bc28d2041c91ea727b19bec0a678d1696a93e09171a0ee` |
| `run.XR9hh1/fixture-sha256.txt` | `bcdaa916afd91bf087f90928786f8ac9281b3e9ecfe668de09a5baab27be3c3c` |
| `run.XR9hh1/chromium-phone-recorded-choice-answers.png` | `3798ba15b75ac28f608c08a563f8c9458c7904021d7e7496f6f24a8f061e26ec` |
| `run.XR9hh1/webkit-phone-failed-older-retains-list.png` | `881b92abf923049be82e049abd65bc1c807a207b7935d58192ccbb4383e26fda` |
