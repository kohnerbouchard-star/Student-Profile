"""Private synthetic target exercising recovery decisions; never emits an apply receipt."""

import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

from recovery import Backend, BUSINESS_BRANCH, Hold, check_publisher_source, frontend_rollback_action
from recovery import reopen_action, switch_publisher

TOOL = Path(__file__).with_name("recovery.py")


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.before = Backend(digest("disposable ledger before"), digest("worker A"))
        self.after = Backend(digest("disposable ledger after"), digest("worker B"))
        self.package = digest("disposable package")
        self.hold = Hold("isolated-fixture", self.package, 3, self.before, self.after)
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE hold (target TEXT PRIMARY KEY, package TEXT, generation INTEGER, held INTEGER);
            CREATE TABLE backend (ledger TEXT, inventory TEXT, journal_package TEXT);
            CREATE TABLE route (deployment TEXT);
            CREATE TABLE publisher (principal TEXT, generation INTEGER, unsettled INTEGER);
            INSERT INTO route VALUES ('dpl_newBuild');
            INSERT INTO publisher VALUES ('legacy', 1, 0);
        """)
        self.db.execute("INSERT INTO hold VALUES (?, ?, 3, 1)", (self.hold.target, self.package))
        self.db.execute("INSERT INTO backend VALUES (?, ?, NULL)", (self.before.ledger, self.before.inventory))
        self.db.commit()

    def update_backend(self, state, marker):
        self.db.execute("UPDATE backend SET ledger=?, inventory=?, journal_package=?",
                        (state.ledger, state.inventory, marker))

    def backend(self):
        return self.db.execute("SELECT ledger,inventory,journal_package FROM backend").fetchone()

    def reopen(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            target, package, generation, held = self.db.execute("SELECT * FROM hold").fetchone()
            self.assertEqual(held, 1)
            ledger, inventory, marker = self.backend()
            outcome = reopen_action(self.hold, target, package, generation, Backend(ledger, inventory), marker)
            changed = self.db.execute("UPDATE hold SET held=0, generation=generation+1 "
                                      "WHERE target=? AND package=? AND generation=? AND held=1",
                                      (target, package, generation))
            self.assertEqual(changed.rowcount, 1)
            self.db.commit()
            return outcome
        except Exception:
            self.db.rollback()
            raise

    def test_rollback_after_failed_apply_preserves_predecessor_and_alias(self):
        self.db.execute("BEGIN")
        self.update_backend(self.after, self.package)
        self.db.rollback()
        self.assertEqual(self.reopen(), "reopen-predecessor")
        self.assertEqual(self.backend(), (self.before.ledger, self.before.inventory, None))
        self.assertEqual(self.db.execute("SELECT deployment FROM route").fetchone(), ("dpl_newBuild",))
        with self.assertRaises(ValueError):
            reopen_action(self.hold, self.hold.target, self.package, 4, self.before, None)

    def test_lost_commit_response_reopens_only_committed_state_and_does_not_reapply(self):
        self.update_backend(self.after, self.package)
        self.db.commit()  # Simulate response loss before the caller saw success.
        self.assertEqual(self.reopen(), "reopen-committed")
        self.assertEqual(self.backend(), (self.after.ledger, self.after.inventory, self.package))
        self.assertEqual(self.db.execute("SELECT generation,held FROM hold").fetchone(), (4, 0))

    def test_missing_or_mixed_evidence_keeps_hold(self):
        for backend, marker in ((self.after, None), (self.before, self.package),
                                (self.after, digest("another package")),
                                (Backend(self.after.ledger, self.before.inventory), self.package)):
            with self.subTest(backend=backend, marker=marker):
                self.update_backend(backend, marker)
                self.db.commit()
                with self.assertRaises(ValueError):
                    self.reopen()
                self.assertEqual(self.db.execute("SELECT generation,held FROM hold").fetchone(), (3, 1))

    def test_wrong_target_package_or_epoch(self):
        for target, package, generation in (("other", self.package, 3),
                                             (self.hold.target, digest("wrong"), 3),
                                             (self.hold.target, self.package, 2)):
            with self.assertRaises(ValueError):
                reopen_action(self.hold, target, package, generation, self.before, None)

    def test_routing_fallback_independent_of_committed_database(self):
        new, old = "dpl_newBuild", "dpl_oldBuild"
        self.update_backend(self.after, self.package)
        self.db.commit()
        prior_qualification = {(old, self.before)}
        with self.assertRaises(ValueError):
            frontend_rollback_action(new, new, old, self.after, prior_qualification)
        self.assertEqual(self.db.execute("SELECT deployment FROM route").fetchone(), (new,))
        compatibility = {(old, self.after)}
        self.assertEqual(frontend_rollback_action(new, new, old, self.after, compatibility),
                         "route-to-reviewed-fallback")
        self.db.execute("UPDATE route SET deployment=? WHERE deployment=?", (old, new))
        self.db.commit()
        self.assertEqual(frontend_rollback_action(old, new, old, self.after, compatibility),
                         "already-at-fallback")
        self.assertEqual(self.backend(), (self.after.ledger, self.after.inventory, self.package))
        with self.assertRaises(ValueError):
            frontend_rollback_action("dpl_unknown", new, old, self.after, compatibility)

    def test_source_admission_requires_exact_release_ref_exclusions(self):
        carrier = "release/staging-request"
        exclusions = dict.fromkeys(["main", "release/production", "release/candidate", carrier], False)
        check_publisher_source({"git": {"deploymentEnabled": exclusions}}, carrier)
        check_publisher_source({"git": {"deploymentEnabled": False}}, carrier)
        for ref in exclusions:
            for invalid in (True, "false", None):
                with self.assertRaises(ValueError):
                    check_publisher_source({"git": {"deploymentEnabled": {**exclusions, ref: invalid}}}, carrier)
        with self.assertRaises(ValueError):
            check_publisher_source({"git": {"deploymentEnabled": {**exclusions, "release/*": True}}}, carrier)
        with self.assertRaises(ValueError):
            check_publisher_source({"git": {"deploymentEnabled": False}}, BUSINESS_BRANCH)

    def test_transfer_fallback_and_stale_publisher_claims(self):
        def switch(expected, desired, expected_epoch, additional_owners=()):
            self.db.execute("BEGIN IMMEDIATE")
            try:
                owner, epoch, jobs = self.db.execute("SELECT * FROM publisher").fetchone()
                observed = {owner} if owner else set()
                value, next_epoch = switch_publisher(expected, desired, expected_epoch, epoch,
                                                     observed.union(additional_owners), jobs)
                changed = self.db.execute("UPDATE publisher SET principal=?, generation=? WHERE generation=?",
                                          (value, next_epoch, expected_epoch))
                self.assertEqual(changed.rowcount, 1)
                self.db.commit()
            except ValueError:
                self.db.rollback()
                raise

        with self.assertRaises(ValueError):
            switch("legacy", "replacement", 1)
        self.db.execute("UPDATE publisher SET unsettled=1")
        self.db.commit()
        with self.assertRaises(ValueError):
            switch("legacy", None, 1)
        self.db.execute("UPDATE publisher SET unsettled=0")
        self.db.commit()
        switch("legacy", None, 1)
        with self.assertRaises(ValueError):
            switch(None, "replacement", 2, ("Vercel Git publisher",))
        switch(None, "replacement", 2)
        with self.assertRaises(ValueError):
            switch(None, "legacy", 2)
        switch("replacement", None, 3)
        switch(None, "legacy", 4)
        self.assertEqual(self.db.execute("SELECT * FROM publisher").fetchone(), ("legacy", 5, 0))

    def test_exported_patches_restore_exact_config_bytes(self):
        root = TOOL.resolve().parents[2]
        source = subprocess.check_output(["git", "-C", str(root), "show",
                                          "3b4d70093b15d178ecb343d964b0f441de4fe042:vercel.json"])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "vercel.json"
            path.write_bytes(source)
            for direction, expected in (
                ("forward", "799fef8285aa82c9f69b2da5ab2b91890406fd0c11f0d8f8133dd7b4af2b91b8"),
                ("reverse", "9b55e0277d3bc0c2e0ad95539b1fd0cc508c1a2621aa7dff957f8d5c16634835")
            ):
                patch = subprocess.check_output([sys.executable, "-B", str(TOOL), "publisher-patch",
                                                 direction, "--config", str(path)])
                subprocess.run(["git", "apply", "--check", "-"], cwd=tmp, input=patch, check=True)
                subprocess.run(["git", "apply", "-"], cwd=tmp, input=patch, check=True)
                self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), expected)
                if direction == "forward":
                    check_publisher_source(json.loads(path.read_bytes()), "release/staging-request")
            self.assertEqual(path.read_bytes(), source)
            path.write_bytes(source + b" ")
            drift = subprocess.run([sys.executable, "-B", str(TOOL), "publisher-patch",
                                    "forward", "--config", str(path)], capture_output=True)
            self.assertNotEqual(drift.returncode, 0)
            self.assertEqual(drift.stdout, b"")

    def test_cli_rejects_original_live_publisher_and_absent_business_ref(self):
        # Read immutable pre-cutover config even when testing the switch proposal in a copy.
        root = TOOL.resolve().parents[2]
        ref = "3b4d70093b15d178ecb343d964b0f441de4fe042"
        source = subprocess.check_output(["git", "-C", str(root), "show", f"{ref}:vercel.json"])
        config = json.loads(source)
        with self.assertRaises(ValueError):
            check_publisher_source(config, "release/staging-request")
        invalid = subprocess.run([sys.executable, "-B", str(TOOL), "business-lineage", str(TOOL)],
                                 capture_output=True, text=True)
        self.assertNotEqual(invalid.returncode, 0)


if __name__ == "__main__":
    unittest.main()
