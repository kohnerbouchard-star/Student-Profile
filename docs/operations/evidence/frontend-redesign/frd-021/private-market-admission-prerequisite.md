# DEP-11 Scoped Market snapshots and isolated receiving policy

The locally connected Player and Staff both used their existing class-scoped checkpoint and authorized chart reads before and after a real Stock Runtime commit. Each stable set used the same class reference and revision. The actual writer advanced revision 5 to 6 and both chart owners returned tick 15 with price 8.2501. The other class stayed at its original revision. A read assembled across the commit received different checkpoints and must reconcile before a consuming browser publishes it. Missing, revoked and expired Player sessions, wrong class and the tested unauthorized Staff contexts were denied. [Checkpoint contract](stock-observation-checkpoint.md) · [Preview sender](private-stock-preview.md).

In an isolated PostgreSQL policy test, a dedicated receiving role with no write privileges read one exact class Broadcast through the upstream rollback-probe shape. Other topics, Presence, payload persistence, and invalid origin, audience, purpose and time claims were denied. The SQL probe left no rows. A separate local PostgREST gateway lacked the receiving role's membership. It returned HTTP 403 and SQLSTATE 42501 on classroom SELECT, checkpoint RPC and write requests signed with a disposable credential containing only the narrow role. The current application's role checks remained independent. [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization#updating-rls-policies) · [Custom OIDC role guidance](https://supabase.com/docs/guides/auth/third-party/custom-oidc#assign-the-role-claim).

The local fixture exercised application source `f69bdb10fa4bcf73e875b2325aeb24142a987245`, PostgreSQL 17.6 and PostgREST 14.14. Hosted qualification needs an approved issuer and a provider-supported grant allowing the managed Realtime service to assume the dedicated role while the Data API cannot. Confirm managed Realtime receive, actual socket expiry and revocation, wrong-class and write denial, and hosted GraphQL and storage scope before any browser joins. The current preview setting remains unset.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd021-private-admission-native/run.VOMj41/snapshot-proof.json` | `76aed1c0a299bb05052a2511254a9dbc783d391edf7c7c68af5b6fe18de0975a` |
| `frd021-private-admission-native/run.VOMj41/policy-proof.json` | `7427322cccb3707869dd20cd62a0cea311d5d1fb5ac5550662a3245b4b4b8284` |
| `frd021-private-admission-native/run.VOMj41/data-api-proof.json` | `82043e365618f96c70f9297a008d74b8580299da9ef8fa4713fb9317ad91184b` |
| `frd021-private-admission-native/run.VOMj41/inputs.sha256` | `2f2bdf8fe44153b5aee942171f26b4410ba966087e41abbc12dd3bb2a8a759c0` |
| `frd021-private-admission-native/run.VOMj41/source.before` | `750f2aa6027d0bb1aee2a6b9ed74157ff2bb9ebe14406c551a707073da622eaf` |
