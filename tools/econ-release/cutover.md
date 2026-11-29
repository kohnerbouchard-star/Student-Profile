# Econovaria cutover and retirement

`cutover-matrix.csv` is the unmodified 191-row audit for main `3b4d70093b15d178ecb343d964b0f441de4fe042`. The plan command reads immutable Git objects and emits a decision, source artifact dependencies and individual retirement conditions for every audited path. It requires Python 3.10+, PyYAML and local Git history containing the audited commit. The publisher fence requires only Python, OpenSSH and an independently provisioned public signer policy.

```sh
python3 tools/econ-release/cutover.py plan --repo . --candidate "$CANDIDATE_SHA" > cutover-plan.json
jq -r '.paths[] | select(.recommendation == "DELETE") | [.path, .conditions] | @tsv' cutover-plan.json
python3 tools/econ-release/cutover_parity.py --repo . --matrix tools/econ-release/cutover-matrix.csv
python3 tools/econ-release/cutover.py legacy-publisher-patch --repo . forward
python3 tools/econ-release/recovery.py publisher-patch forward
python3 tools/econ-release/recovery.py publisher-patch reverse
python3 tools/econ-release/cutover.py legacy-publisher-patch --repo . reverse
```

A source comparison exits 3 on a changed legacy workflow, referenced support or scheduling source, legacy publisher change, ambiguous observer or broken local caller. Review changes required by the eventual switch in its own controlled operation. Exit 0 records the source inventory. Authorization stays with the protected release system and the owner.

## Single publisher switch

1. Preserve the exact source ref, hosted settings, deployment and Business inverse. Verify recovery against each independent database, worker and frontend state. Keep ongoing PR, merge-group, security, game schedules and protected maintenance lanes operational.
2. Run the new Verify beside existing producers. Observe equivalent positive, failing, cancelled and applicable-skipped runs. Resolve artifact producers by workflow path, run ID, attempt, source, event, artifact ID and digest. Retain existing required checks during the comparison.
3. Create and verify distinct protected target refs, review policies, deployment identities and dedicated Vercel targets. Freeze and drain normal publications for the target. Preserve the static and evidence jobs in `.github/workflows/production-git-release.yml`. Disarm its `publish-release-branch` job's write authority and the Vercel Git integration on `refs/heads/release/production` for the production switch. Check manual clients, deployment hooks and credentials held outside GitHub. For staging, observe only its dedicated project and queue.
4. Verify enforced exclusive grants on the target and test denial for a second publisher. In the controlled window switch to `Verify`'s job `Econovaria required result` bound to its expected GitHub App and protected scope. Re-read effective branch rules and both environment policies. Open the new writer after admission passes. Each target's normal workflow is listed in `.switch.newWriters` in the plan output.
5. Observe real successful post-switch executions and the agreed fallback window. The matrix retains 107 capabilities and their checks. Its 71 suspensions retain source for recovery and require individual conditions to be met before disabling. Review the 13 deletion candidates individually. Disarm path-triggered launchers before editing them. Keep the two canonical discovery wrappers together. Never include a KEEP or SUSPEND path in a deletion set.

The Git and Vercel routing diffs form one source switch. The companion contract now checks the disabled legacy job, read-only permission, absence of a Git push and the three disabled Git routing refs. Apply their inverses together only after independently fencing the new publisher and reconciling target state.

The parent owns live policy changes, grants, publication and post-switch review. The checker prints plans and verifies evidence without mutating the repository or a hosted service.

## Owner export and publication fence

Use an authenticated control-plane collector or a verified owner export. The signing principal is `econovaria-cutover-owner`, with the OpenSSH signature namespace `econovaria-cutover-v1`. Configure the SHA-256 of the allowed-signers file independently in protected policy. An exported document, its signature and its accompanying key cannot establish their own trust. Keep provider observation bytes in the owner's restricted evidence store. The signature binds their SHA-256 references to the exact projection. Validate the provider records there before signing. Never include credentials, tenant rows, authentication payloads or SQL output.

