"""Inspect a past release from its original request, verified package and workflow journal.

From a trusted checkout containing the base and source Git objects:
  python3 tools/econ-release/inspect_release.py --target staging --run-id ID \
      --request original-staging-request.json --archive release.tar --repo .

The operator supplies ECON_RELEASE_GITHUB_READER_TOKEN plus the target's
ECON_{STAGING,PRODUCTION}_{INSPECTOR_PASSWORD,EDGE_INSPECTOR_TOKEN,VERCEL_INSPECTOR_TOKEN}.
Use read-only credentials, keep the original archive and request, and preserve the original
attempt-one journal in GitHub. An expired/unavailable journal cannot grant target identity.
No branch tip, currently valid permit, release token or mutation is required.
"""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sys
import tempfile

from deploy_admission import (CARRIER, Held, PROJECTS, REPO, STAGE, digest, download_member, exact, gh,
                              load_json, require, validate_request)
from deploy_backend import projected_inventory, read_inventory
from deploy_vercel import Frontend, ID
from package import verified_manifest
import writer

PROD = '.github/workflows/econ-release-production.yml'


@contextmanager
def only_environment(values):
    # Standalone process. Subprocesses used for history, GitHub and PostgreSQL
    # receive separate identities. No inherited deployment credential is passed.
    previous = dict(os.environ)
    os.environ.clear()
    os.environ.update(values)
    try:
        yield
    finally:
        os.environ.clear()
        os.environ.update(previous)


def historical_journal(r, run_id, work):
    run = gh('actions/runs/' + run_id + '/attempts/1')
    stage = r['target'] == 'staging'
    workflow, branch, event = (STAGE, CARRIER, 'push') if stage else (PROD, 'main', 'workflow_dispatch')
    require(str(run['id']) == run_id and run['run_attempt'] == 1 and run['repository']['full_name'] == REPO
            and run['head_repository']['full_name'] == REPO and run['path'] == workflow and run['event'] == event
            and run['head_branch'] == branch, 'original run identity mismatch')
    carrier = exact(run['head_sha'], '[0-9a-f]{40}', 'original carrier')
    require(stage or carrier == r['source'], 'production source differs from original run')
    out = work / 'journal.jsonl'
    download_member(run_id, 'econovaria-' + r['target'] + '-journal-' + run_id + '-1',
                    'release-journal.jsonl', out, 2**20)
    rows = [load_json(line) for line in out.read_bytes().splitlines()]
    require(rows and rows[0].get('phase') == 'preparing_frontend' and
            all(x['request'] == digest(r) and x['packageId'] == r['packageId'] for x in rows),
            'original journal does not bind this exact request and package')
    require(sum(x['phase'] == 'preparing_frontend' for x in rows) == 1, 'ambiguous original release baseline')
    return carrier, rows


def database_state(cur, r, manifest):
    key = {'request': digest(r), 'package_id': r['packageId'], 'source': r['source'],
           'environment': r['target'], 'project': PROJECTS[r['target']]}
    cur.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
    writer.verify_identity(cur, key, 'inspect')
    require(writer.one(cur, 'SELECT pg_try_advisory_xact_lock(hashtextextended(%s,0))',
                       ('econovaria.release.' + key['project'],)), 'writer is busy')
    _, prior, _, fresh = writer.read_authority(cur, key, manifest['migrations'])
    state, actual = writer.observed(cur, key, prior)
    cur.execute('SELECT ledger_sha256 FROM econ_release.attempt WHERE request=%s AND project=%s AND package_id=%s',
                (key['request'], key['project'], key['package_id']))
    attempt = cur.fetchone()
    receipt = attempt[0] if attempt else None
    if receipt:
        state = 'COMMIT_RECEIPT_CURRENT_LEDGER_MATCHES' if receipt == actual else 'COMMIT_RECEIPT_LEDGER_HAS_CHANGED'
    elif state == 'READY':
        state = 'NO_ATTEMPT_RECORDED_LEDGER_UNCHANGED'
    elif state == 'NOT_COMMITTED':
        state = 'ATTEMPT_OPEN_LEDGER_UNCHANGED'
    elif state == 'DRIFT':
        state = 'LEDGER_CHANGED_WITHOUT_COMMIT_RECEIPT'
    return {'state': state, 'admissionCurrentlyValid': bool(fresh), 'priorLedgerSha256': prior,
            'currentLedgerSha256': actual, 'historicalCommitLedgerSha256': receipt}


def observe_database(r, manifest):
    conn = writer.connection_for(r['target'], 'inspect')
    try:
        with conn, conn.cursor() as cur:
            return database_state(cur, r, manifest)
    finally:
        conn.close()


