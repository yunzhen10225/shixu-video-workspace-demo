import {usageSummary} from './usage-summary.js';

const root='shixu:meter:1:';
const request=window.fetch.bind(window);
let access='',session=0;
const keyFor=id=>root+'entry:'+id;
export const currentMonth=()=>usageSummary([]).month;
export const monthOf=at=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',month:'2-digit',year:'numeric'}).format(new Date(at));
export const services={stage:'调研与创作',score:'脚本盲评',frame:'生成首帧',hypit:'视频复刻'};
export const endpoints={'/api/demo/run-stage':'stage','/api/demo/score':'score','/api/demo/generate-frame':'frame'};
export const settings=()=>{try{return JSON.parse(localStorage.getItem(root+'options'))||{}}catch{return {}}};
export const setSettings=options=>localStorage.setItem(root+'options',JSON.stringify(options));
export function listEntries(month){
  const entries=[];
  for(const key of Object.keys(localStorage)){
    if(!key.startsWith(root+'entry:'))continue;
    try{
      const e=JSON.parse(localStorage.getItem(key));
      if(key===keyFor(e.id)&&Object.hasOwn(services,e.service)&&monthOf(e.at)===month)entries.push(e);
    }catch{}
  }
  return entries.sort((a,b)=>b.at.localeCompare(a.at));
}
export function saveEntry(entry){
  localStorage.setItem(keyFor(entry.id),JSON.stringify(entry));
}
export function disconnect(){access='';session++}
export const signedIn=()=>!!access;
export async function account(month,change,credential=access){
  const current=session;
  const response=await request('/api/demo/center?month='+encodeURIComponent(month),{
    method:change?'POST':'GET',redirect:'error',cache:'no-store',
    headers:{...(credential&&{authorization:'Bearer '+credential}),...(change&&{'content-type':'application/json'})},
    body:change?JSON.stringify(change):undefined
  });
  const body=await response.json();
  if(!response.ok)throw Error(body.error||'无法读取模型用量。');
  if(credential&&body.role==='guest')throw Error('工作区凭据无效。');
  if(current!==session)throw Error('工作区身份已变更，请刷新。');
  if(access!==credential){access=credential;session++}
  return body;
}

function blocked(error){
  return Response.json({error},{status:429});
}
function receiptOf(body){
  const r=body?.usageReceipt;
  if(!r||typeof r.id!=='string'||!Object.values(endpoints).includes(r.service))return null;
  const {id,service,status,model,tokens,elapsedMs,at}=r;
  return {id,service,status,model,tokens,elapsedMs,at,costFen:null};
}
export async function modelRequest(input,init={}){
  const u=new URL(typeof input==='string'?input:input.url,location.origin);
  if(u.origin!==location.origin||!Object.hasOwn(endpoints,u.pathname)||init.method!=='POST')return request(input,init);
  const service=endpoints[u.pathname],options=settings(),credential=access;
  if(!credential){
    if(options[service]===false)return blocked('此浏览器已暂停'+services[service]+'。请在「模型与用量」中启用。');
    if(options.limit!=null&&listEntries(currentMonth()).filter(x=>x.status!=='cancelled').length>=options.limit)
      return blocked('本浏览器已达到月度调用上限。请在「模型与用量」中调整。');
  }
  const headers=new Headers(init.headers);
  if(credential)headers.set('authorization','Bearer '+credential);
  const resp=await request(input,{...init,headers,redirect:'error'});
  if(credential){
    const body=await resp.clone().json().catch(()=>null);
    if(body?.billingWarning)window.dispatchEvent(new CustomEvent('shixu:billing-warning'));
  }
  // Never persist workspace credentials, prompts, attachments or team history in browser usage.
  if(!credential){
    try{
      const item=receiptOf(await resp.clone().json());
      if(item)saveEntry(item);
    }catch{
      window.dispatchEvent(new CustomEvent('shixu:meter-error'));
    }
  }
  return resp;
}
