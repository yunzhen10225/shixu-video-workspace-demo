import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createPersonalClient} from './feishu-client.mjs';
import {openPersonalLedger} from './personal-ledger.mjs';
import {createPersonalAgent} from './personal-agent.mjs';

export const personalApp='cli_aa607fe9ce385cb1';
export function sameAccount(status,owner){
  return /^ou_[\w-]+$/.test(owner)&&status.identities?.user?.openId===owner&&
    status.brand==='feishu'&&status.appId===personalApp;
}
export function openTrialLedger(){
  const dir=join(homedir(),'.shixu');
  mkdirSync(dir,{recursive:true,mode:0o700});
  return openPersonalLedger(join(dir,'feishu-personal.sqlite'));
}

// Attach to the existing card consumer. The official CLI permits just one consumer per event.
export async function connectPersonal({exe,owner,onError,readWorks,products,client=createPersonalClient({exe}),open=openTrialLedger}){
  const auth=await client.status();
  if(!sameAccount(auth,owner)||!auth.identities.bot?.available)throw Error('请核对机器人与本人身份。');
  const ledger=open();
  let closed=false,stopText=null;
  const agent=createPersonalAgent({owner,ledger,readWorks,products,send:data=>{
    if(closed)throw Error('连接已关闭。');
    return client.send(data);
  }});
  const deliver=async raw=>{
    if(closed)return;
    try{await agent.handle(raw)}catch{onError('个人卡片处理未完成，请核对发送记录。')}
  };
  const textKey='im.message.receive_v1';
  try{
    const check=await client.preflight(textKey);
    if(['ready','allowed','ok'].includes(check.status)){
      stopText=await client.listen(textKey,event=>event.type===textKey?deliver(event):null,
        ()=>{stopText=null;onError('私聊文字连接中断，卡片仍可使用。')});
    }
  }catch{onError('私聊文字未连接，请使用输入卡。')}
  return {
    status:()=>({cards:!closed,text:!!stopText&&!closed}),
    card:event=>event.type==='card.action.trigger'?deliver(event):null,
    close(){closed=true;stopText?.();ledger.close()}
  };
}
