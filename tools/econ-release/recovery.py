"""Read-only release recovery decisions. No database or provider credentials are used."""

import argparse
import difflib
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys


BUSINESS_BRANCH = "chore/staging-suffix-permission-preflight-20261126"
BUSINESS_ATTACH = "8f18124f40baddcbccc69de94a789ab52cf7ddcf"
BUSINESS_BOOTSTRAP = "9cf72d54287c3039cf4496d16543a35300fac045"
BUSINESS_PREDECESSOR = "aa5bf196d4eb9e5d056bf7f852827b318be837b8"
BUSINESS_REQUEST = "scripts/operations/staging-business-attachment/request.json"
BUSINESS_INVERSE = "scripts/operations/staging-business-attachment/detach-economic-writers.sql"
INVERSE_SHA256 = "86a823ace20f457aab9c238bfb316b52206a69e6fc34059033114b18a9fbef8b"


def verify_business_lineage(repository):
    """Check the last fetched branch using immutable Git objects, without checking it out."""
    def git(*args):
        return subprocess.check_output(
            ["git", "--no-replace-objects", "-C", str(repository), *args],
            stderr=subprocess.DEVNULL,
            env={"PATH": "/usr/local/bin:/usr/bin:/bin", "GIT_NO_LAZY_FETCH": "1",
                 "GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1"}
        )

    reference = f"refs/remotes/origin/{BUSINESS_BRANCH}"
    if git("rev-parse", "--verify", reference).decode().strip() != BUSINESS_ATTACH:
        raise ValueError("Reserved Business ref moved; requalify the original inverse")
    ancestry = [(BUSINESS_ATTACH, BUSINESS_BOOTSTRAP), (BUSINESS_BOOTSTRAP, BUSINESS_PREDECESSOR)]
    for child, parent in ancestry:
        if git("show", "-s", "--format=%P", child).decode().strip() != parent:
            raise ValueError("Business attachment lineage changed")
    if git("diff", "--name-only", "-z", BUSINESS_BOOTSTRAP, BUSINESS_ATTACH) != (BUSINESS_REQUEST + "\0").encode():
        raise ValueError("Business attachment includes additional paths")
    raw = git("cat-file", "blob", f"{BUSINESS_ATTACH}:{BUSINESS_INVERSE}")
    if hashlib.sha256(raw).hexdigest() != INVERSE_SHA256:
        raise ValueError("Business inverse packet changed")
    return {"ref": reference, "head": BUSINESS_ATTACH, "bootstrap": BUSINESS_BOOTSTRAP,
            "reservedNextPath": BUSINESS_REQUEST, "operation": "detach-open",
            "inverseSha256": INVERSE_SHA256, "observed": "local-git-objects",
            # Issued adapter's core predicate at the pinned attach revision, sql.mjs:118–122.
            "inverseRequires": {
                "ledgerRows": 468, "latestVersion": "20260921044500",
                "ledgerSha256": "abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312",
                "absentSchemas": ["staging_campaign", "staging_non_campaign",
                                  "staging_writer_hold", "staging_writer_admission"],
            }}


BASE_CONFIG = "9b55e0277d3bc0c2e0ad95539b1fd0cc508c1a2621aa7dff957f8d5c16634835"
CUTOVER_CONFIG = "799fef8285aa82c9f69b2da5ab2b91890406fd0c11f0d8f8133dd7b4af2b91b8"


def publisher_patch(source, direction):
    """Print-only switch proposal. Both inputs and both results are byte pinned."""
    old = b'      "release/production": true,\n'
    new = (b'      "release/production": false,\n'
           b'      "release/candidate": false,\n'
           b'      "release/staging-request": false,\n')
    observed = hashlib.sha256(source).hexdigest()
    if observed == BASE_CONFIG:
        original, replacement = source, source.replace(old, new)
    elif observed == CUTOVER_CONFIG:
        original, replacement = source.replace(new, old), source
    else:
        raise ValueError("Unaudited Vercel config; re-review before generating a patch")
    if (hashlib.sha256(original).hexdigest(), hashlib.sha256(replacement).hexdigest()) != (BASE_CONFIG, CUTOVER_CONFIG):
        raise ValueError("Vercel patch round trip failed")
    before, after = (original, replacement) if direction == "forward" else (replacement, original)
    return b"".join(difflib.diff_bytes(difflib.unified_diff, before.splitlines(True), after.splitlines(True),
                                       fromfile=b"a/vercel.json", tofile=b"b/vercel.json"))


