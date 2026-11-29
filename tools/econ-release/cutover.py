#!/usr/bin/env python3
"""Inspect the audited switch, validate an owner's publisher fence or check a retirement diff.

Reads committed source, signed owner observations and public keys. Has no mutation command.
"""
import argparse
import csv
import difflib
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

try:
    import cutover_parity as parity
    SourceError = parity.GuardError
except ModuleNotFoundError as error:
    if error.name != "yaml":
        raise
    parity = None
    SourceError = ValueError


DIRECTORY = Path(__file__).resolve().parent
MATRIX = DIRECTORY / "cutover-matrix.csv"
MATRIX_DIGEST = "e34b6be2dbf48af8098e085400a7c06a569cb6d79345c5c15f58c9980fe838fb"
REPOSITORY = "kohnerbouchard-star/Student-Profile"
TARGETS = {
    "staging": ("eecvbssdvarfcykcfrny", "refs/heads/release/staging-request", ".github/workflows/econ-release-staging.yml"),
    "production": ("cgiukdjwicykrmtkhudh", "refs/heads/main", ".github/workflows/econ-release-production.yml"),
}
GIT_PUBLISHER = ".github/workflows/production-git-release.yml"
DISCOVERY_PAIR = {
    ".github/workflows/production-canonical-source-run-discovery-contract.yml",
    ".github/workflows/production-canonical-source-run-discovery.yml",
}
OWNER = "econovaria-cutover-owner"
SIGNATURE_NAMESPACE = "econovaria-cutover-v1"
FRESHNESS = timedelta(minutes=15)
DIGEST = re.compile(r"[a-f0-9]{64}")
SHA = re.compile(r"[a-f0-9]{40}")
HOST = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9]{1,62}")
PRODUCTION_TEAM = "team_PRsNkw4DHrGsUHl6ikKw2XyJ"
PRODUCTION_PROJECT = "prj_xdyYj6NclqUD8XwTrXX6ueXJseV9"
PRODUCTION_ALIASES = {"econovaria.com", "www.econovaria.com"}
DEPLOYMENT = re.compile(r"dpl_[A-Za-z0-9]+")
WORKFLOW = re.compile(r"\.github/workflows/[a-zA-Z0-9_.-]+\.ya?ml")


def require(test, message):
    if not test:
        raise ValueError(message)


def matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def auditable_json(pairs):
    obj = {}
    for key, value in pairs:
        require(key not in obj, "duplicate JSON member")
        obj[key] = value
    return obj


def utc(value):
    require(isinstance(value, str) and value.endswith("Z"), "expected UTC timestamp ending in Z")
    result = datetime.fromisoformat(value.removesuffix("Z") + "+00:00")
    return result


def verified_export(args, purpose):
    # The signer file digest must come from a trusted policy outside the package/dispatch.
    # Snapshot bytes and key bytes are used once to avoid a check/read race.
    signers = args.allowed_signers.read_bytes()
    raw = args.export.read_bytes()
    require(matches(DIGEST, args.trust_digest), "missing protected signer policy fingerprint")
    require(hashlib.sha256(signers).hexdigest() == args.trust_digest, "public signer policy fingerprint mismatch")
    with tempfile.TemporaryDirectory(prefix="econovaria-public-signature-") as tmp:
        key = Path(tmp) / "allowed_signers"
        key.write_bytes(signers)
        verified = subprocess.run([
            "ssh-keygen", "-Y", "verify", "-f", str(key), "-I", OWNER,
            "-n", SIGNATURE_NAMESPACE, "-s", str(args.signature.resolve()),
        ], input=raw, capture_output=True)
    require(verified.returncode == 0, "owner signature failed")
    doc = json.loads(raw, object_pairs_hook=auditable_json)
    require(isinstance(doc, dict) and doc.get("schema") == "econovaria-cutover/v1", "wrong evidence schema")
    require(doc.get("purpose") == purpose and doc.get("repository") == REPOSITORY, "wrong evidence scope")
    require(matches(SHA, args.control_sha) and doc.get("controlSha") == args.control_sha, "wrong control revision")
    observed = utc(doc.get("observedAt"))
    now = datetime.now(timezone.utc)
    require(observed <= now < min(utc(doc.get("expiresAt")), observed + FRESHNESS), "stale or future owner observation")
    return doc


