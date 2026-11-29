"""Real PostgreSQL writer regression suite. Requires psycopg2 and initdb/pg_ctl.

Run as a non-root user: PG_TEST_BIN=/path/to/pg/bin /usr/bin/python3 test_writer.py
Always creates a new, private Unix-socket-only cluster; no connection string accepted.
"""
import hashlib
import json
import sys
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import uuid

import writer as w


def sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


def migration(version, name, sql):
    return {"version":version,"name":name,"path":f"backend/supabase/migrations/{version}_{name}.sql",
            "sha256":sha(sql)}


class NativeWriter(unittest.TestCase):
    single = os.environ.get("ECON_TEST_PG_SINGLE") == "1"

    @classmethod
    def setUpClass(cls):
        import psycopg2
        cls.driver = psycopg2
        cls.scratch = tempfile.TemporaryDirectory(prefix="econ-pg-")
        cls.addClassCleanup(cls.scratch.cleanup)
        cls.root = Path(cls.scratch.name)
        cls.bin = Path(os.environ.get("PG_TEST_BIN","/usr/bin"))
        if not (cls.bin/"initdb").exists() and shutil.which("pg_config"):
            cls.bin = Path(subprocess.check_output(["pg_config","--bindir"],text=True).strip())
        cls.data = cls.root/"data"
        cls.socket = cls.root/"socket"
        cls.socket.mkdir(mode=0o700)
        env = {"PATH":os.environ.get("PATH","/usr/bin:/bin"),"LC_ALL":"C","HOME":str(cls.root)}
        cls.env = env
        subprocess.run([cls.bin/"initdb","-D",cls.data,"-U","fixture_owner","-A","trust",
                        "--no-locale","--encoding=UTF8"],env=env,check=True,capture_output=True)
        if not cls.single:
            ctl = [cls.bin/"pg_ctl","-D",cls.data]
            opts = f"-c listen_addresses='' -c unix_socket_directories={cls.socket} -c port=21457"
            startup = subprocess.run([*ctl,"-l",cls.root/"postgres.log","-o",opts,"-w","start"],
                                     env=env,capture_output=True,text=True)
            if startup.returncode:
                raise RuntimeError(startup.stderr + (cls.root/"postgres.log").read_text())
            cls.addClassCleanup(subprocess.run,[*ctl,"-m","fast","-w","stop"],env=env,
                                check=True,capture_output=True)
        cls.sql("CREATE ROLE econ_disposable_writer LOGIN; CREATE ROLE econ_disposable_inspector LOGIN; CREATE ROLE issuer")
        cls.sql("CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations"
                "(version text primary key,name text,statements text[]);"
                "GRANT USAGE ON SCHEMA supabase_migrations TO econ_disposable_writer,econ_disposable_inspector;"
                "GRANT SELECT,INSERT,UPDATE ON supabase_migrations.schema_migrations TO econ_disposable_writer;"
                "GRANT SELECT ON supabase_migrations.schema_migrations TO econ_disposable_inspector;"
                "GRANT CREATE ON SCHEMA public TO econ_disposable_writer")
        ddl = (w.HERE/"writer_control.sql").read_text()
        for label,role in (("issuer","issuer"),("writer","econ_disposable_writer"),("inspector","econ_disposable_inspector")):
            ddl = ddl.replace(':"'+label+'"',role)
        cls.sql(ddl)
        cls.sql("INSERT INTO econ_release.target_identity VALUES(true,'disposable','fixture','econ_disposable_writer','econ_disposable_inspector')")

    @classmethod
    def connect(cls, role):
        if cls.single:
            from writer_single_fixture import Standalone
            return Standalone((cls.bin/"initdb").resolve().parent/"postgres",cls.data,role)
        return cls.driver.connect(host=str(cls.socket),port=21457,user=role,dbname="postgres",
                                  connect_timeout=5,options="-c search_path=pg_catalog,public -c statement_timeout=10000")

    @classmethod
    def sql(cls, query, params=None):
        c=cls.connect("fixture_owner")
        try:
            with c, c.cursor() as cur:
                cur.execute(query,params)
                return cur.fetchone()[0] if cur.description else None
        finally:
            c.close()

    def setUp(self):
        self.sql("TRUNCATE econ_release.attempt,econ_release.admission,supabase_migrations.schema_migrations;"
                 "DROP TABLE IF EXISTS public.fixture_one,public.fixture_two;"
                 "INSERT INTO supabase_migrations.schema_migrations VALUES('20250101000000','first',ARRAY['select 1;'])")
        self.sources = ["select 1;", "create table public.fixture_one(v int); insert into public.fixture_one values(7);",
                        "create table public.fixture_two(v int);"]
        self.rows = [migration("2025010"+str(i+1)+"000000",name,source)
                     for i,(name,source) in enumerate(zip(("first","second","third"),self.sources))]
        self.key = dict(environment="disposable",project="fixture",source="1"*40,
                        package_id=sha("package"),request=sha(uuid.uuid4().hex))
        self.enroll()

    def enroll(self,mode="compatible",count=1):
        self.sql("""INSERT INTO econ_release.admission VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,
                    clock_timestamp(),clock_timestamp()+interval '15 min')""",
                 tuple(self.key[k] for k in ("request","environment","project","source","package_id"))+
                 (self.sql(w.FULL_DIGEST),count,w.prefix_hash(self.rows[:count]),mode))

    def load(self, pending):
        known={r["sha256"]:s for r,s in zip(self.rows,self.sources)}
        return [(known[r["sha256"]],known[r["sha256"]]) for r in pending]

    def call(self,action="apply",loader=None,conn_wrapper=None):
        role = "inspector" if action=="inspect" else "writer"
        c=self.connect("econ_disposable_"+role)
        try:
            return w.run(conn_wrapper(c) if conn_wrapper else c,self.key,self.rows,action,loader or self.load)
        finally:
            c.close()

    def test_normal_and_separately_observed(self):
        result = self.call()
        self.assertEqual(result["applied_versions"],[r["version"] for r in self.rows[1:]])
        self.assertEqual(result,self.call("inspect"))
        self.assertEqual(self.sql("SELECT v FROM public.fixture_one"),7)
        self.assertEqual(self.sql("SELECT count(*) FROM supabase_migrations.schema_migrations"),3)
        with self.assertRaisesRegex(w.Refused,"ALREADY_ATTEMPTED"):
            self.call()

    @unittest.skipIf(single,"requires two simultaneous PostgreSQL sessions")
    def test_newer_publisher_revalidates_locked_predecessor(self):
        def raced(pending):
            self.sql("UPDATE supabase_migrations.schema_migrations SET statements=ARRAY['drift']")
            return self.load(pending)
        with self.assertRaisesRegex(w.Refused,"DRIFT"):
            self.call(loader=raced)
        self.assertEqual(self.call("inspect")["status"],"DRIFT")
        self.assertIsNone(self.sql("SELECT to_regclass('public.fixture_one')"))

    def test_failed_migration_rolls_back_entire_batch_and_seals_attempt(self):
        self.sources[-1]="select 1/0;"
        self.rows[-1]["sha256"]=sha(self.sources[-1])
        with self.assertRaises(self.driver.Error):
            self.call()
        self.assertEqual(self.call("inspect")["status"],"NOT_COMMITTED")
        self.assertIsNone(self.sql("SELECT to_regclass('public.fixture_one')"))
        with self.assertRaisesRegex(w.Refused,"ALREADY_ATTEMPTED"):
            self.call()
        self.key.update(request=sha("other request"),package_id=sha("next package"))
        self.enroll()
        with self.assertRaisesRegex(w.Refused,"PREVIOUS_ATTEMPT"):
            self.call()

    def test_transaction_control_cannot_escape(self):
        self.sources[-1]="commit;"
        self.rows[-1]["sha256"]=sha(self.sources[-1])
        with self.assertRaises(self.driver.Error):
            self.call()
        self.assertEqual(self.call("inspect")["status"],"NOT_COMMITTED")
        self.assertIsNone(self.sql("SELECT to_regclass('public.fixture_one')"))

    def test_lost_commit_acknowledgement_inspects_committed(self):
        class LostAcknowledgment:
            def __init__(self,c):
                self.c=c
                self.tx=0
            def __enter__(self):
                return self.c.__enter__()
            def cursor(self):
                return self.c.cursor()
            def __exit__(self,*exc):
                self.c.__exit__(*exc)
                self.tx+=1
                if self.tx==2:
                    raise ConnectionError("synthetic loss after real PostgreSQL COMMIT")
        with self.assertRaises(ConnectionError):
            self.call(conn_wrapper=LostAcknowledgment)
        self.assertEqual(self.call("inspect")["status"],"COMMITTED")
        self.assertEqual(self.sql("SELECT count(*) FROM public.fixture_one"),1)

    @unittest.skipIf(single,"requires two simultaneous PostgreSQL sessions")
    def test_competing_writer_and_inspector_fail_fast(self):
        c=self.connect("fixture_owner")
        try:
            with c,c.cursor() as cur:
                cur.execute("SELECT pg_advisory_lock(hashtextextended('econovaria.release.fixture',0))")
            for action in ("apply","inspect"):
                with self.assertRaisesRegex(w.Refused,"BUSY"):
                    self.call(action)
        finally:
            c.close()
        self.assertEqual(self.call()["status"],"COMMITTED")

    @unittest.skipIf(single,"requires two simultaneous PostgreSQL sessions")
    def test_ledger_external_lock_excludes_nonworkflow_writer(self):
        c=self.connect("fixture_owner")
        try:
            with c.cursor() as cur:
                cur.execute("LOCK TABLE supabase_migrations.schema_migrations IN ROW EXCLUSIVE MODE")
            with self.assertRaises(self.driver.errors.LockNotAvailable):
                self.call()
        finally:
            c.close()
        self.assertEqual(self.call("inspect")["status"],"NOT_COMMITTED")

    def test_expired_changed_request_and_target_refused(self):
        self.sql("UPDATE econ_release.admission SET issued_at=now()-interval '2 hours',expires_at=now()-interval '90 minutes'")
        with self.assertRaisesRegex(w.Refused,"EXPIRED"):
            self.call()
        self.key["package_id"]=sha("wrong")
        with self.assertRaisesRegex(w.Refused,"AUTHORITY_UNAVAILABLE"):
            self.call()
        self.key["project"]="wrong"
        with self.assertRaisesRegex(w.Refused,"TARGET_OR_IDENTITY"):
            self.call()
        self.assertEqual(self.sql("SELECT count(*) FROM econ_release.attempt"),0)

    def test_enrolled_wrong_source_prefix_rejected_even_with_matching_live_digest(self):
        self.sql("UPDATE econ_release.admission SET prior_source_count=%s,prefix_sha256=%s",
                 (len(self.rows),w.prefix_hash(self.rows)))
        with self.assertRaisesRegex(w.Refused,"SOURCE_LEDGER_IDENTITY_DRIFT"):
            self.call()
        self.assertEqual(self.sql("SELECT count(*) FROM econ_release.attempt"),0)

    def test_readonly_identity_cannot_issue_or_write(self):
        for role,statement in (("econ_disposable_writer","UPDATE econ_release.admission SET mode='compatible'"),
                               ("econ_disposable_inspector","INSERT INTO supabase_migrations.schema_migrations(version) VALUES('x')")):
            c=self.connect(role)
            try:
                with self.assertRaises(self.driver.errors.InsufficientPrivilege):
                    with c,c.cursor() as cur:
                        cur.execute(statement)
            finally:
                c.close()

    @unittest.skipIf(single,"requires two simultaneous PostgreSQL sessions")
    def test_expiry_while_queued_blocks_before_sql(self):
        def revoke(pending):
            self.sql("UPDATE econ_release.admission SET issued_at=now()-interval '2 hours',expires_at=now()-interval '90 minutes'")
            return self.load(pending)
        with self.assertRaisesRegex(w.Refused,"ADMISSION_CHANGED"):
            self.call(loader=revoke)
        self.assertEqual(self.call("inspect")["status"],"NOT_COMMITTED")

    def test_declared_exception_fails_before_attempt(self):
        self.sql("UPDATE econ_release.admission SET mode='maintenance'")
        with self.assertRaisesRegex(w.Refused,"MAINTENANCE_REQUIRES_REVIEWED_ADAPTER"):
            self.call()
        self.assertEqual(self.sql("SELECT count(*) FROM econ_release.attempt"),0)

    def test_full_historical_exception_cannot_be_split_or_mislabeled_as_compatible(self):
        self.rows += [{"name":r["name"],"version":r["version"],"path":r["name"],"sha256":r["rawSha256"]} for r in w.HELD]
        with self.assertRaisesRegex(w.Refused,"MAINTENANCE_REQUIRED_V20_AND_RECOVERY"):
            self.call()
        self.sql("UPDATE econ_release.admission SET prior_source_count=%s,prefix_sha256=%s",(len(self.rows),w.prefix_hash(self.rows)))
        with self.assertRaisesRegex(w.Refused,"MAINTENANCE_REQUIRED_V20_AND_RECOVERY"):
            self.call()
        self.rows.pop()
        self.sql("UPDATE econ_release.admission SET prior_source_count=1,prefix_sha256=%s",(w.prefix_hash(self.rows[:1]),))
        with self.assertRaisesRegex(w.Refused,"HELD_BATCH_DRIFT"):
            self.call()
        self.assertEqual(self.sql("SELECT count(*) FROM econ_release.attempt"),0)

    def test_checked_package_through_writer_cli_and_source_normalizer(self):
        # The sole test seam is the transport destination. Actual immutable
        # package verification, Git source reads, normalizer, CLI and SQL execute.
        from package import INVENTORY
        with tempfile.TemporaryDirectory() as tmp:
            repo=Path(tmp)/"repo"
            repo.mkdir()
            def git(*args):
                return subprocess.check_output(["git","-C",str(repo),*args],stderr=subprocess.DEVNULL,text=True).strip()
            git("init","-q")
            git("config","user.name","writer fixture")
            git("config","user.email","writer@example.invalid")
            inventory=repo/INVENTORY
            inventory.parent.mkdir(parents=True)
            inventory.write_text(json.dumps(dict(canonicalFunctions=[],compatibilityFunctions=[],
                                                  sourceOnlyFunctions=[],temporaryStagingFunctions=[])))
            for i,(row,sql) in enumerate(zip(self.rows,self.sources)):
                path=repo/row["path"]
                path.parent.mkdir(parents=True,exist_ok=True)
                if i:
                    sql="begin;\n"+sql+"\ncommit;\n"
                path.write_text(sql)
                row["sha256"]=sha(sql)
            git("add",".")
            git("commit","-qm","synthetic versioned release")
            source=git("rev-parse","HEAD")
            archive=Path(tmp)/"release.tar"
            argv=["--repo",str(repo),"--source",source,"--base",source]
            package_id=subprocess.check_output([sys.executable,"-B",w.HERE/"package.py","build",
                                                *argv,"--output",archive],text=True).strip()
            self.key.update(request=sha("git source fixture"),source=source,package_id=package_id)
            self.enroll()
            def fixture_connection(environment,action,password):
                role="inspector" if action=="inspect" else "writer"
                return self.connect("econ_disposable_"+role)
            # For this test only, add a new synthetic target selection for CLI
            # parsing, keeping the hosted project pair and controls unchanged.
            fake_projects=dict(w.PROJECTS,disposable="fixture")
            with patch.object(w,"PROJECTS",fake_projects), patch.object(w,"connection_for",fixture_connection):
                # The writer requires the historical exception only on real hosted targets.
                for action,status,code in [("inspect","READY",1),("apply","COMMITTED",0),("inspect","COMMITTED",0)]:
                    args=["writer.py",action,"--environment","disposable",*argv,"--archive",str(archive),
                          "--package-id",package_id,"--request",self.key["request"]]
                    stream=StringIO()
                    with patch.dict(os.environ),patch.object(sys,"argv",args),redirect_stdout(stream):
                        self.assertEqual(w.main(),code,stream.getvalue())
                    self.assertEqual(json.loads(stream.getvalue())["status"],status)
        self.assertEqual(self.sql("SELECT count(*) FROM public.fixture_one"),1)

    def test_drift_between_durable_intent_and_transaction_refuses(self):
        # Sequential fault injection in one real standalone backend isolates
        # the after-lock revalidation. The separate two-connection case also
        # exercises a genuinely concurrent writer where Unix sockets are allowed.
        captured=[]
        def connection(c):
            captured.append(c)
            return c
        def drift(pending):
            with captured[0] as c, c.cursor() as cur:
                cur.execute("UPDATE supabase_migrations.schema_migrations SET name='unexpected'")
            return self.load(pending)
        with self.assertRaisesRegex(w.Refused,"SOURCE_LEDGER_IDENTITY_DRIFT|DRIFT"):
            self.call(conn_wrapper=connection,loader=drift)
        self.assertEqual(self.call("inspect")["status"],"DRIFT")

    def test_rejected_lock_denies_inspect_and_apply_without_creating_attempt(self):
        # A server refusing its advisory lock is simulated. Actual contention
        # uses two independent connections in the socket-backed test above.
        original=w.one
        def busy(cur,sql,args=()):
            return False if "pg_try_advisory_lock" in sql else original(cur,sql,args)
        with patch.object(w,"one",busy):
            for action in ("inspect","apply"):
                with self.assertRaisesRegex(w.Refused,"BUSY"):
                    self.call(action)
        self.assertEqual(self.sql("SELECT count(*) FROM econ_release.attempt"),0)

    def test_no_schema_change_verifies_ledger_without_writer_pause(self):
        self.rows=self.rows[:1]
        result=self.call()
        self.assertEqual(result["applied_versions"],[])
        self.assertEqual(result["prior_ledger_sha256"],result["ledger_sha256"])
        self.assertEqual(result,self.call("inspect"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
