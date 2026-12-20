#!/usr/bin/env python3
"""Exact-head Task 9 driver. Requires a working local Docker daemon and pinned Supabase CLI."""
import argparse
import base64
import concurrent.futures
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import tempfile
import threading
import time
import traceback
from ci.task9_reset import reset_database

FROZEN = "c4caaef8150196cf58f1c044bfff34b9c06e4b64"
TOKEN = secrets.token_hex(3)
PROJECT = f"econovaria-worker-schedulers-{TOKEN}"
LABEL = "com.supabase.cli.project"
NAME = f"supabase_db_{PROJECT}"
DENY_ENV = ("PG", "SUPABASE_", "DOCKER_", "DATABASE_URL", "DENO_", "REF024_", "TASK4_", "GITHUB_TOKEN", "GH_TOKEN")
SUITES = ("payroll-fx", "stock-settlement", "manufacturing", "marketplace", "crafting-progression")

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("repository", type=Path)
parser.add_argument("supabase_cli", type=Path)
parser.add_argument("--docker-socket", type=Path, default=Path.home() / ".docker/run/docker.sock")
parser.add_argument("--read-clients", type=int, default=8, choices=range(1, 11), metavar="1..10")
parser.add_argument("--seconds", type=int, default=20, choices=range(5, 61), metavar="5..60")
parser.add_argument("--check", action="store_true", help="Verify immutable source and local scratch adapters without starting services")
parser.add_argument("--driver-head", help="Match the checked-out driver head supplied by the PR event")
args = parser.parse_args()
repo = args.repository.resolve()
supabase = str(args.supabase_cli.resolve())
env = {k: v for k, v in os.environ.items() if not k.startswith(DENY_ENV)}
env |= {"DOCKER_HOST": f"unix://{args.docker_socket.resolve()}",
        "SUPABASE_TELEMETRY_DISABLED": "1", "SUPABASE_NO_UPDATE_NOTIFIER": "1", "NO_COLOR": "1"}
receipt = {"frozen": FROZEN, "status": "preflight", "transport": "native PostgreSQL and local PostgREST",
           "hostedRequests": False, "wholeReleaseRestoreIncluded": False, "requestedReadClients": args.read_clients, "requestedReadSeconds": args.seconds}
stage = "preflight"
project_may_exist = False
children = {}

def command(argv, cwd=None, extra=None, seconds=30, source=None):
    return subprocess.run(argv, text=True, input=source, check=True, capture_output=True,
                          env=env | (extra or {}), cwd=cwd, timeout=seconds).stdout.strip()

def ports():
    with socket.socket() as api, socket.socket() as db, socket.socket() as shadow:
        for binding in (api, db, shadow):
            binding.bind(("127.0.0.1", 0))
        return tuple(binding.getsockname()[1] for binding in (api, db, shadow))

def assert_owner():
    record = command(["docker", "inspect", "--type", "container", "--format",
        '{{.Id}} {{.Name}} {{index .Config.Labels "com.supabase.cli.project"}} {{json (index .NetworkSettings.Ports "5432/tcp")}}', NAME])
    container, name, project, addresses = record.split(" ", 3)
    assert re.fullmatch(r"[0-9a-f]{64}", container)
    assert name == f"/{NAME}" and project == PROJECT
    assert {address["HostPort"] for address in json.loads(addresses)} == {str(db)}
    return container

def disposable_service_token():
    # Supabase CLI 2.109.1 runs local PostgREST with a JWK set. Mint the same
    # short-lived service_role token used by the frozen worker acceptance.
    container = f"supabase_rest_{PROJECT}"
    identity = command(["docker", "inspect", "--type", "container", "--format",
        '{{.Name}} {{index .Config.Labels "com.supabase.cli.project"}} {{.State.Running}}', container])
    assert identity == f"/{container} {PROJECT} true", "PostgREST ownership did not match"
    settings = command(["docker", "inspect", "--type", "container", "--format",
        '{{range .Config.Env}}{{if eq (index (split . "=") 0) "PGRST_JWT_SECRET"}}{{println .}}{{end}}{{end}}', container])
    prefix = "PGRST_JWT_SECRET="
    assert settings.startswith(prefix), "Local PostgREST did not expose its test signing configuration"
    keys = json.loads(settings[len(prefix):])["keys"]
    [key] = [entry for entry in keys if entry.get("kty") == "oct"]
    decode = lambda text: base64.urlsafe_b64decode(text + ("=" * (-len(text) % 4)))
    part = lambda value: base64.urlsafe_b64encode(value).rstrip(b"=")
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {"role": "service_role", "exp": int(time.time()) + 600}
    data = b".".join(part(json.dumps(obj, separators=(",", ":")).encode()) for obj in (header, payload))
    return (data + b"." + part(hmac.new(decode(key["k"]), data, hashlib.sha256).digest())).decode()

def sql(statement, application="task9-control", seconds=15):
    return command(["psql", url, "-XqAtv", "ON_ERROR_STOP=1"],
                   seconds=seconds, source=statement,
                   extra={"PGAPPNAME": application, "PGCONNECT_TIMEOUT": "3",
                          "PGOPTIONS": "-c statement_timeout=10000 -c lock_timeout=5000"})

def replace_once(path, old, new):
    current = path.read_text()
    assert current.count(old) == 1, f"Source adapter drift at {path.name}"
    path.write_text(current.replace(old, new))

def start(name, command_line, extra=None, input_text=None):
    assert name in SUITES
    path = sandbox / (name + ".log")
    with path.open("w") as log:
        process = subprocess.Popen(command_line, cwd=sandbox, env=env | (extra or {}), text=True,
                                   stdin=subprocess.PIPE if input_text else subprocess.DEVNULL,
                                   stdout=log, stderr=log, start_new_session=True)
    children[name] = (process, path, time.monotonic())
    if input_text:
        process.stdin.write(input_text)
        process.stdin.close()

def stop_children():
    import signal
    # Workers launch their own psql children. Stop their process groups before stack cleanup.
    for process, _, _ in children.values():
        if process.poll() is not None:
            continue
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    for process, _, _ in children.values():
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait(timeout=5)

def wait_for(action, seconds):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if action():
            return
        time.sleep(0.125)
    raise TimeoutError("Disposable stage did not reach its readiness barrier")

def stat():
    return json.loads(sql("""select json_build_object(
       'active', count(*) filter (where state='active'),
       'lockWaiters', count(*) filter (where wait_event_type='Lock' and state='active'),
       'blocked', count(*) filter (where cardinality(pg_blocking_pids(pid))>0))
     from pg_stat_activity where datname=current_database() and backend_type='client backend'
       and pid<>pg_backend_pid();""", "task9-monitor"))

def measure_read(reader, hold, stopped):
    game = "20000000-0000-0000-0000-000000000001"
    player = f"30000000-0000-0000-0000-0000000000{11 + reader % 3}"
    statements = (
        f"select public.read_player_progression_v1('{game}','{player}') is not null;",
        "select public.list_player_business_manufacturing_jobs_v2('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000011','biz_11111111111111111111111111111111',25) is not null;"
    )
    readings = []
    hold.wait()
    end = time.monotonic() + args.seconds
    while not stopped.is_set() and time.monotonic() < end:
        began = time.monotonic()
        try:
            ok = sql(statements[len(readings) % len(statements)], f"task9-reader-{reader}") == "t"
        except (subprocess.SubprocessError, OSError):
            ok = False
        readings.append((began, time.monotonic(), ok))
        stopped.wait(0.4)
    return readings