def audit_rows():
    require(hashlib.sha256(MATRIX.read_bytes()).hexdigest() == MATRIX_DIGEST, "audit matrix digest mismatch")
    with MATRIX.open(encoding="utf-8-sig", newline="") as f:
        return {r["File"]: r for r in csv.DictReader(f)}


def projected_receipts(values, needed):
    require(isinstance(values, dict) and set(values) == set(needed), "missing or extra provider observation evidence")
    for key, digest in values.items():
        require(matches(DIGEST, digest), f"invalid provider export digest for {key}")


def vercel_target(doc, environment):
    team = doc.get("vercelTeamId")
    project = doc.get("vercelProjectId")
    host = doc.get("vercelReleaseHost")
    aliases = doc.get("vercelReleaseAliases")
    require(matches(re.compile(r"team_[A-Za-z0-9]+"), team) and matches(re.compile(r"prj_[A-Za-z0-9]+"), project),
            "invalid Vercel team/project identity")
    require(isinstance(aliases, list) and aliases and all(matches(HOST, x) for x in aliases)
            and len(set(aliases)) == len(aliases) and host in aliases, "invalid Vercel host/alias set")
    require(matches(DIGEST, doc.get("vercelPublishableKeySha256")), "missing Vercel publishable-key fingerprint")
    require(matches(re.compile(r"ghcr\.io/[a-z0-9.-]+/[a-z0-9._/-]+@sha256:[a-f0-9]{64}"), doc.get("vercelBuilderImage")),
            "missing immutable builder image")
    checks = doc.get("vercelRequiredChecks")
    require(isinstance(checks, list) and all(isinstance(check, str) and check.strip() == check and check for check in checks)
            and len(checks) == len(set(checks)), "invalid Vercel required deployment checks")
    if environment == "production":
        require(team == PRODUCTION_TEAM and project == PRODUCTION_PROJECT and host == "www.econovaria.com"
                and set(aliases) == PRODUCTION_ALIASES, "wrong production Vercel target")
    else:
        require(project != PRODUCTION_PROJECT and not set(aliases).intersection(PRODUCTION_ALIASES),
                "staging overlaps production Vercel project or aliases")


def edge_bundles(doc):
    bundles = doc.get("edgeBundles", {})
    require(isinstance(bundles, dict), "invalid Edge bundle inventory")
    for slug, row in bundles.items():
        require(isinstance(slug, str) and re.fullmatch(r"[a-z0-9][a-z0-9_-]*", slug), "invalid Edge function slug")
        require(isinstance(row, dict) and set(row) == {"sourceSha256", "graphSha256", "verifyJwt", "bundleSha256"}
                and type(row["verifyJwt"]) is bool and all(matches(DIGEST, row[key])
                    for key in ("sourceSha256", "graphSha256", "bundleSha256")), "invalid Edge bundle qualification")
    return bundles


def github_target_policy(doc, ref):
    for key in ("githubRepositoryId", "githubEnvironmentId"):
        require(type(doc.get(key)) is int and doc[key] > 0, "missing numeric GitHub repository or environment identity")
    require(doc.get("adminBypassAllowed") is False, "environment permits administrator bypass or bypass state is unknown")
    mode = doc.get("deploymentBranchPolicy")
    require(isinstance(mode, dict) and set(mode) == {"protected_branches", "custom_branch_policies"}
            and mode["protected_branches"] is False and mode["custom_branch_policies"] is True
            and doc.get("deploymentBranchRefs") == [ref], "deployment policy must match only the exact target branch")
    owners = doc.get("ownerReviewerIds")
    require(isinstance(owners, list) and owners and all(type(user_id) is int and user_id > 0 for user_id in owners)
            and len(set(owners)) == len(owners), "invalid owner reviewer identity list")
    actual = doc.get("configuredReviewers")
    require(isinstance(actual, list) and len(actual) == len(owners) and all(
        isinstance(reviewer, dict) and set(reviewer) == {"type", "id"} and reviewer["type"] == "User"
        and type(reviewer["id"]) is int for reviewer in actual), "GitHub environment reviewer type or coverage mismatch")
    require({reviewer["id"] for reviewer in actual} == set(owners), "environment reviewers differ from approved owner IDs")
    return {key: doc[key] for key in ("githubRepositoryId", "githubEnvironmentId", "ownerReviewerIds",
                                     "deploymentBranchRefs", "adminBypassAllowed")}


