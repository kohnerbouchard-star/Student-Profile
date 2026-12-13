# FRD-400 Joined Admin filter recovery and control feedback

The joined local candidate is `2a27126a2e86c32904cc271c2171a8532c62da5e`, tree `4e7eaa3711069d469a1b747f4ec633db59031106`. It adds [Admin Messages filter recovery](../frd-215/filter-recovery.md) and the busy-feedback correction independently verified on the [isolated shared-controls candidate](../frd-010/isolated-catalogue-candidate.md). The prior [Admin and Player search candidate](messaging-search-candidate.md) supplies the native 507-migration and shared-role evidence. The joined candidate keeps the same Backend and migration tree `d8ec182563ef24f5309eca0af83e46e3c01070f1`.

## Checks on the joined source

Repository gates, 468 Admin tests, Player verification, all Backend smoke groups, and all 28 Backend Edge typechecks passed. The official Admin Messages browser suite passed installed moderation, policy recovery, reply states and filter recovery. The shared Admin control browser check passed desktop and touch, including readable pending feedback while the action remains disabled.

Two clean archive builds produced 29 matching artifacts with artifact-set SHA-256 `ba0063c56458993e25aa3b276b6384b50304892e0d0353b4b25f5453b5370bbd`. The check compared 67 browser files with the source, including the new results renderer and both affected stylesheets. All 28 independently extracted Edge roots typechecked. The explicitly recorded archive-byte comparison covers the Admin search handler. The shared read witness covers the same Backend source and migration tree.

| Local receipt | SHA-256 |
| --- | --- |
| Repository gates | `2d1d051949fec085311ac6d4b5adb88a17c09c3b0ab0b69f387b299dc7d4245a` |
| Admin suite | `b321d1980023c30910c31ba4812dfc2c4da69eb2de66675f9255138b181ece37` |
| Player verification | `c89ee3830b5804e225583c768658a242f84970b6d12bbef8c08b5f55af2cf812` |
| Backend typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `b05c3878f362ce3ee1d9812693d4098f98f121827faaaca6a6942d6fc2637cbe` |
| Admin Messages browser suite | `c3b9f834fb34d8d9da3aa69cfc60b9354300bde5bef4ad29578f69cdb85362a0` |
| Archive manifest | `38156f1275c333dc10bc3674940211604346ec3410511a7977fb8b736e4ff76e` |

Protected build identity, classroom role verification, and the standard Docker replay and lint remain open.
