"""Synthetic test transport for PostgreSQL --single where AF_UNIX is forbidden.

Each query executes in a real PostgreSQL backend. Concurrent sessions and the
libpq/TLS transport require the ordinary socket-backed test run.
"""
import json
import os
from pathlib import Path
import re
import selectors
import subprocess
import time
from psycopg2 import Error, errors
from psycopg2.extensions import adapt


class Standalone:
    def __init__(self, binary, data, role):
        self.proc = subprocess.Popen([binary,"--single","-j","-D",data,"postgres"],
                                     stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                                     env={"LC_ALL":"C","PATH":"/usr/bin:/bin","HOME":str(data.parent)})
        self.wait()
        self.command("SET SESSION AUTHORIZATION "+role)
        self.command("SET search_path=pg_catalog,public")

    def wait(self):
        buf=b""
        end=time.monotonic()+10
        with selectors.DefaultSelector() as sel:
            sel.register(self.proc.stdout,selectors.EVENT_READ)
            while not buf.endswith(b"backend> "):
                if not sel.select(max(0,end-time.monotonic())):
                    raise RuntimeError("disposable standalone response timeout")
                part=os.read(self.proc.stdout.fileno(),32768)
                if not part:
                    raise RuntimeError("disposable standalone backend exited")
                buf+=part
        return buf.decode()

    def command(self,sql):
        # -j ends commands at semicolon + TWO newlines. Remove empty lines from
        # fixture input only; package migration bytes are Base64 inside the SQL.
        self.proc.stdin.write((re.sub(r"\n\s*\n","\n",sql.strip().rstrip(";"))+";\n\n").encode())
        self.proc.stdin.flush()
        data=self.wait()
        if "ERROR: " in data:
            if "permission denied" in data:
                raise errors.InsufficientPrivilege("disposable role denied")
            raise Error("PostgreSQL rejected synthetic statement: "+data.split("ERROR: ",1)[1].splitlines()[0])
        return data

    def __enter__(self):
        self.command("BEGIN")
        return self

    def __exit__(self,kind,*_):
        self.command("ROLLBACK" if kind else "COMMIT")

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=15)
        self.proc.stdout.close()

    def cursor(self):
        return Cursor(self)


class Cursor:
    def __init__(self,conn):
        self.conn=conn
        self.rows=[]
        self.rowcount=0
        self.description=None

    def __enter__(self):
        return self

    def __exit__(self,*_):
        pass

    def execute(self,sql,args=None):
        if args:
            sql=sql % tuple(adapt(arg).getquoted().decode() for arg in args)
        sql=sql.strip().rstrip(";")
        read=sql.upper().startswith("SELECT ")
        mark=sql.upper().startswith("UPDATE ECON_RELEASE.ATTEMPT SET LEDGER_SHA256")
        if read:
            sql="SELECT row_to_json(q)::text AS fixture_value FROM ("+sql+") q"
        if mark:
            sql += " RETURNING row_to_json(ROW(1))::text AS fixture_value"
        data=self.conn.command(sql)
        lines=re.findall(r'fixture_value = "(.*)"\s*\(typeid = 25,',data)
        self.rows=[tuple(json.loads(line,object_pairs_hook=lambda pairs:[v for _,v in pairs])) for line in lines]
        self.rowcount=len(self.rows)
        self.description=read

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows
