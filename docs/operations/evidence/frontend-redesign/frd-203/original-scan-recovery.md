# FRD-203 Original Attendance scan recovery

Local comparison base `0eb6c23a3988fee31eb80f557f4d2512f2bd8a4c`. With a lost response on that source, the installed browser showed **Scan not recorded** and accepted a second synthetic card at both 320×568 and 1024×540. The scanner could not establish what happened to the first request. [Attendance task](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-203).

The scanner now holds the original card in the mounted class controller with its existing idempotency key, device time zone and scanner date. **Scan outcome unconfirmed** keeps the input locked. Focus lands on the status so a subsequent card reader's automatic Enter leaves the original request alone. The teacher can move to **Check original scan** by keyboard or activate it directly. A confirmed receipt shows the saved Player, time and reward and restores scanner focus. A definitive first rejection, such as a missing active Player, shows the rejection and rearms independently. An unavailable or absent receipt leaves the original request available for another check. [Scanner controller](../../../../../admin/v2/src/routes/attendance/AttendanceController.js#L181) · [Scanner controls](../../../../../admin/v2/src/routes/attendance/AttendanceScannerPanel.js#L4).

The existing authenticated `POST /games/{game}/attendance/scan` accepts a scanner date on new requests. The server compares it to the day derived from the scanner's device time zone before a new write. Receipt checks use the same idempotency key and original credential and send that credential as `originalPlayerId` with `recoverOnly: true`. The handler uses the existing class- and Staff-scoped replay lookup. A missing receipt returns `409 attendance_scan_receipt_unconfirmed` before resolving a current Player or writing attendance. A stored original remains readable after the scanner day changes. The previous parser rejects the receipt-only credential shape with 400 before reaching the write. Existing ordinary scan callers can continue to omit the additive date. [Admin facade adapter](../../../../../admin/v2/src/routes/attendance/AttendanceApi.js#L208) · [Request parser](../../../../../backend/src/domains/attendance/api/attendanceHttpHelpers.ts#L273) · [Attendance application owner](../../../../../backend/src/domains/attendance/application/recordAttendanceForAuthorizedStaff.ts#L205).

The roster's machine-readable check-in time preserves the six fractional digits from the stored instant when it converts an offset to UTC. Its human-readable time retains locale, zone and second precision. [Roster normalization](../../../../../admin/v2/src/routes/attendance/AttendanceReadModel.js#L28) · [Earlier connected Attendance authority](../frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary).

## Local verification

The full installed Chromium Attendance suite passed its layout, roster, touch and keyboard scan, correction, route return and selected-class checks. The focused recovery cases passed in Chromium and WebKit at 320×568 and 1024×540. They exercised a dropped response, blocked hardware keyboard input, a deliberately checked but missing receipt, and a later exact receipt after the scanner day changed. They also verified a visible keyboard check action, input focus and a distinct initial rejection after recovery. The browser fixture used a Seoul class and a Los Angeles device. The roster preserved the six digits in its check-in cell through sorting. The synthetic built-local launcher completed login, class selection and an ordinary Attendance scan. Node passed 58 focused checks and Deno passed 11 Attendance application checks. The comparison against the exact earlier parser passed. [Mounted scanner and roster checks](../../../../../scripts/admin-v2-attendance-roster-browser.mjs#L73) · [Server recovery and date checks](../../../../../backend/src/domains/attendance/application/recordAttendanceForAuthorizedStaff.test.replayAndFailures.cases.ts).

This receipt covers the active authenticated class mount and synthetic local checks. Reliable recovery after a full document reload needs a durable scoped receipt lookup plus a way to recover the original request without storing a Player credential in the browser. Protected release and physical scanner checks remain open.

Local artifacts are under `work/frd203-scan-recovery/` in the task workspace. Paths below are relative to that directory.

| Evidence | Local artifact | SHA-256 |
| --- | --- | --- |
| Mounted baseline | `baseline.log` | `5afbcce9ddf45582adb2be4c8541c130801847e3c28fd0c08c1a76b5ce44b4b8` |
| Exact 18-path source manifest | `source.git-blobs` | `1f557753136d1f03056b05105354eeb7200a95a90de857b7aefd52c446fd38a0` |
| Focused Admin Node | `node-final.log` | `83635dd83b8466a7c9d5031e337dabd336e43628ee13591ec59c3ed25a8bc87d` |
| Attendance application Deno | `backend-final.log` | `d48dc1359ad724e78aae26ee5106d577a561acf2d955562160a3d5435f6dddf1` |
| Built-local launcher | `launcher-final.log` | `2066f3d80c5a32869f10575d8e41c4f3cc6f78297f75d5cb4803bfffdd9b3582` |
| Earlier parser negative control | `previous-parser-final.log` | `2150502d7c8847fd7370107d7171fe60ba8e0813123dddd6371c233240906cc5` |
| Full installed Chromium | `chromium-final/admin-attendance-layout.json` | `245251adcac35f55b3c596c55f97d84397363c00d594003a7b73d8f35c2ff705` |
| Compact WebKit | `webkit-final/result.json` | `de1820a6252259949d1b9515f3c3c3aad97d0fabeabcbcbc103aa5e685f40bb0` |
| Unconfirmed scan and focused check at 320×568 | `chromium-final/attendance-scan-unconfirmed-320.png` | `bb0abc389456a71dd6960a7f2ed6691c5e2cbe91d4a085596a96756b70009cd6` |
| Recovered reward and restored scanner focus at 1024×540 | `webkit-final/attendance-scan-recovered-1024.png` | `58e42f1aeb085726d83039b9ea1b63e19ab01043d570e353a587482c6e899436` |
