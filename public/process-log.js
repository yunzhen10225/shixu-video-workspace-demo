import {observation} from './attribution.js';

const stages={needs:'调研',script:'脚本',production:'制作单',review:'复盘',breakdown:'拆解',ads:'投放分析',shop:'商品分析'};
export const stageName=k=>stages[k]||'作品';
export const version=r=>r?.revision!=null?'v'+r.revision:'未标版本';
export const number=v=>v==null?'未知':String(v);
const time=t=>t&&Number.isFinite(Date.parse(t))?Date.parse(t):0;
export const line=(k,v)=>v===0||v? k+' · '+v:'';
export function record(state,w,actor,title,notes=[],links={}){
  if(!w?.id)return;
  const event={id:crypto.randomUUID(),at:new Date().toISOString(),work_id:w.id,actor,title,
    notes:notes.filter(Boolean).map(String),...links};
  (state.process_events??=[]).push(event);
  return event;
}
export const byId=(state,id)=>id?state.results.find(r=>r.id===id):null;
export const receiptNotes=receipt=>receipt?[
  line('模型',receipt.model),line('用量',receipt.tokens==null?'未返回':receipt.tokens+' Token'),
  line('回执',receipt.id)
]:[];
export function snapshotNotes(s){
  const o=observation(s);
  return ['视频 '+s.video_id+' · '+(s.platform||'平台未知')+' · '+(s.account||'账号未知')+' · '+(s.traffic_source||'来源未知'),
    '播放 '+number(s.views)+' · 商品点击 '+number(s.product_clicks)+' · 订单 '+number(s.orders),
    line('来源',s.source==='manual'?'手动录入':s.source||'未记录'),
    line('发布',s.published_at),line('采集',s.captured_at),
    (o.hours!=null?'发布后 '+Math.floor(o.hours*10)/10+' 小时 · ':'')+(o.ready?'仅作观察，未证实原因':o.reason)];
}
export function sourceNotes(state,w){
  const names=(ids,list)=>(ids||[]).map(id=>list?.find(x=>x.id===id)?.title||id).join('、');
  return [line('目标',w.brief),line('市场与平台',[w.market,w.platform].filter(Boolean).join(' · ')),
    line('所选素材',names(w.asset_ids,state.assets)),line('选入的素材与经验',names(w.materialIds,state.materials))];
}
export function logDesk(state,body,item){
  const w=state.works.find(x=>x.id===body.id);
  if(!w)return;
  if(body.action==='collect'){
    const r=byId(state,body.result_id);
    record(state,w,'人工',item.kind==='lesson'?'记下待复测的做法':'收藏拆解素材',
      [item.title,item.text,line('依据',item.source),line('适用',item.when),line('反例',item.exception),r&&stageName(r.module)+' '+version(r)],
      {result_id:r?.id,material_id:item.id});
  }else if(body.action==='feedback'){
    const e=body.reviewEvidence||{};
    const snap=state.snapshots.find(x=>x.id===w.strategy?.reviewSnapshot);
    record(state,w,'人工','核对发布版本 · '+version(byId(state,body.result_id)),
      [snap?'选用视频 '+snap.video_id+' · '+snap.captured_at:'未引用发布数据',line('原片核对',e.footage),line('渠道',e.channels),line('成本',e.costs),line('观察与假设',body.feedback)],
      {result_id:body.result_id,snapshot_id:snap?.id});
  }else if(body.action==='study'){
    record(state,w,'人工','记录对照 · '+item.verdict,
      [item.title,item.observed,line('核片依据',item.source),line('其他解释',item.exception),line('下一步',item.text),line('适用范围',item.when)],
      {result_id:item.result_id,material_id:item.id,snapshot_ids:item.snapshot_ids});
  }else if(body.action==='plan'||body.action==='branch'){
    const s=item.strategy||{};
    if(item.id!==w.id)record(state,w,'人工','另开方向 · '+item.title,[line('上一轮观察',s.feedback)],{linked_work:item.id});
    const selected=(item.materialIds||[]).map(id=>state.materials?.find(x=>x.id===id)).filter(Boolean);
    record(state,item,'人工','第 '+(s.round||1)+' 轮 · '+(s.decision||'调整方向'),
      [line('动机',s.pain),line('场景',s.scene),line('优先表现',s.priority),line('出处',s.sources),line('商品事实',s.proof),
       line('渠道信号',s.marketSignal),line('上一轮观察',s.feedback),line('主要指标',s.metric),
       ...selected.map(m=>'选入「'+m.title+'」 · '+m.source)],{linked_work:item.id!==w.id?w.id:undefined,material_ids:selected.map(m=>m.id)});
    for(const m of selected){
      const origin=state.works.find(o=>o.id===m.work_id&&o.id!==item.id);
      if(origin)record(state,origin,'人工','「'+m.title+'」被选入其他方向',[item.title,'选入不代表已拍摄或有效。'],{linked_work:item.id,material_id:m.id});
    }
  }
}
export function logScript(state,w,old,r,body){
  const diff=[];
  const sc=old.structured,next=r.structured;
  if(sc.duration_seconds!==next.duration_seconds)diff.push('时长 '+sc.duration_seconds+' → '+next.duration_seconds+' 秒');
  const fields={time_range:'时间',visual:'画面',voiceover:'口播',visible_result:'可见结果',sfx:'声音'};
  next.shots.forEach((shot,i)=>{
    for(const [key,name] of Object.entries(fields)){
      const a=sc.shots[i]?.[key]||'',b=shot[key]||'';
      if(a!==b)diff.push('镜头 '+(i+1)+' '+name+' · '+(a||'空')+' → '+(b||'空'));
    }
  });
  const hook=body.hook_line!=null;
  record(state,w,'人工',(hook?body.adopted?'采用备选首句':'只换首句':'修改分镜')+' · '+version(old)+' → '+version(r),
    [...diff,line('待验证',body.reason),line('观察指标',body.metric),line('其他解释',body.alternative)],
    {result_id:r.id,parent_id:old.id,output_id:r.id,hypothesis:body.reason,metric:body.metric});
}
export function timeline(state,w){
  const entries=(state.process_events||[]).filter(x=>x.work_id===w.id);
  const seen=k=>new Set(entries.map(e=>e[k]).filter(Boolean));
  const results=seen('output_id'),snaps=seen('import_id'),materials=seen('material_id');
  const past=[];
  for(const r of state.results.filter(x=>x.workId===w.id&&!results.has(x.id))){
    if(entries.some(e=>e.parent_id&&e.result_id===r.id))continue;
    past.push({at:r.created_at,actor:r.mode==='manual'?'人工':r.model?'模型':'历史记录',
      title:stageName(r.module)+' · '+version(r)+(r.failed?' · 未完成':''),
      notes:[r.summary,line('模型',r.model),r.inherited_from?'沿用此前调研':''].filter(Boolean),result_id:r.id});
  }
  for(const s of state.snapshots.filter(x=>!x.demo&&x.work_id===w.id&&!snaps.has(x.id))){
    past.push({at:s.captured_at,actor:'历史记录',title:'采集快照 · '+version(byId(state,s.result_id)),notes:snapshotNotes(s),snapshot_id:s.id});
  }
  for(const m of (state.materials||[]).filter(x=>x.work_id===w.id&&!materials.has(x.id))){
    past.push({at:m.approved_at,actor:'历史记录',title:m.title,notes:[m.text,line('依据',m.source)].filter(Boolean)});
  }
  return [...past.reverse(),...entries].sort((a,b)=>time(a.at)-time(b.at));
}