def restart_manufacturing(container):
    ids = """game_session_id='20000000-0000-0000-0000-000000000002'
      and business_id='50000000-0000-0000-0000-000000000002'"""
    game = "20000000-0000-0000-0000-000000000002"
    tick = """begin; set local role service_role;
      select count(*) from public.run_due_autonomous_timed_services_v1(clock_timestamp()); commit;"""
    inventory = """select coalesce(sum(h.quantity_owned),0) from public.inventory_holdings h
      join public.inventory_accounts a on a.id=h.inventory_account_id
      join public.game_items i on i.id=h.game_item_id
      where h.game_session_id='20000000-0000-0000-0000-000000000002'
        and a.account_kind='finished_goods' and i.canonical_key='loop_manufacturing_output';"""
    # The frozen race starts 1+2+3 units, returns its cancelled allocation,
    # then recovers a two-unit lease. That spends 24 of 30 materials. Two
    # remain reserved, so four free units cannot fund a second two-unit job.
    # Check the untouched race and lease proofs before seeding this extra job.
    assert assert_owner() == container
    warehouse = f"""from public.inventory_holdings h
      join public.inventory_accounts a on a.id=h.inventory_account_id and a.game_session_id=h.game_session_id
      join public.economic_parties p on p.id=a.party_id and p.game_session_id=h.game_session_id
      join public.game_items i on i.id=h.game_item_id and i.game_session_id=h.game_session_id
      where h.game_session_id='{game}' and a.account_kind='warehouse'
        and p.party_kind='business' and p.business_id='50000000-0000-0000-0000-000000000002'
        and i.canonical_key='loop_manufacturing_material'"""
    materials = f"select h.quantity_owned,h.quantity_reserved {warehouse};"
    completions = f"""select count(*), sum(completed_output_quantity)
      from public.business_manufacturing_completion_receipts where game_session_id='{game}';"""
    before_quantity = int(sql(inventory))
    assert before_quantity == 24 and sql(completions) == "4|24", "Prior manufacturing receipts differ"
    assert sql(materials) == "6|2", "Prior warehouse consumption or reservations differ"
    # One canonical grant, scoped to the disposable game. A replay is a
    # fixture error, even if it would leave enough material for the restart.
    funded = json.loads(sql(f"""select economy_private.post_inventory_transaction_v2(
      h.game_session_id,'grant','validation','task9_restart_input',null,'task9-restart-input',
      '{{}}'::jsonb,jsonb_build_array(jsonb_build_object(
        'inventoryAccountId',h.inventory_account_id,'gameItemId',h.game_item_id,
        'quantityDelta',6,'reservationDelta',0,'unitCost',h.average_unit_cost,
        'currencyCode',h.cost_currency_code,'eventType','ADJUSTED')))
      {warehouse};"""))
    assert funded["status"] == "committed" and funded["replayed"] is False
    assert sql(materials) == "12|2", "Restart funding changed the wrong quantity"
    # The frozen labor reservation key includes the product and payroll
    # period but omits the command key. Reusing the lease job's product for
    # two expedited runs would collide with its immutable reservation.
    # Reproduce that specific defect on c4caaef81 only, without committing
    # any part of the probe or accepting other errors as restart evidence.
    frozen_collision = sql(f"""begin;
      do $probe$
      declare collision text;
      begin
        perform public.start_player_business_manufacturing_job_v2(
          '{game}','30000000-0000-0000-0000-000000000021','biz_22222222222222222222222222222222',
          (select public_key from public.business_products where {ids} and name='Loop Manufactured Output'),
          2,'expedite','task9-restart-{TOKEN}');
        raise exception 'Expected the frozen lease reservation collision';
      exception when unique_violation then
        get stacked diagnostics collision = constraint_name;
        perform set_config('task9.frozen_collision',collision,true);
      end $probe$;
      select current_setting('task9.frozen_collision');
      rollback;""")
    assert frozen_collision == "business_labor_reservations_idempotency_unique", "Unexpected frozen constraint"
    assert sql(materials) == "12|2" and sql(completions) == "4|24", "Frozen probe changed state"
    # A separate product for the same output uses the same recipe and labor.
    product = sql(f"""insert into public.business_products(
        game_session_id,business_id,name,category,status,unit_price,reference_price,
        unit_input_cost,unit_labor_cost,product_kind,output_game_item_id)
      select game_session_id,business_id,'Task 9 Restart Output',category,status,
        unit_price,reference_price,unit_input_cost,unit_labor_cost,product_kind,output_game_item_id
      from public.business_products where {ids} and name='Loop Manufactured Output'
        and status='active' and product_kind='physical_good'
        and not exists (select 1 from public.business_products where {ids} and name='Task 9 Restart Output')
      returning public_key;""")
    assert re.fullmatch(r"bpr_[0-9a-f]{32}", product), "Expected exactly one fresh restart product"
    job = sql(f"""select public.start_player_business_manufacturing_job_v2(
      '{game}','30000000-0000-0000-0000-000000000021','biz_22222222222222222222222222222222',
      '{product}',2,'expedite','task9-restart-{TOKEN}') ->> 'jobKey';""")
    assert re.fullmatch(r"mfg_[0-9a-f]{32}", job), "Expected exactly one restart job"
    backlog_sql = f"""select json_build_object('count',count(*),'oldestDueMs',
        coalesce(max(extract(epoch from clock_timestamp()-completes_at)*1000)::int,0))
       from public.business_manufacturing_jobs where game_session_id='{game}'
       and status='in_progress' and completes_at<=clock_timestamp();"""
    sql(tick)
    wait_for(lambda: json.loads(sql(backlog_sql))["count"] > 0, 45)
    before = json.loads(sql(backlog_sql))
    assert before["count"] == 1, "Unexpected additional manufacturing backlog"
    assert assert_owner() == container
    started = time.monotonic()
    command(["docker", "restart", container], seconds=45)
    assert assert_owner() == container
    def online():
        try:
            return sql("select 1;", seconds=4) == "1"
        except subprocess.SubprocessError:
            return False
    wait_for(online, 45)
    ready = time.monotonic()
    persisted = json.loads(sql(backlog_sql))
    assert persisted["count"] == before["count"] and persisted["oldestDueMs"] >= before["oldestDueMs"]
    rounds = 0
    after = persisted
    while after["count"] > 0 and rounds < 10:
        sql(tick)
        rounds += 1
        after = json.loads(sql(backlog_sql))
    assert after["count"] == 0
    sql(tick)
    proof = json.loads(sql(f"""select json_build_object('completed', j.status='completed',
      'laborMinutes',(select sum(r.reserved_minutes) from public.business_labor_reservations r
        where r.manufacturing_job_id=j.id and r.status='consumed'),
      'outputUnits',j.completed_output_quantity,'receipts',
      (select count(*) from public.business_manufacturing_completion_receipts r where r.job_id=j.id))
      from public.business_manufacturing_jobs j
      join public.business_manufacturing_jobs lease using (game_session_id,business_id,
        requested_by_player_id,recipe_definition_id,output_game_item_id,quantity,priority)
      where j.game_session_id='{game}' and j.public_key='{job}'
        and j.product_id=(select id from public.business_products where {ids} and public_key='{product}')
        and lease.idempotency_key='loop-manufacturing-race-lease-recovery'
        and lease.status='completed' and lease.product_id<>j.product_id;"""))
    assert proof == {"completed": True, "laborMinutes": 10, "outputUnits": 6, "receipts": 1}
    assert int(sql(inventory)) - before_quantity == 6
    assert sql(materials) == "6|2" and sql(completions) == "5|30", "Restart consumption or receipts differ"
    return dict(before=before, persisted=persisted, after=after, ticks=rounds, proof=proof,
                priorCompletions=4, priorOutputUnits=before_quantity, restartInputsGranted=6,
                frozenLeaseReservationCollision=frozen_collision,
                restartToReadyMs=round((ready - started) * 1000),
                readyToDrainMs=round((time.monotonic() - ready) * 1000))

