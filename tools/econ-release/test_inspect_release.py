import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import inspect_release as incident
from deploy_admission import Held, PROJECTS, digest
from deploy_vercel import PROD_HOST, PROD_PROJECT, PROD_TEAM


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.work = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.r = {'source':'a'*40, 'base':'c'*40, 'packageId':'b'*64, 'target':'production'}
        self.run = {'id':42, 'run_attempt':1, 'repository':{'full_name':incident.REPO},
                    'head_repository':{'full_name':incident.REPO}, 'path':incident.PROD,
                    'head_branch':'main', 'head_sha':self.r['source'], 'event':'workflow_dispatch',
                    'status':'completed', 'conclusion':'failure'}
        self.rows = [dict(phase='preparing_frontend',request=digest(self.r),packageId=self.r['packageId'],
                          previousDeployment='dpl_Previous1234',edgeInventoryDigest='e'*64,
                          vercelProjectId=PROD_PROJECT,vercelTeamId=PROD_TEAM,vercelReleaseHost=PROD_HOST,
                          vercelReleaseAliases=[PROD_HOST,'econovaria.com'])]
        self.rows.append(dict(self.rows[0],phase='frontend_prepared',deployment='dpl_Prepared5678'))

    def history(self):
        def gh(path):
            # Any invocation needing a current branch, fence or environment approval fails the test.
            self.assertEqual(path,'actions/runs/42/attempts/1')
            return self.run
        def download(run, name, member, dest, size):
            self.assertEqual((run,name,member),('42','econovaria-production-journal-42-1','release-journal.jsonl'))
            dest.write_text('\n'.join(json.dumps(x) for x in self.rows))
        with patch.object(incident,'gh',gh),patch.object(incident,'download_member',download):
            return incident.historical_journal(self.r,'42',self.work)

    def test_failed_original_run_inspectable_after_tip_moved(self):
        self.assertEqual(self.history(),(self.r['source'],self.rows))

    def test_different_request_or_provider_workflow_or_project_rejected(self):
        self.rows[1]['request']='0'*64
        with self.assertRaises(Held):
            self.history()
        self.rows[1]['request']=digest(self.r)
        self.run['event']='pull_request'
        with self.assertRaises(Held):
            self.history()
        self.run.update(event='workflow_dispatch',head_repository={'full_name':'other/fork'})
        with self.assertRaises(Held):
            self.history()

    def test_missing_original_journal_cannot_claim_historical_observation(self):
        self.rows=[]
        with self.assertRaises(Held):
            self.history()

    def db(self,state,receipt,actual, fresh=False):
        cur=Mock()
        cur.fetchone.return_value=(receipt,) if receipt else None
        with patch.object(incident.writer,'verify_identity') as identity,patch.object(incident.writer,'one',return_value=True), \
             patch.object(incident.writer,'observed',return_value=(state,actual)), \
             patch.object(incident.writer,'read_authority',return_value=(1,'p'*64,'COMPATIBLE',fresh)):
            outcome=incident.database_state(cur,self.r,{'migrations':[]})
        self.assertEqual(identity.call_args.args[2],'inspect')
        self.assertEqual(cur.execute.call_args_list[0].args[0],'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        return outcome

    def test_expired_permit_with_no_attempt_remains_inspectable(self):
        observed=self.db('READY',None,'p'*64)
        self.assertFalse(observed['admissionCurrentlyValid'])
        self.assertEqual(observed['state'],'NO_ATTEMPT_RECORDED_LEDGER_UNCHANGED')

    def test_closed_attempt_survives_later_ledger_advance(self):
        self.assertEqual(self.db('COMMITTED','d'*64,'d'*64)['state'],'COMMIT_RECEIPT_CURRENT_LEDGER_MATCHES')
        self.assertEqual(self.db('DRIFT','d'*64,'e'*64)['state'],'COMMIT_RECEIPT_LEDGER_HAS_CHANGED')
        self.assertEqual(self.db('DRIFT',None,'e'*64)['state'],'LEDGER_CHANGED_WITHOUT_COMMIT_RECEIPT')
        self.assertEqual(self.db('NOT_COMMITTED',None,'p'*64)['state'],'ATTEMPT_OPEN_LEDGER_UNCHANGED')

    def test_aliases_distinguish_previous_prepared_later(self):
        klass=Mock()
        with patch.object(incident,'Frontend',return_value=klass):
            for current,expected in [('dpl_Previous1234','PRIOR_ALIASES'),('dpl_Prepared5678','PREPARED_ALIASES'),
                                     ('dpl_Another9999','OTHER_DEPLOYMENT')]:
                klass.current.return_value=current
                self.assertEqual(incident.frontend_state(self.r,self.rows,self.work)['state'],expected)

    def test_missing_one_surface_reports_others_using_distinct_read_identities(self):
        ids={'ECON_PRODUCTION_INSPECTOR_PASSWORD':'local-synthetic-reader',
             'ECON_PRODUCTION_VERCEL_INSPECTOR_TOKEN':'local-synthetic-alias-reader',
             'ECON_PRODUCTION_EDGE_INSPECTOR_TOKEN':'local-synthetic-edge-reader'}
        def db(*args):
            self.assertEqual(dict(os.environ), {'ECON_PRODUCTION_INSPECTOR_PASSWORD': ids['ECON_PRODUCTION_INSPECTOR_PASSWORD']})
            raise RuntimeError('do not echo provider detail')
        def edge(project,token):
            self.assertEqual(project,PROJECTS['production'])
            self.assertEqual(token,ids['ECON_PRODUCTION_EDGE_INSPECTOR_TOKEN'])
            return [{'slug':'synthetic','version':2,'verify_jwt':True,'ezbr_sha256':'f'*64}]
        def frontend(*args):
            self.assertEqual(os.environ['VERCEL_TOKEN'],ids['ECON_PRODUCTION_VERCEL_INSPECTOR_TOKEN'])
            self.assertNotIn('ECON_PRODUCTION_INSPECTOR_PASSWORD',os.environ)
            return {'state':'PRIOR_ALIASES'}
        with patch.dict(os.environ,{},clear=True),patch.object(incident,'observe_database',db), \
             patch.object(incident,'read_inventory',edge),patch.object(incident,'frontend_state',frontend):
            result=incident.inspect(self.r,{},self.rows,self.work,{},ids)
        self.assertEqual(result['database'],{'state':'UNKNOWN_INSPECT_REQUIRED'})
        self.assertEqual(result['edge']['functions']['synthetic']['version'],2)
        self.assertEqual(result['frontend']['state'],'PRIOR_ALIASES')


if __name__=='__main__':
    unittest.main()
