# Econovaria validation on GitHub Actions

## Running and interpreting checks

PRs and main pushes use four stable results. Configure the main ruleset to require all four from the GitHub Actions app after the PR has demonstrated each result and the workflow definitions are on main. Keep existing provider checks and CodeQL. Check exact context names on the commit before enforcing them.

| Check | Evidence |
| --- | --- |
| Release pipeline source gate | Source suite, generated workflow equality, routing tests, backend checks and required disposable replay |
| Domain validation gate | Selected source, native database and Marketplace jobs |
| Browser validation gate | Selected standalone, connected and browser jobs |
| Security validation gate | Supply chain checks and applicable dependency review |

The plan is printed in the scope job summary. For manual checks, dispatch **Domain validation** with a suite ID below. Banking FX and other PR-bound suites still require the open PR number and its complete current head SHA. The release_gate option applies to Button Action Coverage. Dispatch of an unknown suite, a retired recovery stub or a suite lacking required inputs fails. The dispatcher cannot invoke a release workflow. Keep operator recovery separate from synthetic tests.

## Maintaining suites

Edit the reviewed suites in `config/ci/suites/`. They are compiler inputs. GitHub only executes the generated files under `.github/workflows/`. Use Python 3 with PyYAML 6.0.3. Commit the resulting catalog and workflows together.

```sh
python3 -B scripts/ci/compile.py --write
python3 -B scripts/ci/compile.py
python3 -B -m unittest discover -s scripts/ci -p 'test_*.py'
node scripts/release-pipeline/workflow-inventory.mjs --write-doc
node scripts/release-pipeline/workflow-inventory.mjs --check
node --test scripts/workflow-action-pinning.test.mjs scripts/release-pipeline/workflow-inventory.test.mjs
```

Dependabot monitors the handwritten Actions owners weekly. The six generated files are excluded from direct updates. The routing tests require every generated external action and its exact SHA to appear in a monitored workflow. For an update, review the proposed upstream revisions, update the matching compiler pins and suite references (including full SHA assertions), then regenerate and run the checks above. If a new action has no monitored owner, keep the corresponding output monitored until its source is covered. Never accept edits to generated jobs alone.

PRs run on open, synchronize and reopen. The only selectors for draft state changes belonged to closed [PR 671](https://github.com/kohnerbouchard-star/Student-Profile/pull/671) and merged [PR 1005](https://github.com/kohnerbouchard-star/Student-Profile/pull/1005). Changing the review state of a tested commit does not reschedule the regression suites. Use a rerun for the same commit when necessary.

The scope job reads the complete Git diff, including deletions, ordered exclusions, renames, and suite changes. An unchanged move from a historical workflow path to its matching suite is a relocation. A modified suite selects its own jobs. Source, database, browser and connected callers are limited to selected IDs. The result jobs reject missing or unexpected groups, duplicate selected IDs and incomplete or extra execution. Distinct journeys retain their own fixtures. The shared Player browser job runs the Business banking surface through the loans-lifecycle script in npm run verify. CI checks that the five retained commands each run once before Chromium. Store replay uses the redacted diagnostics path and keeps public-key repair tests. Released validation results are bound to the commit tested. No database state crosses jobs.

The PR 657 payroll writer and the unavailable manual account recovery stub have been removed from the suite inputs. Payroll contracts, the deterministic inventory comparison, backend typechecks and account recovery contracts remain selected. The obsolete exchange-calendar writer has no replacement write path. Branch hygiene uses a separate permission and verifies the branch before cleanup. Marketplace verification has read permissions. A separate job publishes its result without checking out PR code.

The catalog preserves the 103 consolidated inputs. The additional Task 9 mixed workload runs only on the reviewed branch of [PR #1131](https://github.com/kohnerbouchard-star/Student-Profile/pull/1131). Its [native restart proof](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50683462827/job/156394202856) covers the frozen disposable source. It has no manual, main, hosted database or deployment trigger.

## Rollout and recovery

The main-only ruleset request is in `config/ci/main-checks.json`. It is inert in the repository. Use the GitHub CLI with read access to run `python3 -B scripts/ci/check_rollout.py`. It verifies the four checks against the exact current main commit and every open PR to main, including app ID 15368. It stops on ambiguous or missing results, outstanding checks, a changed snapshot or an existing ruleset with the same name. Update pre-migration PRs through their owners and resolve failures before activation.

Only after the preflight passes on merged definitions and the owner approves activation, an administrator can create this separate rule with `gh api --method POST repos/kohnerbouchard-star/Student-Profile/rulesets --input config/ci/main-checks.json`. Save the returned ID. Verify the four required contexts using `gh api repos/kohnerbouchard-star/Student-Profile/rules/branches/main`. Do not replace release/candidate or any other existing rules. If the check names need to change, coordinate the protection change before removing the producers.

Compare scope summaries and runner times on representative application, browser, database and documentation PRs. Require each selected suite to finish. Keep staging acceptance, caller controls, independent backup verification and production approval in the release runbook. If routing fails, fix the catalog and regenerate. For a rollback revert the consolidation commit set together and refresh Roster source references. Never recover by manually deploying SQL or exposing hosted credentials to a validation workflow.

## Dispatchable suite IDs

- `admin-browser-e2e`
- `admin-bundle-audit`
- `admin-business-supervision`
- `admin-v2-attendance`
- `admin-v2-contracts`
- `admin-v2-messages`
- `admin-v2-news-events`
- `admin-v2-players`
- `admin-v2-settings-check`
- `backup-restore-contract`
- `banking-fx-clearing-v1`
- `beta-e2e-pilot`
- `beta-security-contract`
- `business-common-equity`
- `business-economy-v2`
- `business-financial-market`
- `business-financial-reporting`
- `business-manufacturing-classroom-load-isolation-v2`
- `business-multicurrency-treasury-v1`
- `business-player-store-cutover-v2`
- `business-player-store-fx-final-v2`
- `business-primary-ipo`
- `business-store-atomic-settlement-v2`
- `business-store-sales-convergence-v2`
- `business-timed-manufacturing-v2`
- `business-workforce-payroll-v2`
- `button-action-coverage`
- `configurable-stock-market-timezone-v1`
- `economic-asset-core-v2`
- `economic-balance-exploit-lab`
- `environment-neutral-browser`
- `exchange-calendar-runtime-v1`
- `full-financial-markets-expansion`
- `game-creation-provisioning`
- `incident-readiness`
- `legacy-runtime-retirement-audit`
- `marketplace-preconvergence`
- `multicurrency-funding-core-v1`
- `multicurrency-marketplace-funding-v1`
- `multicurrency-stock-funding-v1`
- `multicurrency-store-funding-v1`
- `observability-performance`
- `player-button-click-safety`
- `player-multiplayer-load-e2e`
- `player-response-privacy`
- `player-roster-import`
- `progression-runtime-v1`
- `ref-010-access-reset-qualification`
- `ref-014-settings-qualification`
- `repository-quality`
- `roster-connected-e2e`
- `runtime-stabilization-onboarding`
- `vercel-deployment-contract`
- `world-runtime`
