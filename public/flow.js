import {checkScript, checkProduction} from './checks.js';
import {methods,recommendMethods} from './methods.js';

export const tiers = {high_intent:'主动找品', hesitant:'犹豫待解', latent:'潜在需求'};
export const kinds = {voice:'情绪与原话',proof:'动作与证明',opening:'开头心理',staging:'置景与道具'};
export const active = (state,w,module) => state.results.find(r => r.workId === w.id && r.module === module && !r.stale && !r.failed && !r.id.startsWith('res-err-'));
const clean = v=>String(v??'').trim();
const uid = type => type+'-'+crypto.randomUUID();
const now = ()=>new Date().toISOString();
const requireValue = (ok,msg)=>{if(!ok)throw new Error(msg);};
const chain = ['needs','script','production','review'];
const filled = v=>!!clean(v) && !/^(?:无|暂无|缺失|不详|未提供|未确认|没有|待定|待补.*|待核.*|未知|[—-]+|n\/?a|none|unknown)$/i.test(clean(v));
export const readyEvidence = s=>[s.pain,s.scene,s.priority,s.proof,s.marketSignal,s.sources].every(filled);
const options = w => ({...w.creative_requirements, proof:w.strategy?.proof||'', focus:w.strategy?.pain||''});
export function invalidate(state,w,from) {
  const steps = chain.slice(Math.max(0,chain.indexOf(from)));
  for(const r of state.results) if(r.workId===w.id && steps.includes(r.module)) r.stale=true;
  if(steps.includes('script') && w.strategy){
    delete w.strategy.reviewEvidence;
    delete w.strategy.reviewNotes;
  }
  if(from==='needs') {w.research_approved=false; delete w.user_choices;}
}

