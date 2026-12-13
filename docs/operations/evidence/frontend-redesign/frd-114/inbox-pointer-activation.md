# FRD-012 and FRD-114 Messages pointer activation during refresh

An accepted same-session Inbox read updates the Player store immediately. During a trusted press on the Messages friend controls, an ordinary successful Inbox response waits to redraw those controls until the native gesture finishes. Permission denial, moderation changes, failed reads, overlays and class or session retirement still present immediately. The existing action handler receives the native click once.

The [Inbox publication owner](../../../../../player-terminal/src/features/messages/message-inbox-publication.js) and the existing [Player shell subscription](../../../../../player-terminal/src/app.js) implement this narrow presentation boundary. Detached `346c4e3b1333a0efb1aec22e95ccbfb93211a19f` integrated as `f6e83f29e`. The final source `b15bec9b0c668c5c56d982a742dd3b06a9f40cbc` clarifies the comment for the same native event without adding a compatibility path.

The baseline WebKit witness showed an accepted Inbox snapshot detaching the control between trusted pointerdown and pointerup. The corrected compact suite passed all nine applicable cases, covering Chromium and WebKit at 320 × 568 and 1024 × 540 and native Chromium touch cancellation. The store reflected the new Inbox before the pressed element changed. Disclosure and Friends activation finished, one scoped request was sent, release outside did not activate the control, and denied reply and route retirement took effect immediately. Full Player verification and the source ratchet passed.

All four existing installed class-policy cases passed. In the wider matrix, 68 cases passed, three platform-specific cases skipped, and the separately mounted WebKit friendship fixture timed out once. Its two isolated exact-source reruns passed. The wider result is retained separately from the focused correction.

| Local receipt | SHA-256 |
| --- | --- |
| Controlled prior pointer interruption | `82615fd05fa1d123972e64973e7ffab1a9f91e911d64bc4f3002a0dda68e652c` |
| Exact focused browser result | `8cd2d3122622555f10f0ae51f155821087178450e3b09f93119b4160ebfa8240` |
| Wider Messaging matrix | `f3e08271b912c59436fed3648be5d85ede55c3602aef6d75e2265b0907cfc60e` |
| Isolated friendship fixture | `cbf5e31e8c04a0ae00cd9b848f6e04931847c1338e55c0a964a1a474b35c3285` |
| Reviewed compact policy captures | `971227586348904b8d2e48a85bff09d84794f17c5019a818e53a2e903a08cbbd` |

The local correction is ready for the protected classroom Messaging and cross-role acceptance matrix.
