"""Exercise the public collector CLI with a disposable GET-only gh executable."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from compare_runs import CANDIDATE, REPO, REQUIRED

ROOT = Path(__file__).resolve().parent
HEAD, BASE, MERGE = "a" * 40, "b" * 40, "c" * 40
APP = 12345
OLD = ".github/workflows/example-old.yml"
ISO = "2026-01-02T01:02:03Z"
MOCK = """#!PYTHON
import json, os, sys
from pathlib import Path
if sys.argv[1:4] != ['api', '--method', 'GET'] or len(sys.argv) != 5:
    sys.exit('unexpected method')
if not sys.argv[4].startswith('repos/kohnerbouchard-star/Student-Profile/'):
    sys.exit('unexpected destination')
key = sys.argv[4].removeprefix('repos/kohnerbouchard-star/Student-Profile/')
with open(os.environ['TEST_CALLS'], 'a') as output: output.write(key + '\\n')
responses=json.loads(Path(os.environ['TEST_RESPONSES']).read_bytes())
if key not in responses: sys.exit(3)
print(json.dumps(responses[key]))
"""


class Comparison(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        gh = self.root / "gh"
        gh.write_text(MOCK.replace("PYTHON", sys.executable))
        gh.chmod(0o700)

    def fixture(self, negative=False, group=False):
        event = "merge_group" if group else "pull_request"
        ref = "gh-readonly-queue/main/pr-7-test" if group else "example-release-check"
        state = "skipped" if negative else "success"
        new_state = "failure" if negative else "success"
        plan = {"case": "negative" if negative else "positive", "event": event, "head": HEAD, "ref": ref,
                "eligibleSince": "2026-01-01T00:00:00Z",
                "old": {"id": 11, "attempt": 1, "path": OLD, "blob": "d" * 40},
                "new": {"id": 22, "attempt": 1, "path": CANDIDATE, "blob": "e" * 40},
                "aggregate": {"job": REQUIRED, "app": APP},
                "sourceBlobs": {"scripts/feature.test.js": "f" * 40},
                "pairs": [
                    {"purpose": "Exercise the mapped feature assertions", "applies": True,
                     "old": {"job": "Old feature suite", "expect": state, "app": APP},
                     "new": {"job": "Verify suites", "step": "Feature assertions", "expect": new_state,
                             "jobExpect": new_state, "app": APP}},
                    {"purpose": "Guard environment-only action", "applies": False,
                     "reason": "Neither PR nor merge-group workflows perform environment writes",
                     "old": {"job": "Old gated stage", "expect": "skipped", "app": APP},
                     "new": {"job": "Gated stage", "expect": "missing", "app": APP}}
                ]}
        responses = {}
        if group:
            responses["git/ref/heads/" + ref] = {"ref": "refs/heads/" + ref, "object": {"type": "commit", "sha": HEAD}}
            commits = [HEAD]
        else:
            plan.update(pr=7, base=BASE, merge=MERGE)
            responses["pulls/7"] = {"number": 7, "state": "open", "head": {"sha": HEAD, "ref": ref, "repo": {"full_name": REPO}},
                                    "base": {"sha": BASE, "repo": {"full_name": REPO}}, "merge_commit_sha": MERGE}
            responses["git/commits/" + MERGE] = {"sha": MERGE, "parents": [{"sha": BASE}, {"sha": HEAD}]}
            commits = [HEAD, MERGE]
        pins = {OLD: "d" * 40, CANDIDATE: "e" * 40, **plan["sourceBlobs"]}
        for index, commit in enumerate(commits):
            tree = str(index + 1) * 40
            responses.setdefault("git/commits/" + commit, {"sha": commit})["tree"] = {"sha": tree}
            responses["git/trees/" + tree + "?recursive=1"] = {
                "sha": tree, "truncated": False,
                "tree": [{"type": "blob", "mode": "100644", "sha": blob, "path": path}
                         for path, blob in pins.items()]
            }

        for side, name in [("old", OLD), ("new", CANDIDATE)]:
            run_id = plan[side]["id"]
            run = {"repository": {"full_name": REPO}, "head_repository": {"full_name": REPO}, "run_attempt": 1, "id": run_id,
                   "path": name, "head_sha": HEAD, "head_branch": ref, "event": event, "status": "completed",
                   "conclusion": "success" if side == "old" else new_state, "check_suite_id": run_id * 10,
                   "run_started_at": ISO, "updated_at": ISO, "pull_requests":
                   [] if group else [{"number": 7, "head": {"sha": HEAD}, "base": {"sha": BASE}}]}
            responses["actions/runs/" + str(run_id)] = run
            jobs = [("Old feature suite", state), ("Old gated stage", "skipped")] if side == "old" else [
                ("Verify suites", new_state), (REQUIRED, new_state)]
            rows = []
            for i, (job, result) in enumerate(jobs):
                identity = run_id * 100 + i
                url = f"https://api.github.com/repos/{REPO}/check-runs/{identity}"
                rows.append({"id": identity, "name": job, "run_id": run_id, "run_attempt": 1,
                             "head_sha": HEAD, "status": "completed", "conclusion": result, "check_run_url": url,
                             "steps": [{"name": "Feature assertions", "conclusion": new_state, "status": "completed"}]})
                responses[f"check-runs/{identity}"] = {"id": identity, "name": job, "head_sha": HEAD,
                    "check_suite": {"id": run_id * 10}, "status": "completed", "conclusion": result, "app": {"id": APP}}
            responses[f"actions/runs/{run_id}/attempts/1/jobs?per_page=100&page=1"] = {"jobs": rows, "total_count": len(rows)}
        return plan, responses

    def query(self, plan, responses, good, bad_digest=False):
        file = self.root / "plan.json"
        file.write_text(json.dumps(plan))
        (self.root / "responses.json").write_text(json.dumps(responses))
        env = {"PATH": str(self.root), "TEST_RESPONSES": str(self.root / "responses.json"),
               "TEST_CALLS": str(self.root / "calls"), "PYTHONDONTWRITEBYTECODE": "1"}
        digest = "0" * 64 if bad_digest else hashlib.sha256(file.read_bytes()).hexdigest()
        p = subprocess.run([sys.executable, "-B", str(ROOT / "compare_runs.py"), "--plan", str(file), "--plan-sha256", digest],
                           cwd=self.root, env=env, capture_output=True, text=True)
        if good:
            self.assertEqual(p.returncode, 0, p.stderr)
            report = json.loads(p.stdout)
            self.assertFalse(report["retirementAuthorized"])
            self.assertEqual(report["planSha256"], digest)
            return report
        self.assertNotEqual(p.returncode, 0)
        self.assertEqual(p.stdout, "")

    def test_pr_and_merge_group_positive_and_fail_closed_negative(self):
        for group in (False, True):
            for negative in (False, True):
                with self.subTest(group=group, negative=negative):
                    report = self.query(*self.fixture(negative, group), True)
                    self.assertEqual(report["aggregate"]["conclusion"], "failure" if negative else "success")
                    self.assertEqual(report["aggregate"]["app"], APP)
                    self.assertEqual(report["mappings"][1]["new"]["conclusion"], "missing")

    def test_negative_old_cancelled_and_new_aggregate_must_fail(self):
        plan, data = self.fixture(negative=True)
        jobs = data["actions/runs/11/attempts/1/jobs?per_page=100&page=1"]["jobs"]
        jobs[0]["conclusion"] = data["check-runs/1100"]["conclusion"] = "cancelled"
        plan["pairs"][0]["old"]["expect"] = "cancelled"
        self.query(plan, data, True)
        for result in ("success", "skipped", "cancelled"):
            with self.subTest(result=result):
                data["actions/runs/22/attempts/1/jobs?per_page=100&page=1"]["jobs"][1]["conclusion"] = result
                data["check-runs/2201"]["conclusion"] = result
                self.query(plan, data, False)

    def test_wrong_heads_attempts_source_and_producers(self):
        for change in ("head", "branch", "app", "suite", "blob", "attempt", "event", "stale", "merge"):
            plan, data = self.fixture()
            if change == "head":
                data["actions/runs/11"]["head_sha"] = BASE
            elif change == "branch":
                data["actions/runs/22"]["head_branch"] = "stale"
            elif change == "app":
                data["check-runs/2200"]["app"]["id"] += 1
            elif change == "suite":
                data["check-runs/1100"]["check_suite"]["id"] += 1
            elif change == "blob":
                tree = data["git/trees/" + "2" * 40 + "?recursive=1"]
                next(row for row in tree["tree"] if row["path"] == CANDIDATE)["sha"] = HEAD
            elif change == "attempt":
                data["actions/runs/11"]["run_attempt"] += 1
            elif change == "event":
                data["actions/runs/22"]["event"] = "push"
            elif change == "stale":
                plan["eligibleSince"] = "2026-01-03T00:00:00Z"
            else:
                data["pulls/7"]["merge_commit_sha"] = HEAD
            with self.subTest(change=change):
                self.query(plan, data, False)

    def test_missing_ambiguous_and_not_applicable_contract(self):
        for change in ("missing", "ambiguous", "undocumented", "truncated", "unmapped", "neutral", "unexpected-skip"):
            plan, data = self.fixture()
            old = data["actions/runs/11/attempts/1/jobs?per_page=100&page=1"]
            if change == "missing":
                old["jobs"].pop(0)
                old["total_count"] = 1
            elif change == "ambiguous":
                old["jobs"].append({**old["jobs"][0], "id": 3300})
                old["total_count"] = 3
            elif change == "undocumented":
                del plan["pairs"][1]["reason"]
            elif change == "truncated":
                old["total_count"] += 1
            elif change == "unmapped":
                del plan["pairs"][1]
            else:
                old["jobs"][0]["conclusion"] = data["check-runs/1100"]["conclusion"] = (
                    "skipped" if change == "unexpected-skip" else "neutral")
            with self.subTest(change=change):
                self.query(plan, data, False)

    def test_pagination_and_checked_digest(self):
        plan, data = self.fixture(group=True)
        path = "actions/runs/22/attempts/1/jobs?per_page=100&page="
        jobs = data[path + "1"]["jobs"]
        more = [{**jobs[0], "id": 5000 + i, "name": "Other " + str(i)} for i in range(99)]
        data[path + "1"] = {"total_count": 101, "jobs": jobs[:1] + more}
        data[path + "2"] = {"total_count": 101, "jobs": jobs[1:]}
        report = self.query(plan, data, True)
        self.assertEqual(len(report["otherCandidateJobs"]), 99)
        self.query(plan, data, False, bad_digest=True)


if __name__ == "__main__":
    unittest.main()
