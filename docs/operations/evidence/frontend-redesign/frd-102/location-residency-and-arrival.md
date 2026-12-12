# FRD-102 Location, residency and arrival in Player World

Combined application `cfb7bc83db73ade5b3699a00003e4ce80be63f8b` (tree `24f88ebc92ccfad0fbeb38f61bc1d9f132167a47`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The earlier renderer displayed **Locations 0** for a missing World snapshot and suggested that every missing residency record would appear after onboarding. An old arrival time could appear beside available travel.

World distinguishes empty from unavailable geography and renders known location availability using the existing scoped location read. The country map remains available through missing geography. Current residency uses the matching country name where available, settlement currency and exact recorded update time. A confirmed missing row, unavailable residency and missing eligibility are distinct. A request requires an existing eligible destination and keeps the original server revision for review. [World renderer](../../../../../player-terminal/src/pages/world-page.js) · [World service](../../../../../backend/src/domains/world/services/playerWorldRuntimeService.ts).

The expected-arrival time is shown for a current in-transit state and retains the original instant in the time attribute. A completed trip stays available in its independent receipt with the original fare and departure and arrival times through a later unavailable World read. The retained receipt does not open a second arrival action. [Existing receipt authority](durable-travel-receipt.md) · [Mounted location and residency journey](../../../../../player-terminal/tests/browser/world-location-residency.spec.mjs).

The protected paid travel and expiry journeys remain open. The mounted cases use synthetic scoped read responses. The sources continue to use the existing geography, residency and trip receipt owners, with no new service calls.

The final installed matrix passed 12 cases across Chromium and WebKit at 320×568 and 1024×540. Eight cover location, residency and retained arrival receipts. Four rerun the exact-route terms and quote closure regression. The captures show the original fare and UTC times, an accessible request state and a layout without horizontal overflow. Location-level update times are unavailable in the location feed. Receipt location labels use the existing public reference fallback when the geography read is unavailable.

| Evidence | Exact source or SHA-256 |
| --- | --- |
| World renderer blob | `e20572af26e6e0c71cad7b66e6414066770d3c89` |
| World stylesheet blob | `b1a667f1f3f21792e3b388ff1130179e11da288e` |
| Installed spec blob | `80337b1a37094e2777478a8139b4e5045499bb93` |
| 12 installed cases | `cafdca6be22748983c20ee566861eeadfa64b084e99090ca4167d3bad1014b13` |
| 28-image capture manifest | `5a287853fcc3880b09fb3cb1e4ce9d894cd196f171b77af8f352092a3844f188` |
| 36 World tests and the focused source gates | `4e5f11431041a23e1f382d1bb7f685f814039151c64de6b79557c29d173676bb` |
| Complete Player verification on pinned Node | `fe3df4fc6de9e5a9182196ca5a26a7afa0357aebd27ec64a401d22d16b5202c3` |
