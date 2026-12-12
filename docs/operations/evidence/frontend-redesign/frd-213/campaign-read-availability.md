# FRD-213 Campaign and execution history availability

Assembled application `60059f42777a4f513a3aa6708b19b68d1498d638` (tree `2d7fd8e603041bd6867062b0a58cf109c54fa738`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

A current Campaign failure used to render “No campaign initialized,” “No time set,” and zero for each scheduler count, even when the independent execution history had a returned checkpoint. A history failure used the same empty copy as an available empty history. The correction keeps each read's confirmed state. During a current Campaign outage, the section shows **Current campaign unavailable** with an existing Refresh instruction, leaves scheduler figures and state-changing controls absent, and keeps returned history visible. A history outage keeps confirmed Campaign controls and figures visible. A successful empty read retains its actual empty or zero values. [Campaign panels](../../../../../admin/v2/src/routes/world-management/WorldCampaignPanels.js) · [World read model](../../../../../admin/v2/src/routes/world-management/WorldManagementReadModel.js).

The mounted Chromium fixture reproduced a current-read 503 in the old source, then passed a four-state flow at 320×568 and 1024×540. It exercised current Campaign unavailable with retained timeline, keyboard Refresh during a held read, active Campaign with due checkpoint and history unavailable, confirmed zero with history only, and confirmed empty. The errors were two deliberate fixture responses, and the verification performed zero writes. The compact corrected current Campaign and history captures were inspected. Focused Node passed 45 cases. Full Admin Node passed 442 cases and full Chromium smoke passed 54 checks with eight existing expected legacy exceptions. The four-state case also passed at both widths on installed WebKit 26.5 and the matching Playwright 1.61.1. The WebKit baseline with the old modules reproduced the two report-only and two capture stylesheet notices. The candidate added only the two deliberately injected read failures, with zero writes. [Mounted Admin fixture](../../../../../scripts/admin-v2-browser-smoke.mjs).

| Evidence | SHA-256 |
| --- | --- |
| Exact Admin source manifest | `fba308338815d4e4166b2d762461cc39ac9026970b73fbf7788bfd2beb7ee90b` |
| Focused Admin tests | `0a3a0e11ba37feb693db2335119a764b7c2f6854ec70ee12f309b420c15c6bd3` |
| Compact Chromium four-state receipt | `641cfb6ec58a4cbed48771368cc272a0cf2938506e62da418b563d98444913ab` |
| Full Admin Node | `582f545470f85e708c3b920ef6c3a1c4717eeaa96e6ed4ecd027f957815a219f` |
| Full Chromium log | `9dbc50e58ca0c09f9b800e53f44dc1d3654c27cc89d45743f2e9b5f0435ac73f` |
| Compact WebKit four-state receipt | `6c3c4d911835d82174a46d59e5e4eb2cedcbbd211e486b3bce569af6f8889b99` |
| WebKit baseline diagnostics | `bb1f0456c53506cd6aaabad67a92819c7729737c502740aa9e84a56cd92f8e50` |
| Compact WebKit unavailable current Campaign | `d92ccad68942efa75c70970858c4d4f9aeabc32315b0c9b3e91fac7b8856ece9` |

Protected Staff scheduling, audience execution and Player News publication remain open. Draft [#1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124) at `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca` remains the audience owner.
