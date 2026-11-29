"""Change only the disposable Supabase runner's three TOML port keys."""
import os
from pathlib import Path
import re
import socket
import sys
import tomllib

TARGETS = {("api", "port"), ("db", "port"), ("db", "shadow_port")}
SECTION = re.compile(r"^\s*\[([^\[\]]+)\]\s*(?:#.*)?$")
VALUE = re.compile(r"^(\s*)(port|shadow_port)(\s*=\s*)([0-9]+)(\s*(?:#.*)?)$")


def rewrite(text, ports):
    if set(ports) != TARGETS or len(set(ports.values())) != len(TARGETS):
        raise ValueError("distinct expected port keys required")
    before = tomllib.loads(text)
    seen = set()
    section = ""
    output = []
    for line in text.splitlines(keepends=True):
        stripped = line.rstrip("\r\n")
        section_match = SECTION.fullmatch(stripped)
        if section_match:
            section = section_match[1]
        value_match = VALUE.fullmatch(stripped)
        key = (section, value_match[2]) if value_match else None
        if key in TARGETS:
            assert key not in seen
            seen.add(key)
            line = "".join((value_match[1], value_match[2], value_match[3],
                            str(ports[key]), value_match[5], line[len(stripped):]))
        output.append(line)
    if seen != TARGETS:
        raise ValueError("missing expected TOML port keys")
    for (table, name), port in ports.items():
        before[table][name] = port
    result = "".join(output)
    if tomllib.loads(result) != before:
        raise ValueError("configuration outside the expected ports changed")
    return result


def main():
    if (os.environ.get("GITHUB_ACTIONS"), os.environ.get("GITHUB_REPOSITORY"),
        os.environ.get("GITHUB_REF")) != ("true", "kohnerbouchard-star/Student-Profile",
                                          "refs/heads/ops/econovaria-verify-shadow-20261127"):
        raise SystemExit("disposable Verify-only runner required")
    config = Path("backend/supabase/config.toml")
    bindings = []
    try:
        for _ in TARGETS:
            binding = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            bindings.append(binding)
            binding.bind(("0.0.0.0", 0))
        ports = dict(zip(sorted(TARGETS), (s.getsockname()[1] for s in bindings)))
        config.write_text(rewrite(config.read_text(), ports))
        print("Allocated disposable ports:", *[f"{t}.{k}={p}" for (t, k), p in ports.items()])
    finally:
        for binding in bindings:
            binding.close()


if __name__ == "__main__":
    main()
