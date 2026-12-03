# PR731 / issue1088 — narrow restore integrity source candidate

Status: IMPLEMENTED_NOT_MERGED, isolated candidate only. Reviewed main: edd76e93d47c53aa064802a91ab6b806ea48d702. Original PR731 remains draft at phase15/final-certification-repair / 38d1124a13d22aaa2b30e8579ee8bfd9c7775dea. Its branch is not updated or closed and no new PR is opened. No #1082 source is edited.

## Retained source and certification boundaries

The only operational-query change is the EXACT original PR731 restore-integrity-checks.sql, blob4e33a20bb5971196d311aff7aae31d4e3d4aeafa. It uses canonical inventory_holdings, stock_holdings and stock_orders, read-only repeatable-read and player-plus-game referential checks. The original broad workflow/certificate/advisor/template proposal is not imported. Preservation.json compares all17 unique original files with current main (all absent), pins every original blob/SHA256, and retains their review disposition. An exact git archive of those files has SHA256242bea874d720bea473c28985e32094deeffea7a4c7e0ced9f2e38c57bc5862a. Relevant offline certificate/comparator implementations remain preserved there for separately bounded review; old September approval records are not current authority.

## Disposable verification

Official Debian PostgreSQL17.12 packages are extracted locally, not installed as a service. Native server/client/libpq package SHA256 values are 72443dcedfa0bdfa79dafdf414c18498b89929eeee1555e987c87154f3082fea, 53466b127f3f6e95c7a30352db7fcdd7b83d2143a03efbdcd005032b5047aa83 and b93ae6e06672919c28eb018e7e13af34f1a94fc357f21e28488d339faf53ec98. No project CLI, SDK or application dependency pin is changed.

The sandbox refused Unix socket creation, so the fixture uses documented PostgreSQL single-user mode against its own newly initialized temporary data directory. It never starts a listener, accepts a connection URL or accesses an existing database; inherited PG/service connection variables are removed. Every backend process exits before the data directory is removed. The fixture does not claim realistic concurrent locking, network authentication, RLS, canonical migration replay or production recovery certification.

The20 passing cases include the baseline undefined-relation failure; healthy canonical two-game rows; missing-player and wrong-game checks for six ownership relations; missing games for three relations; an id-only-join negative control; actual read-only/repeatable-read settings; SQLSTATE25006 for an attempted permanent write even as fixture owner; and a read-write/rollback negative control. Data hashes remain identical before/after every inspection. Only synthetic projected columns are used; no application rows, secret values or hosted data are included.

Run explicitly with Node22.23.1:

    node scripts/restore-integrity-fixture.mjs /absolute/postgresql17/bin /optional/absolute/library/path

The existing Backup and Restore Contract forbidden-write-token check is retained and must pass unchanged. The fixture is explicit opt-in source verification and is not wired into a live workflow. Exact-PR731 authority narrows this candidate, denies deployment/mutation/secrets, locks workflows/Vercel read-only and retains current-main checks plus Backup and Restore Contract. Both Roster roles must pin a complete source carrier.

## Push and merge boundary

No workflow, package manifest, Vercel config, deployment protection, migration or applying release path changes. The original branch has no explicit Vercel preview exclusion; its old proposal also adds a workflow_run production subscription that current main explicitly holds off. Therefore do not push this preparation to the original branch or open a new PR without a separately reviewed publication boundary; no protection is altered here.

Trigger-audit.json preserves current event/branch/path matches. A future main merge of this narrow pathset schedules Backup and Restore Contract and ordinary source checks; Production Git Release can schedule its tokenless static contract, while all applying jobs retain dispatch+authorization+main guards. The narrow diff does not match Phase15 production push paths or the legacy domain-activation paths. Main Vercel deployment remains false. This inspection does not certify external hook settings or authorize merging. The original broad proposal must not be merged to obtain this fix.

References: https://www.postgresql.org/docs/17/app-postgres.html (single-user mode limitations), https://www.postgresql.org/docs/17/sql-set-transaction.html (read-only transaction semantics), and https://packages.debian.org/trixie/amd64/postgresql-17/download (exact tool package).

## Source qualification and remaining gates

