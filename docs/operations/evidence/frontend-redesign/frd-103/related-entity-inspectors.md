# FRD-017 and FRD-103 Player News related entity inspectors

## Existing authority and Player behavior

Application `336c873623ee402e89b0c1bbbae64e192ae8321d` (tree `cbdee57e995803a6e31d98ac69914b2e0cfe1e7f`) includes the Admin availability commit `152334ff377320eac91d96dd33ddd075ea8cc629`. The backend tree `4601346479b4b6417ae6866b0337426022c0aa51` matches the previously qualified application. The final News reference and detail projection blobs are `d51ad7fe0dedebc202f3341e4b357da50f5b8f09` and `703ba45593f97b8ab97e52a39534c97525788805`.

The [Player Country capability](../../../../../backend/src/domains/players/contracts/playerGameplayCapabilityEndpoints.ts) already supplies `GET /players/me/world/countries/:countryCode`. The same manifest advertises `marketAsset` for `GET /players/me/stocks/assets/:ticker`. The existing Country and Stocks owners keep their session-derived class, public selectors and eligible snapshot rules. This tranche adds no backend routes, table changes or migrations.

The [News reference contract](../../../../../player-terminal/src/features/news/news-entity-reference.js) checks the active article’s declared ASCII country code or ticker and the current capability manifest. Known links retain their existing behavior. An authorized reference outside the loaded lists opens an exact contextual detail. The [News workspace](../../../../../player-terminal/src/features/news/news-workspace.js) checks the returned identity and retires an earlier read when its article, route, session or capability changes. Country uses the existing inspector with currently supplied metrics, its effective timestamp and an explicitly labeled exchange rate index. Market uses the existing modal lifecycle and [bounded asset detail](../../../../../player-terminal/src/features/news/news-entity-detail.js) for the exact listing and up to eight stored observations. Supplemental reads leave the loaded Market directory and the News feed intact.

Desktop uses a side panel and compact viewports use a bottom drawer. Pending, temporarily unavailable and confirmed missing results have distinct local feedback. Retry uses the same exact selected reference. Close and Escape return focus to the article link and retain the selected article and feed position. Analysis and recorded prices retain separate labels.

## Connected local verification

PostgreSQL 17.6, PostgREST 14.14 and the pinned Supabase SDK 2.108.2 exercised the existing protected handlers and stored Player session resolver with synthetic classes. One class’s `ZZEND` was directory position 52. Its exact read returned Northreach Deep Storage with a current price of `NRC 0.0002`. The same ticker in a different class returned Xalvoria Power Archive and `XAL 76.4321`. Inactive, missing and foreign-only ticker references returned 404. Country detail selected the latest eligible class snapshot, excluded future and other-class snapshots and determined the correct Player country. Revoked, expired, unknown and absent sessions were denied. Raw identifiers and conflicting scope claims were rejected.

The production Player adapter sent the same GET used by the browser, `/players/me/stocks/assets/ZZEND?historyLimit=8`. Its response passed the real News projection and modal formatter and retained eight observed prices across ticks 35–42, including exact sub-cent values. The two sign-ins read the appropriate class profile. The second class retained its one recorded observation. Wrong ticker and page-limit replies were rejected. Across 134 recorded data operations the fixture issued reads and retained the same data fingerprint.

| Local connected evidence | SHA-256 |
| --- | --- |
| Actual protected World and Stocks handlers and persisted sessions | `ae9759c9010e003f73a399f2eec22683f2e00366df887b703687a47d6af345f9` |
| Existing schema and routine extract | `20a0426a38b9a3f2e5e35c6ee1d39b94149f265437737ef2f9de5842094d364e` |
| Installed adapter, pinned database reads and detail projection | `f4ad8939101cf013a5e127209e6f9667fa5afda8f4000c8f9a8b814ba8e55c98` |
| Connected adapter and handler source manifest | `a7090f6d5ca01918a31f85e68d3ef9817e55c45dbaaaed52f2ae6a7ab535c4a7` |
| Equal data fingerprint | `9f73a42cadf6212ce2eea0c23000246b2fa35896d64bccc31aa87153b99f42b8` |

