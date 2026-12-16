import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { makeLedger, balances } from './monthly-ledger.mjs';
import { usageSummary } from '../public/usage-summary.js';

export const monthNow=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Asia/Shanghai'}).format(new Date());
export const fail=(status,message)=>Object.assign(Error(message),{status});
const hash=s=>createHash('sha256').update(s).digest();
export function mapping(raw){
  if(!raw)return {};
  try{
    const o=JSON.parse(raw);
    if(!o||Array.isArray(o)||typeof o!=='object')throw Error();
    return o;
  }catch{throw fail(503,'团队账号配置有误，请联系管理员。')}
}
export function validMember(name){
  return typeof name==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(name)&&!['guest','admin'].includes(name)&&!Object.hasOwn(Object.prototype,name);
}
function identify(req,env){
  const auth=req.headers?.authorization;
  if(!auth)return 'guest';
  if(typeof auth==='string'&&/^Bearer [!-~]{24,256}$/.test(auth)){
    const signature=hash(auth.slice(7));
    const matches=value=>typeof value==='string'&&timingSafeEqual(signature,hash(value));
    const ids=Object.entries(mapping(env.SHIXU_MEMBER_TOKENS)).filter(([,token])=>matches(token)).map(([id])=>id);
    const admin=matches(env.SHIXU_ADMIN_TOKEN);
    if(ids.length+Number(admin)>1)throw fail(503,'工作区凭据重复，请联系管理员。');
    if(admin)return 'admin';
    if(validMember(ids[0]))return ids[0];
  }
  throw fail(401,'工作区访问凭据已失效，请重新连接。');
}
export function database(env){
  const url=env.SHIXU_REDIS_URL||env.KV_REST_API_URL||env.UPSTASH_REDIS_REST_URL;
  const token=env.SHIXU_REDIS_TOKEN||env.KV_REST_API_TOKEN||env.UPSTASH_REDIS_REST_TOKEN;
  const enabled=!!(env.SHIXU_REDIS_URL||env.SHIXU_REDIS_TOKEN||env.SHIXU_ADMIN_TOKEN||env.SHIXU_MEMBER_TOKENS);
  const ready=!!(url&&token&&/^[!-~]{24,256}$/.test(env.SHIXU_ADMIN_TOKEN||''));
  return {url,token,enabled,ready};
}
export function ledger(env=process.env){
  const {enabled,ready,url,token}=database(env);
  if(!enabled)return null;
  if(!ready)throw fail(503,'团队账本配置不完整，付费调用已暂停。');
  return makeLedger({url,token});
}
const modelName=s=>/^[a-z0-9][a-z0-9_./:-]{0,90}$/i.test(s||'')?s:'自定义模型';
export function catalog(env=process.env){
  const text=env.GEMINI_API_KEY?modelName(env.GEMINI_MODEL||'gemini-3.5-flash-lite'):
    env.LLM_API_KEY?modelName(env.LLM_MODEL||'deepseek-chat'):null;
  return {
    stage:{model:text,limit:20},score:{model:text,limit:12},
    frame:{model:env.GEMINI_API_KEY?modelName(env.GEMINI_IMAGE_MODEL||'gemini-2.5-flash-image'):null,limit:8},
    hypit:{model:'Seedance 2.5',local:true}
  };
}
export function memberNames(env){
  return [...new Set([...Object.keys(mapping(env.SHIXU_MEMBER_TOKENS)),...Object.values(mapping(env.SHIXU_FEISHU_MEMBERS))].filter(validMember))];
}
export function connect(req,env=process.env){
  const member=identify(req,env);
  const store=ledger(env);
  return {member,store};
}
export function view(doc,member,env,month){
  const role=member==='guest'?'guest':member==='admin'?'admin':'member';
  if(!doc)return {role};
  const totals=balances(doc);
  const rules=Object.fromEntries(Object.entries(doc.services).map(([k,v])=>[k,{enabled:v.enabled,points:v.points}]));
  if(role==='guest')return {role,rules};
  if(role==='admin')return {
    role,member,rules:doc.services,budgetFen:doc.budgetFen,balances:totals,
    members:memberNames(env).map(id=>({id,limit:doc.members[id]??null,used:totals.pointsUsed[id]||0})),
    entries:doc.entries,summary:usageSummary(doc.entries,{month})
  };
  const entries=doc.entries.filter(e=>e.member===member).map(({id,at,service,status,model,points,tokens,elapsedMs,feishu})=>({id,at,service,status,model,points,tokens,elapsedMs,feishu}));
  return {role,member,rules,entries,limit:doc.members[member]??null,used:totals.pointsUsed[member]||0,summary:usageSummary(entries,{month})};
}
export function respondError(res,error){
  const status=[400,401,403,404,409,429,503].includes(error?.status)?error.status:503;
  return res.status(status).json({error:status===error?.status?error.message:'模型服务暂不可用，请稍后查看用量记录。'});
}
function tokenCount(data){
  const n=data?.usage?.totalTokenCount??data?.usage?.total_tokens;
  return Number.isSafeInteger(n)&&n>=0?n:null;
}

// Only this module decides who is billed. No role, model price or balance comes from the request body.
export function metered(service,handler){
  return async function run(req,res){
    if(req.method!=='POST')return handler(req,res);
    try{
      const {store,member}=connect(req);
      if(store&&member==='guest'&&process.env.SHIXU_GUEST_MODE!=='demo')
        throw fail(403,'此服务仅对团队成员开放，请在「模型与用量」连接工作区。');
      return await invoke({store,member,service,handler,req,res});
    }catch(e){return respondError(res,e)}
  };
}
export async function invoke({store,member,service,handler,req,res,id=randomUUID(),env=process.env,expected,feishu}){
  const at=new Date().toISOString(),month=monthNow();
  const configured=catalog(env)[service]?.model;
  const record={id,member,service,at,model:configured||'本地规则',feishu};
  if(store)await store.reserve(month,record,expected);
  let payload,code=200,unknown=false;
  const output={
    setHeader:(k,v)=>res.setHeader(k,v),
    status(n){code=n;return this},
    json(body){payload=body;return this}
  };
  try{
    await handler(req,output);
    if(!payload)throw Error();
  }catch{
    code=502;unknown=true;
    payload={error:'未收到完整的模型结果，请先核对用量，避免重复提交。'};
  }
  const offline=payload.mode==='sandbox_deterministic';
  const cancelled=!configured||[400,409,422].includes(code)||payload.localLimit===true;
  const status=unknown?'unknown':cancelled?'cancelled':code>=400?'error':offline?'unknown':'ok';
  const patch={status,elapsedMs:Date.now()-Date.parse(at),tokens:offline?null:tokenCount(payload),
    model:offline?'本地规则':modelName(payload.model||record.model)};
  if(store){
    try{await store.finish(month,id,patch)}
    catch{payload.billingWarning='本次用量待核对，暂时保留预留额度。请勿重复提交。'}
  }
  if(payload.localLimit)delete payload.localLimit;
  payload.usageReceipt={id,at,service,...patch};
  return res.status(code).json(payload);
}
