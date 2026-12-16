import './demo-adapter.js';
import {initDesk,renderDesk,versionSelect} from './desk.js';
import {matched,active,checks} from './flow.js';
import {integrationView,initIntegrations} from '/integrations.js';
import {supervisionView,gateButton,initSupervision} from '/supervision.js';
import { creativeWorkPanel, initCreativeWorkflow } from '/creative-workflow.js';
import { productFlowPanel, initProductFlow } from '/product-workflow.js';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={home:'M3 10 12 3l9 7v10H3Z M9 20v-7h6v7',library:'M4 5h16v15H4Z M7 2h10 M8 15l3-3 3 3 2-2 2 3',tasks:'M5 4h14v17H5Z M9 2h6v4H9Z M8 10h8 M8 14h5',chart:'M4 3v17h17 M8 15l4-5 4 2 5-7',settings:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',plus:'M12 5v14 M5 12h14',search:'M20 20l-5-5 M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0',arrow:'M5 12h14 M14 7l5 5-5 5',file:'M6 3h8l4 4v14H6Z M14 3v5h4 M9 12h6 M9 16h6',play:'m9 5 11 7-11 7Z',check:'m5 12 4 4L19 6',bell:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5Z M10 21h4',leaf:'M20 3C7 2 2 8 6 15c6 7 15 1 14-12Z M5 20 16 8',link:'m10 13 4-4 M7 15l-1 1a3 3 0 0 1-4-4l5-5a3 3 0 0 1 4 0 M13 9l1-1a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]||paths.file}"/></svg>`;
let state=null, route='home', selected=null, search='', category='', methodFilter='', taskGroup='all', taskSub='all', taskSort='recent', taskSearch='', viewingStageByWork={}, needsChoicesByWork={}, polling=false, pendingStateRefresh=false;
const statusText={draft:'待开始',queued:'已排队',running:'执行中',waiting_user:'等你回答',ready:'结果待核查',cancelled:'已暂停'};
async function downloadScript(button) {
  button.disabled = true;
  try {
    const workId = encodeURIComponent(button.dataset.workId);
    const runId = encodeURIComponent(button.dataset.exportScript);
    const response = await fetch(`/api/works/${workId}/scripts/${runId}/export`);
    if (!response.ok) throw Error((await response.json()).error || '脚本导出失败');
    const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = filename || `script-run-${runId}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally {
    button.disabled = false;
  }
}
const moduleName=id=>state.modules.find(m=>m.id===id)?.name||id;
const when=t=>t?new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
const size=n=>n>1048576?`${(n/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(n/1024))} KB`;
const badge=(status,label)=>`<span class="badge ${esc(status)}">${esc(label||statusText[status]||status)}</span>`;
const originNames={unknown:'来源未知',original_photo:'原始照片',original_video:'原始视频',generated:'生成素材',document:'文档／笔记'};
const usableAsset=a=>!['rejected','superseded','disabled'].includes(String(a.use_status||'').toLowerCase())&&!/reject|supersed/i.test(String(a.verification||''));
const assetVerificationText=a=>String(a.use_status||'').toLowerCase()==='superseded'||/supersed/i.test(String(a.verification||''))?'已替换':!usableAsset(a)?'已停用':'已登记 · 待核查';
const creativeRequirements=w=>({...{max_duration_seconds:30,language:'en-US',max_wpm:180},...state.creative_policy?.defaults,...w?.creative_requirements});
const methodRuntimeAvailable=()=>Boolean(state?.method_catalog&&Array.isArray(state.method_catalog.units)&&state.method_catalog.units.length&&state.method_catalog.routes);
const changeScopes=[['full','新稿或结构改写'],['copy','局部文案'],['visual','局部画面'],['continuation','续段接续']];
const scopeName=value=>changeScopes.find(([id])=>id===value)?.[1]||value||'新稿或结构改写';
const videoAssets=()=>state.assets.filter(a=>usableAsset(a)&&['.mp4','.mov','.webm','.m4v','.avi','.mkv'].includes(String(a.extension||'').toLowerCase()));
const lastFrameAssets=sourceId=>{const source=state.assets.find(a=>a.id===sourceId);return source?state.assets.filter(a=>usableAsset(a)&&['.png','.jpg','.jpeg','.webp'].includes(String(a.extension||'').toLowerCase())&&a.lineage?.kind==='actual_last_frame'&&a.lineage?.method==='ffmpeg_last_frame'&&a.lineage?.source_asset_id===sourceId&&Boolean(source.sha256)&&a.lineage?.source_sha256===source.sha256):[];};
function assetOptions(assets,value,placeholder){const selected=String(value||''),missing=selected&&!assets.some(a=>a.id===selected);return `<option value="" ${!selected?'selected':''}>${esc(placeholder)}</option>${missing?`<option value="${esc(selected)}" selected>${esc(state.assets.find(a=>a.id===selected)?.title||selected)} · 当前不可用，请重选</option>`:''}${assets.map(a=>`<option value="${esc(a.id)}" ${a.id===selected?'selected':''}>${esc(a.title)}</option>`).join('')}`;}
function methodRouteText(module,scope){const routes=state.method_catalog?.routes?.[module],units=routes?.[scope]||routes?.full;if(!Array.isArray(units)||!units.length)return '';return '本轮读取：'+units.map(id=>state.method_catalog?.units?.find(u=>u.id===id)?.name||id).join('、');}
function syncWorkScope(){
 const form=$('#work-form');if(!form)return;
 const isBreakdown=form.elements.module.value==='breakdown';
 const hintText=form.querySelector('[data-breakdown-input-hint]');hintText.hidden=!isBreakdown;
 const ready=methodRuntimeAvailable(),scope=form.elements.change_scope.value,isContinuation=scope==='continuation',fields=form.querySelector('[data-continuation-fields]');
 form.elements.change_scope.disabled=!ready;form.elements.affected_shot_ids.disabled=!ready;form.elements.affected_shot_ids.required=ready&&['copy','visual'].includes(scope);fields.hidden=!isContinuation;
 for(const name of ['source_video_asset_id','last_frame_asset_id','continuation_mode']){form.elements[name].disabled=!ready;form.elements[name].required=ready&&isContinuation;}
 form.querySelector('[data-method-runtime-warning]').hidden=ready;
 const methods=form.querySelector('[data-method-route]');methods.textContent=ready?methodRouteText(form.elements.module.value,scope):'';methods.hidden=!methods.textContent;
 const sourceId=form.elements.source_video_asset_id.value,frames=lastFrameAssets(sourceId),hint=form.querySelector('[data-continuation-hint]');hint.textContent=!sourceId?'选择前段源视频及其宿主提取的实际末帧；保存时会一并关联到本任务。':frames.length?'保存时会关联所选视频与末帧；提帧来源不代表动作、画面或接缝已经验收。':'当前源视频没有可用的匹配末帧。请先在“接入与规则”提取实际末帧，再回来选择。';
}
function workPayload(form,fd){
 const current=state.works.find(w=>w.id===form.dataset.id),data={title:fd.get('title'),brief:fd.get('brief'),module:fd.get('module'),asset_ids:fd.getAll('asset'),creative_requirements:{...creativeRequirements(current),max_duration_seconds:Number(fd.get('max_duration_seconds')),language:String(fd.get('language')||'').trim(),max_wpm:Number(fd.get('max_wpm'))}};
 if(!methodRuntimeAvailable())return data;
 const scope=String(fd.get('change_scope')??current?.change_scope??'full'),affected=fd.has('affected_shot_ids')?[...new Set(String(fd.get('affected_shot_ids')||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean))]:current?.affected_shot_ids||[];
 let continuation=null;
 if(scope==='continuation'){
  continuation={...(current?.continuation||{}),mode:String(fd.get('continuation_mode')??current?.continuation?.mode??'continuous'),source_video_asset_id:String(fd.get('source_video_asset_id')??current?.continuation?.source_video_asset_id??''),last_frame_asset_id:String(fd.get('last_frame_asset_id')??current?.continuation?.last_frame_asset_id??'')};
  if(!videoAssets().some(a=>a.id===continuation.source_video_asset_id))throw Error('请选择当前可用的前段源视频。');
  if(!lastFrameAssets(continuation.source_video_asset_id).some(a=>a.id===continuation.last_frame_asset_id))throw Error('请选择与源视频指纹匹配、由宿主提取的实际末帧。');
  if(!['continuous','cut'].includes(continuation.mode))throw Error('请选择接续方式。');
 }
 if(['copy','visual'].includes(scope)&&!affected.length)throw Error('局部修改请填写受影响镜号，例如S2, S3。');
 return {...data,change_scope:scope,affected_shot_ids:affected,continuation,asset_ids:[...new Set([...data.asset_ids,...(continuation?[continuation.source_video_asset_id,continuation.last_frame_asset_id]:[])])]};
}
const empty=(text,ic='file')=>`<div class="empty">${icon(ic)}${esc(text)}</div>`;
async function api(path,method='GET',body){const r=await fetch('/api'+path,{method,headers:{'content-type':'application/json','x-video-ops':'1'},...(body!==undefined?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error||'请求失败');return data;}
function toast(text){$('#toast').textContent=text;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4500);}
function safeUrl(u){const s=String(u||'').trim();return /^https?:\/\//i.test(s)?s:'';}
function md(text){return String(text||'').split('\n').map(line=>{let e=esc(line).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a class="sx-inline-link" href="$2" target="_blank" rel="noopener noreferrer">$1 ↗</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,'$1<a class="sx-inline-link" href="$2" target="_blank" rel="noopener noreferrer">$2 ↗</a>').replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');if(/^###\s/.test(line))return `<h3>${e.replace(/^###\s/,'')}</h3>`;if(/^##?\s/.test(line))return `<h2>${e.replace(/^##?\s/,'')}</h2>`;if(/^>\s?/.test(line))return `<blockquote>${e.replace(/^>\s?/,'')}</blockquote>`;if(/^[-*]\s/.test(line))return `<p class="sx-md-li">• ${e.slice(2)}</p>`;if(!line.trim())return '';return `<p>${e}</p>`;}).join('');}
function buildScriptTextForEval(r){
 if(r?.structured?.kind==='script'){
  const sc=r.structured,lines=[];
  if(sc.hook_line)lines.push(`Hook: ${sc.hook_line}`);
  (sc.shots||[]).forEach((s,i)=>{
   lines.push(`[${s.time_range||`Shot ${i+1}`} | ${s.id||`S${i+1}`}]`);
   if(s.visual)lines.push(`Visual: ${s.visual}`);
   if(s.voiceover)lines.push(`VO: ${s.voiceover}`);
   if(s.visible_result)lines.push(`Proof: ${s.visible_result}`);
   if(s.sfx)lines.push(`SFX: ${s.sfx}`);
  });
  if(sc.cta_line)lines.push(`CTA: ${sc.cta_line}`);
  if(lines.length)return lines.join('\n');
 }
 return String(r?.report||'');
}
function extractVoiceoverText(r){
 if(r?.structured?.kind==='script'){
  const vos=(r.structured.shots||[]).map(s=>String(s.voiceover||'').trim()).filter(Boolean);
  if(vos.length)return vos.join('\n\n');
  const fallback=[r.structured.hook_line,r.structured.cta_line].filter(Boolean);
  if(fallback.length)return fallback.join('\n\n');
 }
 const raw=String(r?.report||'');
 const voLines=raw.split('\n').map(l=>l.trim()).filter(l=>/^(VO|口播|旁白)[\s(（:：]/i.test(l)).map(l=>l.replace(/^(VO|口播|旁白)[^:：]*[:：]\s*/i,''));
 return voLines.length?voLines.join('\n\n'):raw;
}
async function copyTextToClipboard(text){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return;}catch{}}
 const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
 document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();
}
function evBadgeClass(level){
 const s=String(level||'').toLowerCase();
 if(/高|强|直接|verified|high|strong|a级/.test(s))return 'high';
 if(/低|弱|假设|推断|low|weak|c级/.test(s))return 'low';
 return 'mid';
}
function renderLoadingSkeleton(w){
 const modMeta={
  needs:{title:'正在联网检索海外痛点与反证…',desc:`正在实时检索 ${esc(w.market||'目标市场')} · ${esc(w.platform||'目标平台')} 的真实买家讨论、竞品差评与目标国实景图，并自动挂载可点击溯源链接。`},
  script:{title:'正在按 SAB 与单变量 A/B 规则生成分镜脚本…',desc:'正在继承已确认的 L1–L5 人群、真实场景与 SAB 边界，生成 0–3 秒主开头、2 组单变量 A/B 备选开头与逐镜物理证明。'},
  production:{title:'正在细化景别运镜与 4 项原生感拍摄标准…',desc:'正在评估 AI 实景合成 vs 实拍路径，细化每镜景别、运镜、自然光与桌面道具清单。'},
  review:{title:'正在做内容问题排查与 GMV Max 留砍决策…',desc:'正在按 388 条视频复盘法拆解素材类型、受众范围、点击/留存信号与最小变量迭代方案。'},
  breakdown:{title:'正在拆解对标视频的跑量结构与原生感…',desc:'正在从核心钩子、内容结构、人群定位与产品呈现 4 个维度拆解可复用元素。'}
 }[w.module]||{title:'正在运行 AI 分析并整理结构化结果…',desc:'结果完成后会自动置顶呈现在此处，无需手动刷新。'};
 return `<section class="panel sx-skeleton-card"><div class="sx-skel-head"><div class="sx-skel-title"><span class="loading-dot"></span><strong>${modMeta.title}</strong></div><button type="button" class="btn small danger" data-cancel="${esc(w.id)}">暂停任务</button></div><p class="sx-skel-desc">${modMeta.desc}</p><div class="sx-skel-grid"><div class="sx-skel-box"><div class="sx-shimmer w40"></div><div class="sx-shimmer w90"></div><div class="sx-shimmer w70"></div></div><div class="sx-skel-box"><div class="sx-shimmer w50"></div><div class="sx-shimmer w85"></div><div class="sx-shimmer w60"></div></div></div><div class="sx-skel-bar"><div class="sx-shimmer w100"></div></div></section>`;
}
const TIER_LABELS={high_intent:'🔥 强需求主动找品（割草）',hesitant:'🤔 犹豫型买家（破疑）',latent:'🌱 无意识潜在人群（破圈）'};
function getNeedsChoices(w,s){
 const wid=w?.id||'';
 const pains=Array.isArray(s?.pains)?s.pains:[];
 const scenes=Array.isArray(s?.real_scenes)?s.real_scenes:[];
 if(!needsChoicesByWork[wid]){
  needsChoicesByWork[wid]={
   tier:w?.user_choices?.tier_key||'high_intent',
   painIndices:pains.length?[Math.max(0,pains.findIndex(p=>p.summary_zh===w.strategy?.pain))]:[],
   sceneIndex:Math.max(0,scenes.findIndex(s=>s.scene_name===w.strategy?.scene))
  };
 }
 const ch=needsChoicesByWork[wid];
 ch.painIndices=(ch.painIndices||[]).filter(i=>i>=0&&i<pains.length);
 if(!ch.painIndices.length&&pains.length)ch.painIndices=[0];
 if(ch.sceneIndex<0||ch.sceneIndex>=scenes.length)ch.sceneIndex=0;
 return ch;
}
function buildNeedsChoicesPayload(w){
 const needsStruct=(state?.results||[]).find(r=>!r.stale&&r.workId===w?.id&&r.structured?.kind==='needs')?.structured;
 if(!needsStruct)return null;
 const ch=getNeedsChoices(w,needsStruct);
 const l2=needsStruct.audience?.l2_tiers||{};
 const pains=Array.isArray(needsStruct.pains)?needsStruct.pains:[];
 const scenes=Array.isArray(needsStruct.real_scenes)?needsStruct.real_scenes:[];
 const pickedPains=ch.painIndices.map(i=>pains[i]).filter(Boolean).map(p=>({...p}));
 const pickedScene=scenes[ch.sceneIndex]||null;
 return {
  tier_key:ch.tier,
  tier_label:TIER_LABELS[ch.tier]||ch.tier,
  tier_desc:l2[ch.tier]||'',
  selected_pains:pickedPains,
  selected_scene:pickedScene?{scene_name:pickedScene.scene_name,usage_context:pickedScene.usage_context,visual_details:pickedScene.visual_details}:null
 };
}
function renderNeedsStructured(s,r,w,isLatest){
 const pains=Array.isArray(s.pains)?s.pains:[];
 const scenes=Array.isArray(s.real_scenes)?s.real_scenes:[];
 const ch=getNeedsChoices(w,s);
 const sab=s.sab||{};
 const s0=s.stage0_verdict||null;
 const aud=s.audience||null;
 const counters=Array.isArray(s.counterexamples)?s.counterexamples.filter(Boolean):[];
 const sources=Array.isArray(s.grounded_sources)?s.grounded_sources.filter(x=>safeUrl(x?.url)):[];
 const metaChips=[s.market||w.market,s.platform||w.platform,s.routing?.category?`品类：${s.routing.category}`:''].filter(Boolean).map(t=>`<span class="sx-meta-chip">${esc(t)}</span>`).join('');
 const s0Html=(s0&&(s0.decision||s0.rationale))?`<div class="sx-stage0-bar ${s0.decision!=='推进'?'stop':'go'}" style="margin-bottom:16px"><div class="sx-stage0-pills"><span class="sx-stage0-decision">${s0.decision==='推进'?'✅':'待补证'===s0.decision?'◷':'⛔'} ${esc(s0.decision||'待补证')}</span>${s0.competitor_stage?`<span class="sx-platform-pill">竞品：${esc(s0.competitor_stage)}</span>`:''}${s0.dividend_type?`<span class="sx-platform-pill">${esc(s0.dividend_type)}</span>`:''}</div><p class="sx-stage0-reason">${esc(s0.rationale||'—')}</p></div>`:'';
 const l2=aud?.l2_tiers||null;
 const r3=aud?.readiness_3q||null;
 const tierHtml=l2?`<div class="sx-section"><div class="sx-sec-title"><span>① 选定目标人群（单选）</span><small>${esc(aud.core_persona||'点卡片切换本条视频要打的人群')}</small></div><div class="sx-sab-grid">${[['high_intent','🔥 强需求（割草）',l2.high_intent],['hesitant','🤔 犹豫型（破疑）',l2.hesitant],['latent','🌱 潜在人群（破圈）',l2.latent]].map(([k,label,desc])=>{const on=ch.tier===k;return `<button type="button" class="sx-sab-card sx-pickable ${on?'selected':''}" data-pick-tier="${k}" data-work-id="${esc(w.id)}"><div class="sx-pick-head"><span class="sx-sab-k">${label}</span><span class="sx-pick-badge ${on?'on':''}">${on?'✓ 已选':'点击选择'}</span></div><p>${esc(desc||'—')}</p></button>`;}).join('')}</div></div>`:(aud?.core_persona?`<div class="sx-section"><div class="sx-sec-title"><span>① 核心目标人群</span></div><div class="sx-subcard info"><p><strong>${esc(aud.core_persona)}</strong></p>${aud.l1_trigger?`<p style="margin-top:4px">${esc(aud.l1_trigger)}</p>`:''}</div></div>`:'');
 const painsHtml=pains.length?`<div class="sx-section"><div class="sx-sec-title"><span>② 选择一个购买动机（已选 ${ch.painIndices.length}/${pains.length}）</span><small>其他动机可单独起稿</small></div><div class="sx-pain-grid">${pains.map((p,idx)=>{const url=safeUrl(p.source_url);const isSearch=Boolean(p.source_is_search);const on=ch.painIndices.includes(idx);return `<article class="sx-pain-card sx-pickable-card ${on?'selected':'unselected'}" data-toggle-pain="${idx}" data-work-id="${esc(w.id)}" role="button" tabindex="0"><div class="sx-pain-top"><span class="sx-pain-tag">${esc(p.tag||'买家痛点')}</span><div class="sx-pain-badges">${p.evidence_level?`<span class="sx-ev-badge ${evBadgeClass(p.evidence_level)}">${esc(p.evidence_level)}</span>`:''}${p.source_platform?`<span class="sx-platform-pill">${esc(p.source_platform)}</span>`:''}</div></div>${p.quote_original?`<blockquote class="sx-quote">${esc(p.quote_original)}</blockquote>`:''}<p class="sx-pain-summary">${esc(p.summary_zh||'')}</p><div class="sx-pain-foot sx-pain-foot-between"><span class="sx-pick-badge ${on?'on':''}">${on?'☑ 已选入脚本':'☐ 点击加入'}</span>${url?`<a class="sx-source-btn ${isSearch?'is-search':''}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${isSearch?'🔍 搜原帖 ↗':'🔗 来源 ↗'}</a>`:''}</div></article>`;}).join('')}</div></div>`:'';
 const hasSab=sab.situation||sab.product_action||sab.user_benefit||sab.boundary;
 const sabHtml=hasSab?`<div class="sx-section"><div class="sx-sec-title"><span>③ SAB 脚本主线</span><small>先场景共鸣 → 再亮产品 → 再给结果</small></div><div class="sx-sab-grid"><div class="sx-sab-card"><span class="sx-sab-k">S · 场景（不讲产品）</span><p>${esc(sab.situation||'—')}</p></div><div class="sx-sab-card"><span class="sx-sab-k">A · 优势（产品动作）</span><p>${esc(sab.product_action||'—')}</p></div><div class="sx-sab-card"><span class="sx-sab-k">B · 利益（用户结果）</span><p>${esc(sab.user_benefit||'—')}</p></div></div>${sab.boundary?`<div class="sx-boundary-alert"><strong>🚫 红线：</strong><span>${esc(sab.boundary)}</span></div>`:''}</div>`:'';
 const deepBlocks=[
  aud?.l1_trigger?`<div class="sx-subcard info"><h4>触发瞬间</h4><p>${esc(aud.l1_trigger)}</p></div>`:'',
  aud?.l3_objections?.length?`<div class="sx-subcard warn"><h4>买前顾虑（实拍证据）</h4><ul>${aud.l3_objections.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'',
  aud?.l4_native_voice?.length?`<div class="sx-subcard info"><h4>老外地道原话</h4><ul>${aud.l4_native_voice.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'',
  counters.length?`<div class="sx-subcard warn"><h4>反证与不买原因</h4><ul>${counters.map(x=>`<li>${esc(typeof x==='string'?x:(x.text||x.summary||JSON.stringify(x)))}</li>`).join('')}</ul></div>`:''
 ].filter(Boolean);
 const deepFold=(deepBlocks.length||sources.length||r3)?`<details class="sx-fold" style="margin-top:16px"><summary><span>🔎 展开深度调研依据（顾虑 · 原话 · 反证 · 溯源）</span><small>${sources.length?`${sources.length} 条外链`:'详情'}</small></summary><div class="sx-fold-body">${deepBlocks.length?`<div class="sx-two-col">${deepBlocks.join('')}</div>`:''}${r3&&(r3.who||r3.why_now||r3.how_prove)?`<div class="sx-readiness-box"><strong>✅ 开拍准入 3 问</strong><div class="sx-sab-grid" style="margin-top:8px"><div class="sx-sab-card"><strong>卖给谁</strong><p>${esc(r3.who||'—')}</p></div><div class="sx-sab-card"><strong>为什么现在买</strong><p>${esc(r3.why_now||'—')}</p></div><div class="sx-sab-card"><strong>怎么拍才信服</strong><p>${esc(r3.how_prove||'—')}</p></div></div></div>`:''}${sources.length?`<div class="sx-sources-list" style="margin-top:12px">${sources.map(src=>`<a class="sx-source-chip" href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer"><span>${esc(src.title||src.url)}</span><span class="sx-ext">↗</span></a>`).join('')}</div>`:''}</div></details>`:'';
 const pickedSceneName=scenes[ch.sceneIndex]?.scene_name||'';
 const choiceSummary=`${(TIER_LABELS[ch.tier]||'强需求').replace(/（.*?）/,'')} · ${ch.painIndices.length} 个痛点${pickedSceneName?` · 场景：${pickedSceneName}`:''}`;
 const ctaHtml=(isLatest&&!['running','queued'].includes(w.status))?`<div class="sx-locked-summary"><strong>当前选择</strong><span>${esc(choiceSummary)}</span></div><div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-desk="selected" data-owner="${esc(w.id)}">确认方向与证据</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">↻ 重新调研</button></div>`:'';
 const rawFold=r.report?`<details class="sx-raw-fold"><summary>查看原始 Markdown 文字稿</summary><div class="report">${md(r.report)}</div></details>`:'';
 return `${metaChips?`<div class="sx-meta-strip">${metaChips}</div>`:''}${s0Html}${tierHtml}${painsHtml}${sabHtml}${ctaHtml}${deepFold}${rawFold}`;
}
function renderScriptStructured(s,r,w,isLatest){
 const shots=Array.isArray(s.shots)?s.shots:[];
 const constraints=Array.isArray(s.constraints)?s.constraints.filter(Boolean):[];
 const metaChips=[s.language?`🌐 ${s.language}`:'',s.duration_seconds?`⏱ ${s.duration_seconds}s`:'',w.market,w.platform].filter(Boolean).map(t=>`<span class="sx-meta-chip">${esc(t)}</span>`).join('');
 const hcHtml=(s.hook_line||s.cta_line)?`<div class="sx-hook-cta"><div class="sx-hc-box hook"><span class="sx-hc-label">⚡ 0–3s 本版开头</span><p>${esc(s.hook_line||'—')}</p></div><div class="sx-hc-box cta"><span class="sx-hc-label">🎯 CTA 收口</span><p>${esc(s.cta_line||'—')}</p></div></div>`:'';
 const abVars=Array.isArray(s.hook_ab_variants)?s.hook_ab_variants.filter(v=>v?.hook_line):[];
 const abHtml=abVars.length?`<div class="sx-section"><div class="sx-sec-title"><span>🧪 单变量 A/B 开头组</span><small>固定正文，仅换前 3s</small></div><div class="sx-two-col">${abVars.map((v,idx)=>{const isAdopted=String(s.hook_line||'').trim()===String(v.hook_line||'').trim();return `<div class="sx-subcard info ${isAdopted?'selected':''}"><div class="sx-pain-top" style="margin-bottom:6px"><strong>${esc(v.label||`变体 ${idx+1}`)}</strong><span class="sx-platform-pill">${esc(v.mechanism||'A/B 开头')}</span></div><blockquote class="sx-quote" style="margin-bottom:6px">${esc(v.hook_line)}</blockquote>${v.target_shift?`<p style="margin:0 0 8px;font-size:12px;color:#4f6052">${esc(v.target_shift)}</p>`:''}<div class="sx-ab-actions"><button type="button" class="sx-mini-btn ${isAdopted?'accent':''}" ${!isLatest||r.stale?'disabled':''} data-adopt-variant="${idx}" data-result-id="${esc(r.id)}" data-work-id="${esc(w.id)}">${isAdopted?'✓ 当前已采用':'✓ 设为正式开头'}</button><button type="button" class="sx-mini-btn" data-eval-variant="${idx}" data-result-id="${esc(r.id)}" data-work-id="${esc(w.id)}">🧪 盲评</button><button type="button" class="sx-mini-btn" data-copy-text="${esc(v.hook_line)}" data-copy-label="备选开头">📋 复制</button></div></div>`;}).join('')}</div></div>`:'';
 const sab=s.sab||{};
 const sabMini=(sab.situation||sab.product_action||sab.user_benefit)?`<div class="sx-sab-mini"><span><b>S:</b> ${esc(sab.situation||'—')}</span><span><b>A:</b> ${esc(sab.product_action||'—')}</span><span><b>B:</b> ${esc(sab.user_benefit||'—')}</span></div>`:'';
 const shotsHtml=shots.length?`<div class="sx-section"><div class="sx-sec-title"><span>🎬 SAB 分镜执行表</span><small>共 ${shots.length} 镜</small></div><div class="sx-shot-wrap"><table class="sx-shot-table"><thead><tr><th style="width:112px">镜号 & SAB</th><th style="width:30%">动作画面</th><th style="width:32%">口播 VO</th><th>可见证明 & 音效</th></tr></thead><tbody>${shots.map((sh,i)=>`<tr><td><span class="sx-shot-id">${esc(sh.id||`S${i+1}`)}</span>${sh.sab_layer?` <span class="badge ready">${esc(sh.sab_layer)}</span>`:''}<div class="sx-shot-time">${esc(sh.time_range||'—')}</div></td><td>${esc(sh.visual||'—')}</td><td class="sx-vo-cell">${esc(sh.voiceover||'—')}</td><td><div class="sx-proof-txt">${esc(sh.visible_result||'—')}</div>${sh.sfx?`<span class="sx-sfx-tag">🔊 ${esc(sh.sfx)}</span>`:''}</td></tr>`).join('')}</tbody></table></div></div>`:`<div class="report">${md(r.report)}</div>`;
 const d60=s.director_check_60;
 const hasCheck=Boolean(d60&&(d60.hook_verdict||d60.audience_verdict||d60.pain_verdict));
 const checkFold=(hasCheck||constraints.length)?`<details class="sx-fold" style="margin-top:14px"><summary><span>🔎 展开脚本自检与合规红线</span><small>${constraints.length?`${constraints.length} 条约束`:'3 项自检'}</small></summary><div class="sx-fold-body">${hasCheck?`<div class="sx-sab-grid"><div class="sx-sab-card"><strong>① 开头留人</strong><p>${esc(d60.hook_verdict||'—')}</p></div><div class="sx-sab-card"><strong>② 人群精准度</strong><p>${esc(d60.audience_verdict||'—')}</p></div><div class="sx-sab-card"><strong>③ 痛点真实度</strong><p>${esc(d60.pain_verdict||'—')}</p></div></div>`:''}${constraints.length?`<div class="sx-constraints" style="margin-top:10px">${constraints.map(c=>`<span class="sx-constraint-tag">${esc(c)}</span>`).join('')}</div>`:''}</div></details>`:'';
 const ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-eval-result="${esc(r.id)}" data-work-id="${esc(w.id)}">🧪 送入 7 维盲评</button>${isLatest&&!['running','queued'].includes(w.status)?`<button type="button" class="btn sx-cta-sec" ${checks(state,w,'script').can_advance?'':'disabled title="请先处理上方分镜问题"'} data-advance-run="${esc(w.id)}" data-target-module="production">🎥 下一步：制作准备 →</button>`:''}<button type="button" class="btn sx-cta-sec" data-copy-vo="${esc(r.id)}">📋 复制口播</button><button type="button" class="btn sx-cta-sec" data-export-script="${esc(r.id)}" data-work-id="${esc(w.id)}">⬇ 下载</button>${isLatest&&!['running','queued'].includes(w.status)?`<button type="button" class="btn" data-run="${esc(w.id)}">↻ 重写</button>`:''}</div>`;
 const rawFold=r.report?`<details class="sx-raw-fold"><summary>查看原始 Markdown</summary><div class="report">${md(r.report)}</div></details>`:'';
 return `${metaChips?`<div class="sx-meta-strip">${metaChips}</div>`:''}${hcHtml}${abHtml}${sabMini}${shotsHtml}${ctaHtml}${checkFold}${rawFold}`;
}
function renderGenericStructured(s,r,w,isLatest){
 const secs=Array.isArray(s.sections)?s.sections:[];
 const nextMod=state.modules.find(m=>m.id===w.module)?.next;
 const nextName=nextMod?moduleName(nextMod):'';
 const isProd=r.module==='production'||s.kind==='production';
 const isReview=r.module==='review'||s.kind==='review';
 const gridHtml=secs.length?`<div class="sx-sec-grid">${secs.map(sec=>`<div class="sx-sec-card"><h4>${esc(sec.title||'要点')}</h4><ul>${(sec.bullets||[]).map(b=>{const canGenFrame=isProd&&isLatest&&checks(state,w,'production').can_advance&&active(state,w,'script')?.structured?.shots?.some(sh=>String(b).split(/[\s：:，,。\[【]/).includes(sh.id));return `<li><span>${esc(b)}</span>${canGenFrame?` <button type="button" class="sx-mini-btn accent" style="margin-left:6px;vertical-align:middle" data-gen-frame="${esc(w.id)}" data-frame-cue="${esc(String(b).slice(0,180))}">✨ 生成此镜首帧</button>`:''}</li>`;}).join('')}</ul></div>`).join('')}</div>`:`<div class="report">${md(r.report)}</div>`;
 let ctaHtml='';
 if(isLatest&&!['running','queued'].includes(w.status)){
  if(isProd){
   const scriptRes=(state.results||[]).find(x=>x.workId===w.id&&x.module==='script'&&!x.stale&&!x.failed)||r;
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-eval-result="${esc(scriptRes.id)}" data-work-id="${esc(w.id)}">🧪 送入 7 维盲评</button><button type="button" class="btn sx-cta-sec" data-desk="feedback" data-owner="${esc(w.id)}">核对原片与发布数据</button><button type="button" class="btn" data-run="${esc(w.id)}">↻ 重新生成</button></div>`;
  }else if(isReview){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-advance-run="${esc(w.id)}" data-target-module="script">结合本次复盘重写脚本</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">↻ 重新复盘</button></div>`;
  }else if(nextMod){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-advance-run="${esc(w.id)}" data-target-module="${esc(nextMod)}">✨ 进入「${esc(nextName)}」 →</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">↻ 重新运行</button></div>`;
  }
 }
 return `${gridHtml}${ctaHtml}`;
}
function renderLegacyResult(r,w,isLatest){
 const text=String(r.report||'');
 const isLong=text.length>560;
 const previewText=isLong?text.slice(0,480).replace(/\n+[^\n]*$/,'')+'\n…':text;
 const bodyHtml=isLong?`<div class="sx-legacy-preview report">${md(previewText)}</div><details class="sx-md-fold"><summary>展开完整文字分析（共 ${text.length} 字）</summary><div class="report">${md(text)}</div></details>`:`<div class="report">${md(text)}</div>`;
 let ctaHtml='';
 if(isLatest&&r.status==='ready'&&!['running','queued'].includes(w.status)){
  if(r.module==='script'){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-eval-result="${esc(r.id)}" data-work-id="${esc(w.id)}">🧪 一键送入 7 维防污染盲评</button><button type="button" class="btn sx-cta-sec" data-copy-vo="${esc(r.id)}">📋 复制纯文本口播稿</button><button type="button" class="btn sx-cta-sec" data-export-script="${esc(r.id)}" data-work-id="${esc(w.id)}">⬇ 下载执行脚本</button></div>`;
  }else if(r.module==='needs'&&w.module==='needs'){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-desk="selected" data-owner="${esc(w.id)}">确认方向与证据</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">↻ 重新检索</button></div>`;
  }
 }
 return `${bodyHtml}${ctaHtml}`;
}
function renderResultCard(r,w,{isLatest=false}={}){
 const st=r.structured;
 let inner='';
 if(st?.kind==='needs')inner=renderNeedsStructured(st,r,w,isLatest);
 else if(st?.kind==='script')inner=renderScriptStructured(st,r,w,isLatest);
 else if(st&&Array.isArray(st.sections)&&st.sections.length)inner=renderGenericStructured(st,r,w,isLatest);
 else inner=renderLegacyResult(r,w,isLatest);
 const modePill=r.mode==='manual'?'<span class="sx-mode-pill">人工修订</span>':['live_ai','live_llm'].includes(r.mode)?'<span class="sx-mode-pill live">AI 生成</span>':r.mode==='sandbox_fallback'?'<span class="sx-mode-pill">沙盒回退</span>':'';
 return `<section class="panel ${isLatest?'sx-result-hero':'sx-result-archived'}"><div class="result-head"><div><div class="sx-result-title-row"><h3>${esc(r.summary||'本轮执行结果')}</h3>${modePill}</div><small>${esc(moduleName(r.module))} · v${r.revision} · ${when(r.created_at)}${r.latency_ms?` · ${(r.latency_ms/1000).toFixed(1)}s`:''}</small></div>${r.failed?'未完成':badge(r.stale?'muted':'ready',r.stale?'旧版本归档':isLatest?'最新结果':'历史版本')}</div>${r.breakdown_input?`<p class="hint">输入范围：${r.breakdown_input.image_asset_ids.length?`已附 ${r.breakdown_input.image_asset_ids.length} 张静帧；`:'无静帧；'}执行器未播放原视频、未听音。</p>`:''}${inner}${r.next&&!st?`<div class="note">下一步：${esc(r.next)}</div>`:''}</section>`;
}
function shell(content){const waiting=state.cards.filter(c=>c.state==='open').length;const activeWork=selected?state.works.find(w=>w.id===selected):state.works[0];const footMarket=[activeWork?.market,activeWork?.platform].filter(Boolean).join(' · ')||'出海短视频 · 多市场';const nav=[['home','home','工作台'],['library','library','素材库'],['tasks','tasks','作品任务'],['diagnosis','chart','复盘与诊断'],['settings','settings','接入与规则']];return `<div class="layout"><aside class="sidebar"><div class="brand"><div class="brand-mark">拾</div><div><strong>拾序</strong><small>VIDEO WORKSPACE</small></div></div><nav class="nav">${nav.map(([r,ic,title])=>`<button data-route="${r}" class="${route===r?'active':''}">${icon(ic)}${title}${r==='tasks'&&waiting?`<span class="count">${waiting}</span>`:''}</button>`).join('')}</nav><div class="sidebar-foot"><div><span class="online-dot"></span>云端沙盒 · 免登录可交互</div><div class="sx-foot-meta">${esc(footMarket)} · ${state.works.length} 作品</div><div class="sx-foot-actions"><button type="button" class="sx-foot-btn" onclick="window.__shixuDemo?.openArchModal()">🏛 架构</button><button type="button" class="sx-foot-btn" onclick="window.__shixuDemo?.resetSandbox()">↺ 重置</button></div></div></aside><main class="main"><header class="topbar"><div class="breadcrumb">工作空间 &nbsp;/&nbsp; <b>${nav.find(n=>n[0]===route)?.[2]||'作品详情'}</b></div><div class="top-right"><span class="date">${new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'})}</span><button class="btn small" data-new-product>${icon('plus')}新建产品</button><div class="avatar">我</div></div></header><div class="page">${content}</div></main></div>`;}
function heading(title,desc,action=''){return `<div class="heading"><div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`;}
function matchWorkSnapshot(w){
 return matched(state,w,active(state,w,'script'))[0]||null;
}
function classifyWork(w){
 const results=(state?.results||[]).filter(r=>r.workId===w.id&&!r.stale&&!r.failed);
 const snap=matchWorkSnapshot(w);
 const isActive=['queued','running','waiting_user'].includes(w.status);
 let group='in_progress', sub='draft', subLabel='草稿 / 待开始', subs=[];
 if(snap){
  group='reviewed';
  const full=snap.window_hours>=72;
  sub=full?'window':'early';
  subs=[sub];
  subLabel=full?'已满 72 小时':'观察中 · 窗口不足';
 }else if(!isActive&&w.status!=='draft'&&['script','production','score'].includes(w.module)&&results.some(r=>r.module===w.module)&&(!active(state,w,'script')?.structured||checks(state,w,w.module).can_advance)){
  group='awaiting_data';
  sub=(w.module==='production'||w.module==='score')?'prod_done':'script_done';
  subs=[sub];
  subLabel=sub==='prod_done'?'制作单已生成':'脚本已完成';
 }else{
  group='in_progress';
  if(isActive){sub='running';subLabel='AI 执行中 / 待确认';}
  else if(w.status==='draft'||results.length===0){sub='draft';subLabel='草稿 / 待开始';}
  else{sub='needs';subLabel=w.module==='needs'?'需求调研中':moduleName(w.module)+' · 待核实';}
  subs=[sub];
 }
 const groupMeta={
  in_progress:{label:'进行中',cls:'in-progress',icon:'📝'},
  awaiting_data:{label:'已完成 · 待数据',cls:'awaiting',icon:'✅'},
  reviewed:{label:'已关联数据',cls:'reviewed',icon:'⭐'}
 }[group];
 const perfScore=snap?.window_hours>=72&&snap.views>0&&snap.product_clicks!=null?snap.product_clicks/snap.views:-1;
 let stepDone=0, progressLabel='草稿 · 待开始';
 if(group==='reviewed'){stepDone=4;progressLabel='已关联发布数据';}
 else if(sub==='prod_done'){stepDone=3;progressLabel='制作准备完成 (3/4)';}
 else if(sub==='script_done'){stepDone=2;progressLabel='脚本已完成 (2/4)';}
 else if(sub==='needs'){stepDone=1;progressLabel='需求调研中 (1/4)';}
 else if(sub==='running'){stepDone=w.module==='production'?3:w.module==='script'?2:1;progressLabel=`${moduleName(w.module)}执行中 (${stepDone}/4)`;}
 else{stepDone=0;progressLabel='草稿 · 待开始 (0/4)';}
 return {group,groupMeta,sub,subs,subLabel,snap,resultsCount:results.length,perfScore,stepDone,progressLabel};
}
function workRow(w){
 const c=classifyWork(w);
 const marketChip=[w.market,w.platform].filter(Boolean).join(' · ');
 const metricPills=[];
 if(c.snap?.retention_3s!=null)metricPills.push(`<span class="sx-metric-pill ">3s留存 ${esc(c.snap.retention_3s)}%</span>`);
 if(c.snap?.blind_score_v0!=null)metricPills.push(`<span class="sx-metric-pill ">盲评 ${esc(c.snap.blind_score_v0)}分</span>`);
 if(c.snap?.completion_rate!=null)metricPills.push(`<span class="sx-metric-pill">完播 ${esc(c.snap.completion_rate)}%</span>`);
 const progDots=[1,2,3,4].map(n=>`<i class="${n<=c.stepDone?'on':''}"></i>`).join('');
 const perfTag=c.group==='reviewed'?`<span class="sx-group-tag reviewed">⭐ ${esc(c.subLabel)}</span>`:'';
 const rightBadge=c.group==='reviewed'&&w.status==='ready'?badge('ready','已关联数据'):badge(w.status);
 return `<div class="work-row sx-work-row" tabindex="0" role="button" data-work="${w.id}"><div class="work-icon">${icon(w.module==='review'||c.snap?'chart':'file')}</div><div class="work-info"><div class="sx-work-title-line"><strong>${esc(w.title)}</strong><span class="sx-group-tag ${c.groupMeta.cls}">${c.groupMeta.icon} ${esc(c.progressLabel)}</span>${perfTag}${marketChip?`<span class="sx-market-mini">${esc(marketChip)}</span>`:''}</div><div class="sx-work-sub-line"><span class="sx-mini-progress" title="流程进度：调研 → 脚本 → 制作 → 复盘">${progDots}</span><small>${esc(moduleName(w.module))} · v${w.revision} · ${c.resultsCount?`${c.resultsCount} 轮结果 · `:''}${when(w.updated_at)}</small>${metricPills.length?`<div class="sx-task-metrics">${metricPills.join('')}</div>`:''}</div></div>${rightBadge}${icon('arrow')}</div>`;
}
function card(c){return `<article class="attention-card"><h3>${icon('bell')} ${esc(c.title)}</h3><p>${esc(c.text)}</p><div class="card-actions">${c.state==='open'?c.options.map((o,i)=>`<button class="btn small ${i===0?'primary':''}" data-answer="${c.id}" data-choice="${i}">${esc(o)}</button>`).join(''):badge('muted',c.state==='decided'?'已回答，等待接续':'已处理')}</div>${c.workId?`<button class="small-link" data-work="${esc(c.workId)}">查看关联作品 →</button>`:''}</article>`;}
function assetFileUrl(a){
 const id=typeof a==='string'?a:a?.id;
 if(!id)return '';
 const inline=state?.demo_meta?.asset_data_map?.[id];
 if(inline?.dataUrl)return inline.dataUrl;
 const mapped=state?.demo_meta?.asset_file_map?.[id];
 if(mapped)return mapped;
 if(state?.demo_meta)return '';
 return `/api/assets/${encodeURIComponent(id)}/file`;
}
function assetCards(assets){return assets.length?`<div class="asset-grid">${assets.map(a=>{const url=assetFileUrl(a);const isImg=['.png','.jpg','.jpeg','.webp','.gif'].includes(a.extension);return `<article class="asset" tabindex="0" role="button" data-asset="${a.id}"><div class="asset-preview">${isImg&&url?`<img loading="lazy" src="${esc(url)}" alt="${esc(a.title)}">`:icon(a.extension==='.mp4'?'play':isImg?'library':'file')}<span class="asset-type">${esc(state.categories[a.category])}</span></div><div class="asset-body"><h3>${esc(a.title)}</h3><div class="asset-meta"><span>${size(a.size)}</span><span>${esc(assetVerificationText(a))}</span></div><div class="asset-tags">${a.tags.slice(0,3).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div></div></article>`;}).join('')}</div>`:empty('还没有符合条件的素材。可以导入文件，或保存一条原始证据。','library');}
function home(){const open=state.cards.filter(c=>c.state==='open'), active=state.works.filter(w=>['queued','running'].includes(w.status));return heading('把想法，接成下一步。','从真实需求到视频，再让反馈回到创作。')+`<section class="hero"><div><div class="eyebrow">FROM EVIDENCE TO CREATIVE</div><h2>每一条视频，都有依据。<br>每一次反馈，都能接着往下走。</h2><p>整理素材、选择购买任务、运行文字分析，集中处理需要你决定的问题。</p><div class="card-actions" style="margin-top:14px"><button type="button" class="btn primary small" data-new-product>＋ 新建产品开始真实流程</button><button type="button" class="btn small" onclick="window.__shixuDemo?.openEvalModal()">🧪 体验 7 维防污染盲评</button><button type="button" class="btn small" data-desk="methods">方法库 · 388 条视频</button></div></div><div class="hero-art"><div class="hero-tile">${icon('library')}</div><div class="hero-tile">${icon('play')}</div><div class="hero-tile">${icon('chart')}</div></div></section><div class="stats">${[['素材沉淀',state.assets.length,'原件、参考与方法记录','library','library'],['作品任务',state.works.length,'每个版本保留来源与结果','tasks','tasks'],['正在推进',active.length,active.length?'正在执行或等待领取':'当前没有正在执行的任务','play','tasks-active'],['需要你处理',open.length,open.length?'回答后接回原任务':'没有待回答的问题','bell','tasks']].map(([label,n,sub,ic,navTarget])=>`<button type="button" class="stat sx-stat-btn" ${navTarget==='tasks-active'?'data-home-stat="in_progress"':`data-route="${navTarget}"`}><div class="stat-top">${label}${icon(ic)}</div><strong>${n}</strong><small>${sub}</small></button>`).join('')}</div><div class="grid2"><section><div class="section-heading"><h2>最近的作品</h2><button class="small-link" data-route="tasks">全部任务 →</button></div><div class="panel flush">${state.works.slice(0,4).map(workRow).join('')||empty('从一个具体的购买问题开始。')}</div><div class="section-heading"><h2>常用素材</h2><button class="small-link" data-route="library">进入素材库 →</button></div>${assetCards(state.assets.filter(a=>a.category==='product').slice(0,3))}</section><aside><div class="section-heading"><h2>需要你处理</h2><span class="hint">本地卡片</span></div>${open.length?open.slice(0,3).map(card).join(''):`<div class="panel">${empty('暂时没有待处理问题。','check')}</div>`}<div class="section-heading"><h2>最近动态</h2></div><div class="panel">${state.activity.slice(0,5).map(a=>`<div class="activity"><div>${esc(activityName(a))}<small>${when(a.created_at)}</small></div></div>`).join('')||empty('操作记录会保留在这里。')}</div></aside></div><div class="section-heading"><h2>一条作品的能力模块</h2><span class="hint">点击模块快速发起对应任务</span></div><div class="modules">${state.modules.map(m=>`<button type="button" class="module sx-module-btn" data-home-module="${esc(m.id)}">${icon(m.id==='review'||m.id==='ads'?'chart':m.id==='production'?'play':'file')}<h3>${esc(m.name)}</h3><p>${esc(m.description)}</p>${badge(m.available?'ready':'muted',m.available?'可运行':'执行待接入')}</button>`).join('')}</div>`;}
function activityName(a){return {'asset.imported':'新素材已入库','work.created':'创建了作品任务','work.queued':'任务进入执行队列','work.result':'收到一轮文字结果','work.revised':'更新了任务版本','work.failed':'本轮执行未完成，已保留进度','card.answered':'回答已接回原任务','snapshot.imported':'导入了一份数据快照','work.cancelled':'任务已暂停'}[a.type]||a.type;}
function library() {
  const query = search.toLocaleLowerCase();
  const matchesText = asset => !query || [asset.title, asset.note, ...asset.tags].join(' ').toLocaleLowerCase().includes(query);
  const matches = state.assets.filter(matchesText);
  const creative = [['all', '全部方法'], ...Object.entries(state.creative_method_roles ?? {})];
  const methods = matches.filter(asset => usableAsset(asset) && asset.method_roles?.length);
  const assets = methodFilter ? methods.filter(asset => methodFilter === 'all' || asset.method_roles.includes(methodFilter))
    : matches.filter(asset => !category || asset.category === category);
  return heading('素材库', '', `<div class="card-actions"><button class="btn" data-desk="methods">方法库</button><button class="btn" data-desk="bank">素材与标准</button>
    <button class="btn" data-action="import">导入素材</button>
    <button class="btn primary" data-action="capture-reference">${icon('plus')}收藏创作参考</button></div>`) +
    `<div class="toolbar"><div class="search">${icon('search')}<input id="asset-search" placeholder="搜索作品、开头、镜头或标签" value="${esc(search)}" aria-label="搜索素材"></div>
      <span class="hint">${assets.length} 份素材</span></div>
      <div class="filters" role="group" aria-label="创作方法库">${creative.map(([key, label]) =>
        `<button class="filter ${methodFilter === key ? 'active' : ''}" aria-pressed="${methodFilter === key}" data-method-filter="${esc(key)}">${esc(label)}</button>`).join('')}</div>
      ${methodFilter ? `<div class="filters"><button class="filter" data-category="">返回全部素材</button></div>`
        : `<div class="filters">${[['','全部素材'],...Object.entries(state.categories)].map(([key,label]) =>
          `<button class="filter ${category === key ? 'active' : ''}" data-category="${esc(key)}">${esc(label)}</button>`).join('')}</div>`}
      ${assetCards(assets)}`;
}
function tasks(){
 const q=taskSearch.trim().toLocaleLowerCase();
 const items=state.works.filter(w=>!q||[w.title,w.strategy?.pain,w.brief,w.market,w.platform,moduleName(w.module)].join(' ').toLocaleLowerCase().includes(q)).map(w=>({w,c:classifyWork(w)}));
 const countGroup=g=>g==='all'?items.length:items.filter(x=>x.c.group===g).length;
 const majorTabs=[
  ['all','全部任务',''],
  ['in_progress','进行中 / 草稿','📝'],
  ['awaiting_data','已完成 · 待数据反馈','✅'],
  ['reviewed','已关联数据','⭐']
 ];
 const subDefsByGroup={
  all:[['all','全部小类'],['draft','草稿 / 待开始'],['needs','需求调研中'],['script_done','脚本已完成'],['prod_done','景别/制作已完成'],['window','已满 72 小时'],['early','窗口不足']],
  in_progress:[['all','全部进行中'],['draft','草稿 / 待开始'],['needs','需求调研中'],['running','AI 执行中 / 待确认']],
  awaiting_data:[['all','全部待反馈'],['script_done','脚本已完成（待拍/待发）'],['prod_done','景别/制作已完成（待发）']],
  reviewed:[['all','全部已关联'],['window','已满 72 小时'],['early','窗口不足或未知']]
 };
 const groupItems=taskGroup==='all'?items:items.filter(x=>x.c.group===taskGroup);
 const subDefs=subDefsByGroup[taskGroup]||subDefsByGroup.all;
 const countSub=s=>s==='all'?groupItems.length:groupItems.filter(x=>x.c.subs.includes(s)).length;
 let filtered=taskSub==='all'?groupItems:groupItems.filter(x=>x.c.subs.includes(taskSub));
 filtered=[...filtered].sort((a,b)=>taskSort==='best'
  ? (b.c.perfScore-a.c.perfScore)||(new Date(b.w.updated_at||0)-new Date(a.w.updated_at||0))
  : (new Date(b.w.updated_at||0)-new Date(a.w.updated_at||0)));
 const groupHint={
  all:'每个方向单独管理，发布数据只关联到对应的脚本版本。',
  in_progress:'尚未走完脚本/制作流程的任务（草稿、需求调研中或 AI 正在执行）。',
  awaiting_data:'脚本或分镜制作已完成，等待上线发布并导入 72h 数据快照进行复盘。',
  reviewed:'按最新快照显示，数据窗口从发布时间起算。不同账号和渠道的表现仅供参考。'
 }[taskGroup]||'';
 const hasFilter=Boolean(q||taskGroup!=='all'||taskSub!=='all');
 const emptyTasksHtml=`<div class="empty">${icon('file')}<div>当前筛选下没有匹配的作品任务。</div>${hasFilter?'<div style="margin-top:10px"><button type="button" class="btn small" data-reset-task-filters>重置全部筛选</button></div>':''}</div>`;
 return heading('作品任务','按购买方向查看脚本、制作和数据。',`<button class="btn primary" data-new-product>${icon('plus')}新建产品</button> <button class="btn" data-action="new">其他任务</button> ${state.modules.some(m=>m.id==='breakdown')?'<button class="btn" data-action="new-breakdown">拆解海外视频</button>':''}`)
  +`<div class="toolbar sx-task-search"><div class="search">${icon('search')}<input id="task-search" placeholder="搜索作品名称、市场、平台或卖点关键词…" value="${esc(taskSearch)}" aria-label="搜索作品任务">${taskSearch?'<button type="button" class="sx-clear-btn" data-clear-task-search aria-label="清空搜索">×</button>':''}</div><span class="hint">显示 ${filtered.length} / ${state.works.length} 条任务</span></div>`
  +`<div class="sx-task-tabs" role="tablist" aria-label="任务大类">${majorTabs.map(([id,label,ic])=>`<button type="button" class="sx-task-tab ${taskGroup===id?'active':''}" data-task-group="${id}">${ic?`<span>${ic}</span>`:''}<span>${label}</span><b>${countGroup(id)}</b></button>`).join('')}</div>`
  +`<div class="sx-task-subbar"><div class="sx-task-subs" role="group" aria-label="任务小类">${subDefs.map(([id,label])=>{const cnt=countSub(id);return `<button type="button" class="filter ${taskSub===id?'active':''}" data-task-sub="${id}">${label} <span class="sx-sub-cnt">${cnt}</span></button>`;}).join('')}</div><div class="sx-task-sort"><button type="button" class="filter ${taskSort==='recent'?'active':''}" data-task-sort="recent">按更新时间</button><button type="button" class="filter ${taskSort==='best'?'active':''}" data-task-sort="best">按 72h 以上点击率</button></div></div>`
  +`<p class="hint" style="margin:0 0 12px">${esc(groupHint)}</p>`
  +`<div class="panel flush">${filtered.map(x=>workRow(x.w)).join('')||emptyTasksHtml}</div>`;
}
function renderVideoAside(w,reports,cards){
 const needsStruct=reports.find(r=>!r.stale&&!r.failed&&r.structured?.kind==='needs')?.structured||null;
 const scenes=Array.isArray(needsStruct?.real_scenes)?needsStruct.real_scenes:[];
 const missing=Array.isArray(needsStruct?.missing_materials)?needsStruct.missing_materials.filter(Boolean):[];
 const l5=needsStruct?.audience?.l5_native_aesthetics||'';
 const assets=w.asset_ids.map(k=>state.assets.find(a=>a.id===k)).filter(Boolean);
 const scenesBlock=scenes.length
  ? scenes.map((sc,idx)=>{
     const refUrl=safeUrl(sc.ref_search_url);
     const imgs=(Array.isArray(sc.preview_images)?sc.preview_images:[]).filter(img=>safeUrl(img?.thumb));
     const ch=getNeedsChoices(w,needsStruct);
     const on=ch.sceneIndex===idx;
     const photosHtml=imgs.length?`<div class="sx-scene-photos">${imgs.map(img=>`<button type="button" class="sx-scene-photo" data-lightbox-src="${esc(safeUrl(img.thumb))}" data-lightbox-title="${esc(sc.scene_name||'目标国家实景底图')}" data-lightbox-url="${esc(safeUrl(img.url)||safeUrl(img.thumb))}" title="点击放大查看实景底图"><img loading="lazy" src="${esc(safeUrl(img.thumb))}" alt="${esc(sc.scene_name||'实景底图')}" onerror="const btn=this.closest('.sx-scene-photo');const wrap=btn?.parentElement;if(btn)btn.remove();if(wrap&&!wrap.children.length)wrap.remove();"><span>🔍 ${esc(img.source||'实景')}</span></button>`).join('')}</div>`:'';
     return `<article class="sx-video-scene-card sx-pickable-card ${on?'selected':''}" data-pick-scene="${idx}" data-work-id="${esc(w.id)}" role="button" tabindex="0">${photosHtml}<div class="sx-pain-top"><span class="sx-pain-tag">${esc(sc.scene_name||'本土实景底图')}</span><span class="sx-pick-badge ${on?'on':''}">${on?'✓ 已选作主场景':'点击选中'}</span></div>${sc.usage_context?`<p class="sx-pain-summary"><strong>使用场景：</strong>${esc(sc.usage_context)}</p>`:''}${sc.visual_details?`<p class="sx-pain-summary"><strong>环境细节：</strong>${esc(sc.visual_details)}</p>`:''}<div class="sx-pain-foot">${refUrl?`<a class="sx-source-btn is-search" href="${esc(refUrl)}" target="_blank" rel="noopener noreferrer">🖼 搜更多该国实景底图 ↗</a>`:''}</div></article>`;
    }).join('')
  : `<div class="sx-video-empty"><p>运行「需求与人群调研」后，这里会自动沉淀<strong>目标国家真实实景图</strong>，直接作为后续垫图合成与图生视频的底图依据（从调研进入脚本后也会一直保留在这里对照）。</p></div>`;
 const l5Block=l5?`<div class="sx-subcard warn" style="margin-top:12px"><h4>🎨 原生感置景与避坑约束</h4><p>${esc(l5)}</p></div>`:'';
 const missingBlock=missing.length?`<div class="sx-subcard info" style="margin-top:12px"><h4>📦 待补实拍与产品素材</h4><ul>${missing.map(x=>`<li>${esc(typeof x==='string'?x:(x.text||x.summary||JSON.stringify(x)))}</li>`).join('')}</ul></div>`:'';
 const imgAssets=assets.filter(a=>['.png','.jpg','.jpeg','.webp','.gif'].includes(String(a.extension||'').toLowerCase())&&assetFileUrl(a));
 const docAssets=assets.filter(a=>!imgAssets.includes(a));
 const imgGridHtml=imgAssets.length?`<div class="sx-ref-img-grid">${imgAssets.map(a=>{const u=assetFileUrl(a);return `<button type="button" class="sx-scene-photo" data-lightbox-src="${esc(u)}" data-lightbox-title="${esc(a.title)}" title="点击放大查看产品参考图"><img loading="lazy" src="${esc(u)}" alt="${esc(a.title)}"><span>🔍 ${esc(a.title)}</span></button>`;}).join('')}</div>`:'';
 const frames=Array.isArray(w.generated_frames)?w.generated_frames:[];
 const currentScript=active(state,w,'script');
 const chForFrame=needsStruct?getNeedsChoices(w,needsStruct):{sceneIndex:0};
 const activeScene=scenes[chForFrame.sceneIndex]||scenes[0]||null;
 const firstProdImg=imgAssets[0]||null;
 const frameReadyLine=`实景底图：${activeScene?.scene_name||'自动匹配'}${activeScene?.preview_images?.length?' ✓':''} ｜ 产品图：${firstProdImg?'已上传 ✓':'未上传（按品名融合）'}`;
 const framesHtml=frames.length?`<div class="sx-gen-frames">${frames.map((f,i)=>`<div class="sx-gen-frame-item"><button type="button" class="sx-scene-photo" data-lightbox-src="${esc(f.dataUrl)}" data-lightbox-title="${esc(`${w.title} · 合成首帧 #${i+1}`)}" title="点击高清放大"><img src="${esc(f.dataUrl)}" alt="合成首帧"><span>${f.script_id&&f.script_id===currentScript?.id?'本版':f.script_id?'历史版本':'未绑定脚本'} · 合成首帧 #${i+1}</span></button><div class="sx-gen-frame-foot"><small>${esc(f.scene_name||'实景融合')}${f.used_scene_image&&f.used_product_image?' · 双图融合':''}</small><a class="sx-mini-btn" href="${esc(f.dataUrl)}" download="${esc((w.title||'frame').replace(/[^\w\u4e00-\u9fa5-]+/g,'_'))}_frame_${i+1}.png">⬇ 下载</a></div></div>`).join('')}</div>`:'';
 const frameGenBlock=`<div class="sx-frame-gen-box"><div class="sx-sec-title" style="margin:0 0 8px"><span>✨ 视频首帧图合成（Gemini 实时生图）</span><small>实景底图 + 产品图</small></div><p class="hint" style="margin:0 0 10px">${esc(frameReadyLine)}</p><button type="button" class="btn primary small" style="width:100%" data-gen-frame="${esc(w.id)}">✨ 用已选实景底图 + 产品图，合成视频首帧图</button>${framesHtml}</div>`;
 const assetsBlock=`<div class="panel" style="margin-top:14px"><div class="section-heading" style="margin-top:0"><h2>📷 产品参考图 / 已关联素材</h2><button class="small-link" data-action="edit" data-id="${w.id}">管理素材</button></div>${imgGridHtml}${docAssets.map(a=>`<div class="activity"><button class="small-link" data-asset="${a.id}">${esc(a.title)}</button></div>`).join('')}${!assets.length?'<p class="hint" style="margin:6px 0 0">尚未上传产品图；可在「新建产品」时直接上传，或点右上角「管理素材」关联，供后续图生视频作产品参考。</p>':''}</div>`;
 const prodBtn=(w.module==='script'&&checks(state,w,'script').can_advance&&!['running','queued'].includes(w.status))?`<div style="margin-top:14px"><button type="button" class="btn sx-cta-sec" style="width:100%" data-advance-run="${esc(w.id)}" data-target-module="production">🎥 进入制作准备：细化景别与运镜 →</button></div>`:'';
 const auditFold=`<details class="sx-fold" style="margin-top:14px"><summary><span>🔒 高级审计与门禁</span><small>可选 · 合规留档</small></summary><div class="sx-fold-body">${gateButton(w,esc)}<div class="metadata" style="margin-top:12px"><div><label>任务编号</label><p>${esc(w.id)}</p></div></div></div></details>`;
 return `${cards.map(card).join('')}<div class="sx-col-banner video"><span>🎬 后续做视频区</span><small>真实实景底图 · 首帧合成 · 产品素材</small></div><section class="panel sx-video-panel">${frameGenBlock}<div class="sx-sec-title" style="margin-top:16px"><span>🏡 ③ 选择主实景底图</span><small>${scenes.length?`共 ${scenes.length} 组 · 点卡片选中`:'调研后自动抓图'}</small></div><div class="sx-video-scene-stack">${scenesBlock}</div>${l5Block}${missingBlock}${prodBtn}</section>${assetsBlock}${auditFold}`;
}
function detail(){
 const w=state.works.find(w=>w.id===selected);
 if(!w)return tasks();
 const reports=state.results.filter(r=>r.workId===w.id);
 const cards=state.cards.filter(c=>c.workId===w.id&&c.state==='open');
 const isRunning=['queued','running'].includes(w.status);
 const viewStage=viewingStageByWork[w.id]||w.module;
 const stageResult=active(state,w,viewStage)||null;
 const latest=reports.find(r=>!r.stale&&!r.failed)||null;
 const focusedResult=stageResult;
 const error=reports.find(r=>r.module===viewStage&&!r.stale);
 const history=reports.filter(r=>r.id!==focusedResult?.id);
 const modAvailable=Boolean(state.modules.find(m=>m.id===w.module)?.available);
 const viewModAvailable=Boolean(state.modules.find(m=>m.id===viewStage)?.available);
 const subLine=[w.market,w.platform,moduleName(w.module),`v${w.revision}`,when(w.updated_at)].filter(Boolean).join(' · ');
 const isPreviewingOther=viewStage!==w.module;
 const stageBanner=isPreviewingOther?`<div class="sx-stage-preview-bar"><span>👁 当前正在查看「<strong>${esc(moduleName(viewStage))}</strong>」阶段${stageResult?'产物':'（尚未运行）'}</span><button type="button" class="small-link" data-step-stage="${esc(w.module)}" data-work-id="${esc(w.id)}">返回当前进行阶段（${esc(moduleName(w.module))}）→</button></div>`:'';
 const mainHero=(isRunning&&!isPreviewingOther)
  ? renderLoadingSkeleton(w)
  : focusedResult
   ? renderResultCard(focusedResult,w,{isLatest:!isPreviewingOther})
   : isPreviewingOther
    ? `<section class="panel sx-empty-launch"><h3>尚未运行「${esc(moduleName(viewStage))}」</h3><p>当前任务停留在「${esc(moduleName(w.module))}」阶段。点击下方按钮可直接切换并启动本阶段分析，自动继承已沉淀的人群、痛点与实景底图。</p><div class="sx-cta-bar" style="margin-top:14px"><button type="button" class="btn primary sx-cta-main" data-advance-run="${esc(w.id)}" data-target-module="${esc(viewStage)}" ${!viewModAvailable||isRunning?'disabled':''}>${icon('play')}立即推进并运行「${esc(moduleName(viewStage))}」</button><button type="button" class="btn" data-step-stage="${esc(w.module)}" data-work-id="${esc(w.id)}">返回当前阶段</button></div></section>`
    : `<section class="panel sx-empty-launch"><h3>准备就绪 · ${esc(moduleName(w.module))}</h3><p>${esc(w.brief||'点击下方按钮，AI 将立刻执行本轮分析并以分类卡片直接呈现结果。')}</p><div class="sx-cta-bar" style="margin-top:14px"><button type="button" class="btn primary sx-cta-main" data-run="${esc(w.id)}" ${!modAvailable?'disabled':''}>${icon('play')}开始运行「${esc(moduleName(w.module))}」</button><button type="button" class="btn" data-action="edit" data-id="${esc(w.id)}">编辑任务要求</button></div></section>`;
 const briefFold=`<details class="sx-fold" ${!latest&&!isRunning?'open':''}><summary><span>📋 任务要求与运行配置</span><small>${esc(scopeName(w.change_scope||'full'))}${w.affected_shot_ids?.length?' · '+esc(w.affected_shot_ids.join('、')):''}</small></summary><div class="sx-fold-body"><p class="brief">${esc(w.brief||'尚未补充任务要求。')}</p><div class="card-actions"><button class="btn primary small" data-run="${w.id}" ${['queued','running','waiting_user'].includes(w.status)||!modAvailable?'disabled':''}>${icon('play')}${w.status==='running'?'正在执行':'重新运行本轮'}</button><button class="btn small" data-action="edit" data-id="${w.id}">修改要求或切换模块</button>${['queued','running','waiting_user'].includes(w.status)?`<button class="btn small danger" data-cancel="${w.id}">暂停任务</button>`:''}<button class="btn small danger" style="margin-left:auto" data-delete-work="${esc(w.id)}">删除任务</button></div></div></details>`;
 const workflowFold=`<details class="sx-fold"><summary><span>🧩 创作参考与 A/B 测试面板</span><small>选参考卡 · 版本对照</small></summary><div class="sx-fold-body">${creativeWorkPanel(w,state.assets,esc,state.creative_method_roles)}</div></details>`;
 const historyFold=history.length?`<details class="sx-fold"><summary><span>🗂 历史版本归档</span><small>共 ${history.length} 个旧版本</small></summary><div class="sx-fold-body sx-history-stack">${history.map(r=>renderResultCard(r,w,{isLatest:false})).join('')}</div></details>`:'';
 const runningWithPrev=(isRunning&&!isPreviewingOther&&latest)?`<details class="sx-fold" style="margin-top:16px"><summary><span>📄 上一版结果（参考）</span><small>${esc(moduleName(latest.module))} · v${latest.revision}</small></summary><div class="sx-fold-body">${renderResultCard(latest,w,{isLatest:false})}</div></details>`:'';
 const latestScriptRes=active(state,w,'script');
 const stepBarHtml=state.modules.map(m=>{
  if(m.id==='score')return `<button type="button" class="sx-step-btn eval ${w.module===m.id?'current':''}" data-eval-result="${esc(latestScriptRes?.id||'')}" data-work-id="${esc(w.id)}">🧪 ${esc(m.name)}（点此打分）</button>`;
  const done=reports.some(r=>r.module===m.id&&!r.stale&&!r.failed);
  const isCurr=w.module===m.id;
  const isView=viewStage===m.id;
  return `<button type="button" class="sx-step-btn ${isCurr?'current':''} ${done?'done':''} ${isView?'viewing':''}" data-step-stage="${esc(m.id)}" data-work-id="${esc(w.id)}" title="${done?'点击查看该阶段结果':'点击切换到该阶段'}">${done?'✓ ':''}${esc(m.name)}</button>`;
 }).join('');
 return `<button class="small-link" data-route="tasks">← 全部任务</button>`+heading(esc(w.title),subLine,badge(w.status))+`<div class="step-list" role="tablist" aria-label="作品流程阶段">${stepBarHtml}</div><div class="details sx-dual-workspace"><section class="sx-detail-main"><div class="sx-col-banner script"><span>📝 脚本创作区</span><small>人群调研 · 痛点证据 · SAB · 分镜口播 · 盲评</small></div>${stageBanner}${error?.failed&&!isRunning?`<div class="note">${esc(error.report)} · 请稍后重试</div>`:''}${renderDesk(state,w,viewStage,focusedResult)}${mainHero}${runningWithPrev}<div class="sx-folds">${briefFold}${workflowFold}${historyFold}</div></section><aside class="sx-detail-aside">${renderVideoAside(w,reports,cards)}</aside></div>`;
}
function diagnosis(){const calibHtml=`<div class="note">预置快照是演示数据。导入时选择对应的发布版本，同名作品不会自动关联。</div>`;return heading('复盘与诊断','从真实数据和发布版本定位问题，保留候选原因与复测依据。',`<button class="btn primary" data-action="snapshot">${icon('plus')}导入数据快照</button>`)+calibHtml+`<div class="note">缺失值保持未知。平均观看时长不能推算第3秒留存；报表数据与AI诊断分别保留。</div><div class="panel flush table-wrap"><table class="data-table"><thead><tr><th>发布视频</th><th>7维盲评(v0)</th><th>播放</th><th>3秒留存</th><th>完播率</th><th>商品点击</th><th>订单</th><th>校准归因</th><th>操作</th></tr></thead><tbody>${state.snapshots.map(s=>`<tr><td>${s.demo?'演示 · ':s.result_id?'已关联 · ':'未关联 · '}${esc(s.video_id||'待确认')}</td><td><strong>${s.blind_score_v0!=null?esc(s.blind_score_v0)+' 分':'—'}</strong></td><td>${s.views??'未知'}</td><td>${s.retention_3s==null?'未知':esc(s.retention_3s)+'%'}</td><td>${s.completion_rate==null?'未知':esc(s.completion_rate)+'%'}</td><td>${s.product_clicks??'未知'}</td><td>${s.orders??'未知'}</td><td style="white-space:normal;min-width:220px;font-size:11px;color:#5c6857">${s.demo?'示例，不能用于判断实际效果':esc(s.calibration_note||'—')}</td><td>${s.demo?'仅供示例':`<button class="btn small" data-diagnose="${esc(s.id)}">建立诊断任务</button>`}</td></tr>`).join('')}</tbody></table>${!state.snapshots.length?empty('尚未导入真实数据。可以粘贴报表字段，或先将原始CSV导入素材库。','chart'):''}</div><div class="section-heading"><h2>诊断与复盘任务</h2></div><div class="panel flush">${state.works.filter(w=>['review','ads','shop'].includes(w.module)).map(workRow).join('')||empty('数据到达后，从一个具体问题开始排查。')}</div>`;}
function settingsBase(){return heading('接入与规则','明确哪些已经接通，哪些仍需准备。')+`<div class="grid2"><section class="panel"><h2 style="font-size:16px">当前连接</h2>${Object.entries(state.connections).map(([k,v])=>`<div class="connection"><div><p>${({codex:'Codex 文字执行器',autoloop:'Autoloop 任务内核',local:'本地卡片通道',feishu:'飞书通知',generation:'图像与视频生成',tiktok:'TikTok 原始内容',ads:'广告后台',shop:'店铺后台',score:'隔离评分服务'})[k]}</p><small>${({codex:'单轮只读、文字输出；回答后重建原任务上下文',autoloop:'事件、排队、回答接续和持久事实日志',local:'在本工作台接收问题并回答',score:'干净稿、独立清洁上下文与七维加权核算；已接入 4 组 72h 校准样本'})[k]||'配置与执行状态见下方接入操作'}</small></div><b class="${v.includes('未接入')?'off':''}">${esc(v)}</b></div>`).join('')}</section><aside><div class="panel"><h2 style="font-size:16px">数据与范围</h2><p class="brief">原始文件保留在项目目录，素材库保存索引、内容指纹与来源。任务与卡片在本机持久保存。</p><div class="note">不自动发布、调整广告或修改商品；付费图片任务须逐次复核并提交。</div><button type="button" class="btn" data-export-workspace>导出工作台记录</button></div><div class="panel" style="margin-top:20px"><h2 style="font-size:16px">可追溯的执行</h2><p class="brief">${state.hub.events} 条任务事件<br>${state.hub.runs.length} 轮执行记录<br>${state.cards.filter(c=>c.state==='closed').length} 张已处理卡片</p></div></aside></div>`;}
function settings(){const base=settingsBase(),split=base.indexOf('<div class="grid2">');return base.slice(0,split)+supervisionView(state,esc)+base.slice(split)+integrationView(state,esc);}
function render(){if(!state)return;$('#app').innerHTML=shell(route==='home'?home():route==='library'?library():route==='tasks'?selected?detail():tasks():route==='diagnosis'?diagnosis():settings());void loadProductFlow();}
async function refresh(){state=await api('/state');render();}
function modal(title,body){const dlg=$('#dialog');dlg.innerHTML=`<div class="modal-head"><h2>${title}</h2><button class="close" data-close aria-label="关闭">×</button></div><div class="modal-body">${body}</div>`;if(!dlg.open)dlg.showModal();}
function picker(ids=[]){return `<div class="asset-picker">${state.assets.filter(usableAsset).map(a=>`<label><input name="asset" type="checkbox" value="${a.id}" ${ids.includes(a.id)?'checked':''}>${esc(a.title)}</label>`).join('')||'先在素材库导入可使用的资料。'}</div>`;}
function workForm(key=null,prefill={}){
 const w=(key?state.works.find(w=>w.id===key):prefill)||{},req=creativeRequirements(w),scope=w.change_scope||'full',continuation=w.continuation||{},scopes=changeScopes.some(([id])=>id===scope)?changeScopes:[...changeScopes,[scope,`保留当前范围：${scopeName(scope)}`]];
 modal(key?'更新任务要求':'新建作品任务',`<form id="work-form" data-id="${esc(key||'')}"><div class="field"><label for="title">作品或任务名称</label><input id="title" name="title" required value="${esc(w.title||'')}" placeholder="例如：买登山杖前，最想确认什么"></div><div class="form-grid"><div class="field"><label for="module">这次从哪一步开始</label><select id="module" name="module">${state.modules.map(m=>`<option value="${esc(m.id)}" ${m.id===(w.module||'needs')?'selected':''}>${esc(m.id==='production'?'制作准备（文字）':m.name)}${m.available?'':' · 执行待接入'}</option>`).join('')}</select></div><div class="field"><label for="change-scope">本轮修改范围</label><select id="change-scope" name="change_scope">${scopes.map(([id,label])=>`<option value="${esc(id)}" ${id===scope?'selected':''}>${esc(label)}</option>`).join('')}</select></div></div><div class="note" data-method-runtime-warning ${methodRuntimeAvailable()?'hidden':''}>当前服务尚未载入新方法，请关闭并重新启动工作台后编辑范围。已有任务仍可保存原有要求。</div><div class="field"><label for="affected-shot-ids">受影响镜号（逗号分隔）</label><input id="affected-shot-ids" name="affected_shot_ids" value="${esc((w.affected_shot_ids||[]).join(', '))}" placeholder="例如：S2, S3"></div><div class="note" data-method-route hidden></div><div data-continuation-fields hidden><div class="field"><label for="continuation-source">前段源视频</label><select id="continuation-source" name="source_video_asset_id">${assetOptions(videoAssets(),continuation.source_video_asset_id,'请选择前段源视频')}</select></div><div class="field"><label for="continuation-frame">宿主提取的实际末帧</label><select id="continuation-frame" name="last_frame_asset_id">${assetOptions(lastFrameAssets(continuation.source_video_asset_id),continuation.last_frame_asset_id,'请选择该视频的实际末帧')}</select></div><div class="field"><label for="continuation-mode">接续方式</label><select id="continuation-mode" name="continuation_mode"><option value="continuous" ${continuation.mode!=='cut'?'selected':''}>同机位连续接续</option><option value="cut" ${continuation.mode==='cut'?'selected':''}>明确切镜</option></select></div><p class="hint" data-continuation-hint></p></div><div class="field"><label for="brief">目标、已有决定与边界</label><textarea id="brief" name="brief" placeholder="说明拍给谁、当前购买任务、开头、购买阶段，以及已有事实和本轮交付。">${esc(w.brief||'')}</textarea><p class="hint" data-breakdown-input-hint hidden>填写原视频链接、目标市场和想理解的购买行为。可关联带时码的字幕、实看笔记、原评论及最多4张图片（每张≤5MB）。原视频保留供人工回看。</p></div><div class="form-grid"><div class="field"><label for="max-duration">最长时长（秒）</label><input id="max-duration" name="max_duration_seconds" type="number" required min="1" step="0.1" value="${esc(req.max_duration_seconds)}"></div><div class="field"><label for="dialogue-language">对白语言</label><input id="dialogue-language" name="language" required value="${esc(req.language)}" placeholder="en-US"></div><div class="field"><label for="max-wpm">口播速度上限（词/分）</label><input id="max-wpm" name="max_wpm" type="number" required min="1" step="1" value="${esc(req.max_wpm)}"></div></div><div class="field"><label>本轮使用的资料</label>${picker(w.asset_ids||[])}</div>${!key?`<label class="check"><input name="auto_continue" type="checkbox" ${w.auto_continue?'checked':''}>需求研究通过阶段验收后，允许接续文字脚本</label>`:''}<div class="form-foot"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">${key?'保存新版本':'创建任务'}</button></div></form>`);
 syncWorkScope();
}
function creativeReferenceForm() {
  modal('收藏创作参考', `<form id="creative-reference-form">
    <div class="field"><label for="reference-source">来源</label><select id="reference-source" name="source">
      <option value="video">来自视频</option><option value="own">我自己的想法</option>
    </select></div>
    <fieldset><legend>方法分类</legend><div class="asset-picker">${Object.entries(state.creative_method_roles ?? {}).map(([role, label]) =>
      `<label><input type="checkbox" name="method_roles" value="${esc(role)}">${esc(label)}</label>`).join('')}</div></fieldset>
    <div class="field"><label for="reference-title">名称</label><input id="reference-title" name="title" maxlength="120" required></div>
    <div data-video-fields>
      <div class="field"><label for="reference-url">原视频链接</label><input id="reference-url" name="source_url" type="url" maxlength="2048" required></div>
      <div class="form-grid">
        <div class="field"><label for="reference-start">开始秒数</label><input id="reference-start" name="start_seconds" type="number" min="0" step="0.001" value="0" required></div>
        <div class="field"><label for="reference-end">结束秒数</label><input id="reference-end" name="end_seconds" type="number" min="0" step="0.001" required></div>
      </div>
    </div>
    <div class="field"><label for="reference-content" data-reference-content>这段值得记什么</label><textarea id="reference-content" name="content" maxlength="4500" rows="5"></textarea></div>
    <div class="field"><label for="reference-tags">标签（逗号分隔）</label><input id="reference-tags" name="tags" maxlength="500"></div>
    <div class="form-foot"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">保存入库</button></div>
  </form>`);
}

function creativeReferencePreview(asset) {
  const reference = asset.creative_reference;
  const source = reference.source === 'video'
    ? `<p><a href="${esc(asset.source_url)}" target="_blank" rel="noopener noreferrer">打开原视频</a> · ${esc(reference.start_seconds)}–${esc(reference.end_seconds)} 秒</p>`
    : '<p>本人记录</p>';
  const content = asset.note ? `<pre class="file-text">${esc(asset.note)}</pre>` : '';
  const status = usableAsset(asset)
    ? `<button class="btn danger" data-asset-reject="${esc(asset.id)}">停用这份素材</button>`
    : `<p>已停用 · ${esc(asset.rejection_note || '')}</p>`;
  modal('创作参考', `<div class="section-heading"><h2>${esc(asset.title)}</h2></div>
    ${source}${content}
    <div class="asset-tags">${[...new Set([...(asset.method_roles || []).map(role => state.creative_method_roles[role]), ...asset.tags])].filter(Boolean).map(tag => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
    <div class="card-actions"><button class="btn primary" data-reference-workbench="${esc(asset.id)}">${reference.source === 'video' ? '拆解与复盘' : '查看实验回流'}</button>${status}</div>`);
}

function importForm(){modal('把素材沉淀下来',`<form id="import-form"><div class="form-grid"><div class="field"><label for="asset-title">名称</label><input id="asset-title" name="title" placeholder="便于下次找到的名称"></div><div class="field"><label for="category">资料类型</label><select name="category" id="category">${Object.entries(state.categories).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div><div class="field"><label for="asset-origin">素材来源（用户声明）</label><select name="origin" id="asset-origin">${Object.entries(originNames).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div></div><div class="field"><label for="file">上传文件（本地保存，约5MB以内）</label><input type="file" id="file" name="file"></div><div class="field"><label for="localpath">或填写项目内的原文件路径</label><input id="localpath" name="path" placeholder="导入索引，不移动或修改原件"></div><div class="field"><label for="content">或保存一段原话／笔记</label><textarea id="content" name="content" placeholder="保留原话、上下文及未知；AI总结和原始证据请分清。"></textarea></div><div class="form-grid"><div class="field"><label for="source">来源链接</label><input id="source" name="source_url" placeholder="https://…"></div><div class="field"><label for="tags">标签（逗号分隔）</label><input id="tags" name="tags" placeholder="购买任务、场景、SKU"></div></div><div class="field"><label for="note">用途、市场依据与使用范围</label><input id="note" name="note" placeholder="例如：仅研究表达，作者地区未知"></div><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">保存入库</button></div></form>`);}
function snapshotForm(rid){modal('导入真实数据快照',`<form id="snapshot-form">${versionSelect(rid)}<div class="note">粘贴真实报表字段。百分比使用0—100；没有的数据留null，时间包含时区。不会推算缺失指标。</div><div class="field"><label for="snapshot">JSON 数据</label><textarea id="snapshot" class="mono" name="snapshot">${esc(JSON.stringify({video_id:'',account:'',published_at:null,captured_at:new Date().toISOString(),source:'manual',traffic_source:'未知',views:null,retention_3s:null,avg_watch_seconds:null,completion_rate:null,product_clicks:null,orders:null,gmv:null,ad_cost:null},null,2))}</textarea></div><div class="form-foot"><button class="btn" type="button" data-close>取消</button><button class="btn primary" type="submit">保存快照</button></div></form>`);}
function rejectAssetForm(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(!usableAsset(a))return preview(key);modal('停用素材',`<form id="asset-reject-form" data-id="${esc(a.id)}"><p>${esc(a.title)}</p><div class="field"><label for="rejection-note">具体停用原因</label><textarea id="rejection-note" name="note" required minlength="8" autofocus placeholder="至少8字，说明错误、过期或不再适用的具体原因。"></textarea></div><p class="hint">原文件和历史记录保留，后续任务与制作不再使用这份素材。</p><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button type="submit" class="btn danger">保存原因并停用</button></div></form>`);}
async function preview(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(a.creative_reference)return creativeReferencePreview(a);let media='';const directUrl=assetFileUrl(a);const fetchSrc=directUrl||`/api/assets/${encodeURIComponent(a.id)}/file`;if(['.webp','.png','.jpg','.jpeg','.gif'].includes(a.extension))media=directUrl?`<img class="preview-large" src="${esc(directUrl)}" alt="${esc(a.title)}">`:`<div class="note">云端演示沙盒未打包该历史图片原件，保留元数据与指纹供查阅。</div>`;else if(a.extension==='.mp4')media=directUrl?`<video class="preview-large" controls src="${esc(directUrl)}"></video>`:`<div class="note">云端演示沙盒未打包该视频原件，保留元数据与指纹供查阅。</div>`;else if(['.mp3','.wav'].includes(a.extension))media=directUrl?`<audio controls src="${esc(directUrl)}"></audio>`:`<div class="note">云端演示沙盒未打包该音频原件。</div>`;else if(['.md','.txt','.csv','.json','.srt','.vtt'].includes(a.extension)){const text=await fetch(fetchSrc).then(r=>r.text());media=`<pre class="file-text">${esc(text.slice(0,24000))}</pre>`;}else media=directUrl?`<a class="btn" href="${esc(directUrl)}" target="_blank" rel="noopener">打开已登记文件</a>`:`<div class="note">该文件仅在本地索引中登记，云端沙盒未包含二进制原件。</div>`;modal('素材详情',`${media}<div class="section-heading"><h2>${esc(a.title)}</h2>${badge('muted',assetVerificationText(a))}</div><div class="metadata"><div><label>素材来源（用户声明）</label><p>${esc(originNames[a.origin]||originNames.unknown)}</p></div><div><label>使用状态</label><p>${esc(assetVerificationText(a))}</p></div>${!usableAsset(a)?`<div><label>停用原因</label><p>${esc(a.rejection_note||'未登记具体原因')}</p></div>`:''}<div><label>用途与备注</label><p>${esc(a.note||'未填写')}</p></div><div><label>标签</label><p>${esc(a.tags.join(' · ')||'未填写')}</p></div><div><label>原始文件</label><p>${esc(a.path)}</p></div><div><label>来源与范围</label><p>${esc(a.source_url||'本地文件')}<br>市场：${esc(a.market)} · 使用范围：${esc(a.rights)}</p></div><div><label>内容指纹</label><p>${esc(a.sha256)}</p></div></div>${usableAsset(a)?`<div class="card-actions"><button class="btn danger" data-asset-reject="${esc(a.id)}">停用这份素材</button></div>`:''}`);}
document.addEventListener('click',async e=>{if(e.target.closest('a'))return;const b=e.target.closest('button,[data-work],[data-asset],[data-toggle-pain],[data-pick-scene]');if(!b||b.dataset.desk)return;try{if(b.hasAttribute('data-close'))return $('#dialog').close();if(b.dataset.homeStat){route='tasks';selected=null;taskGroup=b.dataset.homeStat;taskSub='all';window.scrollTo(0,0);return render();}if(b.dataset.homeModule){const mod=b.dataset.homeModule;if(mod==='score')return window.__shixuDemo?.openEvalModal();if(mod==='needs')return document.querySelector('[data-new-product]')?.click();if(mod==='review'||mod==='ads'||mod==='shop'){route='diagnosis';selected=null;window.scrollTo(0,0);return render();}return workForm(null,{module:mod});}if(b.dataset.route){route=b.dataset.route;selected=null;window.scrollTo(0,0);return render();}if(b.dataset.work){route='tasks';selected=b.dataset.work;delete viewingStageByWork[b.dataset.work];window.scrollTo(0,0);return render();}if(b.dataset.stepStage){const wid=b.dataset.workId||selected;if(wid)viewingStageByWork[wid]=b.dataset.stepStage;return render();}if(b.dataset.lightboxSrc){return window.__shixuDemo?.showImageLightbox(b.dataset.lightboxSrc,b.dataset.lightboxTitle,b.dataset.lightboxUrl);}if(b.dataset.copyText){await copyTextToClipboard(b.dataset.copyText);return toast(`已复制${b.dataset.copyLabel||'内容'}到剪贴板`);}if(b.hasAttribute('data-adopt-variant')){const idx=Number(b.dataset.adoptVariant);const rid=b.dataset.resultId;const wid=b.dataset.workId||selected;const r=state.results.find(x=>x.id===rid);const validVars=(r?.structured?.hook_ab_variants||[]).filter(v=>v?.hook_line);const variant=validVars[idx];if(variant?.hook_line){await api(`/works/${encodeURIComponent(wid)}/adopt-hook`,'POST',{result_id:rid,hook_line:variant.hook_line});toast(`已采纳「${variant.label||`变体 ${idx+1}`}」为正式开头`);return await refresh();}return;}if(b.hasAttribute('data-eval-variant')){const idx=Number(b.dataset.evalVariant);const r=state.results.find(x=>x.id===b.dataset.resultId);const w=state.works.find(x=>x.id===b.dataset.workId);const validVars=(r?.structured?.hook_ab_variants||[]).filter(v=>v?.hook_line);const variant=validVars[idx];if(r?.structured?.kind==='script'&&variant?.hook_line){const shots=r.structured.shots||[];const firstVoIdx=shots.findIndex(sh=>String(sh?.voiceover||'').trim());const targetIdx=firstVoIdx>=0?firstVoIdx:0;const swapped={...r,structured:{...r.structured,hook_line:variant.hook_line,shots:shots.map((sh,i)=>i===targetIdx?{...sh,voiceover:variant.hook_line}:sh)}};window.__shixuDemo?.openEvalModal(buildScriptTextForEval(swapped),`${w?.title||'脚本'} · ${variant.label||`A/B 变体 ${idx+1}`}`);return;}return;}if(b.dataset.clearTaskSearch!==undefined){taskSearch='';render();$('#task-search')?.focus();return;}if(b.hasAttribute('data-reset-task-filters')){taskSearch='';taskGroup='all';taskSub='all';return render();}if(b.dataset.deleteWork){const w=state.works.find(x=>x.id===b.dataset.deleteWork);if(!confirm(`确认删除作品任务「${w?.title||b.dataset.deleteWork}」？\n\n删除后将移除该任务及其历史分析记录。`))return;await api(`/works/${encodeURIComponent(b.dataset.deleteWork)}`,'DELETE');delete viewingStageByWork[b.dataset.deleteWork];selected=null;route='tasks';toast('已删除该作品任务');return await refresh();}if(b.dataset.assetReject)return rejectAssetForm(b.dataset.assetReject);if(b.dataset.asset)return await preview(b.dataset.asset);if(b.dataset.methodFilter){methodFilter=b.dataset.methodFilter;return render();}if(b.hasAttribute('data-category')){category=b.dataset.category;methodFilter='';return render();}if(b.dataset.taskGroup){taskGroup=b.dataset.taskGroup;taskSub='all';return render();}if(b.dataset.taskSub){taskSub=b.dataset.taskSub;return render();}if(b.dataset.taskSort){taskSort=b.dataset.taskSort;return render();}if(b.dataset.action==='new')return workForm();if(b.dataset.action==='new-breakdown')return workForm(null,{module:'breakdown'});if(b.dataset.action==='edit')return workForm(b.dataset.id);if(b.dataset.action==='import')return importForm();if(b.dataset.action==='capture-reference')return creativeReferenceForm();if(b.dataset.action==='snapshot')return snapshotForm();if(b.dataset.genFrame){const wid=b.dataset.genFrame;const w=state.works.find(x=>x.id===wid);if(!w)return;b.disabled=true;const origText=b.textContent;b.textContent='⏳ 正在融合实景底图与产品图（约 10–15 秒）…';try{const reports=state.results.filter(r=>r.workId===wid&&!r.stale&&!r.failed);const ns=reports.find(r=>r.structured?.kind==='needs')?.structured||null;const sc=reports.find(r=>r.structured?.kind==='script')?.structured||null;const scenes=Array.isArray(ns?.real_scenes)?ns.real_scenes:[];const ch=ns?getNeedsChoices(w,ns):{sceneIndex:0};const activeScene=scenes[ch.sceneIndex]||scenes[0]||null;const sceneImageUrl=activeScene?.preview_images?.[0]?.thumb||'';const assets=(w.asset_ids||[]).map(k=>state.assets.find(a=>a.id===k)).filter(Boolean);const firstImg=assets.find(a=>['.png','.jpg','.jpeg','.webp'].includes(String(a.extension||'').toLowerCase())&&assetFileUrl(a));let productImageDataUrl='';if(firstImg){const u=assetFileUrl(firstImg);if(u.startsWith('data:image/'))productImageDataUrl=u;}const resp=await fetch('/api/demo/generate-frame',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productTitle:w.title,market:w.market||'美国 (US)',sceneName:activeScene?.scene_name||'',sceneDetails:activeScene?.visual_details||'',sceneImageUrl,productImageDataUrl,hookLine:b.dataset.frameCue||sc?.hook_line||''})});const data=await resp.json();if(!resp.ok)throw new Error(data.error||'首帧合成失败');await api(`/works/${encodeURIComponent(wid)}/frames`,'POST',{dataUrl:data.dataUrl,script_id:active(state,w,'script')?.id,scene_name:activeScene?.scene_name||'',model:data.model,used_scene_image:data.used_scene_image,used_product_image:data.used_product_image});toast(`首帧图合成完成${data.latency_ms?`（${(data.latency_ms/1000).toFixed(1)}s）`:''}，可点击放大或下载用于图生视频`);await refresh();}catch(err){b.disabled=false;b.textContent=origText;toast(err.message);}return;}if(b.dataset.pickTier){const wid=b.dataset.workId||selected;const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.tier=b.dataset.pickTier;toast(`已锁定目标人群：${TIER_LABELS[ch.tier]||ch.tier}`);return render();}}if(b.hasAttribute('data-toggle-pain')){const wid=b.dataset.workId||selected;const idx=Number(b.dataset.togglePain);const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.painIndices=[idx];return render();}}if(b.hasAttribute('data-pick-scene')){const wid=b.dataset.workId||selected;const idx=Number(b.dataset.pickScene);const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.sceneIndex=idx;toast(`已选定主实景底图：${ns.real_scenes?.[idx]?.scene_name||`场景 ${idx+1}`}`);return render();}}if(b.dataset.advanceRun){b.disabled=true;const wid=b.dataset.advanceRun;const target=b.dataset.targetModule||'';const w=state.works.find(x=>x.id===wid);const user_choices=target==='script'?buildNeedsChoicesPayload(w):undefined;delete viewingStageByWork[wid];await api(`/works/${encodeURIComponent(wid)}/advance-and-run`,'POST',{target_module:target,...(user_choices?{user_choices}:{})});toast(target==='script'?'已锁定你选的人群、痛点与主场景，正在生成分镜脚本…':target==='production'?'已进入景别与运镜细化（制作准备）…':target==='review'?'正在生成数据复盘与迭代建议…':'已推进至下一阶段并开始执行…');await refresh();window.scrollTo({top:0,behavior:'smooth'});return;}if(b.hasAttribute('data-eval-result')){const rid=b.dataset.evalResult;const r=rid?state.results.find(x=>x.id===rid):null;const w=state.works.find(x=>x.id===b.dataset.workId);const fallbackText=r?buildScriptTextForEval(r):(w?.brief||'');window.__shixuDemo?.openEvalModal(fallbackText,w?.title||'');return;}if(b.dataset.copyVo){const r=state.results.find(x=>x.id===b.dataset.copyVo);const vo=extractVoiceoverText(r);if(!vo)return toast('当前结果暂无可复制的口播内容。');await copyTextToClipboard(vo);return toast('已复制纯文本口播稿到剪贴板');}if(b.dataset.run){b.disabled=true;delete viewingStageByWork[b.dataset.run];await api(`/works/${b.dataset.run}/run`,'POST',{});toast('任务已开始执行，结果将直接呈现在顶部。');await refresh();window.scrollTo({top:0,behavior:'smooth'});return;}if(b.dataset.cancel){await api(`/works/${b.dataset.cancel}/cancel`,'POST',{});toast('已暂停新执行；已产生的结果保留。');return await refresh();}if(b.dataset.answer){b.disabled=true;await api(`/cards/${b.dataset.answer}/answer`,'POST',{choice:Number(b.dataset.choice)});toast('回答已接回原任务。');return await refresh();}if(b.hasAttribute('data-export-workspace')){const data=await api('/export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));const link=Object.assign(document.createElement('a'),{href:url,download:'video-ops-export.json'});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return toast('已导出工作台 JSON 记录');}if(b.dataset.exportScript)return await downloadScript(b);if(b.dataset.diagnose){const s=state.snapshots.find(s=>s.id===b.dataset.diagnose);return workForm(null,{title:`${s.video_id||'视频'} · 表现诊断`,module:'review',brief:`请只依据下面的真实导入快照作初步诊断。缺少发布版、逐秒曲线、对照或流量信息时保留未知，提出最小补证。不得凭平均观看推断第3秒流失。\n数据来源记录：${s.id}\n${JSON.stringify(s,null,2)}`});}}catch(err){toast(err.message);await refresh();}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-work],[data-asset]'))e.target.click();});
document.addEventListener('input',e=>{if(e.target.id==='asset-search'){search=e.target.value;const pos=e.target.selectionStart;render();$('#asset-search')?.focus();$('#asset-search')?.setSelectionRange(pos,pos);}else if(e.target.id==='task-search'){taskSearch=e.target.value;const pos=e.target.selectionStart;render();$('#task-search')?.focus();$('#task-search')?.setSelectionRange(pos,pos);}});
document.addEventListener('change',e=>{const form=e.target.closest('#work-form');if(!form)return;if(e.target.name==='source_video_asset_id'){const frame=form.elements.last_frame_asset_id,frames=lastFrameAssets(e.target.value),selected=frames.some(a=>a.id===frame.value)?frame.value:'';frame.innerHTML=assetOptions(frames,selected,'请选择该视频的实际末帧');}if(['module','change_scope','source_video_asset_id'].includes(e.target.name))syncWorkScope();});
document.addEventListener('submit',async e=>{const f=e.target;if(!['work-form','import-form','snapshot-form','asset-reject-form'].includes(f.id))return;e.preventDefault();const fd=new FormData(f),submit=f.querySelector('[type=submit]');if(submit)submit.disabled=true;try{if(f.id==='asset-reject-form'){const note=String(fd.get('note')||'').trim();if(note.length<8)throw Error('请填写至少8字的具体停用原因。');await api('/assets/'+encodeURIComponent(f.dataset.id)+'/reject','POST',{note});$('#dialog').close();await refresh();await preview(f.dataset.id);return toast('素材已停用，原文件和历史记录保留。');}if(f.id==='work-form'){const data=workPayload(f,fd);const w=f.dataset.id?await api('/works/'+f.dataset.id,'PATCH',data):await api('/works','POST',{...data,auto_continue:fd.has('auto_continue')});route='tasks';selected=w.id;toast('任务已保存。');}else if(f.id==='import-form'){const data=Object.fromEntries(fd);data.tags=String(data.tags||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean);delete data.file;const file=fd.get('file');if(file&&file.size){if(file.size>5*1024*1024)throw Error('上传文件请控制在5MB以内；较大文件可填写项目原路径。');const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});await api('/upload','POST',{...data,name:file.name,base64});}else if(data.path)await api('/assets','POST',data);else if(data.content)await api('/notes','POST',data);else throw Error('请选择文件、填写原路径或保存笔记。');route='library';selected=null;toast('已入库，原始证据和验证状态仍需核查。');}else if(f.id==='snapshot-form'){await api('/snapshots','POST',{...JSON.parse(fd.get('snapshot')),result_id:fd.get('result_id')});toast('数据快照已保存，缺失值保持未知。');}$('#dialog').close();await refresh();}catch(err){toast(err.message);if(submit)submit.disabled=false;}});
$('#dialog').addEventListener('click',e=>{if(e.target===$('#dialog'))$('#dialog').close();});
document.addEventListener('change', event => {
  if (!event.target.matches('#reference-source')) return;
  const form = event.target.form;
  const isOwn = event.target.value === 'own';
  const videoFields = form.querySelector('[data-video-fields]');
  videoFields.hidden = isOwn;
  for (const field of videoFields.querySelectorAll('input')) field.disabled = isOwn;
  form.elements.content.required = isOwn;
  form.querySelector('[data-reference-content]').textContent = isOwn ? '开头原文或编导思路' : '这段值得记什么';
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id !== 'creative-reference-form') return;
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  const values = new FormData(form);
  const data = Object.fromEntries(values);
  data.method_roles = values.getAll('method_roles');
  if (!data.method_roles.length) return toast('请选择方法分类。');
  data.kind = data.method_roles.includes('opening') ? 'opening' : 'direction';
  data.tags = data.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean);
  submit.disabled = true;
  try {
    await api('/creative-references', 'POST', data);
    route = 'library';
    category = 'reference';
    methodFilter = data.method_roles[0];
    search = '';
    $('#dialog').close();
    await refresh();
    toast('创作参考已入库。');
  } catch (error) {
    toast(error.message);
    submit.disabled = false;
  }
});
initDesk({getState:()=>state,api,refresh,modal,esc,toast,snapshot:snapshotForm,choices:buildNeedsChoicesPayload,
 openWork:async id=>{route='tasks';selected=id;delete viewingStageByWork[id];delete needsChoicesByWork[id];window.scrollTo(0,0);await refresh();}});