Exact Node22.23.1 fixture rerun passes all20 cases. Existing recovery-contract tests, recovery template audit, full root npm test and backend core TypeScript pass on Node22.23.1/npm10.9.7/Deno2.9.3. The unchanged Backup and Restore Contract forbidden-write-token command passes. This is a projected-column fixture with omitted foreign keys to admit corrupt restore rows deliberately; it does not substitute for canonical managed replay/lint, complete data comparison, full recovery certification or hosted evidence. The aggregate Edge check reaches the unchanged frozen SDK import; full Edge/smoke and Docker-backed replay/lint remain unqualified in this environment. No SDK, proxy, CA, workflow or gate is changed to bypass those requirements.

Candidate storage may use immutable Git blob/tree/commit objects for review, but must not update any branch/tag ref or open a PR. Such object preparation leaves the original PR/source untouched; verify original ref and main again afterward. Future publication requires explicit resolution of the absent preview exclusion without this preparation altering any deployment protection.

## Post-PR1082 reconciliation

PR1082 merged as ce3ba6bbd630498557aa8c93ef6b37cd49064cf0 while this candidate was being reviewed. Normally integrate that exact main and retain both source histories; original PR731 remains unchanged. All incoming release/target/CSP/control source is retained verbatim. The restore-query baseline on ce3 is byte-identical to edd, so the same red baseline remains valid. Recheck all17 absent files and inherit every new main authority identity without dropping prior checks. No branch is pushed: the original branch still has no explicit preview exclusion, even though main's legacy domain activation is now a tokenless contract.

Post-ce3 qualification passes the same20 native PostgreSQL17.12 fixture cases under Node22.23.1, existing recovery contracts/template audit, full root tests and core backend TypeScript. Every workflow, release-target file, Vercel configuration, package file and backend runtime file is byte-identical to confirmed main. The only workflow_run subscriber on current main observes completed production web-session releases; this narrow diff does not change that active release request or subscribe to it. No ref is moved and no PR is opened.

## Exact-branch preview exclusion preparation (2026-12-03)

This continuation supersedes the prior absent-exclusion source gap: based on preserved review c8431f663d03734d78684ac3c6b110166a6c6ff7 and unchanged main ce3ba6bbd630498557aa8c93ef6b37cd49064cf0, add only `phase15/final-certification-repair: false` to vercel.json and the exact corresponding expectation in the retained whole-configuration equality test. All existing rules, including main=false and release/production=true, remain unchanged. No wildcard or true rule matches this branch. No other tracked vercel.json/vercel.ts/vercel.toml/now.json or tracked .vercel project configuration exists. The candidate remains source-only and draft; original history remains an ancestor.

Vercel Git configuration documentation states that this exact false rule disables automatic deployment unless a matching true rule exists: https://vercel.com/docs/project-configuration/git-configuration . This source change does not modify hosted settings or deployment protections. The finite PR731 authority admits only the corresponding contract test in addition to its existing locked paths and records this single reviewed configuration delta; inherited required/critical checks and every false production/mutation/secret grant remain intact.

Read-only provider discovery identifies exactly one Student-Profile project, econovaria/prj_xdyYj6NclqUD8XwTrXX6ueXJseV9 in team_PRsNkw4DHrGsUHl6ikKw2XyJ, with a GitHub link to kohnerbouchard-star/Student-Profile. However, get_project returns only a summary and omits rootDirectory and configuration override settings. get_deployment(withGitRepoInfo=true) also omits those fields. Therefore absence of a provider override has NOT been established by these tools. This candidate is prepared for review without a ref move; publication remains held for that exact missing read-only evidence, not for additional permission. No provider setting, branch, protected environment, live workflow or deployment has been changed.

Focused Node22.23.1 qualification passes78 cases across strict staging-suffix, release-target, Vercel Git release, Player authority and recovery contracts. Conservative event/path review records32 potential PR/main source workflow matches, zero direct pushes for the original branch, and one unrelated workflow_run subscriber to the web-session release orchestrator. Every matched protected-environment/live/publication job requires manual dispatch; all workflow bytes and active release requests remain main-identical. Strict source scope, original/main ancestry and final Roster pair equality remain required on the final review object. No fresh hosted CI can be claimed until a permitted source ref update.
