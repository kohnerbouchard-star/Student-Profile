"""Exercise the provider boundary without any network, credentials or deployments."""
import hashlib
import io
import json
import os
from types import SimpleNamespace
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import Request

from deploy_admission import Held, PROJECTS, canonical
from deploy_vercel import Frontend, NoRedirect, PROD_HOST, PROD_PROJECT, PROD_TEAM

OLD, NEW = 'dpl_Previous1234', 'dpl_Prepared1234'
IMMUTABLE = 'econovaria-fake-unique.vercel.app'
SOURCE = 'a' * 40


class Provider:
    def __init__(self, case, target='production'):
        self.work = Path(case.enterContext(tempfile.TemporaryDirectory()))
        production = target == 'production'
        self.host = PROD_HOST if production else 'stage-release.example.org'
        self.aliases = [PROD_HOST, 'econovaria.com'] if production else [self.host]
        self.project = PROD_PROJECT if production else 'prj_DisposableStage'
        case.enterContext(patch.dict(os.environ, {'VERCEL_ORG_ID': PROD_TEAM, 'VERCEL_PROJECT_ID': self.project,
            'VERCEL_RELEASE_HOST': self.host, 'VERCEL_RELEASE_ALIASES': json.dumps(self.aliases),
            'VERCEL_RELEASE_PUBLISHABLE_KEY': 'sb_publishable_syntheticfixture', 'VERCEL_RELEASE_REQUIRED_CHECKS': '[]',
            'VERCEL_RELEASE_BUILDER_IMAGE': 'ghcr.io/example/frontend@sha256:'+'a'*64}, clear=True))
        self.target, self.current = target, OLD
        self.calls, self.probes = [], []
        self.row_changes, self.project_changes, self.alias_changes = {}, {}, {}
        self.log, self.body = b'', b'synthetic page'
        manifest = {'source': SOURCE, 'frontend_sha256': 'b' * 64}
        (self.work / 'manifest.json').write_bytes(canonical(manifest))
        archive = self.work / 'release.tar'
        with tarfile.open(archive, 'w') as out:
            for path, data in [('manifest.json', canonical(manifest)), ('source/vercel.json', canonical({
                'alias': [PROD_HOST, 'econovaria.com'], 'framework': None, 'outputDirectory':'dist',
                'buildCommand':'node scripts/build-vercel-runtime-config.mjs'})), ('source/index.html', self.body)]:
                member = tarfile.TarInfo(path)
                member.size, member.mode = len(data), 0o644
                out.addfile(member, io.BytesIO(data))
        request = {'target': target, 'source': SOURCE, 'packageId': hashlib.sha256(archive.read_bytes()).hexdigest(),
                   'deployment': 'build', 'features': [{'path': '/', 'status': 200,
                   'bodySha256': hashlib.sha256(self.body).hexdigest()}]}
        self.app = Frontend(target, request, self.work, self.work)
        self.app.api, self.app.cli, self.app.probe = self.api, self.cli, self.probe
        self.app.isolated_build = lambda: self.cli('build','--prod')
        self.metadata, self.health_changes, self.checks = {}, {}, []
        self.deploys_early = self.lost = self.public_wrong = False
        self.build_environment = self.target

    def api(self, endpoint):
        if endpoint.endswith('/checks'):
            return {'checks': self.checks}
        if endpoint.endswith('/domains'):
            return {'domains': [{'name': x, 'projectId': self.project, 'verified': True} for x in self.aliases]}
        if endpoint.startswith('v9/projects/'):
            return {'id': self.project, 'accountId': PROD_TEAM, **self.project_changes}
        if endpoint.startswith('v4/aliases/'):
            alias = endpoint.rsplit('/', 1)[1]
            return {'alias': alias, 'projectId': self.project, 'deploymentId': self.current, **self.alias_changes.get(alias, {})}
        if endpoint.startswith('v13/deployments/'):
            return {'id': NEW, 'url': IMMUTABLE, 'projectId': self.project, 'ownerId': PROD_TEAM, 'target': 'production',
                    'readyState': 'READY', 'alias': self.aliases if self.current == NEW else [],
                    'meta': self.metadata, **self.row_changes}
        raise AssertionError(endpoint)

    def cli(self, *args, mutation=False):
        self.calls.append((args, mutation))
        if args[0] == '--version':
            return b'58.1.0'
        if args[0] == 'pull':
            return b''
        if args[0] == 'build':
            output = self.app.folder / '.vercel/output'
            (output/'static').mkdir(parents=True)
            (output/'config.json').write_bytes(b'{"version":3}')
            self.runtime = b'window.__ECONOVARIA_RUNTIME_CONFIG__ = ' + canonical({
                'environment': self.build_environment, 'projectRef': PROJECTS[self.target],
                'supabaseUrl': 'https://' + PROJECTS[self.target] + '.supabase.co', 'apiTransport': 'same-origin-bff','supabasePublishableKey':'sb_publishable_syntheticfixture'}) + b';\n'
            (output/'static/runtime-config.env.js').write_bytes(self.runtime)
        if args[0] == 'deploy':
            self.metadata = dict(args[i+1].split('=', 1) for i,x in enumerate(args) if x=='--meta')
            if self.deploys_early:
                self.current = NEW
            return ('https://' + IMMUTABLE + '\n').encode()
        if args[0] == 'logs':
            return self.log
        if args[0] == 'promote':
            if args[1] != NEW:
                raise AssertionError('promotion must address the tested deployment ID')
            self.current = NEW
            if self.lost:
                raise Held('disconnect')
        return b''

    def probe(self, host, path, protected):
        self.probes.append((host,path,protected))
        if path == '/api/health':
            data = {'ok': True, 'status': 'ready', 'sourceCommit': SOURCE, 'environment': self.target,
                    'projectRef': PROJECTS[self.target], **self.health_changes}
            return 200, canonical(data)
        if path == '/runtime-config.env.js':
            return 200, self.runtime
        return 200, b'wrong' if self.public_wrong and host == self.host else self.body


