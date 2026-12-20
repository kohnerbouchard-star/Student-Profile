from datetime import datetime, timezone
import subprocess
import unittest

from task9_reset import reset_database


class Task9Reset(unittest.TestCase):
    def run_reset(self, fault=None):
        old = "a" * 64
        new = "b" * 64
        reset = False

        def owner():
            if reset and fault == "foreign":
                raise AssertionError("Unexpected project, name or port")
            return new if reset and fault != "retained" else old

        def command(argv, **options):
            nonlocal reset
            if argv == ["supabase", "db", "reset", "--workdir", "backend", "--local"]:
                self.assertFalse(reset)
                self.assertEqual(options, {"cwd": "fixture", "seconds": 300})
                if fault == "failed":
                    raise subprocess.CalledProcessError(1, argv)
                reset = True
                return ""
            if argv == ["docker", "info", "--format", "{{.ID}}"]:
                return "other" if reset and fault == "daemon" else "local"
            if argv[:2] == ["docker", "inspect"]:
                self.assertEqual(argv[-1], owner())
                image = "d" if reset and fault == "image" else "c"
                created = datetime.now(timezone.utc).isoformat()
                if reset and fault in ("stale", "future"):
                    created = "2000-01-01T00:00:00Z" if fault == "stale" else "2999-01-01T00:00:00Z"
                return f"{owner()} sha256:{image * 64} true {created}"
            self.assertEqual(argv, ["docker", "container", "ls", "--all", "--no-trunc",
                                    "--filter", f"id={old}", "--format", "{{.ID}}"])
            if fault == "unknown":
                raise subprocess.CalledProcessError(1, argv)
            return old if fault == "still-exists" else ""

        return reset_database(command, owner, "supabase", "fixture")

    def test_restart_targets_the_replayed_container(self):
        self.assertEqual(self.run_reset(), "b" * 64)

    def test_ambiguous_or_unowned_replacement_rejected(self):
        for fault in ("retained", "foreign", "daemon", "image", "stale", "future", "still-exists"):
            with self.subTest(fault=fault), self.assertRaises(AssertionError):
                self.run_reset(fault)
        for fault in ("failed", "unknown"):
            with self.subTest(fault=fault), self.assertRaises(subprocess.CalledProcessError):
                self.run_reset(fault)
