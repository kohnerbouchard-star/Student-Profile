"""Read the existing release-integrity observations on the selected inspector identity."""
import json
from pathlib import Path
import sys

from writer import PROJECTS, connection_for, verify_identity


def snapshot(target, out):
    project = PROJECTS[target]
    sql = Path('scripts/release-integrity/export-schema-fingerprint.sql').read_text()
    prelude = '\\set ON_ERROR_STOP on\nbegin transaction read only;\n'
    closing = '\nrollback;\n'
    if not sql.startswith(prelude) or not sql.endswith(closing):
        raise ValueError('unexpected retained fingerprint query wrapper')
    with connection_for(target, 'inspect') as conn, conn.cursor() as cur:
        cur.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        verify_identity(cur, {'environment': target, 'project': project}, 'inspect')
        cur.execute(sql[len(prelude):-len(closing)])
        (raw,) = cur.fetchone()
        structure = json.loads(raw)
        if not structure.get('structural') or not structure.get('authorization'):
            raise ValueError('missing retained catalog evidence')
        (out / 'schema-raw.json').write_text(raw)
        cur.execute('SELECT version,coalesce(name,\'\') FROM supabase_migrations.schema_migrations ORDER BY version')
        (out / 'ledger-raw.json').write_text(json.dumps([dict(version=v, name=n) for v,n in cur.fetchall()]))


if __name__ == '__main__':
    try:
        snapshot(sys.argv[1], Path(sys.argv[2]))
    except Exception:
        sys.exit('could not verify exact target snapshot with its read-only inspector')
