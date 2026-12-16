import {createHash,randomUUID} from 'node:crypto';
import {parseProductRequest} from '../public/product-brief.js';
import {productLink} from './product-workflow.mjs';
import {intent,parseBrief,tasks} from '../public/brief.js';

const valid=x=>typeof x==='string'&&Boolean(x.trim());
const json=x=>{try{return typeof x==='string'?JSON.parse(x):x}catch{return null}};
const plain=content=>({tag:'plain_text',content});
const block=text=>({tag:'div',text:plain(text)});
const name='shixu_personal';
const ttl=30*60*1000;
const id=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,40);
const linkTo=item=>({tag:'markdown',content:'[打开云端工作台 · 查看全过程]('+productLink(item.id)+')'});
const shortcuts=['查看任务','只看草稿','只看待确认'];
const inputCard=(heading,lines,token,button,placeholder,required)=>{
  function action(label,extra={},style='default'){
    return {tag:'button',type:style,text:plain(label),behaviors:[{type:'callback',value:{shixu_personal:token,...extra}}]};
  }
  const form={tag:'form',name:'shixu_form',elements:[
    {tag:'input',name:'question',required:true,placeholder:plain(placeholder),max_length:1000},
    {...action(button,{},'primary'),name,form_action_type:'submit'}
  ]};
  const quick={tag:'column_set',flex_mode:'none',columns:shortcuts.map(label=>({
    tag:'column',width:'weighted',weight:1,elements:[action(label,{shortcut:label})]
  }))};
  return {
    schema:'2.0',config:{update_multi:true,enable_forward:false},
    header:{template:'green',title:plain('拾序  ·  '+heading)},
    body:{elements:[...lines.filter(Boolean).map(block),{tag:'hr'},
      ...(required?[quick,form]:[action(button,{},'primary')])]}
  };
};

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
  const value=json(raw.action_value);
  const token=value?.shixu_personal;
  const key=value?.shortcut;
  if(key!=null&&!shortcuts.includes(key))return null;
  const fields=json(raw.form_value||'{}');
  if(!valid(token)||!/^[a-f0-9-]{36}$/.test(token)||!fields||Array.isArray(fields)||typeof fields!=='object'||
     (fields.question!=null&&typeof fields.question!=='string'))return null;
  return {kind:'submit',messageId,token,text:key||(fields.question||'').trim()};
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
    method:'POST',headers:{'content-type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(90000),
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
export function createPersonalAgent({owner,ledger,send,run=runPersonalModel,clock=Date.now,readWorks,products}){
  if(!/^ou_[a-zA-Z0-9_-]+$/.test(owner))throw Error('请先确认云端工作台的飞书接收人。');
  const log=(thread,step,detail)=>ledger.log({owner,thread,step,detail});
  async function offer(thread,round,heading,lines,question='',again=false,item=null){
    const token=randomUUID();
    const card=inputCard(heading,[...lines,'30 分钟内限用一次。只查你的云端作品。新品由云端工作台执行，普通提问使用云端对话。'],
      token,question?'确认提交':again?'继续提问':'发给拾序',again?'输入你的追问':'输入问题，比如这条视频怎么复盘？',!question);
    if(item){
      card.body.elements.splice(-2,1,linkTo(item));
      card.body.elements.at(-1).elements.at(-1).text=plain(item.error?'继续任务':'提交改稿');
      card.body.elements.at(-1).elements[0].placeholder=plain(item.error?'输入「继续」':'改稿：比如让开头更直接');
    }
    const messageId=await send({owner,card,uuid:id(thread,round,token)});
    if(!valid(messageId))throw Error('飞书没有返回卡片编号。');
    ledger.issue({owner,messageId,token,context:{thread,round,question,workId:item?.id,version:item?.drafts.length},expiresAt:clock()+ttl});
    log(thread,'飞书已接收卡片',{messageId,round,heading});
    return {messageId,thread,round};
  }
  const welcome=()=>offer(randomUUID(),1,'个人试用',['点下方按钮查看云端作品，也可以直接在私聊里发问题。']);
  async function handle(raw){
    const event=toPersonalEvent(raw,owner);
    if(!event)return null;
    if(event.kind==='message'){
      if(!ledger.acceptMessage({owner,messageId:event.messageId}))return null;
      const thread=randomUUID();
      const ask=event.text.length<=1000&&!/^(开始|新对话|你好|帮助|拾序)$/.test(event.text)?event.text:'';
      log(thread,'收到私聊',{messageId:event.messageId});
      if(products&&/^(?:查看|打开|继续)(?:上次|最近|最新)?新品(?:任务)?$/.test(ask)){
        const found=products.list().filter(p=>!p.stale)[0];
        if(!found)return offer(thread,1,'最近新品',['还没有新品。输入「新品：」加产品名试试。']);
        const item=products.get(found.id);
        return offer(thread,1,'最近新品',[item.title,item.error||(item.phase==='done'?'脚本第 '+item.drafts.length+' 版 · '+(item.drafts.at(-1)?.structured?.hook_line||'已保存'):'工作台正在处理。'),
          item.error?'在此卡片输入「继续」，由云端工作台接着执行。':'输入「改稿：」和修改要求可以在原作品中生成新版。'],'',true,item);
      }
      const parsed=products&&parseProductRequest(ask);
      if(parsed)return offer(thread,1,'新品 · 确认计划',[
        parsed.title,parsed.market+' · '+parsed.platform+' · '+parsed.creative_requirements.max_duration_seconds+' 秒',
        '调研买家需求 → 写分镜脚本 → 保存到同一件作品。1 次检索、最多两次文字调用，按 SandBase 用量计费。只生成探索稿。',ask
      ],ask);
      return offer(thread,1,ask?'核对问题':'新对话',[ask||'试试「新品：产品名，面向美国 TikTok，调研后写 15 秒英文脚本」。'],ask);
    }
    const context=ledger.claim({owner,messageId:event.messageId,token:event.token,now:clock()});
    if(!context)return null;
    const {thread,round}=context;
    const question=[context.question,event.text].filter(Boolean).join('\n');
    if(!question||question.length>1800||event.text.length>1000)return offer(thread,round,'重新输入',['请填入 1 至 1000 字的问题。本轮没有调用模型。']);
    const local=question.replace(/[，。！？?\s]/g,'');
    if(readWorks&&/^(?:帮我|请)?(?:查看任务|查任务|查我的任务|我的任务|我的作品|查看作品|查看草稿|只看草稿|草稿|只看待确认|待确认任务)$/.test(local)){
      const all=readWorks().filter(w=>!w.system_check);
      const filter=local.includes('草稿')?'draft':local.includes('待确认')?'waiting_user':'';
      const list=all.filter(w=>!filter||w.status===filter).slice().sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
      const labels={ready:'已有结果',queued:'排队中',running:'生成中',draft:'草稿',waiting_user:'待确认',cancelled:'已暂停',failed:'未完成'};
      const shown=list.slice(0,6);
      log(thread,'查询云端作品',{round,question,total:list.length,workIds:shown.map(w=>w.id)});
      return offer(thread,round+1,'云端作品 · 第 '+round+' 轮',[
        (filter?labels[filter]:'全部作品')+'共 '+list.length+' 条'+(list.length>6?'，显示最近 6 条':'')+'。',
        shown.map((w,i)=>(i+1)+'. '+String(w.title||'未命名').slice(0,80)+' · '+(labels[w.status]||'状态待核对')).join('\n'),
        '可以继续输入「只看草稿」「只看待确认」或「查看任务」。本次未调用模型。'
      ],'',true);
    }
    const product=products&&parseProductRequest(question);
    if(product&&!context.question)return offer(thread,round,'新品 · 确认计划',[
      product.title,product.market+' · '+product.platform+' · '+product.creative_requirements.max_duration_seconds+' 秒',
      '工作台会保存原始要求、调研依据和脚本探索稿。1 次检索、最多两次文字调用，按 SandBase 用量计费。'
    ],question);
    if(product||context.workId&&products){
      const edit=!product&&question.match(/^(?:改稿|修改脚本|重写脚本)[：:\s]+([\s\S]+)/);
      const resume=!product&&/^继续(执行|任务)?[。！]?$/.test(question);
      if(!product&&!edit&&!resume&&context.workId){
        const item=products.get(context.workId);
        if(item)return offer(thread,round,'请核对操作',[item.title,item.error?'请在下方输入「继续」。':'修改脚本请以「改稿：」开头，普通问题可以直接发私聊。','本次没有调用模型。'],'',true,item);
      }
      const info={via:'feishu',thread,requestId:event.messageId,actor:owner};
      if(product||edit||resume){
        const relay=async(which,item)=>{
          if(which==='result'){
            const draft=item.drafts.at(-1);
            const lines=item.error?[item.title,item.error,'输入「继续」可以从未完成的步骤接着执行。']:[
              item.title+' · '+item.creative_requirements.max_duration_seconds+' 秒 · 探索稿',
              ...draft.structured.shots.slice(0,10).map(s=>[s.time_range,s.visual,s.voiceover].filter(Boolean).join('  ').slice(0,350)),
              '输入「改稿：」加要求，沿用同一份调研。'
            ];
            const response=await offer(thread,round+1,item.error?'任务未完成':'脚本第 '+item.drafts.length+' 版',lines,'',true,item);
            return response.messageId;
          }
          const research=item.research?.structured;
          const lines=which==='start'?[item.title,item.research?'正在沿用原调研修改脚本。':resume?'正在原作品上继续调研。':'已在工作台建档，正在调研买家需求。']:
            [item.title,'待验证的需求 · '+research.pains[0].tag,'候选场景 · '+research.real_scenes[0].scene_name,
             '调研已保存。正在起草分镜，待核实内容不作为商品承诺。'];
          const card={schema:'2.0',config:{update_multi:true,enable_forward:false},
            header:{template:'green',title:plain('拾序  ·  '+(which==='start'?'任务已接收':'调研完成'))},
            body:{elements:[...lines.map(block),linkTo(item)]}};
          const messageId=await send({owner,card,uuid:id(thread,round,which,event.messageId)});
          log(thread,'工作台进度',{workId:item.id,messageId,which});
          return messageId;
        };
        try{
          const job=product?products.begin({...info,text:question},relay):
            products.revise({...info,id:context.workId,version:context.version,change:edit?.[1]||''},relay);
          log(thread,'工作台已接手',{workId:job.item.id,messageId:event.messageId,round});
          await job.done;
          return null;
        }catch{
          return offer(thread,round,'请核对原作品',['任务或版本已变化，请在工作台查看最新结果。']);
        }
      }
    }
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
