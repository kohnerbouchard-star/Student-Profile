# FRD-102 resolve an expired travel quote

## Existing checkout authority

Assembled Player and Admin source `60059f42777a4f513a3aa6708b19b68d1498d638` (tree `2d7fd8e603041bd6867062b0a58cf109c54fa738`). Follow-up `9c532cb22636a3112ea742896bc0315c9c565d4f` fits the compact Destination placeholder and refreshes the exact reviewed source pins. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. Backend `1b136f96cecb5a5b761267f0202bd77e6d661dda`, migration tree `cdab8357ba6e43f165c0d21eb8908b4a7c8394e5`. The new forward migration makes the original quote's terminal status authoritative. It locks the active Player and exact same-class quote in the existing departure order, then checks the database clock. When checkout wins, the same original recorded trip is recovered. When expiry wins, the command commits `expired` for the existing quote and a later checkout cannot post a fare. Before expiry, an unknown or inconsistent outcome stays unresolved. Recovery uses the original quote and existing checkout and journal owners. [Database authority](../../../../../backend/supabase/migrations/20261212085853_close_expired_player_travel_quote_v1.sql) · [Original checkout](../../../../../backend/supabase/migrations/20260727102000_fix_player_travel_checking_account_v1.sql) · [Existing read-only receipt](durable-travel-receipt.md).

The auth-guarded `POST /players/me/travel/quotes/:quoteId/close-expired` accepts the original public quote reference and an empty body. Both Player dispatchers use the reviewed write limit and pass the authenticated Player context. The quote makes the operation idempotent. The existing receipt GET stays read-only. The closure RPC accepts only the service role and class-scoped inputs. The durable outcome is on the original quote, and a paid departure still records its original journal transaction. The new quote-link index supports checking all linked journeys without scanning them, with a five-second migration lock timeout and a 120-second statement timeout. [HTTP contract](../../../../../backend/src/domains/world/api/playerWorldRuntimeHttpHandler.ts) · [Scoped repository](../../../../../backend/src/domains/world/infrastructure/playerWorldTravelQuoteClose.ts).

## Local authoritative evidence

Native PostgreSQL 17.6, PostgREST 14.14 and the frozen Supabase SDK 2.108.2 exercised the original checkout and the new closure with two actual transaction lock orders. If checkout won, the result contained the same original paid completed trip, one HWC 0.20 debit and one balancing line in the same transaction. Replay preserved the posting. If expiry won, both the replayed close and delayed original checkout preserved terminal expiry and zero new fare or journey writes. A quote that expired while the close waited on the Player lock was evaluated using the later database time. Foreign, inconsistent and pre-expiry evidence stayed unresolved. Public database roles were denied and fixture cleanup passed.

The same native run exercised the installed World Edge handler with actual hashed stored sessions. All 12 local cases passed across exact GET/POST, signed-in class and Player scope, original paid journey recovery, terminal expiry and replay, and missing, revoked or expired sessions. A separate controlled web-session edge fixture denied missing and invalid CSRF before forwarding, then forwarded the exact POST once with the secure Player session token. A simulated retired upstream worker produced one POST attempt and a private response. [Web-session proxy](../../../../../backend/supabase/functions/player-web-session-api/playerSessionActions.ts).

| Evidence | SHA-256 |
| --- | --- |
| Native two-order SQL results | `31c24a108427a192497c3ca909546cee844f1c104552129a3272cc612814fe01` |
| Native connected HTTP results | `57fed5e29dbf662c2f50b1974ad1d253255b254c26ce61e6ba3f69e49692286f` |
| Native connected source manifest | `e06b5f1e46bb84703b3da333914f9aae28f2338817d2777fed3fc3c78d8a946e` |
| Native connected fixture manifest | `d246b0863b30ecf605ff180fba15ec3dea418d0dfc9942df7f7869d1dae46fdc` |
| Native connected run and cleanup | `7d8e463dc9fdacad213c953342b399481ce9fbe7aaee059f4a8d6e9ed2d00351` |
| Web-session write fixture source | `4b3df3775d0c984f71a5e7f6743089c9844c44ca917adf2bbf479bb8d7c70a23` |
| Web-session write fixture result | `5614814594b5454c1289e1dd1cd3a180c1aca91014870ec2bbad31c8dcd73e5b` |
| Focused World tests | `9b736b499490e2998b3e7879311f0ac8cd6bf51bc687b3ebf1df67210b3f4f30` |
| Focused capabilities | `56786983e6cd511a735ff4925206d637b6887f58c5bdc48c82a4880cd9612167` |
| Focused Player security | `fe084bd591f02bff6cf8100b207e536a4b1bd66df55cd8362954a2f8bc3ea773` |

## Full local schema

Docker Engine 29.5.3 and pinned Supabase CLI 2.109.1 applied all 495 versions from the exact backend migration tree in order. The expected and applied version lists matched. The existing connected Portfolio HTTP probe passed in the migrated gateway. The baseline standard CLI lint still reports the existing funding procedure's temporary-relation context error. The pinned #1128 contextual check passed for 556 functions with both negative controls and zero qualifying errors. Two independent resets also repeated all 495 versions and matched the exported schema and runtime catalog. Cleanup found no residual resources. [Earlier replay and lint ownership](../frd-016/portfolio-values.md#clean-494-version-docker-replay-and-connected-portfolio).