ADAPTER_INPUTS = (
    "backend/supabase/config.toml",
    "scripts/business-phase10-atomic-settlement-database-support.mjs",
    "scripts/ref-024-marketplace-acceptance.ts",
    "scripts/economy-workers-disposable-acceptance.mjs",
)

def adapt(sandbox, api, db, shadow):
    config = sandbox / "backend/supabase/config.toml"
    for old, new in (('project_id = "econovaria"', f'project_id = "{PROJECT}"'),
                     ("port = 54321", f"port = {api}"), ("port = 54322", f"port = {db}"),
                     ("shadow_port = 54320", f"shadow_port = {shadow}"),
                     ("[edge_runtime]\nenabled = true", "[edge_runtime]\nenabled = false")):
        replace_once(config, old, new)
    scripts = sandbox / "scripts"
    support = scripts / "business-phase10-atomic-settlement-database-support.mjs"
    original_support = support.read_text()
    assert original_support.count("54322") == 4, "Phase 10 fixture port anchors changed"
    support.write_text(original_support.replace("54322", str(db)))
    market = scripts / "ref-024-marketplace-acceptance.ts"
    replace_once(market, 'url.port, "54322"', f'url.port, "{db}"')
    for old, new in (
        ('Deno.mkdir("/tmp/ref018"', 'Deno.mkdir("task9-marketplace-receipt"'),
        ('Deno.writeTextFile("/tmp/ref018/ref024-database-qualification.json"', 'Deno.writeTextFile("task9-marketplace-receipt/result.json"'),
    ):
        replace_once(market, old, new)
    worker = scripts / "economy-workers-disposable-acceptance.mjs"
    worker_support = scripts / "task9-worker-fixture.mjs"
    # The repo worker already regenerates UUID version/variant bits. Disambiguate
    # global fixture keys as well so its seed can share a DB with the stock case.
    text = support.read_text()
    for old, new in (
        ("phase10a3-db@example.invalid", "task9-workers@example.invalid"),
        ("'Test Republic'", "'Task 9 Worker Republic'"),
        ("'TST'", "'TWK'"),
        ("'Fixture Goods One LLC'", "'Task 9 Worker Goods One LLC'"),
        ("'Fixture Goods Two LLC'", "'Task 9 Worker Goods Two LLC'"),
    ):
        assert old in text, "Worker fixture namespace anchors changed"
        text = text.replace(old, new)
    for digit, replacement in zip("1256", "3478"):
        text = text.replace(f'${{"{digit}".repeat(32)}}', f'${{"{replacement}".repeat(32)}}')
        text = text.replace(digit * 32, replacement * 32)
    worker_support.write_text(text)
    replace_once(worker, '"./business-phase10-atomic-settlement-database-support.mjs"', '"./task9-worker-fixture.mjs"')
    replace_once(worker, 'import assert from "node:assert/strict";',
        'import assert from "node:assert/strict";\nimport { existsSync, writeFileSync } from "node:fs";')
    replace_once(worker, "const activeBefore = readFacts(active);",
        'writeFileSync("task9-worker-ready", "ready");\n'
        'for (let attempt = 0; attempt < 480 && !existsSync("task9-run"); attempt++) {\n'
        '  await new Promise((resolve) => setTimeout(resolve, 500));\n'
        '}\nassert(existsSync("task9-run"), "Mixed load barrier timed out");\n'
        'const activeBefore = readFacts(active);')
    return worker, market