def frontend_state(r, rows, work):
    prior = rows[0]
    app = Frontend(r['target'], r, work, work)
    actual = app.current()
    expected = [x for x in rows if x['phase'] == 'frontend_prepared']
    require(len(expected) <= 1, 'ambiguous prepared deployment')
    previous = exact(prior['previousDeployment'], ID, 'prior deployment')
    prepared = exact(expected[0]['deployment'], ID, 'prepared deployment') if expected else None
    state = ('PRIOR_ALIASES' if actual == previous else 'PREPARED_ALIASES' if actual == prepared
             else 'OTHER_DEPLOYMENT')
    return {'state': state, 'currentDeployment': actual, 'priorDeployment': previous,
            'preparedDeployment': prepared, 'canonicalHost': app.host}


def inspect(r, manifest, rows, work, common, identities):
    prefix = 'ECON_' + r['target'].upper() + '_'
    prior = rows[0]
    def database():
        secret = identities.get(prefix + 'INSPECTOR_PASSWORD')
        require(secret, 'inspector unavailable')
        with only_environment({**common, prefix + 'INSPECTOR_PASSWORD': secret}):
            return observe_database(r, manifest)

    def edge():
        inventory = projected_inventory(read_inventory(PROJECTS[r['target']], identities.get(prefix + 'EDGE_INSPECTOR_TOKEN')))
        current = digest(inventory)
        previous = exact(prior['edgeInventoryDigest'], '[a-f0-9]{64}', 'prior Edge inventory')
        return {'state': 'PRIOR_INVENTORY' if current == previous else 'CURRENT_INVENTORY_DIFFERS',
                'priorInventorySha256': previous, 'currentInventorySha256': current, 'functions': inventory}

    def frontend():
        token = identities.get(prefix + 'VERCEL_INSPECTOR_TOKEN')
        require(token, 'missing Vercel inspector')
        env = {**common, 'VERCEL_TOKEN': token, 'VERCEL_PROJECT_ID': prior['vercelProjectId'],
               'VERCEL_ORG_ID': prior['vercelTeamId'], 'VERCEL_RELEASE_HOST': prior['vercelReleaseHost'],
               'VERCEL_RELEASE_ALIASES': json.dumps(prior['vercelReleaseAliases'])}
        with only_environment(env):
            return frontend_state(r, rows, work)

    result = {}
    for name, observe in [('database', database), ('edge', edge), ('frontend', frontend)]:
        try:
            result[name] = observe()
        except Exception:
            # Missing data and inaccessible services are independent observations; never
            # leak the provider response, DB diagnostics, token, or request features.
            result[name] = {'state': 'UNKNOWN_INSPECT_REQUIRED'}
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--target', choices=PROJECTS, required=True)
    p.add_argument('--run-id', required=True)
    for name in ('request', 'archive', 'repo'):
        p.add_argument('--' + name, required=True, type=Path)
    args = p.parse_args()
    r = validate_request(load_json(args.request.read_bytes()), args.target)
    run_id = exact(args.run_id, '[1-9][0-9]{0,17}', 'run ID')
    common = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', 'TMPDIR') if k in os.environ}
    common.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1', GIT_NO_REPLACE_OBJECTS='1',
                  GIT_TERMINAL_PROMPT='0')
    prefix = 'ECON_' + args.target.upper() + '_'
    identities = {k: os.environ.get(k) for k in [prefix + x for x in ('INSPECTOR_PASSWORD', 'EDGE_INSPECTOR_TOKEN',
                                                        'VERCEL_INSPECTOR_TOKEN')] + ['ECON_RELEASE_GITHUB_READER_TOKEN']}
    # Discard deploy-time values without copying or inspecting their contents.
    os.environ.clear()
    os.environ.update(common)
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        require(identities['ECON_RELEASE_GITHUB_READER_TOKEN'], 'missing GitHub reader')
        with only_environment({**common, 'GH_TOKEN': identities['ECON_RELEASE_GITHUB_READER_TOKEN']}):
            carrier, rows = historical_journal(r, run_id, work)
        # The service-authenticated original release journal supplies the admitted archive SHA.
        # Reconstructing it byte for byte also proves the local Git source matches that package.
        manifest = verified_manifest(args.repo.resolve(), r['source'], r['base'], args.archive.resolve(), r['packageId'])
        result = inspect(r, manifest, rows, work, common, identities)
        print(json.dumps({'operation': 'READ_ONLY_INCIDENT_OBSERVATION', 'target': r['target'],
                          'source': r['source'], 'packageId': r['packageId'], 'request': digest(r),
                          'run': run_id, 'carrier': carrier, 'observations': result}, sort_keys=True))
        return int(any(v['state'] == 'UNKNOWN_INSPECT_REQUIRED' for v in result.values()))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (Held, KeyError, ValueError, OSError) as exc:
        sys.exit('Incident inspection held: ' + (str(exc) if isinstance(exc, Held) else type(exc).__name__))
