import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {openPersonalLedger} from './personal-ledger.mjs';
import {createPersonalAgent} from './personal-agent.mjs';
import {createPersonalClient} from './feishu-client.mjs';
import {sameAccount,openTrialLedger} from './feishu-session.mjs';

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
  if(!channel?.enabled||!sameAccount(profile,owner)){
    console.error('原工作台、应用与本人身份未匹配。未发送。');
    process.exitCode=1;
    return;
  }
  const [card,text]=await Promise.all([client.preflight(cardKey),client.preflight(textKey)]);
  const ready=!!profile.identities?.bot?.available&&!!allowed(card);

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
  if(!channel.listening||!channel.personal?.cards){
    console.error('请先在本机工作台接入个人卡片分发，等待原卡片连接就绪。未发消息。');
    process.exitCode=2;
    return;
  }
  const ledger=openTrialLedger();
  try{
    await createPersonalAgent({owner,ledger,send:data=>client.send(data)}).welcome();
    console.log('本人试用卡已提交飞书。卡片由本机工作台接收。');
  }finally{ledger.close()}
}
main().catch(()=>{console.error('无法完成飞书连接。请检查本机工作台、官方客户端和服务状态。');process.exitCode=1});
