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
