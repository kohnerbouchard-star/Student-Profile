"""Attest the one allowed container replacement in the frozen Task 9 runner."""
from datetime import datetime, timezone
import re


def reset_database(command, assert_owner, supabase, sandbox):
    # As in loan-review-transition-binding.mjs, CLI 2.109.1 replaces PG17
    # during db reset. The later native restart must retain the replacement ID.
    def inspect(container):
        record = command(["docker", "inspect", "--type", "container", "--format",
                          "{{.Id}} {{.Image}} {{.State.Running}} {{.Created}}", container])
        identity, image, running, created = record.split()
        assert identity == container and running == "true", "Database ownership changed"
        assert re.fullmatch(r"sha256:[a-f0-9]{64}", image), "Missing immutable database image"
        return image, datetime.fromisoformat(created.replace("Z", "+00:00"))

    daemon_query = ["docker", "info", "--format", "{{.ID}}"]
    daemon = command(daemon_query)
    assert daemon, "Local Docker daemon identity missing"
    original = assert_owner()
    image, created = inspect(original)
    start = datetime.now(timezone.utc)
    assert created <= start, "Invalid original database creation time"
    command([supabase, "db", "reset", "--workdir", "backend", "--local"], cwd=sandbox, seconds=300)
    replacement = assert_owner()
    assert replacement != original, "Reset did not replace the database"
    new_image, created = inspect(replacement)
    assert command(daemon_query) == daemon, "Docker daemon changed during reset"
    assert new_image == image, "Database image changed during reset"
    assert start <= created <= datetime.now(timezone.utc), "Replacement was not created during reset"
    assert not command(["docker", "container", "ls", "--all", "--no-trunc", "--filter",
                        f"id={original}", "--format", "{{.ID}}"]), "Prior database still exists"
    return replacement
