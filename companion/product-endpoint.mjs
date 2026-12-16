// Browser access is limited to the published workstation and this loopback page.
// Never return workspace state, employee identifiers, chat histories, or provider credentials.
export async function productEndpoint({req,res,url,products,json,body}){
  const origin=req.headers.origin;
  const path=url.pathname;
  const match=path.match(/^\/api\/agent-products(?:\/(work-[\w-]+))?$/);
  if(!match)return json(res,{error:'任务不存在'},404);
  if(origin&&origin!==url.origin){
    if(origin!=='https://shixu-demo-live.vercel.app')return json(res,{error:'仅允许拾序工作台使用。'},403);
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Video-Ops');
      res.writeHead(204);res.end();return;
    }
  }
  if(req.headers['x-video-ops']!=='1')return json(res,{error:'请从工作台打开。'},403);
  const id=match[1];
  if(req.method==='GET'){
    if(!id)return json(res,{items:products.list()});
    const item=products.get(id);
    return item?json(res,item):json(res,{error:'找不到这件作品。'},404);
  }
  if(req.method!=='POST')return json(res,{error:'不支持该操作。'},405);
  const input=await body(req);
  if(input?.confirmed!==true||(!id&&(typeof input.text!=='string'||input.text.length>1800)))return json(res,{error:'请确认本次文字任务。'},400);
  const meta={requestId:input.requestId,via:'workbench'};
  try{
    const action=id?products.revise({...meta,id,version:input.version,change:input.change}):
      products.begin({...meta,text:input.text});
    return json(res,action.item,202);
  }catch(e){return json(res,{error:e.message},409)}
}