def fence(args):
    doc = verified_export(args, "publisher-fence")
    environment = args.environment
    project, ref, workflow = TARGETS[environment]
    require(doc.get("environment") == environment and doc.get("supabaseProject") == project, "target mismatch")
    require(matches(DIGEST, args.package_id) and doc.get("packageId") == args.package_id, "package mismatch")
    require(doc.get("ref") == ref and doc.get("environmentPolicy") == f"econovaria-release-{environment}", "environment policy mismatch")
    github = github_target_policy(doc, ref)
    vercel_target(doc, environment)
    principal = f"{REPOSITORY}/{workflow}@{ref}"
    surfaces = {"database-migrations", "edge-deployments", f"vercel-{environment}-alias"}
    receipts = {"effective-target-grants", "other-target-effective-grants", "github-branch-and-environment", "legacy-queue-and-runs", "database-lock-and-grants"}
    if environment == "production":
        receipts.add("production-freeze-release")
        require(doc.get("productionFreezeLifted") is True, "production freeze still held")
    receipts.add("vercel-git-and-hooks")
    require(doc.get("vercelGitProductionEnabled") is False and doc.get("activeProductionDeployHooks") == [],
            "another Vercel Git/hook publisher remains for the target project")
    grants = doc.get("normalWriterGrants")
    require(isinstance(grants, dict) and set(grants) == surfaces, "incomplete or additional write surfaces")
    for surface in surfaces:
        require(grants[surface] == [principal], f"competing or missing writer for {surface}")
    require(doc.get("inFlightLegacyWrites") == [] and doc.get("queuedLegacyWrites") == [], "legacy write still active or queued")
    require(doc.get("unidentifiedWriteGrants") == [], "unidentified target write grant")
    require(doc.get("otherTargetWriterGrants") == [], "release identity has an unresolved or effective write grant on the other target")
    require(doc.get("protectedRef") is True and doc.get("reviewRequired") is True, "target policy lacks protection or review")
    previous = doc.get("previousRelease")
    require(isinstance(previous, dict) and matches(SHA, previous.get("source"))
            and matches(DIGEST, previous.get("edgeInventoryDigest"))
            and matches(DEPLOYMENT, previous.get("frontendDeployment")), "missing immutable prior target observation")
    db = previous.get("database")
    require(isinstance(db, dict) and type(db.get("sourceCount")) is int and db["sourceCount"] >= 0
            and matches(DIGEST, db.get("ledgerSha256")) and db.get("migrationMode") in {"compatible", "maintenance"},
            "missing reviewed target ledger or migration class")
    projected_receipts(doc.get("observations"), receipts)
    return {"fence": "OWNER_OBSERVED_EXCLUSIVE", "environment": environment, "controlSha": args.control_sha,
            "packageId": args.package_id, "observedAt": doc["observedAt"], "previousRelease": previous, "edgeBundles": edge_bundles(doc), **github,
            **{k: doc[k] for k in ("vercelTeamId", "vercelProjectId", "vercelReleaseHost", "vercelReleaseAliases",
                                    "vercelPublishableKeySha256", "vercelRequiredChecks", "vercelBuilderImage")}}


