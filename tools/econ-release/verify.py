"""Select the immutable Git range and enforce the one required Verify result."""
import argparse
import json
import os
import re
import subprocess
import sys


REPOSITORY = "kohnerbouchard-star/Student-Profile"
RELEASE_REFS = {"refs/heads/main", "refs/heads/release/candidate"}
JOBS = {"source", "application", "replay", "package", "attest"}


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], text=True).strip()


def is_release_event(event):
    if event in {"push", "workflow_dispatch"}:
        return True
    if event in {"pull_request", "merge_group"}:
        return False
    raise ValueError("unrecognized Verify event")


def require_release_ref(env):
    if (env["GITHUB_REPOSITORY"] != REPOSITORY or env["GITHUB_REF"] not in RELEASE_REFS
            or env["GITHUB_REF_PROTECTED"] != "true"
            or env["WORKFLOW_SOURCE"] != env["GITHUB_SHA"]):
        raise ValueError("release build requires its exact protected source and workflow")


def select_range(event, env):
    source = env["GITHUB_SHA"]
    if not re.fullmatch("[0-9a-f]{40}", source) or git("rev-parse", "HEAD") != source:
        raise ValueError("checked out source differs from event")
    release = is_release_event(event)
    if release:
        require_release_ref(env)
    # Dispatch may explicitly compare against the previously installed release.
    # A receiver must verify this base against its own installed release.
    base = env.get("COMPARISON_BASE") or git("rev-parse", source + "^1")
    if not re.fullmatch("[0-9a-f]{40}", base) or git("rev-parse", base + "^{commit}") != base:
        raise ValueError("expected an exact comparison commit")
    if subprocess.run(["git", "--no-replace-objects", "merge-base", "--is-ancestor", base, source]).returncode:
        raise ValueError("comparison commit is outside source history")
    return source, base


def required(event, needs, cancelled):
    release = is_release_event(event)
    if cancelled != "false":
        raise ValueError("workflow cancellation or unknown state")
    if not isinstance(needs, dict) or set(needs) != JOBS:
        raise ValueError("incomplete Verify job set")
    for name, details in sorted(needs.items()):
        expected = "skipped" if name == "attest" and not release else "success"
        if not isinstance(details, dict) or details.get("result") != expected:
            raise ValueError(f"{name} required {expected}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("range", "result"))
    args = parser.parse_args()
    env = os.environ
    if args.command == "result":
        required(env["GITHUB_EVENT_NAME"], json.loads(env["VERIFY_NEEDS"]), env["VERIFY_CANCELLED"])
    else:
        source, base = select_range(env["GITHUB_EVENT_NAME"], env)
        with open(env["GITHUB_OUTPUT"], "a", encoding="ascii") as outputs:
            print(f"source={source}\nbase={base}", file=outputs)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Verify refused: {exc}")