export function chooseMethods(w,module=w.module) {
  const s=w.strategy||{};
  return recommendMethods({title:w.title,brief:w.brief,module,tier:s.tier,pain:s.pain,scene:s.scene,ids:s.methodIds||[]},5);
}
export function matched(state,w,result) {
  return state.snapshots.filter(x=>x.work_id===w.id && x.result_id && x.result_id===result?.id && !x.demo)
    .sort((a,b)=>Date.parse(b.captured_at)-Date.parse(a.captured_at));
}
export function checks(state,w,module=w.module){
  const r=active(state,w,module);
  const script=active(state,w,'script');
  const errors=[], warnings=[];
  const s=w.strategy||{};
  let metrics;
  if(module==='needs'){
    if(!w.research_approved || !s.pain || !s.scene || !s.priority || !s.tier) errors.push('先选定一个购买动机，确认场景和卖点顺序。');
    if(s.decision!=='推进'||!readyEvidence(s)) errors.push('补齐渠道判断、需求出处与商品事实后再选择推进。');
  }else if(module==='script'||module==='production'){
    if(!script?.structured) errors.push('需要当前方向的分镜脚本。');
    else{
      metrics=checkScript(script.structured,options(w));
      errors.push(...metrics.errors);warnings.push(...metrics.warnings);
      if(module==='production'){
        if(!r?.structured) errors.push('当前脚本还没有制作单。');
        else{
          const p=checkProduction(r.structured,script.structured,options(w));
          errors.push(...p.errors); warnings.push(...p.warnings);
          if(r.script_id && r.script_id!==script.id) errors.push('脚本版本已变，需更新制作单。');
        }
      }
    }
  } else if(!r) errors.push('请先完成当前阶段。');
  const criteria = {
    needs:['需求原文和出处已核对','同款商品动作有依据','已选人群、触发情境和卖点顺序'],
    script:['首句与购买动机一致','动作与证明能在对应镜头完成','已按时长试读口播'],
    production:['制作单与脚本逐镜一致','实拍证明与 AI 示意已区分'],
    review:['核对了发布版本、原片和数据窗口','已区分执行偏差与内容假设']
  };
  const requirements=(criteria[module]||['已核实来源与适用范围']).map((label,i)=>({id:module+'-'+i,label}));
  return {can_advance:!errors.length,invalid_reason:errors[0]||'',metrics,preflight:{issues:[...new Set(errors)],warnings:[...new Set(warnings)],requirements:w.creative_requirements},requirements,receipt:null,fingerprint:[w.id,module,r?.id||w.revision].join("/")};
}
export function runIssue(state,w,target) {
  if(target==='script' && (w.product_workflow||w.strategy?.tier||active(state,w,'needs'))) return checks(state,w,'needs').invalid_reason;
  if(target==='production') return checks(state,w,'script').invalid_reason;
  return '';
}
export function prepare(state,w){
  const refs=(state.assets||[]).filter(a=>(w.asset_ids?.includes(a.id)||Object.values(w.creative_reference_plan||{}).some(x=>x?.reference_id===a.id))&&a.status!=='rejected'&&a.use_status!=='rejected'&&!a.rejected_at)
    .map(a=>({title:a.title,note:String(a.note||'').slice(0,1000),source_url:/^https?:\/\//i.test(a.source_url)?a.source_url:''}));
  const strategy={...w.strategy,methodIds:chooseMethods(w).map(m=>m.id)};
  if(w.module==='review')strategy.feedback=[strategy.feedback,strategy.reviewNotes].filter(Boolean).join('\n');
  const script=active(state,w,'script');
  const list=['needs','script','production','breakdown','review','ads','shop']
    .filter(m=>m!==w.module).map(m=>active(state,w,m)).filter(Boolean);
  const previous_results=list.filter(r=>r.module==='review'||!chain.includes(w.module)||chain.indexOf(r.module)<chain.indexOf(w.module))
    .map(({id,module,structured,report,summary,revision})=>({id,module,structured,report,summary,revision}));
  const {generated_frames,review_log,...safe}=w;
  const snap=matched(state,w,script)[0];
  if(w.module==='review' && snap) safe.brief=(safe.brief||'')+'\n本版发布记录（空值未知）：'+JSON.stringify(snap);
  return {work:{...safe,strategy,references:refs},previous_results};
}

function addResult(state,w,module,data){
  invalidate(state,w,module);
  w.module=module; w.status='ready';w.revision++;
  const r={...data,workId:w.id,id:uid('res-edit'),module,revision:w.revision,status:'ready',stale:false,created_at:now(),strategy:structuredClone(w.strategy||{})};
  state.results.unshift(r);
  return r;
}
function scriptText(sc){
  return ['## 当前分镜 · '+sc.duration_seconds+' 秒',...sc.shots.map(sh=>[sh.id,sh.time_range,sh.visual,sh.voiceover,sh.visible_result,sh.sfx].filter(Boolean).join(' · ')),...(sc.constraints||[])].join('\n\n');
}
export function editScript(state,w,body) {
  const old=active(state,w,'script');
  requireValue(old?.structured?.shots?.length && old.id===body.result_id,'请从当前有效版本修改脚本。');
  const sc=structuredClone(old.structured);
  const isHook=body.hook_line!=null;
  if(isHook){
    const hook=clean(body.hook_line);
    requireValue(hook && hook!==clean(sc.hook_line),'请选择另一个开头。');
    requireValue(clean(sc.shots[0].voiceover)===clean(sc.hook_line) && clean(sc.hook_line),'请先把首镜口播和开头统一。');
    const base=sc.hook_line;
    sc.shots[0].voiceover=hook;
    sc.hook_ab_variants=[{label:'上一版',hook_line:base},...(sc.hook_ab_variants||[]).filter(v=>![hook,base].includes(v.hook_line))].slice(0,4);
  } else {
    requireValue(body.shots?.length===sc.shots.length,'分镜数量已变，请重新打开。');
    sc.shots=sc.shots.map((sh,i)=>({...sh,...body.shots[i]}));
    requireValue(Number.isFinite(Number(body.seconds))&&Number(body.seconds)>0,'请填写正确的总时长。');
    sc.duration_seconds=Number(body.seconds);
    delete sc.sab;
    sc.cta_line=sc.shots.at(-1).voiceover;
  }
  sc.hook_line=sc.shots[0].voiceover;
  delete sc.director_check_60;
  if(isHook){
    requireValue(sc.shots.length>1,'请先把首句与正文拆成独立分镜。');
    const first=checkScript(sc,options(w)).shots[0];
    requireValue(first?.seconds>0 && first.seconds<=3,'首镜需独立控制在 3 秒内，先调整分镜时间。');
  }
  const r=addResult(state,w,'script',{structured:sc,method_ids:old.method_ids,mode:'manual',parent_id:old.id,
    summary:(isHook?'新开头':'修订脚本')+' · '+sc.hook_line,report:scriptText(sc),experiment_id:isHook?(old.experiment_id||old.id):undefined});
  return r;
}

export function updateDesk(state,body){
  const w=state.works.find(x=>x.id===body.id);
  const bank=state.materials ||= [];
  if(body.action==='collect'){
    const {kind,title,text,when,source,exception}=body;
    requireValue((kinds[kind]||kind==='lesson')&&[title,text,when,source].every(v=>clean(v)),'填好来源、内容和适用情境。');
    if(kind==='lesson'){
      const review=w&&active(state,w,'review');
      requireValue(review?.structured?.lesson?.text && review.strategy?.reviewEvidence?.footage && body.result_id===review.id,'需要当前版本的原片核对和候选标准。');
      requireValue(filled(exception),'请注明不适用的情况。');
    }
    if(body.result_id)requireValue(active(state,w,kind==='lesson'?'review':'breakdown')?.id===body.result_id,'只能从当前版本确认。');
    const item={id:uid('material'),kind,title,text,when,source,exception,work_id:w?.id,result_id:body.result_id,approved_at:now()};
    bank.unshift(item);return item;
  }
  requireValue(w && !['running','queued'].includes(w.status),'请先等当前任务运行完。');
  if(body.action==='edit')return editScript(state,w,body);
  if(body.action==='feedback'){
    const r=active(state,w,'script');
    requireValue(r&&r.id===body.result_id,'请关联当前脚本。');
    const snap=matched(state,w,r)[0];
    requireValue(snap||filled(body.feedback)||filled(body.reviewEvidence?.footage),'请提供评论、实拍偏差或本版发布数据。');
    w.strategy={...w.strategy,reviewEvidence:body.reviewEvidence,reviewNotes:body.feedback};
    w.module='review';w.status='draft';
    // Keep the prior review active until its replacement has actually succeeded.
  }else{
    const s=body.strategy;
    requireValue(s&&tiers[s.tier]&&s.pain,'选定人群并写下一个购买动机。');
    const selected=bank.filter(b=>body.materialIds?.includes(b.id));
    s.components=selected.filter(x=>kinds[x.kind]).slice(0,4).map(({kind,title,text,when})=>({kind,title,text,when}));
    s.lessons=selected.filter(x=>x.kind==='lesson').slice(0,3).map(x=>({text:x.text,when:x.when+'；不适用：'+x.exception}));
    requireValue(selected.length===s.components.length+s.lessons.length,'一次最多复用 4 份素材、3 条标准。');
    requireValue(s.methodIds?.length<=5 && s.methodIds.every(id=>methods.some(m=>m.id===id)),'最多选择 5 张方法卡。');
    const branch=body.action==='branch';
    const parent=active(state,w,'needs');
    const round=Number(s.round);
    if(round>1)requireValue(filled(s.feedback),'先记录上一轮观察和本轮要验证的问题。');
    if(round===3)requireValue(filled(s.stableOrders),'扩人群前请写清连续出单的时间、订单和渠道依据。');
    if(s.decision==='推进')requireValue(readyEvidence(s),'推进前请补齐依据，资料不够可选择待补证。');
    let target=w;
    if(branch){
      requireValue(s.pain!==w.strategy?.pain || s.tier!==w.strategy?.tier || round!==Number(w.strategy?.round||1),'相同动机和人群请直接改开头，或调整本轮问题。');
      const {market,platform,asset_ids,creative_requirements,brief}=w;
      const base=w.product_name||w.title;
      target={id:uid('work-live'),product_id:w.product_id||w.id,product_name:base,title:base+' · '+s.pain.slice(0,28),
        parent_id:w.id,market,platform,asset_ids,creative_requirements,brief,module:'needs',status:'draft',revision:0,product_workflow:true};
      state.works.unshift(target);
      if(parent && round===Number(w.strategy?.round||1)){
        const research=addResult(state,target,'needs',{...structuredClone(parent),inherited_from:parent.id});
        research.strategy=parent.strategy;
      }
    }else{
      const changed=['tier','pain','scene','proof','priority','sources','decision','marketSignal','round','metric','feedback','methodIds','components','lessons'].some(k=>JSON.stringify(w.strategy?.[k])!==JSON.stringify(s[k]));
      if(changed){
        invalidate(state,w,'script');
        w.module='needs';w.status=parent?'ready':'draft';
      }
    }
    if(!branch && active(state,w,'script')){
      s.reviewNotes=w.strategy?.reviewNotes;
      s.reviewEvidence=w.strategy?.reviewEvidence;
    }
    target.strategy=s;target.materialIds=body.materialIds;
    target.research_approved=s.decision==='推进';
    target.user_choices={tier_key:s.tier,tier_label:tiers[s.tier],selected_pains:[body.pain||{summary_zh:s.pain,tag:s.pain,source:s.sources,evidence_level:'人工提供'}],selected_scene:body.scene||{scene_name:s.scene}};
    target.updated_at=now();
    return target;
  }
  w.updated_at=now();return w;
}

export function snapshot(state,body) {
  const r=state.results.find(x=>x.id===body.result_id && x.module==='script' && !x.failed);
  const raw={...body,video_id:clean(body.video_id)};
  requireValue(!state.snapshots.some(x=>x.demo && x.video_id===raw.video_id),'这是演示视频 ID，请填真实发布记录。');
  requireValue(raw.video_id && raw.captured_at && Number.isFinite(Date.parse(raw.captured_at)),'请填写发布视频 ID 和采集时间。');
  if(body.result_id)requireValue(r,'请选择有效脚本版本。');
  const prev=state.snapshots.find(x=>x.video_id===raw.video_id && x.result_id && x.result_id!==r?.id);
  requireValue(!prev,'这个发布 ID 已关联其他版本，请核对。');
  const hours=raw.published_at?(Date.parse(raw.captured_at)-Date.parse(raw.published_at))/36e5:null;
  requireValue(hours===null||Number.isFinite(hours)&&hours>=0,'发布时间须早于采集时间。');
  for(const key of ['views','retention_3s','completion_rate','avg_watch_seconds','product_clicks','orders','gmv','ad_cost','blind_score_v0']){
    const v=raw[key];
    if(v==null||v===''){raw[key]=null;continue;}
    requireValue(typeof v==='number' && v>=0 && Number.isFinite(v) && (!['retention_3s','completion_rate','blind_score_v0'].includes(key)||v<=100),'请检查 '+key+'，使用非负数，百分比填 0 至 100。');
  }
  return {...raw,id:uid('snap'),demo:false,work_id:r?.workId||null,result_id:r?.id||null,window_hours:hours};
}
export function experiments(state,w,kind){
  const script=active(state,w,'script');
  if(kind==='product-tests'||!script?.experiment_id)return [];
  const id=script.experiment_id;
  const list=state.results.filter(r=>r.workId===w.id&&(r.experiment_id===id||r.id===id)).reverse();
  const variants={};
  list.forEach((r,i)=>{
    const snaps=matched(state,w,r);
    variants[String.fromCharCode(65+i)]={result_id:r.id,version_code:'v'+r.revision,label:'首句',opening_segment:r.structured.hook_line,
      reference_ids:[],publication:snaps.length?{platform:w.platform,video_id:snaps[0].video_id}:null,snapshots:snaps};
  });
  return [{id,work_id:w.id,mode:'opening_segment',revision:script.revision,is_current:true,opening_end_seconds:checkScript(script.structured,options(w)).shots[0]?.seconds,
    shared_body:script.structured.shots.slice(1).map(s=>s.voiceover||s.visual).join(' '),shared_reference_ids:[],variants,comparisons:{}}];
}
