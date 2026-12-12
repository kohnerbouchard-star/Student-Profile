# FRD-102 Country map and travel draft

Player runtime source `6f78b20d1531fd2b7bccbef4fc370266857c4d53` (tree `dde7f8c5d760fe8539e021cee28e21ddf1a86bc9`). It includes Admin News source `9cc4b023ed9fe877728e997fc52cfe451cd5c95e`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

Player World uses the existing Dashboard geography and country inspector in its own zoomable viewport. Only exact country rows returned by the current scoped read open details. The other regions remain visible on the map. The Player can zoom, pan and reset with keyboard or pointer input. An inspected country resumes at its exact opener and reading position on close. World retains the viewport, destination, checked travel modes and open Locations and Routes through the inspector and same-scope refresh. An explicitly empty mode selection stays empty. A closed or removed destination clears, and changing the Player or class retires the draft. These interactions send no command. [Shared map](../../../../../player-terminal/src/components/world-country-map.js) · [Viewport](../../../../../player-terminal/src/features/world/country-map-viewport.js) · [Travel draft](../../../../../player-terminal/src/features/world/world-travel-view.js) · [Focus return](../../../../../player-terminal/src/accessibility/country-focus-controller.js).

In the initial outage fixture, World received a 503 and showed its empty bootstrap model as live. The controller now requires a ready World resource before accepting the terminal's model. When travel cannot load and the countries read is available, the Player can still inspect those countries. An absent economy snapshot reports that the current details are unavailable. The inspector also reports the availability of related records and shows the News action only when the existing capability supports it. [World controller](../../../../../player-terminal/src/features/world/world-runtime-flow.js) · [World route](../../../../../player-terminal/src/core/route-renderer.js) · [Country inspector](../../../../../player-terminal/src/components/modal.js).

The installed checks exercised keyboard focus return, preserved scroll and refreshed travel inputs, then used a mouse or touchscreen to open the exact country during a travel outage. The outage case verifies the one-country count and keeps unreturned geography outside the interactive controls. The focused viewport cases checked bounded pan and zoom, route shell replacement, session retirement, drag without false activation and static geography. The Dashboard checks exercised its existing country and Arrival paths. The matrix used Chromium and WebKit at 320×568 and 1024×540. [Installed World tests](../../../../../player-terminal/tests/browser/world-country-map.spec.mjs) · [Viewport tests](../../../../../player-terminal/tests/browser/player-country-map-viewport.spec.mjs).

The mixed installed run passed all 12 travel-closure cases and all four focus-return cases. One WebKit mobile outage case stopped before sending input when its marker was replaced during measurement. Test-only follow-up `0cd0e15d0e67331279e460858e9abdae00f68790` waits for the real element at the browser hit point. The follow-up passed all four outage profiles. The compact inspector, map return and WebKit outage captures were reviewed.

The repository and complete Player suites passed. The repository suite explicitly skipped deterministic release archive comparison because GNU tar was unavailable and the opt-in PostgreSQL mixed-reservations case. This frontend tranche used the unchanged 495-version World backend already verified locally. [World database evidence](expired-travel-quote.md#full-local-schema).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Shared map source blob | `448d659af892b0b2c2a9f63bd121c9624266fac0` |
| Viewport source blob | `7b2b9c0f98f270919acbf3be6d681a42fa2b5350` |
| Map stylesheet blob | `c8ac932588e47860d68fbbdf04ca36dc70073793` |
| World readiness source blob | `d691577e2969a8bd7ab6c7bc808d2b5b0d806773` |
| Travel draft source blob | `3b4bb8d5fc6f43a22370ecea75b1a1c2820f1b17` |
| Snapshot and focus cases, 32 source tests before final readiness guard | `83f5a50cf099aa71f11a42af87ed28dafb26c606dac58476ab94659a18c09002` |
| Viewport and existing Dashboard, 16 installed cases | `3999f90c9c90a5705c91a63315410c7ab005bdefca6fa181f820fcef5e365751` |
| Viewport and Dashboard captures | `6dfdce947c48e085e0f5e409c7df1d6419c9bb0fc95fd274462ff0cfc4719d95` |
| Canonical shared-map ownership audits | `4fccb4994ccf66c67626fc01edb02ea3bf8bef324d12323860bbb56ccfe32cae` |
| Mixed World browser run, 19 passed and one fixture timing failure | `4e4d74e979554366bc5b2de8251cd7a07de50e61f81419cd6580445f6a1889ed` |
| Final installed outage cases, 4 passed | `682a1c7d5fe74f9dff13898c7f2f1292e96b700fb65c54079505daadd1280f73` |
| Final installed World browser test blob | `ce5a4f109e3f59183e4a9a911e04199c491b7e0b` |
| Final compact WebKit outage capture | `be2dee0da2c60cb411fbacc99edd66a7c08d049cd1c19451ba0890c9d75956e3` |
| Complete Player suite | `455d47e11e75b83fca27119d8434a3f5d27ab5e254d89d5b694db0279496f1d1` |
| Repository suite | `c36238e4586a0b1f00b1139582c0b13b5209882993ef9fb183889c906b6f4d56` |

The next local World check covers a failed refresh after a successful live read, including the age and availability of retained conditions and the independent original receipt. The protected classroom journey and existing travel progression draft #1130 remain open. [Existing travel receipt](durable-travel-receipt.md) · [Expired quote verification](expired-travel-quote.md).

The follow-up qualifies the retained check time, original quote and independent receipt after a failed World refresh. [Retained World conditions](retained-world-conditions.md).
