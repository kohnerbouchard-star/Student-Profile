"""All identities and responses here are disposable. No network or durable admission fixture."""
import copy
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import deploy
from deploy_admission import (PROJECTS, REPO, VERIFY, Held, checked_run, digest, load_json,
                              same_carrier_source, validate_request)
from deploy_backend import Backend, planned_workers, projected_inventory


REQ = dict(source='a' * 40, base='b' * 40, packageId='c' * 64, target='staging',
           verifyRun='12', deployment='build', rollbackOwner='example-reviewer', observationMinutes=30,
           features=[{'path': '/known-static', 'status': 200, 'bodySha256': 'd' * 64}])
OLD, NEW = 'dpl_previous0000', 'dpl_prepared0000'
EDGE = [{'slug': 'fixture', 'version': 2, 'verify_jwt': True, 'ezbr_sha256': 'e' * 64}]


class Harness:
    def __init__(self):
        self.calls = []
        self.database = 'READY'
        self.alias = OLD
        self.apply_result = 'COMMITTED'
        self.fail = ''
        self.ledger = '1' * 64
        self.fence = {'vercelTeamId': 'synthetic', 'vercelProjectId': 'synthetic', 'vercelReleaseHost': 'test.invalid',
                      'vercelReleaseAliases': ['test.invalid'], 'previousRelease': {'database': {'sourceCount':3,'ledgerSha256':self.ledger,
                      'migrationMode':'compatible'}, 'source': REQ['base'], 'frontendDeployment': OLD,
                                          'edgeInventoryDigest': digest(projected_inventory(EDGE))}}

    def call(self, op):
        self.calls.append(op)
        if self.fail == op:
            raise Held(op)

    def prepare(self):
        self.call('prepare')
        return NEW

    def current(self):
        self.call('current')
        return self.alias

    def inventory(self):
        self.call('inventory')
        return EDGE

    def writer(self, mode):
        self.call(mode)
        if mode == 'apply':
            self.database = 'COMMITTED'
            if self.apply_result != 'COMMITTED':
                return {'status': self.apply_result}
        return {'status': self.database, 'ledger_sha256': self.ledger, 'prior_source_count': 3, 'prior_ledger_sha256': self.ledger}

    def qualify_bundles(self, fence):
        self.call('qualify_bundles')

    def apply_functions(self):
        self.call('functions')

    def observe_functions(self, before, staged):
        self.call('observe')
        return {'fixture': 'e' * 64}, digest(projected_inventory(EDGE))

    def smoke(self, deployment, public=False):
        self.call('public' if public else 'smoke')
        assert deployment == NEW

    def promote(self, deployment, previous):
        self.call('promote')
        assert previous == self.alias and deployment == NEW
        self.alias = deployment

    def evidence(self):
        return {'deployment': NEW}

    def run(self, staged=None):
        def admission():
            self.call('fence')
            return copy.deepcopy(self.fence)
        def snapshot(_, prior=None):
            self.call('preflight_history' if prior is not None else 'schema')
            return {'structuralSha256': '2' * 64, 'authorizationSha256': '3' * 64}
        target = 'production' if staged else 'staging'
        record = lambda phase, **details: self.calls.append(phase)
        def observe(app, deployment, minutes, journal):
            now = [0]
            return deploy.observe_frontend(app, deployment, minutes, journal, clock=lambda: now[0],
                                           sleep=lambda delay: now.__setitem__(0, now[0]+delay))
        return deploy.release(dict(REQ, target=target), self, self, admission, snapshot, staged, record, observe)


