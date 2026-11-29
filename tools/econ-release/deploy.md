# Operating the candidate release workflows

The candidate is held. The parent cutover procedure establishes exclusive provider grants, environment policies and the required result before opening either writer. The verified branch and environment for each operation are fixed in the two workflows.

## Request and approval

Verify builds the package on protected main or release/candidate. Select its exact successful first-attempt run, source SHA, reviewed deployment base SHA and SHA-256 of release.tar. The base must be the observed source previously released to that target. The plan downloads the artifact from that run, verifies GitHub provenance, regenerates the tar from Git and checks the worker dependency graph.

For staging, update only .github/release-requests/staging.json in a single reviewed commit to release/staging-request. The previous carrier tip must be its only parent. The carrier must descend from the verified source and all repository bytes except the request must agree. Synchronize the protected carrier with reviewed source separately before adding the operation. Keep Git auto-deploy off for main, the candidate and the staging request carrier. The existing release/production Git publisher can continue serving the separately isolated production project until the reviewed production switch. Preserve the reserved Business branch and its exact next commit.

For production, dispatch Promote to Production on current protected main with the request JSON string. The accepted staging package, Verify run, source, base and feature probes must match. The latest staging release must be that successful run. Production requires the separately approved production environment.

Each native GitHub review covers a specific plan. The plan shows the package, project, exact pending migration files, prior ledger digest, workers and maintenance status. The independent, signed target observation supplies the prior database prefix. The inspector and writer repeat the checks after approval. A compatible migration uses the regular path. Declared maintenance and any pending member of the 15-file exception hold before allocating writer access.

| Request member | Value |
| --- | --- |
| target | staging or production |
| source, base | Exact lowercase 40-character Git object names |
| packageId | Lowercase SHA-256 of the uncompressed release.tar |
| verifyRun | Decimal GitHub Verify run ID as a string |
| stagingRun | Decimal accepted staging release run ID as a string, present only on production |
| deployment | build creates a new unaliased, production-configured deployment in the target's own project. Reuse of an existing deployment requires authenticated preparation evidence supported by the adapter |
| rollbackOwner | Named rollback owner |
| observationMinutes | 1 through 180, with periodic public health and alias observations |
| features | Reviewed nonempty list of read-only GET probes, each with path, status 200 and expected bodySha256 |

Choose feature probes for the affected application surfaces. The staged and production-configured builds must also identify their own project, source and environment at the health endpoint and pass the retained denied-route tests. The journal records intent before provider writes and records separately whether the backend, frontend and elapsed observation window passed.

## Installation evidence

Configure separate econovaria-release-staging and econovaria-release-production environment policies, scoped provider identities and inspectors. The workflow contains the exact secret and variable names. The publisher fence is verified by the allowlisted OpenSSH owner principal and independent protected trust digest. The authorized observer may publish signed snapshots automatically. It can supply base64-encoded snapshot and signature variables, or set ECON_RELEASE_OBSERVATIONS_MODE to github and refresh the signed .json and .sig files on release/control-observations under .github/release-observations/TARGET/PACKAGE. Each read binds both files to one observed Git revision. A fresher observation may extend time only while the verified operation and target state still agree.

For changed workers the independent bundler supplies each reviewed slug's source digest, dependency-closure digest, JWT policy and expected provider ESZIP SHA-256. Qualification compares all four before releasing the worker, then independently observes deployed versions, digests and JWT policy. An unapplied removal or an unsupported dependency graph requires separate review.

Install the target-side writer controls and server-authenticated Database inspector and writer identities. The retained schema, authorization and migration identity checks execute on the inspector. Their prospective ledger test rejects a known historical mismatch before any new build, database write or Edge deployment. A target with historical reconciliation needs its approved exact identity map accepted by the retained ledger gate. The current staging exception still needs settlement of untracked v20 requests and an independent tested rollback after commit.

The isolated frontend builder needs its approved OCI image digest, public build key and exact required Vercel checks. During rollout the provider must verify the exact target project and aliases, build and smoke-test the immutable deployment before promotion, then return the same deployment ID for all public aliases through the reviewed observation period. Docker and authenticated hosted checks remain installation dependencies.

## Interrupted operations

Use the run's recorded request hash, package, journal and exact provider state to inspect each subsystem. The writer issues one apply and inspects the result even after a lost response. A fresh successful inspection after a failed apply does not advance the workflow. A rerun cannot write. Recover independently from a committed database with a prior frontend, a failed Edge update, an ambiguous alias change, or a public smoke failure. Source is retained for inverse review. A failed observation leaves the actual live alias and database state visible for recovery.

Local tests cover the actual staging plan command and both execute entry points using disposable Git objects, regenerated release packages, real SSH signatures, two target states and staging receipt transfer. GitHub/OIDC, provider services, SQL catalog observations and elapsed time are simulated in that end-to-end test. The native writer, rollback, provenance admission and Vercel adapters have their own qualification suites.
