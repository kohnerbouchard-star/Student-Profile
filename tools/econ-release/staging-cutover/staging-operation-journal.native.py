"""Database-only disposable qualification. Never points at a running server."""
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent
BIN = pathlib.Path(sys.argv[1]).resolve()
BASE = 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312'
digest = 'a' * 64
head = 'f04d410fe6566e66920316ae0600f808fe4569f2'
epoch = '10000000-0000-4000-8000-000000000001'
with tempfile.TemporaryDirectory(prefix='econ-journal-') as work:
    data = str(pathlib.Path(work) / 'pg')
    subprocess.run([BIN / 'initdb', '-A', 'trust', '--no-locale', '-U', 'postgres', '-D', data],
                   check=True, stdout=subprocess.DEVNULL)
    def sql(source, expect=None):
        # Single backend terminates a SQL statement at line end. Preserve
        # dollar-quoted PL/pgSQL boundaries without opening any listener.
        chunks, part, quoted = [], [], False
        for line in source.splitlines():
            if line.lstrip().startswith('--') or not line.strip():
                continue
            part.append(line.strip())
            if line.count('$$') % 2:
                quoted = not quoted
            if not quoted and line.strip().endswith(';'):
                chunks.append(' '.join(part))
                part = []
        assert not part and not quoted
        r = subprocess.run([BIN / 'postgres', '--single', '-D', data, 'postgres'],
                           input='\n'.join(chunks)+'\n', text=True, capture_output=True, check=True)
        if expect is None:
            assert 'ERROR:' not in r.stderr, r.stderr
        else:
            assert re.search('ERROR:.*'+expect, r.stderr), r.stderr
        return r.stdout
    sql('''
create role anon;
create role authenticated;
create role service_role;
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key);
insert into supabase_migrations.schema_migrations select lpad(n::text,14,'0') from generate_series(1,468) n;
''')
    fixture = re.search(r'[a-f0-9]{64}', sql('''
select encode(sha256(convert_to(jsonb_agg(to_jsonb(m) order by version collate "C")::text,'UTF8')),'hex') from supabase_migrations.schema_migrations m;
''')).group(0)
    source = (ROOT / 'staging-operation-journal.sql').read_text().replace(BASE, fixture)
    sql(source)
    reserve = f"select staging_cutover_journal.reserve('{digest}','{head}',10,11,clock_timestamp()+interval '5 minutes');"
    begin = f"select staging_cutover_journal.begin_apply('{digest}',10,11,'{epoch}','{epoch}');"
    seal = f"select staging_cutover_journal.seal_commit('{digest}');"
    later = "insert into supabase_migrations.schema_migrations select (20261129000000+n)::text from generate_series(1,15) n;"
    sql(f"set role service_role;\n{reserve}",'permission denied')
    sql(reserve)
    sql(reserve,'duplicate key')
    sql("begin;\n"+begin+"\nrollback;",'schema "staging_writer_admission" does not exist')
    assert 'phase = "reserved"' in sql('select phase from staging_cutover_journal.attempt;')
    # Synthetic interfaces are allowed only in this listener-free fixture.
    sql('''
create schema staging_writer_admission;
create schema staging_writer_hold;
create function staging_writer_admission.require_drained(uuid) returns void language plpgsql as $$ begin return; end $$;
create function staging_writer_hold.require_apply_hold(uuid) returns void language plpgsql as $$ begin return; end $$;
''')
    sql(f"begin;\n{begin}\n{later}\ncommit;",'CUTOVER_JOURNAL_UNSEALED_APPLY')
    assert 'phase = "reserved"' in sql('select phase from staging_cutover_journal.attempt;')
    assert 'n = "468"' in sql('select count(*) as n from supabase_migrations.schema_migrations;')
    # A failure after ledger writes and before the final recovery seal must
    # roll back both the changes and the applying marker.
    forced = "do $$ begin raise exception 'FIXTURE_RECOVERY_SEAL_FAILED'; end $$;"
    sql(f"begin;\n{begin}\n{later}\n{forced}\n{seal}\ncommit;",'FIXTURE_RECOVERY_SEAL_FAILED')
    assert 'phase = "reserved"' in sql('select phase from staging_cutover_journal.attempt;')
    assert 'n = "468"' in sql('select count(*) as n from supabase_migrations.schema_migrations;')
    sql(f"begin;\n{begin}\n{later}\n{seal}\ncommit;")
    assert 'phase = "committed"' in sql('select phase from staging_cutover_journal.attempt;')
    assert 'n = "483"' in sql('select count(*) as n from supabase_migrations.schema_migrations;')
    sql(f"select staging_cutover_journal.record_abort('{digest}',10,11);",'CUTOVER_JOURNAL_BASELINE_MISMATCH')
print('PASS: role denial, duplicate denial, missing writer rollback, unsafe commit rejected, and exact atomic outcome recording (synthetic).')
