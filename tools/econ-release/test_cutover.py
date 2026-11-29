"""Run the cutover entry point using ephemeral, synthetic owner evidence."""
import copy
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import cutover


def timestamp(offset):
    return (datetime.now(timezone.utc) + timedelta(minutes=offset)).isoformat().replace("+00:00", "Z")


class CutoverTest(unittest.TestCase):
    control = "1" * 40
    package = "2" * 64

    def setUp(self):
        scratch = tempfile.TemporaryDirectory(prefix="synthetic-cutover-")
        self.addCleanup(scratch.cleanup)
        self.dir = Path(scratch.name)
        self.key = self.dir / "fixture"
        self.signers = self.dir / "allowed_signers"
        self.export = self.dir / "synthetic.json"
        self.signature = self.dir / "synthetic.sig"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "ephemeral-fixture",
                        "-f", str(self.key)], check=True)
        self.signers.write_text(cutover.OWNER + " " + self.key.with_suffix(".pub").read_text())
        self.pin = hashlib.sha256(self.signers.read_bytes()).hexdigest()

    def observation(self, target):
        project, ref, path = cutover.TARGETS[target]
        principal = f"{cutover.REPOSITORY}/{path}@{ref}"
        evidence = ["effective-target-grants", "other-target-effective-grants", "github-branch-and-environment", "legacy-queue-and-runs",
                    "database-lock-and-grants", "vercel-git-and-hooks"]
        if target == "production":
            evidence.append("production-freeze-release")
        return {
            "schema": "econovaria-cutover/v1", "purpose": "publisher-fence", "repository": cutover.REPOSITORY,
            "controlSha": self.control, "packageId": self.package, "observedAt": timestamp(-1), "expiresAt": timestamp(5),
            "environment": target, "supabaseProject": project, "ref": ref, "environmentPolicy": f"econovaria-release-{target}",
            "githubRepositoryId": 125, "githubEnvironmentId": 456 if target == "staging" else 457,
            "ownerReviewerIds": [5], "configuredReviewers": [{"type": "User", "id": 5}],
            "deploymentBranchPolicy": {"protected_branches": False, "custom_branch_policies": True},
            "deploymentBranchRefs": [ref], "adminBypassAllowed": False,
            "vercelTeamId": cutover.PRODUCTION_TEAM if target == "production" else "team_syntheticStage",
            "vercelProjectId": cutover.PRODUCTION_PROJECT if target == "production" else "prj_syntheticStage",
            "vercelReleaseHost": "www.econovaria.com" if target == "production" else "staging.example.invalid",
            "vercelReleaseAliases": sorted(cutover.PRODUCTION_ALIASES) if target == "production" else ["staging.example.invalid"],
            "vercelPublishableKeySha256": "8" * 64, "vercelRequiredChecks": [],
            "vercelBuilderImage": "ghcr.io/example/synthetic-builder@sha256:" + "a" * 64,
            "normalWriterGrants": {s: [principal] for s in ("database-migrations", "edge-deployments", f"vercel-{target}-alias")},
            "inFlightLegacyWrites": [], "queuedLegacyWrites": [], "unidentifiedWriteGrants": [], "otherTargetWriterGrants": [],
            "protectedRef": True, "reviewRequired": True,
            "vercelGitProductionEnabled": False, "activeProductionDeployHooks": [], "productionFreezeLifted": target == "production",
            "previousRelease": {"source": "3" * 40, "edgeInventoryDigest": "4" * 64, "frontendDeployment": "dpl_syntheticPrevious",
                                "database": {"sourceCount": 1, "ledgerSha256": "7" * 64, "migrationMode": "compatible"}},
            "observations": {r: hashlib.sha256(("fixture:" + r).encode()).hexdigest() for r in evidence},
        }

    def sign(self, doc):
        self.export.write_bytes(json.dumps(doc).encode())
        self.signature.write_bytes(subprocess.check_output([
            "ssh-keygen", "-Y", "sign", "-f", str(self.key), "-n", cutover.SIGNATURE_NAMESPACE,
        ], input=self.export.read_bytes(), stderr=subprocess.DEVNULL))

    def gate(self, operation, *args):
        return subprocess.run([sys.executable, "-B", str(Path(cutover.__file__)), operation,
                               "--control-sha", self.control, "--export", str(self.export), "--signature", str(self.signature),
                               "--allowed-signers", str(self.signers), "--trust-digest", self.pin, *args],
                              capture_output=True, text=True)

    def fence(self, target, doc):
        self.sign(doc)
        return self.gate("fence", "--environment", target, "--package-id", self.package)

    def test_exact_signed_target_exclusivity_with_ephemeral_test_identity(self):
        for target in cutover.TARGETS:
            with self.subTest(target=target):
                doc = self.observation(target)
                result = self.fence(target, doc)
                self.assertEqual(result.returncode, 0, result.stderr)
                out = json.loads(result.stdout)
                self.assertEqual(out["previousRelease"], doc["previousRelease"])
                for key in ("githubRepositoryId", "githubEnvironmentId", "ownerReviewerIds", "deploymentBranchRefs", "adminBypassAllowed"):
                    self.assertEqual(out[key], doc[key])
                self.assertEqual(out["packageId"], self.package)
                self.assertEqual(out["edgeBundles"], {})
                self.assertEqual(out["vercelProjectId"], doc["vercelProjectId"])

    def test_signed_github_environment_must_admit_exact_ref_and_owner(self):
        for target in cutover.TARGETS:
            original = self.observation(target)
            for key, wrong in [
                ("githubRepositoryId", "125"), ("githubEnvironmentId", True), ("ownerReviewerIds", []),
                ("ownerReviewerIds", [5, 5]), ("ownerReviewerIds", ["5"]), ("configuredReviewers", [{"type": "Team", "id": 5}]),
                ("configuredReviewers", [{"type": "User", "id": 6}]),
                ("configuredReviewers", [{"type": "User", "id": 5}, {"type": "User", "id": 6}]),
                ("deploymentBranchPolicy", {"protected_branches": True, "custom_branch_policies": False}),
                ("deploymentBranchRefs", ["refs/heads/*"]), ("deploymentBranchRefs", [cutover.TARGETS[target][1], "refs/tags/v1"]),
                ("adminBypassAllowed", True), ("adminBypassAllowed", None),
            ]:
                with self.subTest(target=target, key=key, value=wrong):
                    self.assertEqual(self.fence(target, {**original, key: wrong}).returncode, 3)

    def test_target_identity_has_no_effective_write_grant_on_other_target(self):
        for target in cutover.TARGETS:
            clean = self.observation(target)
            for capability in ("database-migrations", "edge-deployments", "vercel-alias"):
                with self.subTest(target=target, capability=capability):
                    cross_grant = {**clean, "otherTargetWriterGrants": [capability]}
                    self.assertEqual(self.fence(target, cross_grant).returncode, 3)
            missing = copy.deepcopy(clean)
            del missing["otherTargetWriterGrants"]
            self.assertEqual(self.fence(target, missing).returncode, 3)
            missing = copy.deepcopy(clean)
            del missing["observations"]["other-target-effective-grants"]
            self.assertEqual(self.fence(target, missing).returncode, 3)

    def test_other_target_does_not_authorize_or_veto_staging(self):
        production = self.observation("production")
        self.assertNotEqual(self.fence("staging", production).returncode, 0)
        stage = self.observation("staging")
        stage["productionFreezeLifted"] = False
        self.assertEqual(self.fence("staging", stage).returncode, 0)
        stage["vercelProjectId"] = cutover.PRODUCTION_PROJECT
        self.assertNotEqual(self.fence("staging", stage).returncode, 0)

    def test_negative_publisher_boundaries(self):
        good = self.observation("production")
        mutations = [
            ("controlSha", "5" * 40), ("repository", "fixture/other"), ("ref", "refs/heads/other"),
            ("packageId", "6" * 64), ("supabaseProject", cutover.TARGETS["staging"][0]),
            ("observedAt", timestamp(-18)), ("observedAt", timestamp(2)), ("expiresAt", timestamp(-1)),
            ("vercelGitProductionEnabled", True), ("activeProductionDeployHooks", ["old-hook"]),
            ("vercelTeamId", "team_other"), ("vercelProjectId", "prj_other"),
            ("vercelReleaseAliases", ["www.econovaria.com", "other.invalid"]), ("productionFreezeLifted", False),
            ("observations", {}), ("inFlightLegacyWrites", ["old"]), ("queuedLegacyWrites", ["old"]),
            ("unidentifiedWriteGrants", ["maintenance-account-with-normal-publish"]), ("protectedRef", False),
            ("reviewRequired", False), ("normalWriterGrants", {}), ("previousRelease", {"source": self.control}),
        ]
        mutations.append(("edgeBundles", {"worker": {"bundleSha256": self.package}}))
        for field, invalid in mutations:
            with self.subTest(field=field, invalid=invalid):
                doc = {**good, field: invalid}
                self.assertEqual(self.fence("production", doc).returncode, 3)
        for target in cutover.TARGETS:
            doc = self.observation(target)
            for surface in doc["normalWriterGrants"]:
                altered = copy.deepcopy(doc)
                altered["normalWriterGrants"][surface].append("old-authority")
                self.assertEqual(self.fence(target, altered).returncode, 3)

    def test_unsigned_changed_or_untrusted_evidence(self):
        doc = self.observation("staging")
        self.sign(doc)
        self.export.write_bytes(self.export.read_bytes() + b" ")
        self.assertEqual(self.gate("fence", "--environment", "staging", "--package-id", self.package).returncode, 3)
        self.sign(doc)
        self.signers.write_bytes(self.signers.read_bytes() + b"\n")
        self.assertEqual(self.gate("fence", "--environment", "staging", "--package-id", self.package).returncode, 3)
        self.signature.unlink()
        self.assertEqual(self.gate("fence", "--environment", "staging", "--package-id", self.package).returncode, 3)

    def test_retirement_rejects_other_plan_and_uncoupled_candidates(self):
        self.sign(self.observation("production"))
        for path in ["../other.yml", ".github/workflows/production-git-release.yml",
                     ".github/workflows/vercel-attested-production-promote.yml", *sorted(cutover.DISCOVERY_PAIR),
                     ".github/workflows/time001-production-timed-services-release.yml"]:
            result = self.gate("retire-check", "--repo", str(self.dir), "--proposed", "6" * 40, "--path", path)
            self.assertEqual(result.returncode, 3, path)
        rows = cutover.audit_rows()
        self.assertEqual(len(rows), 191)
        self.assertEqual(sum(r["Recommendation"] == "DELETE" for r in rows.values()), 13)

    def test_unidentified_or_disappearing_artifact_producer_is_a_hold(self):
        reader = {"consumer": "read.yml", "selector": {"name": "dynamic"}, "matching_source_uploads": []}
        inventory = {"artifact_downloads": [reader], "shell_download_mentions": []}
        new = {"workflows": {"read.yml": {}, ".github/workflows/live.yml": {}}}
        with self.assertRaisesRegex(ValueError, "consumer evidence"):
            cutover.reconcile_artifact_readers({"artifactResolutions": {}}, [inventory], new, set())
        key = cutover.parity.digest(reader)
        item = {"disposition": "resolved", "evidenceDigest": self.package, "artifactDigest": "5" * 64,
                "producerRepository": cutover.REPOSITORY, "producerSource": self.control,
                "producerPath": ".github/workflows/old.yml", "runId": 42, "attempt": 1, "artifactId": 7}
        doc = {"artifactResolutions": {key: item}}
        with self.assertRaisesRegex(ValueError, "retired producer"):
            cutover.reconcile_artifact_readers(doc, [inventory], new, set())
        item["producerPath"] = ".github/workflows/live.yml"
        cutover.reconcile_artifact_readers(doc, [inventory], new, set())
        item["disposition"] = "consumer-retired"
        with self.assertRaisesRegex(ValueError, "still exists"):
            cutover.reconcile_artifact_readers(doc, [inventory], new, set())

    def test_forward_switch_and_inverse_with_actual_legacy_node_contract(self):
        root = Path(cutover.__file__).resolve().parents[2]
        checkout = self.dir / "publisher-fixture"
        checkout.mkdir()
        names = [cutover.GIT_PUBLISHER, cutover.GIT_CONTRACT, "vercel.json", "api/_runtime-health.js",
                 ".github/workflows/vercel-git-production-verify.yml", ".github/workflows/edge-function-inventory-converge.yml",
                 ".github/workflows/admin-v2-production-cutover.yml"]
        previous = {}
        for path in names:
            previous[path] = subprocess.check_output(["git", "-C", str(root), "show", cutover.parity.BASE + ":" + path])
            destination = checkout / path
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(previous[path])

        def apply(tool, direction):
            if tool == "routing":
                arguments = ["recovery.py", "publisher-patch", direction, "--config", str(checkout / "vercel.json")]
            else:
                arguments = ["cutover.py", "legacy-publisher-patch", "--repo", str(root), direction]
            script, *args = arguments
            patch = subprocess.check_output([sys.executable, "-B", str(root / "tools/econ-release" / script), *args], cwd=checkout)
            subprocess.run(["git", "apply", "--check", "-"], input=patch, cwd=checkout, check=True)
            subprocess.run(["git", "apply", "-"], input=patch, cwd=checkout, check=True)

        def contract():
            return subprocess.run(["node", cutover.GIT_CONTRACT], cwd=checkout, capture_output=True)

        self.assertEqual(contract().returncode, 0)
        apply("routing", "forward")
        self.assertNotEqual(contract().returncode, 0)
        apply("writer", "forward")
        switched = contract()
        self.assertEqual(switched.returncode, 0, switched.stderr)
        apply("writer", "reverse")
        apply("routing", "reverse")
        self.assertEqual(contract().returncode, 0)
        self.assertEqual(previous, {p: (checkout / p).read_bytes() for p in names})

    def test_retirement_diff_from_audited_git_tree_with_synthetic_owner(self):
        """Prepare immutable proposals in a temporary bare clone, with no remotes used for writes."""
        root = Path(cutover.__file__).resolve().parents[2]
        repo = self.dir / "fixture.git"
        subprocess.run(["git", "clone", "-q", "--bare", "--shared", "--no-tags", str(root), str(repo)], check=True)

        def git(*args, source=None):
            return subprocess.check_output(["git", "-C", str(repo), "-c", "user.name=Synthetic",
                    "-c", "user.email=synthetic@example.invalid", "-c", "core.hooksPath=/dev/null",
                    "-c", "commit.gpgsign=false", *args], input=source).decode().strip()

        def stage(path, source):
            blob = git("hash-object", "-w", "--stdin", source=source)
            git("update-index", "--add", "--cacheinfo", f"100644,{blob},{path}")

        def snapshot(parent):
            return git("commit-tree", git("write-tree"), "-p", parent, "-m", "synthetic cutover rehearsal")

        path = ".github/workflows/loan-repayment-account-production-release.yml"
        git("read-tree", cutover.parity.BASE)
        for control in [".github/workflows/econ-release-verify.yml", *(row[2] for row in cutover.TARGETS.values())]:
            stage(control, (root / control).read_bytes())
        pub = git("show", cutover.parity.BASE + ":" + cutover.GIT_PUBLISHER) + "\n"
        stage(cutover.GIT_PUBLISHER, cutover.switched_publisher(pub).encode())
        config = json.loads(git("show", cutover.parity.BASE + ":vercel.json"))
        for ref in ("release/production", "release/candidate", "release/staging-request"):
            config["git"]["deploymentEnabled"][ref] = False
        stage("vercel.json", json.dumps(config).encode())
        self.control = snapshot(cutover.parity.BASE)
        git("update-index", "--index-info", source=("0 " + "0" * 40 + "\t" + path + "\n").encode())
        proposed = snapshot(self.control)

        base = cutover.parity.inventory(cutover.parity.Tree(repo, cutover.parity.BASE), cutover.MATRIX)
        before = cutover.parity.Tree(repo, self.control)
        current = cutover.parity.inventory(before)
        after = cutover.parity.Tree(repo, proposed)
        references = {p: after.path_blobs[p][1] for p in after.grep_files("loan-repayment-account-production-release[.]yml", ["."])}
        evidence = hashlib.sha256(b"synthetic test observation").hexdigest()
        old_observations = ["historical-disposition", "external-consumers", "artifact-contracts", "statuses-and-schedules",
                            "recovery-and-runbooks", "trigger-disarmed", "successful-post-switch-runs", "fallback-completed"]
        readers = {}
        for inventory in (base, current):
            for reader in inventory["artifact_downloads"] + inventory["shell_download_mentions"]:
                if not reader["matching_source_uploads"] or any(x["path"] == path for x in reader["matching_source_uploads"]):
                    readers[cutover.parity.digest(reader)] = {"disposition": "inactive", "activeSelectors": [],
                                                             "disabledTriggerEvidence": evidence, "evidenceDigest": evidence}
        check = {"context": cutover.REQUIRED_CONTEXT, "appId": 731}
        policy = {"classicEndpoint": "protected", "head": self.control, "requiredChecks": [check], "otherRulesDigest": "e" * 64,
                  "responses": {key: evidence for key in ("branch", "classic", "effective-rules", "rulesets-including-parents")}}
        doc = {"schema": "econovaria-cutover/v1", "purpose": "retirement", "repository": cutover.REPOSITORY,
               "controlSha": self.control, "proposedSha": proposed, "observedAt": timestamp(-1), "expiresAt": timestamp(10),
               "auditSha256": cutover.MATRIX_DIGEST, "requiredContext": cutover.REQUIRED_CONTEXT, "newRequiredCheck": check,
               "companionChanges": {}, "artifactResolutions": readers,
               "effectiveRules": {ref: policy for ref in ["refs/heads/main", cutover.TARGETS["staging"][1], "refs/heads/release/production"]},
               "retirements": {path: {"preRemovalBlob": before.path_blobs[path][1],
                    "conditionDigest": hashlib.sha256(cutover.audit_rows()[path]["Required cutover evidence"].encode()).hexdigest(),
                    "auditedImpactDigest": cutover.parity.digest(cutover.source_impact(base, path)),
                    "sourceImpactDigest": cutover.parity.digest(cutover.source_impact(current, path)), "unresolvedConsumers": [],
                    "observations": {key: evidence for key in old_observations}, "reviewedHistoricalReferences": references}}}
        doc["cutoverFromSha"] = cutover.parity.BASE
        doc["previousEffectiveRules"] = {ref: {**policy, "head": cutover.parity.BASE, "requiredChecks": []}
                                         for ref in doc["effectiveRules"]}
        doc["ruleTransitions"] = {ref: {"removedChecks": []} for ref in doc["effectiveRules"]}
        self.sign(doc)
        result = self.gate("retire-check", "--repo", str(repo), "--proposed", proposed, "--path", path)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(json.loads(result.stdout)["paths"]), {path})
        stage("unrelated.txt", b"synthetic forbidden companion")
        unrelated = snapshot(self.control)
        self.sign({**doc, "proposedSha": unrelated})
        result = self.gate("retire-check", "--repo", str(repo), "--proposed", unrelated, "--path", path)
        self.assertEqual(result.returncode, 3)
        self.assertIn("unreviewed change", result.stderr)

    def test_verified_rules_require_both_policy_sources_and_exact_app_context(self):
        check = {"context": cutover.REQUIRED_CONTEXT, "appId": 731}
        policy = {"classicEndpoint": "protected", "head": self.control, "requiredChecks": [check], "otherRulesDigest": "e" * 64,
                  "responses": {k: "9" * 64 for k in ("branch", "classic", "effective-rules", "rulesets-including-parents")}}
        doc = {"newRequiredCheck": check, "requiredContext": cutover.REQUIRED_CONTEXT,
               "effectiveRules": {k: copy.deepcopy(policy) for k in ("refs/heads/main", cutover.TARGETS["staging"][1],
                                                                     "refs/heads/release/production")}}
        doc["cutoverFromSha"] = self.control
        doc["previousEffectiveRules"] = copy.deepcopy(doc["effectiveRules"])
        doc["ruleTransitions"] = {ref: {"removedChecks": []} for ref in doc["effectiveRules"]}
        cutover.attest_rules(doc, self.control)
        missing = copy.deepcopy(doc)
        missing["previousEffectiveRules"]["refs/heads/main"]["requiredChecks"].append({"context": "security", "appId": None})
        with self.assertRaisesRegex(ValueError, "disappeared"):
            cutover.attest_rules(missing, self.control)
        for key, bad in (("classicEndpoint", "403"), ("requiredChecks", []), ("responses", {}),
                         ("requiredChecks", [{"context": cutover.REQUIRED_CONTEXT, "appId": 732}])):
            changed = copy.deepcopy(doc)
            changed["effectiveRules"]["refs/heads/main"][key] = bad
            with self.assertRaises(ValueError):
                cutover.attest_rules(changed, self.control)


if __name__ == "__main__":
    unittest.main()
