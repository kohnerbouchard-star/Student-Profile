# FRD-400 Player entry and Admin News candidate

Source `dd898f41d820fe7317941d11a710fb7bce5f8f14` with tree `ecd5c9cd1f06b836b1bba4f3ac5ee1110a81d7a9` passed the repository suite and all 468 Admin tests. The opt-in PostgreSQL mixed reservation test was skipped. The Player verification, backend smoke and all 28 ordinary Edge typechecks passed on the direct parent `3160d16d13db5963ea0616ee2f453507fb96af77`. The intervening commit changed only the installed Admin News UI, its route stylesheet and its browser regression. [Player sign-in](../frd-301/player-sign-in-recovery.md) · [Admin News recovery](../frd-214/filtered-saved-recovery.md) · [Paired written Contracts](../frd-302/paired-written-contract-review.md).

Two clean builds produced the same 29 archives with artifact-set digest `7a22cce2b791dd5ec578409a8c00d4e51dd83c471c3cdbb119aef9faf5864f16`. The extracted browser archive contained the exact login form, login script, Admin News controller, recovery script and stylesheet. The release build passed environment neutrality and all 28 extracted Edge archives typechecked from their own entrypoints with the pinned lock. Both builds use the existing migration tree `1f428bb129f93d57a4e06cb34654024bc1f88e3c` and the known 503-version replay. [Release archive owner](../../../../../scripts/release-platform-lib.mjs) · [Two clean migration replays](local-database-replay.md).

The actual fresh Marketplace checkout, ordinary live Player entry and signed-in Staff News retry remain pending. The matching protected artifact and classroom evidence still gate release. [Marketplace follow-up](../frd-113/mounted-marketplace-checkout.md) · [Protected rollout](../../../../../docs/operations/release-promotion-runbook.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-entry-contract-news/root.log` | `e5bea8c9794b7d1214f8e92b1b415c0d86a8d34fdd6c9904cdacc1dd1a6ce9a7` |
| `frd1213-entry-contract-news/admin.log` | `d75dd60c715ee549e0d61e2eaccd23333009e59216cb4c4bc72e0cbc487d805d` |
| `frd1213-entry-contract-news/player.log` | `98240d4f0157dad3ebad8ab43a19fa00b2f35c05b302ea25ac3eba31a74d9ac4` |
| `frd1213-entry-contract-news/backend.log` | `027b8cbde720567e1cde684344195c06b81e3b65c2fbfe2895a3b8563316eb1a` |
| `frd1213-entry-contract-news/edge-types.log` | `2b8a1c0966296852416421ff94d94735d28cbce9aece2246b4291e88a4453523` |
| `frd1213-entry-contract-news/archives/local-archive-proof.json` | `33d13e8659369404fc1a77f9c87f9b70aae07493883955ddb1730e2ce7872b7e` |
| `frd1213-entry-contract-news/archives/check.log` | `e41c8d03bd9783c61a66ad53edb1036dedf5af5d9c37455633605a7647ca1042` |