initCreativeWorkflow({getState:()=>state,api,refresh,modal,esc,toast});
const loadProductFlow = initProductFlow({getState:()=>state,api,refresh,modal,esc,toast,
  openWork: async id => { route = 'tasks'; selected = id; window.scrollTo(0,0); await refresh(); }
});
initIntegrations({getState:()=>state,api,refresh,modal,esc,toast});
initSupervision({getState:()=>state,api,refresh,modal,esc,toast});
refresh().then(async () => {
  const params = new URL(location.href).searchParams;
  const work = params.get('work');
  if (work && state.works.some(item => item.id === work)) {
    route = 'tasks';
    selected = work;
    render();
    if (params.has('tests')) document.querySelector('[data-opening-tests]')?.click();
    return;
  }
  const methods = params.get('methods');
  if(methods==='knowledge'){document.querySelector('[data-desk=methods]')?.click();return;}
  if (methods === 'all' || Object.hasOwn(state.creative_method_roles ?? {}, methods)) {
    route = 'library';
    methodFilter = methods;
    render();
  }
  const reference = params.get('reference');
  if (!reference || !state.assets.some(asset => asset.id === reference && asset.creative_reference)) return;
  route = 'library';
  render();
  await preview(reference);
  document.querySelector('#dialog [data-reference-workbench]')?.click();
}).catch(e=>{$('#app').textContent='工作台连接失败：'+e.message;});
const isUiBusy=()=>Boolean(polling||$('#dialog')?.open||$('#demo-dialog')?.open||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName));
const flushPendingRefresh=()=>{if(!pendingStateRefresh||isUiBusy())return;pendingStateRefresh=false;void refresh();};
window.addEventListener('shixu:state-changed',()=>{if(isUiBusy()){pendingStateRefresh=true;return;}pendingStateRefresh=false;void refresh();});
$('#dialog')?.addEventListener('close',flushPendingRefresh);
$('#demo-dialog')?.addEventListener('close',flushPendingRefresh);
document.addEventListener('focusout',()=>setTimeout(flushPendingRefresh,0));
setInterval(async()=>{if(isUiBusy())return;polling=true;try{const next=await api('/state');if(JSON.stringify(next)!==JSON.stringify(state)){state=next;render();}}catch{}finally{polling=false;}},3500);