class Tests(unittest.TestCase):
    def flow(self, target):
        p = Provider(self, target)
        self.assertEqual(p.app.current(), OLD)
        deployed = p.app.prepare()
        p.app.smoke(deployed)
        p.app.promote(deployed, OLD)
        p.app.smoke(deployed, public=True)
        self.assertNotIn('pull', [args[0] for args,_ in p.calls])
        self.assertIn((('build', '--prod'), False), p.calls)
        writes = [args for args, write in p.calls if write]
        self.assertEqual([x[0] for x in writes], ['deploy', 'promote'])
        self.assertEqual(writes[0][1:5], ('--prebuilt','--prod','--skip-domain','--yes'))
        self.assertEqual(writes[1], ('promote', NEW, '--yes'))
        self.assertEqual(sorted(json.loads((p.app.folder/'vercel.json').read_text())['alias']), sorted(p.aliases))
        self.assertEqual(p.app.evidence()['metadata']['econOutput'], p.metadata['econOutput'])
        self.assertIn((IMMUTABLE, '/api/health', True), p.probes)
        self.assertIn((p.host, '/', False), p.probes)
        self.assertIn((('logs', '--environment', 'production', '--since', '5m', '--level', 'error',
                        '--limit', '50', '--json'), False), p.calls)

    def test_production_end_to_end(self):
        self.flow('production')

    def test_staging_project_projects_own_alias_and_runtime(self):
        self.flow('staging')

    def test_explicit_id_without_authenticated_build_is_held_before_mutation(self):
        p = Provider(self)
        p.app.request['deployment'] = NEW
        with self.assertRaises(Held):
            p.app.prepare()
        self.assertEqual(p.calls, [])

    def test_package_digest_rechecked_even_after_admission(self):
        p = Provider(self)
        with (p.work/'release.tar').open('ab') as out:
            out.write(b'different')
        with self.assertRaises(Held):
            p.app.prepare()
        self.assertFalse(p.calls)

    def test_wrong_prebuilt_application_target_aborts_before_upload(self):
        p = Provider(self)
        p.build_environment = 'staging'
        with self.assertRaises(Held):
            p.app.prepare()
        self.assertFalse(any(write for _,write in p.calls))

    def test_wrong_team_alias_inventory_and_split_aliases_hold(self):
        p = Provider(self)
        p.project_changes['accountId'] = 'team_Wrong'
        with self.assertRaises(Held):
            p.app.current()
        p.project_changes.clear()
        p.alias_changes[PROD_HOST] = {'deploymentId': NEW}
        with self.assertRaises(Held):
            p.app.current()
        p.alias_changes.clear()
        p.aliases.append('unexpected.example.org')
        with self.assertRaises(Held):
            p.app.current()

    def test_promotion_requires_positive_smoke_and_exact_id(self):
        p = Provider(self)
        p.app.prepare()
        with self.assertRaises(Held):
            p.app.promote(NEW, OLD)
        p.app.smoke(NEW)
        with self.assertRaises(Held):
            p.app.promote('dpl_Other0000', OLD)
        self.assertNotIn('promote', [a[0] for a,_ in p.calls])

    def test_preview_foreign_owner_unready_or_changed_metadata_never_promoted(self):
        for changes in [{'target':'preview'}, {'ownerId':'team_Other'}, {'projectId':'prj_Other'},
                        {'readyState':'BUILDING'}, {'meta':{}}, {'alias':[PROD_HOST]},
                        {'checksState':'running'}, {'checksState':'completed','checksConclusion':'skipped'}]:
            with self.subTest(changes=changes):
                p = Provider(self)
                p.row_changes.update(changes)
                with self.assertRaises(Held):
                    p.app.prepare()
                self.assertNotIn('promote', [a[0] for a,_ in p.calls])

    def test_build_cannot_move_aliases(self):
        p = Provider(self)
        p.deploys_early = True
        with self.assertRaises(Held):
            p.app.prepare()

    def test_backend_identity_feature_bytes_logs_and_recheck_failure(self):
        for failure in ('source', 'feature', 'logs','runtime'):
            with self.subTest(failure=failure):
                p = Provider(self)
                p.app.prepare()
                p.app.smoke(NEW)
                if failure == 'source':
                    p.health_changes['sourceCommit'] = 'c'*40
                if failure == 'feature':
                    p.body += b'changed'
                if failure == 'logs':
                    p.log = b'{"level":"error"}'
                if failure == 'runtime':
                    p.runtime += b'changed'
                with self.assertRaises(Held):
                    p.app.smoke(NEW)
                with self.assertRaises(Held):
                    p.app.promote(NEW, OLD)

    def test_racing_publisher_blocks_promote_and_lost_response_never_reposts(self):
        p = Provider(self)
        p.app.prepare()
        p.app.smoke(NEW)
        p.current = 'dpl_Another123'
        with self.assertRaises(Held):
            p.app.promote(NEW,OLD)
        p.current, p.lost = OLD, True
        with self.assertRaises(Held):
            p.app.promote(NEW,OLD)
        self.assertEqual(p.app.current(),NEW)
        with self.assertRaises(Held):
            p.app.promote(NEW,OLD)
        self.assertEqual([a[0] for a,_ in p.calls].count('promote'),1)

    def test_public_smoke_is_independent(self):
        p = Provider(self)
        p.app.prepare()
        p.app.smoke(NEW)
        p.app.promote(NEW,OLD)
        p.public_wrong = True
        with self.assertRaises(Held):
            p.app.smoke(NEW, public=True)

    def test_only_protected_public_build_inputs_reach_isolated_source(self):
        p = Provider(self)
        p.project_changes['env'] = [{'key':'UNRELATED_RUNTIME_SECRET','value':'private-project-sentinel'}]
        p.app.prepare()
        with patch.dict(os.environ,{'UNRELATED_RUNTIME_SECRET':'private-synthetic-sentinel','VERCEL_TOKEN':'private-provider-token'}), \
             patch('deploy_vercel.subprocess.run',return_value=SimpleNamespace(returncode=0)) as run:
            Frontend.isolated_build(p.app)
        args = run.call_args.args[0]
        self.assertIn('--network=none',args)
        self.assertIn('--pull=never',args)
        self.assertIn('--read-only',args)
        self.assertIn('ECONOVARIA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_syntheticfixture',args)
        self.assertNotIn('private-synthetic-sentinel',str(run.call_args))
        self.assertNotIn('private-provider-token',str(run.call_args))
        self.assertEqual(set(run.call_args.kwargs['env']),{'PATH'})
        self.assertFalse(list((p.app.folder/'.vercel').glob('.env*')))
        links=json.loads((p.app.folder/'.vercel/project.json').read_text())
        self.assertNotIn('env',links['settings'])
        for path in p.app.folder.rglob('*'):
            if path.is_file():
                self.assertNotIn(b'private-project-sentinel',path.read_bytes())

    def test_explicit_provider_checks_must_all_be_present_and_successful(self):
        for checks in ([], [{'name':'gate','status':'running'}], [{'name':'gate','status':'completed','conclusion':'skipped'}]):
            p=Provider(self)
            os.environ['VERCEL_RELEASE_REQUIRED_CHECKS']='["gate"]'
            p.checks=checks
            with self.assertRaises(Held):
                p.app.prepare()
        p=Provider(self)
        os.environ['VERCEL_RELEASE_REQUIRED_CHECKS']='["gate"]'
        p.checks=[{'name':'gate','status':'completed','conclusion':'succeeded'}]
        self.assertEqual(p.app.prepare(),NEW)

    def test_rejects_redirects_before_forwarding_access(self):
        self.assertIsNone(NoRedirect().redirect_request(Request('https://example.org'), None, 302,
                                                        'Found', {}, 'https://other.example.org'))


if __name__ == '__main__':
    unittest.main()
