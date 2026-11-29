#!/usr/bin/env python3
"""Read-only provenance and consumer comparison for the Econovaria cutover.

Reads immutable Git objects; never executes a workflow, shell snippet, or GitHub
API call. Requires Python 3.10+ and PyYAML. A successful local inventory is not an
approval to retire anything. An altered/removed baseline workflow causes HOLD.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

import yaml

BASE = "3b4d70093b15d178ecb343d964b0f441de4fe042"
REPO = "kohnerbouchard-star/student-profile"
SCOPES = [".github", "scripts", "ops", "docs", "README.md", "CONTRIBUTING.md", "package.json", "vercel.json"]
SCHED_SCOPES = ["backend/supabase/migrations", "ops", "scripts", "api"]
WORKFLOW_PATH = re.compile(r"^\.github/workflows/[^/]+\.ya?ml$")
SHA = re.compile(r"^[0-9a-f]{40}$")
ARTIFACT_ACTIONS = {
    "actions/upload-artifact": "upload", "actions/download-artifact": "download",
    "dawidd6/action-download-artifact": "download", "actions/attest": "attest",
    "actions/attest-build-provenance": "attest",
}
ARTIFACT_KEYS = {
    "name", "pattern", "path", "subject-path", "artifact-ids", "run-id", "repository", "workflow",
    "branch", "commit", "event", "workflow_conclusion", "retention-days", "overwrite",
    "if-no-files-found", "merge-multiple", "include-hidden-files", "skip-decompress",
}
TRIGGER_SELECTORS = {"branches", "branches-ignore", "paths", "paths-ignore", "tags", "tags-ignore", "types", "workflows"}
GH_ENDPOINT_RE = re.compile(r"actions/(workflows|runs|artifacts)(?:/([^\s'\"?]+))?", re.I)
GH_DISPATCH_RE = re.compile(r"""(?<![\w-])gh[ \t]+workflow[ \t]+(?:run|view)[ \t]+(?:"([^"]+)"|'([^']+)'|([^\s\\]+))""")
GH_RUN_DOWNLOAD = re.compile(r"(?<![\w-])gh[ \t]+run[ \t]+download\b")
GH_RUN_LIST = re.compile(r"(?<![\w-])gh[ \t]+run[ \t]+list\b")
ART_NAME_RE = re.compile(r"""(?:--name(?:[ \t]|=)+|-n[ \t]+)(?:"([^"]+)"|'([^']+)'|([^\s\\]+))""")
CRON_MATCH = r"cron[.](schedule(_in_database)?|unschedule|alter_job)[[:space:]]*\("
STATUS_ENDPOINT = re.compile(r"createCommitStatus|/statuses/|(?:checks|checksuites)\.create|/check-runs", re.I)
STATUS_NAME = re.compile(r"""(?:["']?context["']?)\s*:\s*(?:"([^"]+)"|'([^']+)'|process\.env\.([A-Z0-9_]+))""")
# Only direct equivalent GitHub-provided SHA templates. Different local env and
# outputs remain unresolved, even if they sound like the same source commit.
SAME_SHA = re.compile(r"\$\{\{\s*github\.sha\s*\}\}|\$\{GITHUB_SHA\}|\$GITHUB_SHA\b")
PR_OR_PUSH_SHA = re.compile(r"\$\{\{\s*github\.event\.pull_request\.head\.sha\s*\|\|\s*github\.sha\s*\}\}")
DIRECT_SCRIPT = re.compile(r"(?<![A-Za-z0-9_./-])(?:\./)?(?:scripts|ops|backend|player-terminal|admin|api|frontend)/[A-Za-z0-9_./-]+\.(?:mjs|cjs|js|ts|tsx|sh|sql|json|py|ps1|ya?ml)(?![A-Za-z0-9_./-])")
PACKAGE_FILES = [
    "package.json", "package-lock.json", "backend/package.json", "backend/package-lock.json",
    "player-terminal/package.json", "player-terminal/package-lock.json", "backend/deno.json",
    "backend/deno.lock", ".nvmrc", ".npmrc",
]


class GuardError(Exception):
    pass


class GHActionsLoader(yaml.BaseLoader):
    """BaseLoader leaves 'on' as a string; enforce unique mapping keys."""

    def construct_mapping(self, node, deep=False):
        output = super().construct_mapping(node, deep=deep)
        if len(output) != len(node.value):
            raise GuardError(f"duplicate YAML key at line {node.start_mark.line + 1}")
        return output


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def as_map(value):
    return value if isinstance(value, dict) else {}


