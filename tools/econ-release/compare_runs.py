"""Compare one reviewed pair of hosted PR or merge-group runs using GitHub GETs.

The JSON plan binds case (positive or negative), event, head/ref, eligibleSince,
old/new runs {id,attempt,path,blob}, and aggregate {job,app}. PR plans also bind
pr, base, merge. Map each old job in pairs [{purpose,applies,reason?,old,new}].
Each selector has job, app, expect, and optionally step and jobExpect. expect
is a terminal conclusion or 'missing'. Optional sourceBlobs binds additional
scripts to Git blob IDs. See test_compare_runs.py for complete sample plans.
Supply the digest from independent review. Output covers only this pair.
"""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

REPO = "kohnerbouchard-star/Student-Profile"
CANDIDATE = ".github/workflows/econ-release-verify.yml"
REQUIRED = "Econovaria required result"
CONCLUSIONS = {"success", "failure", "skipped", "cancelled", "timed_out",
               "action_required", "neutral", "stale", "startup_failure"}
SHA = re.compile(r"[0-9a-f]{40}")
WORKFLOW = re.compile(r"\.github/workflows/[A-Za-z0-9._-]+\.ya?ml")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON field")
        result[key] = value
    return result


def integer(value):
    return type(value) is int and value > 0


def exact_sha(v):
    return isinstance(v, str) and SHA.fullmatch(v) and v != "0" * 40


def timestamp(v):
    require(isinstance(v, str) and v.endswith("Z"), "expected UTC timestamp")
    return datetime.fromisoformat(v[:-1] + "+00:00")


def get(endpoint):
    result = subprocess.run(["gh", "api", "--method", "GET", "repos/" + REPO + "/" + endpoint],
                            capture_output=True, timeout=45)
    require(result.returncode == 0, "GitHub GET failed for " + endpoint.split("?")[0])
    return json.loads(result.stdout, object_pairs_hook=unique)


def current_source(plan):
    head, ref = plan["head"], plan["ref"]
    require(exact_sha(head) and isinstance(ref, str) and 0 < len(ref) <= 255
            and ".." not in ref and re.fullmatch(r"[A-Za-z0-9._/-]+", ref), "invalid ref or head")
    if plan["event"] == "pull_request":
        require(integer(plan["pr"]) and exact_sha(plan["base"]) and exact_sha(plan["merge"]), "invalid PR pins")
        pr = get("pulls/" + str(plan["pr"]))
        require(pr["state"] == "open" and pr["number"] == plan["pr"]
                and pr["head"]["sha"] == head and pr["head"]["ref"] == ref
                and pr["head"]["repo"]["full_name"] == REPO
                and pr["base"]["repo"]["full_name"] == REPO and pr["base"]["sha"] == plan["base"]
                and pr["merge_commit_sha"] == plan["merge"], "PR moved or merge source unverified")
        merge = get("git/commits/" + plan["merge"])
        require(merge["sha"] == plan["merge"] and [p["sha"] for p in merge["parents"]] == [plan["base"], head],
                "PR merge graph differs")
        return [head, plan["merge"]]
    require(plan["event"] == "merge_group", "unsupported event")
    require(ref.startswith("gh-readonly-queue/"), "expected merge-group ref")
    current = get("git/ref/heads/" + quote(ref, safe="/"))
    require(current["ref"] == "refs/heads/" + ref and current["object"]["type"] == "commit"
            and current["object"]["sha"] == head, "merge group moved")
    return [head]


def read_run(plan, side):
    pin = plan[side]
    require(set(pin) == {"id", "attempt", "path", "blob"} and integer(pin["id"]) and integer(pin["attempt"])
            and WORKFLOW.fullmatch(pin["path"]) and exact_sha(pin["blob"]), "invalid pinned workflow run")
    row = get("actions/runs/" + str(pin["id"]))
    require(row["repository"]["full_name"] == REPO and row["head_repository"]["full_name"] == REPO
            and row["id"] == pin["id"] and row["run_attempt"] == pin["attempt"]
            and row["path"] == pin["path"] and row["head_sha"] == plan["head"]
            and row["head_branch"] == plan["ref"] and row["event"] == plan["event"]
            and row["status"] == "completed" and row["conclusion"] in CONCLUSIONS
            and integer(row["check_suite_id"]), "wrong, stale or incomplete " + side + " run")
    require(timestamp(plan["eligibleSince"]) <= timestamp(row["run_started_at"])
            <= timestamp(row["updated_at"]) <= datetime.now(timezone.utc), "run outside reviewed interval")
    if plan["event"] == "pull_request":
        prs = row["pull_requests"]
        require(len(prs) == 1 and prs[0]["number"] == plan["pr"] and prs[0]["head"]["sha"] == plan["head"]
                and prs[0]["base"]["sha"] == plan["base"], "run PR identity differs")
    return row


