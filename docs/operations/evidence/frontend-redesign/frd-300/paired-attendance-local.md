# FRD-300 Connected local Attendance reference

12 December 2026, application `eea957171c3a36bba63db846624183ea89426d36` and tree `a80e890c2c8f65cf55bcaa767871b9f8d4f645b3`, based on local comparison `0eb6c23a3988fee31eb80f557f4d2512f2bd8a4c` and reconciled main `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. The installed Admin and Player apps ran in Chromium at 320×568 and WebKit at 1024×540. The controlled WebKit launch used the installed revision 2311. The bridge used native PostgreSQL 17.6 and PostgREST 14.14 with selected Attendance and ledger migrations, existing Staff Attendance and roster handlers, stored synthetic Player sessions, and existing Player Profile and Checking handlers. The Staff session bootstrap, Player capability bootstrap and keyboard scanner input were synthetic.

Staff initially had the second class selected, switched in the real class picker, found the intended Player by roster label among repeated names, and checked the detail before visiting Attendance. An already-open Player Profile initially had no check-in. After Staff scanned, the Admin roster and refreshed Player Profile displayed the same saved instant, including all six fractional digits in the machine-readable timestamp. The Player went to Checking through the Finance menu, where the scoped ledger contained one `12.34 ECO` Attendance credit. The duplicate scan had a different request key, returned the same saved time and awarded zero. The same-name decoy and the second class had neither check-in nor credit. The preflight exposed the Admin roster rounding the saved timestamp to milliseconds. The committed roster projection now preserves the full instant. [Attendance scanner and exact timestamps](../frd-203/original-scan-recovery.md).

In the WebKit run the bridge saved the original attendance and the browser fixture lost that reply. Staff saw **Scan outcome unconfirmed** and could not scan again until **Check original scan** returned the receipt. The check reused the original class, credential, reviewed date and request key and issued no new writes. Staff saw the original reward and the focused input rearmed. The second Player received one credit and the same saved check-in. The separate native negative controls also verified that a missing receipt, mixed credential fields, a stale day, foreign credentials and a non-owner Staff scope produced no new writes. Replay left the stored receipt and accounting entry intact. [Attendance application owner](../../../../../backend/src/domains/attendance/application/recordAttendanceForAuthorizedStaff.ts) · [Older local cross-role timestamp proof](../frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary).

| Mounted proof | Exact saved UTC time | Posted Checking after its single credit |
| --- | --- | --- |
| Chromium phone, ordinary scan and duplicate | `2026-12-12T11:56:25.402982Z` | `ECO 22.34` |
| WebKit short desktop, lost response and receipt check | `2026-12-12T11:56:29.383761Z` | `ECO 32.34` |

Visual review covered the compact Staff detail and saved receipt, the clearly locked uncertainty state and reachable recovery control, and the Player Profile and Checking result. Browser assertions also verified the selected content fitted both viewports. Ordinary full sign-in, physical scanner behavior, full-document scanner recovery and a protected paired candidate remain to be qualified. The Player Market to illustrated decision and Chronicle has its own earlier receipt, and the local Story arrival now has a separate connected run. A further exact local reference should combine selective Market chart updates, recorded Story arrival and the authoritative outcome and Chronicle in one Player session. [Market to Chronicle](../frd-032/market-story-recorded-outcome.md) · [Active Story arrival](../frd-031/active-story-arrival.md).

## Exact local evidence

The mounted output directory is `work/frd300-paired-attendance-browser/paired-committed`. `run.mjs` is in its parent. The mounted native stage is `work/frd300-paired-attendance-native/run.S7D5wl`. The separate native negative controls ran with the same handler and fixture manifests in `run.2KxDQs`. The temporary database shut down and its directory was removed.

| Artifact | SHA-256 |
| --- | --- |
| Mounted browser harness | `d47c75b15a364da90f91083e22afb7f84ac2c2982cde30552f5c0ff2cd12546f` |
| Both browser journeys and scoped request results | `427bb2b614e572901b1194088cc73be8ba027820663adbbd5bc5d3e5d0754f43` |
| Native fixture and selected schema manifest | `71ca071147cf4c2aaf8301e639a288ca4adb6f24cad5da7fc4ea91c2fe14cea0` |
| Mounted native production blobs manifest | `bed6b34cef70290ad4318d6b001a5760e8f8d9a7db8960ca705038b4ad660c4a` |
| Mounted native source stamp | `28eb4452e53ee69421e5d8fdbda1bf6399673027c3a3a2be8cba8aea707769e6` |
| Native negative controls and exact original receipt | `569b779b86186827d4004d0c0c923df9eb9e53b71ca983c3542892d6bc517945` |
| Chromium saved Staff receipt | `e190ee62598fe9a0740bdf49d9c32d16cfcc2544179df93daa4ed5cd59bcb96b` |
| Chromium recorded Player Profile | `679324f531a92d50921961d2303b1a4a51d594ed570349f14e998758e6a22560` |
| WebKit unconfirmed Staff scan | `bfe3764db2cb7e618ccb67dd1520187b4248d72fc1fab3a638e1d08169fd1fc2` |
| WebKit credited Checking | `10e1deeb783b1a065330bfa39f95e46e199adff8697b3b5dbef20600b083daed` |
| Mounted database shutdown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| Mounted processes and temporary data cleared | `87cc46b6b173489ca3beb77846b1580c566fcd85c48b79b607e461fffa0bb090` |

The committed candidate passed repository `npm test` (log `1ed610ec020a6a72dc04523a38ccf22a918c37f5a5544b72693e6b23761152ca`). The deterministic release archive test required GNU tar, and the mixed-reservation database case was opt-in. Both were skipped. Player `verify` passed its prior byte-equivalent runtime before the final whitespace cleanup (log `1cd06af304a1e425ec68026f2360670e132865fd64dc4a236934aae55456c97a`). All 28 Edge roots typechecked (log `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa`) and the backend smoke groups completed (log `1f76ca182eac3b16bb07e316d6e11ff8d99e1492ee0edfeb884665c551817edb`). The selected migration tree is `ab1274062d8d050864a3358261865308f41e446c`. The local Docker API was unreachable during this verification. The hosted AAL2 check and cleanup check for the earlier Docker gateway remain open.

## Retained focus on the updated scanner

The interim combined application `06aa63d90a5142224539680ba96c319a71fd03a2` passed both representative engines. It still primes the scanner on rearm when the operator works there. When the operator moves to the roster search, the scanner reset leaves that focus in place. The mounted harness now checks both behaviors and explicitly returns to the scanner for the duplicate. The retained check-ins were `2026-12-12T13:26:42.335025Z` in Chromium and `2026-12-12T13:26:46.398578Z` in WebKit. Both Players received a single `12.34 ECO` credit. WebKit checked the original same-key receipt after discarding the first reply. Other Players and the foreign class remained unchanged. [Attendance correction continuity](../frd-203/scanner-reset-retains-correction.md).

| Evidence in `work/frd300-paired-attendance-browser/paired-06aa63d90-focus.mrwkix/` | SHA-256 |
| --- | --- |
| Paired browser receipt | `77a704dfab17b922e3494bc5503157b69617078262b1b680985770041d6c426d` |
| Browser source manifest | `c01175d2bc7ff6a10f109f9cfd7d3d5624bbbd577896dcc83f63dc43e540e05f` |
| Screenshots manifest | `c3866741cb673773ac1610edd2d04ac21f5e9567897d25386bfed3f08649d9f1` |

## Final paired candidate

The same application used for the [connected Player reference](paired-player-local.md) passed the exact Attendance journey at `b6fc7bac62a174afddcf0aefbb2e1f02c8801fd9`, tree `ecb8dc75c35785e943884ca3a201633d3920eb63`. On Chromium 320×568 the normal scanner path stored `2026-12-12T13:32:37.540429Z`. On WebKit 1024×540 **Check original scan** returned the existing `2026-12-12T13:32:42.876535Z` after the browser lost the original reply. The selected Player in each run saw the exact stamp and one `12.34 ECO` Checking credit, with posted balances `22.34 ECO` and `32.34 ECO`. The duplicate added zero. The in-class same-name decoy and the other class stayed unchanged. The scanner rearmed while focus belonged to it and left focus in the roster after the operator moved there. The capture waited for the actual refreshed roster entry so the result did not depend on a transient success element.

The final harness used the same authorized synthetic Staff scope, actual Attendance and Player handlers, and the selected native migration fixture. Its temporary services, database and generated configuration were removed. Ordinary protected sign-in, representative zoom and physical scanner qualification remain open.

| Exact final evidence | SHA-256 |
| --- | --- |
| `work/frd300-paired-attendance-browser/paired-b6fc7bac6-stable.ySSZxt/admin-player-attendance.json` | `75858563ec09f2757ed9b9019a68fdcdc0b5d2bbda1a5133d6c89c14513a1b73` |
| Exact browser source manifest | `6d6a4396f2c97ecf0fa570b886d0d0597721ad2b35e543355f47a8d04f470b2c` |
| Nine-capture manifest | `5f19d85ba5b870b4388dcdb6e6546c8dc4cc192208106f0bf5c254cf0dfa94e9` |
| Combined mounted verification log | `c21a60e5354e247554cab532fedfe446c4ee0e1c3b62fb294b2d43ff75177fb9` |
| Exact native fixture manifest | `71ca071147cf4c2aaf8301e639a288ca4adb6f24cad5da7fc4ea91c2fe14cea0` |
| Loaded native production blob manifest | `bed6b34cef70290ad4318d6b001a5760e8f8d9a7db8960ca705038b4ad660c4a` |
| `work/frd300-paired-attendance-native/run.svsdTq/verification.log` | `e4574bb945780911200a39140a98d7c9bfeb3dda14e13e917c9c2ba41d0e882f` |
| Final database shutdown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |

## Attendance on the active 510-migration source

Chromium at 320 × 568 repeated the ordinary Staff class picker, exact Player drawer and Attendance route on `7f3a9186fbd319d3a8b0313609ed243299dd7b8e`, tree `de1de968ec605c1e9fe208d5d852c86db92a5678`. The stored `2026-12-13T05:13:03.821554Z` timestamp appeared in Staff roster and Player Profile for the UTC class date. The actual reward posted ELD 12.34 once, bringing Checking to ELD 22.34. A duplicate added zero. An in-class peer, same-name decoy and foreign class stayed unchanged. The native handlers denied a foreign Staff/class credential with 404, a stale reviewed class day with 409 and a missing Player session with 401.

The local PostgreSQL 17.6 and PostgREST 14.14 fixture replayed all 510 source files with five provider-only substitutions. It was stopped and removed. The drawer and scanner controls fit within the phone width and the recorded amount remained visible at the Banking verification position. Earlier WebKit loss and recovery evidence remains separately pinned. Current native witness manifest SHA-256 `08f754a0daa9fe9186c674c86a9ee3a42e9ab17a34861a446062456e13b30a5c` and paired receipt SHA-256 `3afb3c8cf909a2520a6fdda33183ef3fef2e92eacce02afc1a66cef4abfef649` are in `work/frd300-attendance-current-native/run.HU6lqV/`. Protected sign-in, physical scanner, and ordinary matched hosted journeys remain open.
