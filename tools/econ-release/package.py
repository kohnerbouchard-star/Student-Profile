"""Create and check a reproducible, source-bound release.tar using Git objects only."""
import argparse
from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tarfile
import tempfile


REPOSITORY = "kohnerbouchard-star/Student-Profile"
FUNCTIONS = "backend/supabase/functions/"
MIGRATIONS = "backend/supabase/migrations/"
INVENTORY = "backend/supabase/edge-function-manifest.json"
FRONTEND_ROOTS = {"index.html", "favicon.ico", "admin", "auth", "assets", "frontend",
                  "player-terminal", "api", "scripts", "vercel.json", "package.json",
                  "package-lock.json", ".nvmrc", ".npmrc"}
GIT_SHA = re.compile(r"[0-9a-f]{40}")
SHA256 = re.compile(r"[0-9a-f]{64}")
MIGRATION = re.compile(r"([0-9]{14})_([a-z0-9_]+)\.sql")


def canonical(data):
    return (json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True) + "\n").encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git_env():
    # Local Git objects only. The reader needs no release roles or remote credentials.
    return {"PATH": os.environ["PATH"], "LANG": "C", "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": os.devnull, "GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"}


def git(repo, *args):
    return subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), *args],
                                   stdin=subprocess.DEVNULL, stderr=subprocess.PIPE, env=git_env())


def git_commit(repo, sha):
    if not GIT_SHA.fullmatch(sha) or git(repo, "cat-file", "-t", sha) != b"commit\n":
        raise ValueError("exact commit required")


@dataclass(frozen=True)
class Entry:
    mode: str
    oid: str
    size: int


def tree(repo, commit):
    result = {}
    for row in git(repo, "ls-tree", "-rlz", commit).split(b"\0")[:-1]:
        metadata, name = row.split(b"\t", 1)
        mode, kind, oid, size = metadata.decode("ascii").split()
        path = name.decode("utf-8")
        if (kind != "blob" or mode not in {"100644", "100755"}
                or any(x in {"", ".", ".."} or x.lower() == ".git" for x in path.split("/"))
                or "\\" in path or not path.isprintable() or path in result):
            raise ValueError("unsupported release tree entry")
        result[path] = Entry(mode, oid, int(size))
    return result


@contextmanager
def blob_reader(repo):
    process = subprocess.Popen(["git", "--no-replace-objects", "-C", str(repo), "cat-file", "--batch"],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=git_env())
    def read(entry):
        process.stdin.write((entry.oid + "\n").encode("ascii"))
        process.stdin.flush()
        expected = f"{entry.oid} blob {entry.size}\n".encode("ascii")
        if process.stdout.readline() != expected:
            raise ValueError("Git object header differs from source tree")
        content = process.stdout.read(entry.size)
        if len(content) != entry.size or process.stdout.read(1) != b"\n":
            raise ValueError("truncated Git object")
        return content
    try:
        yield read
    finally:
        process.stdin.close()
        process.stdout.close()
        if process.wait() != 0 and sys.exc_info()[0] is None:
            raise ValueError("could not finish reading Git objects")


def migrations(files, hashes):
    rows = []
    for path in sorted(p for p in files if p.startswith(MIGRATIONS)):
        if path == MIGRATIONS + ".gitkeep" and files[path].size == 0:
            continue
        match = MIGRATION.fullmatch(path[len(MIGRATIONS):])
        if not match:
            raise ValueError("invalid migration identity")
        version, name = match.groups()
        if rows and rows[-1]["version"] == version:
            raise ValueError("duplicate migration version")
        rows.append(dict(version=version, name=name, path=path, sha256=hashes[path]))
    if not rows:
        raise ValueError("empty migration history")
    return rows


def file_digest(files, hashes, selection):
    return digest(canonical([[p, files[p].mode, hashes[p]] for p in sorted(selection)]))


def workers(files, hashes, inventory):
    """Keep exact worker source changes separate from conservative dependency review.

    Edge modules can import other workers or backend/src. A change anywhere in
    that source boundary requires reconciling the deployed dependency graph.
    An impact record never authorizes redeployment of every worker in it.
    """
    categories = {}
    for key, category in [("canonicalFunctions", "canonical"), ("compatibilityFunctions", "compatibility"),
                          ("temporaryStagingFunctions", "staging-only"), ("sourceOnlyFunctions", "source-only")]:
        for item in inventory[key]:
            slug = item["slug"]
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or slug in categories:
                raise ValueError("ambiguous worker inventory")
            jwt = item.get("verifyJwt")
            if category != "source-only" and type(jwt) is not bool:
                raise ValueError("worker inventory needs an explicit verifyJwt setting")
            categories[slug] = (category, jwt)
    directories = {}
    dependency_paths = []
    for path in files:
        if path.startswith(FUNCTIONS):
            slug, slash, _ = path[len(FUNCTIONS):].partition("/")
            if slash and not slug.startswith("_"):
                directories.setdefault(slug, []).append(path)
        if (path.startswith((FUNCTIONS, "backend/src/"))
                or path.startswith("backend/supabase/") and "/" not in path[len("backend/supabase/"):]
                or path in {"backend/deno.json", "backend/deno.lock", "backend/package.json",
                            "backend/package-lock.json", "backend/tsconfig.json"}):
            dependency_paths.append(path)
    dependencies = file_digest(files, hashes, dependency_paths)
    result = {}
    for slug, paths in directories.items():
        category, jwt = categories.get(slug, ("unclassified", None))
        if category in {"canonical", "compatibility"} and FUNCTIONS + slug + "/index.ts" not in paths:
            raise ValueError("missing canonical worker entrypoint")
        result[slug] = dict(classification=category, verify_jwt=jwt,
                            source_sha256=file_digest(files, hashes, paths))
    if any(kind in {"canonical", "compatibility"} and slug not in result
           for slug, (kind, _) in categories.items()):
        raise ValueError("canonical worker source missing")
    return result, dependencies


