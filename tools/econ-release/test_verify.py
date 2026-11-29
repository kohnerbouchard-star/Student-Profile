"""Exercise the Actions-facing CLI with the real workflow dependency graph."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import yaml

import verify


ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github/workflows/econ-release-verify.yml"
CLI = ROOT / "tools/econ-release/verify.py"


class VerifyResult(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workflow = yaml.load(WORKFLOW.read_text(), Loader=yaml.BaseLoader)
        cls.jobs = cls.workflow["jobs"]
        cls.deps = set(cls.jobs["required"]["needs"])

    def result(self, event, states, cancelled="false"):
        proc = subprocess.run([sys.executable, CLI, "result"], cwd=ROOT,
                              env={**os.environ, "GITHUB_EVENT_NAME": event,
                                   "VERIFY_CANCELLED": cancelled,
                                   "VERIFY_NEEDS": json.dumps(states)},
                              capture_output=True)
        return proc.returncode

    def states(self, attest="success"):
        result = {job: {"result": "success"} for job in self.deps}
        result["attest"]["result"] = attest
        return result

    def test_all_dependencies_covered_and_required_check_has_no_paths(self):
        self.assertEqual(set(self.jobs) - {"required"}, self.deps)
        self.assertEqual(self.deps, verify.JOBS)
        self.assertEqual(self.jobs["required"]["if"], "always()")
        self.assertEqual(self.jobs["required"]["name"], "Econovaria required result")
        triggers = self.workflow["on"]
        self.assertFalse(triggers["pull_request"])
        self.assertEqual(triggers["merge_group"], {"types": ["checks_requested"]})

    def test_pr_and_queue_accept_only_the_documented_attestation_skip(self):
        for event in ("pull_request", "merge_group"):
            self.assertEqual(self.result(event, self.states("skipped")), 0)
            for wrong in ("success", "failure", "cancelled"):
                self.assertNotEqual(self.result(event, self.states(wrong)), 0)
            for job in self.deps - {"attest"}:
                for state in ("skipped", "cancelled", "failure"):
                    needs = self.states("skipped")
                    needs[job]["result"] = state
                    self.assertNotEqual(self.result(event, needs), 0)

    def test_release_requires_every_job(self):
        for event in ("push", "workflow_dispatch"):
            self.assertEqual(self.result(event, self.states()), 0)
            for job in self.deps:
                needs = self.states()
                del needs[job]
                self.assertNotEqual(self.result(event, needs), 0)
                for state in ("skipped", "failure", "cancelled", "neutral", ""):
                    needs = self.states()
                    needs[job]["result"] = state
                    self.assertNotEqual(self.result(event, needs), 0)

    def test_cancel_unknown_event_and_unexpected_facts_fail(self):
        self.assertNotEqual(self.result("push", self.states(), "true"), 0)
        self.assertNotEqual(self.result("push", self.states(), ""), 0)
        self.assertNotEqual(self.result("workflow_run", self.states()), 0)
        self.assertNotEqual(self.result("push", self.states() | {"another": {}}), 0)
        self.assertNotEqual(self.result("push", {"source": "success"}), 0)

    def test_signer_cannot_execute_checked_out_code(self):
        self.assertEqual(self.workflow["permissions"], {"contents": "read"})
        privileged = [k for k, v in self.jobs.items() if "permissions" in v]
        self.assertEqual(privileged, ["attest"])
        signer = self.jobs["attest"]
        self.assertEqual(set(signer["needs"]), self.deps - {"attest"})
        self.assertIn("github.ref_protected", signer["if"])
        self.assertIn("github.workflow_sha == github.sha", signer["if"])
        self.assertFalse(any("checkout@" in s.get("uses", "") for s in signer["steps"]))
        for job in self.jobs.values():
            self.assertNotIn("environment", job)
            for step in job["steps"]:
                if "uses" in step:
                    self.assertRegex(step["uses"], r"^[\w/-]+@[a-f0-9]{40}$")
        self.assertNotIn("secrets.", WORKFLOW.read_text())


class VerifySource(unittest.TestCase):
    def test_event_source_and_comparison_range(self):
        head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        parent = subprocess.check_output(["git", "rev-parse", "HEAD^1"], cwd=ROOT, text=True).strip()
        with tempfile.TemporaryDirectory() as temp:
            outputs = Path(temp) / "outputs"
            env = {**os.environ, "GITHUB_REPOSITORY": verify.REPOSITORY,
                   "GITHUB_REF": "refs/heads/release/candidate", "GITHUB_REF_PROTECTED": "true",
                   "WORKFLOW_SOURCE": head, "GITHUB_SHA": head, "GITHUB_EVENT_NAME": "push",
                   "GITHUB_OUTPUT": str(outputs), "COMPARISON_BASE": parent}

            def run(**changes):
                return subprocess.run([sys.executable, CLI, "range"], env=env | changes,
                                      cwd=ROOT, capture_output=True).returncode

            self.assertEqual(run(), 0)
            self.assertEqual(outputs.read_text(), f"source={head}\nbase={parent}\n")
            for invalid in ({"GITHUB_REF_PROTECTED": "false"}, {"GITHUB_REF": "refs/tags/main"},
                            {"GITHUB_SHA": parent}, {"WORKFLOW_SOURCE": parent},
                            {"GITHUB_REPOSITORY": "fork/repo"}, {"COMPARISON_BASE": "HEAD"}):
                self.assertNotEqual(run(**invalid), 0)
            self.assertEqual(run(GITHUB_REF_PROTECTED="false", GITHUB_EVENT_NAME="pull_request"), 0)