class DeployTests(unittest.TestCase):
    def test_success_preserves_control_order_and_distinct_destinations(self):
        staging = Harness().run()
        h = Harness()
        production = h.run(staged=staging)
        self.assertEqual(production['project'], PROJECTS['production'])
        self.assertNotEqual(staging['project'], production['project'])
        relevant = [s for s in h.calls if s in {'prepare', 'apply', 'functions', 'observe', 'schema', 'smoke', 'promote', 'public'}]
        self.assertEqual(relevant[:8], ['prepare', 'apply', 'functions', 'observe', 'schema', 'smoke', 'promote', 'public'])
        self.assertEqual(production['observation'], {'elapsedSeconds':1800, 'successfulSamples':31})
        self.assertEqual(production['frontend'], {'deployment': NEW})
        self.assertEqual(production['ledger']['status'], 'COMMITTED')

    def test_source_inventory_and_alias_drift_stop_before_first_mutation(self):
        for field, value in [('source', '0'*40), ('edgeInventoryDigest', '0'*64), ('frontendDeployment', NEW)]:
            h = Harness()
            h.fence['previousRelease'][field] = value
            with self.subTest(field=field), self.assertRaises(Held):
                h.run()
            self.assertNotIn('prepare', h.calls)
            self.assertNotIn('apply', h.calls)

    def test_lost_database_response_is_inspected_once_never_retried(self):
        h = Harness()
        h.apply_result = 'UNKNOWN_INSPECT_REQUIRED'
        with self.assertRaises(Held):
            h.run()
        self.assertEqual(h.calls.count('apply'), 1)
        self.assertEqual(h.calls.count('inspect'), 2)
        self.assertNotIn('functions', h.calls)
        with self.assertRaises(Held):
            h.run()
        self.assertEqual(h.calls.count('apply'), 1)

    def test_failed_or_skipped_intermediate_steps_do_not_move_alias(self):
        for step in ('qualify_bundles', 'preflight_history', 'prepare', 'functions', 'observe', 'schema', 'smoke', 'promote'):
            h = Harness()
            h.fail = step
            with self.subTest(step=step), self.assertRaises(Held):
                h.run()
            self.assertEqual(h.alias, OLD)
        h = Harness()
        h.fail = 'public'
        with self.assertRaises(Held):
            h.run()
        self.assertEqual(h.alias, NEW)
        self.assertNotIn('public_smoke_passed', h.calls)

    def test_exceptional_and_concurrent_writer_states_block_frontend_preparation(self):
        for status in ('BUSY', 'DRIFT', 'NOT_COMMITTED', 'MAINTENANCE_REQUIRED_V20_AND_RECOVERY', 'COMMITTED'):
            h = Harness()
            h.database = status
            with self.subTest(status=status), self.assertRaises(Held):
                h.run()
            self.assertNotIn('prepare', h.calls)

    def test_cross_environment_schema_mismatch_blocks_promotion(self):
        stage = Harness().run()
        stage['schema']['authorizationSha256'] = 'f' * 64
        h = Harness()
        with self.assertRaises(Held):
            h.run(stage)
        self.assertNotIn('promote', h.calls)

    def test_separate_staging_can_keep_the_prior_production_git_publisher(self):
        from recovery import check_publisher_source
        enabled = {'main':False, 'release/candidate':False, 'release/staging-request':False, 'release/production':True}
        cfg = {'git':{'deploymentEnabled':enabled}}
        check_publisher_source(cfg, 'release/staging-request', 'staging')
        with self.assertRaises(ValueError):
            check_publisher_source(cfg, 'release/staging-request', 'production')
        for ref in ('main','release/candidate','release/staging-request'):
            with patch.dict(enabled, {ref:True}), self.assertRaises(ValueError):
                check_publisher_source(cfg, 'release/staging-request', 'staging')
        with patch.dict(enabled, {'release/*':True}), self.assertRaises(ValueError):
            check_publisher_source(cfg, 'release/staging-request', 'staging')

    def test_reviewed_request_exact_envelope(self):
        self.assertEqual(validate_request(REQ, 'staging'), REQ)
        for changes in ({'target': 'production'}, {'features': []}, {'deployment': 'preview-or-alias'},
                        {'packageId': 'a' * 40}, {'verifyRun': '-1'}, {'source': 'main'}, {'releaseNow': True}):
            with self.subTest(changes=changes), self.assertRaises(Held):
                validate_request(dict(REQ, **changes), 'staging')
        with self.assertRaises(Held):
            load_json('{"id":1,"id":2}')

    def test_run_identity_binds_workflow_event_source_attempt_and_repository(self):
        good = dict(repository={'full_name': REPO}, head_repository={'full_name': REPO},
                    path=VERIFY, head_sha=REQ['source'], head_branch='release/candidate', event='push',
                    status='completed', conclusion='success', run_attempt=1)
        validate = lambda row: checked_run(row, VERIFY, REQ['source'], ['release/candidate', 'main'], ['push'])
        validate(good)
        for key, wrong in [('path','other'), ('head_sha',REQ['base']), ('head_branch','fork'), ('event','pull_request'),
                           ('status','waiting'), ('conclusion','cancelled'), ('run_attempt',2),
                           ('head_repository',{'full_name': 'example/fork'})]:
            with self.subTest(key=key), self.assertRaises(Held):
                validate(dict(good, **{key:wrong}))

    def test_changed_worker_requires_matching_checked_source_graph_jwt_and_provider_bytes(self):
        manifest = {'workers':[{'slug':'fixture','classification':'canonical','change':'added','verify_jwt':True,
                                'source_sha256':'a'*64, 'graph_sha256':'b'*64}]}
        pinned = {'sourceSha256':'a'*64,'graphSha256':'b'*64,'bundleSha256':'e'*64,'verifyJwt':True}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            b = Backend('staging', REQ, root, root, manifest)
            for field in pinned:
                with self.subTest(field=field), self.assertRaises(Held):
                    b.qualify_bundles({'edgeBundles':{'fixture':dict(pinned, **{field:False if field=='verifyJwt' else 'wrong'})}})
            b.qualify_bundles({'edgeBundles':{'fixture':pinned}})
            b.slug_manifest.parent.mkdir(parents=True)
            b.slug_manifest.write_text(json.dumps({'canonicalFunctions':[{'slug':'fixture'}],'compatibilityFunctions':[]}))
            with patch('deploy_backend.run'), patch('deploy_backend.http', return_value=(401,b'')):
                for after in ([dict(EDGE[0],slug='unexpected')],[dict(EDGE[0],ezbr_sha256='f'*64)],[dict(EDGE[0],verify_jwt=False)]):
                    with patch.object(b,'inventory',return_value=after), self.assertRaises(Held):
                        b.observe_functions({}, None)
                with patch.object(b,'inventory',return_value=EDGE):
                    observed, _ = b.observe_functions({}, None)
                self.assertEqual(observed, {'fixture':'e'*64})

    def test_observation_stops_if_alias_changes_after_immediate_smoke(self):
        h = Harness()
        h.alias = NEW
        now = [0]
        def wait(seconds):
            now[0] += seconds
            h.alias = OLD
        with self.assertRaises(Held):
            deploy.observe_frontend(h, NEW, 3, lambda *a, **kw:None, clock=lambda:now[0], sleep=wait)
        self.assertEqual(now[0], 60)
        self.assertEqual(h.calls.count('public'), 1)

    def test_undeclared_retirement_or_unresolved_worker_never_deploys(self):
        for change, kind in [('removed','canonical'), ('dependency-review','canonical'), ('added','unclassified')]:
            with self.assertRaises(Held):
                planned_workers({'workers':[dict(slug='x', change=change, classification=kind, verify_jwt=True)]}, 'staging')
        rows = [dict(slug='x', change='changed', classification='canonical', verify_jwt=False),
                dict(slug='temp', change='changed', classification='staging-only', verify_jwt=True)]
        self.assertEqual(planned_workers({'workers':rows}, 'production'), rows[:1])

    def test_carrier_can_change_only_the_reviewed_request_not_runtime_inputs(self):
        with tempfile.TemporaryDirectory() as td:
            repo = Path(td)
            def git(*args):
                return subprocess.check_output(['git', '-C', td, '-c', 'user.name=Fixture',
                       '-c', 'user.email=fixture@example.invalid', *args], stderr=subprocess.DEVNULL).decode().strip()
            git('init','-q')
            (repo/'tls.crt').write_text('fixture-a')
            git('add','.'); git('commit','-qm','source')
            source = git('rev-parse','HEAD')
            req = repo/'.github/release-requests/staging.json'
            req.parent.mkdir(parents=True); req.write_text('{}')
            git('add','.'); git('commit','-qm','request')
            before = Path.cwd()
            try:
                os.chdir(td)
                same_carrier_source(source, git('rev-parse','HEAD'))
                (repo/'tls.crt').write_text('fixture-b')
                git('commit','-qam','alter runtime input')
                with self.assertRaises(Held):
                    same_carrier_source(source, git('rev-parse','HEAD'))
            finally:
                os.chdir(before)


if __name__ == '__main__':
    unittest.main()