def source_impact(base, path):
    uploads = [x for x in base["workflows"][path]["artifacts"] if x["role"] in {"upload", "attest"}]
    downloads = base["artifact_downloads"] + base["shell_download_mentions"]
    consumers = [x for x in downloads if any(p["path"] == path for p in x["matching_source_uploads"])]
    return {
        "producedArtifacts": uploads, "matchingConsumerSteps": consumers,
        "workflowRunObservers": [x for x in base["workflow_run_observers"] if path in x["matching_source_paths"]],
        "callers": [x for x in base["workflow_call_sites"] if x["local_target"] == path],
        "trackedMentions": base["tracked_literal_workflow_filename_mentions"].get(path, []),
    }


def plan(args):
    rows = audit_rows()
    baseline = parity.inventory(parity.Tree(args.repo, parity.BASE), MATRIX)
    proposed = parity.Tree(args.repo, args.candidate)
    require(proposed.run("merge-base", parity.BASE, args.candidate).strip() == parity.BASE, "candidate lacks audited baseline")
    shadow = parity.inventory(proposed, extra_targets=baseline["workflows"])
    shadow["direct_workflow_source_blobs"].update({
        path: proposed.path_blobs[path][1] if path in proposed.path_blobs else None
        for path in baseline["direct_workflow_source_blobs"]
    })
    comparison = parity.compare(baseline, shadow)
    paths = []
    for path, row in rows.items():
        impact = source_impact(baseline, path)
        condition = row["Required cutover evidence"]
        paths.append({"path": path, "recommendation": row["Recommendation"], "action": row["Cutover action"],
                      "replacement": row["Replacement or dependency"], "conditions": condition,
                      "conditionDigest": hashlib.sha256(condition.encode()).hexdigest(), "sourceImpact": impact,
                      "auditedImpactDigest": parity.digest(impact),
                      "sourceImpactDigest": parity.digest(source_impact(shadow, path)) if path in shadow["workflows"] else None})
    return {
        "baseline": parity.BASE, "candidate": args.candidate, "matrixSha256": MATRIX_DIGEST, "counts": baseline["counts"],
        "parity": comparison, "paths": paths,
        "unresolvedArtifactConsumers": {parity.digest(x): x for x in baseline["artifact_downloads"] + baseline["shell_download_mentions"]
                                        if not x["matching_source_uploads"]},
        "switch": {
            "retainDuringShadow": "All 191 workflow files, job identities and existing provider control states.",
            "reviewLegacyWriterDiff": "python3 tools/econ-release/cutover.py legacy-publisher-patch --repo . forward",
            "legacyPublisherJob": GIT_PUBLISHER + "#publish-release-branch",
            "disarmVercelGit": {"path": "vercel.json", "git.deploymentEnabled.release/production": False},
            "requiredResult": {"workflow": ".github/workflows/econ-release-verify.yml", "context": REQUIRED_CONTEXT,
                               "appId": "resolve from verified GitHub effective rules and source run"},
            "reviewRoutingDiff": "python3 tools/econ-release/recovery.py publisher-patch forward",
            "reviewInverseDiff": "python3 tools/econ-release/recovery.py publisher-patch reverse",
            "newWriters": {k: {"project": v[0], "ref": v[1], "path": v[2], "environment": f"econovaria-release-{k}"}
                           for k, v in TARGETS.items()},
            "switchOrder": [
                "Archive the immutable baseline, owner-exported settings and an independently rehearsed inverse.",
                "Compare exact PR and merge-group success/failure/cancel/skip and all observed legacy artifact consumers.",
                "Provision exact protected target refs, reviewers and isolated identities with new writer admission closed.",
                "Freeze normal publishing, drain and inspect active/queued jobs, disable legacy normal writer grants and Vercel Git production publishing.",
                "Reobserve exclusive target writers and switch required check context plus expected GitHub App in the reviewed window.",
                "Open the new writer only on its approved ref, verify first hosted results and retain the fallback window.",
                "Review only audited DELETE candidates separately after the fallback and consumer clearance.",
            ],
        },
        "retirementAuthorized": False,
        "hostedEvidenceNeeded": ["effective branch rules and classic protection", "status source Apps, refs and environments",
            "provider identities and queues", "post-switch successful runs and inverse", "per-path consumer evidence"],
    }


