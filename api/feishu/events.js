import {waitUntil} from '@vercel/functions';
import {botSettings} from '../../lib/feishu-settings.mjs';
import {verifyEnvelope} from '../../lib/feishu-transport.mjs';
import {handleFeishu} from '../../lib/feishu-agent.mjs';

const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const unavailable=()=>reply({error:'企业回调尚未配置完成。'},503);
const maxBytes=128*1024;
export default {
  async fetch(request){
    if(request.method!=='POST')return reply({error:'仅接收飞书事件。'},405);
    let bot;
    try{bot=botSettings()}catch{return unavailable()}
    if(!process.env.FEISHU_APP_ID||!bot.config.encryptKey||!bot.config.verificationToken)return unavailable();
    let event;
    try{
      if(Number(request.headers.get('content-length'))>maxBytes)return reply({},413);
      const raw=Buffer.from(await request.arrayBuffer());
      if(raw.length>maxBytes)return reply({},413);
      event=verifyEnvelope({raw,headers:Object.fromEntries(request.headers),config:bot.config});
    }catch{return reply({error:'无法验证飞书事件。'},401)}
    if(event?.challenge)return reply({challenge:event.challenge});
    if(!event)return reply({});
    if(!bot.ready)return unavailable();
    if(event.tenantKey!==process.env.FEISHU_TENANT_KEY||!Object.hasOwn(bot.members,event.openId))return reply({});
    waitUntil(handleFeishu(event).catch(()=>console.error('飞书任务处理未完成，请检查应用授权和团队账本。')));
    return reply(event.kind==='action'?{toast:{type:'info',content:'正在核对任务，请在当前会话查看结果。'}}:{});
  }
};
