# FRD-400 Compact Player and Staff item reward candidate

Joined application `869975ca0a6ae3a862d8e295b2bcae598e79890a`, tree `33defc034cd1221984b2c6a7b6d97b550156260e`, passed the repository gate, 468 Admin tests, Player verification, backend smoke and all 28 normal Edge typechecks. The opt-in mixed reservation case was skipped. The joined Player browser suite passed 25 Dashboard and World cases, with 1 configured profile exclusion. The installed Staff item-only and mixed plans reached their exact Player effects on the joined source. [Dashboard first Escape](../frd-101/first-escape-country-dialog.md) · [World travel control and layout](../frd-102/webkit-travel-panel-width.md) · [Mounted Staff and Player reward journey](../frd-302/mounted-item-reward-authoring.md).

Two clean local builds reproduced all 29 archives, digest `2aef2643acd45e31c457643593d6d72baa20bd140870b08b593a5a17b733acef`. The exact Player dialog, World travel stylesheet and Staff authoring files were present in the extracted frontend. Every independently extracted Edge root typechecked. The latest migration tree `3dfd6f7a9426bd0b5aa89104cd4b16e5a92fce41` ran its 504 files in a fresh native database, with the documented provider declaration exclusions. The required Docker replay and lint for this new migration, protected roles, physical scanning and the remaining acceptance matrix stay open. [Prior joined Arrival and News candidate](arrival-news-item-candidate.md) · [Release runbook](../../../../../docs/operations/release-promotion-runbook.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-compact-contracts/verified/root.log` | `209c1e6a234dae87998fbe0e7092392431860a8fb726eb5607f2789dfea440b3` |
| `frd1213-compact-contracts/verified/admin.log` | `1ada3f690fe90dfcf0b04825cb34a13299cc90f1705a47fadd8500feaaaa53d3` |
| `frd1213-compact-contracts/verified/player.log` | `268cda25a6dbe929f03e01444a8cf9007f75726853ff3b501551062c97c4e816` |
| `frd1213-compact-contracts/verified/backend.log` | `83e8163a580cc42a5b2c2547d4dde2a23bced26c1fa4ed9e62c49b124f836275` |
| `frd1213-compact-contracts/verified/edge-types.log` | `a6fee0f4494f0975cfdfb6e3fcd95c9543f13a57e6b45721b16112b4e074d8bb` |
| `frd1213-compact-contracts/verified/archives/check.log` | `e41c8d03bd9783c61a66ad53edb1036dedf5af5d9c37455633605a7647ca1042` |
| `frd1213-compact-contracts/verified/archives/local-archive-proof.json` | `57b5d124d2f4d951e5d57ed723cbd693a47826d43b5d3f6d4960615e61ef7d2d` |
| `frd101-country-focus/exact-combined-player-browser.log` | `f9ab373ef4de2da6179a99ed5f2c6ef6ceb94775f99012d7d07ca0780d90934e` |
| `frd302-mounted-reward-authoring/exact-full-replay.log` | `fcb3547a2c7cc74bc2122a7ec233afde9f7c7eaeac548e21822fe6596324b22d` |
