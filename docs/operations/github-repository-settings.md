# Required GitHub repository settings

These are review targets for `kohnerbouchard-star/Student-Profile`. Verify the
effective rules in GitHub before changing anything.

## Main branch ruleset

The [main-only request](../../config/ci/main-checks.json) adds four required
checks from GitHub Actions app `15368`. Run `python3 -B scripts/ci/check_rollout.py`
with read access. Each check must succeed exactly once for current `main`
and every open PR head targeting it. Resolve failures or missing producers
before requesting activation.

Follow the [rollout procedure](ci-validation.md#rollout-and-recovery).
After a successful preflight and explicit owner approval, an administrator
can add the rule and verify its effective contexts. Preserve existing reviews,
CodeQL, provider checks and the `release/candidate` ruleset.

## Separate repository policy recommendations

These settings require their own review. The four-check request does not
configure them.

- require a pull request before merging;
- require one approval and CODEOWNERS review for matched critical paths;
- dismiss stale approvals when new commits are pushed;
- require conversation resolution;
- require branches to be up to date before merge;
- block force pushes and branch deletion;
- restrict direct pushes to the production/release owner;
- allow emergency bypass only for the documented incident role, with audit;
- prefer squash merge for bounded feature branches.

## Repository merge settings

- enable automatic deletion of head branches after merge as a second layer
  behind `.github/workflows/branch-hygiene.yml`;
- keep squash merge enabled;
- disable merge commits after current stacked-branch work is complete if linear
  history is adopted;
- enable vulnerability alerts, Dependabot security updates, secret scanning,
  push protection, and private-vulnerability reporting where available;
- restrict Actions to trusted actions and require approval for first-time
  external contributors.

## Protected release environments

The release pipeline uses protected `staging` and `production` environments.
Keep development credentials and synthetic fixtures separate.

`staging`:

- require a named reviewer;
- restrict deployment branches to `main`;
- use staging-only Supabase and frontend identities;
- use synthetic data only;
- retain deployment history;
- configure a rollback owner;
- verify the successful Release Pipeline CI attempt and native artifact for the exact current main commit before approving Deploy Staging.

`production`:

- require a named reviewer and prevent self-approval where supported;
- restrict deployment branches to `main`;
- use production-only Supabase and frontend identities;
- retain deployment history and maintenance-window evidence;
- require a rollback owner through the observation window;
- require the successful protected staging run, exact candidate identity and
  connected Player and Admin acceptance before approving promotion.

Use the [release environment setup](release-pipeline.md#environment-setup)
for the required protected inputs. Scope each credential to its intended
environment and keep validation jobs free of hosted credentials.

Do not put secret values in repository variables, manifests, pull requests,
workflow output, logs, or evidence. These GitHub environments are release
controls; they are not substitutes for separate Supabase projects, frontend
targets, credentials, and data policies.
