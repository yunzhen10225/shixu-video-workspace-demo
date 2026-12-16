import {methods,coverage,videoIndex} from './methods.js';
import {tiers,kinds,active,matched,checks,chooseMethods,experiments,pairText,reviewSnapshot} from './flow.js';
import {processDialog,comparisons,clock} from './process-view.js';
let ctx;
const h=x=>ctx.esc(String(x??''));
const button=(action,label,id='',primary=false,data='')=>`<button type="button" class="btn small ${primary?'primary':''}" data-desk="${action}" data-owner="${h(id)}" ${data}>${h(label)}</button>`;
const field=(key,title,value='',placeholder='',required=false,area=false)=>`<label class="field"><span>${h(title)}</span>${area?`<textarea rows="2" name="${key}" placeholder="${h(placeholder)}" ${required?'required':''}>${h(value)}</textarea>`:`<input name="${key}" value="${h(value)}" placeholder="${h(placeholder)}" ${required?'required':''}>`}</label>`;
const select=(key,title,items,val)=>`<label class="field"><span>${title}</span><select name="${key}">${Object.entries(items).map(([id,name])=>`<option value="${h(id)}" ${id===val?'selected':''}>${h(name)}</option>`).join('')}</select></label>`;
const form=(action,id,content,label,extra='')=>`<form class="desk" data-edit="${action}" data-owner="${h(id)}">${content}<div class="form-foot"><div class="desk-error" role="alert"></div><button class="btn" type="button" data-close>取消</button>${extra}<button type="submit" class="btn primary">${label}</button></div></form>`;
const methodCard=(m,selected)=>`<label class="method-row">${selected?`<input type="checkbox" name="methodIds" value="${m.id}" ${selected.includes(m.id)?'checked':''}>`:''}<span><strong>${h(m.title)}</strong> <small>${h(m.id)}</small><br>${h(m.rule)}<small>${h(m.when)} · ${h(m.boundary)}</small></span></label>`;
const listItems=ls=>`<ul>${ls.map(x=>`<li>${h(x)}</li>`).join('')}</ul>`;
function methodLibrary(){
  const groupNames=Object.fromEntries(coverage.groups.map(g=>[g.id,g.title+' · '+g.videos+' 条 / '+g.cards+' 卡']));
  ctx.modal('方法库',`<section class="desk"><p>${coverage.videos} 条视频分为 8 类。其中 ${coverage.sourceVideos} 条提炼出 ${coverage.cards} 张可用方法卡，另有 1 条驳回记录已排除。</p>
  <div class="desk-grid">${select('group','分类',{'':'全部分类',...groupNames},'')}${field('keyword','搜索','', '如收纳、反例、开头')}</div>
  <p data-total class="hint"></p><div data-cards></div></section>`);
  const d=document.querySelector('#dialog .desk');
  const filter=()=>{
    const group=d.querySelector('[name=group]').value,word=d.querySelector('[name=keyword]').value.trim().toLowerCase();
    const hit=m=>(!group||m.group===group)&&(!word||[...Object.values(m),groupNames[m.group].split(' · ')[0]].join(' ').toLowerCase().includes(word));
    const cards=methods.filter(hit),sources=videoIndex.filter(hit);
    d.querySelector('[data-total]').textContent=`匹配 ${cards.length} 张方法卡 · ${sources.length} 条匿名主题索引。方法需用自己的发布结果验证。`;
    d.querySelector('[data-cards]').innerHTML=cards.map(m=>methodCard(m)).join('')+`<details><summary>查看匹配的主题索引</summary>${sources.map(x=>`<p>${h(x.id)} · ${h(groupNames[x.group].split(' · ')[0])} · ${h(x.tags?.join('、'))} ${h(x.methods.join(' '))}</p>`).join('')}</details>`;
  };
  d.addEventListener('input',filter);filter();
}
function showBank(){
  const items=ctx.getState().materials||[];
  const label=m=>m.evidence==='comparison'?'复测观察 · '+m.verdict:m.evidence==='hypothesis'?'待复测':'既有记录';
  ctx.modal('素材与经验',`<section class="desk">${button('collect','添加一份素材','',true)}
    ${Object.entries({...kinds,lesson:'经验记录'}).map(([id,t])=>`<details ${items.some(m=>m.kind===id)?'open':''}><summary>${t} · ${items.filter(m=>m.kind===id).length}</summary>
    ${items.filter(m=>m.kind===id).map(m=>`<article class="method-row"><span>
      <strong>${h(m.title)}</strong> ${id==='lesson'?`<small>${h(label(m))}</small>`:''}
      ${m.observed?`<p>${h(m.observed)}</p>`:''}
      <p>${h(m.text)}</p><small>适用 · ${h(m.when)} ${m.exception?' / 反例与其他解释 · '+h(m.exception):''}<br>来源 · ${h(m.source)}</small>
      ${ctx.getState().works.some(w=>w.id===m.work_id)?button('trace','回看原作过程',m.work_id):''}</span></article>`).join('')}</details>`).join('')}</section>`);
}
function collection(w,idx,lesson=false){
  const r=w&&active(ctx.getState(),w,lesson?'review':'breakdown');
  const entry=(lesson?r?.structured?.lesson:r?.structured?.components?.[idx])||{};
  ctx.modal(lesson?'记下待复测的做法':'收藏素材',form('collect',w?.id||'',`
    <input type="hidden" name="result_id" value="${h(r?.id)}">
    ${lesson?'<input type="hidden" name="kind" value="lesson">':select('kind','类型',kinds,entry.kind)}
    ${field('title','名称',entry.title||'','如离开营地前的最后一步',true)}
    ${field('text',lesson?'下次要验证的做法':'内容',entry.text,'保留动作和情绪，不照搬商品参数',true,true)}
    ${field('when','在什么情况下使用',entry.when,'',true)}
    ${field('source',lesson?'原片时间点或观察出处':'来源和位置',lesson?'':r?w.title+' v'+r.revision:'','写清视频与时间点，或记录出处',true)}
    ${lesson?field('exception','反例或不适用情况','','',true):''}
    <p class="hint">只保存在当前浏览器。选入具体方向后，生成时才会使用。</p>`,lesson?'保存为待复测':'收藏'));
}
export function versionSelect(rid){
  const state=ctx.getState();
  return select('result_id','绑定脚本版本',{'':'暂不关联，仅保存数据',...Object.fromEntries(state.results.filter(x=>x.module==='script'&&!x.failed&&state.works.some(w=>w.id===x.workId)).map(r=>[r.id,(state.works.find(w=>w.id===r.workId)?.title||'')+' · v'+r.revision+' · '+(r.structured?.hook_line||r.summary||'').slice(0,26)]))},rid||'');
}
function direction(w,action,fromSelection){
  const state=ctx.getState(), prior=w.strategy||{}, branch=action!=='plan';
  const chosen=ctx.choices(w)||{}, pain=chosen.selected_pains?.[0],scene=chosen.selected_scene;
  const useSelection=fromSelection||!prior.pain;
  const stage=active(state,w,'needs')?.structured?.stage0_verdict;
  const round=action==='research'?'2':action==='expand'?'3':String(prior.round||1);
  const s={...prior,round,tier:useSelection?chosen.tier_key||prior.tier:prior.tier,pain:useSelection?pain?.summary_zh:prior.pain,scene:useSelection?scene?.scene_name:prior.scene};
  if(useSelection && prior.pain && prior.pain!==s.pain)Object.assign(s,{sources:'',decision:'待补证',priority:''});
  if(branch) Object.assign(s,{pain:'',priority:'',sources:'',scene:'',feedback:'',metric:'',decision:'待补证',methodIds:[]});
  if(action==='research'){
    s.pain=prior.pain||'';
    const note=(state.process_events||[]).filter(e=>e.work_id===w.id&&e.kind==='observation'&&e.result_id===active(state,w,'script')?.id).at(-1);
    s.feedback=[prior.reviewNotes,note?.notes.join('\n')].filter(Boolean).join('\n');
    s.scene=prior.scene||'';
  }
  const suggested=chooseMethods({...w,strategy:s},'script');
  const bank=state.materials||[];
  const selected=branch?[]:w.materialIds||[];
  const ordered=[...suggested,...methods.filter(m=>!suggested.includes(m))];
  const body=`<p class="hint">${branch?'保留原方向、发布记录与历史版本。新方向单独起稿。':'改变方向或依据后，下游旧稿会归档。'}${stage?' 调研建议「'+h(stage.decision)+'」 · '+h(stage.rationale):''}</p>
    <input type="hidden" name="round" value="${round}">
    ${round!=='1'?field('feedback','上轮实际观察和这次要验证的问题',s.feedback,'如点击多却没人下单，回查用户对收纳袋尺寸的顾虑',true,true):''}
    ${round==='3'?field('stableOrders','稳定出单的依据',branch?'':s.stableOrders,'时间、渠道、连续订单与异常情况',true):''}
    <h3>购买方向</h3>
    <div class="desk-grid">${select('tier','卖给谁',tiers,s.tier||'high_intent')}${field('scene','在什么情境使用',s.scene,'如雨后收营，站在后备箱旁')}</div>
    ${field('pain','为什么现在买 · 只写一个动机',s.pain,'如撤营时总塞不回收纳袋',true)}
    ${field('priority','先讲什么，再讲什么',s.priority,'如先拍收拢入袋，再拍提走')}
    <h3>判断依据</h3>
    ${field('sources','需求原话与出处',s.sources||(useSelection&&!branch&&pain?.source_url&&!pain.source_is_search&&pain.quote_original?pain.quote_original+' '+pain.source_url:''),'一行一条，保留原文和直达链接。推测不能当买家原话',false,true)}
    ${field('proof','这款商品已核实的事实与证据',s.proof,'写明能拍到的动作、实测条件或规格出处。图片不能证明承重',false,true)}
    ${field('marketSignal','竞品阶段与渠道机会',s.marketSignal,'可观察的竞争、流量、成本和反例',false,true)}
    <div class="desk-grid">${field('metric','主要观察指标',s.metric,'如同渠道 72 小时商品点击率')}${select('decision','是否继续',{'待补证':'待补证','推进':'已核实，推进','暂缓/排除':'暂缓或排除'},s.decision||'待补证')}</div>
    <details><summary>选用方法卡（最多 5 张）</summary>
      <input type="search" placeholder="搜索方法或编号" data-filter-method aria-label="搜索方法">
      <div class="method-pick">${ordered.map(m=>methodCard(m,s.methodIds||[])).join('')}</div></details>
    ${bank.length?`<details><summary>复用其他作品的素材与经验</summary>${bank.map(m=>`<label class="method-row"><input type="checkbox" name="materialIds" value="${h(m.id)}" ${selected.includes(m.id)?'checked':''}><span>${h(kinds[m.kind]||(m.evidence==='comparison'?'复测观察 · '+m.verdict:'待复测'))} · ${h(m.title)}<small>${h(m.text)} · ${h(m.when)} ${h(m.exception)} ${h(m.observed)}</small></span></label>`).join('')}</details>`:''}
    <p class="hint">运行时将向 AI 提交填写的资料和所选参考文字。仅使用可公开的内容。</p>`;
  ctx.modal((branch?'另开方向':'确认购买方向')+' · 第 '+round+' 轮',form(branch?'branch':'plan',w.id,body,'保存方向',branch?'':'<button type="submit" class="btn" value="generate">保存并写脚本</button>'));
  const f=document.querySelector('#dialog form');
  f.picked=useSelection&&!branch?{pain,scene}:{};
  f.querySelector('[data-filter-method]').oninput=e=>f.querySelectorAll('.method-pick label').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase()));
}