def as_list(value):
    return [] if value is None else value if isinstance(value, list) else [value]


def static(value):
    return isinstance(value, str) and not re.search(r"\$|\{\{", value)


def sorted_unique(values):
    return sorted(set(values))


class Tree:
    def __init__(self, repo, sha):
        if not SHA.fullmatch(sha) or self._git(repo, "rev-parse", "--verify", f"{sha}^{{commit}}").strip() != sha:
            raise GuardError("provide a full immutable commit SHA present in the local object database")
        self.repo, self.sha = repo, sha
        self.path_blobs = {}
        for entry in self.run("ls-tree", "-rz", "--full-tree", self.sha).split("\0"):
            if entry:
                metadata, path = entry.split("\t", 1)
                mode, kind, oid = metadata.split()
                if kind == "blob":
                    self.path_blobs[path] = (mode, oid)

    @staticmethod
    def _git(repo, *args, allow_no_match=False):
        p = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(repo), *args], capture_output=True,
            encoding="utf-8", errors="replace", check=False,
            env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_OPTIONAL_LOCKS": "0"},
        )
        # git grep exits with 1 for no matches, never mask an actual error.
        if p.returncode and not (allow_no_match and p.returncode == 1):
            raise GuardError(f"git {args[0]} failed ({p.returncode}): {p.stderr.strip()}")
        return p.stdout

    def run(self, *args, **kwargs):
        return self._git(self.repo, *args, **kwargs)

    def read(self, path):
        return self.run("show", f"{self.sha}:{path}")

    def grep_files(self, regex, scopes):
        out = self.run("grep", "-ilz", "-E", "-e", regex, self.sha, "--", *scopes, allow_no_match=True)
        return [value.removeprefix(f"{self.sha}:") for value in out.split("\0") if value]


def load_decisions(csv_file, sha, paths):
    with csv_file.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    found = {}
    for row in rows:
        path = row["File"]
        if path in found or not WORKFLOW_PATH.fullmatch(path):
            raise GuardError(f"invalid or repeated audit path: {path!r}")
        rec = row["Recommendation"]
        if rec not in {"KEEP", "SUSPEND", "DELETE"}:
            raise GuardError(f"invalid recommendation for {path}: {rec!r}")
        expected = f"https://github.com/{REPO}/blob/{sha}/{path}"
        # Repo slug isn't case significant. The file path is.
        actual = row["Source"].split("/blob/", 1)
        if (len(actual) != 2 or f"{actual[0].lower()}/blob/{actual[1]}" != expected):
            raise GuardError(f"audit row not pinned to this exact tree: {path}")
        found[path] = {
            "recommendation": rec,
            "before_acting": row["Before acting"],
            "target_plan": row.get("Replacement or dependency", ""),
        }
    if found.keys() != paths:
        raise GuardError(f"audit coverage differs: missing {sorted(paths - found.keys())}; extra {sorted(found.keys() - paths)}")
    if sha == BASE and Counter(value["recommendation"] for value in found.values()) != {"KEEP": 107, "SUSPEND": 71, "DELETE": 13}:
        raise GuardError("recommendation counts do not match the exact baseline cutover contract")
    return found


def workflow_events(raw):
    if isinstance(raw, str):
        return {raw: None}
    if isinstance(raw, list) and all(isinstance(x, str) for x in raw):
        return dict.fromkeys(raw)
    if isinstance(raw, dict):
        return raw
    raise GuardError("'on' must name events")


def trigger_shape(event, raw):
    if event == "schedule":
        return raw or []
    data = as_map(raw)
    result = {key: data[key] for key in TRIGGER_SELECTORS if key in data}
    if event in ("workflow_dispatch", "workflow_call"):
        result["inputs"] = {
            name: {k: spec[k] for k in ("type", "required", "options") if k in spec}
            for name, raw_spec in as_map(data.get("inputs")).items()
            for spec in [as_map(raw_spec)]
        }
        result["secret_names"] = sorted(as_map(data.get("secrets")))
        result["output_names"] = sorted(as_map(data.get("outputs")))
    return result


