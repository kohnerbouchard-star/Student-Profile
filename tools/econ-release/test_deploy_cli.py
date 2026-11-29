"""Synthetic GitHub transport; command, zip, Git, package rederivation and signatures are real."""
import base64
import contextlib
import hashlib
import io
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch
import deploy
import deploy_vercel
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

import test_cutover
import test_worker_impact
from deploy_admission import CARRIER, REPO, STAGE_FILE, VERIFY
from test_deploy import REQ, Harness, OLD, EDGE
from deploy_backend import projected_inventory
from deploy_admission import digest, STAGE


class StagingPlanCli(unittest.TestCase):
    def test_exact_carrier_to_checked_package_and_owner_fence(self):
        graph = test_worker_impact.WorkerImpactTests()
        self.addCleanup(graph.doCleanups)
        graph.setUp()
        owner = test_cutover.CutoverTest()
        self.addCleanup(owner.doCleanups)
        owner.setUp()
        src = Path(__file__).parent
        tools = graph.repo/'tools/econ-release'
        tools.mkdir(parents=True)
        for name in ('package.py','worker_impact.py','worker_graph.mjs','deploy.py','deploy_admission.py',
                     'deploy_backend.py','writer_held_batch.json','cutover.py','recovery.py','cutover_parity.py'):
            shutil.copyfile(src/name, tools/name)
        graph.write('vercel.json','{"git":{"deploymentEnabled":false}}')
        source = graph.commit()
        scratch = Path(graph.temp.name)
        tar = scratch/'release.tar'
        args = ['python3', '-B', str(tools/'package.py'), 'build', '--repo', str(graph.repo),
                '--source', source, '--base', graph.base, '--output', str(tar)]
        package = subprocess.check_output(args, text=True).strip()
        r = dict(REQ, source=source, base=graph.base, packageId=package)
        graph.write(STAGE_FILE, json.dumps(r))
        head = graph.commit()
        fake = scratch/'bin'
        fake.mkdir()
        with zipfile.ZipFile(fake/'artifact.zip','w') as z:
            z.write(tar, 'release.tar')
        prefix = 'repos/' + REPO + '/'
        runs = 'actions/runs/' + r['verifyRun']
        name = 'econovaria-release-' + source
        responses = {
            prefix + 'git/ref/heads/' + CARRIER: {'object': {'sha': head}},
            prefix + 'branches/release%2Fcandidate': {'protected': True},
            prefix + runs: dict(repository={'full_name': REPO}, head_repository={'full_name':REPO}, path=VERIFY,
                                head_sha=source, head_branch='release/candidate', event='push', run_attempt=1,
                                status='completed', conclusion='success'),
            prefix + runs + '/attempts/1/jobs?per_page=100': {'jobs': [{'name':'Econovaria required result','conclusion':'success'}]},
            prefix + runs + '/artifacts?per_page=100&name=' + name: {'total_count':1, 'artifacts':[
                dict(name=name, expired=False, id=30, workflow_run={'id':int(r['verifyRun'])})]}
        }
        (fake/'responses').write_text(json.dumps(responses))
        gh = fake/'gh'
        gh.write_text("""#!/usr/bin/env python3
import json,sys
from pathlib import Path
root=Path(__file__).parent
args=sys.argv[1:]
if args[:2] == ['attestation','verify']:
    expected=json.loads((root/'expected').read_text())
    assert args[3:] == expected and Path(args[2]).name == 'release.tar'
elif args == ['api','repos/kohnerbouchard-star/Student-Profile/actions/artifacts/30/zip']:
    sys.stdout.buffer.write((root/'artifact.zip').read_bytes())
elif args == ['api','repos/kohnerbouchard-star/Student-Profile/actions/artifacts/31/zip']:
    sys.stdout.buffer.write((root/'stage.zip').read_bytes())
elif len(args) == 2 and args[0] == 'api':
    print(json.dumps(json.loads((root/'responses').read_text())[args[1]]))
else:
    sys.exit(2)
""")
        gh.chmod(0o700)
        (fake/'expected').write_text(json.dumps(['--repo', REPO, '--signer-workflow', REPO+'/'+VERIFY, '--signer-digest',
                            source, '--source-ref','refs/heads/release/candidate','--source-digest',source,
                            '--deny-self-hosted-runners','--predicate-type','https://slsa.dev/provenance/v1']))
        owner.control, owner.package = head, package
        fence = owner.observation('staging')
        fence['previousRelease']['source'] = graph.base
        fence['previousRelease']['database'] = dict(sourceCount=1, ledgerSha256='1'*64, migrationMode='compatible')
        fence.update(githubRepositoryId=125, githubEnvironmentId=456, ownerReviewerIds=[5],
                     deploymentBranchRefs=['refs/heads/'+CARRIER], adminBypassAllowed=False)
        owner.sign(fence)
        event = scratch/'push.json'
        event.write_text(json.dumps(dict(before=source, after=head, forced=False, deleted=False, created=False)))
        b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
        env = dict(PATH=str(fake) + os.pathsep + os.environ['PATH'], HOME=str(scratch),
                   GITHUB_EVENT_PATH=str(event), GITHUB_REF_PROTECTED='true', GITHUB_SHA=head,
                   GITHUB_REF='refs/heads/'+CARRIER, GITHUB_EVENT_NAME='push', GITHUB_REPOSITORY=REPO,
                   GITHUB_REPOSITORY_ID='125', GITHUB_RUN_ID='7', GITHUB_RUN_ATTEMPT='1', RUNNER_TEMP=str(scratch),
                   FENCE_EXPORT=b64(owner.export), FENCE_SIGNATURE=b64(owner.signature),
                   FENCE_ALLOWED_SIGNERS=b64(owner.signers), FENCE_TRUST_DIGEST=owner.pin)
        def plan():
            return subprocess.run([sys.executable,'-B',str(tools/'deploy.py'),'plan','--target','staging'],
                                  cwd=graph.repo, env=env, capture_output=True, text=True)
        good = plan()
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertEqual(json.loads(good.stdout)['packageId'], package)
        env['GITHUB_REPOSITORY_ID'] = '999'
        self.assertNotEqual(plan().returncode, 0)
        env['GITHUB_REPOSITORY_ID'] = '125'
        fence['previousRelease']['database']['migrationMode'] = 'maintenance'
        owner.sign(fence)
        env.update(FENCE_EXPORT=b64(owner.export), FENCE_SIGNATURE=b64(owner.signature))
        exceptional = plan()
        self.assertNotEqual(exceptional.returncode, 0)
        self.assertTrue(json.loads(exceptional.stdout)['maintenance'])
        fence['previousRelease']['database']['migrationMode'] = 'compatible'
        owner.sign(fence)
        env.update(FENCE_EXPORT=b64(owner.export), FENCE_SIGNATURE=b64(owner.signature))
        env['FENCE_SIGNATURE'] = base64.b64encode(b'invalid synthetic signature').decode()
        self.assertNotEqual(plan().returncode, 0)
        env['FENCE_SIGNATURE'] = b64(owner.signature)
        responses[prefix+runs]['conclusion'] = 'cancelled'
        (fake/'responses').write_text(json.dumps(responses))
        self.assertNotEqual(plan().returncode, 0)


        responses[prefix+runs]['conclusion'] = 'success'
        self.execute_pair(graph, owner, fake, scratch, event, responses, env, r, head, prefix)

    def execute_pair(self, graph, owner, fake, scratch, event, responses, env, r, head, prefix):
        # The same orchestration entry point gets two independent disposable provider states.
        # Only network services, target database/functions, Vercel, and elapsed time are modeled.
        tool = fake/'docker'
        tool.write_text('#!/bin/sh\ntest "$1" = pull && test "$#" = 2\n')
        tool.chmod(0o700)
        snapshot_value = {'structuralSha256':'b'*64, 'authorizationSha256':'c'*64}
        clock = [0]
        timer = SimpleNamespace(monotonic=lambda: clock[0], sleep=lambda n:clock.__setitem__(0, clock[0]+n))
        receipts = {}
        for target, run_id in [('staging','7'), ('production','8')]:
            source, base = r['source'], r['base']
            carrier = head if target == 'staging' else source
            req = dict(r, target=target)
            if target == 'production':
                req['stagingRun'] = '7'
                event.write_text(json.dumps({'inputs': {'request':json.dumps(req)}}))
                env.update(GITHUB_REF='refs/heads/main', GITHUB_EVENT_NAME='workflow_dispatch')
                responses[prefix+'git/ref/heads/main'] = {'object':{'sha':source}}
                previous = dict(responses[prefix+'actions/runs/'+r['verifyRun']], id=7, path=STAGE, head_sha=head,
                                head_branch=CARRIER, updated_at=datetime.now(timezone.utc).isoformat())
                responses[prefix+'actions/runs/7'] = previous
                responses[prefix+'actions/workflows/econ-release-staging.yml/runs?branch=release%2Fstaging-request&event=push&per_page=1'] = {
                    'workflow_runs':[previous]}
                label = 'econovaria-staging-7'
                responses[prefix+'actions/runs/7/artifacts?per_page=100&name='+label] = {
                    'total_count':1, 'artifacts':[{'name':label,'id':31,'expired':False,'workflow_run':{'id':7}}]}
            responses[prefix+'actions/runs/'+run_id+'/approvals'] = [
                {'state':'approved', 'user':{'type':'User','id':5,'login':'synthetic-owner'},
                 'environments':[{'name':'econovaria-release-'+target, 'id':456 if target=='staging' else 457}]}]
            (fake/'responses').write_text(json.dumps(responses))
            owner.control = carrier
            f = owner.observation(target)
            f.update(githubRepositoryId=125, githubEnvironmentId=456 if target=='staging' else 457, ownerReviewerIds=[5],
                     deploymentBranchRefs=[env['GITHUB_REF']], adminBypassAllowed=False)
            key = 'sb_publishable_synthetic_public_fixture'
            f['vercelPublishableKeySha256'] = hashlib.sha256(key.encode()).hexdigest()
            f['previousRelease'] = dict(source=base, frontendDeployment=OLD,
                database=dict(sourceCount=1,ledgerSha256='1'*64,migrationMode='compatible'),
                edgeInventoryDigest=digest(projected_inventory(EDGE)))
            owner.sign(f)
            runner = scratch/('runner-'+target)
            runner.mkdir()
            env.update(GITHUB_SHA=carrier,GITHUB_RUN_ID=run_id,GITHUB_ACTOR='synthetic-operator',
                       RUNNER_TEMP=str(runner),FENCE_EXPORT=base64.b64encode(owner.export.read_bytes()).decode(),
                       FENCE_SIGNATURE=base64.b64encode(owner.signature.read_bytes()).decode(),
                       VERCEL_ORG_ID=f['vercelTeamId'],VERCEL_PROJECT_ID=f['vercelProjectId'],
                       VERCEL_RELEASE_PUBLISHABLE_KEY=key,VERCEL_RELEASE_HOST=f['vercelReleaseHost'],
                       VERCEL_RELEASE_ALIASES=json.dumps(f['vercelReleaseAliases']),
                       VERCEL_RELEASE_REQUIRED_CHECKS=json.dumps(f['vercelRequiredChecks']),
                       VERCEL_RELEASE_BUILDER_IMAGE=f['vercelBuilderImage'])
            deployment = 'dpl_synthetic' + target
            class LocalTarget(Harness):
                def writer(self, mode):
                    return dict(super().writer(mode), prior_source_count=1)
                def prepare(self):
                    self.call('prepare')
                    return deployment
                def smoke(self, dpl, public=False):
                    assert dpl == deployment
                    self.call('public' if public else 'smoke')
                def promote(self, dpl, old):
                    assert old == self.alias and dpl == deployment
                    self.call('promote')
                    self.alias = dpl
                def evidence(self):
                    return {'deployment':deployment,'packageId':r['packageId'],'target':target}
            provider = LocalTarget()
            with contextlib.chdir(graph.repo), patch.dict(os.environ, env, clear=True), patch.object(
                    sys,'argv',['deploy.py','execute','--target',target]), patch.object(
                    deploy,'Backend',return_value=provider), patch.object(deploy_vercel,'Frontend',return_value=provider), patch.object(
                    deploy,'snapshot',return_value=snapshot_value), patch.object(deploy,'time',timer), contextlib.redirect_stdout(io.StringIO()):
                reviews = responses[prefix+'actions/runs/'+run_id+'/approvals']
                reviews[0]['user']['id'] = 6
                (fake/'responses').write_text(json.dumps(responses))
                with self.assertRaisesRegex(deploy.Held, 'native owner'):
                    deploy.main()
                self.assertEqual(provider.calls, [])
                reviews[0]['user']['id'] = 5
                (fake/'responses').write_text(json.dumps(responses))
                deploy.main()
            self.assertEqual(provider.calls.count('apply'), 1)
            self.assertEqual(provider.calls.count('promote'), 1)
            receipt = json.loads((runner/'acceptance.json').read_text())
            self.assertEqual(receipt['approval']['reviewerLogin'], 'synthetic-owner')
            self.assertEqual(receipt['observation']['elapsedSeconds'], 1800)
            receipts[target] = receipt
            if target == 'staging':
                with zipfile.ZipFile(fake/'stage.zip','w') as z:
                    z.write(runner/'acceptance.json', 'acceptance.json')
        self.assertEqual(receipts['staging']['packageId'], receipts['production']['packageId'])
        self.assertNotEqual(receipts['staging']['deployment'], receipts['production']['deployment'])
