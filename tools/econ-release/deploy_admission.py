"""Read-only GitHub admission for the protected release entry points."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

REPO = 'kohnerbouchard-star/Student-Profile'
VERIFY = '.github/workflows/econ-release-verify.yml'
STAGE = '.github/workflows/econ-release-staging.yml'
INTEGRITY = '.github/workflows/release-integrity.yml'
CARRIER = 'release/staging-request'
STAGE_FILE = '.github/release-requests/staging.json'
PROJECTS = {'staging': 'eecvbssdvarfcykcfrny', 'production': 'cgiukdjwicykrmtkhudh'}


class Held(ValueError):
    pass


def require(value, reason):
    if not value:
        raise Held(reason)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def exact(value, pattern, label):
    require(isinstance(value, str) and re.fullmatch(pattern, value), 'invalid ' + label)
    return value


def load_json(value):
    def unique(pairs):
        result = {}
        for key, val in pairs:
            require(key not in result, 'duplicate JSON field')
            result[key] = val
        return result
    return json.loads(value, object_pairs_hook=unique)


def run(*args, cwd=None):
    # Provider diagnostics may include private details. Emit the operation name only.
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', 'RUNNER_TEMP') if k in os.environ}
    if args[0] == 'gh':
        env['GH_TOKEN'] = os.environ.get('GH_TOKEN', '')
    p = subprocess.run(list(map(str, args)), cwd=cwd, env=env, capture_output=True, check=False)
    require(p.returncode == 0, 'command failed: ' + Path(args[0]).name + ' ' + str(args[1]))
    return p.stdout


def gh(endpoint):
    return load_json(run('gh', 'api', 'repos/' + REPO + '/' + endpoint))


def fresh(value, max_age):
    stamp = datetime.fromisoformat(value.replace('Z', '+00:00'))
    return 0 <= (datetime.now(timezone.utc) - stamp).total_seconds() <= max_age


def validate_request(r, target):
    fields = {'target', 'source', 'base', 'packageId', 'verifyRun', 'deployment', 'rollbackOwner',
              'observationMinutes', 'features'}
    if target == 'production':
        fields |= {'stagingRun'}
    require(isinstance(r, dict) and set(r) == fields and r['target'] == target, 'request schema/target mismatch')
    for field in ('source', 'base'):
        exact(r[field], '[0-9a-f]{40}', field)
    exact(r['packageId'], '[0-9a-f]{64}', 'package')
    exact(r['verifyRun'], '[1-9][0-9]{0,17}', 'Verify run ID')
    if target == 'production':
        exact(r['stagingRun'], '[1-9][0-9]{0,17}', 'staging run ID')
    exact(r['deployment'], r'(build|dpl_[A-Za-z0-9]{8,80})', 'deployment')
    exact(r['rollbackOwner'], r'[A-Za-z0-9][A-Za-z0-9-]{0,38}', 'rollback owner')
    require(type(r['observationMinutes']) is int and 1 <= r['observationMinutes'] <= 180,
            'missing observation window')
    require(type(r['features']) is list and 1 <= len(r['features']) <= 40, 'missing reviewed feature probes')
    for p in r['features']:
        require(type(p) is dict and set(p) == {'path', 'status', 'bodySha256'}, 'invalid read-only smoke probe')
        exact(p['path'], r'/[a-zA-Z0-9/_\-.]{0,200}', 'smoke path')
        require('//' not in p['path'] and '..' not in p['path'], 'invalid smoke path')
        require(p['status'] == 200, 'expected feature route must succeed')
        exact(p['bodySha256'], '[0-9a-f]{64}', 'expected response digest')
    return r


def checked_run(row, workflow, source, refs, events):
    require(row['repository']['full_name'] == REPO and row['head_repository']['full_name'] == REPO
            and row['path'] == workflow and row['head_sha'] == source and row['head_branch'] in refs
            and row['event'] in events and row['status'] == 'completed' and row['conclusion'] == 'success'
            and row['run_attempt'] == 1, 'untrusted, incomplete or different workflow run')


def github_request(target):
    event = load_json(Path(os.environ['GITHUB_EVENT_PATH']).read_bytes())
    ref, head = os.environ['GITHUB_REF'], os.environ['GITHUB_SHA']
    exact(head, '[a-f0-9]{40}', 'carrier SHA')
    require(os.environ.get('GITHUB_REPOSITORY') == REPO and os.environ.get('GITHUB_REF_PROTECTED') == 'true',
            'repository or protected ref mismatch')
    branch = CARRIER if target == 'staging' else 'main'
    require(ref == 'refs/heads/' + branch and gh('git/ref/heads/' + branch)['object']['sha'] == head,
            'stale or wrong request ref')
    if target == 'production':
        require(os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch', 'production requires manual dispatch')
        r = validate_request(load_json(event['inputs']['request']), target)
        require(r['source'] == head, 'production requires exact current main')
    else:
        require(os.environ['GITHUB_EVENT_NAME'] == 'push' and event.get('after') == head
                and event.get('forced') is False and event.get('deleted') is False
                and event.get('created') is False, 'invalid carrier event')
        parent = exact(event['before'], '[a-f0-9]{40}', 'request parent')
        require(run('git', 'show', '-s', '--format=%P', head).decode().strip() == parent, 'not a single carrier child')
        require(run('git', 'diff', '--name-only', '-z', parent, head) == STAGE_FILE.encode() + b'\0',
                'staging push must change only the reviewed request')
        r = validate_request(load_json(run('git', 'show', head + ':' + STAGE_FILE)), target)
        # A long-lived protected carrier may receive new reviewed source without consuming the
        # reserved Business detach branch. Its deployment code must match the packaged controls.
        same_carrier_source(r['source'], head)
    return r


def same_carrier_source(source, head):
    run('git', 'merge-base', '--is-ancestor', source, head)
    run('git', 'diff', '--exit-code', source, head, '--', '.', ':(exclude)' + STAGE_FILE)


def download_member(run_id, name, member, out, size, single=True):
    listing = gh('actions/runs/' + run_id + '/artifacts?per_page=100&name=' + name)
    require(listing['total_count'] == 1 and len(listing['artifacts']) == 1, 'missing or ambiguous artifact')
    a = listing['artifacts'][0]
    require(a['name'] == name and not a['expired'] and a['workflow_run']['id'] == int(run_id),
            'expired or substituted artifact')
    zip_path = out.with_suffix('.zip')
    with zip_path.open('xb') as dest:
        cmd = ['gh', 'api', 'repos/' + REPO + '/actions/artifacts/' + str(int(a['id'])) + '/zip']
        env = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', 'GH_TOKEN') if k in os.environ}
        require(subprocess.run(cmd, env=env, stdout=dest, stderr=subprocess.DEVNULL).returncode == 0, 'artifact download failed')
    with zipfile.ZipFile(zip_path) as z:
        require((not single or z.namelist() == [member]) and z.namelist().count(member) == 1
                and z.getinfo(member).file_size <= size, 'unexpected archive layout')
        with z.open(member) as src, out.open('xb') as dst:
            shutil.copyfileobj(src, dst)
    zip_path.unlink()


def package(r, work):
    row = gh('actions/runs/' + r['verifyRun'])
    checked_run(row, VERIFY, r['source'], ['main', 'release/candidate'], ['push', 'workflow_dispatch'])
    branch = row['head_branch']
    require(gh('branches/' + branch.replace('/', '%2F'))['protected'] is True, 'package source ref unprotected')
    jobs = gh('actions/runs/' + r['verifyRun'] + '/attempts/1/jobs?per_page=100')
    required = [j for j in jobs['jobs'] if j['name'] == 'Econovaria required result']
    require(len(required) == 1 and required[0]['conclusion'] == 'success', 'required Verify result missing')
    archive = work / 'release.tar'
    download_member(r['verifyRun'], 'econovaria-release-' + r['source'], 'release.tar', archive, 2**31)
    ref = 'refs/heads/' + branch
    run('gh', 'attestation', 'verify', archive, '--repo', REPO, '--signer-workflow', REPO + '/' + VERIFY,
        '--signer-digest', r['source'], '--source-ref', ref, '--source-digest', r['source'],
        '--deny-self-hosted-runners', '--predicate-type', 'https://slsa.dev/provenance/v1')
    manifest = work / 'manifest.json'
    run('python3', 'tools/econ-release/package.py', 'check', '--base', r['base'], '--source', r['source'],
        '--package-id', r['packageId'], '--input', archive, '--manifest-out', manifest)
    return load_json(manifest.read_bytes())


def staging_receipt(r, work):
    row = gh('actions/runs/' + r['stagingRun'])
    sha = exact(row['head_sha'], '[0-9a-f]{40}', 'staging carrier')
    checked_run(row, STAGE, sha, [CARRIER], ['push'])
    same_carrier_source(r['source'], sha)
    require(fresh(row['updated_at'], 7 * 86400), 'staging acceptance expired')
    # The exact successful staging run, on the protected branch, published this single member.
    out = work / 'staging-acceptance.json'
    download_member(r['stagingRun'], 'econovaria-staging-' + r['stagingRun'], 'acceptance.json', out, 2**20)
    receipt = load_json(out.read_bytes())
    require(receipt['run'] == r['stagingRun'] and receipt['carrier'] == sha and receipt['status'] == 'ACCEPTED'
            and receipt['target'] == 'staging' and receipt['project'] == PROJECTS['staging']
            and receipt['features'] == r['features'] and receipt['ledger']['status'] == 'COMMITTED'
            and all(receipt[k] == r[k] for k in ('source', 'base', 'packageId', 'verifyRun')),
            'staging did not accept this exact release and its probes')
    return receipt