def workflow_jobs(run):
    base = f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100&page="
    jobs, seen = {}, set()
    total = None
    for page in range(1, 21):
        listing = get(base + str(page))
        if total is None:
            total = listing["total_count"]
            require(type(total) is int and 0 < total <= 2000, "empty or oversized job inventory")
        rows = listing["jobs"]
        require(listing["total_count"] == total and len(rows) == min(100, total-len(seen)),
                "incomplete job inventory")
        for job in rows:
            require(integer(job["id"]) and job["id"] not in seen and job["run_id"] == run["id"]
                    and job["run_attempt"] == run["run_attempt"] and job["head_sha"] == run["head_sha"]
                    and job["status"] == "completed" and job["conclusion"] in CONCLUSIONS, "invalid identity or job state")
            seen.add(job["id"])
            jobs.setdefault(job["name"], []).append(job)
        if len(seen) == total:
            return jobs
    raise ValueError("job inventory exceeds page limit")


def verify_blobs(pins, commits):
    # Tree metadata provides modes and blob IDs without retrieving file contents.
    for path, blob in pins.items():
        require(isinstance(path, str) and len(path) <= 512 and re.fullmatch(r"[A-Za-z0-9._/-]+", path)
                and all(p not in ("", ".", "..") for p in path.split("/")) and exact_sha(blob),
                "invalid source blob pin")
    for sha in commits:
        commit = get("git/commits/" + sha)
        tree = commit["tree"]["sha"]
        require(commit["sha"] == sha and exact_sha(tree), "missing exact commit tree")
        listing = get("git/trees/" + tree + "?recursive=1")
        require(listing["sha"] == tree and listing["truncated"] is False, "partial Git tree metadata")
        found = {}
        for row in listing["tree"]:
            path = row["path"]
            if path in pins:
                require(path not in found and row["type"] == "blob" and row["mode"] in ("100644","100755"),
                        "duplicate or non-file matched mapped source")
                found[path] = row["sha"]
        require(found == pins, "workflow or mapped source bytes differ")


def sample(selector, run, jobs, cache):
    fields = {"job", "app", "expect"}
    step = selector.get("step")
    require(set(selector) == fields | ({"step", "jobExpect"} if step is not None else set())
            and isinstance(selector["job"], str) and selector["job"].strip()
            and integer(selector["app"]) and selector["expect"] in CONCLUSIONS | {"missing"}, "invalid job selector")
    candidates = jobs.get(selector["job"], [])
    require(len(candidates) <= 1, "ambiguous job name: " + selector["job"])
    if not candidates:
        require(selector["expect"] == "missing" and step is None, "missing mapped job: " + selector["job"])
        return {"job": selector["job"], "conclusion": "missing", "app": None}
    job = candidates[0]
    cache_key = (run["id"], job["id"])
    if cache_key not in cache:
        prefix = f"https://api.github.com/repos/{REPO}/check-runs/"
        url = job["check_run_url"]
        require(isinstance(url, str) and url.startswith(prefix) and re.fullmatch("[1-9][0-9]*", url[len(prefix):]),
                "job lacks same-repository check run")
        check = get("check-runs/" + url[len(prefix):])
        require(str(check["id"]) == url[len(prefix):] and check["head_sha"] == run["head_sha"]
                and check["check_suite"]["id"] == run["check_suite_id"] and check["name"] == job["name"]
                and check["status"] == job["status"] and check["conclusion"] == job["conclusion"],
                "check-run identity or conclusion differs from job")
        cache[cache_key] = check
    check = cache[cache_key]
    require(integer(check["app"]["id"]) and check["app"]["id"] == selector["app"], "unexpected check producer")
    conclusion = job["conclusion"]
    reported = {"job": job["name"], "jobId": job["id"], "checkRun": check["id"], "app": check["app"]["id"],
                "jobConclusion": conclusion}
    if step is not None:
        require(isinstance(step, str) and step.strip() and selector["jobExpect"] == conclusion, "unexpected parent job state")
        steps = [s for s in job["steps"] if s["name"] == step]
        require(len(steps) <= 1, "ambiguous step name")
        if steps:
            require(steps[0]["status"] == "completed" and steps[0]["conclusion"] in CONCLUSIONS, "unfinished mapped step")
        conclusion = steps[0]["conclusion"] if steps else "missing"
        reported["step"] = step
    require(conclusion == selector["expect"], "mapped outcome differs from reviewed case")
    return {**reported, "conclusion": conclusion}


