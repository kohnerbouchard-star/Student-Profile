# FRD-102 Recorded Campaign history in Player World

Player application `de4f19d23106c853a5b0b85ba9c5adf305760967` (tree `e67dca905309f19b2105e83f12e3e5187066ce37`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

The mounted baseline `57a553f6b9f2cd7e6c498008876e11cc039d3c48` displayed **Campaign.Arrival.V1** and a raw offset timestamp. The same record now shows **Opportunity phase**, its stored update number and a readable UTC occurrence time. The exact stored instant, including its original offset and microseconds, stays in the semantic `datetime` value. A valid older recording time is labeled **Recorded** when occurrence time is missing or invalid. Impossible calendar dates and unusable times are never presented as an occurrence. [Campaign history view](../../../../../player-terminal/src/pages/world-page.js) · [UTC formatter](../../../../../player-terminal/src/core/date-time.js).

World retains the existing order of the scoped Campaign response. The server selects up to 50 executions within the selected instance and sequence watermark. The production projection supplies the phase after the execution and its occurrence time. The technical event key, summary definition reference and Staff audit reason supply no authored Player headline. A supplied Player summary is rendered as escaped text. Location targeting still describes listed command locations. It establishes neither current restrictions nor effect application. [Server projection](../../../../../backend/src/domains/campaign/playerContextReadModel.ts) · [Scoped read](../../../../../backend/src/domains/world/infrastructure/supabasePlayerWorldRuntimeRepository.ts#L372).

A valid empty list shows **No campaign updates recorded yet**. An omitted or unusable list shows **Campaign history isn’t available**. A malformed row can no longer prevent World travel and country information from rendering. The neutral Campaign-unavailable wording also covers the actual case where the server has a Campaign but cannot provide scoped Campaign context for this Player. [World context](../../../../../backend/src/domains/world/services/playerWorldRuntimeService.ts#L257).

The installed Chrome and WebKit runs at 320×568 and 1024×540 checked occurrence and recording labels, exact time attributes, repeated refresh, ordering, long text, unknown phases, unavailable and empty history, no horizontal overflow and zero writes. Reviewed compact captures showed both time labels above the bottom navigation. The existing travel preview completed at 320×568, 390×844, 1024×540 and 1440×900. [Installed history scenarios](../../../../../player-terminal/tests/browser/world-campaign-history.spec.mjs) · [Travel preview regression](../../../../../player-terminal/tests/browser/world-reviewed-quote.spec.mjs#L281).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| World renderer blob | `c13363a1280a72c86f5e48180778d73ae15984b2` |
| World stylesheet blob | `df28069398df29b1635d2b3bae4595337d3c0d95` |
| Installed case blob | `ca71e5e05535c4393a68576001bd375b5c9c84fb` |
| Baseline, both Chromium widths | `92f2a7369064200baa32f8df97cf54f2e510c9bfbc8a0c58c36b28d735928748` |
| Final installed World matrix, 8 passed | `14620a43647a42364a86fbbbc462b274012c7eb7fd221b5aacb74105c850bb15` |
| Final 12-image capture manifest | `263823374f48daa738d2a75a96ad14b13d543e3717e613f7dcea02592d0045b1` |
| Centered Chromium phone capture | `c94b8a83dbb3fc0a87bdc07e225726ac4ea933a5b66437726a94f4666c03d771` |
| Centered WebKit phone capture | `65e035e6d68657fc749c5089588271a4f718d9b7b23f44b586425860a6b9a7fb` |
| Focused World suite, 34 passed | `87b01933960a000e861b3d615f6bc89d025672e1fb02fe9b238a8de8e29d0821` |
| Complete Player verification | `bab533ca77416cd57171171ffcba3f8af44e4f03597aad09d284a1ca8e736b43` |
| Existing travel preview | `531ff6663918427900eee3433d8615b041c90aafd54c0a6663271616fccc1650` |

Protected Campaign publication and travel remain open. The existing Chronicle owners retain their scoped effect and delivery records. [Scoped history evidence](../frd-033/chronicle-source-contract.md#player-world-campaign-history-window) · [Retained World conditions](retained-world-conditions.md).
