import json
import os
from pathlib import Path
import subprocess
import unittest
from compile import build, caller, files, gate_step, GROUPS, Loader, S, W, ROOT, STORE
from routes import matches, normalize_diff, plan, select
import yaml


class Routing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog, cls.workers = build()

    def test_reproducible_and_complete(self):
        for path, generated in files().items():
            self.assertEqual(path.read_text(), generated, str(path))
        self.assertEqual(len(list(W.glob('*.yml'))), 14)
        self.assertEqual(len(self.catalog), 103)
        self.assertEqual(len(self.workers['marketplace']), 1)
        for group, jobs in self.workers.items():
            routed = {j for suite in self.catalog.values() for j in suite['jobs'].get(group, [])}
            self.assertEqual(routed, set(jobs))
            for name, job in jobs.items():
                self.assertNotIn('environment',job)
                self.assertNotIn('write', job.get('permissions',{}).values())
                self.assertIn(name, job['if'])
                if 'needs' in job:
                    self.assertIn(job['needs'], jobs)
        for group in GROUPS:
            doc = yaml.load((W/f'{group}-checks.yml').read_text(), Loader=Loader)
            self.assertEqual(list(doc['on']), ['workflow_call'])
            self.assertEqual(set(doc['jobs']['verify_selection']['needs']), set(self.workers[group]))

    def test_globs_and_order(self):
        self.assertTrue(matches(['a/b/c.ts'], ['a/**/*.ts']))
        self.assertTrue(matches(['a/c.ts'], ['a/**/*.ts']))
        self.assertFalse(matches(['a/b/c.ts'], ['a/*.ts']))
        self.assertFalse(matches(['docs/x'], ['**', '!docs/**']))
        self.assertTrue(matches(['docs/a'], ['**', '!docs/**', 'docs/a']))
        self.assertFalse(matches(['readmeXmd'], ['readme.md']))

    def test_rename_and_deletion(self):
        diff = b'R100\0.github/workflows/foo.yml\0config/ci/suites/foo.yml\0D\0old\0R091\0a\0b\0M\0config/ci/suites/bar.yml\0'
        self.assertEqual(normalize_diff(diff), {'old','a','b','config/ci/suites/bar.yml','.github/workflows/bar.yml'})

    def test_manual_and_disallowed_operations(self):
        for name, entry in self.catalog.items():
            if 'workflow_dispatch' not in entry['events']:
                continue
            payload = {'inputs':{'suite':name,'pr_number':'1','expected_head_sha':'a'*40}}
            self.assertEqual(select(self.catalog, 'workflow_dispatch', payload, 'main', None), {name})
            self.assertTrue(any(plan(self.catalog, 'domain', 'workflow_dispatch', payload,'main',None).values()))
        for name in ['banking-fx-clearing-v1','banking-fx-clearing-v1.yml','staging-account-recovery','deploy-staging','../bad']:
            with self.assertRaises(ValueError):
                select(self.catalog, 'workflow_dispatch', {'inputs':{'suite':name}}, 'main', None)

    def test_no_duplicate_browser_or_replay_and_preserve_isolation(self):
        for event in ('opened', 'synchronize', 'ready_for_review', 'converted_to_draft'):
            payload = {'action':event}
            domain = plan(self.catalog, 'domain','pull_request',payload,'main',None)
            browser = plan(self.catalog, 'browser','pull_request',payload,'main',None)
            self.assertFalse(domain['browser'] or domain['connected'] or browser['source'] or browser['database'])
            self.assertEqual(domain['database'].count('store_replay'),1)
            self.assertEqual(browser['browser'].count('player_chromium'),1)
            self.assertIn('business-player-store-cutover-v2__verify-player-terminal-and-chromium',browser['browser'])
            self.assertIn('roster-connected-e2e__paired-roster', browser['connected'])
            self.assertIn('loan-review-transition-qualification__loan-review',domain['database'])
            self.assertFalse(any('materialize-inventory' in key for keys in domain.values() for key in keys))
        for suite in STORE:
            self.assertIn('player_chromium',self.catalog[suite]['jobs']['browser'])
        steps = str(self.workers['browser']['player_chromium']['steps'])
        for command in ('manual-pr-context','verify-player-cross-cutting-authority','npm run browser',
                        'npm run runtime-integration','business-banking-surface','npm run verify'):
            self.assertIn(command,steps)
        replay = str(self.workers['database']['store_replay']['steps'])
        self.assertEqual(replay.count('supabase db reset --workdir backend --local'),2)
        self.assertIn('player-contract-public-key-resolution-migration',replay)
        self.assertIn('redact-econovaria-ci-log',replay)

    def test_do_not_grant_status_write_to_execution(self):
        jobs = caller('domain',self.catalog,self.workers)['jobs']
        self.assertEqual(jobs['marketplace']['permissions'],{'contents':'read'})
        self.assertEqual(jobs['marketplace_status']['permissions'],{'statuses':'write'})
        self.assertNotIn('checkout',str(jobs['marketplace_status']))
        self.assertIn('needs.marketplace.result',str(jobs['marketplace_status']))

    def test_gate_cannot_turn_missing_skipped_cancelled_or_extra_jobs_green(self):
        for expected, actual, ok in [(['a'],{'a':'success','b':'skipped'},True), (['a'],{},False),
                                    (['a'],{'a':'skipped'},False), (['a'],{'a':'cancelled'},False),
                                    (['a'],{'a':'failure'},False), (['a'],{'a':'success','b':'success'},False)]:
            env = dict(os.environ, EXPECTED=json.dumps(expected),
                       RESULTS=json.dumps({n:{'result':r} for n,r in actual.items()}))
            proc = subprocess.run(['bash','-e','-c',gate_step()['run']],env=env,capture_output=True)
            self.assertEqual(proc.returncode == 0,ok)


if __name__ == '__main__':
    unittest.main()
