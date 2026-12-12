# FRD-400 Joined World and multiple-choice Contract candidate

Application `a21b87a9cd5f0ebe2d4bdd79a5a85f7810588b74`, tree `e34de873e2632dd319a1684452ceef666f97d12f`, migration tree `666efca59043e31a61105213c72f31a874b53d48`. The repository suite, all 468 Admin tests, Player verification, backend smoke and all 28 Edge entrypoints passed. The opt-in mixed reservation case was skipped. The repository and Admin suites need loopback permission for their existing fixture HTTP servers. The managed shell denied those binds on the first run, and the runs with local loopback access passed. [Full selected World destination](../frd-102/full-selected-destination.md) · [Mounted Staff and Player multiple-choice Contracts](../frd-302/mounted-manual-choice-authoring.md)

All 505 application migrations ran on fresh native PostgreSQL 17.6, with the documented provider extension exclusions. Protected classroom runs and Docker replay and lint remain open. The later Docker check still reported that its local engine socket was missing. No hosted project or protected environment was changed. [Paired evidence and native replay](../frd-302/mounted-manual-choice-authoring.md)

Two builds from the clean checkout produced the same 29 archives, with artifact set SHA-256 `415c2019e6b5dfa286a382e4fac0d04898fb17721ed0916fd5f47f4b77ca9d76`. The extracted frontend matched the exact Staff editor and Player receipt files. All 28 separately extracted Edge entrypoints passed type checking. The initial build in the development checkout hit a tar path limit on installed browser dependencies. The clean checkout isolated the tracked release inputs and completed.

| Evidence within `work/frd302-choice-authoring-native/` | SHA-256 |
| --- | --- |
| `repository-joined-local.log` | `89e90e05d5d72f2d827d38b1b09eeb1303729415cda247025bb84f2cad4994ce` |
| `admin-joined-local.log` | `2c7b2e394878a53ab86f3a10f99690eb52123d576495c776b8c515fdb1ef8695` |
| `player-joined.log` | `2e12dc57d41612b545d9f237f55fca8ddd7ffbba7c0a3d953ad84eaf65dc6760` |
| `backend-smoke-joined.log` | `b7ce2092ca703f4229e10eddc37653a61b363eb87f4538a48682b1833cf63a88` |
| `edge-types-joined.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `archives/check-clean.log` | `e41c8d03bd9783c61a66ad53edb1036dedf5af5d9c37455633605a7647ca1042` |
| `archives/local-archive-proof.json` | `da17ddd66e8276ff3c5b5c85c4fc9f6177b307b23ba4d7be5c62843085cc5da2` |
