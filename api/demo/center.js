import {catalog,connect,database,fail,memberNames,monthNow,respondError,view} from '../../lib/center.mjs';
import {botSettings} from '../../lib/feishu-settings.mjs';

export default async function center(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try{
    const env=process.env;
    const {member,store}=connect(req,env);
    const thisMonth=monthNow();
    const month=req.query?.month||thisMonth;
    if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month>thisMonth)
      throw fail(400,'请选择当前或过去的月份。');
    let doc;
    if(req.method==='POST'){
      if(!store||member!=='admin')throw fail(403,'仅工作区管理员能修改平台设置。');
      let change=req.body;
      if(typeof change==='string'){
        try{change=JSON.parse(change)}catch{throw fail(400,'请检查提交的设置格式。')}
      }
      if(month!==thisMonth&&change?.kind!=='bill')throw fail(400,'请回到本月调整服务与额度。');
      if(change?.kind==='member'&&!memberNames(env).includes(change.member))throw fail(400,'成员尚未绑定。');
      doc=await store.edit(month,change);
    }else if(req.method==='GET')doc=await store?.read(month);
    else return res.status(405).json({error:'不支持此请求。'});
    const bot=botSettings(env);
    const textAccount=env.GEMINI_API_KEY?'Google · Gemini':env.LLM_API_KEY?'兼容接口':'';
    const accounts=member==='admin'?{
      stage:env.SHIXU_TEXT_ACCOUNT||textAccount,score:env.SHIXU_TEXT_ACCOUNT||textAccount,
      frame:env.SHIXU_IMAGE_ACCOUNT||(env.GEMINI_API_KEY?'Google · Gemini':''),
      hypit:'本机 · 火山方舟'
    }:undefined;
    return res.status(200).json({
      ...view(doc,member,env,month),month,thisMonth,team:database(env).ready,
      guestAllowed:!store||env.SHIXU_GUEST_MODE==='demo',catalog:catalog(env),
      accounts,feishu:{url:bot.link,configured:bot.ready}
    });
  }catch(error){return respondError(res,error)}
}