def snapshot(repo, commit):
    files = tree(repo, commit)
    hashes = {}
    inventory = None
    with blob_reader(repo) as read:
        for path, entry in files.items():
            content = read(entry)
            hashes[path] = digest(content)
            if path == INVENTORY:
                inventory = json.loads(content)
    if inventory is None:
        raise ValueError("missing worker inventory")
    worker_map, dependency_digest = workers(files, hashes, inventory)
    return files, hashes, worker_map, dependency_digest


def describe(repo, source, base):
    git_commit(repo, source)
    git_commit(repo, base)
    git(repo, "merge-base", "--is-ancestor", base, source)
    current = snapshot(repo, source)
    previous = current if base == source else snapshot(repo, base)
    files, hashes, worker_map, dependencies = current
    base_files, base_hashes, old_workers, old_dependencies = previous
    history = migrations(files, hashes)
    old_history = migrations(base_files, base_hashes)
    if history[:len(old_history)] != old_history:
        raise ValueError("historical migration changed, removed or reordered")
    changes = []
    for path in sorted(set(files) | set(base_files)):
        if files.get(path) != base_files.get(path):
            changes.append(dict(path=path, before_sha256=base_hashes.get(path),
                                after_sha256=hashes.get(path)))
    impacted = []
    for slug in sorted(set(worker_map) | set(old_workers)):
        previous_worker = old_workers.get(slug)
        current_worker = worker_map.get(slug)
        if current_worker is None:
            change = "removed"
        elif previous_worker is None:
            change = "added"
        elif previous_worker != current_worker:
            change = "changed"
        elif dependencies != old_dependencies:
            change = "dependency-review"
        else:
            continue
        impacted.append(dict(slug=slug, change=change, **(current_worker or previous_worker)))
    frontend = [p for p in files if p.split("/", 1)[0] in FRONTEND_ROOTS]
    manifest = dict(schema=1, repository=REPOSITORY, source=source, base=base,
                    tree=git(repo, "rev-parse", source + "^{tree}").decode("ascii").strip(),
                    source_sha256=file_digest(files, hashes, files),
                    migrations=history, migration_history_sha256=digest(canonical(history)),
                    changes=changes, workers=impacted, worker_dependencies_sha256=dependencies,
                    frontend_sha256=file_digest(files, hashes, frontend))
    return manifest, files


class HashWriter:
    def __init__(self, output=None):
        self.output = output
        self.hash = hashlib.sha256()
        self.size = 0

    def write(self, data):
        if self.output is not None:
            self.output.write(data)
        self.hash.update(data)
        self.size += len(data)
        return len(data)


def archive_member(archive, path, content, mode):
    entry = tarfile.TarInfo(path)
    entry.size = len(content)
    entry.mode = mode
    archive.addfile(entry, io.BytesIO(content))


def render(repo, source, base, sink):
    manifest, files = describe(repo, source, base)
    with tarfile.open(fileobj=sink, mode="w|", format=tarfile.PAX_FORMAT) as archive:
        archive_member(archive, "manifest.json", canonical(manifest), 0o644)
        with blob_reader(repo) as read:
            for path in sorted(files):
                entry = files[path]
                archive_member(archive, "source/" + path, read(entry), int(entry.mode[-3:], 8))
    return manifest


@contextmanager
def publish_new(path):
    """Publish a complete private file; never overwrite a previous artifact."""
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".release-", delete=False) as scratch:
        try:
            yield scratch
            scratch.flush()
            os.fsync(scratch.fileno())
            os.link(scratch.name, path)
        finally:
            os.unlink(scratch.name)


def verified_manifest(repo, source, base, archive, package_id):
    if not SHA256.fullmatch(package_id):
        raise ValueError("expected exact lowercase package SHA256")
    expected = HashWriter()
    manifest = render(repo, source, base, expected)
    if expected.hash.hexdigest() != package_id:
        raise ValueError("reviewed package ID does not match exact Git source and base")
    # Received bytes are never parsed, decompressed or extracted.
    descriptor = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as stream:
        meta = os.fstat(stream.fileno())
        if not stat.S_ISREG(meta.st_mode) or meta.st_size != expected.size:
            raise ValueError("invalid artifact type or length")
        if hashlib.file_digest(stream, "sha256").hexdigest() != package_id:
            raise ValueError("received artifact digest mismatch")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build")
    check = sub.add_parser("check")
    for command in [build, check]:
        command.add_argument("--repo", type=Path, default=Path.cwd())
        command.add_argument("--source", required=True)
        command.add_argument("--base", required=True)
    build.add_argument("--output", type=Path, required=True)
    check.add_argument("--input", type=Path, required=True)
    check.add_argument("--package-id", required=True)
    check.add_argument("--manifest-out", type=Path)
    args = parser.parse_args()
    if args.command == "build":
        with publish_new(args.output) as output:
            sink = HashWriter(output)
            render(args.repo, args.source, args.base, sink)
        print(sink.hash.hexdigest())
    else:
        manifest = verified_manifest(args.repo, args.source, args.base, args.input, args.package_id)
        if args.manifest_out:
            with publish_new(args.manifest_out) as output:
                output.write(canonical(manifest))
        print(args.package_id)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TypeError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Package refused: {exc}")
