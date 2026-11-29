export async function completeOrReadReceipt({client,attemptId,userId,validate}) {
  const args={p_id:attemptId,p_user:userId};
  const ask=async name=>{
    try{
      const response=await client.rpc(name,args);
      const data=Array.isArray(response?.data)?response.data[0]:response?.data;
      return !response?.error&&validate(data)?data:null;
    }catch{return null}
  };
  return await ask('complete_staff_reset_boundary_v1') ??
    await ask('observe_staff_reset_commit_v1');
}
export function cleanupDecision({attempt,evidence}) {
  // These facts come from an independent service. This pure planner is not a verifier or an executor.
  if(!attempt?.id||!attempt?.storageGeneration||!attempt?.immutablePrefix||
     !Array.isArray(attempt?.objectKeys)||!attempt.objectKeys.length||
     new Set(attempt.objectKeys).size!==attempt.objectKeys.length||
     attempt.objectKeys.some(key=>typeof key!=='string'||!key.startsWith(attempt.immutablePrefix)))return 'manual-review';
  if(evidence?.attemptId!==attempt.id||evidence.storageGeneration!==attempt.storageGeneration||
     evidence.prefix!==attempt.immutablePrefix||!evidence.sealedNoReuse||
     !evidence.completeProviderReadback||!evidence.terminalEffectCoverage||
     !Array.isArray(evidence.absentKeys))return 'manual-review';
  const verified=new Set(evidence.absentKeys);
  return attempt.objectKeys.every(key=>verified.has(key))?'record-only-review':'manual-review';
}
