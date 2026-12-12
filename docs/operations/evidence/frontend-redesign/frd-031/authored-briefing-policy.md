# FRD-031 and FRD-032 Authored briefing response policy

The existing Story reveal can specify a response window from the recorded publication time and earlier required briefings from the same authored storyline. The publisher resolves the exact deadline from the execution time it already owns. The database freezes the earlier event identities when the notification is first published and removes the policy's authoring keys from its content. A prerequisite requires the same Player's recorded acknowledgement in the same class. Stories without a response policy retain their recorded delivery behavior. Contracts still own their separate choices and deadlines. [Reveal contract](../../../../../backend/src/domains/storylines/contracts/storyEffectContracts.ts) · [Story publisher](../../../../../backend/src/domains/storylines/services/storyNotificationService.ts) · [Policy migration](../../../../../backend/supabase/migrations/20261212151842_enforce_authored_story_briefing_policy_v1.sql).

The active Story queue applies the response policy before selecting its ten pending records. The exact status GET reads eligibility and recorded timestamps in the same database snapshot. A terminal acknowledgement or dismissal is guarded by the database at the time of the write. The existing Chronicle retains published history and marks only currently actionable required responses as awaiting acknowledgement. A response already recorded before the deadline remains available in exact readback and on an identical retry after the deadline. [Scoped HTTP handler](../../../../../backend/src/domains/notifications/api/playerStoryDeliveryHttpHandler.ts).

The Player displays the exact server-supplied deadline and reacts to a restricted response only when the server identifies it. An expired or temporarily blocked briefing provides a local **Continue without responding** control. It records no dismissal or acknowledgement. A later eligible batch can readmit the temporarily blocked briefing. An exact recorded response takes precedence over the current restriction. A missing status leaves an earlier uncertain write unconfirmed. A conflict during automatic Seen uses the exact read to confirm an already saved response without repeating Seen. [Player flow](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js) · [Briefing dialog](../../../../../player-terminal/src/components/modal.js).

## Selected local verification

The backend commit is `e3525cfff5b16416438be64f5e24a14656c087bd` and the Player commit is `b170d42a8aa1d123a2b664b1b5af3e61e13cc615`. All 125 focused backend cases passed. In PostgreSQL 17.6 and PostgREST 14.14 the actual Story publisher and scoped HTTP owners accepted the earlier acknowledgement and admitted the follow-up to the same stored Player session. A classmate's and a different class's acknowledgement could not do so. Premature and expired responses were rejected with HTTP 409, the browser database role could not call the exact status RPC, and an invalid prerequisite from another storyline was rejected at publication. The exact deadline read back without loss. A response recorded before the deadline survived its real expiry and returned the same timestamp on retry and in Chronicle.

All 36 focused mounted cases and 32 related installed regressions passed in Chromium and WebKit at 320 × 568 and 1024 × 540. Connected Chromium and WebKit checks used the actual handlers against dedicated local databases. In both engines the mounted briefing crossed a real deadline, received the server rejection with both response stamps empty, then continued to the next eligible item. In both engines a concurrent committed response was confirmed after an automatic Seen conflict, and a follow-up became eligible in the same session only after the actual predecessor was acknowledged. The baseline had advanced without reading that receipt. The Required Chronicle cache still uses its established refresh. A future eligibility-change refresh can use its own signal with no implication that a response was recorded. The protected classroom rollout and full Docker replay remain open.

Deploy the forward migration before the new Edge and terminal build. Preserve already recorded responses and the immutable published policy when preparing any forward correction.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-authored-policy/run.qdAwMl/authored-policy.json` | `625dac1067237a60689f30d311383d3325e36f013c70441845fcd8b75a227fc9` |
| `frd031-authored-policy/run.qdAwMl/new-session.json` | `239d4f7734cb8701aaa3b140ffd83f6a8c096e76958f060ba65249da2a19e9f1` |
| `frd031-authored-policy/run.qdAwMl/git-source.txt` | `09e2e986cff9b89658de7b4fe78d1c6b08abb1e26a849fc1317cba585b520d02` |
| `frd031-authored-policy/run.qdAwMl/inputs.sha256` | `3588b57bb034a9a0980db77e7e72c17a027060a570eb7aae1c1dbac26ab4baac` |
| `frd031-authored-policy/focused-final.log` | `f94f4c1204c9a7ae8df2c923c1756b581f038f435d0ea2a3fe5186f3ef2905cf` |
| `frd031-unavailable-story/player-blobs.txt` | `6b3a79f20f6c4a0296ae845a70cb9db36ce4a794ad6bcfb18c6377d08fe065d4` |
| `frd031-unavailable-story/run.r4yzos/browser-proof.json` | `3dd5aa055569ea606bf0c6bd73862a8164ba372756fe97eba384adf6d76d1d17` |
| `frd031-unavailable-story/run.emTVFh/browser-proof.json` | `ec7f3d1ddcbcbf92dc7c71c470630e99804b7a3de3a509821e3bffef6c70c8c4` |
| `frd031-unavailable-story/run.OIR31M/browser-proof.json` | `627fa10e196b54ee7048b3789816e1f1410c0d3087689eb25a1362c875f0eee0` |
| `frd031-unavailable-story/run.1j93AB/browser-proof.json` | `7595af32f2aadb20a492c14faf67a30ea1278526a4b62915a3d5c78a124f7cf4` |
| `frd031-unavailable-story/run.CFfQdj/browser-proof.json` | `128dc12d020a54f6f6b4203221602091bd2c7d6ad4e8791dd1a99ce8c60bc9be` |
| `frd031-unavailable-story/mounted.log` | `86bde5b31fb5428363801f4d00a604c0838aae0cbf8f8c3d86d7d13a2b94263c` |
| `frd031-unavailable-story/regression.log` | `3a33a0dadc106366c9d737e5d622cd6ca56e52a5b13663cbf45236ce0482eac4` |
| `frd031-unavailable-story/final-receipts.sha256` | `55134ee12ba0a073c899fd5881cbc65d49902aee747350055e966cde102e0de7` |
| `frd031-briefing-prerequisite/run.O3y91d/browser-proof.json` | `d77571aae24d64b60da0e8e33e534d008aa59711442f4a39a1edc860572509ea` |
| `frd031-briefing-prerequisite/run.aRedEc/browser-proof.json` | `4173499f55d887deb5ea8ff760c07bb7f0872eba68eb7dfc005c6aca1f43f13f` |

## Combined repository verification

On the assembled application `b170d42a8aa1d123a2b664b1b5af3e61e13cc615`, repository tests, full Player verification, 465 Admin checks, all 28 Edge typechecks and backend smoke passed. Static validation counted 502 migrations. The repository suite kept its existing deterministic-archive test skip on the system tar and the opt-in mixed-reservation skip. The Docker-backed full migration replay and lint remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-policy-combined/repository.log` | `23e0a78b1c56cb5e9c56fc5abee09f81982f20827f37db47ebb3437579b7c57e` |
| `frd1213-policy-combined/backend-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd1213-policy-combined/backend-smoke.log` | `35b43b4603f9dffbfbbe5ebbb952ca3f1715094d726fc80648d2f8616072903c` |
| `frd1213-policy-combined/player.log` | `07988acf84d1bb59eaf5bda9e6f2554a0d48f686b9079f9479a533818e1c5bf0` |
| `frd1213-policy-combined/admin.log` | `4bbcbe47a88c7192a687ba88aa52169244dbdfc7c150e8b077a8a4e0e490130d` |
