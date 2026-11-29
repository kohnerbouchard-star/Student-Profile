"""Protected staging and production release entry point. Provider uncertainty stops the run."""
import argparse
import base64
import hashlib
import time
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from deploy_admission import (CARRIER, PROJECTS, STAGE, Held, digest, exact, gh, github_request,
                              load_json, package, require, run, staging_receipt)
from deploy_backend import Backend, planned_workers, projected_inventory


def publisher_fence(target, req, work):
    from recovery import check_publisher_source
    try:
        check_publisher_source(load_json(Path('vercel.json').read_bytes()), CARRIER, target)
    except ValueError:
        raise Held('Vercel Git publishing is still enabled for a ref used by this target') from None
    observations = {}
    if os.environ.get('FENCE_OBSERVATIONS_MODE') == 'github':
        # Pin both refreshed observations to a single tree, with trust outside this branch.
        observed = exact(gh('git/ref/heads/release/control-observations')['object']['sha'], '[a-f0-9]{40}', 'observation SHA')
        stem = 'contents/.github/release-observations/' + target + '/' + req['packageId']
        for field, ext in [('EXPORT', '.json'), ('SIGNATURE', '.sig')]:
            remote = gh(stem + ext + '?ref=' + observed)
            require(remote['type'] == 'file' and remote['encoding'] == 'base64', 'invalid observation file')
            observations[field] = ''.join(remote['content'].splitlines())
    paths = {}
    for key in ('EXPORT', 'SIGNATURE', 'ALLOWED_SIGNERS'):
        value = observations.get(key, os.environ.get('FENCE_' + key, ''))
        require(value, 'missing authenticated publisher fence ' + key.lower())
        paths[key] = work / ('fence-' + key.lower())
        paths[key].write_bytes(base64.b64decode(value, validate=True))
    f = load_json(run('python3', 'tools/econ-release/cutover.py', 'fence', '--environment', target,
                      '--control-sha', os.environ['GITHUB_SHA'], '--package-id', req['packageId'],
                      '--export', paths['EXPORT'], '--signature', paths['SIGNATURE'], '--allowed-signers',
                      paths['ALLOWED_SIGNERS'], '--trust-digest', os.environ.get('FENCE_TRUST_DIGEST', '')))
    repository_id = exact(os.environ.get('GITHUB_REPOSITORY_ID', ''), '[1-9][0-9]*', 'GitHub repository identity')
    require(f['githubRepositoryId'] == int(repository_id) and f['deploymentBranchRefs'] == [os.environ['GITHUB_REF']]
            and f['adminBypassAllowed'] is False, 'hosted repository or branch protection identity mismatch')
    require(f['previousRelease']['source'] == req['base'], 'release package base is not last verified target source')
    f.pop('observedAt', None)  # Each fresh export was verified. Compare the stable policy fields.
    return f


def verify_frontend_policy(fence):
    require(fence['vercelBuilderImage'] == os.environ.get('VERCEL_RELEASE_BUILDER_IMAGE') and
            fence['vercelPublishableKeySha256'] == hashlib.sha256(os.environ.get(
                'VERCEL_RELEASE_PUBLISHABLE_KEY', '').encode()).hexdigest() and
            sorted(fence['vercelRequiredChecks']) == sorted(load_json(os.environ['VERCEL_RELEASE_REQUIRED_CHECKS'])) and
            fence['vercelTeamId'] == os.environ.get('VERCEL_ORG_ID') and
            fence['vercelProjectId'] == os.environ.get('VERCEL_PROJECT_ID') and
            fence['vercelReleaseHost'] == os.environ.get('VERCEL_RELEASE_HOST') and
            sorted(fence['vercelReleaseAliases']) == sorted(load_json(os.environ['VERCEL_RELEASE_ALIASES'])),
            'Vercel target differs from authenticated publisher policy')


