# FRD-024 Player Market observation access

Application `a03ce2b306090a21d67d99620c69c7953a170434`, tree `42d724c96ef2049def7c714d32bf47a2a82428bd`. The Player renderer and scoped selected-asset history owner remain the source for both the chart and its data. [History owner](../../../../../player-terminal/src/features/market/market-history-flow.js) · [Observation controls](../../../../../player-terminal/src/features/market/market-observation-view.js) · [Active Market history](../frd-020/active-market-history.md).

**Recorded observations** opens a labelled data table and native observation picker for the exact selected chart range. The table shows recorded prices and UTC times, marks archived five-minute windows and gaps, and distinguishes a recorded zero from unavailable history. The exact decimal and listing currency come from the same points as the chart. The picker supports keyboard selection and retains focus and the chosen record across eligible chart refreshes and a full Story shell repaint. If the selected record is outside the refreshed range, a status message explains the change and the picker keeps its focus. Closing the disclosure keeps the selected range.

## Exact local verification

- The focused matrix passed 20 cases on Chromium and WebKit across 320 × 568 and 1024 × 540. It covered 44-pixel controls, keyboard focus, real gaps, archived windows, zero, time and price labels, range changes, selective refresh and the Story overlay. The broader Player Market and Story matrix passed 116 cases. The Player verification suite passed against the same application source.
- Actual 200% Chromium zoom changed the CSS viewport from 1024 × 613 to 512 × 306 in the same 1024 × 700 window. The device pixel ratio changed from 1 to 2. CSS and pinch scale stayed at 1. The selected 24 records remained available. The archive still showed ECO 99,999,999,999,999.9999 and its exact 04:10–04:15 UTC interval. The table fit its available width, keyboard focus was visible and the checked interaction issued zero write requests.
- The visual review covered phone and short-desktop archive, recorded zero and Story return states plus the actual 200% capture.

Evidence lives alongside the checkout under `work/frd024-player-observations/`.

| Artifact | SHA-256 |
| --- | --- |
| `player-source-blobs.txt`, nine tracked paths verified against the application source | `b9cca236ff1c6cdd5a2b901dec19398e0642faa14cd60972c87a6961d023df2f` |
| `exact-matrix.log` | `314f29a9f651eb41d2d77633b23640496a74d3b50c070d53662d88830c758dee` |
| `broad-final.log` | `28228c72a5fb82b789e9c5d019aba62d46b2bec2d573979106c150f034bfafce` |
| `player-exact-verify.log` | `199e8b151ba9166ec85d2a152371ac5e230743bef8524b76131b0bef4c2e85fb` |
| `captures.sha256`, manifest of 12 reviewed captures | `4fdb714230f65519cc8853aa069600ff4616505f92d075e989e2cfa977384a51` |
| `native-chromium-200.json` | `404832bc7e2d3ecdddb2fb5a3a503347d72e000b9cffbc3dd52c22e0540c867e` |
| `native-chromium-200-observations.png` | `a989881ee66b7696a8e1d999b8a2a81bffbe8dc3c580aca4f075a3a42f5d3c34` |

This is the Player child of the shared chart task. Admin Market observation inspection and matching protected reference evidence remain open. [Paired Player reference](../frd-300/paired-player-local.md).

## Connected Market and Story reference

The same application and migration tree `a44fa18d90a5514ae3d515d8330c38e4243798b2` passed in native loopback Chromium at 320 × 568 and WebKit at 1024 × 540. The mounted table matched every timestamp in the actual scoped 24-row reads before and after the native tick advanced to ECO 8.2502. The previously selected ECO 8.1251 observation at `2026-12-11T00:02:00.123Z` stayed selected through the append and a real Story acknowledgement. The existing sale review retained its original quote, draft and focus and issued zero Market settlement writes. The exact Story decision was recorded once, and the Player reread its original outcome through Chronicle after reload. A foreign Player response stayed empty. Both disposable databases shut down.

| Artifact under `work/frd024-market-native-accessibility/` | SHA-256 |
| --- | --- |
| `run.fWmDq1/browser-proof.json`, Chromium | `db9e98936c6e63463d43a2d08fd05ee00f47c34732f30b78f43f3abf7209e747` |
| `run.MvCRnI/browser-proof.json`, WebKit | `40bbd9b799e593611ea5219720fbd4447b8f945b4fd9152df46c214dfc3c16e9` |
| `two-engines.log` | `c1b950dff4f10d9334845a7f2421c8e8eff68aa339000c7643c619b6138f2e60` |
| Reviewed post-Story table capture, Chromium | `0d73c4d49f0a36f20036e92f2641ef0ae9163fb2cb53705e600706b0604f653d` |
| Reviewed post-Story table capture, WebKit | `ac276846dd6e062e161292760b531da2411da0ebb3e3236ccfae448784daade6` |