def apis_in_text(source):
    """Literal reference hints only, not a shell/JS interpreter."""
    refs = []
    for line_no, line in enumerate(source.splitlines(), 1):
        for match in GH_ENDPOINT_RE.finditer(line):
            object_kind, token = match.groups()
            token = (token or "").split("/", 1)[0]
            refs.append({"line": line_no, "kind": f"actions/{object_kind}", "literal": token if static(token) and token else None})
        for match in GH_DISPATCH_RE.finditer(line):
            token = next(x for x in match.groups() if x is not None)
            refs.append({"line": line_no, "kind": "gh workflow", "literal": token if static(token) else None})
        if GH_RUN_DOWNLOAD.search(line):
            match = ART_NAME_RE.search(line)
            selector = next(x for x in match.groups() if x is not None) if match else None
            refs.append({"line": line_no, "kind": "gh run download", "literal": selector})
        if GH_RUN_LIST.search(line):
            refs.append({"line": line_no, "kind": "gh run list", "literal": None})
    return refs


def script_status_hints(step, ambient):
    # Match demonstrated JavaScript/curl conventions. Arbitrary status calls
    # and script indirection still require the owner-side check-run/API export.
    inline = [step.get("run") or "", as_map(step.get("with")).get("script") or ""]
    status = []
    for block in inline:
        if not STATUS_ENDPOINT.search(block):
            continue
        seen = set()
        for match in STATUS_NAME.finditer(block):
            double, single, env = match.groups()
            hint = double or single or ambient.get(env)
            seen.add(hint if static(hint) else "")
        status.extend(sorted(seen) or [""])
    return sorted_unique(status)


def artifact_identity(value):
    return SAME_SHA.sub("<github.sha>", value)


def read_workflow(tree, path, blob):
    source = tree.read(path)
    try:
        data = yaml.load(source, Loader=GHActionsLoader)
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), dict):
            raise GuardError("invalid YAML workflow/job mapping")
        events = workflow_events(data.get("on"))
        jobs, artifacts, custom_statuses = {}, [], []
        for job_id, job in sorted(data["jobs"].items()):
            if not isinstance(job, dict):
                raise GuardError(f"invalid job {job_id}")
            name = job.get("name", job_id)
            if not isinstance(name, str):
                raise GuardError(f"invalid display name for {job_id}")
            job_body = canonical(job)
            jobs[job_id] = {
                "display_name_template": name,
                "context_is_dynamic": not static(name) or "matrix" in as_map(job.get("strategy")) or "uses" in job,
                "needs": sorted(as_list(job.get("needs"))),
                "conditional": "if" in job,
                "environment_name": as_map(job["environment"]).get("name") if isinstance(job.get("environment"), dict) else job.get("environment"),
                "reusable_workflow": job.get("uses"),
                "definition_sha256": hashlib.sha256(job_body.encode()).hexdigest(),
                "direct_source_path_hints": sorted_unique(match[0].removeprefix("./") for match in DIRECT_SCRIPT.finditer(job_body)
                                                          if match[0].removeprefix("./") in tree.path_blobs),
            }
            for i, step in enumerate(job.get("steps") or [], 1):
                ambient = {**as_map(data.get("env")), **as_map(job.get("env")), **as_map(step.get("env"))}
                for hint in script_status_hints(step, ambient):
                    custom_statuses.append({"job": job_id, "step": i, "context_hint": hint or None})
                action = step.get("uses", "")
                role = ARTIFACT_ACTIONS.get(action.split("@", 1)[0].lower())
                if role:
                    options = as_map(step.get("with"))
                    artifacts.append({
                        "job": job_id, "step": i, "step_id": step.get("id"), "role": role,
                        "uses": action, "selector": {k: options[k] for k in ARTIFACT_KEYS if k in options},
                        "conditional": "if" in step or "if" in job,
                        "definition_sha256": digest(step),
                    })
        return {
            "name": data.get("name", path), "blob": blob,
            "events": {event: trigger_shape(event, raw) for event, raw in events.items()},
            "events_sha256": digest(events),
            "ambient_sha256": digest({k: v for k, v in data.items() if k not in {"jobs", "name", "on"}}),
            "jobs": jobs, "artifacts": artifacts, "runtime_api_mentions": apis_in_text(source),
            "custom_status_write_hints": custom_statuses,
        }
    except (GuardError, yaml.YAMLError, TypeError, RecursionError, KeyError, AttributeError, ValueError) as e:
        raise GuardError(f"{path}: {type(e).__name__} parsing workflow ({str(e).splitlines()[0]})") from e


