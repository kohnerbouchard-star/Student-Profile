# FRD-000 scope adoption

On 2026-12-10 (Asia/Seoul), GitHub's `refs/heads/main` and the fetched `origin/main` both resolved to `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. The checkout tree is `cfb09eb5f47f5d75050b4ca39b2ebac271ee514b`. The planning anchor matches. [Main commit](https://github.com/kohnerbouchard-star/Student-Profile/commit/c4caaef8150196cf58f1c044bfff34b9c06e4b64)

The isolated local branch is `docs/econovaria-frontend-redesign-20261210`. The existing timed-services checkout contained an untracked migration draft. Its work and the other named capability branches were left in place. This branch carries the installed [master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md), [execution handoff](../../../../prompts/econovaria-frontend-redesign-execution-v1.md), and [one Scope Intake parent](../../../../roadmaps/econovaria-beta-completion-roadmap-v1.md#scope-intake).

The direct request establishes the redesign scope and the sequence to start it. The attached master supplies the detailed requirements. The attached execution prompt is preserved as a reusable repository handoff. The attached master SHA-256 was `15bb563e8c262147c0c36a43d425d3810e88b4a2aea1338e16dc7a1f1af92129`; the execution prompt SHA-256 was `92f44df8e45bd05b8508ffbfec4382e3b01a6a0a1cc2431ed935edb613ee4f0c`.

## Existing owners

| Capability | Branch, exact head and status | Redesign disposition |
| --- | --- | --- |
| Paid Store → Crafting ingredient identity | [Open draft #1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114), `fix/paid-crafting-store-identity-20261208` at `a07c7b795f747919b723ae588ea9eb48fb6e0acb` | DEP-01 stays with the existing owner. Current proposal covers newly provisioned classes. Existing-class assessment stays open. |
| Admin pending-loan notices | [Open draft #1118](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118), `feat/admin-loan-review-notifications` at `c3ceb21b880d5ef48f947d19f250d7b98c1b7287` | DEP-02 reuses its authoritative queue, exact count and bounded list. |
| Superseded PR checks | [Open draft #1119](https://github.com/kohnerbouchard-star/Student-Profile/pull/1119), `ci/cancel-superseded-pr-checks` at `ff8933778e937ef76df9c4347f57f52f4c38effc` | CI ownership stays with #1119. |
| B3, FX and workforce refresh | Local `fix/player-background-resource-freshness` at `d0bfd8221dd6a9f9d430933f7c8b34883aa7d190`, parent current main. Remotely visible open PR inventory had no matching draft. | DEP-03 uses this existing owner. Main still omits both resources from the generic freshness allowlist. |
| C2, Banking exact decimals | `BANKING-FX-DISPLAY-PRECISION-001` / T027, [#1084 merged](https://github.com/kohnerbouchard-star/Student-Profile/pull/1084) as `9e836247fb0d420ac6295273cf5a5f2ece4b8df2`, an ancestor of main. | DEP-04 starts from that quote/display work. Exact posted, held and available balance DTO precision remains a separate question for FRD-006. |
| B6, Campaign audiences | `AUDIT-20261208-05` bounded effect support merged via [#1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107). Existing release-ledger Campaign audience checkout contains local source and migration `20261210011414_align_campaign_effect_audiences_v1.sql` at base c4caaef. | DEP-06 preserves the bounded closure and coordinates the existing audience work. Draft changes have no main or runtime credit. |
| B2/B4, timed-service fairness and observation | `AUDIT-20261208-04` merged scheduler ownership via [#1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109). Existing local `fix/shared-timed-services-isolation-20261210` at c4caaef has an untracked migration; `ops/economy-worker-observation-20261210` at `53a70da7c490e8f51529ebb9908e5ee39a053a04` has a read-only observation draft. | DEP-07 reuses the existing lanes. No duplicate timer or outcome writer. |
| B7, skill benefit support | `AUDIT-20261208-02`, [#1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105), proved a bounded Crafting → XP → Workshop Basics path. | DEP-05 requires broader capability/consumer mapping in FRD-006. An open successor was not identified in the refreshed PR inventory. |
| C3, historical thread reply availability | `PLAYER-MESSAGING-FRIENDSHIP-001`, [#1116](https://github.com/kohnerbouchard-star/Student-Profile/pull/1116), merged at `2e44eb1098f2b1549c13743fd0926c4b4398a089`. | DEP-08 preserves server-side reply denial and thread history. FRD-006 verifies the current read model and available affordances before assigning any missing contract. |
| B8, funded-dispute refund | `AUDIT-20261208-06B`, [#1113](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113), merged the funded-sale canonical writer. | DEP-09 audits refund separately under Marketplace settlement. An open refund successor was not identified in the refreshed PR inventory. |
| B9, mixed activity and restore | Beta `REF-032` / `OPS-STAGE-001` historical staging controls and [#731](https://github.com/kohnerbouchard-star/Student-Profile/pull/731) restore work are the repository references. | Active mixed-load/restore owner and exact receipts still require reconciliation in FRD-006/FRD-305. |

GitHub listed exactly six open PRs at adoption. The other three were dependency updates #1100, #1101 and #1102. There was no matching redesign parent, master, branch, or open PR in the inspected main and GitHub branch/PR inventory. The attached master has 82 unique task cards and 82 matching ledger rows in the same order.

## Preserved corrective work and release boundary

The anchored beta ledger has all six `AUDIT-20261208-01` through `AUDIT-20261208-06` rows at `VERIFIED_COMPLETE`. Main contains their merge commits. The changes to the beta roadmap add one Scope Intake record and preserve those rows and their evidence byte for byte. [Anchored beta roadmap](https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/docs/roadmaps/econovaria-beta-completion-roadmap-v1.md#current-source-reconciliation--2026-12-08)

GitHub's observed `release/production` ref was `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. Existing local preflight `ops/production-release-preflight-20261210` at `f9bec2089828070f46e630357a24a3f53a61d714` and ledger-provenance work at `36d52e8b2f5967ccd687dcf4c4a8f9025fe8e522` are separate operations candidates. The beta header's historical production hold and the separate exact-candidate approval rule govern release. The current redesign request concerns implementation and evidence, so it adds no production authorization. Promote only after separately reconciling the approved source, environment, migration parity, artifact identity and operating controls under DEP-10. [Production change control](../../../production-change-control.md)

## Verification

- Current main and relevant remote refs verified using `git ls-remote`, `gh api repos/kohnerbouchard-star/Student-Profile/commits/main` and an actual `git fetch` into the isolated checkout.
- Open owners verified using `gh pr list --state open`. Base ref, draft state and exact heads matched the three named branches.
- `git diff --check` and a structured comparison verified the single parent addition, scope links, preserved beta text and matching stable task IDs.
- The initial local status was `IMPLEMENTED_NOT_MERGED`. FRD-001 was the successor. This tranche had no application routes, RPCs, migrations or release actions.

## Registration merge

On 13 December 2026 (Asia/Seoul), GitHub confirmed that [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) had merged at `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. The earlier receipt above records the initial local adoption. The merged master, execution handoff and text audit are the base of this foundation candidate. The six foundation tasks have locally recorded implementation evidence and await their own review.

The existing FRD-003 capture runners passed on the isolated candidate. Admin produced 18 reference captures and five interaction checks. Player produced 24 reference captures, including the short and narrow layouts. The compact Overview and Market images were visually checked. The Admin and Player run receipt SHA-256 values are `e55c559df7b7e826f4e8b2225b95a92bdd8b5d76793ec51d0d697bafe26c9b2a` and `b20cefd4994a5288fcbb62676cf101cbec382ab332083cce16a5c9157caf39cf`. [Admin reference](../frd-003/admin/README.md) · [Player reference](../frd-003/player/README.md)

## Merged foundations

[Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133) merged into main as `31ef4b79c948ec154c39a0fa4a7f835a7cc2645b` from tested head `48edd101e3602e1b9a7e7d24fbc720d027945ac3` on 13 December 2026 Asia/Seoul. The merge keeps the exact disposable roster source pin reachable. Required repository, Player browser, CodeQL, source contract and disposable roster checks passed. The Player reference rerun matched all 24 reviewed captures in pixels and layout. Both role inventories, reference compositions, design and asset manifest and public contract ownership are verified. FRD-001 and FRD-005 keep the documented classroom support policy and representative matrix evidence open. [Exact GitHub checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133/checks)