def compare(plan):
    require(plan.get("case") in {"positive", "negative"} and plan["new"]["path"] == CANDIDATE
            and plan["old"]["path"] != CANDIDATE and plan["old"]["id"] != plan["new"]["id"], "invalid comparison case")
    sources = current_source(plan)
    runs = {side: read_run(plan, side) for side in ("old", "new")}
    blobs = dict(plan.get("sourceBlobs", {}))
    for side in runs:
        path, blob = plan[side]["path"], plan[side]["blob"]
        require(blobs.setdefault(path, blob) == blob, "ambiguous source pin")
    require(len(blobs) <= 256, "too many source pins")
    verify_blobs(blobs, sources)
    jobs = {side: workflow_jobs(run) for side, run in runs.items()}
    pairs = plan["pairs"]
    require(type(pairs) is list and 0 < len(pairs) <= 500, "missing or oversized comparison map")
    cache, observed, covered = {}, [], {"old": set(), "new": set()}
    failure_witness = False
    for p in pairs:
        require(isinstance(p["purpose"], str) and p["purpose"].strip() and type(p["applies"]) is bool, "unreviewed mapping")
        pair = {side: sample(p[side], runs[side], jobs[side], cache) for side in runs}
        for side in pair:
            require(side != "new" or pair[side]["job"] != REQUIRED, "aggregate cannot stand in for a mapped check")
            covered[side].add(pair[side]["job"])
        outcomes = [x["conclusion"] for x in pair.values()]
        if p["applies"]:
            old_ok, new_ok = [v == "success" for v in outcomes]
            require(old_ok == new_ok, "applicable checks diverged between old and new")
            require(old_ok or outcomes[0] == outcomes[1] or outcomes[1] == "failure",
                    "replacement did not preserve the observed failure")
            failure_witness |= not old_ok
        else:
            require(isinstance(p.get("reason"), str) and p["reason"].strip()
                    and all(v in ("skipped", "missing") for v in outcomes), "unjustified non-applicable outcome")
        observed.append({"purpose": p["purpose"], "applies": p["applies"], "reason": p.get("reason"), **pair})
    require(set(jobs["old"]) <= covered["old"], "old workflow contains unmapped jobs")
    require(any(p["applies"] for p in pairs), "no applicable check observed")
    require(failure_witness == (plan["case"] == "negative"), "wrong case for observed outcomes")
    agg = plan["aggregate"]
    require(set(agg) == {"job", "app"} and agg["job"] == REQUIRED, "wrong required result identity")
    outcome = "failure" if failure_witness else "success"
    aggregate = sample({**agg, "expect": outcome}, runs["new"], jobs["new"], cache)
    allowed_terminal = {"failure", "cancelled", "timed_out"} if failure_witness else {"success"}
    require(runs["new"]["conclusion"] in allowed_terminal, "workflow and aggregate differ")
    # A superseding attempt or ref movement during pagination invalidates the pair.
    for side in runs:
        latest = read_run(plan, side)
        require(latest["check_suite_id"] == runs[side]["check_suite_id"]
                and latest["conclusion"] == runs[side]["conclusion"], "run changed")
    require(current_source(plan) == sources, "source changed")
    return {"scope": "reviewed-run-pair", "case": plan["case"], "event": plan["event"], "head": plan["head"],
            "sourceCommits": sources, "ref": plan["ref"], "sourceBlobs": blobs,
            "runs": {s: {**plan[s], "conclusion": runs[s]["conclusion"]} for s in runs},
            "mappings": observed, "aggregate": aggregate,
            "otherCandidateJobs": sorted(set(jobs["new"]) - covered["new"] - {REQUIRED}),
            "retirementAuthorized": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--plan", required=True, type=Path)
    parser.add_argument("--plan-sha256", required=True)
    args = parser.parse_args()
    try:
        raw = args.plan.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        require(len(raw) <= 2**20 and digest == args.plan_sha256, "reviewed plan digest differs")
        report = compare(json.loads(raw, object_pairs_hook=unique))
        print(json.dumps({**report, "planSha256": digest}, sort_keys=True))
        return 0
    except (KeyError, ValueError, TypeError, OSError, subprocess.SubprocessError, AttributeError) as error:
        print("Hosted comparison held: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
