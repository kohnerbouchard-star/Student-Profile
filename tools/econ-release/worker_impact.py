"""Resolve conservative package impact using immutable Git source and a pinned ESM parser."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tomllib

from package import FUNCTIONS, INVENTORY, blob_reader, canonical, describe, digest, git_commit, publish_new, tree

ENGINE = "node-22.23.1"
PARSER = Path(__file__).with_name("worker_graph.mjs")


def checked_graph(repo, commit):
    git_commit(repo, commit)
    files = tree(repo, commit)
    with blob_reader(repo) as read:
        modules = {p: read(e).decode("utf8") for p, e in files.items()
                   if p.startswith((FUNCTIONS, "backend/src/")) and p.endswith((".ts", ".js", ".mjs"))}
        configs = {p: json.loads(read(e)) for p, e in files.items()
                   if p.startswith(FUNCTIONS) and p.endswith("/deno.json")}
        lock = read(files[FUNCTIONS + "deno.lock"])
        policy = json.loads(read(files[INVENTORY]))
        provider = tomllib.loads(read(files["backend/supabase/config.toml"]).decode())
        roots = {}
        for category in ("canonicalFunctions", "compatibilityFunctions", "temporaryStagingFunctions", "sourceOnlyFunctions"):
            for row in policy[category]:
                slug = row["slug"]
                entry = FUNCTIONS + slug + "/index.ts"
                if category == "temporaryStagingFunctions" and entry not in files:
                    continue  # existing source-less historical acceptance probes cannot be published
                if row.get("entrypoint", entry) != entry or entry not in files or slug in roots:
                    raise ValueError("unexpected or ambiguous Edge entrypoint")
                setting = provider.get("functions", {}).get(slug, {})
                if set(setting) - {"verify_jwt"} or (category != "sourceOnlyFunctions" and
                    setting.get("verify_jwt", row.get("verifyJwt")) != row.get("verifyJwt")):
                    raise ValueError("custom packaging or inconsistent JWT policy requires separate review")
                roots[slug] = [category, row.get("verifyJwt")]
        for path in files:
            if (path.startswith(FUNCTIONS) and path != FUNCTIONS + "deno.lock" and
                path.split("/")[-1] in {"deno.jsonc", "deno.lock", "package.json", "import_map.json", "import_map.jsonc"}):
                raise ValueError("unsupported Edge resolution configuration")
    data = dict(modules=modules, configs=configs, roots=roots, lock=json.loads(lock), lockHash=digest(lock))
    parsed = subprocess.run(["node", "--no-warnings", "--experimental-vm-modules", str(PARSER)],
                            input=json.dumps(data).encode(), capture_output=True, timeout=120,
                            env={"PATH": os.environ["PATH"], "LANG": "C"})
    if parsed.returncode:
        # Only static diagnostics are emitted to the deploy caller.
        raise ValueError("immutable Edge dependency graph is unsupported or parser unavailable")
    # These files can change the provider compiler or project packaging. They are
    # bound by release.tar but have no equivalence proof in this ESM graph.
    other_config = {p: e.oid for p, e in files.items() if
                    p in {"backend/deno.json", "backend/deno.lock", "backend/tsconfig.json",
                          "backend/package.json", "backend/package-lock.json"} or
                    p.startswith("backend/supabase/") and p.count("/") == 2
                    and p.endswith((".json", ".toml")) and p != INVENTORY}
    return roots, json.loads(parsed.stdout), other_config


def qualify_workers(repo, source, base, rows, report_out=None):
    """rows must originate from verified_manifest for this exact source/base."""
    old = checked_graph(repo, base)
    current = old if base == source else checked_graph(repo, source)
    old_roots, before, previous_config = old
    new_roots, after, current_config = current
    if previous_config != current_config:
        raise ValueError("changed project compiler or deployment configuration needs separate review")
    review = {r["slug"]: r for r in rows}
    deltas = []
    for slug in sorted(set(before) | set(after) | set(review)):
        if slug in old_roots and slug in new_roots and old_roots[slug] != new_roots[slug]:
            raise ValueError("worker classification or verification policy changed")
        if slug in review and review[slug]["change"] == "removed":
            raise ValueError("retirement needs separate approved removal")
        if before.get(slug) == after.get(slug):
            if slug in review and review[slug]["classification"] == "unclassified":
                raise ValueError("unclassified Edge source")
            continue
        if slug not in review:
            raise ValueError("affected Edge worker missing from checked package")
        row = review[slug]
        if slug not in after:
            raise ValueError("retirement needs separate approved removal")
        deltas.append(dict(row, change="changed" if slug in before else "added", graph_sha256=after[slug]))
    report = dict(schema=1, engine=ENGINE, parser_sha256=digest(PARSER.read_bytes()),
                  qualifier_sha256=digest(Path(__file__).read_bytes()), base=base, source=source,
                  before=before, after=after, workers=deltas)
    encoded = canonical(report)
    if report_out:
        with publish_new(Path(report_out)) as stream:
            stream.write(encoded)
    return deltas, digest(encoded)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", type=Path, default=Path.cwd())
    p.add_argument("--source", required=True)
    p.add_argument("--base", required=True)
    p.add_argument("--report", type=Path)
    a = p.parse_args()
    manifest, _ = describe(a.repo, a.source, a.base)
    rows, identity = qualify_workers(a.repo, a.source, a.base, manifest["workers"], a.report)
    print(json.dumps({"workers": rows, "graph_sha256": identity}, sort_keys=True))


if __name__ == "__main__":
    main()