The publisher fence binds its observation to a target, release package SHA-256 and trusted workflow control revision. It checks the signed snapshot on entry and can be rechecked before a privileged action. The database writer independently locks and revalidates the target ledger. Enforce target-side credential isolation throughout the operation. Signer policy alone cannot revoke an old grant.

```sh
python3 tools/econ-release/cutover.py fence \
  --environment "$TARGET" --control-sha "$CONTROL_SHA" --package-id "$PACKAGE_SHA256" \
  --export "$OWNER_EXPORT" --signature "$OWNER_SIGNATURE" \
  --allowed-signers "$PUBLIC_SIGNER_POLICY" --trust-digest "$PROTECTED_SIGNER_POLICY_SHA256"
```

The signed JSON uses the following fields.

| Field | Required value |
|---|---|
| `schema`, `purpose`, `repository` | `econovaria-cutover/v1`, `publisher-fence`, `kohnerbouchard-star/Student-Profile` |
| `controlSha`, `packageId` | Exact Git commit and lowercase SHA-256 of packaged bytes |
| `observedAt`, `expiresAt` | UTC timestamps. The observation must have completed within 15 minutes, and its explicit expiration must still be in the future. Re-observe after expiry. |
| `environment`, `environmentPolicy`, `ref`, `supabaseProject` | Exact target mapping in the plan |
| `githubRepositoryId`, `githubEnvironmentId` | Positive numeric repository and environment IDs from the authenticated GitHub environment export. The deploy job checks the repository against its runtime identity and the environment against the target ID on the actual native approval. |
| `deploymentBranchPolicy`, `deploymentBranchRefs`, `adminBypassAllowed` | Require custom deployment-branch rules with `protected_branches=false`, `custom_branch_policies=true`, one literal full target ref and admin bypass disabled. The ref list must contain every configured branch or tag pattern verbatim with its type prefix. Do not expand wildcards into the branches currently matching. |
| `ownerReviewerIds`, `configuredReviewers` | Exact approved numerical GitHub User IDs and the normalized provider reviewer entries with `type` and `id`. Reject extra users, teams and ambiguous identities. The existing native approval must belong to one of these users on this run and this environment. |
| `vercelTeamId`, `vercelProjectId`, `vercelReleaseHost`, `vercelReleaseAliases` | Effective project and alias set, independently compared to protected target settings. The staging project and aliases must be disjoint from production. |
| `vercelPublishableKeySha256`, `vercelRequiredChecks`, `vercelBuilderImage` | Target public-key digest, owner-observed required deployment check names and immutable approved builder image digest. Compare with protected target configuration. |
| `normalWriterGrants` | Exactly `database-migrations`, `edge-deployments` and `vercel-<environment>-alias`. Each maps to one-element array holding `kohnerbouchard-star/Student-Profile/<workflow path>@<full ref>`. Resolve provider principal IDs and effective policies to these workflow identities in the evidence. |
| `inFlightLegacyWrites`, `queuedLegacyWrites`, `unidentifiedWriteGrants` | Three empty arrays with authenticated observations through the cutoff. These records cover competing release publishers. The exceptional v20 reset-drain evidence remains a separate admission guard. |
| `otherTargetWriterGrants` | Empty list of effective write grants on the opposite database, Edge and Vercel project for this release identity and every credential it can acquire. Resolve team membership and delegated grants in the authenticated other-target-effective-grants export. The other target may retain its own independent publisher. |
| `protectedRef`, `reviewRequired` | Both true on the target |
| `vercelGitProductionEnabled`, `activeProductionDeployHooks` | False and an empty list for **this target's Vercel project**. Staging qualifies its own production-configured build independently of the production project's publisher. |
| `productionFreezeLifted` | Required true for production, backed by release approval evidence |
| `previousRelease` | Last verified target `source`, `edgeInventoryDigest`, `frontendDeployment` and `database` with sourceCount, ledgerSha256 and compatible/maintenance migrationMode |
| `edgeBundles` | Optional map for changed worker slugs. Each binding contains `sourceSha256`, `graphSha256`, `verifyJwt` and independently qualified `bundleSha256`. Omit or use an empty map for a release with no worker change. |
| `observations` | Named SHA-256 digests of authenticated effective-target-grants, other-target-effective-grants, github-branch-and-environment, legacy-queue-and-runs, database-lock-and-grants and vercel-git-and-hooks exports. Production also needs production-freeze-release. |