function revise(w,hook){
  const r=active(ctx.getState(),w,'script'), sc=r.structured;
  const content=hook?field('hook','新首句','','只替换首镜口播，正文、画面和时间保持不变',true):field('seconds','总秒数',sc.duration_seconds,'',true)+sc.shots.map((sh,i)=>`<fieldset><legend>${h(sh.id||i+1)}</legend>${field('time_range'+i,'起止时间',sh.time_range,'0–3s',true)}${field('visual'+i,'画面',sh.visual,'',true,true)}${field('voiceover'+i,'口播',sh.voiceover,'可留空',false,true)}${field('visible_result'+i,'可见结果',sh.visible_result)}${field('sfx'+i,'音效与现场声',sh.sfx,'无音效可留空')}</fieldset>`).join('');
  ctx.modal(hook?'只换前三秒':'修改分镜',form(hook?'hook':'edit',w.id,`<input type="hidden" name="result_id" value="${h(r.id)}">${content}${field('reason','想验证什么','','可留空，例如先说收纳难题，观众会不会更愿意点商品？')}${hook?field('metric','观察指标',w.strategy?.metric||'','如同来源 72 小时商品点击率')+field('alternative','还可能受什么影响','','如受众或投放时段不同'):''}<p class="hint">保留 v${r.revision}。保存后按新版本重新检查，原制作单留在历史中。</p>`,'另存为新版本'));
}
function chooseSnapshot(w,optional){
  const state=ctx.getState(),r=active(state,w,'script'),rows=matched(state,w,r);
  if(!rows.length)return '<p class="hint">没有这版的发布数据，可以先记录观察。</p>';
  return select('snapshot_id','引用哪条快照',{'':optional?'不关联发布数据':'只核对执行，不引用数据',...Object.fromEntries(rows.map(s=>[s.id,
    [s.video_id,s.account,s.traffic_source,clock(s.captured_at),s.window_hours==null?'时窗未知':Math.floor(s.window_hours*10)/10+' 小时'].filter(Boolean).join(' · ')]))},reviewSnapshot(state,w,r)?.id||'');
}
export function observe(w){
  const r=active(ctx.getState(),w,'script');
  ctx.modal('记下观察与下一步',form('observe',w.id,`<input type="hidden" name="result_id" value="${h(r?.id)}">
    ${chooseSnapshot(w,true)}
    ${field('fact','看到了什么','','只写实际发生的事',true,true)}
    ${field('source','依据在哪里','','原片秒数、评论原话或后台记录',true)}
    ${field('hypothesis','可能的解释','','没把握可留空')}
    ${field('alternative','还有什么可能','','例如投放、人群或执行差异')}
    ${field('next','下一步只做什么，怎么判断','','例如保持画面和正文，只改首句，72 小时后核对商品点击率',true,true)}
    <p class="hint">保存到本作品。回查需求时可带入这条记录，不会自动改稿。</p>`,'保存观察'));
}
function study(w,side){
  const group=experiments(ctx.getState(),w,'opening-tests')[0];
  const c=group?.comparisons[side];
  if(c?.status!=='matched_window')throw Error('请先核对两版发布数据。');
  const other=group.variants[side];
  const plan=ctx.getState().process_events?.find(e=>e.work_id===w.id&&e.output_id===other.result_id&&e.hypothesis);
  ctx.modal('记录复测判断',form('study',w.id,`<input type="hidden" name="result_id" value="${h(other.result_id)}"><input type="hidden" name="side" value="${h(side)}"><input type="hidden" name="pair" value="${h(c.snapshot_ids.join('/'))}">
    <p>${h(pairText(c))}</p><p class="hint">${h(c.reason)}</p>
    ${field('title','复测名称',w.title.slice(0,34)+' · '+group.variants.A.version_code+' 对 '+other.version_code,'',true)}
    <p>${plan?'改稿时的想法 · '+h(plan.hypothesis)+(plan.metric?' · '+h(plan.metric):''):'未记录改稿预期，只保留实际差异。'}</p>
    ${select('verdict','人工判断',{'无法判断':'无法判断',...(plan&&{'与预期一致':'与预期一致','与预期相反':'与预期相反'})},'无法判断')}
    ${field('source','核片依据','','两条视频哪个时间点有差异，是否按脚本执行',true,true)}
    ${field('exception','还有哪些解释或反例','','例如两条视频发布时段不同',true)}
    ${field('when','适用范围','','写明产品、受众和场景',true)}
    ${field('text','下一轮怎么验证','','固定什么，只改什么，观察什么',true,true)}`,'保存到素材与经验'));
}
function feedback(w){
  const state=ctx.getState(),r=active(state,w,'script'),e=w.strategy?.reviewEvidence||{};
  ctx.modal('按版本复盘',form('feedback',w.id,`<input type="hidden" name="result_id" value="${h(r.id)}">
  <p>脚本 v${r.revision} · ${h(w.title)}</p>${chooseSnapshot(w,false)}
  ${field('footage','先核原片 · 哪一秒与脚本有差异',e.footage,'记录动作、语气、镜头和还原情况',false,true)}
  ${field('feedback','再看内容 · 评论、顾虑与下一轮假设',w.strategy?.reviewNotes,'没有证据时留空',false,true)}
  ${field('channels','流量与订单来源',e.channels,'分开自然推荐、广告与商品卡',false,true)}
  ${field('costs','收入、退款与实际成本',e.costs,'含货品、履约、佣金、广告与制作费',false,true)}
  <p class="hint">提交给 AI 时只用这一版的数据。未核对的内容保留为假设。</p>`,'生成复盘'));
}
function preflight(state,w,module){
  const gate=checks(state,w,module),m=gate.metrics;
  const errors=gate.preflight.issues, warnings=gate.preflight.warnings;
  return `<div class="desk-check ${errors.length?'pending':''}"><strong>${errors.length?'修改后再继续':'计划检查通过，仍需核实实拍'}</strong>
   ${m?`<p>${m.seconds} 秒 · ${m.words} ${m.wpm==null?'字词，需试读':`词 · 每分钟 ${m.wpm} 词，上限 ${m.limit} 词`}</p>`:''}
   ${errors.length?listItems(errors):''}${warnings.length?`<details><summary>${warnings.length} 项拍摄提醒</summary>${listItems(warnings)}</details>`:''}</div>`;
}

