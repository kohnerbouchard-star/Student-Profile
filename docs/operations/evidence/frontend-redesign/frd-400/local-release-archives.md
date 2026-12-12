# FRD-400 Local release archive verification

The existing release archive builder omitted the `backend/src` tree imported by the deployed Edge functions. The regression fixture reproduced the missing domain module in the Admin API archive. The package owner now includes the domain tree and the two sibling runtime helpers used by Admin email verification and the Stock Market scheduler. Their original import paths and owners stay intact. The account recovery pages also pass the existing environment-neutral browser source check. [Archive owner](../../../../../scripts/release-platform-lib.mjs) · [Archive regression](../../../../../scripts/release-build-determinism.test.mjs) · [Account recovery](../frd-301/environment-neutral-recovery.md).

The release contract suite ran on checksum-verified GNU tar 1.35 in a workspace-local toolchain. The repository run passed the archive determinism case and skipped the opt-in mixed reservation database case. The exact Admin suite passed 468 checks on `f1c14115b5881e500f7664741edce27e0e1a9327`. Player verification, backend smoke and all 28 normal Edge typechecks passed at `9ba9f4e6886dfe108b5c041eb04686c67a0a9a30`. The follow-up to `f1c14115b5881e500f7664741edce27e0e1a9327` changed two Admin-only files. [GNU tar 1.35 release and checksum](https://lists.gnu.org/archive/html/info-gnu/2023-07/msg00005.html).

Two local builds of the exact clean `f1c14115b5881e500f7664741edce27e0e1a9327` source produced matching bytes across all 29 archives. The local archive set digest is `a484373963cb762c7b7eb457598fafa958ae87075b8b74ef6cdaf7a2c1a3d459`. The browser archive contained byte-identical Admin and Player entrypoints, changed Attendance, Market and Chronicle sources and the recovery entrypoints. The archive left the deployment runtime configuration for its existing owner. All 28 Edge roots typechecked from their independently extracted archives with the frozen Deno lock. This receipt records a local rehearsal. [Integrated database replay](local-database-replay.md).

Protected release qualification still requires one reviewed source on main, deployment identities and the approved staging workflow. The frozen December candidate stays with its existing production preflight owner. [Protected release runbook](../../../../../docs/operations/release-promotion-runbook.md) · [Existing December preflight](https://github.com/kohnerbouchard-star/Student-Profile/pull/1120).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd400-local-release/determinism-baseline.log` | `9596ad62d99284c1008fe139849a74e1acf66e9b28ce2fd9065b6eebdac896e4` |
| `frd400-local-release/repository-final.log` | `8b07e86bf7f509e9015db7756c2314a74a53980c425235e5c275f5d9520f08d5` |
| `frd400-local-release/admin-final.log` | `eef100465b37d41abcc8ccd2f45d5dbe5b2beb4ef408880e822dcaad2cce1c04` |
| `frd400-local-release/combined-player.log` | `352edae0fd70cc8804faf6c5573af5bb0318f0cb6a45457987b5e1317adc1fc5` |
| `frd400-local-release/combined-backend-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd400-local-release/combined-backend-smoke.log` | `ab6ad449bca4d89c6683aff3635aaafc160582a176d41b709c0b9acec3d301a2` |
| `frd400-local-release/final-archives/local-archive-proof.json` | `0546c7430bb7c308a78d02b021d73bbd05392b6dcffdd7bd1a912a2f25acd0ad` |
| `frd400-local-release/final-archives/local-archive-proof.log` | `e41c8d03bd9783c61a66ad53edb1036dedf5af5d9c37455633605a7647ca1042` |
