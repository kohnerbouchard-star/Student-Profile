# FRD-214 Keep the selected News event scope

Local comparison base `89f5a7b587e02f604981c99b044eff67726f50a8`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

With the All Players in Scope filter selected, a failed event-effects read removed the selected option and rendered records from outside the filter. The timeline now takes its active selection from the existing route controller. It retains the selected option and shows only matching loaded records if a read fails or temporarily omits that scope. Refresh can restore matching records. Selecting All scopes explicitly makes the other records visible again. The filter never broadens the class or publication read. The existing Campaign audience owner remains [draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124). [Timeline](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js).

The mounted baseline reproduced the failure at 320×568 and 1024×540. The corrected Chromium cases retained the explicit filter through an effects 503 and a successful response without a match, then showed the original matching publication on recovery. Keyboard navigation reached the control and retained focus when clearing it. Retry used touch at 320×568 and Enter at 1024×540. Each corrected case performed four effects reads and zero writes. Both captures were inspected. The existing denial smoke performed zero News or Campaign reads before presenting the permission state. [Mounted cases](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs) · [Source cases](../../../../../scripts/admin-v2-news-events-route.test.mjs).

The two focused cases also passed in installed WebKit 26.5. At each width the diagnostics matched the baseline, including two existing report-only policy notices, one stylesheet notice during capture and the deliberate 503. The WebKit runs also performed zero writes.

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Timeline source blob | `12ea56ea19d9f1ef4ed5cfd49e0c31a60e5f5817` |
| Browser fixture blob | `7aef2d4696c6d78cf64736908f363ef9c31a973b` |
| Exact four-path source manifest | `3fda6cf10713a5d1d6c47258e44b79401285f440d54aa26684d9c7c3a4a9f415` |
| Reproduced baseline | `c5a7d33a9518a382548460023329ecdfc8be17c2d0930353c2a3118a1edf1d8b` |
| Focused Admin Node, 72 passed | `cd6745301d37095c78f62da6b1a26a82c50def45208aa2d7af0c3e7fe040f087` |
| Full Admin Node, 442 passed | `894b840e4569f2c0efd15064e6f12273f761eedcec1d5bb8df3d2dacacf6c33b` |
| Full mounted Chromium, 25 passed | `90d5f0c11c83059cbae4de89262f07410c49ea96490bec04d502f2ed5cbdd8dc` |
| Mounted permission denial | `b2e8b5c31adcdb9ff671e5f675e072b0a7fd8476adc3c92491976d0107e3c0f5` |
| 320×568 capture | `64755201bb9155bd691251424cfb56c03a70845164c5ca3e605cb2408d01665b` |
| 1024×540 capture | `e9826aec33d36cd873b69e1dd5879ad8742cd1a03547a57b9736deb9eae1bb1d` |
| Focused WebKit, both widths | `f43c125ed204c96e6b3adbe95277fde7bfcf9eabe952ca677c82f8d4f544ea7e` |
| WebKit baseline diagnostics | `03be0eac45f4e3ea38b0aa08ea95df893008c5feebf439c6269c74ddb2d30a67` |
| WebKit 320×568 capture | `b3b53d1daa40e6aaaf9b0942e5fe834bed10c2d2e1440240f2e3560ae29bc58c` |
| WebKit 1024×540 capture | `b505cd9078e2b55e3841a035cda87302de0bb315c19bbf768c5f303f8d433f7f` |

Protected scheduling, audience execution and actual Player delivery still need their established cross-role checks. [Campaign publication evidence](recorded-campaign-publication.md).
