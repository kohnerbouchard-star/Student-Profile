# FRD-011 Admin Attendance and Player Marketplace layouts

## Admin Attendance

Source `4928caefe7473404d8ed3b7b7daf262da08b8bb0`. The mounted predecessor focused the scanner below the viewport at 320×568 and 1024×540. Long bilingual scanner results widened the compact content to 816px. The roster viewport at those widths contained 1,239px and 1,383px tables and left the Note column offscreen.

The Attendance layout now places the scanner before summary details, keeps the scanner and receipt reachable when the existing scanner autofocus runs, and uses the shared table reflow for the roster. The Check-in column now passes a numeric instant to the existing sorter. At 1440×900, 1024×540 and 320×568, the roster's visible and scroll widths matched at 1,076, 665 and 270 CSS px. Native Chrome 159.0.8154.6 at 200% exposed a 720×406 CSS viewport with a 651px table that fit. Visual review confirmed receipt and note wrapping on the phone. [Scanner](../../../../../admin/v2/src/routes/attendance/AttendanceScannerPanel.js) · [Roster](../../../../../admin/v2/src/routes/attendance/AttendanceReadPanels.js) · [Styles](../../../../../admin/v2/styles/routes/attendance.css)

All 48 focused source cases passed. Mounted evidence includes scan by Enter and compact touch, visible focus and receipt, chronological sorting, Korean text, filtering and empty cases, complete Tab traversal through correction, notes and reward controls, and one selected-class synthetic correction at 1024×540. Physical RFID, exact connected class role parity and fleet acceptance remain open. [Mounted Attendance](../../../../../scripts/admin-v2-attendance-roster-browser.mjs)

## Player Marketplace

Source `762e8ea0a31f2214f60caee0830b0ca40eac3236`. The existing funded review focused Confirm at y790–834 on a 568px viewport and behind the fixed navigation at 390×844. Its owner now reveals the same focused button when hit testing detects occlusion. The corresponding post-reveal positions were y206–250 and y670–714, with both edges reachable. 1024×540 and 1440×900 retained the existing visible position. The seller draft's Item and Expiry controls use full rows and its wide panel's 423px visible and scroll widths now agree. [Funding flow](../../../../../player-terminal/src/features/marketplace/marketplace-funding-flow.js) · [Marketplace styles](../../../../../player-terminal/css/player-terminal-economy-items-v2.css)

Visual review covered the quote and recorded purchase receipt, and the four-width browser matrix exercised touch at 320 and 390 and keyboard at 1024 and 1440. Each synthetic purchase initiated one quote and one settlement and exposed the recorded receipt. The fixture confirmed zero draft posts and no off-origin requests. Marketplace browser checks passed 15 cases with one intentional duplicate skip, as did the 52 ownership cases and CSS and route-refresh suites. [Mounted purchase and receipt checks](../../../../../player-terminal/tests/browser/marketplace-lifecycle-core.mjs)