try:
    if not __debug__:
        raise RuntimeError("Qualification requires Python assertions")
    assert command(["git", "-C", str(repo), "rev-parse", f"{FROZEN}^{{commit}}"]) == FROZEN
    assert command(["node", "--version"]) == "v22.23.1"
    driver_head = command(["git", "-C", str(repo), "rev-parse", "HEAD"])
    if args.driver_head:
        assert re.fullmatch(r"[0-9a-f]{40}", args.driver_head) and args.driver_head == driver_head
        assert Path(__file__).resolve() == repo / "scripts/task9-native-mixed-load.py"
        command(["git", "-C", str(repo), "diff", "--exit-code", "HEAD", "--",
                 "scripts/task9-native-mixed-load.py", "scripts/ci/task9_reset.py"])
    receipt["driverHead"] = driver_head
    assert command([supabase, "--version"]).splitlines()[-1] == "2.109.1"
    paths = command(["git", "-C", str(repo), "ls-tree", "-r", "--name-only", FROZEN, "backend/supabase/migrations"]).splitlines()
    migration_versions = [m.group(1) for path in paths if (m := re.fullmatch(r"(\d{14})_.+\.sql", Path(path).name))]
    assert len(set(migration_versions)) == len(migration_versions) == 476
    receipt["frozenMigrationFiles"] = len(migration_versions)
    if args.check:
        with tempfile.TemporaryDirectory(prefix="econovaria-task9-preflight-") as scratch:
            root = Path(scratch)
            for name in ADAPTER_INPUTS:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(command(["git", "-C", str(repo), "show", f"{FROZEN}:{name}"]))
            worker, market = adapt(root, 64621, 64622, 64620)
            command(["node", "--check", str(worker)])
            command(["node", "--experimental-transform-types", "--check", str(market)])
        receipt["status"] = "preflight-passed"
        raise SystemExit(0)

    assert args.docker_socket.is_socket(), "Local Docker daemon socket unavailable"
    command(["docker", "version", "--format", "{{.Server.Version}}"])
    assert command(["docker", "ps", "-aq", "--filter", f"label={LABEL}={PROJECT}"]) == ""
    assert command(["docker", "volume", "ls", "-q", "--filter", f"name={PROJECT}"]) == ""
    assert command(["deno", "--version"]).splitlines()[0].startswith("deno 2.9.3 ")
    command(["psql", "--version"])

    with tempfile.TemporaryDirectory(prefix="econovaria-task9-") as scratch:
        sandbox = Path(scratch)
        api, db, shadow = ports()
        base = f"http://127.0.0.1:{api}"
        url = f"postgresql://postgres:postgres@127.0.0.1:{db}/postgres"
        env["DATABASE_URL"] = url
        with tempfile.TemporaryFile() as archive:
            subprocess.run(["git", "-C", str(repo), "archive", FROZEN, "backend/supabase", "backend/src", "backend/package.json",
                            "scripts", "ops/worker-schedulers", "package.json", "docs/seed-content", "docs/operations/contracts"],
                           check=True, stdout=archive, env=env, timeout=45)
            archive.seek(0)
            subprocess.run(["tar", "-xf", "-", "-C", scratch], check=True, stdin=archive, env=env, timeout=45)
        worker, market = adapt(sandbox, api, db, shadow)
        # Disable the production cron schedule in this disposable fixture only.
        # Every manufacturing tick still uses the same canonical SQL entrypoint.
        try:
            project_may_exist = True
            stage = "stack-start"
            command([supabase, "start", "--workdir", "backend", "--exclude",
                     "realtime,imgproxy,studio,mailpit,postgres-meta,edge-runtime,logflare,vector,supavisor,gotrue,storage-api"],
                    cwd=sandbox, seconds=480)
            stage = "migration-replay"
            container = reset_database(command, assert_owner, supabase, sandbox)
            receipt["resetReplacementVerified"] = True
            witness = sql("select current_database(),inet_server_port(),count(*) from public.game_sessions;")
            assert witness == "postgres|5432|0", "Database identity or clean fixture did not match"
            sql("""select cron.alter_job(jobid, active=>false) from cron.job
                where jobname='econovaria-autonomous-timed-services-v1'
                  and schedule='* * * * *'
                  and btrim(command)='select * from public.run_due_autonomous_timed_services_v1(clock_timestamp());';""")
            assert sql("""select count(*) from cron.job where jobname='econovaria-autonomous-timed-services-v1'
                        and schedule='* * * * *' and not active;""") == "1"
            sql("select cron.alter_job(jobid, active=>false) from cron.job where active;")
            applied = sql("select version from supabase_migrations.schema_migrations order by version;").splitlines()
            assert sorted(applied) == sorted(migration_versions), "Migration ledger did not match the frozen replay"
            assert assert_owner() == container, "Database changed during replay verification"
            receipt["migrationsApplied"] = len(applied)
            stage = "seed-payroll-fx"
            service_key = disposable_service_token()
            start("payroll-fx", ["node", "--experimental-transform-types", str(worker), NAME, base],
                  {"TASK4_SUPABASE_SERVICE_KEY": service_key})
            def worker_ready():
                if children["payroll-fx"][0].poll() is not None:
                    raise RuntimeError("Worker fixture failed before the concurrent barrier")
                return (sandbox / "task9-worker-ready").exists()
            wait_for(worker_ready, 90)
            # Stock and Marketplace rely on the canonical ten-country cohort.
            # The worker has already created its FX orders and pinned snapshots.
            sql("update public.country_profiles set status='disabled' where country_code='TWK';")
            stage = "seed-stock"
            command(["node", "scripts/multicurrency-stock-buy-quote-database.mjs"], cwd=sandbox, seconds=120)
            stage = "mixed-native-suites"
            # The scheduler is global within this stack. The stock and
            # manufacturing control games must start with no overdue payroll.
            assert sql("""select count(*) from public.business_payroll_clocks
                where game_session_id in ('20000000-0000-0000-0000-000000000001',
                '20000000-0000-0000-0000-000000000002') and next_due_at<=clock_timestamp();""") == "0"
            deadlocks_before = int(sql("select deadlocks from pg_stat_database where datname=current_database();"))
            begin_mixed = time.monotonic()
            start("stock-settlement", ["node", "scripts/multicurrency-stock-buy-settlement-concurrency-database.mjs"])
            start("manufacturing", ["node", "--input-type=module"], input_text="""import { verifyBusinessPlayerManufacturingConcurrency } from './scripts/business-player-manufacturing-concurrency.mjs';
import { verifyManufacturingLeaseRecovery } from './scripts/business-player-manufacturing-lease-recovery.mjs';
import { FIXTURE, runSql, runJson, openPsqlSession, pollForDatabaseWait } from './scripts/business-phase10-atomic-settlement-database-support.mjs';
const game = FIXTURE.games.two;
await verifyBusinessPlayerManufacturingConcurrency({ game, runSql, runJson, openPsqlSession, pollForDatabaseWait });
await verifyManufacturingLeaseRecovery(game);
""")
            start("marketplace", ["deno", "run", "--no-config", "--no-lock", "--cached-only", "--allow-env=DATABASE_URL,REF024_DISPOSABLE_DATABASE,RELEASE_COMMIT",
                                  "--allow-read", "--allow-run=psql", "--allow-write=task9-marketplace-receipt", "--deny-net", str(market)],
                  {"REF024_DISPOSABLE_DATABASE": "1", "RELEASE_COMMIT": FROZEN})
            start("crafting-progression", ["psql", url, "-XqAtv", "ON_ERROR_STOP=1",
                                           "-f", "scripts/crafting-progression-fixture.sql",
                                           "-f", "scripts/crafting-progression-database.sql"])
            hold, stopped = threading.Event(), threading.Event()
            samples = []
            intervals = {}
            with concurrent.futures.ThreadPoolExecutor(max_workers=args.read_clients) as pool:
                readers = [pool.submit(measure_read, i, hold, stopped) for i in range(args.read_clients)]
                workers_released = time.monotonic()
                hold.set()
                (sandbox / "task9-run").touch()
                limit = time.monotonic() + 180
                try:
                    while not (all(r.done() for r in readers) and len(intervals) == len(SUITES)):
                        assert time.monotonic() < limit, "Mixed native workload exceeded its runtime budget"
                        for name, (process, _, began) in children.items():
                            if name not in intervals and process.poll() is not None:
                                intervals[name] = (workers_released if name == "payroll-fx" else began,
                                                   time.monotonic(), process.returncode)
                        samples.append(stat())
                        time.sleep(0.125)
                finally:
                    stopped.set()
                reads = [row for reader in readers for row in reader.result()]
            successful_ms = sorted((elapsed - began) * 1000 for began, elapsed, ok in reads if ok)
            def percentile(value):
                return round(successful_ms[min(len(successful_ms) - 1, int(len(successful_ms) * value))], 2) if successful_ms else None
            receipt |= {"actualReadClients": len(readers), "readRequests": len(reads), "readErrors": len(reads) - len(successful_ms),
                        "readLatencyIncludesConnectionStartupMs": {"p50": percentile(0.5), "p95": percentile(0.95), "max": percentile(1.0)},
                        "readsOverlappingWriterSuite": sum(any(b < stop and e > start for start, stop, _ in intervals.values()) for b, e, _ in reads),
                        "writerSuites": {name: {"exit": exit_code, "startOffsetMs": round((start - begin_mixed) * 1000),
                                                "elapsedMs": round((stop - start) * 1000)} for name, (start, stop, exit_code) in intervals.items()},
                        "activitySamples": len(samples),
                        "peakSampledActivity": {key: max(s[key] for s in samples) for key in ("active", "lockWaiters", "blocked")},
                        "deadlocksDuringMix": int(sql("select deadlocks from pg_stat_database where datname=current_database();")) - deadlocks_before}
            for name, (process, _, _) in children.items():
                if process.returncode:
                    raise RuntimeError(f"{name} invariant failed on the disposable stack")
            worker_results = json.loads(children["payroll-fx"][1].read_text().splitlines()[-1])
            assert worker_results["ok"] is True
            receipt["workerTickCounts"] = {
                phase: [
                    {key: value for key, value in tick["counts"].items() if type(value) is int}
                    for tick in worker_results[phase]
                ]
                for phase in ("initial", "held", "resumed", "backlog", "idle")
            }
            market_result = json.loads((sandbox / "task9-marketplace-receipt/result.json").read_text())
            assert market_result["status"] == "pass"
            receipt["marketplaceInvariantResults"] = {
                key: value for key, value in market_result["checks"].items() if type(value) in (bool, int)
            }
            assert receipt["readErrors"] == 0
            assert receipt["readsOverlappingWriterSuite"] > 0
            stage = "manufacturing-restart-and-drain"
            receipt["manufacturingRestart"] = restart_manufacturing(container)
            receipt["status"] = "passed"
        finally:
            stop_children()
            if project_may_exist:
                # CLI project ID is from the archived and remapped config above.
                command([supabase, "stop", "--workdir", "backend", "--no-backup"], cwd=sandbox, seconds=45)
                assert not command(["docker", "ps", "-aq", "--filter", f"label={LABEL}={PROJECT}"])
except (AssertionError, OSError, RuntimeError, ValueError, KeyError, TypeError,
        subprocess.SubprocessError, TimeoutError) as error:
    receipt["status"] = "failed"
    receipt["failedStage"] = stage
    receipt["driverLines"] = [frame.lineno for frame in traceback.extract_tb(error.__traceback__)
                              if frame.filename == __file__]
    if isinstance(error, subprocess.CalledProcessError):
        receipt["exitCode"] = error.returncode
    # Do not echo a subprocess command, env, fixture credentials, or raw data.
    receipt["failure"] = error.args[0] if isinstance(error, (AssertionError, RuntimeError)) and error.args else type(error).__name__
finally:
    print(json.dumps(receipt, indent=2))
raise SystemExit(receipt["status"] != "passed")
