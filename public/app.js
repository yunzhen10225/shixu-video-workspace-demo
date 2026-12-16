import {mountProducts,queueHtml,workHtml,mountProduct} from './product-agent.js';
import './demo-adapter.js';
import {createCenter} from './model-center.js';
import {observation} from './attribution.js';
import {scan,pending} from './agent-tools.js';
import {mountFeishu} from './feishu-settings.js';
import {pageActions,workspaceButton} from './workspace-actions.js';
import {createAssistant} from './assistant.js';
import {createRemake} from './remake.js';
import {initDesk,renderDesk,versionSelect} from './desk.js';
import {matched,active,checks,runIssue} from './flow.js';
import {methods,coverage,videoIndex} from './methods.js';
import {parseMetrics,localMinute} from './metric-input.js';
import {integrationView,initIntegrations} from '/integrations.js';
import {supervisionView,gateButton,initSupervision} from '/supervision.js';
import { creativeWorkPanel, initCreativeWorkflow } from '/creative-workflow.js';
import { productFlowPanel, initProductFlow } from '/product-workflow.js';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={models:'m12 3 10 5-10 5L2 8Z M2 12l10 5 10-5 M2 16l10 5 10-5',chat:'M4 4h16v13H9l-5 4Z M8 9h8M8 13h5',home:'M3 10 12 3l9 7v10H3Z M9 20v-7h6v7',library:'M4 5h16v15H4Z M7 2h10 M8 15l3-3 3 3 2-2 2 3',tasks:'M5 4h14v17H5Z M9 2h6v4H9Z M8 10h8 M8 14h5',chart:'M4 3v17h17 M8 15l4-5 4 2 5-7',settings:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',plus:'M12 5v14 M5 12h14',search:'M20 20l-5-5 M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0',arrow:'M5 12h14 M14 7l5 5-5 5',file:'M6 3h8l4 4v14H6Z M14 3v5h4 M9 12h6 M9 16h6',play:'m9 5 11 7-11 7Z',check:'m5 12 4 4L19 6',bell:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5Z M10 21h4',leaf:'M20 3C7 2 2 8 6 15c6 7 15 1 14-12Z M5 20 16 8',link:'m10 13 4-4 M7 15l-1 1a3 3 0 0 1-4-4l5-5a3 3 0 0 1 4 0 M13 9l1-1a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0'};
Object.assign(paths,{
 film:'M3 5h18v14H3z M3 10h18 M8 5l-3 5 M14 5l-3 5 M20 5l-3 5',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 cut:'M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M8 9l12 11 M8 15 20 4',
 device:'M3 4h18v13H3Z M9 21h6 M12 17v4',right:'m9 6 6 6-6 6',panels:'M3 4h18v16H3Z M9 4v16',
 sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
 moon:'M20.5 14A9 9 0 0 1 10 3a9 9 0 1 0 10.5 11Z',upload:'M4 15v5h16v-5 M12 15V3 M7 8l5-5 5 5',
 scan:'M3 8V4h5 M16 4h5v4 M3 16v4h5 M21 16v4h-5 M8 12l3 3 5-6',flag:'M5 21V4q4-2 8 0t7 0v10q-4 2-8 0t-7 0',
 history:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2'
});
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
 form.elements.affected_shot_ids.closest('.field').hidden=!form.elements.affected_shot_ids.required;
 form.elements.affected_shot_ids.disabled=!form.elements.affected_shot_ids.required;
 form.elements.brief.placeholder=isBreakdown?'粘贴原视频链接，说明目标市场和想分析的购买行为。':'说明目标买家、商品事实和本次希望改进的地方。';
 for(const name of ['source_video_asset_id','last_frame_asset_id','continuation_mode']){form.elements[name].disabled=!ready;form.elements[name].required=ready&&isContinuation;}
 form.querySelector('[data-method-runtime-warning]').hidden=ready;
 const methods=form.querySelector('[data-method-route]');methods.textContent=ready?methodRouteText(form.elements.module.value,scope):'';methods.hidden=!methods.textContent;
 const sourceId=form.elements.source_video_asset_id.value,frames=lastFrameAssets(sourceId),hint=form.querySelector('[data-continuation-hint]');hint.textContent=!sourceId?'选择一组已关联的原视频和实际末帧。':frames.length?'保存时会关联所选视频与末帧；提帧来源不代表动作、画面或接缝已经验收。':'这段视频还没有匹配的末帧。公开版只能使用已有的成对素材。';
}
function workPayload(form,fd){
 const current=state.works.find(w=>w.id===form.dataset.id),data={source_snapshot:form.dataset.snapshot||undefined,title:fd.get('title'),brief:fd.get('brief'),module:fd.get('module'),asset_ids:fd.getAll('asset'),creative_requirements:{...creativeRequirements(current),max_duration_seconds:Number(fd.get('max_duration_seconds')),language:String(fd.get('language')||'').trim(),max_wpm:Number(fd.get('max_wpm'))}};
 if(!methodRuntimeAvailable())return data;
 const scope=String(fd.get('change_scope')??current?.change_scope??'full'),affected=fd.has('affected_shot_ids')?[...new Set(String(fd.get('affected_shot_ids')||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean))]:['copy','visual'].includes(scope)?current?.affected_shot_ids||[]:[];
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
function toast(text){$('#toast').textContent=text;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',3000);}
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
const TIER_LABELS={high_intent:'主动找品',hesitant:'有购买顾虑',latent:'潜在人群'};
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
 const tierHtml=l2?`<div class="sx-section"><div class="sx-sec-title"><span>① 选定目标人群（单选）</span><small>${esc(aud.core_persona||'选择这条视频的目标买家')}</small></div><div class="sx-sab-grid">${[['high_intent','主动找品',l2.high_intent],['hesitant','有购买顾虑',l2.hesitant],['latent','潜在人群',l2.latent]].map(([k,label,desc])=>{const on=ch.tier===k;return `<button type="button" class="sx-sab-card sx-pickable ${on?'selected':''}" aria-pressed="${on}" data-pick-tier="${k}" data-work-id="${esc(w.id)}"><div class="sx-pick-head"><span class="sx-sab-k">${label}</span><span class="sx-pick-badge ${on?'on':''}">${on?'✓ 已选':'点击选择'}</span></div><p>${esc(desc||'—')}</p></button>`;}).join('')}</div></div>`:(aud?.core_persona?`<div class="sx-section"><div class="sx-sec-title"><span>① 核心目标人群</span></div><div class="sx-subcard info"><p><strong>${esc(aud.core_persona)}</strong></p>${aud.l1_trigger?`<p style="margin-top:4px">${esc(aud.l1_trigger)}</p>`:''}</div></div>`:'');
 const painsHtml=pains.length?`<div class="sx-section"><div class="sx-sec-title"><span>② 选择一个购买动机（已选 ${ch.painIndices.length}/${pains.length}）</span><small>其他动机可单独起稿</small></div><div class="sx-pain-grid">${pains.map((p,idx)=>{const url=safeUrl(p.source_url);const isSearch=Boolean(p.source_is_search);const on=ch.painIndices.includes(idx);return `<article class="sx-pain-card sx-pickable-card ${on?'selected':'unselected'}" aria-pressed="${on}" data-toggle-pain="${idx}" data-work-id="${esc(w.id)}" role="button" tabindex="0"><div class="sx-pain-top"><span class="sx-pain-tag">${esc(p.tag||'买家痛点')}</span><div class="sx-pain-badges">${p.evidence_level?`<span class="sx-ev-badge ${evBadgeClass(p.evidence_level)}">${esc(p.evidence_level)}</span>`:''}${p.source_platform?`<span class="sx-platform-pill">${esc(p.source_platform)}</span>`:''}</div></div>${p.quote_original?`<blockquote class="sx-quote">${esc(p.quote_original)}</blockquote>`:''}<p class="sx-pain-summary">${esc(p.summary_zh||'')}</p><div class="sx-pain-foot sx-pain-foot-between"><span class="sx-pick-badge ${on?'on':''}">${on?'已选入脚本':'☐ 点击加入'}</span>${url?`<a class="sx-source-btn ${isSearch?'is-search':''}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${isSearch?'搜原帖 ↗':'来源 ↗'}</a>`:''}</div></article>`;}).join('')}</div></div>`:'';
 const hasSab=sab.situation||sab.product_action||sab.user_benefit||sab.boundary;
 const sabHtml=hasSab?`<div class="sx-section"><div class="sx-sec-title"><span>③ SAB 脚本主线</span><small>先场景共鸣 → 再亮产品 → 再给结果</small></div><div class="sx-sab-grid"><div class="sx-sab-card"><span class="sx-sab-k">S · 场景（不讲产品）</span><p>${esc(sab.situation||'—')}</p></div><div class="sx-sab-card"><span class="sx-sab-k">A · 优势（产品动作）</span><p>${esc(sab.product_action||'—')}</p></div><div class="sx-sab-card"><span class="sx-sab-k">B · 利益（用户结果）</span><p>${esc(sab.user_benefit||'—')}</p></div></div>${sab.boundary?`<div class="sx-boundary-alert"><strong>🚫 红线：</strong><span>${esc(sab.boundary)}</span></div>`:''}</div>`:'';
 const deepBlocks=[
  aud?.l1_trigger?`<div class="sx-subcard info"><h4>触发瞬间</h4><p>${esc(aud.l1_trigger)}</p></div>`:'',
  aud?.l3_objections?.length?`<div class="sx-subcard warn"><h4>买前顾虑（实拍证据）</h4><ul>${aud.l3_objections.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'',
  aud?.l4_native_voice?.length?`<div class="sx-subcard info"><h4>目标市场常用表达</h4><ul>${aud.l4_native_voice.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'',
  counters.length?`<div class="sx-subcard warn"><h4>反证与不买原因</h4><ul>${counters.map(x=>`<li>${esc(typeof x==='string'?x:(x.text||x.summary||JSON.stringify(x)))}</li>`).join('')}</ul></div>`:''
 ].filter(Boolean);
 const deepFold=(deepBlocks.length||sources.length||r3)?`<details class="sx-fold" style="margin-top:16px"><summary><span>调研来源与反例</span><small>${sources.length?`${sources.length} 条外链`:'详情'}</small></summary><div class="sx-fold-body">${deepBlocks.length?`<div class="sx-two-col">${deepBlocks.join('')}</div>`:''}${r3&&(r3.who||r3.why_now||r3.how_prove)?`<div class="sx-readiness-box"><strong>✅ 开拍准入 3 问</strong><div class="sx-sab-grid" style="margin-top:8px"><div class="sx-sab-card"><strong>卖给谁</strong><p>${esc(r3.who||'—')}</p></div><div class="sx-sab-card"><strong>为什么现在买</strong><p>${esc(r3.why_now||'—')}</p></div><div class="sx-sab-card"><strong>怎么拍才信服</strong><p>${esc(r3.how_prove||'—')}</p></div></div></div>`:''}${sources.length?`<div class="sx-sources-list" style="margin-top:12px">${sources.map(src=>`<a class="sx-source-chip" href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer"><span>${esc(src.title||src.url)}</span><span class="sx-ext">↗</span></a>`).join('')}</div>`:''}</div></details>`:'';
 const pickedSceneName=scenes[ch.sceneIndex]?.scene_name||'';
 const choiceSummary=`${(TIER_LABELS[ch.tier]||'强需求').replace(/（.*?）/,'')} · ${pains[ch.painIndices[0]]?.summary_zh||'待补购买动机'}${pickedSceneName?` · 场景：${pickedSceneName}`:''}`;
 const ctaHtml=(isLatest&&!['running','queued'].includes(w.status))?`<div class="sx-locked-summary"><strong>当前选择</strong><span>${esc(choiceSummary)}</span></div><div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-desk="selected" data-owner="${esc(w.id)}">确认所选方向和证据</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">重新调研</button></div>`:'';
 const rawFold=r.report?`<details class="sx-raw-fold"><summary>查看原始 Markdown 文字稿</summary><div class="report">${md(r.report)}</div></details>`:'';
 return `${metaChips?`<div class="sx-meta-strip">${metaChips}</div>`:''}${s0Html}${tierHtml}${painsHtml}${sabHtml}${ctaHtml}${deepFold}${rawFold}`;
}
function renderScriptStructured(s,r,w,isLatest){
 const shots=Array.isArray(s.shots)?s.shots:[];
 const constraints=Array.isArray(s.constraints)?s.constraints.filter(Boolean):[];
 const metaChips=[s.language?`${s.language}`:'',s.duration_seconds?`${s.duration_seconds}s`:'',w.market,w.platform].filter(Boolean).map(t=>`<span class="sx-meta-chip">${esc(t)}</span>`).join('');
 const hcHtml=(s.hook_line||s.cta_line)?`<div class="sx-hook-cta"><div class="sx-hc-box hook"><span class="sx-hc-label">0–3s 本版开头</span><p>${esc(s.hook_line||'—')}</p></div><div class="sx-hc-box cta"><span class="sx-hc-label">结尾引导</span><p>${esc(s.cta_line||'—')}</p></div></div>`:'';
 const abVars=Array.isArray(s.hook_ab_variants)?s.hook_ab_variants.filter(v=>v?.hook_line):[];
 const abHtml=abVars.length?`<div class="sx-section"><div class="sx-sec-title"><span>备选开头</span><small>只换前 3 秒，正文保持不变</small></div><div class="sx-two-col">${abVars.map((v,idx)=>{const isAdopted=String(s.hook_line||'').trim()===String(v.hook_line||'').trim();return `<div class="sx-subcard info ${isAdopted?'selected':''}"><div class="sx-pain-top" style="margin-bottom:6px"><strong>${esc(v.label||`变体 ${idx+1}`)}</strong><span class="sx-platform-pill">${esc(v.mechanism||'A/B 开头')}</span></div><blockquote class="sx-quote" style="margin-bottom:6px">${esc(v.hook_line)}</blockquote>${v.target_shift?`<p style="margin:0 0 8px;font-size:12px;color:#4f6052">${esc(v.target_shift)}</p>`:''}<div class="sx-ab-actions"><button type="button" class="sx-mini-btn ${isAdopted?'accent':''}" ${!isLatest||r.stale?'disabled':''} data-adopt-variant="${idx}" data-result-id="${esc(r.id)}" data-work-id="${esc(w.id)}">${isAdopted?'✓ 当前已采用':'✓ 设为正式开头'}</button><button type="button" class="sx-mini-btn" data-eval-variant="${idx}" data-result-id="${esc(r.id)}" data-work-id="${esc(w.id)}">盲评</button><button type="button" class="sx-mini-btn" data-copy-text="${esc(v.hook_line)}" data-copy-label="备选开头">复制</button></div></div>`;}).join('')}</div></div>`:'';
 const sab=s.sab||{};
 const sabMini=(sab.situation||sab.product_action||sab.user_benefit)?`<div class="sx-sab-mini"><span><b>S:</b> ${esc(sab.situation||'—')}</span><span><b>A:</b> ${esc(sab.product_action||'—')}</span><span><b>B:</b> ${esc(sab.user_benefit||'—')}</span></div>`:'';
 const shotsHtml=shots.length?`<div class="sx-section"><div class="sx-sec-title"><span>分镜执行表</span><small>共 ${shots.length} 镜</small></div><div class="sx-shot-wrap"><table class="sx-shot-table"><thead><tr><th style="width:112px">镜号与结构</th><th style="width:30%">动作画面</th><th style="width:32%">口播</th><th>画面证据与音效</th></tr></thead><tbody>${shots.map((sh,i)=>`<tr><td><span class="sx-shot-id">${esc(sh.id||`S${i+1}`)}</span>${sh.sab_layer?` <span class="badge ready">${esc(sh.sab_layer)}</span>`:''}<div class="sx-shot-time">${esc(sh.time_range||'—')}</div></td><td>${esc(sh.visual||'—')}</td><td class="sx-vo-cell">${esc(sh.voiceover||'—')}</td><td><div class="sx-proof-txt">${esc(sh.visible_result||'—')}</div>${sh.sfx?`<span class="sx-sfx-tag">${esc(sh.sfx)}</span>`:''}</td></tr>`).join('')}</tbody></table></div></div>`:`<div class="report">${md(r.report)}</div>`;
 const d60=s.director_check_60;
 const hasCheck=Boolean(d60&&(d60.hook_verdict||d60.audience_verdict||d60.pain_verdict));
 const checkFold=(hasCheck||constraints.length)?`<details class="sx-fold" style="margin-top:14px"><summary><span>展开脚本自检与合规红线</span><small>${constraints.length?`${constraints.length} 条约束`:'3 项自检'}</small></summary><div class="sx-fold-body">${hasCheck?`<div class="sx-sab-grid"><div class="sx-sab-card"><strong>① 开头留人</strong><p>${esc(d60.hook_verdict||'—')}</p></div><div class="sx-sab-card"><strong>② 人群精准度</strong><p>${esc(d60.audience_verdict||'—')}</p></div><div class="sx-sab-card"><strong>③ 痛点真实度</strong><p>${esc(d60.pain_verdict||'—')}</p></div></div>`:''}${constraints.length?`<div class="sx-constraints" style="margin-top:10px">${constraints.map(c=>`<span class="sx-constraint-tag">${esc(c)}</span>`).join('')}</div>`:''}</div></details>`:'';
 const ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn" data-eval-result="${esc(r.id)}" data-work-id="${esc(w.id)}">送入 7 维盲评</button>${isLatest&&!['running','queued'].includes(w.status)?`<button type="button" class="btn primary" ${checks(state,w,'script').can_advance?'':'disabled title="请先处理上方分镜问题"'} data-advance-run="${esc(w.id)}" data-target-module="production">生成制作单</button>`:''}<button type="button" class="btn sx-cta-sec" data-copy-vo="${esc(r.id)}">复制口播</button><button type="button" class="btn sx-cta-sec" data-export-script="${esc(r.id)}" data-work-id="${esc(w.id)}">下载</button>${isLatest&&!['running','queued'].includes(w.status)?`<button type="button" class="btn" data-run="${esc(w.id)}">重写</button>`:''}</div>`;
 const rawFold=r.report?`<details class="sx-raw-fold"><summary>查看原始 Markdown</summary><div class="report">${md(r.report)}</div></details>`:'';
 return `${metaChips?`<div class="sx-meta-strip">${metaChips}</div>`:''}${hcHtml}${sabMini}${shotsHtml}${abHtml}${ctaHtml}${checkFold}${rawFold}`;
}
function renderGenericStructured(s,r,w,isLatest){
 const secs=Array.isArray(s.sections)?s.sections:[];
 const nextMod=state.modules.find(m=>m.id===w.module)?.next;
 const nextName=nextMod?moduleName(nextMod):'';
 const isProd=r.module==='production'||s.kind==='production';
 const isReview=r.module==='review'||s.kind==='review';
 const gridHtml=secs.length?`<div class="sx-sec-grid">${secs.map(sec=>`<div class="sx-sec-card"><h4>${esc(sec.title||'要点')}</h4><ul>${(sec.bullets||[]).map(b=>{const canGenFrame=isProd&&isLatest&&checks(state,w,'production').can_advance&&active(state,w,'script')?.structured?.shots?.some(sh=>String(b).split(/[\s：:，,。\[【]/).includes(sh.id));return `<li><span>${esc(b)}</span>${canGenFrame?` <button type="button" class="sx-mini-btn accent" style="margin-left:6px;vertical-align:middle" data-gen-frame="${esc(w.id)}" data-frame-cue="${esc(String(b).slice(0,180))}">生成此镜首帧</button>`:''}</li>`;}).join('')}</ul></div>`).join('')}</div>`:`<div class="report">${md(r.report)}</div>`;
 let ctaHtml='';
 if(isLatest&&!['running','queued'].includes(w.status)){
  if(isProd){
   const scriptRes=(state.results||[]).find(x=>x.workId===w.id&&x.module==='script'&&!x.stale&&!x.failed)||r;
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn" data-eval-result="${esc(scriptRes.id)}" data-work-id="${esc(w.id)}">送入 7 维盲评</button><button type="button" class="btn primary" data-desk="feedback" data-owner="${esc(w.id)}">核对原片与发布数据</button><button type="button" class="btn" data-run="${esc(w.id)}">重新生成</button></div>`;
  }else if(isReview){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-advance-run="${esc(w.id)}" data-target-module="script">结合本次复盘重写脚本</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">重新复盘</button></div>`;
  }else if(nextMod){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-advance-run="${esc(w.id)}" data-target-module="${esc(nextMod)}">进入「${esc(nextName)}」 →</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">重新运行</button></div>`;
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
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-eval-result="${esc(r.id)}" data-work-id="${esc(w.id)}">一键送入 7 维防污染盲评</button><button type="button" class="btn sx-cta-sec" data-copy-vo="${esc(r.id)}">复制纯文本口播稿</button><button type="button" class="btn sx-cta-sec" data-export-script="${esc(r.id)}" data-work-id="${esc(w.id)}">下载执行脚本</button></div>`;
  }else if(r.module==='needs'&&w.module==='needs'){
   ctaHtml=`<div class="sx-cta-bar"><button type="button" class="btn primary sx-cta-main" data-desk="selected" data-owner="${esc(w.id)}">确认方向与证据</button><button type="button" class="btn sx-cta-sec" data-run="${esc(w.id)}">重新检索</button></div>`;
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
 return `<section class="panel ${isLatest?'sx-result-hero':'sx-result-archived'}"><div class="result-head"><div><div class="sx-result-title-row"><h3>${esc(r.summary||'本轮执行结果')}</h3>${modePill}</div><small>${esc(moduleName(r.module))} · v${r.revision} · ${when(r.created_at)}${r.latency_ms?` · ${(r.latency_ms/1000).toFixed(1)}s`:''}</small></div>${r.failed?'未完成':badge(r.stale?'muted':'ready',r.stale?'旧版本归档':isLatest?'当前结果':'已保存')}</div>${r.breakdown_input?`<p class="hint">输入范围：${r.breakdown_input.image_asset_ids.length?`已附 ${r.breakdown_input.image_asset_ids.length} 张静帧；`:'无静帧；'}执行器未播放原视频、未听音。</p>`:''}${inner}${r.next&&!st?`<div class="note">下一步：${esc(r.next)}</div>`:''}</section>`;
}
const navItems=[['home','工作台','home'],['tasks','作品任务','film'],['diagnosis','复盘与诊断','chart'],['library','素材库','library'],['methods','方法库','book'],['settings','设置','settings']];
const stageNames={needs:'需求调研',script:'脚本分镜',production:'制作准备',review:'发布复盘',ads:'投流诊断',shop:'店铺诊断',breakdown:'视频拆解',score:'脚本盲评'};
const mainStages=['needs','script','production','review'];
const labelOf=m=>stageNames[m]||moduleName(m);
function pageTitle(title,actions='',caption=''){
 return `<div class="page-title"><div><h1>${esc(title)}</h1>${caption?`<p>${esc(caption)}</p>`:''}</div><div class="actions">${actions}</div></div>`;
}
const newProduct=()=>`<button class="btn primary" data-new-product>${icon('plus')}新建产品</button>`;
const breakdown=()=>`<button class="btn" data-action="new-breakdown">${icon('cut')}拆解视频</button>`;
const remakeButton=(work='',label='视频复刻')=>`<button class="btn" data-remake="${esc(work)}">${icon('film')}${label}</button>`;
const sessionRead=k=>{try{return sessionStorage.getItem('shixu:'+k)}catch{return ''}};
const sessionWrite=(k,v)=>{try{sessionStorage.setItem('shixu:'+k,v)}catch{}};
function shell(content){
 const waiting=pendingItems().length;
 const title=route==='models'?'模型与用量':route==='assistant'?'拾序 Agent':route==='studio'?'拆解与复刻':navItems.find(x=>x[0]===route)?.[1]||'工作台';
 const current=state.works.find(w=>w.id===selected);
 const nav=([id,name,ic])=>`<button type="button" class="nav-item ${route===id?'active':''}" data-route="${id}" ${route===id?'aria-current="page"':''}>${icon(ic)}<span>${name}</span></button>`;
 document.title=(current?.title||title)+' · 拾序';
 return `<div class="layout ux-${route} ${current?'is-detail':''}"><a class="skip-content" href="#content">跳到主要内容</a>
 <aside class="sidebar"><button class="wordmark" data-route="home" aria-label="拾序工作台">
 <svg viewBox="0 0 38 38" aria-hidden="true"><path stroke="none" fill="#deebc6" d="M3 9Q3 6 6 5L24 0 36 6 14 14Z"/><path fill="#9ac5a3" stroke="none" d="M3 12 14 17 36 9 36 17 14 25 3 20Z"/><path fill="#f2bd76" stroke="none" d="M3 23 14 28 36 20 36 28 14 36 3 31Z"/></svg>
 <strong>拾序</strong></button>
 <nav class="nav" aria-label="主导航">${nav(['assistant','拾序 Agent','chat'])}<span class="nav-label">创作空间</span>${navItems.slice(0,3).map(nav).join('')}${nav(['studio','拆解与复刻','cut'])}<span class="nav-label">资源管理</span>${navItems.slice(3,5).map(nav).join('')}${nav(['models','模型与用量','models'])}</nav>
 <div class="rail-foot">${nav(navItems[5])}<button class="device" data-ux="storage">${icon('device')}<span>数据存储<small>云端与浏览器</small></span>${icon('right')}</button></div></aside>
 <main class="main"><header class="topbar"><div class="crumb"><button data-route="home" aria-label="返回工作台">${icon('panels')}<span>我的空间</span></button>${icon('right')}<button data-route="${route}">${title}</button>${current?icon('right')+'<span>'+esc(current.title)+'</span>':''}</div>
 <div class="bar-tools"><button class="find-any" data-ux="search" aria-label="搜索工作台">${icon('search')}<span>搜索作品、素材和方法</span><kbd>Ctrl K</kbd></button>
 ${route==='assistant'?'':'<button type="button" class="agent-launch" data-ask-agent aria-label="问拾序" aria-haspopup="dialog">'+icon('chat')+'<span>问拾序</span></button>'}
 <button class="icon-btn" data-ux="theme" aria-label="切换明暗主题" title="切换明暗主题">${icon(document.documentElement.dataset.theme==='dark'?'sun':'moon')}</button>
 <button class="icon-btn" data-ux="queue" aria-label="待处理事项，${waiting} 条" title="待处理事项">${icon('bell')}${waiting?'<i></i>':''}</button><button class="only-mobile icon-btn" data-route="settings" aria-label="设置">${icon('settings')}</button></div>
 </header><div id="content" tabindex="-1" class="page">${content}</div></main></div>`;
}
function progressOf(w){
 const step=w.module, record=active(state,w,step), script=active(state,w,'script');
 const snap=matched(state,w,script)[0];
 const first=state.results.find(r=>r.workId===w.id&&r.module===step&&!r.stale);
 const info=(group,title,action,tone='sage')=>({group,title,action,tone,snap,step});
 if(['queued','running'].includes(w.status))return info('working','生成中','查看进度','blue');
 if(first?.failed)return info('todo','需重试','查看原因','amber');
 if(w.status==='cancelled')return info('todo','已暂停','继续任务','gray');
 if(state.cards.some(c=>c.workId===w.id&&c.state==='open')||w.status==='waiting_user')return info('todo','待确认','查看待办','amber');
 if(step==='review'&&record)return info('data','已复盘','查看复盘');
 if(snap)return info('data',snap.window_hours>=72?'可复盘':'已录数据','查看作品','blue');
 if(step==='needs'&&w.research_approved)return info('working','方向已定','继续写脚本');
 if(w.status==='draft'||!record)return info('draft','草稿','继续创作','gray');
 if(step==='needs')return info('todo','待定方向','确认方向','amber');
 if(['script','production'].includes(step)&&record.structured&&!checks(state,w,step).can_advance)return info('todo','待修改','查看问题','amber');
 return info('working',step==='script'?'已有脚本':step==='production'?'已有制作单':'已有结果','查看'+(step==='script'?'脚本':'结果'));
}
function photoFor(w){
 const pool=(w.asset_ids||[]).map(id=>state.assets.find(a=>a.id===id)).filter(a=>a&&usableAsset(a)&&/^\.(jpg|png|webp|jpeg|gif)$/i.test(a.extension)&&assetFileUrl(a));
 return pool.find(a=>a.category==='media')||pool[0];
}
function workRow(w){
 const p=progressOf(w),pic=photoFor(w);
 return `<button class="project-row" data-work="${esc(w.id)}">
 <span class="thumb ${w.module}">${pic?`<img src="${esc(assetFileUrl(pic))}" alt="">`:icon(w.module==='needs'?'search':'film')}</span>
 <span class="project-name"><strong>${esc(w.title)}</strong><small>${esc([labelOf(w.module),w.revision?'v'+w.revision:'',w.platform].filter(Boolean).join(' · '))}</small></span>
 <span class="token ${p.tone}">${p.title}</span><span class="work-when">${when(w.updated_at)}</span>${icon('right')}</button>`;
}
const recent=()=>[...state.works].sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
function workList(items){
 return items.length?`<div class="project-list">${items.map(workRow).join('')}</div>`:empty('还没有作品，先新建产品。','film');
}
function pendingItems(){
 const cards=state.cards.filter(c=>c.state==='open');
 const items=recent().filter(w=>!cards.some(c=>c.workId===w.id)&&progressOf(w).group==='todo');
 return [...cards.map(c=>({card:c,work:state.works.find(w=>w.id===c.workId),title:/demo|示例/i.test(c.title)?'阶段确认 · 示例':c.title})),...items.map(w=>({work:w,title:progressOf(w).title}))];
}
function home(){
 const works=recent(), open=pendingItems(), reviews=pending(scan(state));
 const hero=works.find(w=>w.id===sessionRead('recent'))||works[0], progress=hero&&progressOf(hero);
 const priorities=open.slice().sort((a,b)=>Number(/示例/.test(a.title))-Number(/示例/.test(b.title))).slice(0,3);
 const savedStage=hero&&viewingStageByWork[hero.id];
 const shortcuts=[['chat','拾序 Agent',reviews.length?'有 '+reviews.length+' 条发布记录待处理':'查作品、看复盘提醒','data-route="assistant"'+(reviews.length?' data-check-queue':'')],['book','方法库',coverage.cards+' 张方法卡','data-route="methods"'],['scan','脚本盲评','按 7 个维度检查脚本','data-home-module="score"'],['upload','导入素材','图片、链接与笔记','data-action="import"'],['chart','记录发布数据','关联脚本和发布版本','data-action="snapshot"']];
 const date=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
 const photos=state.assets.filter(a=>usableAsset(a)&&assetFileUrl(a)&&/^\.(jpg|png|webp|jpeg|gif)$/i.test(a.extension)).slice(0,4);
 const featured=hero?`<span class="resume-kicker">${icon('history')}${hero.id===sessionRead('recent')?'继续上次创作':'最近更新'}</span><h2>${esc(hero.title).replaceAll('｜','<span class="divide">｜</span>')}</h2>
 <p>${esc([labelOf(savedStage||hero.module),savedStage?'上次浏览':progress.title,hero.creative_requirements?.max_duration_seconds?hero.creative_requirements.max_duration_seconds+' 秒':'',hero.platform].filter(Boolean).join('  ·  '))}</p>
 <button class="btn primary" ${'data-work="'+esc(hero.id)+'"'}>${savedStage?'继续查看':progress.snap?'查看作品':progress.action}${icon('arrow')}</button>`:`<h2>从你的第一款产品开始</h2><p>填写产品名，就可以先存为草稿。</p>${newProduct()}`;
 return pageTitle('工作台',breakdown()+remakeButton()+newProduct(),date)+`<div class="dash">
 <section class="resume">${featured}</section>
 <section class="surface pending-list"><div class="section-top"><h2>待处理 <span class="counter">${open.length}</span></h2>${open.length?`<button class="small-link" data-ux="queue">全部${icon('right')}</button>`:''}</div>
 ${priorities.length?`<div class="priorities">${priorities.map(item=>`<button ${item.card?'data-ux="queue"':'data-work="'+esc(item.work.id)+'"'}><span class="token amber">${esc(item.card?(/示例/.test(item.title)?'示例待办':'待确认'):item.title)}</span><span>${esc(item.work?.title||item.card?.text)}</span>${icon('right')}</button>`).join('')}</div>`:`<div class="done-line">${icon('check')}没有待确认的事项</div>`}</section>
 <section class="surface recent-list"><div class="section-top"><h2>最近作品</h2><button class="small-link" data-route="tasks">全部作品 ${icon('right')}</button></div>${workList(works.slice(0,5))}</section>
 <div class="resources"><section class="surface">${queueHtml()}</section><section class="surface"><div class="section-top"><h2>常用工具</h2></div>${shortcuts.map(([ic,t,sub,attrs])=>`<button class="shortcut" ${attrs}><span class="mini-art ${ic}">${icon(ic)}</span><span><strong>${t}</strong><small>${sub}</small></span>${icon('right')}</button>`).join('')}</section>
 <section class="surface"><div class="section-top"><h2>最近素材</h2><button class="small-link" data-route="library">素材库 ${icon('right')}</button></div><div class="photo-strip">${photos.map(a=>`<button data-asset="${esc(a.id)}" title="${esc(a.title)}"><img alt="${esc(a.title)}" src="${esc(assetFileUrl(a))}"></button>`).join('')||'暂无图片'}</div></section></div>
 </div>`;
}
function tasks(){
 const q=taskSearch.trim().toLowerCase(), all=recent().filter(w=>[w.title,w.platform,w.market,w.strategy?.pain,w.brief,labelOf(w.module)].join(' ').toLowerCase().includes(q));
 const groups={all:'全部',todo:'待处理',draft:'草稿',working:'创作中',data:'发布与复盘'};
 const by=g=>all.filter(w=>g==='all'||progressOf(w).group===g);
 const items=by(taskGroup);
 if(taskSort==='best'){
  const rate=w=>{const s=progressOf(w).snap;return s?.window_hours>=72&&s.views>0&&s.product_clicks!=null?s.product_clicks/s.views:-1};
  items.sort((a,b)=>rate(b)-rate(a));
 }
 return pageTitle('作品任务',`<button class="btn" data-action="new">自定义任务</button>`+newProduct())+`<section class="surface">${queueHtml("wide")}</section><section class="surface">
 <div class="tool-line">${filterSearch('task-search','搜索作品、方向或市场',taskSearch)}
 <select class="pick" aria-label="排列顺序" id="task-sort"><option value="recent">最近更新</option><option value="best" ${taskSort==='best'?'selected':''}>72 小时以上点击率</option></select></div>
 <div class="tabs">${Object.entries(groups).map(([id,t])=>`<button data-task-group="${id}" aria-pressed="${id===taskGroup}">${t}<small>${by(id).length}</small></button>`).join('')}</div>
 ${items.length?workList(items):empty('没有符合条件的作品。','search')+'<button class="btn" data-reset-task-filters>清除筛选</button>'}</section>`;
}
function filterSearch(id,hint,value){
 return `<label class="ux-search">${icon('search')}<input type="search" aria-label="${hint}" id="${id}" placeholder="${hint}" value="${esc(value)}"></label>`;
}


function card(c){return `<article class="attention-card"><h3>${icon('bell')} ${esc(/demo|示例/i.test(c.title)?'阶段确认 · 仅供演示':c.title)}</h3><p>${esc(c.text)}</p><div class="card-actions">${c.state==='open'?c.options.map((o,i)=>`<button class="btn small ${i===0?'primary':''}" data-answer="${c.id}" data-choice="${i}">${esc(/demo|示例/i.test(c.title)?'模拟'+o:o)}</button>`).join(''):badge('muted',c.state==='decided'?'已回答，等待接续':'已处理')}</div>${c.workId?`<button class="small-link" data-work="${esc(c.workId)}">查看关联作品 →</button>`:''}</article>`;}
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

function library(){
 const q=search.trim().toLowerCase();
 const assets=state.assets.filter(a=>[a.title,a.note,...a.tags].join(' ').toLowerCase().includes(q))
  .filter(a=>methodFilter?usableAsset(a)&&a.method_roles?.length&&(methodFilter==='all'||a.method_roles.includes(methodFilter)):!category||a.category===category);
 const options=(entries,prefix='')=>entries.map(([key,name])=>`<option value="${prefix+esc(key)}" ${(prefix?methodFilter===key:!methodFilter&&category===key)?'selected':''}>${esc(name)}</option>`).join('');
 return pageTitle('素材库',`<button class="btn" data-desk="bank">素材与经验</button><button class="btn" data-action="capture-reference">收藏创作参考</button>
 <button class="btn primary" data-action="import">${icon('upload')}导入素材</button>`)+
 `<section class="tool-line">${filterSearch('asset-search','搜索素材、镜头或标签',search)}
 <select class="pick" id="collection" aria-label="素材分类"><option value="">全部素材</option><optgroup label="素材类型">${options(Object.entries(state.categories))}</optgroup>
 <optgroup label="创作用途">${options([['all','全部创作参考'],...Object.entries(state.creative_method_roles||{})],'method:')}</optgroup></select><small>${assets.length} 份素材</small></section>
 ${assetCards(assets)}`;
}
let methodQ='',methodGroup='',mode='cards',limit=18;
const groupName=id=>coverage.groups.find(g=>g.id===id)?.title||'';
function methodResults(){
 const q=methodQ.trim().toLowerCase();
 const hit=m=>(!methodGroup||m.group===methodGroup)&&[groupName(m.group),...Object.values(m)].join(' ').toLowerCase().includes(q);
 const cards=methods.filter(hit),topics=videoIndex.map((x,i)=>({...x,number:i+1})).filter(hit);
 const listing=mode==='cards'?cards:topics;
 const tile=m=>`<article class="surface method-tile"><div class="section-top"><small>${esc(groupName(m.group))} · ${esc(m.id)}</small>
 <button class="small-link" data-copy-text="${esc([m.title,m.rule,m.when,m.boundary].join('\n'))}" data-copy-label="方法">复制</button></div>
 <h2>${esc(m.title)}</h2><p>${esc(m.rule)}</p><small>适用 · ${esc(m.when)}</small><small>注意 · ${esc(m.boundary)}</small></article>`;
 const topic=m=>`<article class="topic"><small>#${m.number}　${esc(groupName(m.group))}</small><strong>${esc(m.tags.join(' · ')||'未标注主题')}</strong>
 <span>${m.methods.map(id=>`<button class="small-link" data-ux="method" data-key="${esc(id)}">${esc(id)}</button>`).join(' ')}</span></article>`;
 return `<div class="tabs"><button data-ux="cards" aria-pressed="${mode==='cards'}">方法卡<small>${cards.length}</small></button><button data-ux="index" aria-pressed="${mode==='index'}">视频主题索引<small>${topics.length}</small></button></div>
 <div class="${mode==='cards'?'tile-grid':'surface'}">${listing.slice(0,limit).map(mode==='cards'?tile:topic).join('')||empty('没有匹配的内容，试试其他关键词。','search')}</div>
 ${listing.length>limit?`<button class="btn more" data-ux="more">再看 ${Math.min(listing.length-limit,18)} 条</button>`:''}`;
}
function methodsView(){
 return pageTitle('方法库','',`${coverage.videos} 条视频按主题分类，其中 ${coverage.sourceVideos} 条提炼出 ${coverage.cards} 张方法卡。效果还需用自己的作品验证。`)+
 `<div class="tool-line">${filterSearch('method-search','搜索做法、场景或注意事项',methodQ)}
 <select id="method-group" class="pick" aria-label="方法分类"><option value="">全部分类</option>${coverage.groups.map(g=>`<option value="${g.id}" ${g.id===methodGroup?'selected':''}>${esc(g.title)}</option>`).join('')}</select></div>
 <div id="method-results">${methodResults()}</div>`;
}
function renderVideoAside(w,reports,cards){
 const needsStruct=reports.find(r=>!r.stale&&!r.failed&&r.structured?.kind==='needs')?.structured||null;
 const scenes=Array.isArray(needsStruct?.real_scenes)?needsStruct.real_scenes:[];
 const missing=Array.isArray(needsStruct?.missing_materials)?needsStruct.missing_materials.filter(Boolean):[];
 const l5=needsStruct?.audience?.l5_native_aesthetics||'';
 const assets=w.asset_ids.map(k=>state.assets.find(a=>a.id===k)).filter(a=>a&&usableAsset(a));
 const scenesBlock=scenes.length
  ? scenes.map((sc,idx)=>{
     const refUrl=safeUrl(sc.ref_search_url);
     const imgs=(Array.isArray(sc.preview_images)?sc.preview_images:[]).filter(img=>safeUrl(img?.thumb));
     const ch=getNeedsChoices(w,needsStruct);
     const on=ch.sceneIndex===idx;
     const photosHtml=imgs.length?`<div class="sx-scene-photos">${imgs.map(img=>`<button type="button" class="sx-scene-photo" data-lightbox-src="${esc(safeUrl(img.thumb))}" data-lightbox-title="${esc(sc.scene_name||'目标国家实景底图')}" data-lightbox-url="${esc(safeUrl(img.url)||safeUrl(img.thumb))}" title="点击放大查看实景底图"><img loading="lazy" src="${esc(safeUrl(img.thumb))}" alt="${esc(sc.scene_name||'实景底图')}" onerror="const btn=this.closest('.sx-scene-photo');const wrap=btn?.parentElement;if(btn)btn.remove();if(wrap&&!wrap.children.length)wrap.remove();"><span>🔍 ${esc(img.source||'实景')}</span></button>`).join('')}</div>`:'';
     return `<article class="sx-video-scene-card sx-pickable-card ${on?'selected':''}" aria-pressed="${on}" data-pick-scene="${idx}" data-work-id="${esc(w.id)}" role="button" tabindex="0">${photosHtml}<div class="sx-pain-top"><span class="sx-pain-tag">${esc(sc.scene_name||'本土实景底图')}</span><span class="sx-pick-badge ${on?'on':''}">${on?'✓ 已选作主场景':'点击选中'}</span></div>${sc.usage_context?`<p class="sx-pain-summary"><strong>使用场景：</strong>${esc(sc.usage_context)}</p>`:''}${sc.visual_details?`<p class="sx-pain-summary"><strong>环境细节：</strong>${esc(sc.visual_details)}</p>`:''}<div class="sx-pain-foot">${refUrl?`<a class="sx-source-btn is-search" href="${esc(refUrl)}" target="_blank" rel="noopener noreferrer">🖼 搜更多该国实景底图 ↗</a>`:''}</div></article>`;
    }).join('')
  : '';
 const l5Block=l5?`<div class="sx-subcard warn" style="margin-top:12px"><h4>原生感置景与避坑约束</h4><p>${esc(l5)}</p></div>`:'';
 const missingBlock=missing.length?`<div class="sx-subcard info" style="margin-top:12px"><h4>待补实拍与产品素材</h4><ul>${missing.map(x=>`<li>${esc(typeof x==='string'?x:(x.text||x.summary||JSON.stringify(x)))}</li>`).join('')}</ul></div>`:'';
 const imgAssets=assets.filter(a=>['.png','.jpg','.jpeg','.webp','.gif'].includes(String(a.extension||'').toLowerCase())&&assetFileUrl(a));
 const docAssets=assets.filter(a=>!imgAssets.includes(a));
 const imgGridHtml=imgAssets.length?`<div class="sx-ref-img-grid">${imgAssets.map(a=>{const u=assetFileUrl(a);return `<button type="button" class="sx-scene-photo" data-lightbox-src="${esc(u)}" data-lightbox-title="${esc(a.title)}" title="点击放大查看产品参考图"><img loading="lazy" src="${esc(u)}" alt="${esc(a.title)}"><span>${esc(a.title)}</span></button>`;}).join('')}</div>`:'';
 const frames=Array.isArray(w.generated_frames)?w.generated_frames:[];
 const currentScript=active(state,w,'script');
 const chForFrame=needsStruct?getNeedsChoices(w,needsStruct):{sceneIndex:0};
 const activeScene=scenes[chForFrame.sceneIndex]||scenes[0]||null;
 const firstProdImg=imgAssets[0]||null;
 const frameReadyLine=`实景底图：${activeScene?.scene_name||'自动匹配'}${activeScene?.preview_images?.length?' ✓':''} ｜ 产品图：${firstProdImg?'已上传 ✓':'未上传（按品名融合）'}`;
 const framesHtml=frames.length?`<div class="sx-gen-frames">${frames.map((f,i)=>`<div class="sx-gen-frame-item"><button type="button" class="sx-scene-photo" data-lightbox-src="${esc(f.dataUrl)}" data-lightbox-title="${esc(`${w.title} · 合成首帧 #${i+1}`)}" title="点击高清放大"><img src="${esc(f.dataUrl)}" alt="合成首帧"><span>${f.script_id&&f.script_id===currentScript?.id?'本版':f.script_id?'历史版本':'未绑定脚本'} · 合成首帧 #${i+1}</span></button><div class="sx-gen-frame-foot"><small>${esc(f.scene_name||'实景融合')}${f.used_scene_image&&f.used_product_image?' · 双图融合':''}</small><a class="sx-mini-btn" href="${esc(f.dataUrl)}" download="${esc((w.title||'frame').replace(/[^\w\u4e00-\u9fa5-]+/g,'_'))}_frame_${i+1}.png">⬇ 下载</a></div></div>`).join('')}</div>`:'';
 const frameGenBlock=`<div class="sx-frame-gen-box"><div class="sx-sec-title" style="margin:0 0 8px"><span>生成首帧图</span><small>实景底图 + 产品图</small></div><p class="hint" style="margin:0 0 10px">${esc(frameReadyLine)}</p><button type="button" class="btn primary small" style="width:100%" data-gen-frame="${esc(w.id)}">合成视频首帧</button>${framesHtml}</div>`;
 const assetsBlock=`<div class="panel" style="margin-top:14px"><div class="section-heading" style="margin-top:0"><h2>关联素材</h2><button class="small-link" data-action="edit" data-id="${w.id}">管理素材</button></div>${imgGridHtml}${docAssets.length>3?`<details class="asset-docs"><summary>关联文档 · ${docAssets.length} 份</summary>`:''}${docAssets.map(a=>`<div class="activity"><button class="small-link" data-asset="${a.id}">${esc(a.title)}</button></div>`).join('')}${docAssets.length>3?'</details>':''}${!assets.length?'<p class="hint" style="margin:6px 0 0">还没有素材。可从素材库关联产品图或资料。</p>':''}</div>`;

 const auditFold=`<details class="sx-fold" style="margin-top:14px"><summary><span>制作检查</span><small>记录与审核</small></summary><div class="sx-fold-body">${gateButton(w,esc)}<div class="metadata" style="margin-top:12px"><div><label>任务编号</label><p>${esc(w.id)}</p></div></div></div></details>`;
 const stage=viewingStageByWork[w.id]||w.module;
 const scenesPanel=scenes.length&&stage!=='review'?`<section class="panel sx-video-panel"><h2>${stage==='needs'?'选择主场景':'参考场景'}</h2><div class="sx-video-scene-stack">${scenesBlock}</div>${l5Block}</section>`:'';
 const framePanel=(currentScript&&['production','script'].includes(stage))||frames.length?
  `<details class="sx-fold"><summary>视频首帧${frames.length?' · '+frames.length:''}</summary>${currentScript?frameGenBlock:framesHtml}</details>`:'';
 return `${cards.map(card).join('')}${scenesPanel}${missingBlock}${assetsBlock}${framePanel}${auditFold}`;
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
 const subLine=[w.market,w.platform,'v'+w.revision,when(w.updated_at)].filter(Boolean).join(' · ');
 const isPreviewingOther=viewStage!==w.module;
 const go=(m,t)=>`<button type="button" class="btn" data-step-stage="${m}" data-work-id="${esc(w.id)}">${t}</button>`;
 const stageBanner=isPreviewingOther?`<div class="stage-tip">正在查看${labelOf(viewStage)} ${go(w.module,'回到'+labelOf(w.module))}</div>`:'';
 const script=active(state,w,'script'),needs=active(state,w,'needs');
 const issue=runIssue(state,w,viewStage);
 const lockedReview=viewStage==='review'&&w.module!=='review'&&mainStages.includes(w.module);
 const unavailable=issue||lockedReview;
 const hints={needs:'先找出谁会买、为什么买，再选定一个购买动机。',script:'根据产品要求生成分镜、口播和开头备选。',production:'按分镜安排机位、动作和实拍素材。',review:'关联发布数据、核对原片，再分析这版作品的表现。'};
 const runLabel={needs:'开始调研',script:'生成脚本',production:'生成制作单',review:'开始复盘',breakdown:'开始拆解'};
 let next=`<button class="btn primary" ${isPreviewingOther?`data-advance-run="${esc(w.id)}" data-target-module="${esc(viewStage)}"`:`data-run="${esc(w.id)}"`} ${!viewModAvailable||isRunning||w.status==='waiting_user'?'disabled':''}>${icon('play')}${error?.failed?'重新尝试':runLabel[viewStage]||'开始'+labelOf(viewStage)}</button>`;
 if(lockedReview)next=script?'':go('script','先完成脚本');
 else if(issue)next=viewStage==='production'?go('script','查看脚本'):needs?go('needs','返回调研确认方向'):go('needs','先做需求调研');
 if(cards.length&&!isPreviewingOther)next='';
 const mainHero=isRunning&&!isPreviewingOther?renderLoadingSkeleton(w):focusedResult?
  renderResultCard(focusedResult,w,{isLatest:!isPreviewingOther}):
  `<section class="panel launch"><h2>${labelOf(viewStage)}</h2>
  <p>${esc(cards.length&&!isPreviewingOther?'请先处理待确认事项。':issue||hints[viewStage]||w.brief)}</p>
  <div class="actions">${next}${isPreviewingOther||unavailable?'':`<button class="btn" data-action="edit" data-id="${esc(w.id)}">修改要求</button>`}</div></section>`;
 const briefFold=`<details class="sx-fold"><summary><span>任务要求与管理</span><small>${esc(scopeName(w.change_scope||'full'))}${w.affected_shot_ids?.length?' · '+esc(w.affected_shot_ids.join('、')):''}</small></summary><div class="sx-fold-body"><p class="brief">${esc(w.brief||'尚未补充任务要求。')}</p><div class="card-actions"><button class="btn small" data-run="${w.id}" ${['queued','running','waiting_user'].includes(w.status)||!modAvailable?'disabled':''}>${icon('play')}${w.status==='running'?'正在执行':'重新运行本轮'}</button><button class="btn small" data-action="edit" data-id="${w.id}">修改要求或切换模块</button>${['queued','running','waiting_user'].includes(w.status)?`<button class="btn small danger" data-cancel="${w.id}">暂停任务</button>`:''}<button class="btn small danger" style="margin-left:auto" data-delete-work="${esc(w.id)}">删除任务</button></div></div></details>`;
 const workflowFold=`<details class="sx-fold"><summary><span>创作参考与开头对照</span><small>选参考卡 · 版本对照</small></summary><div class="sx-fold-body">${creativeWorkPanel(w,state.assets,esc,state.creative_method_roles)}</div></details>`;
 const historyFold=history.length?`<details class="sx-fold"><summary><span>其他阶段与历史版本</span><small>共 ${history.length} 条记录</small></summary><div class="sx-fold-body sx-history-stack">${history.map(r=>renderResultCard(r,w,{isLatest:false})).join('')}</div></details>`:'';
 const runningWithPrev=(isRunning&&!isPreviewingOther&&latest)?`<details class="sx-fold" style="margin-top:16px"><summary><span>上一版结果（参考）</span><small>${esc(moduleName(latest.module))} · v${latest.revision}</small></summary><div class="sx-fold-body">${renderResultCard(latest,w,{isLatest:false})}</div></details>`:'';
 const progress=progressOf(w);
 const steps=mainStages.map((id,i)=>{
  const done=checks(state,w,id).can_advance;
  return `<button data-step-stage="${id}" data-work-id="${esc(w.id)}" aria-pressed="${viewStage===id}"><span class="${done?'done':''}">${done?icon('check'):i+1}</span>${labelOf(id)}</button>`;
 }).join('');
 const tools=`<details class="extra-tools"><summary>更多工具</summary><div class="surface">
 ${['breakdown','ads','shop'].map(id=>go(id,labelOf(id))).join('')}${viewStage==='breakdown'?'':remakeButton(w.id)}
 <button class="btn" data-eval-result="${esc(script?.id||'')}" data-work-id="${esc(w.id)}">脚本盲评</button></div></details>`;
 const desk=renderDesk(state,w,viewStage,focusedResult);
 return pageTitle(w.title,`<span class="token ${progress.tone}">${progress.title}</span><button class="btn" type="button" data-desk="trace" data-owner="${esc(w.id)}">过程与归因</button>${tools}`,subLine)+
 `<div class="workflow" aria-label="创作进度">${steps}</div>${stageBanner}
 <div class="details sx-dual-workspace"><section class="sx-detail-main">
 ${viewStage==='breakdown'?`<div class="rm-cta"><strong>按参考视频的动作和节奏制作</strong>${remakeButton(w.id,'用 Hypit 复刻')}</div>`:''}
 ${error?.failed&&!isRunning?`<div class="note" role="alert">${esc(error.report)}
 ${focusedResult?`<p>下方保留的是上次成功生成的结果。</p>${!isPreviewingOther?`<button class="btn small" data-run="${esc(w.id)}">重新生成</button>`:''}`:''}</div>`:''}
 ${focusedResult||isRunning||unavailable?desk+mainHero:mainHero+desk}
 ${runningWithPrev}<div class="sx-folds">${briefFold}${workflowFold}${historyFold}</div></section>
 <aside class="sx-detail-aside">${renderVideoAside(w,reports,cards)}</aside></div>`;
}
function diagnosis(){
 const demo=state.snapshots.filter(s=>s.demo), real=state.snapshots.filter(s=>!s.demo);
 const tasks=state.works.filter(w=>['review','ads','shop'].includes(w.module));
 const row=s=>{
  const version=state.results.find(r=>r.id===s.result_id&&r.module==='script'),work=version&&state.works.find(w=>w.id===version.workId);
  const pct=v=>v==null?null:v+'%';
  const values={'播放量':s.views,'3 秒留存':pct(s.retention_3s),'完播率':pct(s.completion_rate),'商品点击':s.product_clicks,'订单':s.orders,'盲评分':s.blind_score_v0};
  return `<article class="metrics"><div class="section-top"><strong>${esc(s.video_id||'未命名视频')}</strong>
   ${s.demo?'':work?`<button class="small-link" data-work="${esc(work.id)}">${esc(work.title)} · v${version.revision} ${icon('right')}</button>`:'<small>未关联脚本</small>'}</div>
   <small>${esc([s.account,s.traffic_source,s.captured_at?'采集于 '+when(s.captured_at):'',s.window_hours!=null?'发布后 '+Math.floor(s.window_hours*10)/10+' 小时':''].filter(Boolean).join(' · '))}</small>
   <dl>${Object.entries(values).map(([k,v])=>`<div><dt>${k}</dt><dd>${v==null?'未知':esc(v)}</dd></div>`).join('')}</dl>
   ${!s.demo?`<div class="section-top"><small>${esc(!work?'未关联脚本，仅供单独观察。':observation(s).reason)}</small>${work?`<button class="small-link" data-desk="trace" data-owner="${esc(work.id)}">过程与归因</button>`:''}<button class="btn small" data-diagnose="${esc(s.id)}">建立诊断任务</button></div>`:''}</article>`;
 };
 return pageTitle('复盘与诊断',`<button class="btn primary" data-action="snapshot">${icon('plus')}记录发布数据</button>`)+
 `<div class="stack"><section class="surface"><h2>发布记录 <span class="counter">${real.length}</span></h2>
 ${real.map(row).join('')||empty('还没有发布记录。选择对应脚本版本，填入视频后台的数据。','chart')}</section>
 ${tasks.length?`<section class="surface"><h2>复盘任务</h2>${workList(tasks)}</section>`:''}
 ${demo.length?`<details class="surface"><summary>查看 ${demo.length} 条演示数据</summary><p class="hint">仅展示报表格式，不参与作品复盘。</p>${demo.map(row).join('')}</details>`:''}</div>`;
}
let settingsTab='local';
function settings(){
 const sections={local:'数据存储',integration:'可用服务',feishu:'飞书连接',supervision:'制作检查'};
 return pageTitle('设置')+`<div class="tabs">${Object.entries(sections).map(([k,t])=>`<button data-ux="setting" data-key="${k}" aria-pressed="${k===settingsTab}">${t}</button>`).join('')}</div>`+
 (settingsTab==='feishu'?'<div id="feishu-mount" class="stack"></div>':settingsTab==='integration'?integrationView(state,esc):settingsTab==='supervision'?supervisionView(state,esc):
 `<div class="stack"><section class="surface"><h2>云端作品</h2><p>飞书和拾序 Agent 提交的新品、调研、分镜与执行记录会同步到云端，换设备后用飞书登录即可查看。</p><a class="small-link" href="?view=tasks">查看云端作品 →</a></section><section class="surface"><h2>浏览器记录</h2><p>普通草稿和手动复盘保存在当前浏览器。切换设备或清除浏览器数据前，请先导出记录。大文件可能只在本次打开时可用，请保留原件。</p>
 <div class="actions"><button class="btn primary" data-export-workspace>导出浏览器记录</button><button class="btn" data-ux="arch">查看数据使用说明</button></div></section>
 <section class="surface"><h2>恢复初始示例</h2><p>只清除当前浏览器的演示记录，云端作品会保留。</p><button class="btn danger" data-ux="reset">重置演示数据</button></section></div>`);
}
let productId='';
const pageViews={models:()=>'<div id="models-mount"></div>',assistant:()=>productId?workHtml(productId):'<div id="assistant-mount"></div>',studio:()=>'<div id="studio-mount"></div>',home,tasks,diagnosis,library,methods:methodsView,settings};
let remake,remakeEntry;
let mountCenter,mountAssistant,agentEntry=new URL(location.href).searchParams.get('try')==='review'?'example':null;
const agentPanel=document.createElement('dialog');
agentPanel.id='agent-panel';
agentPanel.setAttribute('aria-label','拾序 Agent');
agentPanel.innerHTML=`<div class="agent-head"><strong>${icon('chat')} 拾序 Agent</strong><button type="button" class="small-link" data-route="assistant">展开对话</button><button type="button" class="agent-close" aria-label="关闭拾序 Agent">×</button></div>
 <div id="agent-quick" class="actions"></div><div id="agent-side"></div>`;
document.body.append(agentPanel);
function assistant(){
 return mountAssistant??=createAssistant({esc,icon,api,refresh,getState:()=>state,toast,snapshotForm,describe:work=>({...progressOf(work),stage:stageNames[work.module]||'作品'})});
}
function showAssistant(){
 if(route==='assistant')return;
 const work=state.works.find(w=>w.id===selected);
 const script=work&&active(state,work,'script');
 const title=work?.title||$('.crumb button:last-of-type')?.textContent||'工作台';
 $('#agent-quick').innerHTML=work?
   `<button class="btn small" data-desk="trace" data-owner="${esc(work.id)}">过程与归因</button>`+
    (script?`<button class="btn small" data-eval-result="${esc(script.id)}" data-work-id="${esc(work.id)}">脚本盲评</button>`:'')+
    (work.module==='breakdown'?remakeButton(work.id):''):
   (pageActions[route]||[]).map(workspaceButton).join('');
 assistant()($('#agent-side'),null,{title,workId:work?.id||''});
 if(agentPanel.open)return;
 agentPanel.showModal();
 agentPanel.scrollTop=0;
 if(!$('#fa-form').hidden)$('#fa-input').focus({preventScroll:true});
}
agentPanel.addEventListener('click',e=>{
 const outside=e.target===agentPanel&&e.clientX<agentPanel.getBoundingClientRect().left;
 if(outside||e.target.closest('.agent-close,[data-route],[data-work],[data-asset],[data-desk],[data-ux],[data-home-module],[data-action],[data-new-product],[data-remake],[data-diagnose],[data-eval-result]'))agentPanel.close();
},true);
document.addEventListener('click',e=>{
 if(e.target.closest('[data-ask-agent]'))showAssistant();
});
window.addEventListener('shixu:billing-warning',()=>toast('用量待核对，已保留预留额度，请勿重复提交。'));
window.addEventListener('shixu:meter-error',()=>toast('用量记录未能保存到此浏览器，请检查可用空间。'));
function openRemake(entry){
 if($('#dialog').open)$('#dialog').close();
 remakeEntry=entry;
 route='studio';
 selected=null;
 render();
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-remake],[data-remake-asset]');
 if(!b)return;
 const work=state.works.find(w=>w.id===b.dataset.remake);
 const asset=videoAssets().find(a=>a.id===b.dataset.remakeAsset);
 openRemake(work||asset?{work,asset}:null);
 if(!work&&!asset)remake.start();
});
function readLocation(){
 const params=new URL(location.href).searchParams, key=params.get('work'), view=params.get('view');
 productId=view==='assistant'&&/^work-[\w-]+$/.test(params.get('product'))?params.get('product'):'';
 selected=state.works.some(w=>w.id===key)?key:null;
 route=selected?'tasks':params.get('methods')==='knowledge'?'methods':Object.hasOwn(pageViews,view)?view:'home';
 if(route==='settings')settingsTab=['integration','feishu','supervision'].includes(params.get('section'))?params.get('section'):'local';
 if(selected){
  const stage=params.get('stage');
  if(Object.hasOwn(stageNames,stage))viewingStageByWork[selected]=stage;
  else delete viewingStageByWork[selected];
 }
}
let lastPage='';
function render(){
 if(!state)return;
 if(route!=='tasks'||!state.works.some(w=>w.id===selected))selected=null;
 if(selected){
  sessionWrite('recent',selected);
  sessionWrite('stage',viewingStageByWork[selected]||'');
 }else{
  const last=sessionRead('recent'),stage=sessionRead('stage');
  if(last&&Object.hasOwn(stageNames,stage))viewingStageByWork[last]=stage;
 }
 if(route!=='assistant')productId='';
 const dest=new URL(location.href);
 for(const k of ['product','work','stage','reference','methods','tests','view','section','try'])dest.searchParams.delete(k);
 dest.hash='';
 if(selected){
  dest.searchParams.set('work',selected);
  if(viewingStageByWork[selected])dest.searchParams.set('stage',viewingStageByWork[selected]);
 }else if(route==='methods')dest.searchParams.set('methods','knowledge');
 else if(route!=='home')dest.searchParams.set('view',route);
 if(productId)dest.searchParams.set('product',productId);
 if(route==='settings'&&settingsTab!=='local')dest.searchParams.set('section',settingsTab);
 if(dest.href!==location.href){
  if(!lastPage)history.replaceState(null,'',dest.href);
  else history.pushState(null,'',dest.href);
 }
 if(lastPage&&lastPage!==dest.href){
  window.scrollTo(0,0);
  if(!$('#dialog').open&&route!=='tasks')$('#toast').style.display='none';
 }
 lastPage=dest.href;
 $('#app').innerHTML=shell(selected?detail():pageViews[route]());
 if(route==='studio')remake??=createRemake({esc,assets:videoAssets,assetFileUrl,workForm,onRecord:body=>api("/remake-record","POST",body).catch(e=>toast(e.message))});
 remake?.mount($('#studio-mount'),remakeEntry);
 remakeEntry=null;
 if(route==='models')mountCenter??=createCenter({esc,icon,modal,toast,getState:()=>state});
 if(route==='assistant'){agentPanel.close();if(productId)mountProduct($('[data-product-view]'));else assistant()}
 if(route==='home')void mountProducts($('[data-product-queue="compact"]'));
 if(route==='tasks'&&!selected)void mountProducts($('[data-product-queue="wide"]'));
 if($('#feishu-mount'))void mountFeishu($('#feishu-mount'),esc,toast);
 mountCenter?.($('#models-mount'));
 if(agentPanel.open)showAssistant();
 else mountAssistant?.($('#assistant-mount'),agentEntry);
 agentEntry=null;
 const scene=$('.sx-video-panel'),choices=$('.sx-result-hero .sx-locked-summary');
 if(scene&&choices)choices.before(scene);
 void loadProductFlow();
}
window.addEventListener('popstate',()=>{
 if(!state)return;
 agentPanel.close();$('dialog[open]')?.close();readLocation();render();
});
async function refresh(){state=await api('/state');render();}
function modal(title,body){const dlg=$('#dialog');dlg.innerHTML=`<div class="modal-head"><h2>${title}</h2><button class="close" data-close aria-label="关闭">×</button></div><div class="modal-body">${body}</div>`;if(!dlg.open)dlg.showModal();}
function picker(ids=[]){return `<div class="asset-picker">${state.assets.filter(usableAsset).map(a=>`<label><input name="asset" type="checkbox" value="${a.id}" ${ids.includes(a.id)?'checked':''}>${esc(a.title)}</label>`).join('')||'先在素材库导入可使用的资料。'}</div>`;}
function workForm(key=null,prefill={}){
 const w=(key?state.works.find(w=>w.id===key):prefill)||{},req=creativeRequirements(w),scope=w.change_scope||'full',continuation=w.continuation||{},scopes=changeScopes.some(([id])=>id===scope)?changeScopes:[...changeScopes,[scope,`保留当前范围：${scopeName(scope)}`]];
 modal(key?'更新任务要求':w.module==='breakdown'?'拆解视频':'新建作品任务',`<form id="work-form" data-snapshot="${esc(prefill.source_snapshot||'')}" data-id="${esc(key||'')}"><div class="field"><label for="title">作品或任务名称</label><input id="title" name="title" required value="${esc(w.title||'')}" placeholder="例如：买登山杖前，最想确认什么"></div><div class="form-grid"><div class="field"><label for="module">这次从哪一步开始</label><select id="module" name="module">${state.modules.map(m=>`<option value="${esc(m.id)}" ${m.id===(w.module||'needs')?'selected':''}>${esc(m.id==='production'?'制作准备（文字）':m.name)}${m.available?'':' · 执行待接入'}</option>`).join('')}</select></div><div class="field"><label for="change-scope">本轮修改范围</label><select id="change-scope" name="change_scope">${scopes.map(([id,label])=>`<option value="${esc(id)}" ${id===scope?'selected':''}>${esc(label)}</option>`).join('')}</select></div></div><div class="note" data-method-runtime-warning ${methodRuntimeAvailable()?'hidden':''}>当前服务尚未载入新方法，请关闭并重新启动工作台后编辑范围。已有任务仍可保存原有要求。</div><div class="field"><label for="affected-shot-ids">受影响镜号（逗号分隔）</label><input id="affected-shot-ids" name="affected_shot_ids" value="${esc((w.affected_shot_ids||[]).join(', '))}" placeholder="例如：S2, S3"></div><div class="hint" data-method-route hidden></div><div data-continuation-fields hidden><div class="field"><label for="continuation-source">前段源视频</label><select id="continuation-source" name="source_video_asset_id">${assetOptions(videoAssets(),continuation.source_video_asset_id,'请选择前段源视频')}</select></div><div class="field"><label for="continuation-frame">匹配的实际末帧</label><select id="continuation-frame" name="last_frame_asset_id">${assetOptions(lastFrameAssets(continuation.source_video_asset_id),continuation.last_frame_asset_id,'请选择该视频的实际末帧')}</select></div><div class="field"><label for="continuation-mode">接续方式</label><select id="continuation-mode" name="continuation_mode"><option value="continuous" ${continuation.mode!=='cut'?'selected':''}>同机位连续接续</option><option value="cut" ${continuation.mode==='cut'?'selected':''}>明确切镜</option></select></div><p class="hint" data-continuation-hint></p></div><div class="field"><label for="brief">任务说明</label><textarea id="brief" name="brief" placeholder="说明拍给谁、当前购买任务、开头、购买阶段，以及已有事实和本轮交付。">${esc(w.brief||'')}</textarea><p class="hint" data-breakdown-input-hint hidden>填写原视频链接、目标市场和想理解的购买行为。可关联带时码的字幕、实看笔记、原评论及最多4张图片（每张≤5MB）。原视频保留供人工回看。</p></div><div class="form-grid three"><div class="field"><label for="max-duration">最长时长（秒）</label><input id="max-duration" name="max_duration_seconds" type="number" required min="1" step="0.1" value="${esc(req.max_duration_seconds)}"></div><div class="field"><label for="dialogue-language">对白语言</label><input id="dialogue-language" name="language" required value="${esc(req.language)}" placeholder="en-US"></div><div class="field"><label for="max-wpm">语速上限（词/分）</label><input id="max-wpm" name="max_wpm" type="number" required min="1" step="1" value="${esc(req.max_wpm)}"></div></div><details class="sx-fold"><summary>关联素材 <span data-chosen-count>已选 ${w.asset_ids?.length||0} 份</span></summary>${picker(w.asset_ids||[])}</details><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">${key?'保存新版本':'创建任务'}</button></div></form>`);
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

function importForm(){modal('导入素材',`<form id="import-form"><div class="form-grid"><div class="field"><label for="asset-title">名称</label><input id="asset-title" name="title" placeholder="便于下次找到的名称"></div><div class="field"><label for="category">资料类型</label><select name="category" id="category">${Object.entries(state.categories).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div><div class="field"><label for="asset-origin">素材来源</label><select name="origin" id="asset-origin">${Object.entries(originNames).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div></div><div class="field"><label for="file">上传文件（本地保存，约5MB以内）</label><input type="file" id="file" name="file"></div><div class="field"><label for="localpath">或记录原文件路径</label><input id="localpath" name="path" placeholder="只保存路径，浏览器不会读取文件"></div><div class="field"><label for="content">或保存一段原话／笔记</label><textarea id="content" name="content" placeholder="附上原话和上下文，标清哪些内容还需要核实。"></textarea></div><div class="form-grid"><div class="field"><label for="source">来源链接</label><input id="source" name="source_url" placeholder="https://…"></div><div class="field"><label for="tags">标签（逗号分隔）</label><input id="tags" name="tags" placeholder="购买任务、场景、SKU"></div></div><div class="field"><label for="note">用途、市场依据与使用范围</label><input id="note" name="note" placeholder="例如：仅研究表达，作者地区未知"></div><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">保存入库</button></div></form>`);}
function snapshotForm(rid){
 const field=(name,title,attrs='inputmode="decimal"')=>`<label class="field">${title}<input name="${name}" ${attrs}></label>`;
 modal('记录发布数据',`<form id="snapshot-form" novalidate>${versionSelect(rid)}
 <div class="tabs"><button type="button" data-ux="form" aria-pressed="true">手动填写</button><button type="button" data-ux="json" aria-pressed="false">粘贴 JSON</button></div>
 <div id="data-fields">
 <div class="form-grid">
 ${field('video_id','视频 ID *','required placeholder="平台上的视频编号"')+field('account','发布账号','placeholder="如 @账号"')}
 ${field('platform','发布平台','list="platform-options" placeholder="如 TikTok，留空沿用脚本平台"')}<datalist id="platform-options"><option>TikTok</option><option>Instagram</option><option>YouTube</option></datalist>
 ${field('published_at','发布时间','type="datetime-local"')+field('captured_at','数据采集时间 *',`required type="datetime-local" value="${localMinute()}"`)}
 ${field('traffic_source','流量来源','placeholder="如自然推荐、广告"')+field('views','播放量')}
 </div>
 <p class="hint">时间按本机时区填写。未提供的指标留空，实际为零时填 0。</p>
 <div class="form-grid three">
 ${field('retention_3s','3 秒留存率 (%)')+field('completion_rate','完播率 (%)')+field('avg_watch_seconds','平均观看 (秒)')}
 ${field('product_clicks','商品点击数')+field('orders','订单数')+field('gmv','成交额')}
 </div>
 <details><summary>广告花费和盲评</summary><div class="form-grid">${field('ad_cost','广告花费')+field('blind_score_v0','盲评分')}</div></details></div>
 <div id="json-fields" hidden><label class="field">单条视频数据<textarea id="snapshot" name="snapshot" class="mono" rows="9" placeholder='{"video_id":"123","platform":"TikTok","captured_at":"${localMinute()}","views":530}'></textarea></label><p class="hint">填写 video_id 和 captured_at，发布版本以上方选择为准。百分比填 0 到 100。</p></div>
 <div id="metric-error" role="alert"></div>
 <div class="form-foot"><button class="btn" type="button" data-close>取消</button><button class="btn primary" type="submit">保存数据</button></div></form>`);
}
function readSnapshot(fd){
 let fields=Object.fromEntries(fd);
 if(!$('#json-fields').hidden){
  try{fields=JSON.parse(fd.get('snapshot'))}catch{throw Object.assign(Error('请检查 JSON 格式，每次粘贴一条视频的数据。'),{field:'snapshot'})}
 }
 return {...parseMetrics(fields),result_id:fd.get('result_id')};
}
function metricError(f,err){
 const label=$('#metric-error');label.textContent=err.message;
 f.querySelectorAll('[aria-invalid]').forEach(x=>x.removeAttribute('aria-invalid'));
 const input=f.elements.namedItem($('#json-fields').hidden?err.field:'snapshot');
 if(!input)return;
 const group=input.closest('details');if(group)group.open=true;
 input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','metric-error');
 input.closest('.field').append(label);input.focus();
}
function rejectAssetForm(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(!usableAsset(a))return preview(key);modal('停用素材',`<form id="asset-reject-form" data-id="${esc(a.id)}"><p>${esc(a.title)}</p><div class="field"><label for="rejection-note">具体停用原因</label><textarea id="rejection-note" name="note" required minlength="8" autofocus placeholder="至少8字，说明错误、过期或不再适用的具体原因。"></textarea></div><p class="hint">原文件和历史记录保留，后续任务与制作不再使用这份素材。</p><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button type="submit" class="btn danger">保存原因并停用</button></div></form>`);}
async function preview(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(a.creative_reference)return creativeReferencePreview(a);let media='';const directUrl=assetFileUrl(a);const fetchSrc=directUrl||`/api/assets/${encodeURIComponent(a.id)}/file`;if(['.webp','.png','.jpg','.jpeg','.gif'].includes(a.extension))media=directUrl?`<img class="preview-large" src="${esc(directUrl)}" alt="${esc(a.title)}">`:`<div class="note">云端演示沙盒未打包该历史图片原件，保留元数据与指纹供查阅。</div>`;else if(videoAssets().includes(a)||a.extension==='.mp4')media=directUrl?`<video class="preview-large" controls src="${esc(directUrl)}"></video>`:`<div class="note">云端演示沙盒未打包该视频原件，保留元数据与指纹供查阅。</div>`;else if(['.mp3','.wav'].includes(a.extension))media=directUrl?`<audio controls src="${esc(directUrl)}"></audio>`:`<div class="note">云端演示沙盒未打包该音频原件。</div>`;else if(['.md','.txt','.csv','.json','.srt','.vtt'].includes(a.extension)){const text=await fetch(fetchSrc).then(r=>r.text());media=`<pre class="file-text">${esc(text.slice(0,24000))}</pre>`;}else media=directUrl?`<a class="btn" href="${esc(directUrl)}" target="_blank" rel="noopener">打开已登记文件</a>`:`<div class="note">该文件仅在本地索引中登记，云端沙盒未包含二进制原件。</div>`;modal('素材详情',`${media}<div class="section-heading"><h2>${esc(a.title)}</h2>${badge('muted',assetVerificationText(a))}</div><div class="metadata"><div><label>素材来源（用户声明）</label><p>${esc(originNames[a.origin]||originNames.unknown)}</p></div><div><label>使用状态</label><p>${esc(assetVerificationText(a))}</p></div>${!usableAsset(a)?`<div><label>停用原因</label><p>${esc(a.rejection_note||'未登记具体原因')}</p></div>`:''}<div><label>用途与备注</label><p>${esc(a.note||'未填写')}</p></div><div><label>标签</label><p>${esc(a.tags.join(' · ')||'未填写')}</p></div><div><label>原始文件</label><p>${esc(a.path)}</p></div><div><label>来源与范围</label><p>${esc(a.source_url||'本地文件')}<br>市场：${esc(a.market)} · 使用范围：${esc(a.rights)}</p></div><div><label>内容指纹</label><p>${esc(a.sha256)}</p></div></div>${usableAsset(a)?`<div class="card-actions">${videoAssets().includes(a)?`<button class="btn primary" data-remake-asset="${esc(a.id)}">拆解与复刻</button>`:''}<button class="btn danger" data-asset-reject="${esc(a.id)}">停用这份素材</button></div>`:''}`);}
document.addEventListener('click',async e=>{if(e.target.closest('a'))return;const b=e.target.closest('button,[data-work],[data-asset],[data-toggle-pain],[data-pick-scene]');if(!b||b.dataset.desk)return;try{if(b.hasAttribute('data-close'))return $('#dialog').close();if(b.dataset.homeStat){route='tasks';selected=null;taskGroup=b.dataset.homeStat;taskSub='all';window.scrollTo(0,0);return render();}if(b.dataset.homeModule){const mod=b.dataset.homeModule;if(mod==='score')return window.__shixuDemo?.openEvalModal();if(mod==='needs')return document.querySelector('[data-new-product]')?.click();if(mod==='review'||mod==='ads'||mod==='shop'){route='diagnosis';selected=null;window.scrollTo(0,0);return render();}return workForm(null,{module:mod});}if(b.dataset.work||b.dataset.asset||b.dataset.route)$('#dialog').close();if(b.dataset.route){productId='';if(b.dataset.route==='settings'&&b.dataset.section)settingsTab=b.dataset.section;if(b.dataset.route==='assistant')agentEntry=b.dataset.checkWork?{workId:b.dataset.checkWork}:b.hasAttribute('data-check-queue')?'queue':null;if(b.dataset.route==='library'&&route!=='library')category=search=methodFilter='';route=b.dataset.route;selected=null;window.scrollTo(0,0);return render();}if(b.dataset.work){route='tasks';selected=b.dataset.work;if(!b.closest('.resume'))delete viewingStageByWork[b.dataset.work];window.scrollTo(0,0);return render();}if(b.dataset.stepStage){
 const wid=b.dataset.workId||selected;
 if(state.works.find(x=>x.id===wid)?.module===b.dataset.stepStage)delete viewingStageByWork[wid];
 else viewingStageByWork[wid]=b.dataset.stepStage;
 window.scrollTo(0,0);render();
 $('[data-step-stage="'+b.dataset.stepStage+'"]')?.focus({preventScroll:true});return;
}if(b.dataset.lightboxSrc){return window.__shixuDemo?.showImageLightbox(b.dataset.lightboxSrc,b.dataset.lightboxTitle,b.dataset.lightboxUrl);}if(b.dataset.copyText){await copyTextToClipboard(b.dataset.copyText);return toast(`已复制${b.dataset.copyLabel||'内容'}到剪贴板`);}if(b.hasAttribute('data-adopt-variant')){const idx=Number(b.dataset.adoptVariant);const rid=b.dataset.resultId;const wid=b.dataset.workId||selected;const r=state.results.find(x=>x.id===rid);const validVars=(r?.structured?.hook_ab_variants||[]).filter(v=>v?.hook_line);const variant=validVars[idx];if(variant?.hook_line){await api(`/works/${encodeURIComponent(wid)}/adopt-hook`,'POST',{result_id:rid,hook_line:variant.hook_line,adopted:true});toast(`已采纳「${variant.label||`变体 ${idx+1}`}」为正式开头`);return await refresh();}return;}if(b.hasAttribute('data-eval-variant')){const idx=Number(b.dataset.evalVariant);const r=state.results.find(x=>x.id===b.dataset.resultId);const w=state.works.find(x=>x.id===b.dataset.workId);const validVars=(r?.structured?.hook_ab_variants||[]).filter(v=>v?.hook_line);const variant=validVars[idx];if(r?.structured?.kind==='script'&&variant?.hook_line){const shots=r.structured.shots||[];const firstVoIdx=shots.findIndex(sh=>String(sh?.voiceover||'').trim());const targetIdx=firstVoIdx>=0?firstVoIdx:0;const swapped={...r,structured:{...r.structured,hook_line:variant.hook_line,shots:shots.map((sh,i)=>i===targetIdx?{...sh,voiceover:variant.hook_line}:sh)}};window.__shixuDemo?.openEvalModal(buildScriptTextForEval(swapped),`${w?.title||'脚本'} · ${variant.label||`A/B 变体 ${idx+1}`}`,{workId:w?.id,id:r.id,variant:true});return;}return;}if(b.dataset.clearTaskSearch!==undefined){taskSearch='';render();$('#task-search')?.focus();return;}if(b.hasAttribute('data-reset-task-filters')){taskSearch='';taskGroup='all';taskSort='recent';taskSub='all';return render();}if(b.dataset.deleteWork){const w=state.works.find(x=>x.id===b.dataset.deleteWork);if(!confirm(`确认删除作品任务「${w?.title||b.dataset.deleteWork}」？\n\n删除后将移除该任务及其历史分析记录。`))return;await api(`/works/${encodeURIComponent(b.dataset.deleteWork)}`,'DELETE');delete viewingStageByWork[b.dataset.deleteWork];selected=null;route='tasks';toast('已删除该作品任务');return await refresh();}if(b.dataset.assetReject)return rejectAssetForm(b.dataset.assetReject);if(b.dataset.asset)return await preview(b.dataset.asset);if(b.dataset.methodFilter){methodFilter=b.dataset.methodFilter;return render();}if(b.hasAttribute('data-category')){category=b.dataset.category;methodFilter='';return render();}if(b.dataset.taskGroup){taskGroup=b.dataset.taskGroup;taskSub='all';return render();}if(b.dataset.taskSub){taskSub=b.dataset.taskSub;return render();}if(b.dataset.taskSort){taskSort=b.dataset.taskSort;return render();}if(b.dataset.action==='new')return workForm();if(b.dataset.action==='new-breakdown')return openRemake();if(b.dataset.action==='edit')return workForm(b.dataset.id);if(b.dataset.action==='import')return importForm();if(b.dataset.action==='capture-reference')return creativeReferenceForm();if(b.dataset.action==='snapshot')return snapshotForm();if(b.dataset.genFrame){const wid=b.dataset.genFrame;const w=state.works.find(x=>x.id===wid);if(!w)return;b.disabled=true;const origText=b.textContent;b.textContent='⏳ 正在融合实景底图与产品图（约 10–15 秒）…';try{const reports=state.results.filter(r=>r.workId===wid&&!r.stale&&!r.failed);const ns=reports.find(r=>r.structured?.kind==='needs')?.structured||null;const sc=reports.find(r=>r.structured?.kind==='script')?.structured||null;const scenes=Array.isArray(ns?.real_scenes)?ns.real_scenes:[];const ch=ns?getNeedsChoices(w,ns):{sceneIndex:0};const activeScene=scenes[ch.sceneIndex]||scenes[0]||null;const sceneImageUrl=activeScene?.preview_images?.[0]?.thumb||'';const assets=(w.asset_ids||[]).map(k=>state.assets.find(a=>a.id===k)).filter(a=>a&&usableAsset(a));const firstImg=assets.find(a=>['.png','.jpg','.jpeg','.webp'].includes(String(a.extension||'').toLowerCase())&&assetFileUrl(a));let productImageDataUrl='';if(firstImg){const u=assetFileUrl(firstImg);if(u.startsWith('data:image/'))productImageDataUrl=u;}const frameScript=active(state,w,'script')?.id;const resp=await fetch('/api/demo/generate-frame',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productTitle:w.title,market:w.market||'美国 (US)',sceneName:activeScene?.scene_name||'',sceneDetails:activeScene?.visual_details||'',sceneImageUrl,productImageDataUrl,hookLine:b.dataset.frameCue||sc?.hook_line||''})});const data=await resp.json();if(!resp.ok){await api('/works/'+encodeURIComponent(wid)+'/frames','POST',{failed:true,script_id:frameScript,receipt:data.usageReceipt,error:data.error});throw new Error(data.error||'首帧合成失败');}await api(`/works/${encodeURIComponent(wid)}/frames`,'POST',{dataUrl:data.dataUrl,script_id:frameScript,receipt:data.usageReceipt,scene_name:activeScene?.scene_name||'',model:data.model,used_scene_image:data.used_scene_image,used_product_image:data.used_product_image});toast(`首帧图合成完成${data.latency_ms?`（${(data.latency_ms/1000).toFixed(1)}s）`:''}，可点击放大或下载用于图生视频`);await refresh();}catch(err){b.disabled=false;b.textContent=origText;toast(err.message);}return;}if(b.dataset.pickTier){const wid=b.dataset.workId||selected;const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.tier=b.dataset.pickTier;toast(`已锁定目标人群：${TIER_LABELS[ch.tier]||ch.tier}`);render();$('[data-pick-tier="'+ch.tier+'"]')?.focus({preventScroll:true});return;}}if(b.hasAttribute('data-toggle-pain')){const wid=b.dataset.workId||selected;const idx=Number(b.dataset.togglePain);const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.painIndices=[idx];render();$('[data-toggle-pain="'+idx+'"]')?.focus({preventScroll:true});return;}}if(b.hasAttribute('data-pick-scene')){const wid=b.dataset.workId||selected;const idx=Number(b.dataset.pickScene);const w=state.works.find(x=>x.id===wid);const ns=(state.results||[]).find(r=>r.workId===wid&&!r.stale&&r.structured?.kind==='needs')?.structured;if(w&&ns){const ch=getNeedsChoices(w,ns);ch.sceneIndex=idx;toast(`已选定主实景底图：${ns.real_scenes?.[idx]?.scene_name||`场景 ${idx+1}`}`);render();$('[data-pick-scene="'+idx+'"]')?.focus({preventScroll:true});return;}}if(b.dataset.advanceRun){b.disabled=true;const wid=b.dataset.advanceRun;const target=b.dataset.targetModule||'';const w=state.works.find(x=>x.id===wid);const user_choices=target==='script'?buildNeedsChoicesPayload(w):undefined;delete viewingStageByWork[wid];await api(`/works/${encodeURIComponent(wid)}/advance-and-run`,'POST',{target_module:target,...(user_choices?{user_choices}:{})});toast(target==='script'?'已锁定你选的人群、痛点与主场景，正在生成分镜脚本…':target==='production'?'已进入景别与运镜细化（制作准备）…':target==='review'?'正在生成数据复盘与迭代建议…':'已推进至下一阶段并开始执行…');await refresh();window.scrollTo({top:0,behavior:'smooth'});return;}if(b.hasAttribute('data-eval-result')){const rid=b.dataset.evalResult;const r=rid?state.results.find(x=>x.id===rid):null;const w=state.works.find(x=>x.id===b.dataset.workId);const fallbackText=r?buildScriptTextForEval(r):(w?.brief||'');window.__shixuDemo?.openEvalModal(fallbackText,w?.title||'',{workId:w?.id,id:r?.id});return;}if(b.dataset.copyVo){const r=state.results.find(x=>x.id===b.dataset.copyVo);const vo=extractVoiceoverText(r);if(!vo)return toast('当前结果暂无可复制的口播内容。');await copyTextToClipboard(vo);return toast('已复制纯文本口播稿到剪贴板');}if(b.dataset.run){b.disabled=true;delete viewingStageByWork[b.dataset.run];await api(`/works/${b.dataset.run}/run`,'POST',{});toast('任务已开始执行，结果将直接呈现在顶部。');await refresh();window.scrollTo({top:0,behavior:'smooth'});return;}if(b.dataset.cancel){await api(`/works/${b.dataset.cancel}/cancel`,'POST',{});toast('已暂停新执行；已产生的结果保留。');return await refresh();}if(b.dataset.answer){b.disabled=true;await api(`/cards/${b.dataset.answer}/answer`,'POST',{choice:Number(b.dataset.choice)});$('#dialog').close();toast('已保存选择。');return await refresh();}if(b.hasAttribute('data-export-workspace')){const data=await api('/export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));const link=Object.assign(document.createElement('a'),{href:url,download:'video-ops-export.json'});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return toast('已导出工作台 JSON 记录');}if(b.dataset.exportScript)return await downloadScript(b);if(b.dataset.diagnose){const s=state.snapshots.find(s=>s.id===b.dataset.diagnose);return workForm(null,{source_snapshot:s.id,title:`${s.video_id||'视频'} · 表现诊断`,module:'review',brief:`请只依据下面的真实导入快照作初步诊断。缺少发布版、逐秒曲线、对照或流量信息时保留未知，提出最小补证。不得凭平均观看推断第3秒流失。\n数据来源记录：${s.id}\n${JSON.stringify(s,null,2)}`});}}catch(err){toast(err.message);await refresh();}});
function searchResults(word){
 const q=word.trim().toLowerCase();
 if(!q)return `<h3>最近作品</h3>${workList(recent().slice(0,4))}`;
 const rows=(items,key,attr)=>items.filter(x=>key(x).toLowerCase().includes(q)).slice(0,5)
  .map(x=>`<button class="search-hit" ${attr(x)}>${esc(x.title)}${icon('right')}</button>`).join('');
 return [['作品',rows(recent(),w=>[w.title,w.brief,w.strategy?.pain].join(' '),w=>`data-work="${esc(w.id)}"`)],
  ['素材',rows(state.assets,a=>[a.title,a.note,...a.tags].join(' '),a=>`data-asset="${esc(a.id)}"`)],
  ['方法',rows(methods,m=>Object.values(m).join(' '),m=>`data-ux="method" data-key="${esc(m.id)}"`)]]
  .map(([name,result])=>result?'<h3>'+name+'</h3>'+result:'').join('')||empty('没有匹配的内容，换个关键词试试。','search');
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-ux]');if(!b)return;
 const {ux,key}=b.dataset;
 if(ux==='theme'){
  const root=document.documentElement, light=root.dataset.theme==='light';
  root.dataset.theme=light?'dark':'light';b.innerHTML=icon(light?'sun':'moon');
  try{localStorage.setItem('shixu:theme',root.dataset.theme)}catch{}
  return;
 }
 if(ux==='queue')return modal('待处理事项',pendingItems().map(x=>x.card?card(x.card):workRow(x.work)).join('')||empty('暂无待处理事项。','check'));
 if(ux==='search'){
  modal('搜索工作台',filterSearch('find-input','搜索作品、素材和方法','')+'<div id="find-results">'+searchResults('')+'</div>');$('#find-input').focus();return;
 }
 if(ux==='method'){
  $('#dialog').close();route='methods';methodGroup='';methodQ=key;mode='cards';limit=18;window.scrollTo(0,0);return render();
 }
 if(ux==='form'||ux==='json'){
  $('#data-fields').hidden=ux==='json';$('#json-fields').hidden=ux!=='json';
  $('#metric-error').textContent='';
  $('#snapshot-form').querySelectorAll('[data-ux]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));return;
 }
 if(ux==='example')return window.__shixuDemo.openFeishuModal();
 if(ux==='arch')return window.__shixuDemo.openArchModal();
 if(ux==='reset')return window.__shixuDemo.resetSandbox();
 if(ux==='setting'||ux==='storage'){route='settings';settingsTab=key||'local';window.scrollTo(0,0);return render()}
 if(ux==='more')limit+=18;
 else if(ux==='cards'||ux==='index'){mode=ux;limit=18}
 else return;
 $('#method-results').innerHTML=methodResults();
});
document.addEventListener('change',e=>{
 const {id,value}=e.target;
 if(id==='collection'){
  methodFilter=value.startsWith('method:')?value.slice(7):'';category=methodFilter?'':value;
 }else if(id==='task-sort')taskSort=value;
 else if(id==='method-group'){methodGroup=value;limit=18;}
 else return;
 render();$('#'+id).focus({preventScroll:true});
});
document.addEventListener('keydown',e=>{
 if(e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey)&&!$('dialog[open]')){e.preventDefault();return $('[data-ux="search"]')?.click()}
 if(['Enter',' '].includes(e.key)&&e.target.matches('[role=button]:not(button)')){e.preventDefault();e.target.click()}
});
function filterInput(e){
 if(e.isComposing)return;
 const {id,value,selectionStart:pos}=e.target;
 if(id==='find-input'){$('#find-results').innerHTML=searchResults(value);return}
 if(id==='method-search'){methodQ=value;limit=18;$('#method-results').innerHTML=methodResults();return}
 if(id==='asset-search')search=value;
 else if(id==='task-search')taskSearch=value;
 else return;
 render();$('#'+id).focus({preventScroll:true});$('#'+id).setSelectionRange(pos,pos);
}
document.addEventListener('input',filterInput);
document.addEventListener('compositionend',filterInput);
document.addEventListener('change',e=>{const form=e.target.closest('#work-form');if(!form)return;if(e.target.name==='asset')form.querySelector('[data-chosen-count]').textContent='已选 '+form.querySelectorAll('[name=asset]:checked').length+' 份';if(e.target.name==='source_video_asset_id'){const frame=form.elements.last_frame_asset_id,frames=lastFrameAssets(e.target.value),selected=frames.some(a=>a.id===frame.value)?frame.value:'';frame.innerHTML=assetOptions(frames,selected,'请选择该视频的实际末帧');}if(['module','change_scope','source_video_asset_id'].includes(e.target.name))syncWorkScope();});
document.addEventListener('submit',async e=>{const f=e.target;if(!['work-form','import-form','snapshot-form','asset-reject-form'].includes(f.id))return;e.preventDefault();const fd=new FormData(f),submit=f.querySelector('[type=submit]');if(submit)submit.disabled=true;try{if(f.id==='asset-reject-form'){const note=String(fd.get('note')||'').trim();if(note.length<8)throw Error('请填写至少8字的具体停用原因。');await api('/assets/'+encodeURIComponent(f.dataset.id)+'/reject','POST',{note});$('#dialog').close();await refresh();await preview(f.dataset.id);return toast('素材已停用，原文件和历史记录保留。');}if(f.id==='work-form'){const data=workPayload(f,fd);const w=f.dataset.id?await api('/works/'+f.dataset.id,'PATCH',data):await api('/works','POST',data);route='tasks';selected=w.id;toast('任务已保存。');}else if(f.id==='import-form'){const data=Object.fromEntries(fd);data.tags=String(data.tags||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean);delete data.file;const file=fd.get('file');if(file&&file.size){if(file.size>5*1024*1024)throw Error('上传文件请控制在5MB以内；较大文件可填写项目原路径。');const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});await api('/upload','POST',{...data,name:file.name,base64});}else if(data.path)await api('/assets','POST',data);else if(data.content)await api('/notes','POST',data);else throw Error('请选择文件、填写原路径或保存笔记。');route='library';selected=null;category=search=methodFilter='';toast('已入库，原始证据和验证状态仍需核查。');}else if(f.id==='snapshot-form'){const saved=await api('/snapshots','POST',readSnapshot(fd));if(route==='assistant'||agentPanel.open)mountAssistant?.afterSave(saved);toast('数据快照已保存，缺失值保持未知。');}$('#dialog').close();await refresh();}catch(err){if(f.id==='snapshot-form')metricError(f,err);else toast(err.message);if(submit)submit.disabled=false;}});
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
api('/state').then(async data => {
  state=data;readLocation();
  const params=new URL(location.href).searchParams;
  const methods=params.get('methods');
  if(methods==='all'||Object.hasOwn(state.creative_method_roles??{},methods)){
    route='library';methodFilter=methods;
  }
  const reference=params.get('reference');
  if(reference)route='library';
  render();
  if(selected&&params.has('tests'))document.querySelector('[data-opening-tests]')?.click();
  if (!reference || !state.assets.some(asset => asset.id === reference && asset.creative_reference)) return;
  route = 'library';
  render();
  await preview(reference);
  document.querySelector('#dialog [data-reference-workbench]')?.click();
}).catch(e=>{$('#app').textContent='工作台连接失败：'+e.message;});
// Recheck time-based reminders even when no publication data has changed.
let reminderMinute=Math.floor(Date.now()/60000);
const isUiBusy=()=>Boolean(polling||$('#dialog')?.open||$('#demo-dialog')?.open||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName));
const flushPendingRefresh=()=>{if(!pendingStateRefresh||isUiBusy())return;pendingStateRefresh=false;void refresh();};
window.addEventListener('shixu:state-changed',()=>{if(isUiBusy()){pendingStateRefresh=true;return;}pendingStateRefresh=false;void refresh();});
$('#dialog')?.addEventListener('close',flushPendingRefresh);
$('#demo-dialog')?.addEventListener('close',flushPendingRefresh);
document.addEventListener('focusout',()=>setTimeout(flushPendingRefresh,0));
setInterval(async()=>{if(isUiBusy())return;polling=true;try{const next=await api('/state');const minute=Math.floor(Date.now()/60000);const before=reminderMinute*60000;const tick=reminderMinute!==minute&&!selected&&['home','assistant'].includes(route);reminderMinute=minute;if(JSON.stringify(next)!==JSON.stringify(state)||tick&&JSON.stringify(scan(next))!==JSON.stringify(scan(state,before))){state=next;render();}}catch{}finally{polling=false;}},3500);
