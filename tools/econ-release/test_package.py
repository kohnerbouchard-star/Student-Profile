"""Offline, disposable tests of the actual release package command."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest

CLI = Path(__file__).with_name("package.py").resolve()
LEGACY_CLI = CLI.parents[2] / "scripts/release-integrity/cli.mjs"
MIGRATION = "backend/supabase/migrations/20260101000000_first.sql"
FUNCTIONS = "backend/supabase/functions/"
INVENTORY = "backend/supabase/edge-function-manifest.json"


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.git("init", "--quiet")
        self.git("config", "user.name", "Synthetic release test")
        self.git("config", "user.email", "release-test@example.invalid")
        self.write(INVENTORY, json.dumps(dict(canonicalFunctions=[dict(slug="worker", verifyJwt=True)],
                                              compatibilityFunctions=[], temporaryStagingFunctions=[],
                                              sourceOnlyFunctions=[])))
        self.write(MIGRATION, "SELECT 1;\n")
        self.write("backend/supabase/migrations/.gitkeep", "")
        self.write(FUNCTIONS + "worker/index.ts", 'import "../_shared/a.ts";\n')
        self.write(FUNCTIONS + "_shared/a.ts", "export const x = 1;\n")
        self.write("index.html", "<title>fixture</title>")
        self.write("bin/demo", "#!/bin/sh\nexit 0\n").chmod(0o755)
        self.base = self.commit()
        self.source = self.base
        self.archive = self.root / "release.tar"

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.repo), *args], stderr=subprocess.PIPE).decode().strip()

    def write(self, path, content):
        file = self.repo / path
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_text(content)
        return file

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "synthetic candidate")
        return self.git("rev-parse", "HEAD")

    def run_cli(self, command, *args, good=True):
        result = subprocess.run([sys.executable, "-B", str(CLI), command, "--repo", str(self.repo),
                                 "--source", self.source, "--base", self.base, *map(str, args)],
                                capture_output=True, text=True)
        if good:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0)
        return result.stdout.strip()

    def build(self):
        return self.run_cli("build", "--output", self.archive)

    def check(self, package_id, *args, good=True):
        return self.run_cli("check", "--input", self.archive, "--package-id", package_id, *args, good=good)

    def read_manifest(self, package_id):
        output = self.root / "verified.json"
        self.check(package_id, "--manifest-out", output)
        return json.loads(output.read_bytes())

    def test_source_only_exact_bytes_modes_and_reproducibility(self):
        expected = self.build()
        self.assertEqual(expected, hashlib.sha256(self.archive.read_bytes()).hexdigest())
        self.write(MIGRATION, "dirty checkout")
        self.write("untracked", "outside release")
        other = self.root / "second.tar"
        self.assertEqual(expected, self.run_cli("build", "--output", other))
        self.assertEqual(self.archive.read_bytes(), other.read_bytes())
        manifest = self.read_manifest(expected)
        self.assertEqual(manifest["source"], self.source)
        self.assertEqual([r["name"] for r in manifest["migrations"]], ["first"])
        self.assertEqual(manifest["workers"], [])
        with tarfile.open(self.archive) as archive:
            self.assertEqual(archive.extractfile("source/" + MIGRATION).read(), b"SELECT 1;\n")
            self.assertEqual(archive.getmember("source/bin/demo").mode, 0o755)
            self.assertNotIn("source/untracked", archive.getnames())
            self.assertEqual(json.load(archive.extractfile("manifest.json")), manifest)

    def test_tampering_even_with_recomputed_id(self):
        expected = self.build()
        data = bytearray(self.archive.read_bytes())
        data[data.index(b"SELECT 1;")] ^= 1
        self.archive.write_bytes(data)
        self.check(expected, good=False)
        self.check(hashlib.sha256(data).hexdigest(), good=False)

    def test_artifact_alias_and_truncation_refused(self):
        expected = self.build()
        original = self.root / "original.tar"
        self.archive.rename(original)
        self.archive.symlink_to(original)
        self.check(expected, good=False)
        self.archive.unlink()
        self.archive.write_bytes(original.read_bytes()[:-1])
        self.check(expected, good=False)

    def test_reviewed_source_and_base_both_bound(self):
        self.write("index.html", "next frontend")
        self.source = self.commit()
        expected = self.build()
        previous_base = self.base
        self.base = self.source
        self.check(expected, good=False)
        self.source = previous_base
        self.check(expected, good=False)
        self.source = "HEAD"
        self.check(expected, good=False)

    def test_historical_edits_deletions_and_backfill_refused(self):
        original = self.base
        for case in ["edit", "delete", "backfill"]:
            with self.subTest(case=case):
                self.git("checkout", "-q", original)
                if case == "edit":
                    self.write(MIGRATION, "SELECT 9;")
                elif case == "delete":
                    (self.repo / MIGRATION).unlink()
                else:
                    self.write("backend/supabase/migrations/20250101000000_old.sql", "SELECT 0;")
                self.source = self.commit()
                self.run_cli("build", "--output", self.archive, good=False)
                self.assertFalse(self.archive.exists())

    def test_duplicate_version_or_unsupported_entry_refused(self):
        self.write("backend/supabase/migrations/20260101000000_duplicate.sql", "SELECT 1;")
        self.source = self.commit()
        self.run_cli("build", "--output", self.archive, good=False)
        (self.repo / "backend/supabase/migrations/20260101000000_duplicate.sql").unlink()
        (self.repo / "source-link").symlink_to(self.repo / MIGRATION)
        self.source = self.commit()
        self.run_cli("build", "--output", self.archive, good=False)

    def test_changed_shared_dependency_and_new_migration(self):
        self.write(FUNCTIONS + "_shared/a.ts", "export const x = 2;\n")
        self.write("backend/supabase/migrations/20260102000000_second.sql", "SELECT 2;")
        self.source = self.commit()
        manifest = self.read_manifest(self.build())
        self.assertEqual([r["name"] for r in manifest["migrations"]], ["first", "second"])
        self.assertEqual(manifest["workers"][0]["slug"], "worker")
        self.assertEqual(manifest["workers"][0]["change"], "dependency-review")

    def test_removed_worker_and_dependency_stay_in_review(self):
        (self.repo / (FUNCTIONS + "worker/index.ts")).unlink()
        (self.repo / (FUNCTIONS + "_shared/a.ts")).unlink()
        self.write(INVENTORY, json.dumps(dict(canonicalFunctions=[], compatibilityFunctions=[],
                                              temporaryStagingFunctions=[], sourceOnlyFunctions=[])))
        self.source = self.commit()
        manifest = self.read_manifest(self.build())
        worker, = manifest["workers"]
        self.assertEqual((worker["slug"], worker["change"]), ("worker", "removed"))
        old = next(r for r in manifest["changes"] if r["path"] == FUNCTIONS + "_shared/a.ts")
        self.assertIsNone(old["after_sha256"])
        self.assertRegex(old["before_sha256"], "^[a-f0-9]{64}$")

    def test_retained_and_replacement_migration_entries_and_rejections_match(self):
        def legacy():
            return subprocess.run(["node", str(LEGACY_CLI), "manifest", "--repo-root", str(self.repo),
                                   "--source-sha", self.source], capture_output=True, text=True)
        self.write("backend/supabase/migrations/20260110000000_more_2.sql", "SELECT 2;\n")
        self.source = self.commit()
        accepted = legacy()
        self.assertEqual(accepted.returncode, 0, accepted.stderr)
        old = json.loads(accepted.stdout)["migrations"]
        current = self.read_manifest(self.build())["migrations"]
        self.assertEqual([(r["version"], r["name"], r["filename"], r["sha256"]) for r in old],
                         [(r["version"], r["name"], Path(r["path"]).name, r["sha256"]) for r in current])
        for filename in ["20260110000000_duplicate.sql", "20260120000000_Upper.sql",
                         "2026010100000_short.sql", "20260120000000_bad-name.sql"]:
            with self.subTest(filename=filename):
                path = self.write("backend/supabase/migrations/" + filename, "SELECT 3;")
                self.source = self.commit()
                self.assertNotEqual(legacy().returncode, 0)
                self.run_cli("build", "--output", self.root / "rejected.tar", good=False)
                self.assertFalse((self.root / "rejected.tar").exists())
                path.unlink()

    def test_existing_artifacts_never_partially_overwritten(self):
        self.archive.write_bytes(b"previous")
        self.run_cli("build", "--output", self.archive, good=False)
        self.assertEqual(self.archive.read_bytes(), b"previous")
        self.assertEqual(list(self.root.glob(".release-*")), [])


if __name__ == "__main__":
    unittest.main()