def latest_stage(r):
    rows = gh('actions/workflows/econ-release-staging.yml/runs?branch=release%2Fstaging-request&event=push&per_page=1')
    runs = rows['workflow_runs']
    require(len(runs) == 1 and str(runs[0]['id']) == r['stagingRun'] and runs[0]['conclusion'] == 'success',
            'staging acceptance has been superseded or staging is busy')


def snapshot(backend, prior_count=None):
    target, work, src = backend.target, backend.work, backend.checkout
    key = 'ECON_' + target.upper() + '_INSPECTOR_PASSWORD'
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', key) if k in os.environ}
    require(subprocess.run(['/usr/bin/python3', 'tools/econ-release/deploy_snapshot.py', target, str(work)],
                           cwd=src, env=env, capture_output=True).returncode == 0, 'target SQL snapshot failed')
    cli = 'scripts/release-integrity/cli.mjs'
    run('node', cli, 'runtime', '--mode', 'compatible', cwd=src)
    run('node', cli, 'manifest', '--source-sha', backend.r['source'], '--output', work / 'history.json', cwd=src)
    ledger_path = work / 'ledger-raw.json'
    if prior_count is not None:
        require(type(prior_count) is int and 0 <= prior_count <= len(backend.manifest['migrations']),
                'missing checked database prefix')
        original = load_json(ledger_path.read_bytes())
        pending = [{'version': m['version'], 'name': m['name']} for m in backend.manifest['migrations'][prior_count:]]
        ledger_path = work / 'prospective-history.json'
        ledger_path.write_text(json.dumps(original + pending))
    try:
        run('node', cli, 'ledger', '--manifest', work / 'history.json', '--live-ledger', ledger_path,
            '--environment', target, '--output', work / 'history-report.json', cwd=src)
    except Held:
        raise Held('retained migration identity check rejected the projected or observed ledger; '
                   'an independently qualified historical reconciliation is required for noncanonical history') from None
    run('node', cli, 'normalize-schema', '--input', work / 'schema-raw.json', '--output', work / 'fingerprint.json', cwd=src)
    fp = load_json((work / 'fingerprint.json').read_bytes())
    require(load_json((work / 'history-report.json').read_bytes())['status'] == 'PASS', 'migration history drift')
    return {k: exact(fp[k], '[0-9a-f]{64}', k) for k in ('structuralSha256', 'authorizationSha256')}


def observe_frontend(app, deployment, minutes, record, *, clock=None, sleep=None):
    clock = clock or time.monotonic
    sleep = sleep or time.sleep
    start = clock()
    deadline = start + minutes * 60
    samples = 0
    while True:
        require(app.current() == deployment, 'frontend moved during the observation window')
        app.smoke(deployment, public=True)
        samples += 1
        elapsed = clock() - start
        record('observation_sample', elapsedSeconds=int(elapsed), deployment=deployment)
        remaining = deadline - clock()
        if remaining <= 0:
            return {'elapsedSeconds': int(elapsed), 'successfulSamples': samples}
        sleep(min(60, remaining))