def rule_ids(policy, allow_missing_ref):
    require(isinstance(policy, dict), "missing branch policy")
    projected_receipts(policy.get("responses"), {"branch", "classic", "effective-rules", "rulesets-including-parents"})
    require(matches(DIGEST, policy.get("otherRulesDigest")), "missing non-status policy observation")
    if policy.get("classicEndpoint") == "authenticated-ref-absent":
        require(allow_missing_ref and policy.get("head") is None and policy.get("requiredChecks") == [],
                "unexpected missing branch in policy export")
        return set()
    require(policy.get("classicEndpoint") in {"protected", "authenticated-unprotected"}, "classic protection unverified")
    require(matches(SHA, policy.get("head")) and isinstance(policy.get("requiredChecks"), list), "branch policy incomplete")
    ids = set()
    for check in policy["requiredChecks"]:
        require(isinstance(check, dict) and set(check) == {"context", "appId"} and isinstance(check["context"], str)
                and check["context"].strip() and (check["appId"] is None or type(check["appId"]) is int and check["appId"] > 0),
                "invalid required check source; normalize explicit any-App selection to null")
        identity = (check["context"], check["appId"])
        require(identity not in ids, "duplicate required check identity")
        ids.add(identity)
    return ids


def attest_rules(doc, control):
    scopes = {"refs/heads/main", TARGETS["staging"][1], "refs/heads/release/production"}
    old, current, transitions = (doc.get(k) for k in ("previousEffectiveRules", "effectiveRules", "ruleTransitions"))
    require(all(isinstance(mapping, dict) and set(mapping) == scopes for mapping in (old, current, transitions)),
            "effective branch policy coverage incomplete")
    require(matches(SHA, doc.get("cutoverFromSha")), "missing pre-switch source")
    for ref in scopes:
        before = rule_ids(old[ref], ref == TARGETS["staging"][1])
        after = rule_ids(current[ref], False)
        change = transitions[ref]
        require(isinstance(change, dict) and isinstance(change.get("removedChecks"), list), "missing required-check transition")
        removed = set()
        for migration in change["removedChecks"]:
            prior = migration["previous"]
            replacement = migration["replacement"]
            identity = (prior["context"], prior["appId"])
            require(identity not in removed and (replacement["context"], replacement["appId"]) in after,
                    "replacement check absent or duplicated")
            projected_receipts(migration.get("observations"), {"old-and-new-positive", "old-and-new-failure",
                                                                "applicable-cancel-and-skip", "triggers-and-source-app"})
            removed.add(identity)
        require(removed == before - after, "previously required check disappeared without a reviewed replacement")
        if old[ref]["otherRulesDigest"] != current[ref]["otherRulesDigest"]:
            require(matches(DIGEST, change.get("otherRulesChangeEvidence")), "unreviewed change to non-status rules")
        if ref == "refs/heads/main":
            require(old[ref]["head"] == doc["cutoverFromSha"] and current[ref]["head"] == control,
                    "wrong pre/post-switch main policy revisions")
            expected = doc.get("newRequiredCheck")
            require(isinstance(expected, dict) and type(expected.get("appId")) is int and expected["appId"] > 0
                    and expected.get("context") == doc.get("requiredContext") == REQUIRED_CONTEXT
                    and (REQUIRED_CONTEXT, expected["appId"]) in after, "new required status and expected GitHub App not active")


# The new check job name must agree with the verified workflow and owner-side branch rule.
REQUIRED_CONTEXT = "Econovaria required result"


