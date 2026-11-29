// A read-only observer. It never manufactures a native run approval from a repo policy.
const repository='kohnerbouchard-star/Student-Profile';
const workflow='.github/workflows/econovaria-staging-suffix-apply.yml';
const stage='eecvbssdvarfcykcfrny';
const baseline='abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const api='https://api.github.com/repos/'+repository;
export const readOnlyStageQuery=`BEGIN READ ONLY;
SELECT current_setting('transaction_read_only')='on' AS read_only,
 (SELECT count(*) FROM supabase_migrations.schema_migrations) AS ledger_rows,
 (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version>'20260921044500') AS suffix_rows,
 (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY m.version COLLATE "C")::text,'UTF8')),'hex')
  FROM supabase_migrations.schema_migrations m WHERE m.version<='20260921044500') AS predecessor,
 (SELECT count(*) FROM public.player_sessions WHERE revoked_at IS NULL AND expires_at>statement_timestamp()) AS players,
 (SELECT count(*) FROM private.game_data_purge_control WHERE singleton AND (arm_id IS NOT NULL OR armed_until>statement_timestamp())) AS cleanup_arms,
 (SELECT count(*) FROM staging_app_auth_guard.control WHERE deployment IS NOT NULL AND held_at IS NOT NULL) AS reset_hold,
 to_regnamespace('staging_campaign') IS NOT NULL AS campaign_hold,
 to_regprocedure('staging_writer_admission.require_drained(uuid)') IS NOT NULL AS writer_admission,
 to_regprocedure('staging_writer_hold.require_apply_hold(uuid)') IS NOT NULL AS writer_hold;
COMMIT;`;

export function classifyReadiness({db,ref,registered,defaultBranchFile,environment}) {
  const ownerReview=environment?.name==='staging' && environment.protection_rules?.some(x=>
    x.type==='required_reviewers' && x.reviewers?.some(y=>y.type==='User'&&y.reviewer?.id===287640607));
  const precondition=db?.read_only===true && db.ledger_rows===468 && db.suffix_rows===0 &&
    db.predecessor===baseline && db.players===0 && db.cleanup_arms===0;
  const dispatchable=ref?.name==='main' && /^[0-9a-f]{40}$/.test(ref.commit?.sha??'') &&
    registered?.path===workflow && registered.state==='active' && defaultBranchFile?.path===workflow;
  const holdsInstalled=db?.campaign_hold===true && db?.writer_admission===true &&
    db?.writer_hold===true && db?.reset_hold===1;
  return {precondition,ownerReview,dispatchable,holdsInstalled,
    blockers:[...(!precondition?['staging-baseline-unverified']:[]),
      ...(!ownerReview?['staging-review-policy-unverified']:[]),
      ...(!dispatchable?['protected-workflow-not-dispatchable']:[]),
      ...(!holdsInstalled?['writer-controls-not-installed']:[]),
      'native-operation-approval-and-provider-settlement-not-observed'],
    applyAuthorized:false}; // This observer never releases the writer.
}
export async function observeHostedReadiness(readStage, http=fetch) {
  async function get(path){
    const response=await http(api+'/'+path, {
      method:'GET',redirect:'error',
      headers:{'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
      signal:AbortSignal.timeout(8000),
    });
    if (response.status===404) return null;
    if (!response.ok) throw Error('GITHUB_READ_FAILED_'+response.status);
    return response.json();
  }
  const [db,ref,registered,environment]=await Promise.all([
    readStage(stage,readOnlyStageQuery), get('branches/main'),
    get('actions/workflows/econovaria-staging-suffix-apply.yml'),get('environments/staging'),
  ]);
  const defaultBranchFile=ref?.name==='main'&&/^[0-9a-f]{40}$/.test(ref.commit?.sha??'')
    ? await get('contents/'+workflow+'?ref='+ref.commit.sha) : null;
  return classifyReadiness({db,ref,registered,defaultBranchFile,environment});
}
