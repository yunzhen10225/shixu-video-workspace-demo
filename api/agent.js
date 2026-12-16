const origin='https://shixu-demo-live.vercel.app';
const service='https://shixu-agent.ssanir929.workers.dev';
const cookie='__Host-shixu-workspace';
const sessionValue=raw=>String(raw||'').split(';').map(x=>x.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);
export function cloudApi(request=fetch){
 return async function agent(req,res){
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   const fail=(code,error)=>res.status(code).json({error});
   const {op,id}=req.query;
   if(!['session','products','pair','logout'].includes(op))return fail(404,'找不到这个操作。');
   if(req.headers['x-shixu']!=='1'||(req.headers.origin&&req.headers.origin!==origin)||
      (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return fail(403,'请从拾序工作台进入。');
   if(!['GET','POST'].includes(req.method)||(req.method==='GET'&&['pair','logout'].includes(op))||
     (req.method==='POST'&&(req.headers.origin!==origin||op==='session')))return fail(405,'请核对操作。');
   if(id!==undefined&&(typeof id!=='string'||!/^work-[\w-]{6,80}$/.test(id)))return fail(400,'请核对作品编号。');
   const token=sessionValue(req.headers.cookie);
   const valid=/^[a-f0-9]{64}$/.test(token||'');
   if(!valid&&op==='products')return fail(401,'请先通过飞书登录。');
   const body=req.method==='POST'?JSON.stringify(op==='products'?req.body||{}:{}):undefined;
   if(body?.length>6000)return fail(413,'请缩短任务说明。');
   try{
     const response=await request(service+'/'+op+(id?'?id='+encodeURIComponent(id):''),{
       method:req.method,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(17000),
       headers:{'Content-Type':'application/json',...(valid?{'X-Shixu-Session':token}:{})}
     });
     const data=await response.json();
     if(op==='pair'&&response.ok){
       if(!/^[a-f0-9]{64}$/.test(data.id)||!/^[A-F0-9]{12}$/.test(data.code))throw Error();
       res.setHeader('Set-Cookie',cookie+'='+data.id+'; Max-Age=604800; Path=/; Secure; SameSite=Lax; HttpOnly');
       return res.status(200).json({code:data.code,expires:data.expires});
     }
     if(op==='logout')res.setHeader('Set-Cookie',cookie+'=; Max-Age=0; Path=/; Secure; SameSite=Lax; HttpOnly');
     return res.status(response.status).json(data);
   }catch{return fail(503,'暂时无法连接云端工作台，请稍后刷新。')}
 };
}
export default cloudApi();
