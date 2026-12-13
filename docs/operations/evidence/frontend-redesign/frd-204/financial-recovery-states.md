# FRD-204 Market Monitor financial recovery states

Market Monitor uses class-scoped wording for current, refreshing, unavailable and retained data. Its listing, trade and event labels describe the records Staff use. Existing chart price, currency, scope and request ownership are retained.

Before the correction, a failed financial read displayed both a retryable error and the successful-read empty message. The focused fixture reproduced the two notices from one 503. A matched keyboard probe also found that Retry moved focus out of the open drawer in both Chromium and WebKit. These are distinct from a successful financial read with all values absent.

The [financial panel](../../../../../admin/v2/src/routes/market/MarketInstrumentDetail.js) shows one recoverable failure, preserves any actual financial values already present, and distinguishes missing values from zero. The [Market drawer](../../../../../admin/v2/src/routes/market/MarketRoute.js) keeps keyboard focus on the financial heading through a retry when its original control owned focus. Directory and activity copy remain in the existing [directory](../../../../../admin/v2/src/routes/market/MarketInstrumentDirectory.js) and [activity panels](../../../../../admin/v2/src/routes/market/MarketActivityPanels.js).

The change integrated as `a86da0af5`. The focused test passed Chromium and WebKit at 320 × 568 and 1024 × 540. Genuine `Cash reserves` value `0` remained visible after recovery. The heading stayed focused and visible in the drawer, then Escape returned focus to the original instrument row. The financial read used two scoped GETs. The full Chromium Market suite passed 44 checks, and all 87 focused source tests passed. [Mounted cases](../../../../../scripts/admin-v2-market-browser-smoke.mjs).

| Local receipt | SHA-256 |
| --- | --- |
| Earlier competing-state result | `a4b0a14f7dae5c9c2fc7bf39a75ba8d6742aa62dbc9d239f23f3c076696aec4d` |
| Corrected compact Chromium | `c6cc39340dce440008fc746733ffaae43bc386499288f2701e32eeb1b6cd12ec` |
| Corrected compact WebKit | `f2dba1af4ccb5a66357d0f0d735e0e7c0a554027fedcf35a11f41924d266e1d5` |
| Compact captures and source pins | `93576d310e70be1ef6a19ba567f6dd8632b5ffc4713d15fbcffb53b4e7aec2fc` |
| Complete Chromium suite log | `9ddc5f639884ccf81f5b0f21a4ac022c4e5b2853fdd668c16b4d9fe090ba6744` |

The broader Market Monitor route remains subject to the existing transport dependencies and protected classroom verification.
