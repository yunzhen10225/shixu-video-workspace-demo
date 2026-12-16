import {createHash,randomUUID} from 'node:crypto';
import {intent,parseBrief,tasks} from '../public/brief.js';

const valid=x=>typeof x==='string'&&Boolean(x.trim());
const json=x=>{try{return typeof x==='string'?JSON.parse(x):x}catch{return null}};
const plain=content=>({tag:'plain_text',content});
const block=text=>({tag:'div',text:plain(text)});
const name='shixu_personal';
const ttl=30*60*1000;
const id=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,40);
const inputCard=(heading,lines,token,button,placeholder,required)=>({
  config:{wide_screen_mode:true},
  header:{template:'green',title:plain('拾序  ·  '+heading)},
  elements:[...lines.filter(Boolean).map(block),{tag:'hr'},{tag:'form',name:'shixu_form',elements:[
    {tag:'input',name:'question',required,placeholder:plain(placeholder),max_length:1500},
    {tag:'action',actions:[{tag:'button',name,type:'primary',action_type:'form_submit',text:plain(button),
      value:{shixu_personal:token}}]}
  ]}]
});

export function toPersonalEvent(raw,owner){
  if(!raw||!/^ou_[a-zA-Z0-9_-]+$/.test(owner)||!valid(raw.message_id))return null;
  const messageId=raw.message_id;
  if(raw.type==='im.message.receive_v1'){
    if(raw.chat_type!=='p2p'||raw.sender_type!=='user'||raw.sender_id!==owner||
       raw.message_type!=='text'||!valid(raw.content))return null;
    return {kind:'message',messageId,text:raw.content.trim()};
  }
  if(raw.type!=='card.action.trigger'||raw.operator_id!==owner||raw.action_tag!=='button'||
      (raw.host&&raw.host!=='im_message')||(raw.action_name&&raw.action_name!==name))return null;
  const token=json(raw.action_value)?.shixu_personal;
  const fields=json(raw.form_value||'{}');
  if(!valid(token)||!/^[a-f0-9-]{36}$/.test(token)||!fields||Array.isArray(fields)||typeof fields!=='object'||
     (fields.question!=null&&typeof fields.question!=='string'))return null;
  return {kind:'submit',messageId,token,text:(fields.question||'').trim()};
}

export function personalWork(question,history){
  const conversation=history.filter(h=>h.step==='已答复').slice(-2).flatMap(h=>[
    {role:'user',text:h.detail.question},{role:'assistant',text:h.detail.answer.slice(0,1800)}
  ]);
  if(!conversation.length){
    const kind=intent(question);
    if(['script','breakdown','needs'].includes(kind))return parseBrief(question,kind);
  }
  return {module:'dialogue',brief:question,conversation};
}

export async function runPersonalModel(work,request=fetch){
  const res=await request('https://shixu-demo-live.vercel.app/api/demo/run-stage',{
    method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(90000),
    body:JSON.stringify({work})
  });
  const data=await res.json();
  if(!res.ok)throw new Error('文字模型没有返回结果。',{cause:{code:res.status,receipt:data.usageReceipt?.id}});
  const sc=data.structured;
  const answer=work.module==='dialogue'?data.answer:work.module==='script'&&sc?.shots?.length
    ?sc.shots.map((s,i)=>[s.time_range||'镜头 '+(i+1),s.visual,s.voiceover&&'口播　'+s.voiceover].filter(Boolean).join('\n')).join('\n\n')
    :data.report;
  if(!valid(answer))throw new Error('结果为空。');
  return {answer:answer.trim(),model:data.model,receipt:data.usageReceipt?.id,tokens:data.usageReceipt?.tokens};
}