def check_publisher_source(config, carrier, environment="production"):
    """One prerequisite. Provider-side exclusive ownership and in-flight drain are separate."""
    if carrier == BUSINESS_BRANCH or not isinstance(carrier, str) or not carrier:
        raise ValueError("Reserved or missing carrier")
    git_config = config.get("git") if isinstance(config, dict) else None
    enabled = git_config.get("deploymentEnabled") if isinstance(git_config, dict) else None
    if environment not in {"staging", "production"}:
        raise ValueError("Unknown release environment")
    if enabled is False:
        return
    required = {"main", "release/candidate", "release/staging-request", carrier}
    if environment == "production":
        required.add("release/production")
    if not isinstance(enabled, dict) or any(enabled.get(ref) is not False for ref in required):
        raise ValueError("Git deployment remains enabled or unspecified for a release ref")
    # Matching wildcard rules can also enable a publisher. Require an unambiguous policy.
    if any(value is not False and any(char in ref for char in "*?[]{}!()")
           for ref, value in enabled.items()):
        raise ValueError("Ambiguous Git deployment pattern")


@dataclass(frozen=True)
class Backend:
    # Immutable hashes of canonical ledger and the deployed backend inventory.
    ledger: str
    inventory: str

    def __post_init__(self):
        for value in (self.ledger, self.inventory):
            if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
                raise ValueError("Missing exact backend identity")


@dataclass(frozen=True)
class Hold:
    target: str
    package: str
    generation: int
    predecessor: Backend
    committed: Backend

    def __post_init__(self):
        if (not self.target or not isinstance(self.package, str)
                or not re.fullmatch("[0-9a-f]{64}", self.package)
                or type(self.generation) is not int or self.generation < 1
                or self.predecessor.ledger == self.committed.ledger):
            raise ValueError("Fresh hold must bind distinct exact ledger outcomes")


def reopen_action(hold, target, package, generation, observed, commit_package):
    """Decide under the target lock; the adapter must compare-and-swap that same generation.

    commit_package is read from the transaction journal: None is an observed absent
    marker, never a lookup error. Both the ledger and deployed worker are required.
    """
    if (target, package, generation) != (hold.target, hold.package, hold.generation):
        raise ValueError("Wrong target, package or stale hold generation")
    if observed == hold.predecessor and commit_package is None:
        return "reopen-predecessor"
    if observed == hold.committed and commit_package == hold.package:
        return "reopen-committed"
    raise ValueError("Unresolved ledger, worker or commit marker; retain hold")


def switch_publisher(expected, requested, generation, observed_generation, active, in_flight):
    """Return a single proposed grant change after readback inside the authority lock.

    active is the full observed issuer set including native integrations. An empty
    set is the drained interval during a transfer. Re-read before the next phase.
    """
    identities = {"legacy", "replacement"}
    if (expected not in identities | {None} or requested not in identities | {None}
            or (expected is None) == (requested is None)):
        raise ValueError("Hand off through a drained interval")
    if (type(generation) is not int or generation < 1 or generation != observed_generation
            or type(in_flight) is not int or in_flight != 0):
        raise ValueError("Publisher generation changed or operations remain unsettled")
    owners = set() if expected is None else {expected}
    if active != owners:
        raise ValueError("Unexpected publisher or provider integration still active")
    return requested, generation + 1


def frontend_rollback_action(alias, promoted_id, fallback_id, backend, qualified):
    """Plan only an alias change, given the reviewed build/backend compatibility matrix."""
    if (not isinstance(promoted_id, str) or not isinstance(fallback_id, str)
            or not all(re.fullmatch("dpl_[A-Za-z0-9]+", x) for x in (promoted_id, fallback_id))
            or promoted_id == fallback_id):
        raise ValueError("Two distinct immutable provider deployment IDs required")
    if (fallback_id, backend) not in qualified:
        raise ValueError("Rollback build lacks qualification against this backend")
    if alias == fallback_id:
        return "already-at-fallback"
    if alias == promoted_id:
        return "route-to-reviewed-fallback"
    raise ValueError("Alias drift; inspect the provider before changing routing")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    lineage = commands.add_parser("business-lineage", help="verify a separately fetched rollback ref")
    lineage.add_argument("repository", type=Path)
    publisher = commands.add_parser("publisher-source", help="check the repository Git deployment settings")
    publisher.add_argument("config", type=Path)
    publisher.add_argument("carrier")
    patch = commands.add_parser("publisher-patch", help="print the audited Vercel Git config diff")
    patch.add_argument("direction", choices=["forward", "reverse"])
    patch.add_argument("--config", type=Path, default=Path(__file__).resolve().parents[2] / "vercel.json")
    args = parser.parse_args()
    try:
        if args.command == "business-lineage":
            print(json.dumps(verify_business_lineage(args.repository), sort_keys=True))
        elif args.command == "publisher-patch":
            sys.stdout.buffer.write(publisher_patch(args.config.read_bytes(), args.direction))
        else:
            check_publisher_source(json.loads(args.config.read_bytes()), args.carrier)
            print("Release refs excluded from Git-triggered Vercel deployments in source")
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Recovery preflight held: {exc}\n")


if __name__ == "__main__":
    main()
