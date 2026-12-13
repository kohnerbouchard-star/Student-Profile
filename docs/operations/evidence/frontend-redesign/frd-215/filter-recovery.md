# FRD-215 Recover an Admin conversation filter

Admin Messages keeps the latest requested filters and page alongside the exact filters and page that returned the displayed conversations. While a different request is pending or unavailable, the view names the previous search and conversation state and pauses paging. Staff can read the open conversation and retry the exact requested page. Once the read succeeds, the matching page and its controls are ready together.

## Exact source

- Integrated source `94396325f`, with all eight changed files matching detached verification commit `8cdc16fe95029e3f43e31b1dafe6c36518b58772` and tree `e9bc19295cb9504b750a8ecaf04c50636f3be90a`. The controller and results view retain the existing Admin API and class authority. The migration tree is `d8ec182563ef24f5309eca0af83e46e3c01070f1`.
- [Messages controller](../../../../../admin/v2/src/routes/messages/MessagesController.js) owns the request snapshot and result admission. [Results view](../../../../../admin/v2/src/routes/messages/MessagesResultsView.js) binds the earlier label, page controls and focus targets to the displayed data. [Messages route](../../../../../admin/v2/src/routes/messages/MessagesRoute.js) keeps the focused action or progress status reachable through the render.

## Browser and source evidence

At the earlier source, Apply could display the requested Closed filter beside the previously accepted Active conversations. Next reused their offset 25 with the new terms, and Retry repeated that offset. Focus returned to the document after Apply, Next and Retry. This reproduced in Chromium at 320 × 568 and WebKit at 1024 × 540.

On the repaired source, Chromium and WebKit both passed at 320 × 568 and 1024 × 540. The previous terms and open conversation stayed visible through a 503 response. The new request retried at offset zero with its exact search and state. Both recorded seven reads per profile, including continued paging on the newly accepted results and a class switch that retired the previous filter and results. The long mixed-script term wrapped at both sizes. Progress and Retry retained focus, and the page had no horizontal overflow. All 468 Admin source cases, 58 focused checks and the official Chromium Messages suite passed. [Mounted cases](../../../../../scripts/admin-v2-messages-browser-smoke.mjs).

| Local receipt | SHA-256 |
| --- | --- |
| Earlier browser result | `df620a5a449f38aba7282871ae46862c5594485f496c0801253e582df6d8f1ff` |
| Chromium and WebKit recovery result | `1ff0a5c977a94ecdb50d98c5313ad22dfb512b58b7f19114d549133fa0a61ef4` |
| Source blob manifest | `97547c217c7f7af7ed2de00794258572a1b494fb8aafae18cf71d3ed3c5b029e` |

Protected classroom verification and standard Docker database qualification remain open for the joined candidate. [Admin search authority](search-before-paging.md) and [paired visibility](../frd-307/shared-conversation-search.md) retain their existing exact native evidence.
