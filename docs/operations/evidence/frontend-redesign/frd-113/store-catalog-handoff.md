# FRD-017 and FRD-113 Inventory to Store handoff

## Source and scope

Application `4fd32c64ade9f94eca2d1253df6a0ad9b041b4a7` (tree `5b6ba7166f19754863f97f55458844baf7b9a45a`).

The existing [Store capability](../../../../../backend/src/domains/players/contracts/playerGameplayCapabilityEndpoints.ts#L120) admits the signed-in Player to `GET /players/me/store/items`. The Inventory inspector uses that read to find the exact public Store key recorded on the holding. A grouped Store product must also match the holding’s canonical item key. The [Store read model](../../../../../player-terminal/src/api/store-inventory-read-model.js) identifies aliases duplicated within either input list before the catalogue combines seeded rows and seller groups. A seeded row and its corresponding seller group can share the same public alias. No name or alternate Store alias selects a match.

The [Inventory relationship owner](../../../../../player-terminal/src/features/inventory/inventory-relationships.js) opens the exact read-only Store card only after the current route publishes fresh Store and Inventory reads and the exact holding still matches. The card preserves the existing description and any returned seller terms. A legacy exact listing can show its description with seller availability unconfirmed. If either collection reaches the configured 1,000-row cap or the response omits groups, a missing match remains unconfirmed. Back restores the exact Inventory item, category, scroll and focus. The contextual page retains focus through an independent Store refresh. Browse Store opens the normal catalog controls. Existing review, quote and settlement owners retain their responsibilities.

The [route lifecycle](../../../../../player-terminal/src/core/player-terminal-lifecycle.js) owns the forced navigation read. The [invalidation controller](../../../../../player-terminal/src/realtime/player-invalidation-controller.js) lets that read complete without invalidating it on the same hash change. Independent invalidation still advances the generation. The visible route avoids duplicate ambient reads while the forced read is current. The [Student Profile adapter](../../../../../player-terminal/src/integrations/student-profile-api-call.js) retires older or aborted Store reads before they can publish. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Connected local read evidence

Backend source `fb84536c8bb4c017487f46e3025b7fbde5e8d072`. Fourteen cases used the actual Inventory and Store handlers, default active-session resolver, [current Store seller SQL](../../../../../backend/supabase/migrations/20260831103001_business_player_store_fx_final_v2.sql#L1298) and scoped schema extracts with PostgreSQL 17.6, PostgREST 14.14 and Supabase JS 2.108.2. Two classes shared a canonical item key while carrying different exact Store aliases. The owned alias resolved to its exact seeded row and group, including seeded and Business sellers. The other class reused the same alias for a different item and retained its own Inventory identity. An alternate alias and a legacy bare row could not acquire the returned group’s seller terms. A hidden and a disabled listing disappeared from both Store inputs despite active stocked offers. With PostgREST serving the configured 1,000 rows, an additional active listing fell outside the returned directory.

The test also covered renewed, expired, revoked and unknown sessions, rejected client scope selection, and direct anonymous and authenticated read denials. There were 55 REST GETs and four default SDK POST transports to the existing read-only `STABLE` catalog RPC. Database and source fingerprints matched before and after the read fixture, and the database was removed. No transaction was written during the connected check.

| Connected evidence | SHA-256 |
| --- | --- |
| Scoped handler result | `7c9e9930f1c4142a933c5804701c804dde4136bf95fd89f19c876ea7c9ade53a` |
| Final native transcript | `ce360530046fa120fc832c6a681cc8b55fc3fcbd4a3ca9994d5d41bdca6e3fff` |
| Exact native source manifest | `2dd00892a260f26d8085792b3cb9ed516a9d686f4e8c9e4f418cb8b1ce27c97f` |
| Final matching database fingerprint | `a52b252bc9eee134924281a62d2398f8b41b688cee161ed36dd5968248616699` |

## Mounted Player verification

The [installed Inventory fixture](../../../../../player-terminal/tests/browser/player-inventory-redemption.spec.mjs) covered Chromium and WebKit at 320×568 and 1024×540. All 16 Store handoff cases passed across the broad and isolated receipts. The 52-case Inventory suite passed 50 cases in the broad run. The compact Chromium opener-focus case and the existing desktop WebKit interrupted-redemption case passed on the same source in isolation. The normal funded Store fixture also passed eight cases across the four profiles.

The handoff uses two GETs across discovery and a held revalidation, pauses on the route loading state and never requests a quote or purchase. The fixture rejects a removed listing, a rebound holding and ambiguous evidence. It distinguishes partial responses from unavailable reads. Back and Browse retain focus through two independent current Store updates. Card activation, return and close retained the original offset at 1267 px on both desktop profiles, 3206 px on compact Chromium and 3205 px on compact WebKit.

| Mounted evidence | SHA-256 |
| --- | --- |
| Exact browser fixture | `f1388a19d6eedf8f8541cd7d873b9d8b790294f3798147bdf09523f0188d6459` |
| Broad browser receipt | `be372368e5ba32f1f9ed32114763a6a26321b931bddba847cf52ea6c71821441` |
| Broad structured results | `f91ea1a69329023b9752d6b27801d7e4f999952e4a099069ea2d8d4c6aee8b1e` |
| Isolated compact receipt | `0054d226340efc92245c3dc6039448c322517d1662873e976a5b082760aa1234` |
| Isolated WebKit redemption replay | `ed99bb5ba8b0498518f6bd8aff35123dd3290e7457f8e9c67a7bbd50db56f6a2` |
| Visual capture manifest | `ff9af673404d894688b9140ba033f1024ca59e1eb280fdc07087f76a588c40b1` |
| Chromium 320×568 exact Store card | `1c15a934ab8a9d8d12c62ac3b96129ecf182ff7c4e62b80d1dd1e557dfac8af7` |
| WebKit 1024×540 exact Store card | `0605ffcb386f519cb648c4245ccdf4a3277dd3f8028bdbd627a8d0935db1e494` |
| WebKit 320×568 partial catalog | `e37a866f690327bd19334499829b8bde4899667ea8ebe6126d272822b1929584` |

## Combined source checks

The repository suite, full Player verification, Admin v2 tests, backend typecheck and backend smoke passed. The root suite retained its two conditional skips for GNU tar release archiving and the dedicated PostgreSQL Marketplace fixture. All 38 Player [lifecycle tests](../../../../../player-terminal/tests/app-lifecycle-characterization.mjs) passed. The new lifecycle case supersedes two forced reads in succession, keeps the previous catalog offscreen and verifies the explicit retry via the normal GET. The migration tree stays at `82bb2b7f4d5689c1580f1ebb7f4689edb5e63ce2`, with 489 unique versions. The Docker Engine server-version preflight still refused connections, leaving the full replay, SQL lint and Docker-based Portfolio HTTP checks open.

| Local gate | SHA-256 |
| --- | --- |
| Repository suite | `d290669bacc6fe1ca6e762792e84f32fafa70012b1d97c9e0060b225fcfcea63` |
| Full Player verification | `dd80d291aae079164128a5f27c94faead2c1c8800c3aca097742d252f8f694b6` |
| Admin v2 suite | `e065bd0c279fc4bebc846c1ba91059c95e485c48895961784ca350e42d29d209` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `2c33410d07a473ea4eb292f603cef69a3aae163d751401d76217eade049014f9` |
| 38-case lifecycle suite | `e6bfc0128a1fdb5a4c2f19e0aae0b1014ac90154e4d62fd74ee2fab67e91eb60` |

## Next scoped work

Inventory’s active Contracts link requires the Contracts owner to project a typed reference from the stored same-class item identity. Historical acquisition requires the exact recorded issuance reference. The Store directory handoff advances browsing while broader acquisition coverage, the paid Crafting chain, and protected classroom qualification remain open.
