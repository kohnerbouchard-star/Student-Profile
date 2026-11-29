"""Build one source-bound Vercel deployment, qualify it and route only that immutable ID."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from deploy_admission import Held, PROJECTS, canonical, exact, load_json, require

PROD_PROJECT = 'prj_xdyYj6NclqUD8XwTrXX6ueXJseV9'
PROD_TEAM = 'team_PRsNkw4DHrGsUHl6ikKw2XyJ'
PROD_HOST = 'www.econovaria.com'
LEGACY = {'econovaria.vercel.app', 'econovaria-econovaria.vercel.app', 'econovaria-git-main-econovaria.vercel.app'}
ID = r'dpl_[A-Za-z0-9]{8,80}'
HOST = r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}'
CLI_VERSION = '58.1.0'
BUILDER = r'ghcr\.io/[a-z0-9.-]+/[a-z0-9._/-]+@sha256:[0-9a-f]{64}'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(url, headers):
    try:
        with build_opener(NoRedirect).open(Request(url, headers=headers), timeout=30) as response:
            data = response.read(16 * 1024 * 1024 + 1)
            require(len(data) <= 16 * 1024 * 1024, 'response exceeds read limit')
            return response.status, data
    except (HTTPError, URLError, TimeoutError):
        raise Held('Vercel provider or route read failed') from None


def output_digest(folder):
    require((folder / 'config.json').is_file(), 'missing Build Output API config')
    rows = []
    for path in sorted(folder.rglob('*')):
        if path.is_dir() and not path.is_symlink():
            continue
        name = path.relative_to(folder).as_posix()
        if path.is_symlink():
            link = os.readlink(path)
            require(not os.path.isabs(link) and path.resolve().is_relative_to(folder.resolve())
                    and path.resolve().exists(), 'uncontained output symlink')
            rows.append([name, 'link', link])
        else:
            require(path.is_file(), 'unsupported Vercel output entry')
            with path.open('rb') as stream:
                rows.append([name, path.stat().st_mode & 0o777, hashlib.file_digest(stream, 'sha256').hexdigest()])
    return hashlib.sha256(canonical(rows)).hexdigest()


class Frontend:
    def __init__(self, target, request, checkout, work):
        require(target in PROJECTS and request['target'] == target, 'frontend target mismatch')
        self.target, self.request, self.work = target, request, Path(work)
        self.project = exact(os.environ.get('VERCEL_PROJECT_ID'), r'prj_[A-Za-z0-9]+', 'Vercel project')
        self.team = exact(os.environ.get('VERCEL_ORG_ID'), r'team_[A-Za-z0-9]+', 'Vercel team')
        self.host = exact(os.environ.get('VERCEL_RELEASE_HOST'), HOST, 'Vercel release host')
        aliases = load_json(os.environ.get('VERCEL_RELEASE_ALIASES') or 'null')
        require(isinstance(aliases, list) and 0 < len(aliases) <= 50 and self.host in aliases,
                'missing canonical release alias')
        self.aliases = {exact(alias, HOST, 'approved release alias') for alias in aliases}
        require(len(self.aliases) == len(aliases), 'duplicate release alias')
        if target == 'production':
            require(self.project == PROD_PROJECT and self.team == PROD_TEAM and self.host == PROD_HOST
                    and 'econovaria.com' in self.aliases, 'production project or alias mismatch')
        else:
            require(self.project != PROD_PROJECT and not self.aliases.intersection(LEGACY | {PROD_HOST, 'econovaria.com'}),
                    'staging cannot use production Vercel project or aliases')
        self.folder = self.work / 'vercel-build'
        self.prepared, self.qualified, self.attempted = None, None, False
        self.metadata = {}
        self.previous = None

    def api(self, endpoint):
        token = os.environ.get('VERCEL_TOKEN')
        require(token, 'missing target-specific Vercel identity')
        query = urlencode({'teamId': self.team, 'limit': 100}) if endpoint.endswith('/domains') else urlencode({'teamId': self.team})
        status, data = read('https://api.vercel.com/' + endpoint + '?' + query, {'Authorization': 'Bearer ' + token})
        require(status == 200, 'Vercel API read failed')
        return load_json(data)

    def cli(self, *args, mutation=False):
        env = {k: os.environ[k] for k in ('PATH', 'HOME', 'CI', 'VERCEL_TOKEN', 'VERCEL_ORG_ID',
                'VERCEL_PROJECT_ID', 'LANG', 'TMPDIR') if k in os.environ}
        if args[0] in ('--version', 'build'):
            env.pop('VERCEL_TOKEN', None)
        env['VERCEL_TELEMETRY_DISABLED'] = '1'
        env['ECONOVARIA_SOURCE_SHA'] = self.request['source']
        try:
            p = subprocess.run(['vercel', *args], cwd=self.folder, capture_output=True, env=env, timeout=1200)
        except (OSError, subprocess.SubprocessError):
            p = None
        require(p is not None and p.returncode == 0, 'Vercel ' + args[0] +
                (' outcome unknown; inspect provider before another write' if mutation else ' failed'))
        return p.stdout

    def provider_project(self):
        project = self.api('v9/projects/' + self.project)
        require(project.get('id') == self.project and project.get('accountId') == self.team,
                'Vercel project/team ownership mismatch')
        return project

    def current(self):
        self.provider_project()
        result = self.api('v9/projects/' + self.project + '/domains')
        require(not (result.get('pagination') or {}).get('next'), 'incomplete Vercel project domain inventory')
        domains = [d for d in result['domains'] if d.get('gitBranch') is None and d.get('customEnvironmentId') is None]
        require({d['name'] for d in domains} == self.aliases and
                all(d.get('projectId') == self.project and d.get('verified') is True for d in domains),
                'approved production domain inventory changed')
        deployments = set()
        for alias in sorted(self.aliases):
            row = self.api('v4/aliases/' + alias)
            require(row.get('alias') == alias and row.get('projectId') == self.project, 'alias project mismatch')
            deployments.add(exact(row.get('deploymentId'), ID, 'alias deployment ID'))
        require(len(deployments) == 1, 'aliases disagree; inspect publisher state')
        return deployments.pop()

    def build_source(self):
        archive = self.work / 'release.tar'
        with archive.open('rb') as source:
            require(hashlib.file_digest(source, 'sha256').hexdigest() == self.request['packageId'],
                    'Vercel build archive differs from checked package')
            source.seek(0)
            with tarfile.open(fileobj=source, mode='r:') as tar:
                manifest = load_json(tar.extractfile('manifest.json').read())
                require(manifest == load_json((self.work / 'manifest.json').read_bytes())
                        and manifest['source'] == self.request['source'], 'Vercel source manifest mismatch')
                self.folder.mkdir(mode=0o700)
                for member in tar:
                    if member.name == 'manifest.json':
                        continue
                    parts = Path(member.name).parts
                    require(len(parts) >= 2 and parts[0] == 'source' and member.isfile() and
                            not any(p in {'.git', '.vercel', '..'} for p in parts), 'unexpected build source entry')
                    dest = self.folder.joinpath(*parts[1:])
                    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                    with dest.open('xb') as out, tar.extractfile(member) as src:
                        shutil.copyfileobj(src, out)
                    dest.chmod(member.mode & 0o755)
        config = self.folder / 'vercel.json'
        settings = load_json(config.read_bytes())
        require(settings.get('framework') is None and settings.get('outputDirectory') == 'dist'
                and settings.get('buildCommand') == 'node scripts/build-vercel-runtime-config.mjs',
                'unexpected reviewed frontend build command or output')
        provider = self.provider_project()
        for key in ('rootDirectory', 'framework', 'buildCommand', 'outputDirectory', 'installCommand'):
            require(provider.get(key) in (None, settings.get(key)), 'unreviewed provider build setting')
        # Both teams use the Vercel production tier on DIFFERENT projects. Materialize
        # only the signed target aliases; staging must never inherit production domains.
        settings['alias'] = sorted(self.aliases)
        config.write_bytes(canonical(settings))
        link = self.folder / '.vercel'
        link.mkdir(mode=0o700)
        extracted = {'orgId': self.team, 'projectId': self.project, 'projectName': provider.get('name'),
                     'settings': {k: provider.get(k) for k in ('createdAt', 'framework', 'nodeVersion', 'rootDirectory',
                                  'buildCommand', 'outputDirectory', 'installCommand')}}
        (link / 'project.json').write_bytes(canonical(extracted))
        self.metadata = {'econSource': self.request['source'], 'econPackage': self.request['packageId'],
                         'econFrontend': exact(manifest['frontend_sha256'], '[a-f0-9]{64}', 'frontend digest'),
                         'econTarget': self.target,
                         'econConfig': hashlib.sha256(canonical([settings, extracted, self.public_build_env,
                                                                 self.builder])).hexdigest()}

    def isolated_build(self):
        # The pinned image supplies Node 22.23.1, Vercel 58.1.0 and the repository's
        # frozen dependencies/builders. It has only the package mount and fresh /tmp.
        # Project-wide provider environment settings never enter the build workspace.
        args = ['docker', 'run', '--rm', '--pull=never', '--network=none', '--read-only', '--cap-drop=ALL',
                '--security-opt=no-new-privileges', '--pids-limit=512', '--user', f'{os.getuid()}:{os.getgid()}',
                '--tmpfs', '/tmp:rw,nosuid,nodev', '--mount', f'type=bind,source={self.folder},target=/src',
                '--workdir', '/src', '--env', 'HOME=/tmp/econ-build-home', '--env', 'CI=1', '--env', 'VERCEL_TELEMETRY_DISABLED=1',
                '--env', 'NPM_CONFIG_OFFLINE=true', '--entrypoint', '/bin/sh']
        for key, value in self.public_build_env.items():
            args.extend(['--env', key + '=' + value])
        args.extend([self.builder, '-ec', 'mkdir -p "$HOME" && cp -R /opt/econovaria/cache/. "$HOME"/ && '
                     'test "$(node --version)" = v22.23.1 && '
                     'test "$(vercel --version)" = 58.1.0 && exec vercel build --prod'])
        try:
            proc = subprocess.run(args, cwd=self.folder, capture_output=True, env={'PATH': os.defpath + ':/usr/local/bin'},
                                  timeout=1200)
        except (OSError, subprocess.SubprocessError):
            proc = None
        require(proc is not None and proc.returncode == 0, 'approved offline frontend builder unavailable or failed')

    def deployment_checks(self, did):
        result = self.api('v1/deployments/' + did + '/checks')
        rows = result.get('checks')
        require(isinstance(rows, list) and not (result.get('pagination') or {}).get('next'),
                'cannot enumerate provider deployment checks')
        names = [r.get('name') for r in rows]
        require(len(names) == len(set(names)) and set(names) == set(self.required_checks)
                and all(r.get('status') == 'completed' and r.get('conclusion') == 'succeeded' for r in rows),
                'missing, unconfigured, pending or unsuccessful provider check')

    def inspect(self, ref, *, staged):
        row = self.api('v13/deployments/' + quote(ref, safe=''))
        did = exact(row.get('id'), ID, 'deployment ID')
        host = exact(row.get('url'), HOST, 'immutable deployment hostname')
        require(host.endswith('.vercel.app') and host not in self.aliases and (ref == host or ref == did),
                'deployment reference resolves to another ID or mutable alias')
        require(row.get('projectId') == self.project and row.get('ownerId') == self.team
                and row.get('target') == 'production' and row.get('readyState') == 'READY',
                'deployment team/project, configuration tier or ready state mismatch')
        require(all(row.get('meta', {}).get(k) == v for k, v in self.metadata.items()), 'deployment provenance mismatch')
        require((row.get('checksState'), row.get('checksConclusion')) in
                ((None, None), ('completed', 'succeeded')),
                'provider deployment checks pending or failed')
        self.deployment_checks(did)
        if staged:
            require(isinstance(row.get('alias'), list) and not self.aliases.intersection(row['alias']),
                    'deployment already serves a protected target alias')
        return did, host

    def prepare(self):
        require(self.prepared is None, 'deployment already prepared in this release')
        require(self.request['deployment'] == 'build',
                'existing deployment requires authenticated prior build evidence; use reviewed build request')
        self.builder = exact(os.environ.get('VERCEL_RELEASE_BUILDER_IMAGE'), BUILDER, 'approved build image digest')
        key = exact(os.environ.get('VERCEL_RELEASE_PUBLISHABLE_KEY'), r'sb_publishable_[a-zA-Z0-9_-]{8,240}',
                    'target public frontend key')
        self.public_build_env = {'ECONOVARIA_ENVIRONMENT': self.target, 'ECONOVARIA_PROJECT_REF': PROJECTS[self.target],
                                 'ECONOVARIA_SUPABASE_URL': 'https://' + PROJECTS[self.target] + '.supabase.co',
                                 'ECONOVARIA_SUPABASE_PUBLISHABLE_KEY': key, 'ECONOVARIA_SOURCE_SHA': self.request['source']}
        self.required_checks = load_json(os.environ.get('VERCEL_RELEASE_REQUIRED_CHECKS') or 'null')
        require(isinstance(self.required_checks, list) and len(self.required_checks) <= 100 and
                all(isinstance(name, str) and len(name.strip()) > 0 for name in self.required_checks)
                and len(self.required_checks) == len(set(self.required_checks)), 'missing project deployment check policy')
        self.previous = self.current()
        self.build_source()
        require(self.cli('--version').decode().strip() in (CLI_VERSION, 'Vercel CLI ' + CLI_VERSION), 'wrong Vercel CLI version')
        self.isolated_build()
        output = self.folder / '.vercel/output'
        runtime = (output / 'static/runtime-config.env.js').read_bytes()
        prefix = b'window.__ECONOVARIA_RUNTIME_CONFIG__ = '
        require(runtime.startswith(prefix) and runtime.rstrip().endswith(b';'), 'missing built runtime configuration')
        config = load_json(runtime.rstrip()[len(prefix):-1])
        require(config.get('environment') == self.target and config.get('projectRef') == PROJECTS[self.target]
                and config.get('supabaseUrl') == 'https://' + PROJECTS[self.target] + '.supabase.co'
                and config.get('apiTransport') == 'same-origin-bff'
                and config.get('supabasePublishableKey') == self.public_build_env['ECONOVARIA_SUPABASE_PUBLISHABLE_KEY'],
                'prebuilt frontend uses wrong backend')
        self.metadata['econRuntime'] = hashlib.sha256(runtime).hexdigest()
        self.metadata['econOutput'] = output_digest(output)
        meta = [arg for k, v in sorted(self.metadata.items()) for arg in ('--meta', k + '=' + v)]
        if (self.folder / '.vercel/.env.production.local').exists():
            raise Held('unexpected project-wide environment file in build workspace')
        stdout = self.cli('deploy', '--prebuilt', '--prod', '--skip-domain', '--yes', '--env',
                          'ECONOVARIA_SOURCE_SHA=' + self.request['source'], *meta, mutation=True)
        match = re.fullmatch(r'https://([a-z0-9-]+\.vercel\.app)/?', stdout.decode().strip())
        require(match, 'staged upload outcome unknown; inspect provider before another build')
        self.prepared, _ = self.inspect(match[1], staged=True)
        require(self.current() == self.previous, 'staged upload moved aliases; inspect publisher state')
        return self.prepared

    def probe(self, host, path, protected):
        headers = {'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'}
        if protected and os.environ.get('VERCEL_AUTOMATION_BYPASS_SECRET'):
            headers['x-vercel-protection-bypass'] = os.environ['VERCEL_AUTOMATION_BYPASS_SECRET']
        return read('https://' + host + path, headers)

    def smoke(self, dpl_id, *, public=False):
        require(dpl_id == self.prepared and dpl_id is not None, 'deployment has no build evidence in this release')
        if not public:
            self.qualified = None
        _, immutable = self.inspect(dpl_id, staged=not public)
        if public:
            require(self.current() == dpl_id, 'promoted aliases disagree with tested deployment')
        host = self.host if public else immutable
        status, raw = self.probe(host, '/api/health', not public)
        health = load_json(raw)
        require(status == 200 and health.get('ok') is True and health.get('status') == 'ready'
                and health.get('environment') == self.target and health.get('projectRef') == PROJECTS[self.target]
                and health.get('sourceCommit') == self.request['source'], 'runtime health identity mismatch')
        status, runtime = self.probe(host, '/runtime-config.env.js', not public)
        require(status == 200 and hashlib.sha256(runtime).hexdigest() == self.metadata['econRuntime'],
                'served runtime configuration does not match prebuilt artifact')
        for feature in self.request['features']:
            status, body = self.probe(host, feature['path'], not public)
            require(status == feature['status'] == 200 and hashlib.sha256(body).hexdigest() == feature['bodySha256'],
                    'reviewed frontend route or digest failed')
        logs = self.cli('logs', dpl_id, '--level', 'error', '--limit', '50', '--json')
        require(logs.strip() in (b'', b'[]'), 'frontend error logs require review')
        if public:
            logs = self.cli('logs', '--environment', 'production', '--since', '5m', '--level', 'error',
                            '--limit', '50', '--json')
            require(logs.strip() in (b'', b'[]'), 'target environment error logs require review')
        else:
            self.qualified = dpl_id

    def promote(self, dpl_id, previous_dpl_id):
        require(not self.attempted and dpl_id is not None and dpl_id == self.prepared == self.qualified,
                'missing exact successful frontend smoke or already attempted promotion')
        require(previous_dpl_id == self.previous and dpl_id != previous_dpl_id, 'invalid promotion baseline')
        self.inspect(dpl_id, staged=True)
        require(self.current() == previous_dpl_id, 'competing publisher changed target aliases')
        self.attempted = True
        self.cli('promote', dpl_id, '--yes', mutation=True)
        require(self.current() == dpl_id, 'promotion outcome unknown; inspect aliases before action')

    def evidence(self):
        require(self.prepared and self.metadata.get('econOutput'), 'no prepared frontend evidence')
        return {'deployment': self.prepared, 'priorDeployment': self.previous, 'team': self.team,
                'project': self.project, 'host': self.host, 'aliases': sorted(self.aliases),
                'metadata': self.metadata.copy(), 'builder': self.builder, 'requiredChecks': self.required_checks.copy()}