def reconcile_artifact_readers(doc, inventories, proposed, selected):
    # Unresolved selectors can be supplied by any producer. Require a concrete
    # owner-observed disposition for each one, plus matches to a retiring producer.
    readers = {}
    for inventory in inventories:
        for reader in inventory["artifact_downloads"] + inventory["shell_download_mentions"]:
            sources = reader["matching_source_uploads"]
            if not sources or any(row["path"] in selected for row in sources):
                readers[parity.digest(reader)] = reader["consumer"]
    outcomes = doc.get("artifactResolutions")
    require(isinstance(outcomes, dict) and set(outcomes) == set(readers), "artifact consumer evidence incomplete")
    for fingerprint, consumer in readers.items():
        value = outcomes[fingerprint]
        require(isinstance(value, dict) and matches(DIGEST, value.get("evidenceDigest")), "missing artifact reader evidence")
        if value.get("disposition") == "consumer-retired":
            require(consumer not in proposed["workflows"], "artifact consumer still exists")
        elif value.get("disposition") == "inactive":
            # Owner observation covers inactive/abandoned triggers which have no run artifact.
            require(value.get("activeSelectors") == [] and matches(DIGEST, value.get("disabledTriggerEvidence")),
                    "inactive artifact selector not accounted for")
        else:
            require(value.get("disposition") == "resolved" and matches(SHA, value.get("producerSource"))
                    and matches(DIGEST, value.get("artifactDigest")), "producer artifact unresolved")
            for key in ("runId", "attempt", "artifactId"):
                require(type(value.get(key)) is int and value[key] > 0, "unresolved artifact run/attempt/ID")
            require(isinstance(value.get("producerRepository"), str)
                    and re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", value["producerRepository"])
                    and matches(WORKFLOW, value.get("producerPath")), "invalid observed producer")
            if value["producerRepository"].lower() == REPOSITORY.lower():
                require(value["producerPath"] in proposed["workflows"], "resolved artifact relies on retired producer")


def companion_changes(doc, before, after, selected):
    old = before.path_blobs
    new = after.path_blobs
    changed = {p for p in old.keys() | new.keys() if old.get(p) != new.get(p)} - selected
    companions = doc.get("companionChanges")
    require(isinstance(companions, dict) and set(companions) == changed, "unreviewed change in retirement diff")
    protected = {".github/workflows/econ-release-verify.yml", *(v[2] for v in TARGETS.values())}
    direct_mentions = set()
    for path in selected:
        direct_mentions.update(before.grep_files(re.escape(Path(path).name), ["."]))
    for p in changed:
        require(p in old and p in new and p in direct_mentions and p not in protected
                and not p.startswith(("backend/supabase/", "tools/econ-release/")),
                "retirement companion outside direct workflow references")
        require(old[p][0] == new[p][0] == "100644" or old[p][0] == new[p][0] == "100755",
                "companion file mode changed")
        require(companions[p] == {"before": old[p][1], "after": new[p][1]}, "unreviewed companion blobs")


