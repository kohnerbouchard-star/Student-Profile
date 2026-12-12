# FRD-024 and FRD-204 Admin Market Monitor observations

The existing Staff Market instrument drawer now offers **Inspect a price observation**. The keyboard-accessible picker uses the same recorded history as the chart and can follow **Latest observation** or keep an individual observation selected. It shows the recorded UTC time and exact price for a tick. An archived interval shows its actual open, high, low and close in the reported currency. The chart's lowest and highest plotted prices are labelled separately from a selected archive's OHLC values. [Market chart](../../../../../admin/v2/src/routes/market/MarketChart.js) · [Observation picker](../../../../../admin/v2/src/routes/market/MarketObservations.js) · [Existing Market precision transport](../frd-016/market-values.md).

The graph places dated observations on their elapsed time axis and breaks the line on a gap. A lone observation appears as a point. A failed history refresh leaves the previously loaded data and an explicit retry. The selected observation and keyboard focus survive eligible same-asset refreshes and retained directory repaint. The drawer only restores for the same authorized resource. Changing the selected asset or class retires stale results. Any previously selected point that leaves the loaded history gets a clear status. This inspection uses the existing scoped read, and no trade or economics command is part of the drawer. [Market controller](../../../../../admin/v2/src/routes/market/MarketController.js) · [Instrument route](../../../../../admin/v2/src/routes/market/MarketRoute.js).

## Exact local verification

The Admin Market owner was finalized at `751bea78bd90bd417e2e5d2bb24267fd4615e292`. The combined application is `c0304eb6439eaf4e41782c0421e1760206353821`, tree `7389f738ee43a83b18cb546e6a8965f3d4fa5948`.

- All 37 of Chromium’s installed checks passed, with 20 captures including 320 × 568 and 1024 × 540, and a held same-symbol request could not repaint after a class switch. The source suite passed 45 cases. Chromium at actual 200% had a 512 × 306 CSS viewport with DPR 2, a visible 44-pixel picker, no horizontal overflow and retained selection and keyboard focus.
- The connected native PostgreSQL and PostgREST scope used real Staff directory, profile, financial and chart reads. Both Chromium 320 × 568 and WebKit 1024 × 540 passed. The exact archive returned 00:00–00:05 UTC, NRC 99,999,999,999,999.9998 close and NRC 99,999,999,999,999.9999 high. A hot observation preserved `00:05:10.123456 UTC` and NRC 0.0001. Both engines kept the actual time gap, returned focus to the instrument row and made no market writes. Wrong class and foreign asset controls held. The same source verified the synthetic zero in the installed fixture, and the current native stock tick and candle constraints rejected zero.
- The separate installed WebKit fixture reached all functional and layout assertions, including the 44-pixel control. Two cases failed the clean-console check because of existing report-only CSP diagnostics from the shared fixture. The same diagnostics reproduced in the untouched Market landing. The connected native WebKit case passed separately. No diagnostic was suppressed in the repository.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-admin-observations/source-git-blobs.txt` | `b999d7c38bc2cea772c11522013e671ebe302c14736bde72f20e91ad0b23156e` |
| `frd024-admin-observations/chromium-final/admin-v2-market-browser-results.json` | `c74972b0a8c968ffbd513cd1b71061a6acf8b622730b4e06f4a845108f5097f4` |
| `frd024-admin-observations/chromium-exact-full/admin-v2-market-browser-results.json` | `5eced87a6f467a9c198dadb5c16ac107d90ee1b2cd89d733881a2b689fba7e5b` |
| `frd024-admin-observations/webkit-final/admin-v2-market-browser-results.json` | `3ff0a4cdcec21e35aeb82302d1a22e9fc1d79b3494ca33b157a26af7b3b57b1d` |
| `frd024-admin-observations/webkit-baseline/admin-v2-market-browser-results.json` | `644a8ac74e0a0d3becc35a955657e5fd52a339b4a2740023e898b37f5f68a204` |
| `frd024-admin-observations/native-chromium-200.json` | `9b8114e4065c5bda1db4b4fbc016b58e03ca8f7eca72571aed84488456efaaa3` |
| `frd024-admin-observations/native-chromium-200-picker.png` | `978a9c1ac197dc2dbb946759b6835079f3ff394613447b4f4aca714edcd1d254` |
| `frd024-admin-market-native/run.4nLp2q/browser-proof.json` | `1e5fef4782f02ae7e567851e21bb6c03c5d870608870fa918afdfc24426da4a8` |
| `frd024-admin-market-native/run.4nLp2q/screenshots.sha256` | `e43ce8b24a502ac02b694d9c60b7e13c59244b9baa2dfe74587a79f116e4b90b` |

The route’s final refresh qualification and protected Staff gates remain open. The local connected fixture bootstrapped a synthetic Staff identity and removed its disposable database and listeners after the run.
