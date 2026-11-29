"""Exercise the package-to-graph CLI with real Git and the repository's pinned Node."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

CLI = Path(__file__).with_name("worker_impact.py")
FUNCTIONS = "backend/supabase/functions/"


class WorkerImpactTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name) / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Synthetic graph test")
        self.git("config", "user.email", "graph@example.invalid")
        self.write("backend/supabase/migrations/20260101000000_fixture.sql", "select 1;")
        self.write("backend/supabase/config.toml", "")
        self.write(FUNCTIONS + "deno.json", '{"compilerOptions":{"strict":true}}')
        self.write(FUNCTIONS + "deno.lock", '{"version":"5","remote":{},"specifiers":{}}')
        self.rows = [dict(slug=slug, verifyJwt=True, entrypoint=FUNCTIONS + slug + "/index.ts")
                     for slug in ["a", "b"]]
        self.manifest()
        self.write(FUNCTIONS + "a/index.ts", 'export { value } from "../_shared/first.ts";')
        self.write(FUNCTIONS + "_shared/first.ts", 'export { value } from "../../../src/value.ts";')
        self.write("backend/src/value.ts", 'export const value: number = 1;')
        self.write(FUNCTIONS + "b/index.ts", 'export const standalone: boolean = false;')
        self.base = self.commit()

    def write(self, path, data):
        p = self.repo / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(data)
        return p

    def manifest(self):
        self.write("backend/supabase/edge-function-manifest.json", json.dumps(
            dict(canonicalFunctions=self.rows, compatibilityFunctions=[], temporaryStagingFunctions=[],
                 sourceOnlyFunctions=[])))

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.repo), *args], stderr=subprocess.PIPE).decode().strip()

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "fixture revision")
        return self.git("rev-parse", "HEAD")

    def check(self, source, ok=True):
        report = Path(self.temp.name) / (source + ".json")
        run = subprocess.run([sys.executable, "-B", str(CLI), "--repo", str(self.repo), "--source", source,
                              "--base", self.base, "--report", str(report)], capture_output=True)
        if not ok:
            self.assertNotEqual(run.returncode, 0)
            self.assertFalse(report.exists())
            return
        self.assertEqual(run.returncode, 0, run.stderr.decode())
        answer = json.loads(run.stdout)
        self.assertEqual(answer["graph_sha256"], hashlib.sha256(report.read_bytes()).hexdigest())
        self.assertEqual(json.loads(report.read_bytes())["workers"], answer["workers"])
        return [(row["slug"], row["change"]) for row in answer["workers"]]

    def test_static_transitive_reexport_changes_only_the_reachable_worker(self):
        self.write("backend/src/value.ts", 'export const value: number = 2;')
        self.assertEqual(self.check(self.commit()), [("a", "changed")])

    def test_ordinary_single_worker_change_skips_unrelated_worker_and_dirty_worktree(self):
        self.write(FUNCTIONS + "b/index.ts", 'export const standalone: boolean = true;')
        source = self.commit()
        self.write(FUNCTIONS + "a/index.ts", 'uncommitted input')
        self.assertEqual(self.check(source), [("b", "changed")])

    def test_unlocked_external_dynamic_missing_and_custom_packaging_are_held(self):
        cases = [(FUNCTIONS + "a/index.ts", 'export * from "https://example.invalid/unpinned.ts";'),
                 (FUNCTIONS + "a/index.ts", 'const f="./x.ts"; await import /* note */ (f);'),
                 (FUNCTIONS + "a/index.ts", 'import "./missing.ts";'),
                 ("backend/supabase/config.toml", '[functions.a]\nentrypoint="alternate.ts"\n'),
                 (FUNCTIONS + "a/deno.jsonc", '{}')]
        for path, content in cases:
            with self.subTest(path=path, content=content):
                self.git("checkout", "-q", self.base)
                self.write(path, content)
                self.check(self.commit(), ok=False)

    def test_removal_and_classification_transition_are_held(self):
        self.rows.pop()
        self.manifest()
        (self.repo / (FUNCTIONS + "b/index.ts")).unlink()
        self.check(self.commit(), ok=False)
        self.git("checkout", "-q", self.base)
        self.rows[0]["verifyJwt"] = False
        self.manifest()
        self.check(self.commit(), ok=False)

    def test_unused_dependency_and_css_only_release(self):
        self.write("backend/src/unrelated.ts", "export const unused=true;")
        self.write("admin/theme.css", "main{color:green}")
        self.assertEqual(self.check(self.commit()), [])


if __name__ == "__main__":
    unittest.main()