def retirement(args):
    rows = audit_rows()
    selected = set(args.path)
    require(selected and len(selected) == len(args.path), "duplicate or missing removal")
    require(all(rows.get(p, {}).get("Recommendation") == "DELETE" for p in selected), "path outside audited deletion candidates")
    require(not selected.intersection(DISCOVERY_PAIR) or DISCOVERY_PAIR <= selected, "discovery observer and test must retire together")
    doc = verified_export(args, "retirement")
    require(doc.get("auditSha256") == MATRIX_DIGEST, "wrong audited dispositions")
    require(matches(SHA, args.proposed) and doc.get("proposedSha") == args.proposed, "wrong proposed removal tree")
    attest_rules(doc, args.control_sha)
    before, after = parity.Tree(args.repo, args.control_sha), parity.Tree(args.repo, args.proposed)
    require(before.run("merge-base", parity.BASE, args.control_sha).strip() == parity.BASE, "control lacks audited baseline")
    require(before.run("merge-base", doc["cutoverFromSha"], args.control_sha).strip() == doc["cutoverFromSha"], "wrong cutover lineage")
    require(after.run("merge-base", args.control_sha, args.proposed).strip() == args.control_sha, "unrelated removal tree")
    old_paths = {p for p in before.path_blobs if WORKFLOW.fullmatch(p)}
    new_paths = {p for p in after.path_blobs if WORKFLOW.fullmatch(p)}
    require(old_paths - new_paths == selected, "actual removed workflow set differs from approval")
    companion_changes(doc, before, after, selected)
    reviewed = doc.get("retirements")
    require(isinstance(reviewed, dict) and set(reviewed) == selected, "signed per-file disposition mismatch")
    outputs = {}
    old = parity.inventory(before)
    new = parity.inventory(after, extra_targets=selected)
    baseline = old if before.sha == parity.BASE else parity.inventory(parity.Tree(args.repo, parity.BASE), MATRIX)
    require(old["workflows"][GIT_PUBLISHER]["jobs"]["publish-release-branch"]["definition_sha256"] ==
            parity.digest(parity.yaml.load(switched_publisher(parity.Tree(args.repo, parity.BASE).read(GIT_PUBLISHER)),
                                           Loader=parity.GHActionsLoader)["jobs"]["publish-release-branch"]),
            "legacy publish job has not matched the reviewed disarm")
    from recovery import check_publisher_source
    for inventory in (old, new):
        check_publisher_source({"git": inventory["vercel_git_trigger_source"]}, "release/staging-request")
    verify_path = ".github/workflows/econ-release-verify.yml"
    require(verify_path in old_paths and all(v[2] in old_paths for v in TARGETS.values()), "new workflows absent before retirement")
    required = old["workflows"][verify_path]
    require(required["name"] == "Verify" and sum(j["display_name_template"] == REQUIRED_CONTEXT
                for j in required["jobs"].values()) == 1, "required result source missing or ambiguous")
    require("pull_request" in required["events"] and "merge_group" in required["events"], "required result event missing")
    reconcile_artifact_readers(doc, [baseline, old], new, selected)
    for observer in new["workflow_run_observers"]:
        require(len(observer["matching_source_paths"]) == 1, "dangling workflow_run observer")
    for call in new["workflow_call_sites"]:
        require(call["same_ref_callable"] is not False, "dangling reusable workflow")
    for path in sorted(selected):
        aspect = source_impact(old, path)
        resolution = reviewed[path]
        require(isinstance(resolution, dict), "invalid per-file retirement record")
        require(resolution.get("preRemovalBlob") == before.path_blobs[path][1], "wrong pre-removal file")
        require(resolution.get("conditionDigest") == hashlib.sha256(rows[path]["Required cutover evidence"].encode()).hexdigest(),
                "audited path-specific condition not acknowledged")
        require(resolution.get("auditedImpactDigest") == parity.digest(source_impact(baseline, path)), "audited consumers not reconciled")
        require(resolution.get("sourceImpactDigest") == parity.digest(aspect), "stale artifact or reference evidence")
        projected_receipts(resolution.get("observations"), {"historical-disposition", "external-consumers", "artifact-contracts",
            "statuses-and-schedules", "recovery-and-runbooks", "trigger-disarmed", "successful-post-switch-runs", "fallback-completed"})
        require(resolution.get("unresolvedConsumers") == [], "outstanding consumer of removed workflow")
        # Scan the complete proposed tree, including scripts outside the audit scanner's ordinary scope.
        # The matrix is immutable historical evidence; source references elsewhere need exact review.
        matches_in_tree = sorted(p for p in after.grep_files(re.escape(Path(path).name), ["."])
                                 if p != "tools/econ-release/cutover-matrix.csv")
        reference_blobs = {p: after.path_blobs[p][1] for p in matches_in_tree}
        require(resolution.get("reviewedHistoricalReferences") == reference_blobs, "unreviewed remaining reference")
        for p in matches_in_tree:
            require(p.endswith((".md", ".mdx")) or p in {"tools/econ-release/cutover.py", "tools/econ-release/test_cutover.py"},
                    "remaining executable or configuration reference to retired workflow")
        outputs[path] = {"condition": rows[path]["Required cutover evidence"], "preRemovalBlob": before.path_blobs[path][1]}
    return {"disposition": "REVIEWED_REMOVAL_DIFF", "candidate": args.proposed, "paths": outputs}


