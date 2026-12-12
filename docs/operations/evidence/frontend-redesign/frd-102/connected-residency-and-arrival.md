# FRD-102 Residency and arrival through the local World service

Application change `14b6af467b967b023f70c9451de3a970c16bb370` (tree `7aff41be7fcf6e04a4545f268bda729cdabadadf`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The backend source tree is `fd5423ecc41528fcfc05d1f4ddf262ed9c55ea1a`. The Edge roots and migrations remain at `d884a4b9dfa4da8eb863391ea7aa81b1f28f4fda` and `ab1274062d8d050864a3358261865308f41e446c`.

On the previous application, an early arrival attempt came back as `409 world_travel_unavailable`, with the internal database error in its message. Player showed a generic conflict notice telling the class participant to refresh. The actual completion function had refused the attempt because the recorded time had yet to pass.

The repository now recognizes that exact response from the existing completion function and returns `409 world_travel_arrival_not_due` as a definite rejection. World says **This trip is still in progress. Try again at or after the expected arrival time.** The notice stays with the World workflow. A separate state conflict still uses the global recovery behavior. The existing database command checks the recorded arrival time and owns completion. [Completion repository](../../../../../backend/src/domains/world/infrastructure/supabasePlayerWorldRuntimeRepository.ts) · [HTTP mapping](../../../../../backend/src/domains/world/api/playerWorldRuntimeHttpHandler.ts) · [World feedback](../../../../../player-terminal/src/features/world/world-runtime-flow.js) · [Recovery instrumentation](../../../../../player-terminal/src/recovery/player-operation-instrumentation.js).

The installed Player browser used its normal route, forms and same-tab receipt journal. A disposable loopback bridge supplied synthetic browser bootstrap and session routing to the existing Player Country and World runtime handlers. The handlers checked persisted Player sessions and used PostgreSQL 17.6 and PostgREST 14.14. The fixture includes production SQL for the exercised paths. Protected browser sign-in, gateway rate-limiting infrastructure and staging remain separate.

The country drawer used the exact selected Northreach snapshot, preserved recorded zeroes, retained the original effective instant and returned keyboard focus to the map at its existing zoom. The Player submitted the selected residency request at revision zero. The result advanced to one pending request with the same current country and settlement currency. Travel used the real quote and departure. The fixture discarded the committed departure response. A same-tab reload and the receipt action recovered the exact original trip, with one HWC 0.20 debit across two balanced ledger entries. The first completion request hit the actual pre-arrival rule and left the trip in progress. The second was sent after the recorded instant and confirmed the original trip at its new location. The pending residency stayed independent. A later simulated World read outage retained the exact completed receipt and suppressed a second arrival action. The same-class and other-class Players received empty receipt reads. The revoked session was denied, and the other class received its own economic snapshot and residency state.

This qualifies the combined local journey. The protected complete path and hosted paired reference remain open. [Prior location, residency and arrival states](location-residency-and-arrival.md) · [Exact quote expiry](expired-travel-quote.md) · [Protected preflight](../../../staging-readiness-preflight.md#required-capture-order).

## Exact evidence

The local proof is under `work/frd102-world-mounted-native/run.76SF3J`. The final runtime manifest matched before and after the run. Visual review at 320×568 confirmed the arrival guidance and original receipt text. Deno checked 28 Edge roots and the complete backend smoke passed, including the new API state-conflict case. The 50 focused write-repository tests and Player recovery verification passed.

| Evidence | SHA-256 |
| --- | --- |
| Baseline early-arrival result | `3fda078d1d8533b6857b544d96e2b2fe27e49fa32f3acbea79066fe249875fef` |
| Actual mounted Chromium journey and database assertions | `c3767ae8b3e0e91a6da4cd2111ead5cc258e45d2984c24838947d952899a8b0e` |
| Exact runtime and migration blob manifest | `abddb9e6d50a276fbda026204bd4a3ed47d5f49fcbd013dd76876c798e5f5441` |
| Exact fixture source manifest | `33d3cafb30f724104593e8f2a949faa683d98a7b1374cd25948f843959ef33ba` |
| Early-arrival guidance at 320×568 | `41c6a85ef9fc58b8e3bbc792ae26b95edca9c12e31fe4a84c4c837120be8e50b` |
| Completed receipt at 320×568 | `a681d4e4957f449f64762a94e368e7f4b193f845a9a36184e1013c558ff8b854` |
| Native database shutdown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `5d3a8040fac8c034c7320c0c38f547706dce84e76f6c9fc2c19ba6a8af130237` |
| World repository write regressions | `2fe9843a52d35fa896489ff03219911becaad72dd0c666526a89014f699ce05b` |
| Player recovery verification | `5f29893eed776bb77afa3ed31e3cd2f028c1b697ebb69e0d68a557e299991511` |
