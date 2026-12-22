import json
import os
from pathlib import Path
import subprocess
import unittest
from compile import build, caller, files, gate_step, GROUPS, Loader, S, W, ROOT, STORE
from routes import matches, normalize_diff, plan, select
from check_rollout import RULESET, missing
import yaml


class Routing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog, cls.workers = build()

    def test_reproducible_and_complete(self):
        for path, generated in files().items():
            self.assertEqual(path.read_text(), generated, str(path))
        policy = json.loads((ROOT/'config/release/workflow-dispositions.json').read_text())['workflows']
        workflows = {str(p.relative_to(ROOT)) for p in W.iterdir() if p.suffix in ('.yml', '.yaml')}
        self.assertEqual(workflows, {row['path'] for row in policy if not row['removed']})
        self.assertEqual(len(workflows), 14)
        historical = {Path(row['path']).stem for row in policy
                      if row.get('retirementClass') == 'validation-consolidation'}
        self.assertEqual(historical - set(self.catalog), {'sync-exchange-calendar-config-v1'})
        self.assertTrue(all(p.suffix == '.yml' for p in S.iterdir() if p.is_file()))
        self.assertTrue(all(any(record['jobs'].values()) for record in self.catalog.values()))
        self.assertEqual(set(self.catalog) - historical, {'task9-disposable-mixed-qualification'})
        self.assertEqual(len(self.catalog), 104)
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

    def test_dependabot_monitors_each_generated_action_at_its_exact_revision(self):
        config = yaml.load((ROOT/'.github/dependabot.yml').read_text(), Loader=Loader)
        update, = [entry for entry in config['updates'] if entry['package-ecosystem'] == 'github-actions']
        self.assertEqual(update['directory'], '/')
        self.assertEqual(update['schedule']['interval'], 'weekly')
        excluded = {ROOT/path for path in update['exclude-paths']}
        self.assertEqual(excluded, {path for path in files() if path.parent == W})

        def actions(paths):
            refs = set()
            for path in paths:
                jobs = yaml.load(path.read_text(), Loader=Loader)['jobs']
                for job in jobs.values():
                    for step in job.get('steps', []):
                        if 'uses' in step:
                            self.assertRegex(step['uses'], r'^[a-zA-Z0-9_./-]+@[0-9a-f]{40}$')
                            refs.add(step['uses'])
            return refs

        monitored = actions({p for p in W.iterdir() if p.suffix in ('.yml', '.yaml')} - excluded)
        generated = actions(excluded)
        self.assertTrue(generated)
        self.assertFalse(generated - monitored, 'Update the reviewed compiler pins and suite sources together')

    def test_main_ruleset_and_producers(self):
        settings = json.loads(RULESET.read_text())
        self.assertEqual(settings['conditions'], {'ref_name':{'include':['refs/heads/main'],'exclude':[]}})
        self.assertEqual([r['type'] for r in settings['rules']], ['required_status_checks'])
        rules = settings['rules'][0]['parameters']['required_status_checks']
        self.assertEqual(len(rules),4)
        self.assertEqual({r['integration_id'] for r in rules}, {15368})
        producers = []
        for name in ('release-pipeline-ci','domain-validation','browser-validation','supply-chain-security'):
            doc = yaml.load((W/f'{name}.yml').read_text(), Loader=Loader)
            for event in ('pull_request','push'):
                options = doc['on'][event] or {}
                self.assertFalse({'paths','paths-ignore','branches-ignore'} & options.keys())
                self.assertIn('main',options.get('branches',['main']))
            producers.extend(job['name'] for job in doc['jobs'].values()
                             if job.get('name','').endswith(' gate') and job.get('if') == 'always()')
        self.assertCountEqual(producers, [r['context'] for r in rules])
        valid = [{'app':{'id':15368}, 'head_sha':'a'*40,'name':n,'status':'completed','conclusion':'success'}
                 for n in producers]
        self.assertEqual(missing(valid, 'a'*40, rules),[])
        for patch in [{'app':{'id':1}}, {'head_sha':'b'*40}, {'status':'in_progress'},
                      {'conclusion':'skipped'}, {'conclusion':'failure'}, {'conclusion':'cancelled'}]:
            self.assertEqual(missing([{**valid[0],**patch}]+valid[1:], 'a'*40, rules),[producers[0]])
        for rows in (valid[1:],valid+[valid[0]]):
            self.assertEqual(missing(rows, 'a'*40, rules),[producers[0]])

    def test_globs_and_order(self):
        self.assertTrue(matches(['a/b/c.ts'], ['a/**/*.ts']))
        self.assertTrue(matches(['a/c.ts'], ['a/**/*.ts']))
        self.assertFalse(matches(['a/b/c.ts'], ['a/*.ts']))
        self.assertFalse(matches(['docs/x'], ['**', '!docs/**']))
        self.assertTrue(matches(['docs/a'], ['**', '!docs/**', 'docs/a']))
        self.assertFalse(matches(['readmeXmd'], ['readme.md']))

    def test_admin_share_and_connected_journey_owners(self):
        shared = {'admin/dist/admin-overview-boot.js', 'admin/game-session-mount-lifecycle.js',
                  'admin/game-session-controls.js'}
        for path in shared | {'scripts/player-multiplayer-browser-acceptance-core.mjs'}:
            result = plan(self.catalog, 'browser', 'pull_request', {'action':'synchronize'}, 'main', {path})
            self.assertIn('player-multiplayer-load-e2e__connected-player-runtime', result['connected'], path)
            if path in shared:
                self.assertIn('admin-game-session-controls__verify', result['browser'], path)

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

    def test_task9_only_runs_the_frozen_mixed_workload_on_its_own_pr(self):
        suite = 'task9-disposable-mixed-qualification'
        key = suite + '__qualify'
        self.assertEqual(self.catalog[suite]['jobs'], {'database': [key]})
        self.assertEqual(set(self.catalog[suite]['events']), {'pull_request'})
        repo = {'full_name': 'kohnerbouchard-star/Student-Profile'}
        head = {'ref': 'test/task9-disposable-mixed-qualification-20261210', 'repo': repo}
        pr = {'number': 1131, 'head': head}
        driver = 'scripts/task9-native-mixed-load.py'

        def scheduled(change=driver, request=pr, branch='main', event='pull_request'):
            payload = {'action': 'synchronize', 'repository': repo, 'pull_request': request}
            return key in plan(self.catalog, 'domain', event, payload, branch, {change})['database']

        self.assertTrue(scheduled())
        self.assertTrue(scheduled('scripts/ci/task9_reset.py'))
        self.assertTrue(scheduled('config/ci/suites/' + suite + '.yml'))
        self.assertFalse(scheduled('README.md'))
        self.assertFalse(scheduled(branch='other'))
        self.assertFalse(scheduled(event='push'))
        self.assertFalse(scheduled(request={**pr, 'number': 1132}))
        self.assertFalse(scheduled(request={**pr, 'head': {**head, 'ref': 'another-branch'}}))
        self.assertFalse(scheduled(request={**pr, 'head': {**head, 'repo': {'full_name': 'fork/repo'}}}))
        job = self.workers['database'][key]
        self.assertEqual(job['permissions'], {'contents': 'read'})
        self.assertIn(head['ref'], job['if'])
        self.assertIn('github.event.pull_request.number == 1131', job['if'])
        self.assertIn('github.event.pull_request.head.repo.full_name == github.repository', job['if'])
        checkout, *_, workload, upload = job['steps']
        self.assertEqual(checkout['with'], {'ref': '${{ github.event.pull_request.head.sha }}',
                                            'fetch-depth': 0, 'persist-credentials': False})
        self.assertEqual(workload['env']['EXPECTED_HARNESS_SHA'], checkout['with']['ref'])
        for part in (driver, '--driver-head "$EXPECTED_HARNESS_SHA"', '--read-clients 8 --seconds 20', 'pipefail'):
            self.assertIn(part, workload['run'])
        self.assertEqual(upload['if'], 'always()')
        self.assertEqual(upload['with']['if-no-files-found'], 'error')

    def test_no_duplicate_browser_or_replay_and_preserve_isolation(self):
        for event in ('opened', 'synchronize', 'reopened'):
            payload = {'action':event}
            domain = plan(self.catalog, 'domain','pull_request',payload,'main',None)
            browser = plan(self.catalog, 'browser','pull_request',payload,'main',None)
            self.assertFalse(domain['browser'] or domain['connected'] or browser['source'] or browser['database'])
            self.assertEqual(domain['database'].count('store_replay'),1)
            self.assertEqual(browser['browser'].count('player_chromium'),1)
            self.assertIn('business-player-store-cutover-v2__verify-player-terminal-and-chromium',browser['browser'])
            self.assertIn('roster-connected-e2e__paired-roster', browser['connected'])
            self.assertIn('loan-review-transition-qualification__loan-review',domain['database'])
            self.assertIn('campaign-served-worker__disposable-worker',domain['database'])
            self.assertFalse(any('materialize-inventory' in key for keys in domain.values() for key in keys))
        for suite in STORE:
            self.assertIn('player_chromium',self.catalog[suite]['jobs']['browser'])
        steps = str(self.workers['browser']['player_chromium']['steps'])
        for command in ('manual-pr-context','verify-player-cross-cutting-authority','npm run browser',
                        'npm run verify'):
            self.assertIn(command,steps)
        replay = str(self.workers['database']['store_replay']['steps'])
        self.assertEqual(replay.count('supabase db reset --workdir backend --local'),2)
        self.assertIn('player-contract-public-key-resolution-migration',replay)
        self.assertIn('redact-econovaria-ci-log',replay)

    def test_shared_player_runs_each_retained_surface_once_before_chromium(self):
        job = self.workers['browser']['player_chromium']
        steps = job['steps']
        verify, = [s for s in steps if s.get('id') == 'player-terminal-verify']
        self.assertEqual(verify['working-directory'], 'player-terminal')
        self.assertEqual(verify['shell'], 'bash')
        self.assertFalse({'if', 'continue-on-error', 'env'} & verify.keys())
        self.assertEqual(verify['run'].splitlines(), [
            'set -o pipefail',
            'npm run verify 2>&1 | tee "$RUNNER_TEMP/player-terminal-verify.log"'])
        self.assertLess(steps.index(verify), next(i for i, s in enumerate(steps)
                                                 if s.get('name') == 'Install Chromium'))

        # Follow the actual fail-fast package scripts. A script in the
        # manifest alone is insufficient if verify no longer invokes it.
        scripts = json.loads((ROOT/'player-terminal/package.json').read_text())['scripts']
        chain = scripts['verify'].split(' && ')
        commands = []
        for step in chain:
            self.assertRegex(step, r'^npm run [a-z0-9:-]+$')
            commands.extend(scripts[step.removeprefix('npm run ')].split(' && '))
        runs = '\n'.join(step.get('run', '') for step in steps)
        self.assertEqual(runs.count('npm run verify'), 1)
        for name, command in {
            'check': 'node tools/check-source.mjs',
            'adapter': 'node tests/student-profile-adapter.mjs',
            'capability-manifest-current': 'node --experimental-strip-types tests/current-capability-manifest.mjs',
            'runtime-integration': 'node tests/student-profile-runtime-integration.mjs',
            'loans-lifecycle': 'node tests/business-banking-surface.mjs',
        }.items():
            with self.subTest(script=name):
                self.assertEqual(chain.count('npm run ' + name), 1)
                self.assertEqual(scripts[name].split(' && ')[0], command)
                self.assertEqual(commands.count(command), 1)
                self.assertNotIn('npm run ' + name, runs)
                self.assertNotIn(command, runs)

    def test_review_state_does_not_repeat_the_regression_run(self):
        historical = {k for k,v in self.catalog.items() if 'types' in v['events'].get('pull_request', {})}
        self.assertEqual(historical, {'canonical-fx-authority-v1', 'fx-temporal-cutover-qualification'})
        for family in ('domain', 'browser'):
            doc = caller(family,self.catalog,self.workers)
            self.assertEqual(set(doc['on']['pull_request']['types']), {'opened','synchronize','reopened'})

    def test_store_security_checks_run_even_on_shared_root_test_events(self):
        scripts = [s['run'] for job in self.workers['source'].values() for s in job['steps']
                   if s.get('name') == 'Run Repository Quality and Supply Chain Security']
        self.assertEqual(len(scripts), 2)
        for script in scripts:
            for event, base, ref, tests in [('push','','main',False),('pull_request','main','pr',False),
                                            ('pull_request','feature','pr',True),('workflow_dispatch','','main',True)]:
                env = dict(os.environ,GITHUB_EVENT_NAME=event,GITHUB_BASE_REF=base,GITHUB_REF_NAME=ref)
                run = subprocess.run(['bash','-e','-c', 'npm() { echo "$*"; }\ntee() { cat; }\n' + script],
                                     env=env,capture_output=True,text=True,check=True)
                self.assertEqual(run.stdout.splitlines(), ['test']*tests + ['run security:verify'])

    def test_removed_writers_and_recovery_stub_have_no_inputs_or_execution(self):
        self.assertNotIn('sync-exchange-calendar-config-v1', self.catalog)
        for suite, jobs in [('business-workforce-payroll-v2', {'authority-contract', 'backend-typecheck'}),
                            ('staging-account-recovery', {'contracts'})]:
            doc = yaml.load((S/(suite + '.yml')).read_text(), Loader=Loader)
            self.assertEqual(set(doc['jobs']), jobs)
            self.assertEqual(set(self.catalog[suite]['jobs']['source']), {suite + '__' + j for j in jobs})
        self.assertEqual(set(self.catalog['staging-account-recovery']['events']), {'pull_request'})
        self.assertIn('workflow_dispatch', self.catalog['business-workforce-payroll-v2']['events'])

    def test_group_gate_requires_exact_results_even_if_a_whole_caller_is_missing(self):
        for family in ('domain', 'browser'):
            gate = caller(family, self.catalog, self.workers)['jobs']['result']
            step, = gate['steps']
            names = set(gate['needs']) - {'scope'}
            selected = 'source' if family == 'domain' else 'connected'
            outputs = {name: ('["job"]' if name == selected else '[]') for name in names}
            valid = {name: {'result': 'success' if name == selected else 'skipped'} for name in names}
            valid['scope'] = {'result': 'success', 'outputs': outputs}
            for results, ok in [(valid, True), ({k:v for k,v in valid.items() if k != selected}, False),
                                ({**valid, 'extra': {'result':'success'}}, False),
                                ({**valid, selected:{'result':'skipped'}}, False),
                                ({**valid, 'scope': {'result':'failure', 'outputs':outputs}}, False)]:
                env = dict(os.environ, RESULTS=json.dumps(results))
                proc = subprocess.run(['bash','-e','-c',step['run']],env=env,capture_output=True)
                self.assertEqual(proc.returncode == 0, ok, results)

    def test_do_not_grant_status_write_to_execution(self):
        jobs = caller('domain',self.catalog,self.workers)['jobs']
        self.assertEqual(jobs['marketplace']['permissions'],{'contents':'read'})
        self.assertEqual(jobs['marketplace_status']['permissions'],{'statuses':'write'})
        self.assertNotIn('checkout',str(jobs['marketplace_status']))
        self.assertIn('needs.marketplace.result',str(jobs['marketplace_status']))

    def test_gate_cannot_turn_missing_skipped_cancelled_or_extra_jobs_green(self):
        for expected, actual, ok in [(['a'],{'a':'success','b':'skipped'},True), (['a'],{},False), (['a','a'],{'a':'success'},False),
                                    (['a'],{'a':'skipped'},False), (['a'],{'a':'cancelled'},False),
                                    (['a'],{'a':'failure'},False), (['a'],{'a':'success','b':'success'},False)]:
            env = dict(os.environ, EXPECTED=json.dumps(expected),
                       RESULTS=json.dumps({n:{'result':r} for n,r in actual.items()}))
            proc = subprocess.run(['bash','-e','-c',gate_step()['run']],env=env,capture_output=True)
            self.assertEqual(proc.returncode == 0,ok)


if __name__ == '__main__':
    unittest.main()