def file_refs(tree, target_paths):
    filenames = {Path(path).name: path for path in target_paths}
    # First use Git's binary-aware prefilter; then collect exact literal tokens
    # without returning whole source lines. A mention is not execution evidence.
    regex = r"(?<![A-Za-z0-9_-])(" + "|".join(re.escape(x) for x in sorted(filenames)) + r")(?![A-Za-z0-9_./-])"
    if not filenames:
        return {}
    pattern = re.compile(regex)
    paths = tree.grep_files(r"\.ya?ml", SCOPES)
    refs = defaultdict(set)
    for path in paths:
        for no, line in enumerate(tree.read(path).splitlines(), 1):
            for match in pattern.finditer(line):
                target = filenames[match.group(1)]
                if target != path:
                    refs[target].add((path, no))
    return {
        target: [{"path": path, "line": no, "classification": "documentation" if path.endswith((".md", ".mdx")) else "non_md_reference"}
                 for path, no in sorted(locations)]
        for target, locations in refs.items()
    }


def schedules(tree):
    path = "vercel.json"
    config = json.loads(tree.read(path)) if path in tree.path_blobs else {}
    return {
        "vercel_json_present": path in tree.path_blobs,
        "vercel_crons": config.get("crons", []),
        "postgres_cron_source_markers": {path: tree.path_blobs[path][1] for path in tree.grep_files(CRON_MATCH, SCHED_SCOPES)},
    }


def expected_reusable(path):
    if path.startswith("./"):
        return path[2:]
    return None


def graph(workflows):
    names, uploads, labels, statuses = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    for path, workflow in workflows.items():
        names[workflow["name"]].append(path)
        for job_id, job in workflow["jobs"].items():
            labels[job["display_name_template"]].append({"path": path, "job": job_id})
        for item in workflow["artifacts"]:
            opts = item["selector"]
            name = opts.get("name", "artifact")
            if item["role"] == "upload":
                base_name = artifact_identity(name)
                # For on.push only, the PR-head alternative falls back to
                # github.sha. An extra possible producer is not runtime proof.
                push_name = PR_OR_PUSH_SHA.sub("<github.sha>", base_name) if "push" in workflow["events"] else base_name
                for alias in sorted_unique([base_name, push_name]):
                    uploads[alias].append({
                        "path": path, "job": item["job"], "step": item["step"],
                        "matched_as_push_fallback": alias != base_name,
                    })
        for item in workflow["custom_status_write_hints"]:
            if item["context_hint"]:
                statuses[item["context_hint"]].append({"path": path, "job": item["job"], "step": item["step"]})

    observers, reusable, downloader, shell_downloader = [], [], [], []
    for path, workflow in workflows.items():
        for name in as_list(workflow["events"].get("workflow_run", {}).get("workflows")):
            observers.append({"consumer": path, "producer_name": name, "matching_source_paths": names[name]})
        for job_id, job in workflow["jobs"].items():
            uses = job["reusable_workflow"]
            if uses:
                target = expected_reusable(uses)
                reusable.append({
                    "caller": path, "job": job_id, "uses": uses, "local_target": target,
                    "same_ref_callable": target in workflows and "workflow_call" in workflows[target]["events"] if target else None,
                })
        for item in workflow["artifacts"]:
            if item["role"] != "download":
                continue
            selector = item["selector"]
            external_repo = selector.get("repository")
            if external_repo and external_repo.lower() != REPO:
                mode = "external_or_expression_requiring_resolution"
            elif "run-id" in selector or item["uses"].split("@", 1)[0] != "actions/download-artifact":
                mode = "explicit_or_external_run"
            else:
                mode = "same_run"
            # Only join exact selector strings. An expression match is a hint;
            # repository/ref/run/attempt, job conditions and artifact contents
            # still need observed evidence. Pattern and ID selectors need review.
            candidates = uploads[artifact_identity(selector["name"])] if "name" in selector else []
            if mode == "same_run":
                candidates = [hit for hit in candidates if hit["path"] == path]
            elif mode == "external_or_expression_requiring_resolution":
                candidates = []
            downloader.append({
                "consumer": path, "job": item["job"], "step": item["step"], "scope": mode,
                "matching_source_uploads": candidates, "selector": selector,
                "dynamic_selector_or_pattern": any(not static(selector[k]) for k in {"name", "run-id", "repository"} & selector.keys())
                or "pattern" in selector or "artifact-ids" in selector,
            })
        for usage in workflow["runtime_api_mentions"]:
            if usage["kind"] == "gh run download":
                name = usage["literal"]
                shell_downloader.append({
                    "consumer": path, "line": usage["line"], "artifact_name_hint": name,
                    "matching_source_uploads": uploads[artifact_identity(name)] if name else [],
                })
    return {
        "workflow_run_observers": observers, "workflow_call_sites": reusable,
        "custom_status_context_write_hints": statuses, "shell_download_mentions": shell_downloader,
        "artifact_downloads": downloader,
        "duplicate_source_job_name_templates": {name: hits for name, hits in labels.items() if len(hits) > 1},
    }


