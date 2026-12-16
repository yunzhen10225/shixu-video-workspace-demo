import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {openPersonalLedger} from './personal-ledger.mjs';
import {createPersonalAgent} from './personal-agent.mjs';
import {createPersonalClient} from './feishu-client.mjs';
import {botSettings} from '../lib/feishu-settings.mjs';

const cardKey='card.action.trigger',textKey='im.message.receive_v1';
const allowed=d=>d?.preconditions?.some(c=>c.name==='credentials_available'&&c.status!=='blocked'&&c.status!=='unknown')&&
  d.status!=='blocked'&&!d.preconditions.some(c=>c.status==='blocked');
async function main(){
  const [dir,mode]=process.argv.slice(2);
  if(!dir||!['--check','--start'].includes(mode))throw Error('usage');
  const exe=join(resolve(dir),'node_modules','@larksuite','cli','bin','lark-cli.exe');
  const client=createPersonalClient({exe});
  const response=await fetch('http://127.0.0.1:8765/api/state',{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('workspace');
  const channel=(await response.json()).integrations?.feishu;
  const owner=channel?.owner;
  const profile=await client.status();
  if(!channel?.enabled||!/^ou_[\w-]+$/.test(owner)||owner!==profile.identities?.user?.openId||
     profile.brand!=='feishu'||profile.appId!==botSettings({}).config.appId){
    console.error('原工作台、应用与本人身份未匹配。未发送。');
    process.exitCode=1;
    return;
  }
  const [card,text]=await Promise.all([client.preflight(cardKey),client.preflight(textKey)]);
  const ready=!!profile.identities?.bot?.available&&!!allowed(card);
  const messages=ready&&!!allowed(text);
  console.log(JSON.stringify({matched:true,bot:!!profile.identities?.bot?.available,card:card.status,privateMessage:text.status}));
  if(mode==='--check'){
    const ledger=openPersonalLedger(':memory:');
    try{
      await createPersonalAgent({owner,ledger,send:async content=>{
        if(!await client.send(content,true))throw Error('preview');
        return 'preview-'+randomUUID();
      }}).welcome();
      console.log('卡片发送请求预览通过，未发消息。');
    }finally{ledger.close()}
  }
  if(!ready){
    console.error('飞书应用身份或卡片回传预检未通过，未启动监听。');
    process.exitCode=2;
    return;
  }
  if(mode==='--check')return;
  const vault=join(homedir(),'.shixu');
  mkdirSync(vault,{recursive:true,mode:0o700});
  const ledger=openPersonalLedger(join(vault,'feishu-personal.sqlite'));
  const stops=[];
  let stopped=false;
  const stop=()=>{
    if(stopped)return;
    stopped=true;
    for(const fn of stops)fn();
    ledger.close();
  };
  const disconnect=()=>{console.error('飞书卡片监听已断开。');process.exitCode=1;stop()};
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  try{
    const agent=createPersonalAgent({owner,ledger,send:content=>{
      if(stopped)throw Error('stopped');
      return client.send(content);
    }});
    const consume=key=>async raw=>{
      if(stopped||raw?.type!==key)return;
      try{
        const next=await agent.handle(raw);
        if(next)console.log(new Date().toISOString(),'飞书已接收第 '+next.round+' 轮输入卡。');
      }catch{console.error('本次处理未完成，请先核对投递和用量。')}
    };
    stops.push(await client.listen(cardKey,consume(cardKey),disconnect));
    if(messages){
      try{
        const cancel=await client.listen(textKey,consume(textKey),()=>console.warn('私聊文字监听已结束。'));
        if(stopped){cancel();return}
        stops.push(cancel);
      }catch{console.warn('私聊文字暂不可用，请从卡片内输入。')}
    }else console.warn('仅启用卡片输入，私聊文字事件未就绪。');
    if(stopped)return;
    await agent.welcome();
    console.log('本人试用卡已提交飞书，等待本人操作。');
  }catch(e){stop();throw e}
}
main().catch(()=>{console.error('无法完成飞书连接。请检查本机工作台、官方客户端和服务状态。');process.exitCode=1});
