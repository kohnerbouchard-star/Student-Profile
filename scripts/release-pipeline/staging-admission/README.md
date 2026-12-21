# Staging admission rehearsal

This review package implements the approved preparation boundary. A staging listener can enter its admission wrapper during a hold. It must deny the request before loading or dispatching business code. The SQL, generated wrappers and inspector are inactive in the release workflows.

## Local verification

From the repository root, use Node 22.23.1 or newer, Deno 2, PostgreSQL 17 server and client tools, and PostgREST on PATH. The rehearsal used Deno 2.9.3 and PostgREST 16.8. Set PG_SHARE if the PostgreSQL installation has relocated support files.

```sh
npm ci --ignore-scripts --prefix scripts/release-pipeline/staging-admission
node --test scripts/release-pipeline/staging-admission-overlay.test.mjs
bash scripts/release-pipeline/staging-admission/rehearse.sh
```

The shell creates a disposable cluster with a private Unix socket, synthetic roles and an isolated ledger. Each psql process receives only the fixture connection and a clean environment. Deno, Node and PostgREST serve only loopback. The test driver supplies the two worker responses and checks their actual destination slugs and receipt shapes. No scheduler fires. The separate native maintenance suite exercises the existing database job and lease checks.

## Review surfaces

- `buildStagingOverlay(root, newDirectory)` writes a file overlay for a separate build of the same source tree. It first compares the caller list with the canonical Edge deployment plan and both web and worker groups. A mismatch stops generation before writing an entry point. The effective web session entry point and its optional IP adapter are covered. Web business modules are siblings of the API directory. Preserve the private Node dependency lock in packaging. Production sources and provider configurations do not consume the overlay.
- Application admission commits an activity row before business import. Each trusted entry point chooses its caller ID. The runtime accepts only the staging database host with verified TLS, the caller-specific login and a preparation identity digest. Normal business authorization runs on admitted requests. Completion removes only that login's own lease. Stream errors, producer failures and interrupted work leave a record requiring reconciliation. Reject configurations with detached work whose effects outlive the lease.
- The private schema starts closed. The durable binding covers environment, project, source, release, run, attempt and protocol. A separately privileged operator can close that exact binding. Commit closure first. The independent inspector then takes the exclusive transaction barrier and checks the binding and activity table. A PostgREST pre-request hook holds a shared lock through transaction end for table, view and RPC traffic, including read-only transactions. Existing hooks and effective role privileges require review before installation.
- `openPreparationController` checks the PostgreSQL evidence on every authenticated preparation command using the existing controller, signed protocol, replay store and checkpoint. Controller initialization and restart require a separate verifier. Each signed preparation observation requires its affirmative result. The inspector checks all 26 logins and its own effective role and table privileges. Use a durable volume for the signed controller. All 26 bindings must already be disabled. A timeout or nonzero activity refuses the observation. The preparation protocol has no reopen operation.

## Hosted qualification still required

The SQL installation guard checks the psql host and the presence of TLS. The operator must independently verify the server certificate and database target, effective PostgREST role and hook, deployed Edge and web artifact hashes, aliases, older reachable deployments and both scheduler installations. Confirm privilege isolation, dependency packaging, TLS and connection capacity. Keep the control store outside exposed schemas and preserve the separately authenticated migration connection. A declared inventory or local checkpoint cannot establish deployed coverage.

Review installation separately from the eight allowed migrations. Before any live preparation, obtain the protected staging rehearsal showing denial on each deployed path, drain through the last effect, independent restart, the seven disabled job definitions, the exact ledger and migration-runner read access. Preserve the existing custody and reviewer gates. The [progress ledger](../../../docs/roadmaps/econovaria-beta-completion-roadmap-v1.md) records the outstanding handoff.