GIT_CONTRACT = "scripts/vercel-git-release-contract.test.mjs"


def revise_once(source, before, after):
    require(source.count(before) == 1, "legacy publisher source changed; re-audit the switch")
    return source.replace(before, after)


def switched_publisher(source):
    kept, job = source.split("  publish-release-branch:\n")
    job = revise_once(job, "    if: github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'",
                      "    if: ${{ false }}")
    job = revise_once(job, "      contents: write", "      contents: read")
    job = revise_once(job, "      GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}\n", "")
    job = revise_once(job, "          persist-credentials: true", "          persist-credentials: false")
    job = revise_once(job, '            git push origin "$SOURCE_COMMIT:refs/heads/$RELEASE_BRANCH"',
                      '            echo "Legacy production Git publishing retired." >&2\n            exit 1')
    return kept + "  publish-release-branch:\n" + job


def switched_contract(source):
    old = '    if (name === "static-contract" || name === "contract") continue;'
    new = old + r"""
    if (workflow === releaseWorkflow && name === "publish-release-branch") {
      assert.equal(block.match(/^    if: (.+)$/mu)?.[1], "${{ false }}");
      assert.match(block, /permissions:\n      contents: read/u);
      assert.doesNotMatch(block, /contents: write|persist-credentials: true|git push origin/u);
      continue;
    }"""
    result = revise_once(source, old, new)
    result = revise_once(result, 'assert.equal(config.git?.deploymentEnabled?.["release/production"], true);',
                         'for (const ref of ["release/production", "release/candidate", "release/staging-request"]) {\n'
                         '  assert.equal(config.git?.deploymentEnabled?.[ref], false);\n}')
    result = revise_once(result, '  "contents: write",\n', "")
    return revise_once(result, """  'git push origin "$SOURCE_COMMIT:refs/heads/$RELEASE_BRANCH"',\n""", "")


def legacy_publisher_patch(args):
    tree = parity.Tree(args.repo, parity.BASE)
    for path, transform in ((GIT_PUBLISHER, switched_publisher), (GIT_CONTRACT, switched_contract)):
        prior = tree.read(path)
        next_source = transform(prior)
        first, last = (prior, next_source) if args.direction == "forward" else (next_source, prior)
        sys.stdout.writelines(difflib.unified_diff(first.splitlines(keepends=True), last.splitlines(keepends=True),
                                                   fromfile="a/" + path, tofile="b/" + path))


def signed_args(parser):
    parser.add_argument("--control-sha", required=True)
    for name in ("export", "signature", "allowed-signers"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--trust-digest", required=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--repo", required=True, type=Path)
    p.add_argument("--candidate", required=True)
    patch = sub.add_parser("legacy-publisher-patch", help="print the old Git writer and contract switch or inverse diff")
    patch.add_argument("--repo", type=Path, required=True)
    patch.add_argument("direction", choices=("forward", "reverse"))
    f = sub.add_parser("fence")
    signed_args(f)
    f.add_argument("--environment", required=True, choices=TARGETS)
    f.add_argument("--package-id", required=True)
    r = sub.add_parser("retire-check")
    signed_args(r)
    r.add_argument("--repo", required=True, type=Path)
    r.add_argument("--proposed", required=True)
    r.add_argument("--path", action="append", required=True)
    args = parser.parse_args(argv)
    try:
        require(args.command == "fence" or parity is not None, "PyYAML required for source comparison")
        if args.command == "legacy-publisher-patch":
            legacy_publisher_patch(args)
            return 0
        report = {"plan": plan, "fence": fence, "retire-check": retirement}[args.command](args)
        print(json.dumps(report, separators=(",", ":"), sort_keys=True))
        return 3 if args.command == "plan" and report["parity"]["source_disposition"].startswith("HOLD") else 0
    except (ValueError, KeyError, TypeError, OSError, SourceError) as error:
        print(f"Cutover held: {error}", file=sys.stderr)
        return 3


if __name__ == "__main__":
    sys.exit(main())
