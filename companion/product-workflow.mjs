import {randomUUID,createHash} from 'node:crypto';
import {parseProductRequest} from '../public/product-brief.js';

const iso=()=>new Date().toISOString();
const asText=x=>typeof x==='string'?x.trim():'';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const nonempty=x=>Array.isArray(x)&&x.length>0;
export const productLink=id=>'https://shixu-demo-live.vercel.app/?view=assistant&product='+encodeURIComponent(id);
const labels={needs:'调研',script:'脚本'};
const prompt=kind=>kind==='needs'?
 '优先检索目标市场的产品原页、买家评论和反例。将来源性质、具体场景、替代品与适用边界写在调研理由中。':
 '本轮只写供验证的探索稿。采用上一步调研中的一个买家问题，直接用可观察的使用动作呈现。没有实拍的地方标为拍摄计划，不编造体验、销量、价格、认证或性能。给出逐镜时间、动作、口播及备选第一句。';
export function stagePayload(item,kind,change=''){
  const {id,title,brief,market,platform,creative_requirements}=item;
  const prior=item.research;
  const source=brief.replace(/([^\n])(商品页|买家评论|用户反馈|商品链接|资料来源)[：:]/g,'$1\n$2：').split('\n').filter(line=>/https?:\/\//.test(line)).join('\n');
  const work={id,title,market,platform,module:kind,creative_requirements,
    brief:brief+'\n'+prompt(kind),strategy:{sources:source}};
  const previous_results=[];
  if(kind==='script'){
    if(!prior?.id||prior.workId!==id||!prior.structured)throw Error('缺少本作品的调研，不能写脚本。');
    const data=prior.structured;
    const scene=data.real_scenes?.[0]?.scene_name;
    const pain=data.pains?.[0]?.tag;
    work.strategy={...work.strategy,scene,pain,priority:'先展示实际动作，再解释使用场景，最后给出选择建议。'};
    previous_results.push({id:prior.id,workId:id,module:'needs',revision:prior.revision,structured:data});
    if(change){
      work.prior_draft=item.drafts.at(-1)?.structured||'';
      work.brief+='\n对上版脚本的修改要求：'+change;
    }
  }
  return {work,previous_results};
}

function checked(data,kind){
  const s=data?.structured;
  if(!asText(data?.report)||s?.kind!==kind) return false;
  if(kind==='needs')return nonempty(s.pains)&&s.pains.some(p=>asText(p.tag))&&nonempty(s.real_scenes);
  return nonempty(s.shots)&&s.shots.every(x=>asText(x.time_range)&&asText(x.visual))&&s.shots.some(x=>asText(x.voiceover));
}
const sourceName=via=>via==='feishu'?'飞书私聊':'工作台';
const checkId=value=>typeof value==='string'&&/^[\w-]{6,128}$/.test(value);
const copy=x=>structuredClone(x);
function projectView(value){
  const {owner,thread,requestKey,...item}=value;
  return {...item,events:item.events.map(({msg,actorKey,...e})=>e)};
}
export function productSummary(item){
  return {id:item.id,title:item.title,phase:item.phase,market:item.market,platform:item.platform,
    via:item.via,created_at:item.created_at,updated_at:item.updated_at,number:item.drafts.length,
    stale:!!item.stale,error:item.error};
}

// The work record owns the entire chain. The research is an ordinary needs result.
// An exploratory script is attached to that result and cannot impersonate a human review.
export function createProductFlow(ops,{stage}){
  const active=new Map();
  const read=id=>ops.get('product_run',id);
  const current=item=>{
    const work=ops.get('work',item.id);
    return work&&work.revision===item.revision&&work.module==='needs'&&work.status!=='cancelled'&&
     (ops.results(item.id).find(r=>r.module==='needs'&&!r.stale)?.id===item.research?.id);
  };
  function log(item,who,label,detail='',extra={}){
    item.events.push({at:iso(),who,label,detail,...extra});
    ops.save('product_run',item);
    ops.audit('agent.product',{workId:item.id,label,source:who,revision:item.revision});
  }
  function get(id){
    const item=read(id);
    return item?projectView({...item,stale:!current(item)}):null;
  }
  function list(){return ops.all('product_run').map(item=>productSummary({...item,stale:!current(item)}))}
  function begin({text,via,requestId,thread,actor},notify){
    const parsed=typeof text==='string'&&text.length<=1800&&parseProductRequest(text);
    if(!parsed||!checkId(requestId)||!['feishu','workbench'].includes(via))throw Error('请提供新品名称、市场和任务要求。');
    const key=hash([via,requestId]);
    const found=ops.all('product_run').find(i=>i.requestKey===key);
    if(found)return {item:get(found.id),done:active.get(found.id)||Promise.resolve(get(found.id)),duplicate:true};
    const w=ops.createWork({...parsed,module:'needs',product_workflow:true});
    const item={...parsed,id:w.id,revision:w.revision,phase:'needs',created_at:w.created_at,via,
      requestKey:key,thread,events:[],drafts:[],research:null};
    ops.save('work',{...w,market:parsed.market,platform:parsed.platform,agent_product:true,status:'running',next:'正在调研买家需求。'});
    log(item,sourceName(via),'提交新品',parsed.brief,{msg:requestId,actorKey:actor?hash(actor):undefined});
    return launch(item,notify);
  }
  function revise({id,change='',via,version,requestId,actor},notify){
    const item=read(id);
    if(!item||!current(item))throw Error('作品或调研已更新，请在原作品中核对。');
    if(!checkId(requestId)||!['feishu','workbench'].includes(via))throw Error('请从原作品继续。');
    if(item.events.some(e=>e.who===sourceName(via)&&e.msg===requestId))return {item:get(id),done:active.get(id)||Promise.resolve(get(id)),duplicate:true};
    if(active.has(id)||!['done','error'].includes(item.phase)||item.drafts.length!==version)throw Error('任务状态已变化，请刷新后再操作。');
    change=asText(change);
    if(item.phase==='done'&&(!change||change.length>1000))throw Error('请用 1 至 1000 字描述修改要求。');
    if(item.phase==='error'&&!change)change=item.lastChange||'';
    item.phase=item.research?'script':'needs';
    delete item.error;
    ops.save('work',{...ops.work(id),status:'running',next:labels[item.phase]+'中'});
    log(item,sourceName(via),change?'修改脚本要求':'确认接着执行',change||'仅继续未完成的步骤',{msg:requestId,actorKey:actor?hash(actor):undefined});
    return launch(item,notify,change);
  }
  function launch(item,notify,change=''){
    const task=execute(item,notify,change).finally(()=>active.delete(item.id));
    active.set(item.id,task);
    return {item:get(item.id),done:task,duplicate:false};
  }
  async function execute(item,notify,change){
    const id=item.id;
    item.lastChange=change;
    async function announce(event){
      if(!notify)return;
      try{
        const msg=await notify(event,get(id));
        if(msg)log(item,'飞书','卡片已送达飞书',event==='start'?'任务已建立':event==='research'?'调研摘要':'本轮结果',{msg});
      }catch{log(item,'飞书','通知未送达','结果已保留在工作台。')}
    }
    try{
      await announce('start');
      for(const kind of item.research?['script']:['needs','script']){
        if(!current(item))throw Error('changed');
        item.phase=kind;
        const input=stagePayload(item,kind,change);
        const basis=input.previous_results.map(r=>r.id);
        log(item,'工作台','开始'+labels[kind],kind==='needs'?item.market+' · '+item.platform:
          '引用本作品调研，生成 '+item.creative_requirements.max_duration_seconds+' 秒探索稿。',{basis,inputHash:hash(input)});
        const data=await stage(input);
        if(!checked(data,kind))throw Object.assign(Error('incomplete'),{reason:labels[kind]+'内容不完整',receipt:data?.usageReceipt});
        if(!current(item))throw Object.assign(Error('changed'),{receipt:data.usageReceipt});
        const result={id:'result-'+randomUUID(),workId:id,module:kind,revision:item.revision,created_at:iso(),
          summary:data.summary,report:data.report,structured:copy(data.structured),model:data.model,
          method_ids:data.method_ids||[],queries:data.search_queries||[],warning:data.grounding_warning||'',
          basis,receipt:data.usageReceipt,source:'workspace_agent'};
        if(kind==='needs'){
          for(const scene of result.structured.real_scenes)delete scene.preview_images;
          result.status='ready';
          result.product_handoff={buyer_question:result.structured.pains[0]?.summary_zh||'',
            proof:'',material_notes:'拍摄设想，仍需核对样品和素材',alternative_first_line:''};
          item.research=ops.save('result',result);
          item.phase='script';
        }else{
          item.drafts.push({...result,status:'draft',exploratory:true,version:item.drafts.length+1,change});
          item.phase='done';
        }
        log(item,'模型',kind==='needs'?'调研已保存':'脚本第 '+item.drafts.length+' 版已保存',
          kind==='needs'?(result.structured.stage0_verdict?.decision||'待核实'):'探索稿，尚未进行人工验收。',{
            resultId:result.id,basis,model:result.model,receipt:result.receipt?.id,tokens:result.receipt?.tokens,usage:result.receipt,methods:result.method_ids
          });
        if(kind==='needs')await announce('research');
      }
      if(current(item))ops.save('work',{...ops.work(id),status:'ready',next:'检查调研与脚本探索稿，核实可拍证明。'});
    }catch(e){
      const changed=!current(item);
      item.error=changed?'作品已变更，旧任务已停止。':(e.reason||'本轮未取得完整结果')+'。已保留进度，请核对用量后再继续。';
      const label=labels[item.phase];
      item.phase='error';
      if(!changed)ops.save('work',{...ops.work(id),status:item.research?'ready':'draft',next:item.error});
      log(item,'工作台',label+'未完成',item.error,{receipt:e.receipt?.id,model:e.receipt?.model,tokens:e.receipt?.tokens,status:e.receipt?.status,elapsedMs:e.receipt?.elapsedMs,usage:e.receipt});
    }
    await announce('result');
    return get(id);
  }
  function recover(){
    for(const job of ops.all('product_job')){
      if(job.status==='running'&&!active.has(job.workId))ops.save('product_job',{...job,status:'failed'});
    }
    for(const item of ops.all('product_run')){
      if(!['needs','script'].includes(item.phase)||active.has(item.id))continue;
      item.phase='error';item.error='上次运行中断，请核对用量后继续。';
      if(current(item))ops.save('work',{...ops.work(item.id),status:item.research?'ready':'draft',next:item.error});
      log(item,'工作台','运行中断',item.error);
    }
  }
  return {begin,revise,get,list,recover};
}