The protected Market backend suite passed 74 checks and World passed 34. The native source manifest pins the installed projection before the final Country exchange-rate label and pane layout adjustments. The final UI assertions verify those adjustments separately. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Mounted Player verification

The [installed Player News tests](../../../../../player-terminal/tests/browser/player-news-reading.spec.mjs) passed 16 related entity cases on the final code in Chromium and WebKit at 320×568 and 1024×540. They verified exact out-of-list reads, loading and retry, missing and unauthorized states, retirement on article change, visible Close, preserved reading position, focus return, opaque detail surfaces, and contained metric text. The 1024px Country panel uses three metric columns and the 320px Market drawer keeps the headline and close control readable above its scrollable content. The [source regressions](../../../../../player-terminal/tests/navigation-cold-entry.mjs) cover malformed references, missing metrics, exact amount formatting and Market directory state.

An earlier full 32-case behavior matrix passed before the final layout fixes. A concurrent intermediate run showed one Chromium compact header-focus failure during unrelated feed paging. Three focused reruns on the final source passed.

| Mounted Player evidence | SHA-256 |
| --- | --- |
| Final related entity matrix | `f5f6e1e85d480ae4998ffd28b68fa4a9d5beae430cd519a1e6062f624dc0236f` |
| Earlier full News behavior matrix | `550cc58c72091fa2e076a47fb0aabfdcbca9d31c73f19f18dd9eda80f6b84286` |
| Final Chromium compact paging focus reruns | `067eb8cae3c60b66f29e77189865be3a587a8a1a734b7350c7f7a8215695016c` |
| WebKit Country panel at 1024×540 | `887fdd8bc763ed5125af2a4c1a4d9e53554a8eb9aa54cd7d13849bc8977b9527` |
| WebKit Market drawer at 320×568 | `faba0d470e65eeadbc629068753ddca271bd6c3228a31c68d49002393610dd00` |

## Candidate gates

The repository suite, full Player verification, Admin frontend suite (419 checks), architecture and source-size guards, 489-version migration audit and secret scan passed. The repository suite skipped its deterministic release archive comparison because GNU tar was unavailable and skipped its dedicated PostgreSQL Marketplace fixture. This tranche reused the existing backend source, typecheck and smoke evidence. The Market and World handlers were exercised again through the native proof above.

| Candidate evidence | SHA-256 |
| --- | --- |
| Root suite | `f9118ec92b1c9e1f99970af381024ae5ef799428776f6bb301d8bd13cf33fbf8` |
| Player full verification | `9d0d0d842e164277ed83ba282228ce7ec77913ba17f5c085c0b0942c3af3be0b` |
| Player focused route and lifecycle | `0807a394a519a52c1cae77372426b7aaf693a4ef08909b8b8a6741422f9bef99` |
| Admin frontend | `4f51b46c1f83ffc8dacecfe9f4a76135afdc003a7c23c4508aacfd485fc7716e` |
| Migration audit | `ffb8257d16979623713f8c40e13b55b8cc4e4e6067a3b4b5d4e2c0921fd3dede` |
| Secret scan | `ca96391c18c078285284a8b05c683936a051f0c762f893ed1a7ec0eeecb0da4e` |

## Limits and next work

The native fixture uses extracted production definitions and actual handlers with synthetic state. Protected classroom qualification and the earlier 489-version Docker-backed migration, lint and Portfolio HTTP requirements remain open. The current Docker Engine health check still reports connection refusal. [Prior isolated replay preparation](news-feed-and-dashboard-link.md#candidate-gates-and-limits).

Keep FRD-017 active for other required country, item, company, Player and account contexts. Advance the next representative contextual journeys through the [Player Inventory route](../../../../../player-terminal/src/pages/inventory-page.js), the [Admin Player controller](../../../../../admin/v2/src/routes/players/PlayersController.js) and the [Admin Banking account catalog](../../../../../admin/v2/src/routes/banking/BankingAccountCatalog.js). Qualify selection, supported details and return while retaining the active Inventory filter or Staff class and player. Separate FRD-033 proof is still needed to link any price calculation to a committed Market tick.

The Player item and Admin account follow-ups now have separate mounted receipts. [Player Inventory inspection](../frd-113/item-inspection.md) · [Admin Banking inspection](../frd-017/admin-banking-account-inspection.md).
