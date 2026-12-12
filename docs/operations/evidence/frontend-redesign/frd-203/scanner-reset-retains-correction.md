# FRD-203 Attendance scanner reset during a correction

Application `06aa63d90a5142224539680ba96c319a71fd03a2`, tree `abaa44e5fbebdde8f9a18ec041820b688f4c99dd`. Local comparison base `edd142430fbb2c5210abb2acb890631d2b0690fc`. At 320×568 and 1024×540, the scanner's automatic reset ran after the scan's roster refresh had already completed. It removed the unsaved correction reason, reset the selected Player and correction status, and moved keyboard focus to the scanner input. [Attendance task](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-203).

Scanner status and rearm now update the mounted scanner controls without replacing the correction form. The scanner still clears the previous receipt on schedule, and new card text entered after rearm survives that reset. While the teacher is editing the correction, focus stays on the same field. The existing scanner recovery continues to focus the uncertainty state and keeps check-in locked until a confirmed result. Applying the correction uses the existing selected Player and attendance date. [Controller](../../../../../admin/v2/src/routes/attendance/AttendanceController.js#L166) · [Scanner panel](../../../../../admin/v2/src/routes/attendance/AttendanceScannerPanel.js#L74) · [Route update](../../../../../admin/v2/src/routes/attendance/AttendanceRoute.js#L386).

The installed Chromium Attendance suite passed, including the existing roster, touch, keyboard, exact receipt recovery and class-switch checks. Focused WebKit covered recovery and draft retention at 320×568 and 1024×540. Each compact draft case used a controlled clock to finish the two roster reads, enter part of the next scan and then edit a bilingual correction reason. The automatic reset preserved the focused, unobstructed reason field, selected Player, correction status and partial next scan. The teacher then made one synthetic correction for the selected Player and class date. There were no extra scan writes during the reset. The focused Node and built contract suite passed 58 checks. [Mounted regression](../../../../../scripts/admin-v2-attendance-roster-browser.mjs#L163).

This local slice addresses scanner-state changes while the route stays mounted. A concurrent replacement of the roster, a full document reload, protected classroom sessions and physical scanner qualification remain separate. [Full-document recovery handoff](full-document-recovery-handoff.md) · [Earlier connected paired proof](../frd-300/paired-attendance-local.md).

Local artifacts are under `work/frd203-scanner-focus/` in the task workspace.

| Evidence | Local artifact | SHA-256 |
| --- | --- | --- |
| Mounted reproduction on the base | `baseline.log` | `266daa06ee229d2786cb3e14b8921adbeb2faac9e99a2be541017acebb3f9c52` |
| Exact seven-path source manifest | `source.git-blobs` | `1f44842c31f4c72f90337a7f29d617cb535b15dd9a810ccb71c2d996a9dd1b47` |
| Focused Node and built contract | `node.log` | `23ba5141055d8064b1b5f429c2f8c8502567d33c73261392360364772b3215ed` |
| Full installed Chromium | `chromium-final/admin-attendance-layout.json` | `849e93fbf0e3b25fe0ab2f1bb0026d491416b06db58103704f36afba1a395b9f` |
| Focused installed WebKit | `webkit-final/result.json` | `0929cf7451a77f3ee048ae6dab844ad0aaaa5ccf1c29092a3ffb5def69199a2d` |
| Visible retained reason focus at 320×568 | `chromium-final/attendance-correction-draft-retained-320.png` | `8ab0fa01b54e17bccac88ff5c8f2c389db19d3a408a31a2ead6f2d4e31e292d1` |
| Visible retained reason focus at 1024×540 | `webkit-final/attendance-correction-draft-retained-1024.png` | `6e4db48f286a4b7904e554a7fa41ea95af4fdc72cf78b89873f88b057bd74ecc` |
