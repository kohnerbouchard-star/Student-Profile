"""Read-only workflow parity semantics, using only disposable local Git fixtures."""
import contextlib
import csv
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("workflow_parity", Path(__file__).with_name("cutover_parity.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)

PRODUCER = ".github/workflows/verify.yml"
CONSUMER = ".github/workflows/release.yml"
FUNCTION = ".github/workflows/library.yml"
CONTRACT = ".github/workflows/consumer.yml"
NEW = ".github/workflows/shadow.yml"
SCHEDULER = "backend/supabase/migrations/20260101000000_synthetic.sql"
PUBLISHER = "vercel.json"
PRODUCER_SOURCE = """name: Verify
on:
  pull_request:
    paths: [src/**]
  push:
    branches: [main]
jobs:
  evidence:
    name: Verify required
    runs-on: ubuntu-24.04
    steps:
      - run: node scripts/contract-test.mjs
      - uses: actions/upload-artifact@v4
        with:
          name: verify-static
          path: output
      - uses: actions/github-script@v7
        with:
          script: github.rest.repos.createCommitStatus({context:'example/status'});
"""
CONSUMER_SOURCE = """name: Release Observer
on:
  workflow_run:
    workflows: [Verify]
    types: [completed]
    branches: [main]
jobs:
  observe:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@v4
        with:
          run-id: RUN_ID
          name: verify-static
          path: downloads
      - run: gh run download RUN_ID --name verify-static
      - run: gh api repos/example/repo/actions/workflows/verify.yml/runs
"""
FUNCTION_SOURCE = """name: Utility
on:
  workflow_call:
    inputs:
      fixture:
        type: string
        required: true
jobs:
  evidence:
    name: Fixture original
    runs-on: ubuntu-24.04
    steps:
      - run: printf harmless
"""
CONTRACT_SOURCE = """name: Contract
on:
  merge_group:
  schedule:
    - cron: '2 3 * * *'
jobs:
  call:
    uses: ./.github/workflows/library.yml
    with:
      fixture: synthetic
"""


class TestWorkflowParity(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="parity-fixture-")
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.matrix = self.root / "matrix.csv"
        self.git("init", "-q")
        for path, source in {
            PRODUCER: PRODUCER_SOURCE, CONSUMER: CONSUMER_SOURCE, FUNCTION: FUNCTION_SOURCE, CONTRACT: CONTRACT_SOURCE,
            PUBLISHER: '{"git":{"deploymentEnabled":{"main":false}}}',
            SCHEDULER: "select cron.schedule('fixture', '0 0 * * *', 'select 1');\n",
            "scripts/contract-test.mjs": "const workflow = '.github/workflows/verify.yml';\n",
        }.items():
            self.write(path, source)
        self.baseline = self.commit()
        self.write_matrix([PRODUCER, CONSUMER, FUNCTION, CONTRACT])

    def git(self, *args):
        return subprocess.check_output([
            "git", "-C", str(self.repo), "-c", "user.email=fixture@example.invalid", "-c", "user.name=Fixture",
            "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", *args,
        ], text=True).strip()

    def write(self, path, text):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    def commit(self):
        self.git("add", "--all")
        self.git("commit", "-qm", "synthetic")
        return self.git("rev-parse", "HEAD")

    def write_matrix(self, paths, source_commit=None):
        with self.matrix.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=["File", "Recommendation", "Source", "Before acting"])
            writer.writeheader()
            for path in paths:
                writer.writerow({
                    "File": path, "Recommendation": "DELETE" if path == PRODUCER else "KEEP",
                    "Source": f"https://github.com/{guard.REPO}/blob/{source_commit or self.baseline}/{path}",
                    "Before acting": "Preserve synthetic verification and failures",
                })

    def base(self):
        return guard.inventory(guard.Tree(self.repo, self.baseline), self.matrix)

    def compare(self, sha):
        base = self.base()
        return guard.compare(base, guard.inventory(guard.Tree(self.repo, sha), extra_targets=base["workflows"]))

    def test_reads_committed_tree_not_dirty_worktree(self):
        self.write(PRODUCER, "not a workflow")
        first = self.base()
        second = self.base()
        self.assertEqual(guard.canonical(first), guard.canonical(second))
        self.assertEqual(first["workflows"][PRODUCER]["name"], "Verify")
        self.assertFalse(first["cutover_authorized"])

    def test_exact_inventory_trigger_artifact_call_and_status(self):
        base = self.base()
        self.assertEqual(base["audit"][PRODUCER]["recommendation"], "DELETE")
        self.assertEqual(base["counts"]["event_subscriptions"]["schedule"], 1)
        self.assertEqual(base["workflows"][CONTRACT]["events"]["schedule"], [{"cron": "2 3 * * *"}])
        self.assertIn(SCHEDULER, base["scheduler_source"]["postgres_cron_source_markers"])
        self.assertEqual(base["workflow_run_observers"][0]["matching_source_paths"], [PRODUCER])
        self.assertTrue(base["workflow_call_sites"][0]["same_ref_callable"])
        self.assertEqual(base["artifact_downloads"][0]["matching_source_uploads"][0]["path"], PRODUCER)
        self.assertEqual(base["shell_download_mentions"][0]["matching_source_uploads"][0]["path"], PRODUCER)
        self.assertEqual(base["custom_status_context_write_hints"]["example/status"][0]["path"], PRODUCER)
        self.assertIn("unverified", base["limits"]["official_status_names"])

    def test_matrix_missing_repeated_and_wrong_blob_ref_fail_closed(self):
        all_paths = [PRODUCER, CONSUMER, FUNCTION, CONTRACT]
        for paths, sha, reason in [
            (all_paths[1:], None, "coverage"),
            (all_paths + [PRODUCER], None, "repeated"),
            (all_paths, "1" * 40, "pinned"),
        ]:
            with self.subTest(reason):
                self.write_matrix(paths, sha)
                with self.assertRaisesRegex(guard.GuardError, reason):
                    self.base()

    def test_nominal_status_compatible_rename_holds_producer_and_observer(self):
        self.git("mv", PRODUCER, NEW)
        self.write(NEW, PRODUCER_SOURCE.replace("name: Verify\n", "name: New Verify\n"))
        report = self.compare(self.commit())
        self.assertEqual(report["removed"], [PRODUCER])
        self.assertTrue(report["source_disposition"].startswith("HOLD"))
        note = report["removed_or_edited_workflow_evidence_requirements"][PRODUCER]
        self.assertEqual(note["former_observers"], [CONSUMER])
        self.assertIn(CONSUMER, [ref["path"] for ref in note["former_candidate_download_consumers"]])
        self.assertIn("scripts/contract-test.mjs", [ref["path"] for ref in note["candidate_literal_references"]])
        self.assertEqual(report["dangling_or_ambiguous_workflow_run"][0]["producer_name"], "Verify")
        self.assertEqual(note["custom_status_write_hints"][0]["context_hint"], "example/status")
        self.assertFalse(report["cutover_authorized"])

    def test_missing_reusable_target_blocks_even_with_matching_job_labels(self):
        self.git("rm", FUNCTION)
        report = self.compare(self.commit())
        self.assertEqual(report["dangling_reusable_calls"][0]["local_target"], FUNCTION)
        self.assertTrue(report["source_disposition"].startswith("HOLD"))

    def test_duplicate_yaml_keys_refused(self):
        self.write(PRODUCER, PRODUCER_SOURCE + "\non: push\n")
        with self.assertRaisesRegex(guard.GuardError, "duplicate YAML key"):
            self.compare(self.commit())

    def test_unchanged_job_name_does_not_hide_different_filters_or_conditions(self):
        self.write(PRODUCER, PRODUCER_SOURCE.replace("src/**", "api/**"))
        report = self.compare(self.commit())
        notes = report["removed_or_edited_workflow_evidence_requirements"][PRODUCER]
        self.assertEqual(report["edited"], [PRODUCER])
        self.assertTrue(notes["event_definition_changed"])
        self.assertTrue(notes["affected_job_templates"][0]["exact_definition_still_at_path"])
        self.assertIn("missing, canceled, or skipped", " ".join(notes["required_evidence"]))
        self.assertTrue(report["source_disposition"].startswith("HOLD"))

    def test_old_schedule_and_host_publisher_can_never_change_in_shadow_proof(self):
        self.write(SCHEDULER, "-- schedule removed in fixture only\n")
        self.write(PUBLISHER, '{"git":{"deploymentEnabled":{"main":true}}}')
        report = self.compare(self.commit())
        self.assertTrue(report["schedule_sources_changed"])
        self.assertTrue(report["vercel_git_trigger_source_changed"])
        self.assertTrue(report["source_disposition"].startswith("HOLD"))
        self.assertFalse(report["cutover_authorized"])

    def test_shadow_only_check_holds_cutover_even_without_legacy_changes(self):
        self.write(NEW, PRODUCER_SOURCE.replace("name: Verify\n", "name: Shadow verify\n"))
        report = self.compare(self.commit())
        self.assertEqual(report["source_disposition"], "ADDITIONAL_WORKFLOW_FILES_NO_LEGACY_RETIREMENT")
        self.assertEqual(report["added"], [NEW])
        self.assertFalse(report["cutover_authorized"])

    def test_unchanged_yaml_cannot_mask_a_referenced_test_change(self):
        self.write("scripts/contract-test.mjs", "process.exit(0); // synthetic fixture only\n")
        report = self.compare(self.commit())
        self.assertEqual(report["edited"], [])
        self.assertEqual(report["referenced_supporting_source_changed"], ["scripts/contract-test.mjs"])
        self.assertTrue(report["source_disposition"].startswith("HOLD"))

    def test_cli_produces_json_and_nonzero_exit_when_legacy_producer_removed(self):
        self.git("rm", PRODUCER)
        new = self.commit()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = guard.main(["--repo", str(self.repo), "--matrix", str(self.matrix), "--baseline", self.baseline, "--candidate", new])
        self.assertEqual(code, 3)
        report = json.loads(out.getvalue())
        self.assertEqual(report["removed"], [PRODUCER])
        self.assertFalse(report["cutover_authorized"])


if __name__ == "__main__":
    unittest.main()
