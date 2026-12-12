# FRD-203 Staff ends an unconfirmed Attendance scan

The [full-reload receipt](full-document-recovery.md) lets Staff check the original stored result after a reload. An absent original could still reach the writer later, so the scanner stayed blocked if the check never found a result. The next recovery child gives Staff an explicit way to end that original scan. The UI owner is `e8dde1905778b5058bfe5337aa2c7552e7dd6f26` and the backend owner is `75305842788b3b0ef5ea0d03b1a86f2ec362385a`. [Scanner controller](../../../../../admin/v2/src/routes/attendance/AttendanceScanController.js) · [Scanner panel](../../../../../admin/v2/src/routes/attendance/AttendanceScannerPanel.js).

**End unresolved scan** appears for the saved reference in the current Staff and class. The confirmation explains that a pending scan can be ended and an already recorded scan returns its saved result. It initially focuses **Keep checking**. Closing the confirmation, changing routes or switching class does not send a command. The scanner stays locked if the response cannot establish the outcome. **Check original scan** can later retrieve the committed end state or original receipt. A confirmed end explicitly reports that the original cannot record attendance or a reward. The scanner then restores input focus when the roster is available. [Attendance API](../../../../../admin/v2/src/routes/attendance/AttendanceApi.js).

The existing Staff `POST /games/{game}/attendance/scan` accepts only `{abandonScanReceiptRef}` with the matching original key for this action. Existing Staff admission, class ownership, mutation assurance, CSRF and rate limits apply. The new RPC takes the original writer's Staff-and-key transaction lock. A committed scan returns the scoped original receipt. An absent key can receive one private completion marker that the original writer rejects before attendance, reward or audit writes. An unrelated or incomplete row remains unresolved. The check uses the same receipt owner for a committed marker. The database role grant belongs to `service_role`. The additive migration precedes Edge and Admin rollout, and the existing writer already rejects the marker as an operation mismatch if an earlier Edge is still serving. [Attendance dispatcher](../../../../../backend/supabase/functions/admin-api/localGameMutations.ts) · [Forward migration](../../../../../backend/supabase/migrations/20261212135838_abandon_attendance_scan_v1.sql) · [PostgreSQL transaction visibility](https://www.postgresql.org/docs/17/transaction-iso.html).

## Local verification

| Check | Result |
| --- | --- |
| Disposable PostgreSQL 17.6, PostgREST 14.14 and existing Edge | Three observed same-key lock waits covered original commit first, original rollback then end, and a writer that had finished its early replay lookup before the end committed. The writer rejected the last case, and the stored successful original kept its exact microsecond timestamp and one ECO 12.34 Player credit. The check, end and fenced originals added zero attendance or economic writes. Wrong class, Staff and database role controls held. The disposable database shut down. |
| Installed Attendance | 69 focused Node checks and mounted Chromium and WebKit passed. At 320 × 568 an unconfirmed end kept the scanner locked until a check after another reload. At 1024 × 540 an already committed scan returned the original saved receipt. Route exit retired a reviewed confirmation, and keyboard cancel sent zero writes. |
| Actual Admin Chromium 200% | Fixed 1440 × 900 browser window, 720 × 406 CSS viewport and DPR 2. The controls and consequence text fit, initial focus was visible on **Keep checking**, and the confirmed end returned focus to the scanner. The full-browser surfaces were reviewed. |

