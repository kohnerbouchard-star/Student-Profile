"""Release writer for a single pre-enrolled, approved PostgreSQL primary.

The target authority owns admissions. A workflow input or an environment secret
alone cannot select a target, migration prefix or maintenance exception.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
PROJECTS = {"staging": "eecvbssdvarfcykcfrny", "production": "cgiukdjwicykrmtkhudh"}
HOSTED_ENVIRONMENTS = frozenset(PROJECTS)
HELD = json.loads((HERE / "writer_held_batch.json").read_text())
LEDGER = "supabase_migrations.schema_migrations"
FULL_DIGEST = """SELECT encode(sha256(convert_to(
    coalesce(jsonb_agg(to_jsonb(m) ORDER BY version COLLATE "C"), '[]'::jsonb)::text,
    'UTF8')), 'hex') FROM supabase_migrations.schema_migrations m"""


class Refused(Exception):
    """A static, safe operator-facing diagnosis."""


def require(condition, reason):
    if not condition:
        raise Refused(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def prefix_hash(rows):
    # Hash all version/name/path/raw-digest tuples including their ordering.
    keys = ("version", "name", "path", "sha256")
    return digest(json.dumps([[r[k] for k in keys] for r in rows],
                             ensure_ascii=True, separators=(",", ":")).encode())


def one(cur, sql, args=()):
    cur.execute(sql, args)
    row = cur.fetchone()
    require(row is not None, "AUTHORITY_UNAVAILABLE")
    return row[0]


def child_environment():
    return {"PATH": os.environ.get("PATH","/usr/bin:/bin"), "LANG":"C.UTF-8",
            "GIT_NO_LAZY_FETCH":"1", "GIT_TERMINAL_PROMPT":"0",
            "GIT_CONFIG_NOSYSTEM":"1", "GIT_CONFIG_GLOBAL":os.devnull}


def password_key(environment, action):
    role = "INSPECTOR" if action == "inspect" else "WRITER"
    return f"ECON_{environment.upper()}_{role}_PASSWORD"


def connection_for(environment, action, password=None):
    import psycopg2
    role = "inspector" if action == "inspect" else "writer"
    project = PROJECTS[environment]
    if password is None:
        password = os.environ.pop(password_key(environment,action),None)
    require(password, "AUTHORITY_UNAVAILABLE")
    # Never inherit libpq routing, service configuration, connect options or credentials.
    for key in list(os.environ):
        if key.startswith("PG"):
            os.environ.pop(key)
    return psycopg2.connect(
        host=f"db.{project}.supabase.co", port=5432, dbname="postgres",
        user=f"econ_{environment}_{role}", password=password,
        sslmode="verify-full", sslrootcert=str(ROOT / "scripts/operations/live-migration-reconciliation/supabase-prod-ca-2021.crt"),
        gssencmode="disable", target_session_attrs="primary", connect_timeout=10,
        application_name=f"econ-{environment}-{role}",
        options="-c search_path=pg_catalog,public -c lock_timeout=5000 -c statement_timeout=120000 -c idle_in_transaction_session_timeout=180000")


def verify_identity(cur, key, action):
    role = "inspector" if action == "inspect" else "writer"
    expected = f"econ_{key['environment']}_{role}"
    cur.execute("""SELECT t.environment,t.project,t.writer_role,t.inspector_role,
        current_database(),session_user,current_user,pg_is_in_recovery(),
        r.rolsuper OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls,
        has_schema_privilege(current_user,'econ_release','CREATE'),
        has_table_privilege(current_user,'econ_release.admission','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER'),
        has_table_privilege(current_user,'econ_release.target_identity','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER'),
        has_column_privilege(current_user,'econ_release.attempt','closed_at','UPDATE'),
        has_any_column_privilege(current_user,'econ_release.admission','INSERT,UPDATE'),
        has_any_column_privilege(current_user,'econ_release.target_identity','INSERT,UPDATE')
        FROM econ_release.target_identity t JOIN pg_roles r ON r.rolname=current_user WHERE t.singleton""")
    row = cur.fetchone()
    require(row and row[:2] == (key["environment"], key["project"])
            and row[2:4] == (f"econ_{key['environment']}_writer", f"econ_{key['environment']}_inspector")
            and row[4:7] == ("postgres", expected, expected) and not any(row[7:]),
            "TARGET_OR_IDENTITY_MISMATCH")
    protected = one(cur, """SELECT has_table_privilege(current_user,'econ_release.attempt','DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='econ_release.attempt'::regclass
            AND a.attnum>0 AND NOT a.attisdropped AND
            ((a.attname NOT IN ('request','project','package_id') AND has_column_privilege(current_user,a.attrelid,a.attname,'INSERT'))
             OR (a.attname<>'ledger_sha256' AND has_column_privilege(current_user,a.attrelid,a.attname,'UPDATE'))))
        OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace='econ_release'::regnamespace
            AND pg_has_role(current_user,c.relowner,'MEMBER'))""")
    require(not protected, "CONTROL_PRIVILEGE_DRIFT")
    if action == "inspect":
        require(not one(cur, """SELECT has_any_column_privilege(current_user,
            'econ_release.attempt','INSERT,UPDATE') OR has_table_privilege(current_user,
            'supabase_migrations.schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')"""),
                "INSPECTOR_HAS_WRITE_ACCESS")


def read_authority(cur, key, rows):
    cur.execute("""SELECT prior_source_count,prefix_sha256,prior_ledger_sha256,mode,
        issued_at <= clock_timestamp() AND expires_at > clock_timestamp()
        FROM econ_release.admission WHERE (request,package_id,source,environment,project)=(%s,%s,%s,%s,%s)""",
                tuple(key[k] for k in ("request","package_id","source","environment","project")))
    row = cur.fetchone()
    require(row is not None, "AUTHORITY_UNAVAILABLE")
    count, prefix, prior, mode, fresh = row
    require(0 <= count <= len(rows) and prefix_hash(rows[:count]) == prefix, "SOURCE_PREFIX_DRIFT")
    return count, prior, mode, fresh


def check_held_batch(cur, rows, count, require_history):
    held = {r["version"]: r for r in HELD}
    included = [(i, r) for i, r in enumerate(rows) if r["version"] in held]
    if not included and not require_history:
        return
    require(len(included) == 15 and included[-1][0] - included[0][0] == 14
            and all(r["version"] == p["version"] and r["sha256"] == p["rawSha256"]
                    and r["name"] == p["name"] for (_,r),p in zip(included,HELD)), "HELD_BATCH_DRIFT")
    # A declared-compatible admission can never release any part of the held batch.
    require(count > included[-1][0], "MAINTENANCE_REQUIRED_V20_AND_RECOVERY")
    cur.execute("""SELECT version,name,cardinality(statements),
        encode(sha256(convert_to(statements[1],'UTF8')),'hex')
        FROM supabase_migrations.schema_migrations WHERE version=ANY(%s) ORDER BY version""",
                (list(held),))
    require(cur.fetchall() == [(r["version"],r["name"],1,r["sourceSha256"]) for r in HELD],
            "MAINTENANCE_REQUIRED_V20_AND_RECOVERY")


def check_source_prefix(cur, key, prefix):
    # The existing staging ledger has reconciled history. Bind the known source
    # identity list AND all bytes of the observed 468 historical provider rows.
    # Neither a row count nor a permit-supplied digest alone authorizes that map.
    historical = []
    cutoff = ""
    if key["environment"] == "staging":
        cutoff = "20260921044500"
        historical = [r for r in prefix if r["version"] <= cutoff]
        require(len(historical) == 449 and prefix_hash(historical) ==
                "bc68073a29237c23f4c70d59377b13843b9ebc56664c8edf6c931efd1e1fc8c7", "STAGING_SOURCE_HISTORY_DRIFT")
        require(one(cur,FULL_DIGEST+" WHERE version <= %s",(cutoff,)) ==
                "abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312",
                "STAGING_RECONCILED_LEDGER_DRIFT")
    # The writer records the exact source blob for new ordinary migrations.
    # The previously audited exceptional batch uses its normalized statement hashes.
    held = {r["version"]: r["sourceSha256"] for r in HELD}
    cur.execute(f"""SELECT version,name,cardinality(statements),
        encode(sha256(convert_to(statements[1],'UTF8')),'hex') FROM {LEDGER}
        WHERE version > %s ORDER BY version COLLATE "C" """,(cutoff,))
    expected = [(r["version"],r["name"],1,held.get(r["version"],r["sha256"]))
                for r in prefix[len(historical):]]
    require(cur.fetchall() == expected, "SOURCE_LEDGER_IDENTITY_DRIFT")


def load_bodies(repo, source, pending):
    if not pending:
        return []
    raw_sources = []
    for row in pending:
        raw = subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), "cat-file", "blob",
                                       f"{source}:{row['path']}"], stderr=subprocess.DEVNULL,env=child_environment())
        require(digest(raw) == row["sha256"], "MIGRATION_SOURCE_DRIFT")
        raw_sources.append(raw.decode("utf-8"))
    # The existing repository transaction normalizer supports leading SQL comments.
    # PostgreSQL executes each resulting body inside a function in our transaction:
    # any remaining transaction-control statement is refused by PostgreSQL.
    js = """import fs from 'node:fs';
    import {stripOuterTransaction} from './scripts/operations/live-migration-reconciliation/build-phase15-forward-bundle.mjs';
    const sources=JSON.parse(fs.readFileSync(0,'utf8'));
    process.stdout.write(JSON.stringify(sources.map(s=>stripOuterTransaction(s).body)));"""
    converted = subprocess.run(["node","--input-type=module","-e",js], cwd=ROOT,
                               input=json.dumps(raw_sources), text=True, capture_output=True, timeout=60,env=child_environment())
    require(converted.returncode == 0, "TRANSACTION_BODY_UNSUPPORTED")
    return list(zip(raw_sources,json.loads(converted.stdout),strict=True))


def observed(cur, key, prior):
    cur.execute("SELECT ledger_sha256 FROM econ_release.attempt WHERE request=%s AND project=%s AND package_id=%s",
                (key["request"],key["project"],key["package_id"]))
    attempt = cur.fetchone()
    ledger = one(cur,FULL_DIGEST)
    if attempt is None:
        return ("READY" if ledger == prior else "DRIFT"), ledger
    if attempt[0] is None:
        return ("NOT_COMMITTED" if ledger == prior else "DRIFT"), ledger
    return ("COMMITTED" if ledger == attempt[0] else "DRIFT"), ledger


def apply_rows(cur, rows, source_bodies, prior):
    for row,(source,body) in zip(rows,source_bodies,strict=True):
        # Base64 alphabet cannot terminate a SQL/PLpgSQL literal. This passes
        # source SQL through PostgreSQL, never through psql metacommand parsing.
        encoded = base64.b64encode(body.encode()).decode()
        # Use the usual application schema for unqualified compatible DDL.
        # PostgreSQL implicitly searches pg_catalog first for built-in functions.
        cur.execute("SET LOCAL search_path=public")
        cur.execute("DO $apply$ BEGIN EXECUTE convert_from(decode(%s,'base64'),'UTF8'); END $apply$", (encoded,))
        cur.execute("SET LOCAL search_path=pg_catalog,public")
        cur.execute(f"INSERT INTO {LEDGER}(version,name,statements) VALUES(%s,%s,ARRAY[%s])",
                    (row["version"],row["name"],source))
    versions = [r["version"] for r in rows]
    require(one(cur,FULL_DIGEST+" WHERE NOT (version=ANY(%s))",(versions,)) == prior,
            "PREDECESSOR_CHANGED")
    cur.execute(f"""SELECT version,name,cardinality(statements),
        encode(sha256(convert_to(statements[1],'UTF8')),'hex') FROM {LEDGER}
        WHERE version=ANY(%s) ORDER BY version COLLATE "C" """,(versions,))
    require(cur.fetchall() == [(r["version"],r["name"],1,digest(s.encode()))
                               for r,(s,_) in zip(rows,source_bodies,strict=True)], "POST_LEDGER_DRIFT")


def run(conn, key, rows, action, loader):
    """Connection is dedicated to this operation and always closed by the caller."""
    project = key["project"]
    with conn, conn.cursor() as cur:
        if action == "inspect":
            cur.execute("SET TRANSACTION READ ONLY")
        verify_identity(cur,key,action)
        require(one(cur,"SELECT pg_try_advisory_lock(hashtextextended(%s,0))",("econovaria.release."+project,)), "BUSY")
        count,prior,mode,fresh = read_authority(cur,key,rows)
        state,ledger = observed(cur,key,prior)
        pending = rows[count:]
        result = dict(key, status=state, prior_ledger_sha256=prior, ledger_sha256=ledger,
                      prior_source_count=count,source_count=len(rows),applied_versions=[])
        if state == "COMMITTED":
            result["applied_versions"] = [r["version"] for r in pending]
        if state == "COMMITTED":
            check_held_batch(cur,rows,len(rows),key["environment"] in HOSTED_ENVIRONMENTS)
            check_source_prefix(cur,key,rows)
        if action == "inspect" and state != "READY":
            return result
        require(state == "READY", "ALREADY_ATTEMPTED_USE_INSPECT" if state != "DRIFT" else "DRIFT")
        require(fresh, "EXPIRED_ADMISSION")
        check_held_batch(cur,rows,count,key["environment"] in HOSTED_ENVIRONMENTS)
        check_source_prefix(cur,key,rows[:count])
        require(mode == "compatible", "MAINTENANCE_REQUIRES_REVIEWED_ADAPTER")
        require(not one(cur,"SELECT EXISTS(SELECT FROM econ_release.attempt WHERE project=%s AND (closed_at IS NULL AND ledger_sha256 IS NULL OR package_id=%s AND ledger_sha256 IS NOT NULL))",(project,key["package_id"])),
                "PREVIOUS_ATTEMPT_REQUIRES_INSPECTION")
        if action == "inspect":
            return result
        # Persist the intent before sending any migration SQL. An interrupted
        # transaction cannot lead to a second automatic attempt on this request.
        cur.execute("INSERT INTO econ_release.attempt(request,project,package_id) VALUES(%s,%s,%s)",
                    (key["request"],project,key["package_id"]))
    bodies = loader(pending)
    with conn, conn.cursor() as cur:
        cur.execute("SET LOCAL lock_timeout='5s'")
        cur.execute(f"LOCK TABLE {LEDGER} IN EXCLUSIVE MODE NOWAIT")
        require(one(cur,"SELECT econ_release.lock_admission(%s)",(key["request"],)) == key["request"], "ADMISSION_CHANGED")
        verify_identity(cur,key,action)
        require(read_authority(cur,key,rows) == (count,prior,"compatible",True), "ADMISSION_CHANGED")
        check_held_batch(cur,rows,count,key["environment"] in HOSTED_ENVIRONMENTS)
        check_source_prefix(cur,key,rows[:count])
        require(observed(cur,key,prior)[0] == "NOT_COMMITTED", "DRIFT")
        if pending:
            require(not one(cur,f"SELECT EXISTS(SELECT FROM {LEDGER} WHERE version >= %s)",
                            (pending[0]["version"],)), "NONCONTIGUOUS_LEDGER")
        apply_rows(cur,pending,bodies,prior)
        verify_identity(cur,key,action)
        require(read_authority(cur,key,rows) == (count,prior,"compatible",True), "ADMISSION_CHANGED")
        ledger = one(cur,FULL_DIGEST)
        cur.execute("UPDATE econ_release.attempt SET ledger_sha256=%s WHERE request=%s AND ledger_sha256 IS NULL AND closed_at IS NULL",
                    (ledger,key["request"]))
        require(cur.rowcount == 1, "ATTEMPT_CHANGED")
    with conn, conn.cursor() as cur:
        state,actual = observed(cur,key,prior)
        require(state == "COMMITTED" and actual == ledger, "UNKNOWN_INSPECT_REQUIRED")
    return dict(result,status=state,ledger_sha256=actual,applied_versions=[r["version"] for r in pending])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=("apply","inspect"))
    p.add_argument("--environment",choices=PROJECTS,required=True)
    for k in ("repo","source","base","archive","package-id","request"):
        p.add_argument("--"+k,required=True)
    a = p.parse_args()
    conn = None
    try:
        require(re.fullmatch(r"[a-f0-9]{64}",a.request), "INVALID_REQUEST")
        password = os.environ.pop(password_key(a.environment,a.action),None)
        # Standalone writer is a dedicated process. The Git package reader and
        # repository normalizer receive only a noninteractive local toolchain.
        minimal = child_environment()
        os.environ.clear()
        os.environ.update(minimal)
        from package import verified_manifest
        manifest = verified_manifest(Path(a.repo),a.source,a.base,Path(a.archive),a.package_id)
        key = dict(environment=a.environment,project=PROJECTS[a.environment],source=a.source,
                   package_id=a.package_id,request=a.request)
        conn = connection_for(a.environment,a.action,password)
        result = run(conn,key,manifest["migrations"],a.action,
                     lambda pending: load_bodies(a.repo,a.source,pending))
    except Refused as error:
        result = {"status": str(error)}
    except Exception:
        # Suppress SQL, connection strings, source material, service errors and row values.
        result = {"status": "UNKNOWN_INSPECT_REQUIRED" if conn else "AUTHORITY_OR_PACKAGE_UNAVAILABLE"}
    finally:
        if conn is not None:
            conn.close()
    print(json.dumps(result,sort_keys=True))
    return 0 if result["status"] == "COMMITTED" else 1


if __name__ == "__main__":
    raise SystemExit(main())
