# FRD-033 and DEP-12 — Story location receipts

11 December 2026, Asia/Seoul. Application source `82cd7897b53c19319eb40371bbd99e2d0aa9e1ea` and tree `c320d4405d88b25baf7eee993208674cca56ff9f` on `feat/econovaria-frontend-redesign-freshness-20261210`. Main is `9ff263893ae5bdd4891c4f4f3539020e35bb2d4a`. FRD-033 remains `IN_PROGRESS`.

## Source and authority

The existing World location RPC records a versioned location snapshot on its World command in the same transaction as the update. The snapshot keeps each exact local revision, persisted label, applied availability and instant. The RPC retains its existing contract, optimistic revision check and replay behavior. Existing command inserts keep access to the original columns. The owner RPC writes snapshots, with direct service-role modification denied. The forward migration adds a nullable column and an index to the existing registered World command table. The existing class-deletion path owns the snapshot with its command. Historic commands without a recorded snapshot yield no location receipt. [World writer](../../../../../backend/supabase/migrations/20261211035949_read_story_location_chronicle_v1.sql#L93) · [Storage and privileges](../../../../../backend/supabase/migrations/20261211035949_read_story_location_chronicle_v1.sql#L3)

The scoped service read matches the exact class and Player delivery to its completed Story resolution. It verifies the indexed location effect and full location set against the frozen plan. The live comparison uses the same location identity and exact revision, availability and timestamp. A newer revision of that location supersedes the record. A missing or replaced row, or a conflicting state at the saved revision, yields an unknown current state. An update to a different location preserves the recorded outcome and its current-state check. [Scoped read](../../../../../backend/supabase/migrations/20261211035949_read_story_location_chronicle_v1.sql#L209) · [Public projection](../../../../../backend/src/domains/world/contracts/storyLocationChronicle.ts#L35) · [Section and cursor](../../../../../backend/supabase/functions/_shared/storyChronicleRead.ts#L38)

Exact migration blob `05b59c14fb3c72b5407e123ce2c9e26c6d243feb`. The new read uses the existing authenticated Story Chronicle handlers, rate-limit policy and Staff permission and roster resolution. Receipt and published location references are the only IDs returned.

## Connected local evidence

An isolated PostgreSQL 17.6 and PostgREST 14.14 fixture applied the pinned SQL and ran the exact World write and Chronicle read. It verified same-command replay, stale-revision rejection, rollback after a partial or duplicate set, a legacy command without a snapshot, a later update to the original location, an unrelated location update, a same-location replacement identity and suppression of malformed snapshots. Service-role legacy column inserts still worked. Direct service-role snapshot insertion and rewriting were rejected. Scoped class deletion removed the target command snapshots while retaining the other class’s World data.

The pinned SDK ran both actual role handler ports. Two independently hashed Player sessions and the Staff roster read got the same four tied-time receipts, with the original closed, shortage and conflict terms preserved after subsequent changes. The fixture verified missing labels, exact six-digit UTC, stable keyset ties, wrong-delivery cursor, same-class nonrecipient and other-class denials. The handlers made nine read-only operations and preserved all tracked data. The isolated graph of 27 edges and 17 tracked relations was identical before and after.

| Receipt | SHA-256 |
| --- | --- |
| SQL assertions | `0dae945567f27625b831368f2a2ab04ccd7fb384b8c9b71f63b47029a8691e8a` |
| Pinned SDK and HTTP role denials | `7425a619045bf150f05694806cb94a23b61dc2232e9d5b85b67fd71290663d73` |
| Connected role handlers | `f7089d638bd792569de3786f21e56b9b7010f831d3c3acbe4f516a41952cbf1d` |
| Equal nine-table state fingerprint | `1f0995806a2138163769d3102168c729fdb36e30f147d99c1099a1ab9de5a06f` |
| Equal scoped graph | `c08f5db2d73b7259e3449348628235a1e00c26091b88c184f5607145f583180d` |
| Application source pins | `5759f974f8ccd86ba7fc2345a18bcc8b010d3c6502109c07b0db859b838a8fe9` |

The reviewed class-deletion catalog from the earlier Docker export independently retained 208 registered tables, the exact 463 foreign-key edges, 207 deletion positions and all three routine definitions and grants. The actual approval, 11 batches and finalizer removed the target’s inline location history and two route receipts and preserved the other class. Adding an unreviewed FK still blocked both deletion routines. The equivalent catalog digest receipt is `a88e701ea9c2833ed9573a2307c16b201a6802916d219f83b3a611ad672f9de6`. The native deletion proof hashes to `a582b735b62436da2dae79ae87ef48d9da56db527d2797bd6aa62531e9936800`. Object-storage completion was simulated in the isolated fixture. [Existing class-deletion qualification](story-route-purge-qualification.md#local-verification)

## Role layouts and wording

The delivery previously listed route effects. The independent **Class location effects** disclosure now names the place and its recorded availability and shows when World applied it. Its live-state line distinguishes a confirmed current effect, a later update and an unavailable current check. Retaining “Recorded availability · Conflict” alongside “Current state unavailable” preserves the history where a replacement location prevents verification.

Staff passed 14 protocol cases and 20 synthetic mounted Chromium groups. At 320×568 and 1024×540, each fixture made nine scoped GETs and zero writes. Cases covered successful empty results, unavailable and stale reads, keyboard retry and paging, long bilingual names with wrapping, retained focus and canceled requests on class, Player and drawer changes. The first source candidate exceeded the Staff drawer’s 500-line limit. The corrected source moves pure receipt presentation into its own module. The drawer now measures 384 lines and all 15 receipt captures matched the pre-extraction bytes. [View](../../../../../admin/v2/src/routes/players/PlayerStoryChroniclePresentation.js#L120) · [Mounted coverage](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L1546)

| Staff browser receipt | SHA-256 |
| --- | --- |
| Mounted results after the split | `4989f12ba71eb4c20b0d7aa285b1e088c39cb90f5370dcdd144206b6cf572a58` |
| Recorded 320×568 | `14f99ff3f8662dc88ae616b94b24112091d1d1f9c2fd7c2a59a5168c946b61f8` |
| History 1024×540 | `33dff76824fcd24c26c1384036629c87211c35145c735af0f7b0aa1a33afc26c` |

Player passed 32 installed synthetic Chromium and WebKit cases at 320×568 and 1024×540, including eight direct location cases. The accepted presentation keeps the recorded availability and exact UTC instant on a retained receipt through a later change. The recorded label wraps and HTML-looking labels remain text. Location reads stay independent of World navigation, acknowledgements and mutations. The cases cover successful empty results, an unavailable page with retry and retained history, delivery-bound pagination, keyboard focus and cancellation when the disclosure or filter changes. [View](../../../../../player-terminal/src/features/chronicle/chronicle-delivery-effects-view.js#L43) · [Mounted coverage](../../../../../player-terminal/tests/browser/player-chronicle.spec.mjs#L923)

| Player browser or source receipt | SHA-256 |
| --- | --- |
| Mounted results | `89f4af53b161f827816c80bd62516585c5b0be26730d5d522e9e594a270d1b56` |
| Full Player verify | `5fe443b4f6d74340580dc28892341c74264704297e1c22c93e9abf29b1647d39` |
| Superseded 320×568 Chromium | `8cbe2daa9349b65144638e1800db6ffaf9b3274fcaa60042db24e77b5f0bf20f` |
| Current state unavailable 320×568 WebKit | `57305fc96da3c794833c5ad81780500fb4a4ea63d357ee3c97ed6574facb2cd4` |
| Current 1024×540 Chromium | `9ebd04d16ac96f114b351fee2a9839ae85b6f4646d2d9be6ff336dbef5c4c549` |

The wording acceptance uses UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d` from the incorporated requirements in #1132. On 11 December #1132 remained an open draft at `da9220efaf7221ca34db11ad8a77ba7491a56339` and the Campaign owner #1124 remained an open draft at `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca`. [Text requirements](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md#add-to-the-existing-task-acceptance-not-the-task-count)

## Candidate gates and limits

The corrected candidate passed root tests, Backend smoke and typecheck of all 28 Edge entry points, Admin frontend (419 checks), Admin API (413 checks), Player verify, the 487-file migration audit, storage-lifecycle source checks and the secret scan. Architecture inventory reports 1,740 source files, 68 cross-domain deep imports, 210 compatibility markers and zero oversized files. Root skipped the GNU tar deterministic archive case and the dedicated PostgreSQL Marketplace case.

| Candidate gate | SHA-256 |
| --- | --- |
| Root tests | `4a793cb2e1fc40c027d4738cf8fd83654576b86052e8eb57190eb3492bcfd97c` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `cf48a0b3ba9ea5c81e1f9e322135ab8a16468e4d21b20cdd0ccbed43af9e3e5f` |
| Admin frontend | `f7044c5fc5866e6a5db15eda80bd9639c4d39365ed38bca0b78fee187b92a7c7` |
| Frozen replay preparation | `8a208f388611e1fe509d70ceb3c5d6c8fbf88989bd3a85361ec1b2d052092415` |

The immutable 487-version migration tree `d19e7e17c53b6b8cc3304356361dd273b98a656e` and frozen Portfolio adapter prepared successfully. The Docker Engine refused the exact candidate’s isolated connection before any resources started. Full replay, schema lint, the Portfolio HTTP check and the protected classroom journey remain open.

## Next scoped work

The existing Story executor can publish a real class Market News bulletin. The public World News item and emitted reversible cursor can expose a raw Story shock key with internal class and event identifiers. Dashboard likewise exposes raw market identifiers and its stock news read lacks the public visibility predicate. First align FRD-101 and FRD-103 on an opaque browser reference, the existing public visibility rule and compatible cursor continuation. Then link the exact public bulletin to FRD-033 through its frozen Story event, canonical shock key and retained class and tick provenance. Public Chronicle copy can state the posted bulletin and its recorded posting time. A separately qualified committed Market tick would establish inclusion in a calculation. [Story bulletin writer](../../../../../backend/src/domains/storylines/infrastructure/stockMarketStoryNewsWriter.ts#L16) · [World projection](../../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts#L295) · [World cursor](../../../../../backend/src/domains/countries/api/playerWorldRequestParser.ts#L64) · [Dashboard projection](../../../../../backend/src/domains/game-dashboard/infrastructure/dashboardReadProjection.ts#L121) · [Dashboard read](../../../../../backend/src/domains/game-dashboard/infrastructure/supabasePlayerGameDashboardRepository.ts#L319)