def inventory(tree, decisions=None, extra_targets=()):
    paths = {path for path in tree.path_blobs if WORKFLOW_PATH.fullmatch(path)}
    for path in paths:
        if tree.path_blobs[path][0] not in {"100644", "100755"}:
            raise GuardError(f"workflow must be a regular text blob: {path}")
    audit = load_decisions(decisions, tree.sha, paths) if decisions else {}
    workflows = {path: read_workflow(tree, path, tree.path_blobs[path][1]) for path in sorted(paths)}
    structure = graph(workflows)
    refs = file_refs(tree, set(paths) | set(extra_targets))
    events = Counter(event for metadata in workflows.values() for event in metadata["events"])
    jobs = [job for metadata in workflows.values() for job in metadata["jobs"].values()]
    artifacts = Counter(item["role"] for metadata in workflows.values() for item in metadata["artifacts"])
    direct_sources = set(PACKAGE_FILES)
    for job in jobs:
        direct_sources.update(job["direct_source_path_hints"])
    return {
        "schema_version": 1, "commit": tree.sha,
        "counts": {
            "workflow_files": len(workflows), "job_templates": len(jobs),
            "dynamic_or_matrix_or_reusable_job_templates": sum(x["context_is_dynamic"] for x in jobs),
            "event_subscriptions": {event: events[event] for event in sorted(events.keys() | {"schedule", "workflow_call"})},
            "artifact_action_roles": dict(artifacts),
            "literal_custom_status_contexts": len(structure["custom_status_context_write_hints"]),
            "audit_recommendations": dict(Counter(x["recommendation"] for x in audit.values())),
        },
        "audit": audit, "workflows": workflows, **structure,
        "tracked_literal_workflow_filename_mentions": refs, "filename_mention_scope": SCOPES,
        "scheduler_source": schedules(tree),
        "direct_workflow_source_blobs": {p: tree.path_blobs[p][1] if p in tree.path_blobs else None for p in sorted(direct_sources)},
        "vercel_git_trigger_source": as_map(json.loads(tree.read("vercel.json"))).get("git") if "vercel.json" in tree.path_blobs else None,
        "limits": {
            "effective_github_rules": "unverified (rulesets/classic protection and external checks are not in Git)",
            "workflow_enabled_state": "unverified",
            "artifact_runtime": "unverified (expression resolution, producer source/head/run/attempt/digest/expiry and out-of-repo consumers)",
            "live_schedules": "unverified (only Vercel config and textual Postgres cron markers checked)",
            "official_status_names": "unverified (source labels are job templates, not required status contexts)",
            "external_callers": "unverified (outside source scope and dynamically constructed selectors need runtime/owner review)",
        },
        "cutover_authorized": False,
    }


