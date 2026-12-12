# FRD-203 Keep a correction in view during an Attendance refresh

The installed Admin baseline lost the selected Player, status, reason and keyboard focus when a scan triggered a roster refresh. Commit `7975658c7d288b2832a575f7eb8218e1f22d183a` keeps the mounted record actions and their focus while a refresh is pending or fails. A fresh roster reselects the same internally scoped Player even when rows reorder. Staff can change a record after the roster is current. A changed day, changed class, or replaced Player clears the draft and requires a new selection. The notice explains why the form cleared. The private Player identifier stays in the existing controller. [Attendance controller](../../../../../admin/v2/src/routes/attendance/AttendanceController.js) · [Record actions](../../../../../admin/v2/src/routes/attendance/AttendanceRoute.js).

The served Attendance client sends one `GET /attendance/today`. The existing server owner selects the date once and uses that date for the roster and day lock. The controller keeps the explicit date separate from the display date, so an inferred calendar date cannot reauthorize a draft. The mounted checks observed exactly one correction using the original class, Player and day with the selected **Excused** status and bilingual reason. Failed and reordered reads kept the same focused reason field, while another class or same-name Player received no carried draft or write. [Attendance client](../../../../../admin/v2/src/routes/attendance/AttendanceApi.js) · [Scoped server read](../../../../../backend/supabase/functions/admin-api/readExtensions.ts).

The 62 focused source checks and all 468 Admin checks passed. The installed Chromium suite and focused WebKit checks passed at 320 × 568 and 1024 × 540. True 200% Chromium zoom retained the 1440 × 900 browser window with a 720 × 406 CSS viewport. The visual review checked bilingual text, focus and the cleared-draft notice. The mounted check used synthetic Admin transport. The protected correction and physical scanner journeys remain open.

The name-only follow-up `f1c14115b5881e500f7664741edce27e0e1a9327` also passed the architecture check, all 62 focused checks and the compact Chromium and WebKit draft and class-switch cases.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd203-concurrent-roster/source.git-blobs` | `7118901a9c16731c84755f3ed9be904967495b175b0b9f6808a4991585c62cbd` |
| `frd203-concurrent-roster/chromium-final/admin-attendance-layout.json` | `ba84d146d1a1712ea8bab54bd349e5ad67826e49ed7b7c8be5775eb4783d3f20` |
| `frd203-concurrent-roster/webkit-final/result.json` | `5b7c3b83a95d0697e63b887a622746ec358f0a9977bc854d9c171ed1838ee045` |
| `frd203-concurrent-roster/native-zoom/result.json` | `0af8296e2603800472b444b1ff2eaded42cd4133ef0002a91a640309b5ec548f` |
| `frd203-concurrent-roster/admin-v2-final.log` | `9235a635835d66594f6d27490669de28bbe04a3815d71b3e312d2516fccc4ef1` |
| `frd203-concurrent-roster/rename-source.git-blobs` | `fea0ec8c42810266c68a32cfcebe2f8357533c061d93142eff21e67d00c963dc` |
| `frd203-concurrent-roster/rename-chromium/result.json` | `4833750b459eb5e8849bda56b9ea7014942a9580e8d34ea6fe7bd636357260a8` |
| `frd203-concurrent-roster/rename-webkit/result.json` | `5b7c3b83a95d0697e63b887a622746ec358f0a9977bc854d9c171ed1838ee045` |
