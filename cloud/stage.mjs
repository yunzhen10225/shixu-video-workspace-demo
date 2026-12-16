export async function runStage(payload,env,request=fetch){
 const result=await request('https://shixu-demo-live.vercel.app/api/demo/run-stage',{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify(payload),signal:AbortSignal.timeout(160000),redirect:'manual'
 });
 let data={};
 try{data=await result.json()}catch{}
 if(!result.ok||!data.structured){
   const reason=({429:'公开版文字模型额度或频率受限',503:'公开版模型暂时不可用',502:'未取得完整的模型输出'})[result.status]||'没有取得可用的调研或脚本';
   throw Object.assign(Error('stage'),{reason,receipt:data.usageReceipt});
 }
 if(payload.work.module==='needs'){
   if(!payload.work.strategy.sources&&!data.structured.grounded_sources?.length)
     throw Object.assign(Error('evidence'),{reason:'未获得可核实的网页资料',receipt:data.usageReceipt});
 }
 return data;
}
