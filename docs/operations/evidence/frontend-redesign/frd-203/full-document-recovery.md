# FRD-203 Attendance receipt recovery after a full reload

Comparison source `e25c5bd07b04a906a115dbcd895b84cce8ba1f50`. That scanner held the uncertain request in its mounted controller. Reload cleared the request and the original card was required for its in-mount recovery path. The original Staff scan, roster and Player Profile and Checking owners already agreed on one stored check-in and one reward. [Previous paired proof](../frd-300/paired-attendance-local.md) · [Recovery dependency](full-document-recovery-handoff.md).

Before issuing a scan, the Admin controller can save the same opaque `asr_` reference used by its original command. The journal namespace hashes the current authenticated Staff and class scope. The value is the reference alone. The reload resumes with the scanner locked, **Scan outcome unconfirmed** and a deliberate **Check original scan** action. The card, its derivative, date, Player identity and receipt contents are absent from the journal. The receipt check remains available even if the roster cannot load. In a tab that cannot store the reference, the existing mounted recovery still works and the scanner explains the reload limit. [Scanner journal](../../../../../admin/v2/src/routes/attendance/AttendanceScanJournal.js) · [Scanner owner](../../../../../admin/v2/src/routes/attendance/AttendanceScanController.js).

The existing `POST /games/{game}/attendance/scan` accepts a receipt-only request containing the original `scanReceiptRef` and the matching `Idempotency-Key`. The existing Staff endpoint derives the actor and active owned class before using the service-role-only database function. The function reads the completed original scan’s private command receipt. It returns the saved Player display name, the scanner date and time zone, the exact time in UTC, the result status and the original reward amount and currency. There are no record, key reservation, reward or audit writes on this path. An absent or in-progress receipt returns an unconfirmed result and leaves the scanner locked. A malformed success for an original scan also leaves its reference in place. Proven initial pre-write denials, including the exact class-paused response, can release it. [Existing Staff mutation composition](../../../../../backend/supabase/functions/admin-api/localGameMutations.ts) · [Receipt migration](../../../../../backend/supabase/migrations/20261212133629_read_attendance_scan_receipt_v1.sql) · [Database function privilege guidance](https://supabase.com/docs/guides/database/functions#function-privileges).

An abandoned scan whose request never reached the service still needs a scoped action that can establish the final outcome and prevent a late original write. Until that fence exists, clearing an unconfirmed reference would let Staff proceed without knowing which card committed. Physical scanner qualification and protected authentication remain separately required.

## Exact local verification

Application `a03ce2b306090a21d67d99620c69c7953a170434`, tree `42d724c96ef2049def7c714d32bf47a2a82428bd`. The backend receipt owner was introduced at `0bc2373a1b051641d85995e4a8598e91c62e55cf`. The migration Git blob is `fb4effff89c65e993d672f222ce64c4eaef5d7c1` and its SHA-256 is `5ddc23ee5a3c3f8c3f5e7515cf3bff3ca654d1733f801f075ca5ff4d3e8069d0`.

| Check | Observed result |
| --- | --- |
| Native database and Edge | A disposable PostgreSQL 17.6 and PostgREST 14.14 fixture applied the selected migrations, exercised existing Staff and Player handlers, and shut down cleanly. No-session, wrong Staff, wrong class and direct private access controls held. An absent or incomplete original and another command type stayed unconfirmed. The stored receipt preserved the precise committed time across offset formats and across the next scanner day. The lookup wrote zero rows and zero audits. |
| Chromium, 320 × 568 | Staff selected the intended class and roster player. The original write committed and its reply was suppressed. After a full reload, the scanner presented the original-scan check, without retaining the card. The check returned the saved receipt. The same instant appeared in Player Profile and one ECO 12.34 credit appeared in Checking. The scanner rearmed, the original roster focus was recovered and a fresh duplicate scan issued zero additional credits. |
| WebKit, 1024 × 540 | The original request was held before it reached the handler. A full reload and deliberate receipt-only check returned unconfirmed. The scanner stayed locked and no credit had posted. After the one original request was forwarded and committed, a fresh check returned the actual saved receipt and one matching Checking credit. The other class and decoy remained unchanged. |
| Actual Chromium 200% | Browser zoom in a fixed 1440 × 900 window changed the CSS viewport from 1440 × 813 to 720 × 406 and the device pixel ratio from 1 to 2. CSS and pinch scale stayed at 1. Tab reached the visibly focused, hit-testable **Check original scan** control and Enter recovered the original with one reward. The screenshot was reviewed at the captured size. |
| Repository and backend | Repository and Player suites passed. The repository suite skipped the deterministic release archive case that needs GNU tar and the opt-in mixed-reservation database case. The Admin focused Node suite passed 55 tests. The bounded backend and full Admin API smoke suites passed 103 and 442 tests respectively. All 28 Edge roots type-checked. The migration audit recognized 497 unique versions. |

Evidence lives in the workspace alongside the checkout under `work/frd203-full-document-native/`. All fixture accounts and classes are synthetic.

| Artifact | SHA-256 |
| --- | --- |
| `direct-final.log` | `0f693a1cec1a705d36f6ca74cc11a8ff1600cfd523f2a395c7307b4fcbbbf84e` |
| `browser-final/admin-player-attendance.json` | `cdf14f5afee4c8da844e4562dd2d2b8a3ed96939f4b50121db7882fc37cd50a3` |
| `browser-final/chromium-phone-staff-reloaded-unconfirmed.png` | `1aaca03fc52893d1d2e39b518319247fe8e68ecaa0d32311327f5f872a2d66ad` |
| `browser-final/webkit-short-staff-original-still-pending.png` | `b7e84f4ed04fa02257c8307dd18471290819b90b69f1162bb5ba4ce04aa5768f` |
| `browser-zoom-final/admin-player-attendance.json` | `235bee9bc548a667a480978b79aa1907f49b47c04c92a34288b7c0c8a8d27e90` |
| `browser-zoom-final/chromium-native-zoom-staff-reloaded-keyboard.png` | `b3ac572eb2513c25a42cb2f44f8e037b61d4657b0b5c46c45666e162f0194eec` |
| `combined-root-final.log` | `b58faf33f13bd063c326994933a1953754143ec9c2dfa0933c9b27a28858d394` |
| `combined-player-final.log` | `f563dd23a4306da01c4359b391129e5f4c05270d5f2e65f9cb6fed175827e288` |
| `admin-final-node.log` | `a455d60f058548af538a1fe20df23c14b07a1c2cf499ca32367b62e53840e95d` |
| `backend-smoke.log` | `f404d3b1e7bde77f49202d632f63507242c0d1d2b17162a61b49d8122da33819` |
| `backend-edge-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |

The paired browser run used synthetic Staff authentication and stored local Player sessions. The current Docker socket probe failed, so the full 497-migration replay and lint, the protected authenticated role journey and the classroom scanner remain open. Qualify the additive database function, the Edge dispatcher and the frontend together in that order on the eligible release candidate. The next DEP-21 child is a definitive outcome for a safely abandoned original reference, with an atomic fence against a late scan write.