def release(r, backend, app, admission, verify_schema, staged, record, observe=observe_frontend):
    """A failed mutation always exits. A read-only observation cannot authorize its successor."""
    fence = admission()
    prior = fence['previousRelease']
    require(prior['source'] == r['base'], 'base drift after target lock')
    previous = projected_inventory(backend.inventory())
    require(digest(previous) == prior['edgeInventoryDigest'], 'prior target Edge inventory drift')
    require(app.current() == prior['frontendDeployment'], 'prior target frontend drift')
    state = backend.writer('inspect')
    require(state['status'] == 'READY', 'writer is not ready for a first attempt: ' + state['status'])
    expected = prior['database']
    require(state['prior_source_count'] == expected['sourceCount'] and state['prior_ledger_sha256'] == expected['ledgerSha256']
            and expected['migrationMode'] == 'compatible', 'live target prefix or mode differs from approved plan')
    backend.qualify_bundles(fence)
    prior_schema = verify_schema(backend, state['prior_source_count'])
    require(staged is None or prior_schema == staged['priorSchema'],
            'production prior schema or permissions differ from accepted staging predecessor')
    record('preparing_frontend', previousDeployment=prior['frontendDeployment'],
           edgeInventoryDigest=prior['edgeInventoryDigest'], **{k: fence[k] for k in
           ('vercelTeamId', 'vercelProjectId', 'vercelReleaseHost', 'vercelReleaseAliases')})
    prepared = app.prepare()
    exact(prepared, 'dpl_[A-Za-z0-9]{8,80}', 'prepared deployment ID')
    require(prepared != prior['frontendDeployment'], 'prepared frontend already serving traffic')
    record('frontend_prepared', deployment=prepared, frontend=app.evidence())
    require(app.current() == prior['frontendDeployment'], 'frontend became current during preparation')
    require(admission() == fence, 'publisher state changed before backend write')
    record('database_attempt')
    applied = backend.writer('apply')
    # Always inspect. Even when the connection died after commit, stop this attempt for independent recovery.
    observed = backend.writer('inspect')
    record('database_observed', applyStatus=applied['status'], observedStatus=observed['status'])
    require(applied['status'] == 'COMMITTED' and observed['status'] == 'COMMITTED'
            and applied['ledger_sha256'] == observed['ledger_sha256'], 'database outcome requires recovery')
    record('edge_attempt')
    backend.apply_functions()
    canonical_edge, inventory_digest = backend.observe_functions(previous, staged)
    schema = verify_schema(backend)
    require(staged is None or schema == staged['schema'], 'production schema or permissions differ from accepted staging')
    app.smoke(prepared)
    record('frontend_checked', deployment=prepared)
    require(admission() == fence, 'publisher authority expired or changed before routing')
    require(backend.writer('inspect') == observed, 'database state changed before routing')
    require(digest(projected_inventory(backend.inventory())) == inventory_digest, 'Edge state changed before routing')
    require(app.current() == prior['frontendDeployment'], 'target alias changed before routing')
    record('promotion_attempt', deployment=prepared)
    app.promote(prepared, prior['frontendDeployment'])
    require(app.current() == prepared, 'promotion outcome requires independent alias inspection')
    app.smoke(prepared, public=True)
    record('public_smoke_passed', deployment=prepared)
    window = observe(app, prepared, r['observationMinutes'], record)
    record('observation_completed', **window)
    return dict(status='ACCEPTED', target=r['target'], project=PROJECTS[r['target']], request=digest(r),
                source=r['source'], base=r['base'], packageId=r['packageId'], verifyRun=r['verifyRun'],
                features=r['features'], observation=window, rollbackOwner=r['rollbackOwner'], observationMinutes=r['observationMinutes'],
                ledger=observed, priorSchema=prior_schema, schema=schema, canonicalEdge=canonical_edge, edgeInventoryDigest=inventory_digest,
                deployment=prepared, frontend=app.evidence(), priorDeployment=prior['frontendDeployment'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['plan', 'execute', 'inspect'])
    parser.add_argument('--target', choices=PROJECTS, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    work_root = Path(os.environ['RUNNER_TEMP']).resolve()
    require(os.environ['GITHUB_RUN_ATTEMPT'] == '1' or args.action == 'inspect', 'a re-run is inspection only')
    with tempfile.TemporaryDirectory(dir=work_root) as tmp:
        work = Path(tmp)
        os.environ['HOME'] = str(work / 'empty-home')
        Path(os.environ['HOME']).mkdir(mode=0o700)
        r = github_request(args.target)
        manifest = package(r, work)
        staged = None
        if args.target == 'production':
            latest_stage(r)
            staged = staging_receipt(r, work)
        qualified = load_json(run('python3', 'tools/econ-release/worker_impact.py', '--repo', '.',
                                  '--source', r['source'], '--base', r['base'], '--report', work / 'edge-graph.json'))
        refined, graph_sha = qualified['workers'], qualified['graph_sha256']
        manifest = dict(manifest, workers=refined, workerGraphSha256=graph_sha)
        require(staged is None or staged['workerGraphSha256'] == graph_sha, 'different staging worker graph')
        changes = planned_workers(manifest, args.target)
        def admission():
            require(github_request(args.target) == r, 'stale approved request')
            if staged:
                latest_stage(r)
            return publisher_fence(args.target, r, work)
        fence = admission()
        database = fence['previousRelease']['database']
        count = database['sourceCount']
        require(type(count) is int and 0 <= count <= len(manifest['migrations']), 'invalid target prefix')
        pending = manifest['migrations'][count:]
        held = {m['version'] for m in load_json(Path('tools/econ-release/writer_held_batch.json').read_bytes())}
        maintenance = database['migrationMode'] == 'maintenance' or any(m['version'] in held for m in pending)
        summary = dict(project=PROJECTS[args.target], request=digest(r), packageId=r['packageId'],
                       source=r['source'], base=r['base'], workers=[x['slug'] for x in changes],
                       observedLedgerSha256=database['ledgerSha256'], observedSourceCount=count,
                       maintenance=maintenance, pendingMigrations=[m['path'] for m in pending])
        print(json.dumps(summary, sort_keys=True))
        if args.action != 'inspect':
            require(not maintenance, 'maintenance requires the separately verified exception and inverse')
        if args.action == 'plan':
            return
        from deploy_vercel import Frontend
        approval = None
        if args.action == 'execute':
            reviews = gh('actions/runs/' + exact(os.environ['GITHUB_RUN_ID'], '[1-9][0-9]*', 'run') + '/approvals')
            name = 'econovaria-release-' + args.target
            matching = [review for review in reviews if any(env['name'] == name and env['id'] == fence['githubEnvironmentId']
                                                        for env in review['environments'])]
            require(len(matching) == 1 and matching[0]['state'] == 'approved' and matching[0]['user']['type'] == 'User'
                    and matching[0]['user']['id'] in fence['ownerReviewerIds'], 'native owner environment approval missing')
            approval = {'environment': name, 'environmentId': fence['githubEnvironmentId'],
                        'repositoryId': fence['githubRepositoryId'], 'reviewerId': int(matching[0]['user']['id']),
                        'reviewerLogin': exact(matching[0]['user']['login'], '[a-zA-Z0-9-]+', 'reviewing identity')}
        verify_frontend_policy(fence)
        if args.action == 'execute' and r['deployment'] == 'build':
            image = exact(fence['vercelBuilderImage'], r'ghcr\.io/[a-z0-9_.-]+/[a-z0-9_./-]+@sha256:[0-9a-f]{64}',
                          'isolated builder image')
            run('docker', 'pull', image)
        checkout = work / 'checkout'
        run('git', 'worktree', 'add', '--quiet', '--detach', checkout, r['source'])
        backend = Backend(args.target, r, checkout, work, manifest)
        frontend = Frontend(args.target, r, checkout, work)
        if args.action == 'inspect':
            print(json.dumps({'database': backend.writer('inspect'), 'currentFrontend': frontend.current(),
                              'edgeInventoryDigest': digest(projected_inventory(backend.inventory()))}))
            return
        journal = work_root / 'release-journal.jsonl'
        def record(phase, **details):
            with journal.open('a') as f:
                f.write(json.dumps(dict(phase=phase, request=digest(r), packageId=r['packageId'], **details)) + '\n')
        receipt = release(r, backend, frontend, admission, snapshot, staged, record)
        receipt.update(approval=approval, operator=os.environ['GITHUB_ACTOR'], workerGraphSha256=graph_sha, run=os.environ['GITHUB_RUN_ID'], carrier=os.environ['GITHUB_SHA'])
        (work_root / 'acceptance.json').write_bytes(json.dumps(receipt, sort_keys=True).encode() + b'\n')


if __name__ == '__main__':
    try:
        main()
    except (Held, ValueError, KeyError, OSError) as exc:
        # Fixed error classes only for arbitrary environment/provider data.
        sys.exit('Release held: ' + (str(exc) if isinstance(exc, Held) else type(exc).__name__))