The isolated test key exists only within disposable test directories. No owner signer, real publisher export, existing v20 settlement evidence or provider authority is shipped.

## Review a proposed deletion diff

```sh
python3 tools/econ-release/cutover.py retire-check --repo . --control-sha "$POST_SWITCH_SHA" \
  --proposed "$REMOVAL_SHA" --path "$AUDITED_DELETE_PATH" \
  --export "$OWNER_EXPORT" --signature "$OWNER_SIGNATURE" \
  --allowed-signers "$PUBLIC_SIGNER_POLICY" --trust-digest "$PROTECTED_SIGNER_POLICY_SHA256"
```

Repeat `--path` for each proposed candidate. Both source revisions must exist locally. The signed `retirement` projection binds the audit digest, exact pre-removal and proposed commits, post-switch required check name and App, GitHub responses, projected consumer resolutions and evidence for every selected path. It uses the same repository, clock and signer policy as the publisher fence.

- Under `effectiveRules`, supply the complete policies for `refs/heads/main`, `refs/heads/release/staging-request` and `refs/heads/release/production`. Each entry needs the observed `head`, `requiredChecks` with context and configured App selection (null for an explicitly unrestricted source), `classicEndpoint` and the four raw response digests for branch, classic, effective-rules and rulesets-including-parents. Accept classic protection or authenticated confirmation of unprotected status. An absent field, HTTP 403 or unsupported route is a hold. The separate `newRequiredCheck` and `requiredContext` must exactly match the required context enforced on main and the confirmed source App.
- Supply the matching pre-switch `previousEffectiveRules` and exact `cutoverFromSha`. Each pre/post policy has an `otherRulesDigest` covering non-status policy, including bypasses, required workflows and merge queue. `ruleTransitions` for each ref lists `removedChecks` with previous and replacement identity plus positive, failure, applicable cancel/skip and source/event parity evidence digests. Any changed non-status policy needs `otherRulesChangeEvidence`. Only the new staging carrier may have authenticated pre-switch absence.
- Under `retirements`, key by the exact path. Each record binds `preRemovalBlob`, `conditionDigest`, `auditedImpactDigest`, `sourceImpactDigest`, `reviewedHistoricalReferences` (path to exact blob), empty `unresolvedConsumers` and individual observation digests for historical-disposition, external-consumers, artifact-contracts, statuses-and-schedules, recovery-and-runbooks, trigger-disarmed, successful-post-switch-runs and fallback-completed. `auditSha256` and `proposedSha` are top-level fields.
- Under `artifactResolutions`, reconcile every unresolved selector and every reader matching a retiring source in the original audit and the pre-removal source. Keys are SHA-256 of the canonical reader record from the inventory. Each entry needs `evidenceDigest`. For `disposition: resolved`, give `producerRepository`, `producerPath`, `producerSource`, `runId`, `attempt`, `artifactId` and `artifactDigest`. A retired consumer must be absent from the proposed source. An inactive consumer requires empty `activeSelectors` and its `disabledTriggerEvidence` digest.
- `companionChanges` must exactly list the before/after Git blob IDs of any file changed alongside the wrappers. Permit only existing, directly referring source or documentation that needs a coordinated update. Publish independent supporting changes before the removal review.
- Compare both Git trees, check surviving callers and observers, review all residual historical textual references and refuse executable references to removed wrappers. Source grep and YAML inspection alone cannot identify arbitrary external callers. The signed owner evidence supplies those observations.

The exact baseline contains 319 job templates, 154 artifact uploads, 37 explicit download steps, two attestation steps, two shell downloads, one cross-workflow completion observer and nine custom status names. Eighteen download steps need runtime selector resolution. The owner-side export of effective rules and classic protection remains outstanding. Source tests and the branch summary cannot close that gate.
