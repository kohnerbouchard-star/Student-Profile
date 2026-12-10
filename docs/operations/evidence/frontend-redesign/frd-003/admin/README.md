# FRD-003 Admin reference compositions

[Open the local reference](index.html) at `#overview`, `#players`, `#attendance` or `#contracts`. The reference uses a synthetic 32-student class, long English and Korean names, submission evidence, and classroom timestamps. All interactions run locally with fixture data. The four views share the selected-class header, navigation and named status indicators. Loans appears as a short handoff reference from the Overview notice.

## Navigation and authority

Production route IDs and their ownership are recorded in the [Admin inventory](../../frd-002/admin.md). The reference keeps the Overview, Operations, Finance and Work group names for the routes shown. The shipped v2 navigation registry remains the full source of destinations. The permitted Staff model comes from the server-owned role, game membership and permissions described in the inventory.

| View and permission | Existing source ownership | Reference decision and dependency |
| --- | --- | --- |
| Overview, `game.read` | `OverviewRoute.js:114–156,365–402` owns quick actions and panels. `admin-api-protocol.js:137–143` reads Dashboard, eligible games, Store and notification capability. | Keep selected class prominent. Put the attendance entry near pending work and retain an explicit unavailable notice with a Loans link. The combined submission-attention row is a proposed presentation over real scoped data and requires an authoritative count/read decision. |
| Loan notice and handoff, `economy.adjust` | Draft #1118 owns game-scoped pending-loan notices and authorized queue focus. | Show an individual fixture notice and direct handoff. Reuse the draft's exact count and bounded list after qualification. Keep notice availability distinct from an empty queue. [FRD-006 compatibility review](../../frd-006/admin-compatibility.md) |
| Players, `players.manage` | `PlayersController.js:177–198,270–362` and `PlayersRoute.js:95–165` own roster, profile, credentials and creation commands. | Keep search and presence controls beside rows. Select a row to inspect it. Show country in the phone detail. Keep readable roster references apart from authentication fields, with the public-reference transition tracked in FRD-006. Add-player and credentials dialogs identify the existing owners and serve as entry affordances in this reference. |
| Attendance, `attendance.manage` | `AttendanceController.js:93–305` and `AttendanceApi.js:161–247` own scan, record, notes, correction, reward and lock. | Foreground the scanner and display the latest fixture result by student name, public reference, status, time and reward. Restore scanner focus after a sample success or invalid value. A locked day shows that changes are unavailable. The correction button identifies the existing form and its authority. |
| Contracts, `contracts.manage` | `ContractsController.js:157–263` owns scoped detail, decisions and rewards. `ContractSubmissionDetail.js:12–46` shows submitted evidence and review/issue eligibility. | Put queue, requirements, submitted text and feedback in one work view. On narrow screens, use a distinct detail step and restore queue focus on Back. Confirm the locally simulated outcome in a dialog that repeats the class. Rewards, richer Story reasoning, and Chronicle reads retain their separate contracts. |

The prototype query parameters select fixture states. They carry no real player, contract, class or application identifier. Add `?state=unavailable` before `#overview`, `?state=locked` before `#attendance`, `?detail=player` before `#players`, or `?detail=contract` or `?detail=contract-ko` before `#contracts`.

## Rendered review and decisions

- **Overview.** The served baseline at 390px pushed the selected class below lifecycle actions. The reference gives the class its own header and keeps the controls and status separate from pending work. After inspecting the first render, I removed the repeated full class name from the summary and added a reachable Loans fallback in the unavailable state. The class status and visible absence of a count have distinct text.
- **Players.** The initial desktop list extended the whole page with the inspector pinned to the first rows. The revised viewport-local roster keeps its column headings and selected row visible while the list scrolls. The phone layout avoids nested vertical scrolling and gives the longest student name more width in the detail step. Search survives opening and closing that detail.
- **Attendance.** The scanner takes the first operational position at both widths. The last sample name, public ID, status and amount fit above the class summary on the phone. The locked variant keeps the status and latest record readable with the scan action disabled. Reduced-motion users get the same immediate sample result.
- **Contracts.** The first render put unrelated Add contract controls beside the active phone review and clipped part of the desktop action row at 768px tall. The revised phone inspector leaves authoring in the queue view. Reduced vertical spacing in the desktop inspector brings decisions into the 1366×768 viewport. English and Korean evidence wrap naturally and remain above the review controls.
- **Density.** The Admin reference keeps functional content in a dark 220px desktop rail and context header, with 16px body text, compact table labels, 44px controls, tabular figures and text-backed status colors. Mobile navigation and confirmation use native dialogs. Compare with the [served starting point](../../frd-005/README.md) and keep Admin width and row density as independent design decisions from Player.
- **Icons.** The reference uses the existing Player 24px stroke paths, including `overview → dashboard`, `players → users`, `arrow/back → chevronRight/chevronLeft` and `cross → close`. The matching `contracts`, `loans`, `menu`, `check`, `clock` and `lock` paths retain their names. Brand, scanner and bare add have local paths. These are path snapshots for direct file opening. FRD-004 owns the production reconciliation. [Shared Player paths](../../../../../../player-terminal/src/components/icons.js)

## Verification

The capture runner uses Node 22.23.1, the root Playwright 1.65.1 lock and Chromium 159.0.8154.6 on macOS arm64. It loads local files, blocks HTTP requests and saves the artifact list, dimensions, source and capture checksums, and interaction results. The reviewed captures include 18 screen-state/viewport combinations and a separate phone confirmation-dialog PNG. Five checks cover keyboard navigation and roster focus return, scanner recovery and ready focus, feedback preservation through dialog cancellation and resize, the unavailable-notices fallback, and 320 CSS px reflow. Review qualifying live commands, browser/device coverage and assistive technology under the subsequent acceptance tasks. Product owner approval is pending. [Capture receipt](capture-receipt.json)

From the repository root after the FRD-005 Playwright setup, run:

```sh
capture_dir="$(mktemp -d)"
node docs/operations/evidence/frontend-redesign/frd-003/admin/capture-reference.mjs "$PWD" "$capture_dir"
```