The migration Git blob is `aca3fb6a5ee232db82f1a0ff883d21a582516eaa`, SHA-256 `b46793256a8d2e7ec0677d1ab4af7bf4350a8df4db0e79d24b20ee121cff1400`.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd203-abandon-races-native/run.LjDMWk/verification.log` | `e8399bd71f315d44081e1e95717453aebf0ebfa05b6fa7e35934ee7f1e3ba477` |
| `frd203-abandon-races-native/run.LjDMWk/production-blobs.txt` | `061b288ff104ec8ff7a78d4aef0731039c5feadc3b61128454135ec1618735f1` |
| `frd203-attendance-abandon/admin-source.git-blobs` | `16321346cc71afe891e564d9f0c1254626b73024c7e805218889b42c300cf9e6` |
| `frd203-attendance-abandon/node.log` | `644a2fc1101d07e6311e0ab9c59f364849921489898afba3500b61bda04f497f` |
| `frd203-attendance-abandon/chromium.log` | `86b0ab1dafdbaf62c6df19ea31a4007bedf2c0c79815328365d364f6cafb1fe2` |
| `frd203-attendance-abandon/webkit.log` | `4d99ba53d25a5d4ce952c7e5ab5d028d103a273bc609363fb1e123d699520ad5` |
| `frd203-attendance-abandon/native-zoom-visual/result.json` | `710c1bed08e47babb96842d81f4bf2dc32fa79806f9bf67a29aad0ab74394242` |
| `frd203-attendance-abandon/native-zoom-visual/attendance-abandon-review-native-200.png` | `9d81d795af611e49865bd48b11219b31ceff3659303eb96fa4a29928debab037` |
| `frd203-attendance-abandon/native-zoom-visual/attendance-abandon-settled-native-200.png` | `d2692c519cd152a553e2a89b4d51223dcc42ddd2999eb0764f592082adc99522` |

The 498-migration full replay and lint remain pending because the local Docker API is unreachable. The protected Staff and Player roles, physical classroom reader and ordinary enrollment remain pending. The local evidence uses only synthetic classes and users.

## Connected Admin and Player on the combined application

Application `c0304eb6439eaf4e41782c0421e1760206353821`, tree `7389f738ee43a83b18cb546e6a8965f3d4fa5948`. At Chromium 320 × 568 the browser held the original scan before the service, reloaded, and confirmed end against the real native writer. Its response was suppressed. Staff then checked the same reference and received the stored end. The late original returned HTTP 409 and left attendance and Checking unchanged. One new, deliberate scan with a fresh reference recorded the correct Player once. At WebKit 1024 × 540 the original posted first and the end action returned its exact saved receipt. Both journeys matched the committed Profile timestamp and one ECO 12.34 Checking credit after the successful scan. A duplicate added zero, and the foreign and decoy players remained untouched. The fixture shut down.

| Combined artifact relative to `work/frd203-abandon-native/` | SHA-256 |
| --- | --- |
| `browser-final/admin-player-attendance.json` | `08ae1b826c24711fac629e575a728ecf63f619da322db9c10eea106402fe1f00` |
| `browser-final/chromium-phone-abandon-confirmation.png` | `8abca1f4d40065a0b0af1f2e69b905588905b9d147dddca35453e292f360c633` |
| `browser-final/webkit-short-staff-recorded-receipt.png` | `7de1461f107a3bbd58cba9e8b46acba662f4bfefc1345742fe9648bc98f6cdaf` |
| `run.No7zkF/production-blobs.txt` | `1f82a78f252ec0e8b9e3fcb486d1bec7088635ae5a650411b10a21a2a7792f19` |
| `backend-smoke.log`, including 444 Admin API cases and 106 focused Attendance cases | `f7ba78bf224ba90f184afada68129c9b0009db4ec680b97422536bafaf6f82a0` |
| `backend-typecheck.log`, all 28 Edge roots | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |

## Combined repository gate

The final gate ran at `f2a36b70e4b02c9464863abc26076fa827ab0e29` (tree `bf446fc3fc9a5afe51c352a49f9e2b1e3881d415`). Since the connected application run, the source difference is a local test variable rename and the regenerated architecture inventory. The repository suite, all 459 Admin tests and the focused mutation error test passed. The repository suite skipped its GNU tar archive and opt-in mixed-reservation database cases. Static validation counted 498 unique migration versions. The architecture compatibility count stayed at 210, and the oversized source count stayed at zero.

| Artifact relative to `work/frd203-abandon-native/` | SHA-256 |
| --- | --- |
| `combined-root-exact.log` | `e43d80b5082bd137e8eaf096f957be2b7ee136c268e6540bfc8fcc35dd3259df` |
| `combined-admin-exact.log` | `02860b9338b6bb2127e2035aef25bac7b05c5ffce6fac37124a6eee647fae042` |
| `backend-test-name-exact.log` | `270fd1921d94185ede36b4561cc1e7c41382e3a35007d9c3dc6e1adc43aa133a` |