export function renderDesk(state,w,module,r){
  const s=w.strategy||{},script=active(state,w,'script'),structured=script?.structured?.shots?.length;
  const siblings=state.works.filter(x=>x.id!==w.id&&(x.product_id||x.id)===(w.product_id||w.id));
  const attached=r?.method_ids||[];
  const refs=attached.length?attached.map(id=>methods.find(m=>m.id===id)).filter(Boolean):chooseMethods(w,module);
  const rev=r?.structured;
  const controls=!['queued','running'].includes(w.status);
  const focus=['needs','script','production','review'].includes(module);
  return `<section class="panel desk overview">
    ${focus?`<div class="desk-line"><strong>${s.pain?h(s.pain):module==='needs'?'购买方向':'尚未设定购买方向'}</strong><small>第 ${h(s.round||1)} 轮 · ${h(s.decision||'待确认')}</small></div>
     ${s.pain?`<p>${h([tiers[s.tier],s.scene,s.priority].filter(Boolean).join(' · '))}</p>`:''}
     ${siblings.length?`<div class="desk-actions">${siblings.map(x=>button('open',x.strategy?.pain||x.title,x.id)).join('')}</div>`:''}
     ${controls?`<div class="desk-actions">
       ${module==='needs'||!s.pain?button('plan',s.pain?'修改方向':'手动填写方向',w.id):''}
       ${module==='needs'&&w.research_approved&&w.module==='needs'&&checks(state,w,'needs').can_advance?button('generate','按此方向写脚本',w.id,true):''}
       ${s.pain&&module!=='needs'?`<details class="direction-actions"><summary>调整方向</summary><div>${button('plan','修改方向',w.id)}${button('branch','另开购买动机',w.id)}</div></details>`:s.pain?button('branch','另开购买动机',w.id):''}
       ${structured&&module==='script'?button('edit','修改分镜',w.id,!checks(state,w,'script').can_advance)+button('hook','只换首句',w.id):''}
       ${script&&module==='review'?button('snapshot','记录发布数据',script.id,!r&&!matched(state,w,script).length)+button('feedback','按版本复盘',w.id,!r&&!!matched(state,w,script).length):''}
       ${script&&module==='production'?button('snapshot','记录发布数据',script.id):''}
     </div>`:''}`:''}
    ${r?.inherited_from?'<p class="hint">沿用了同一商品的调研资料。当前方向与证据单独确认。</p>':''}
    ${r?.grounding_warning?`<p class="desk-error">${h(r.grounding_warning)}</p>`:''}
    ${r?.structured&&['script','production'].includes(module)?preflight(state,w,module):''}
    ${['script','review'].includes(module)?comparisons(state,w,h):''}
    ${module==='review'&&rev?.next_action?`<p>建议下一步 · ${h(({research:'回查需求',script:'修改脚本',pause:'暂停并补证'})[rev.next_action]||'核对依据')}</p>`:''}
    ${module==='review'&&rev?`<div class="desk-actions">${button('research','第 2 轮 · 回查需求',w.id)}${button('expand','第 3 轮 · 扩人群',w.id)}${rev.lesson?.text&&r.strategy?.reviewEvidence?.footage?button('lesson','记为待复测',w.id):''}</div>${rev.lesson?.text?`<p>待验证的做法 · ${h(rev.lesson.text)}</p>`:''}`:''}
    ${module==='breakdown'&&Array.isArray(rev?.components)?rev.components.map((x,i)=>`<div class="method-row"><span><strong>${h(kinds[x.kind])} · ${h(x.title)}</strong><br>${h(x.text)}</span>${button('component','收藏',w.id,false,'data-index="'+i+'"')}</div>`).join(''):''}
    <details><summary>${attached.length?(r?.mode==='manual'?'原稿使用的方法':'本轮提供给 AI 的方法'):'建议参考'} · ${refs.length} 张</summary>${refs.map(m=>methodCard(m)).join('')}<div class="desk-actions">${button('methods','全部方法')}${button('bank','素材与经验')}</div></details>
  </section>`;
}
export function initDesk(context){
  ctx=context;
  document.addEventListener('change',async e=>{
    const input=e.target;
    const id=input.dataset.compareWork;
    if(!id)return;
    const inDialog=!!input.closest('dialog');
    try{
      await ctx.api('/desk','POST',{action:'pickVideo',id,result_id:input.dataset.result,video_id:input.value});
      await ctx.refresh();
      if(inDialog)processDialog(ctx,ctx.getState().works.find(w=>w.id===id));
    }catch(error){ctx.toast(error.message)}
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-desk]'); if(!b)return;
    const {desk:a,owner:id,index}=b.dataset,w=ctx.getState().works.find(w=>w.id===id);
    try{
      if(a==='methods')return methodLibrary();
      if(a==='bank')return showBank();
      if(a==='open')return await ctx.openWork(id);
      if(a==='trace')return processDialog(ctx,w);
      if(a==='observe')return observe(w);
      if(a==='study')return study(w,index);
      if(a==='snapshot')return ctx.snapshot(id);
      if(a==='collect'||a==='component'||a==='lesson')return collection(w,index,a==='lesson');
      if(a==='feedback')return feedback(w);
      if(a==='edit'||a==='hook')return revise(w,a==='hook');
      if(a==='generate'){
        b.disabled=true;
        await ctx.api('/works/'+id+'/advance-and-run','POST',{target_module:'script'});
        return await ctx.openWork(id);
      }
      if(w)direction(w,a==='selected'?'plan':a,a==='selected');
    }catch(err){b.disabled=false;ctx.toast(err.message);}
  });
  document.addEventListener('submit',async e=>{
    const f=e.target,action=f.dataset.edit;
    if(!action)return;
    e.preventDefault();
    const id=f.dataset.owner,fd=new FormData(f),v=Object.fromEntries([...fd].map(([k,x])=>[k,x.trim()]));
    const send=data=>ctx.api('/desk','POST',{action,id,...data});
    const run=e.submitter?.value==='generate';
    const submitters=[...f.querySelectorAll('button[type=submit]')];
    submitters.forEach(b=>b.disabled=true);
    try{
      let next=id;
      if(['collect','observe','study'].includes(action))await send(v);
      if(action==='edit'){
        const shots=[...f.querySelectorAll('fieldset')].map((_,i)=>Object.fromEntries(['time_range','visual','voiceover','visible_result','sfx'].map(k=>[k,v[k+i]])));
        await send({result_id:v.result_id,seconds:v.seconds,shots,reason:v.reason});
      }
      if(action==='hook')await ctx.api('/works/'+id+'/adopt-hook','POST',{result_id:v.result_id,hook_line:v.hook,reason:v.reason,metric:v.metric,alternative:v.alternative});
      if(action==='feedback'){
        const {footage,channels,costs,feedback,result_id}=v;
        await send({snapshot_id:v.snapshot_id,reviewEvidence:{footage,channels,costs},feedback,result_id});
        await ctx.api('/works/'+id+'/run','POST',{});
      }
      if(action==='plan'||action==='branch'){
        if(run&&v.decision!=='推进')throw Error('请核实需求与商品事实，选择推进。资料不够时可先保存方向。');
        const {pain,scene}=f.picked;
        delete v.materialIds;
        const result=await send({strategy:{...v,methodIds:fd.getAll('methodIds')},materialIds:fd.getAll('materialIds'),
          pain:pain?.summary_zh===v.pain?pain:undefined,scene:scene?.scene_name===v.scene?scene:undefined});
        next=result.id;
        if(run)await ctx.api('/works/'+next+'/advance-and-run','POST',{target_module:'script'});
      }
      document.querySelector('#dialog').close();
      if(action==='observe'||action==='study'){
        await ctx.refresh();processDialog(ctx,ctx.getState().works.find(x=>x.id===id));
      }else if(action==='collect'){await ctx.refresh();ctx.toast('已保存到素材与经验');if(!id)showBank();}
      else await ctx.openWork(next);
    }catch(err){f.querySelector('[role=alert]').textContent=err.message;}
    finally{submitters.forEach(b=>b.disabled=false);}
  });
}