| Evidence | SHA-256 |
| --- | --- |
| Exact expected and applied migration lists | `03b8f38943cbcdba16f7465d79737f22aafb672ce5d0318ea1c2fcb6cfb99a4e` |
| Version diff and residual resources, both empty | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| Standard schema lint | `56da70a571252f96b70c72e630ea3ec2c9a21144f47009335843002676b1e517` |
| Pinned contextual schema lint | `a27eba9758f80a6df869744b2dd3b17361995fcf9c460f98b32ad4af8ff5feb1` |
| Connected Portfolio HTTP | `7be76dee25eca2c0df6f7e5479605c3c49433f115936ecc8a4636f97b662190b` |
| Two-reset schema comparison | `fefd8eb253c0387e91439780a8aa794e0087ce9f245d5c0bc1c7dd267074867d` |
| Two-reset runtime catalog comparison | `f7d609e93a49a77bada7530170c2780f5f6b618dac84971156192e7fb86a0ebf` |
| Static migration audit | `8ac31fb96dc97a40946fc45e5fe7dcd9d2efaeffa7f26d4680a105060f676cfd` |

## Player World recovery

After an uncertain departure, **Check your trip** continues to read the original receipt. **Close quote if expired** runs only after an explicit action. A missing or malformed close response preserves the exact same-tab quote and the recovery controls. A recognized terminal expiry releases the quote so the Player can request a fresh one. A committed reply requires a fully validated journey for the original public quote and keeps its recorded terms and times before World refresh. Leaving the route retires an in-flight close, and an older capability manifest continues the existing receipt check. [Main World view](../../../../../player-terminal/src/pages/world-page.js) · [Receipt recovery](../../../../../player-terminal/src/features/world/travel-receipt-recovery.js).

The mounted World matrix passed all 24 cases across Chromium and WebKit at 320×568 and 1024×540, including read-only receipt lookup, explicit expiry, retained same-tab identity on reload, malformed or foreign receipt rejection, matching committed trip and independent World refresh, and a retired close across route change. The compact expiry capture identified a clipped Destination placeholder. The final **Choose a stop** wording fits, with the expiry-to-new-quote case passing in both compact engines. The final compact captures were inspected. Backend smoke and all 28 Edge typechecks passed.

| Evidence | SHA-256 |
| --- | --- |
| Player source manifest | `7bde18a908d8e72a4f7aac3e3e3139b6c0acc07f272521d062ae43ab882af231` |
| Player focused checks | `a290fd6a65ddd9a4b80a22e0cf89da9bee74777d0c5157104c8075c0dc734175` |
| Player mounted results | `3fe9555edf75cd1c121b988c9eab6c609fd2fca6192e3952b831b721c7ccbd84` |
| Player mounted capture manifest | `d8d9cbdb49843f55b595b7bcf902fc7a41aa0124cd96806011610b79d88f0a47` |
| Final World view source | `aea1bc6ee17f25c598f4575c00057d4de2846aafa545ec674c25fdba58aec28c` |
| Final compact Chromium and WebKit results | `7a8447f5a3b8d4cb55c274b23e08dab2863745feeaf275cda7feb3dbf2b761eb` |
| Final compact capture manifest | `eb55868d7af7d8a73ac7234bca9bde7ef1f77f9583a28852168af4ccc83230da` |
| Backend smoke | `4dc4dd1102fa31ca0998bc7d2bfafbd878a597686fc02c2570bfc35ca961d82a` |
| All Edge typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Final root suite | `1e2a90a08e9e5ba1c9f375e4dfa2b5affff80eb7ac135bf188bc44f1307ee2bd` |
| Final Player suite | `c30252c48dc0839dae25c585111b28204c02049302e9db7f3e8dd0adc6905d12` |

The final root suite passed after updating the reviewed World dispatch and World test command source evidence. Its two explicit skips were the GNU tar archive comparison and the opt-in mixed-reservation database test.

## Remaining World acceptance

World currently renders location and route details alongside travel and residency. The interactive country map and its existing focus-return test are mounted on Dashboard. Reuse that map and the scoped country inspector on World. Verify that opening and returning retains the named country, reading position and keyboard focus at compact and desktop sizes. Verify that route refresh also keeps the current destination, selected travel modes and open details when the same draft remains available. [World route](../../../../../player-terminal/src/pages/world-page.js) · [Existing Dashboard map](../../../../../player-terminal/src/pages/dashboard-page.js) · [Country focus controller](../../../../../player-terminal/src/accessibility/country-focus-controller.js).

The follow-up locally mounted that map and verified focus, position and draft retention at both sizes and on both browser engines. [Country map and travel draft evidence](country-map-and-travel-draft.md).

The 13 standard provisioned routes use a positive price floor, and the effective route multiplier retains a positive fare. The current route model can represent a zero-base route, but the standard shipped definitions supply none. Checking and the ledger's nonzero posting guard would require a separate departure change if a free route is supported. Live custom rows were outside this source audit. [Provisioned prices](../../../../../scripts/world-staging-provision-lib.mjs) · [Existing Banking authority](../../../../../backend/supabase/migrations/20260826091000_banking_transaction_holds_v1.sql).