def compare(base, candidate):
    old, new = base["workflows"], candidate["workflows"]
    removed = sorted(old.keys() - new.keys())
    edited = sorted(path for path in old.keys() & new.keys() if old[path]["blob"] != new[path]["blob"])
    added = sorted(new.keys() - old.keys())
    evidence = {}
    for path in removed + edited:
        legacy = old[path]
        proposed = new.get(path)
        proposed_jobs = proposed["jobs"] if proposed else {}
        changed_jobs = [
            {"source_job": job_id, "name_template": job["display_name_template"], "exact_definition_still_at_path": job == proposed_jobs.get(job_id)}
            for job_id, job in legacy["jobs"].items()
            if job != proposed_jobs.get(job_id) or not proposed or legacy["name"] != proposed["name"]
            or legacy["ambient_sha256"] != proposed["ambient_sha256"] or legacy["events_sha256"] != proposed["events_sha256"]
        ]
        evidence[path] = {
            "audit_recommendation": base["audit"].get(path, {}).get("recommendation", "UNKNOWN"),
            "archived_receipt_precondition": base["audit"].get(path, {}).get("before_acting", ""),
            "candidate_status": "removed" if not proposed else "edited",
            "source_name": legacy["name"],
            "original_events": legacy["events"],
            "event_definition_changed": not proposed or legacy["events_sha256"] != proposed["events_sha256"],
            "affected_job_templates": changed_jobs,
            "producer_artifacts": [item for item in legacy["artifacts"] if item["role"] in {"upload", "attest"}],
            "former_candidate_download_consumers": [
                {"path": x["consumer"], "step": x.get("step"), "line": x.get("line")}
                for x in base["artifact_downloads"] + base["shell_download_mentions"]
                if any(hit["path"] == path for hit in x["matching_source_uploads"])
            ],
            "custom_status_write_hints": legacy["custom_status_write_hints"],
            "former_observers": [x["consumer"] for x in base["workflow_run_observers"] if path in x["matching_source_paths"]],
            "former_local_call_sites": [f"{x['caller']}:{x['job']}" for x in base["workflow_call_sites"] if path == x["local_target"]],
            "candidate_literal_references": candidate["tracked_literal_workflow_filename_mentions"].get(path, []),
            "required_evidence": [
                "old and new exact check context + source app + rule scope + run and failure equivalence",
                "a required result exists for each applicable PR and merge-group event; missing, canceled, or skipped required work fails the aggregate",
                "workflow_caller/observer/dispatch paths and filters, artifact schemas and observed consumers, schedule owners",
                "reversible archive/rollback and confirm no second publisher is active",
            ],
        }
    dangling_observers = [x for x in candidate["workflow_run_observers"] if len(x["matching_source_paths"]) != 1]
    dangling_calls = [x for x in candidate["workflow_call_sites"] if x["same_ref_callable"] is False]
    schedule_changed = base["scheduler_source"] != candidate["scheduler_source"]
    publisher_changed = base["vercel_git_trigger_source"] != candidate["vercel_git_trigger_source"]
    direct_before, direct_after = base["direct_workflow_source_blobs"], candidate["direct_workflow_source_blobs"]
    supporting_source_changed = sorted(p for p in direct_before if direct_after.get(p) != direct_before[p])
    if removed or edited or dangling_observers or dangling_calls or schedule_changed or publisher_changed or supporting_source_changed:
        status = "HOLD_BASELINE_PRODUCERS_OR_CONSUMERS_CHANGED"
    elif added:
        status = "ADDITIONAL_WORKFLOW_FILES_NO_LEGACY_RETIREMENT"
    else:
        status = "NO_BASELINE_WORKFLOW_FILE_CHANGE"
    return {
        "schema_version": 1, "baseline": base["commit"], "candidate": candidate["commit"],
        "source_disposition": status, "removed": removed, "edited": edited, "added": added,
        "schedule_sources_changed": schedule_changed, "vercel_git_trigger_source_changed": publisher_changed,
        "referenced_supporting_source_changed": supporting_source_changed,
        "dangling_or_ambiguous_workflow_run": dangling_observers,
        "dangling_reusable_calls": dangling_calls,
        "removed_or_edited_workflow_evidence_requirements": evidence,
        "limits": candidate["limits"],
        "note": "Always HOLD cutover until owner-side rules and live consumer evidence are reconciled. No source-only result grants authority; use only source-only candidates for offline verification.",
        "cutover_authorized": False,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--matrix", type=Path, required=True, help="Audited baseline workflow decision/matrix CSV")
    parser.add_argument("--baseline", default=BASE, help="Full exact audited commit (default: 2026-11-27 baseline)")
    parser.add_argument("--candidate", help="Optional full commit SHA to compare; default: emit baseline inventory")
    args = parser.parse_args(argv)
    try:
        base = inventory(Tree(args.repo, args.baseline), args.matrix)
        if args.candidate:
            candidate_tree = Tree(args.repo, args.candidate)
            candidate = inventory(candidate_tree, extra_targets=base["workflows"].keys())
            candidate["direct_workflow_source_blobs"].update({
                path: candidate_tree.path_blobs[path][1] if path in candidate_tree.path_blobs else None
                for path in base["direct_workflow_source_blobs"]
            })
            result = compare(base, candidate)
        else:
            result = base
        json.dump(result, sys.stdout, sort_keys=True, indent=2, ensure_ascii=True, allow_nan=False)
        print()
        return 3 if result.get("source_disposition", "").startswith("HOLD") else 0
    except (GuardError, OSError, ValueError, KeyError) as e:
        print(f"workflow parity inventory refused: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
