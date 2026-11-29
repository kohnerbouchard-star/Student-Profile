"""Target-specific backend operations. Only source in the checked Git worktree can run."""
import json
import os
from pathlib import Path
import re
import subprocess
from urllib import error, request

from deploy_admission import PROJECTS, digest, exact, require, run


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def http(url, **kwargs):
    opener = request.build_opener(NoRedirect())
    try:
        with opener.open(request.Request(url, **kwargs), timeout=25) as response:
            raw = response.read(2**21 + 1)
            require(len(raw) <= 2**21, 'provider observation too large')
            return response.status, raw
    except error.HTTPError as e:
        return e.code, b''


def projected_inventory(rows):
    require(isinstance(rows, list) and rows, 'missing target function inventory')
    result = {}
    for row in rows:
        slug = exact(row['slug'], '[a-z0-9]+(?:-[a-z0-9]+)*', 'function slug')
        require(slug not in result and type(row['verify_jwt']) is bool and type(row['version']) is int
                and row['version'] > 0, 'invalid function identity')
        result[slug] = {'sha256': exact(row['ezbr_sha256'], '[0-9a-f]{64}', 'function digest'),
                        'verifyJwt': row['verify_jwt'], 'version': row['version']}
    return result


def planned_workers(manifest, target):
    changes = []
    for row in manifest['workers']:
        category = row['classification']
        if category == 'source-only' or category == 'staging-only' and target == 'production':
            continue
        require(category in ('canonical', 'compatibility', 'staging-only') and
                row['change'] in ('added', 'changed') and type(row['verify_jwt']) is bool,
                'unresolved worker dependencies, policy or retirement requires separate review')
        changes.append(row)
    return changes


def read_inventory(project, token):
    require(project in PROJECTS.values(), 'unknown Edge target')
    require(token, 'missing environment-specific Edge identity')
    headers = {'Authorization': 'Bearer ' + token}
    root = 'https://api.supabase.com/v1/projects/' + project
    status, raw = http(root, headers=headers)
    require(status == 200 and json.loads(raw)['id'] == project, 'wrong Supabase project identity')
    status, raw = http(root + '/functions', headers=headers)
    require(status == 200, 'cannot observe target function inventory')
    return json.loads(raw)


class Backend:
    def __init__(self, target, r, checkout, work, manifest):
        self.target, self.r, self.checkout, self.work = target, r, checkout, work
        self.manifest = manifest
        self.project = PROJECTS[target]
        self.changes = planned_workers(manifest, target)
        self.expected_bundles = None
        self.slug_manifest = checkout / 'backend/supabase/edge-function-manifest.json'

    def inventory(self):
        return read_inventory(self.project, os.environ.get('SUPABASE_ACCESS_TOKEN'))

    def writer(self, mode):
        r = self.r
        args = ['/usr/bin/python3', str(self.checkout / 'tools/econ-release/writer.py'), mode,
                '--environment', self.target, '--repo', str(self.checkout), '--source', r['source'],
                '--base', r['base'], '--archive', str(self.work / 'release.tar'),
                '--package-id', r['packageId'], '--request', digest(r)]
        key = 'ECON_' + self.target.upper() + ('_WRITER_PASSWORD' if mode == 'apply' else '_INSPECTOR_PASSWORD')
        # Pass only this operation's role. libpq target material comes from the writer's allowlist.
        env = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', key) if k in os.environ}
        p = subprocess.run(args, capture_output=True, env=env)
        try:
            row = json.loads(p.stdout)
        except ValueError:
            return {'status': 'UNKNOWN_INSPECT_REQUIRED'}
        ready = mode == 'inspect' and row.get('status') == 'READY' and p.returncode == 1
        if not ready and (p.returncode != 0 or row.get('status') != 'COMMITTED'):
            return {'status': re.sub('[^A-Z_]', '', str(row.get('status', 'UNKNOWN')))[:64]}
        require(row['environment'] == self.target and row['project'] == self.project
                and row['source'] == r['source'] and row['package_id'] == r['packageId']
                and row['request'] == digest(r), 'writer result binding mismatch')
        return row

    def qualify_bundles(self, fence):
        expected = fence['edgeBundles']
        require(set(expected) == {c['slug'] for c in self.changes}, 'missing or extra ESZIP expectations')
        for change in self.changes:
            item = expected[change['slug']]
            require(item['sourceSha256'] == change['source_sha256'] and
                    item['graphSha256'] == change['graph_sha256'] and
                    item['verifyJwt'] is change['verify_jwt'], 'source-to-bundle evidence mismatch')
            exact(item['bundleSha256'], '[a-f0-9]{64}', 'provider bundle digest')
        self.expected_bundles = expected

    def apply_functions(self):
        require(self.expected_bundles is not None, 'source-to-bundle qualification missing')
        for change in self.changes:
            slug = exact(change['slug'], '[a-z0-9]+(?:-[a-z0-9]+)*', 'deploy slug')
            args = ['supabase', 'functions', 'deploy', slug, '--workdir', 'backend', '--project-ref', self.project, '--use-api']
            if not change['verify_jwt']:
                args.append('--no-verify-jwt')
            env = {k: os.environ[k] for k in ('PATH', 'HOME', 'LANG', 'SUPABASE_ACCESS_TOKEN') if k in os.environ}
            require(subprocess.run(args, cwd=self.checkout, env=env, capture_output=True).returncode == 0,
                    'Edge deployment outcome requires inspection: ' + slug)

    def observe_functions(self, before, staged):
        raw = self.inventory()
        after = projected_inventory(raw)
        path = self.work / 'inventory.json'
        path.write_text(json.dumps(raw))
        run('node', 'scripts/edge-function-inventory/validate.mjs', '--manifest', str(self.slug_manifest),
            '--environment', self.target, '--inventory', str(path), cwd=self.checkout)
        changed = {r['slug'] for r in self.changes}
        require(set(before) - set(after) == set() and set(after) - set(before) <= changed,
                'unrequested function inventory delta')
        require(changed <= set(after), 'requested worker is absent after deploy')
        for slug, row in after.items():
            if slug not in changed:
                require(before[slug] == row, 'another writer changed a function')
            else:
                expected = self.expected_bundles[slug]
                require(row['sha256'] == expected['bundleSha256'] and row['verifyJwt'] is expected['verifyJwt'],
                        'installed worker differs from qualified source bundle')
                require(slug not in before or row['version'] > before[slug]['version'],
                        'changed function version not observed')
        provider_manifest = json.loads(self.slug_manifest.read_text())
        canonical = {f['slug']: after[f['slug']]['sha256'] for category in
                     ('canonicalFunctions', 'compatibilityFunctions') for f in provider_manifest[category]}
        require(staged is None or canonical == staged['canonicalEdge'], 'production/staging Edge digests differ')
        # Preserve all existing unauthenticated guarded-route checks. These contain no actor data.
        for method, route in [('GET', 'admin-email-verification'), ('POST', 'business-operations-worker'),
                              ('POST', 'campaign-orchestrator'), ('POST', 'game-data-purger'),
                              ('POST', 'password-reset-api'), ('POST', 'stock-market-orchestrator'),
                              ('POST', 'stock-tick-archiver'), ('POST', 'web-session-api/logout')]:
            status, _ = http('https://' + self.project + '.supabase.co/functions/v1/' + route, method=method)
            require(status in (400, 401, 403, 405, 422), 'Edge authorization smoke failed: ' + route)
        return canonical, digest(after)