// Only approved personal events enter this function. A message by itself never triggers a model call.
export function createPersonalAgent({owner,ledger,send,run=runPersonalModel,clock=Date.now}){
  if(!/^ou_[a-zA-Z0-9_-]+$/.test(owner))throw Error('请先确认本机工作台的飞书接收人。');
  const log=(thread,step,detail)=>ledger.log({owner,thread,step,detail});
  async function offer(thread,round,heading,lines,question='',again=false){
    const token=randomUUID();
    const card=inputCard(heading,[...lines,(again?'继续第 '+round+' 轮':'第 '+round+' 轮')+'  ·  30 分钟内有效。提交后，拾序文字模型会收到本次问题和最近两轮对话。记录保存在本机，请勿提交敏感资料。'],
      token,question?'确认并提问':again?'继续提问':'发给拾序',question?'可以留空，或补充要求':again?'输入你的追问':'输入问题，比如这条视频怎么复盘？',!question);
    const messageId=await send({owner,card,uuid:id(thread,round,token)});
    if(!valid(messageId))throw Error('飞书没有返回卡片编号。');
    ledger.issue({owner,messageId,token,context:{thread,round,question},expiresAt:clock()+ttl});
    log(thread,'飞书已接收卡片',{messageId,round,heading});
    return {messageId,thread,round};
  }
  const welcome=()=>offer(randomUUID(),1,'个人试用',['在下方输入问题，收到答复后可以接着问。','例如，视频播放 3190 次，商品点击 31 次，成交 1 单。我该先查什么？']);
  async function handle(raw){
    const event=toPersonalEvent(raw,owner);
    if(!event)return null;
    if(event.kind==='message'){
      if(!ledger.acceptMessage({owner,messageId:event.messageId}))return null;
      const thread=randomUUID();
      const ask=event.text.length<=1500&&!/^(开始|新对话|你好|帮助|拾序)$/.test(event.text)?event.text:'';
      log(thread,'收到私聊',{messageId:event.messageId});
      return offer(thread,1,ask?'核对问题':'新对话',[ask||'请在下方输入问题，最多 1500 字。'],ask);
    }
    const context=ledger.claim({owner,messageId:event.messageId,token:event.token,now:clock()});
    if(!context)return null;
    const {thread,round}=context;
    const question=[context.question,event.text].filter(Boolean).join('\n');
    if(!question||question.length>1800||event.text.length>1500)return offer(thread,round,'重新输入',['请填入 1 至 1500 字的问题。本轮没有调用模型。']);
    const history=ledger.history(owner,thread);
    let work;
    try{work=personalWork(question,history)}catch{return offer(thread,round,'重新输入',['请补充产品和任务要求。本轮没有调用模型。'])}
    log(thread,'本人确认',{round,messageId:event.messageId,question,module:work.module});
    let result;
    try{
      result=await run(work);
      if(!valid(result?.answer))throw Error('空答复');
    }catch(error){
      const code=error.cause?.code;
      log(thread,'回答未完成',{round,code,receipt:error.cause?.receipt});
      const reason=code===429?'文字模型额度不足。':code===503?'文字模型暂时不可用。':'未取得完整回答。';
      return offer(thread,round,'回答未完成',[reason+'没有自动重试，请先核对用量。可以重新输入问题。']);
    }
    const {answer,model,tokens,receipt}=result;
    log(thread,'已答复',{round,question,answer,model,tokens,receipt});
    // Keep output within the card limit. Split long reports without cutting a Unicode character.
    const chunks=Array.from(answer);
    const lines=[];
    for(let i=0;i<chunks.length;i+=850)lines.push(chunks.slice(i,i+850).join(''));
    const title=tasks[work.module]||'答复';
    let page=1;
    while(lines.length>4){
      const card={config:{wide_screen_mode:true},header:{title:plain('拾序  ·  '+title+'  ·  '+page)},elements:lines.splice(0,4).map(block)};
      const messageId=await send({owner,card,uuid:id(thread,round,page++)});
      log(thread,'飞书已接收正文',{round,messageId});
    }
    return offer(thread,round+1,title+'  ·  第 '+round+' 轮',[...lines,[model,tokens!=null&&tokens+' Token'].filter(Boolean).join(' · ')],'',true);
  }
  return {welcome,handle};
}
