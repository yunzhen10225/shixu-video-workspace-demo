import {integrationView,initIntegrations} from '/integrations.js';
import {supervisionView,gateButton,initSupervision} from '/supervision.js';
import { creativeWorkPanel, initCreativeWorkflow } from '/creative-workflow.js';
import { productFlowPanel, initProductFlow } from '/product-workflow.js';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={home:'M3 10 12 3l9 7v10H3Z M9 20v-7h6v7',library:'M4 5h16v15H4Z M7 2h10 M8 15l3-3 3 3 2-2 2 3',tasks:'M5 4h14v17H5Z M9 2h6v4H9Z M8 10h8 M8 14h5',chart:'M4 3v17h17 M8 15l4-5 4 2 5-7',settings:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',plus:'M12 5v14 M5 12h14',search:'M20 20l-5-5 M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0',arrow:'M5 12h14 M14 7l5 5-5 5',file:'M6 3h8l4 4v14H6Z M14 3v5h4 M9 12h6 M9 16h6',play:'m9 5 11 7-11 7Z',check:'m5 12 4 4L19 6',bell:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5Z M10 21h4',leaf:'M20 3C7 2 2 8 6 15c6 7 15 1 14-12Z M5 20 16 8',link:'m10 13 4-4 M7 15l-1 1a3 3 0 0 1-4-4l5-5a3 3 0 0 1 4 0 M13 9l1-1a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]||paths.file}"/></svg>`;
let state=null, route='home', selected=null, search='', category='', methodFilter='', polling=false;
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
function md(text){return String(text).split('\n').map(line=>{let e=esc(line).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');if(/^###\s/.test(line))return `<h3>${e.replace(/^###\s/,'')}</h3>`;if(/^##?\s/.test(line))return `<h2>${e.replace(/^##?\s/,'')}</h2>`;if(/^[-*]\s/.test(line))return `<p>• ${e.slice(2)}</p>`;return `<p>${e||' '}</p>`;}).join('');}
function shell(content){const waiting=state.cards.filter(c=>c.state==='open').length;const nav=[['home','home','工作台'],['library','library','素材库'],['tasks','tasks','作品任务'],['diagnosis','chart','复盘与诊断'],['settings','settings','接入与规则']];return `<div class="layout"><aside class="sidebar"><div class="brand"><div class="brand-mark">拾</div><div><strong>拾序</strong><small>VIDEO WORKSPACE</small></div></div><nav class="nav">${nav.map(([r,ic,title])=>`<button data-route="${r}" class="${route===r?'active':''}">${icon(ic)}${title}${r==='tasks'&&waiting?`<span class="count">${waiting}</span>`:''}</button>`).join('')}</nav><div class="sidebar-foot"><span class="online-dot"></span>云端沙盒模式<br>登山杖 · TikTok 美国<br><span>0.4-demo · 免登录可交互</span></div></aside><main class="main"><header class="topbar"><div class="breadcrumb">工作空间 &nbsp;/&nbsp; <b>${nav.find(n=>n[0]===route)?.[2]||'作品详情'}</b></div><div class="top-right"><span class="date">${new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'})}</span><button class="btn small" data-new-product>${icon('plus')}新建产品</button><div class="avatar">我</div></div></header><div class="page">${content}</div></main></div>`;}
function heading(title,desc,action=''){return `<div class="heading"><div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`;}
function workRow(w){return `<div class="work-row" tabindex="0" role="button" data-work="${w.id}"><div class="work-icon">${icon(w.module==='review'?'chart':'file')}</div><div class="work-info"><strong>${esc(w.title)}</strong><small>${esc(moduleName(w.module))} · v${w.revision} · ${when(w.updated_at)}</small></div>${badge(w.status)}${icon('arrow')}</div>`;}
function card(c){return `<article class="attention-card"><h3>${icon('bell')} ${esc(c.title)}</h3><p>${esc(c.text)}</p><div class="card-actions">${c.state==='open'?c.options.map((o,i)=>`<button class="btn small ${i===0?'primary':''}" data-answer="${c.id}" data-choice="${i}">${esc(o)}</button>`).join(''):badge('muted',c.state==='decided'?'已回答，等待接续':'已处理')}</div>${c.workId?`<button class="small-link" data-work="${esc(c.workId)}">查看关联作品 →</button>`:''}</article>`;}
function assetCards(assets){return assets.length?`<div class="asset-grid">${assets.map(a=>`<article class="asset" tabindex="0" role="button" data-asset="${a.id}"><div class="asset-preview">${['.png','.jpg','.jpeg','.webp','.gif'].includes(a.extension)?`<img loading="lazy" src="/api/assets/${a.id}/file" alt="${esc(a.title)}">`:icon(a.extension==='.mp4'?'play':'file')}<span class="asset-type">${esc(state.categories[a.category])}</span></div><div class="asset-body"><h3>${esc(a.title)}</h3><div class="asset-meta"><span>${size(a.size)}</span><span>${esc(assetVerificationText(a))}</span></div><div class="asset-tags">${a.tags.slice(0,3).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div></div></article>`).join('')}</div>`:empty('还没有符合条件的素材。可以导入文件，或保存一条原始证据。','library');}
function home(){const open=state.cards.filter(c=>c.state==='open'), active=state.works.filter(w=>['queued','running'].includes(w.status));return heading('把想法，接成下一步。','从真实需求到视频，再让反馈回到创作。')+`<section class="hero"><div><div class="eyebrow">FROM EVIDENCE TO CREATIVE</div><h2>每一条视频，都有依据。<br>每一次反馈，都能接着往下走。</h2><p>整理素材、选择购买任务、运行文字分析，集中处理需要你决定的问题。</p><div class="card-actions" style="margin-top:14px"><button type="button" class="btn primary small" data-new-product>＋ 新建产品开始真实流程</button><button type="button" class="btn small" onclick="window.__shixuDemo?.openEvalModal()">🧪 体验 7 维防污染盲评</button><button type="button" class="btn small" data-route="diagnosis">📊 看盲评 vs 留存校准</button></div></div><div class="hero-art"><div class="hero-tile">${icon('library')}</div><div class="hero-tile">${icon('play')}</div><div class="hero-tile">${icon('chart')}</div></div></section><div class="stats">${[['素材沉淀',state.assets.length,'原件、参考与方法记录','library'],['作品任务',state.works.length,'每个版本保留来源与结果','tasks'],['正在推进',active.length,active.length?'正在执行或等待领取':'当前没有正在执行的任务','play'],['需要你处理',open.length,open.length?'回答后接回原任务':'没有待回答的问题','bell']].map(([label,n,sub,ic])=>`<div class="stat"><div class="stat-top">${label}${icon(ic)}</div><strong>${n}</strong><small>${sub}</small></div>`).join('')}</div><div class="grid2"><section><div class="section-heading"><h2>最近的作品</h2><button class="small-link" data-route="tasks">全部任务 →</button></div><div class="panel flush">${state.works.slice(0,4).map(workRow).join('')||empty('从一个具体的购买问题开始。')}</div><div class="section-heading"><h2>常用素材</h2><button class="small-link" data-route="library">进入素材库 →</button></div>${assetCards(state.assets.filter(a=>a.category==='product').slice(0,3))}</section><aside><div class="section-heading"><h2>需要你处理</h2><span class="hint">本地卡片</span></div>${open.length?open.slice(0,3).map(card).join(''):`<div class="panel">${empty('暂时没有待处理问题。','check')}</div>`}<div class="section-heading"><h2>最近动态</h2></div><div class="panel">${state.activity.slice(0,5).map(a=>`<div class="activity"><div>${esc(activityName(a))}<small>${when(a.created_at)}</small></div></div>`).join('')||empty('操作记录会保留在这里。')}</div></aside></div><div class="section-heading"><h2>一条作品的能力模块</h2><span class="hint">按当前任务调用</span></div><div class="modules">${state.modules.map(m=>`<div class="module">${icon(m.id==='review'||m.id==='ads'?'chart':m.id==='production'?'play':'file')}<h3>${esc(m.name)}</h3><p>${esc(m.description)}</p>${badge(m.available?'ready':'muted',m.available?'可运行':'执行待接入')}</div>`).join('')}</div>`;}
function activityName(a){return {'asset.imported':'新素材已入库','work.created':'创建了作品任务','work.queued':'任务进入执行队列','work.result':'收到一轮文字结果','work.revised':'更新了任务版本','work.failed':'本轮执行未完成，已保留进度','card.answered':'回答已接回原任务','snapshot.imported':'导入了一份数据快照','work.cancelled':'任务已暂停'}[a.type]||a.type;}
function library() {
  const query = search.toLocaleLowerCase();
  const matchesText = asset => !query || [asset.title, asset.note, ...asset.tags].join(' ').toLocaleLowerCase().includes(query);
  const matches = state.assets.filter(matchesText);
  const creative = [['all', '全部方法'], ...Object.entries(state.creative_method_roles ?? {})];
  const methods = matches.filter(asset => usableAsset(asset) && asset.method_roles?.length);
  const assets = methodFilter ? methods.filter(asset => methodFilter === 'all' || asset.method_roles.includes(methodFilter))
    : matches.filter(asset => !category || asset.category === category);
  return heading('素材库', '', `<div class="card-actions">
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
function tasks(){return heading('作品任务','一条作品一个事项。改稿、回答和结果沿着原任务继续。',`<button class="btn primary" data-new-product>${icon('plus')}新建产品</button> <button class="btn" data-action="new">其他任务</button> ${state.modules.some(m=>m.id==='breakdown')?'<button class="btn" data-action="new-breakdown">拆解海外视频</button>':''}`)+`<div class="panel flush">${state.works.map(workRow).join('')||empty('还没有作品任务。')}</div>`;}
function detail(){const w=state.works.find(w=>w.id===selected);if(!w)return tasks();const reports=state.results.filter(r=>r.workId===w.id),cards=state.cards.filter(c=>c.workId===w.id&&c.state==='open');const currentScript=w.module==='script'&&w.status==='ready'?reports.find(r=>r.module==='script'&&r.revision===w.revision&&!r.stale):null;return `<button class="small-link" data-route="tasks">← 全部任务</button>`+heading(esc(w.title),`${moduleName(w.module)} · v${w.revision} · ${when(w.updated_at)}`,badge(w.status))+`<div class="step-list">${state.modules.map(m=>`<span class="${w.module===m.id?'current':''}">${esc(m.name)}</span>`).join('')}</div><div class="details"><section><div class="panel"><div class="section-heading"><h2>这次要解决什么</h2><button class="small-link" data-action="edit" data-id="${w.id}">修改要求</button></div><p class="brief">${esc(w.brief||'尚未补充任务要求。')}</p><div class="note">本轮范围：${esc(scopeName(w.change_scope||'full'))}${w.affected_shot_ids?.length?' · '+esc(w.affected_shot_ids.join('、')):''}。${w.module==='production'?'文字制作准备':'文字研究与分析'}供审阅，不能替代实物、成片或市场效果验证。</div><div class="card-actions"><button class="btn primary" data-run="${w.id}" ${['queued','running','waiting_user','cancelled'].includes(w.status)||!state.modules.find(m=>m.id===w.module).available?'disabled':''}>${icon('play')}${w.status==='running'?'正在执行':'运行本轮'}</button><button class="btn" data-action="edit" data-id="${w.id}">更新要求或模块</button>${['queued','running','waiting_user'].includes(w.status)?`<button class="btn danger" data-cancel="${w.id}">暂停任务</button>`:''}</div></div>${productFlowPanel(w,esc)}${creativeWorkPanel(w,state.assets,esc,state.creative_method_roles)}${reports.map(r=>`<section class="panel" style="margin-top:20px"><div class="result-head"><div><h3>${esc(r.summary)}</h3><small>${moduleName(r.module)} · v${r.revision} · ${when(r.created_at)}</small></div>${badge(r.stale?'muted':'ready',r.stale?'旧版本归档':'AI文字稿 · 待核查')}</div>${r.breakdown_input?`<p class="hint">输入范围：${r.breakdown_input.image_asset_ids.length?`已附 ${r.breakdown_input.image_asset_ids.length} 张静帧；`:'无静帧；'}执行器未播放原视频、未听音。</p>`:''}<div class="report">${md(r.report)}</div>${r===currentScript&&r.status==='ready'?'<div class="card-actions"><button class="btn primary" onclick="window.__shixuDemo?.openEvalModal(this.closest(\'section\').querySelector(\'.report\').innerText)">🧪 送入 7 维盲评</button><button class="btn" data-export-script="'+esc(r.id)+'" data-work-id="'+esc(w.id)+'">导出执行脚本</button></div>':''}${r.next?`<div class="note">下一步：${esc(r.next)}</div>`:''}</section>`).join('')||`<div class="panel" style="margin-top:20px">${empty(w.status==='running'?'正在读取所选资料并组织文字结果。可以离开此页，结果会保留。':'本轮结果会保留在这里。')}</div>`}</section><aside>${gateButton(w,esc)}${cards.map(card).join('')}<div class="panel" style="margin-top:18px"><div class="section-heading"><h2>关联素材</h2><button class="small-link" data-action="edit" data-id="${w.id}">选择</button></div>${w.asset_ids.map(k=>state.assets.find(a=>a.id===k)).filter(Boolean).map(a=>`<div class="activity"><button class="small-link" data-asset="${a.id}">${esc(a.title)}</button></div>`).join('')||empty('还没有关联素材。')}<div class="metadata"><div><label>任务编号</label><p>${w.id}</p></div><div><label>接续方式</label><p>${w.auto_continue?'本版本验收通过后才允许接续文字稿':'本轮结束后保留结果，按需继续'}</p></div></div></div></aside></div>`;}
function diagnosis(){const calibHtml=`<div class="eval-calib-box"><h3>📊 7 维隔离盲评 (v0) vs 真实 72h 留存校准闭环</h3><p>对比 4 条美区实测快照：<strong>HookA（盲评 84.5）→ 3 秒留存 41.6%</strong>、<strong>Pacing1（盲评 88.0）→ 完播率 29.8%（+5.5pp）</strong>；而 <strong>HookC（盲评 76.0）→ 3 秒留存仅 19.2%</strong>，据此精准定位 <em>“前 2 秒缺少手持实物特写”</em> Bad Case 并反哺 Rubric 权重迭代。</p></div>`;return heading('复盘与诊断','从真实数据和发布版本定位问题，保留候选原因与复测依据。',`<button class="btn primary" data-action="snapshot">${icon('plus')}导入数据快照</button>`)+calibHtml+`<div class="note">缺失值保持未知。平均观看时长不能推算第3秒留存；报表数据与AI诊断分别保留。</div><div class="panel flush table-wrap"><table class="data-table"><thead><tr><th>发布视频</th><th>7维盲评(v0)</th><th>播放</th><th>3秒留存</th><th>完播率</th><th>商品点击</th><th>订单</th><th>校准归因</th><th>操作</th></tr></thead><tbody>${state.snapshots.map(s=>`<tr><td>${esc(s.video_id||'待确认')}</td><td><strong>${s.blind_score_v0!=null?esc(s.blind_score_v0)+' 分':'—'}</strong></td><td>${s.views??'未知'}</td><td>${s.retention_3s===null?'未知':esc(s.retention_3s)+'%'}</td><td>${s.completion_rate==null?'未知':esc(s.completion_rate)+'%'}</td><td>${s.product_clicks??'未知'}</td><td>${s.orders??'未知'}</td><td style="white-space:normal;min-width:220px;font-size:11px;color:#5c6857">${esc(s.calibration_note||'—')}</td><td><button class="btn small" data-diagnose="${s.id}">建立诊断任务</button></td></tr>`).join('')}</tbody></table>${!state.snapshots.length?empty('尚未导入真实数据。可以粘贴报表字段，或先将原始CSV导入素材库。','chart'):''}</div><div class="section-heading"><h2>诊断与复盘任务</h2></div><div class="panel flush">${state.works.filter(w=>['review','ads','shop'].includes(w.module)).map(workRow).join('')||empty('数据到达后，从一个具体问题开始排查。')}</div>`;}
function settingsBase(){return heading('接入与规则','明确哪些已经接通，哪些仍需准备。')+`<div class="grid2"><section class="panel"><h2 style="font-size:16px">当前连接</h2>${Object.entries(state.connections).map(([k,v])=>`<div class="connection"><div><p>${({codex:'Codex 文字执行器',autoloop:'Autoloop 任务内核',local:'本地卡片通道',feishu:'飞书通知',generation:'图像与视频生成',tiktok:'TikTok 原始内容',ads:'广告后台',shop:'店铺后台',score:'隔离评分服务'})[k]}</p><small>${({codex:'单轮只读、文字输出；回答后重建原任务上下文',autoloop:'事件、排队、回答接续和持久事实日志',local:'在本工作台接收问题并回答',score:'干净稿、独立清洁上下文与七维加权核算；已接入 4 组 72h 校准样本'})[k]||'配置与执行状态见下方接入操作'}</small></div><b class="${v.includes('未接入')?'off':''}">${esc(v)}</b></div>`).join('')}</section><aside><div class="panel"><h2 style="font-size:16px">数据与范围</h2><p class="brief">原始文件保留在项目目录，素材库保存索引、内容指纹与来源。任务与卡片在本机持久保存。</p><div class="note">不自动发布、调整广告或修改商品；付费图片任务须逐次复核并提交。</div><a class="btn" href="/api/export" download="video-ops-export.json">导出工作台记录</a></div><div class="panel" style="margin-top:20px"><h2 style="font-size:16px">可追溯的执行</h2><p class="brief">${state.hub.events} 条任务事件<br>${state.hub.runs.length} 轮执行记录<br>${state.cards.filter(c=>c.state==='closed').length} 张已处理卡片</p></div></aside></div>`;}
function settings(){const base=settingsBase(),split=base.indexOf('<div class="grid2">');return base.slice(0,split)+supervisionView(state,esc)+base.slice(split)+integrationView(state,esc);}
function render(){if(!state)return;$('#app').innerHTML=shell(route==='home'?home():route==='library'?library():route==='tasks'?selected?detail():tasks():route==='diagnosis'?diagnosis():settings());void loadProductFlow();}
async function refresh(){state=await api('/state');render();}
function modal(title,body){$('#dialog').innerHTML=`<div class="modal-head"><h2>${title}</h2><button class="close" data-close aria-label="关闭">×</button></div><div class="modal-body">${body}</div>`;$('#dialog').showModal();}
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
function snapshotForm(){modal('导入真实数据快照',`<form id="snapshot-form"><div class="note">粘贴真实报表字段。百分比使用0—100；没有的数据留null，时间包含时区。不会推算缺失指标。</div><div class="field"><label for="snapshot">JSON 数据</label><textarea id="snapshot" class="mono" name="snapshot">${esc(JSON.stringify({video_id:'',published_at:null,captured_at:new Date().toISOString(),source:'manual',traffic_source:'未知',views:null,retention_3s:null,avg_watch_seconds:null,completion_rate:null,product_clicks:null,orders:null,gmv:null,ad_cost:null},null,2))}</textarea></div><div class="form-foot"><button class="btn" type="button" data-close>取消</button><button class="btn primary" type="submit">保存快照</button></div></form>`);}
function rejectAssetForm(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(!usableAsset(a))return preview(key);modal('停用素材',`<form id="asset-reject-form" data-id="${esc(a.id)}"><p>${esc(a.title)}</p><div class="field"><label for="rejection-note">具体停用原因</label><textarea id="rejection-note" name="note" required minlength="8" autofocus placeholder="至少8字，说明错误、过期或不再适用的具体原因。"></textarea></div><p class="hint">原文件和历史记录保留，后续任务与制作不再使用这份素材。</p><div class="form-foot"><button type="button" class="btn" data-close>取消</button><button type="submit" class="btn danger">保存原因并停用</button></div></form>`);}
async function preview(key){const a=state.assets.find(a=>a.id===key);if(!a)return;if(a.creative_reference)return creativeReferencePreview(a);let media='';const src=`/api/assets/${a.id}/file`;if(['.webp','.png','.jpg','.jpeg','.gif'].includes(a.extension))media=`<img class="preview-large" src="${src}" alt="${esc(a.title)}">`;else if(a.extension==='.mp4')media=`<video class="preview-large" controls src="${src}"></video>`;else if(['.mp3','.wav'].includes(a.extension))media=`<audio controls src="${src}"></audio>`;else if(['.md','.txt','.csv','.json','.srt','.vtt'].includes(a.extension)){const text=await fetch(src).then(r=>r.text());media=`<pre class="file-text">${esc(text.slice(0,24000))}</pre>`;}else media=`<a class="btn" href="${src}" target="_blank" rel="noopener">打开已登记文件</a>`;modal('素材详情',`${media}<div class="section-heading"><h2>${esc(a.title)}</h2>${badge('muted',assetVerificationText(a))}</div><div class="metadata"><div><label>素材来源（用户声明）</label><p>${esc(originNames[a.origin]||originNames.unknown)}</p></div><div><label>使用状态</label><p>${esc(assetVerificationText(a))}</p></div>${!usableAsset(a)?`<div><label>停用原因</label><p>${esc(a.rejection_note||'未登记具体原因')}</p></div>`:''}<div><label>用途与备注</label><p>${esc(a.note||'未填写')}</p></div><div><label>标签</label><p>${esc(a.tags.join(' · ')||'未填写')}</p></div><div><label>原始文件</label><p>${esc(a.path)}</p></div><div><label>来源与范围</label><p>${esc(a.source_url||'本地文件')}<br>市场：${esc(a.market)} · 使用范围：${esc(a.rights)}</p></div><div><label>内容指纹</label><p>${esc(a.sha256)}</p></div></div>${usableAsset(a)?`<div class="card-actions"><button class="btn danger" data-asset-reject="${esc(a.id)}">停用这份素材</button></div>`:''}`);}
document.addEventListener('click',async e=>{const b=e.target.closest('button,[data-work],[data-asset]');if(!b)return;try{if(b.hasAttribute('data-close'))return $('#dialog').close();if(b.dataset.route){route=b.dataset.route;selected=null;window.scrollTo(0,0);return render();}if(b.dataset.work){route='tasks';selected=b.dataset.work;window.scrollTo(0,0);return render();}if(b.dataset.assetReject)return rejectAssetForm(b.dataset.assetReject);if(b.dataset.asset)return await preview(b.dataset.asset);if(b.dataset.methodFilter){methodFilter=b.dataset.methodFilter;return render();}if(b.hasAttribute('data-category')){category=b.dataset.category;methodFilter='';return render();}if(b.dataset.action==='new')return workForm();if(b.dataset.action==='new-breakdown')return workForm(null,{module:'breakdown'});if(b.dataset.action==='edit')return workForm(b.dataset.id);if(b.dataset.action==='import')return importForm();if(b.dataset.action==='capture-reference')return creativeReferenceForm();if(b.dataset.action==='snapshot')return snapshotForm();if(b.dataset.run){b.disabled=true;await api(`/works/${b.dataset.run}/run`,'POST',{});toast('任务已排队，结果会保留在原作品中。');return await refresh();}if(b.dataset.cancel){await api(`/works/${b.dataset.cancel}/cancel`,'POST',{});toast('已暂停新执行；已产生的结果保留。');return await refresh();}if(b.dataset.answer){b.disabled=true;await api(`/cards/${b.dataset.answer}/answer`,'POST',{choice:Number(b.dataset.choice)});toast('回答已接回原任务。');return await refresh();}if(b.dataset.exportScript)return await downloadScript(b);if(b.dataset.diagnose){const s=state.snapshots.find(s=>s.id===b.dataset.diagnose);return workForm(null,{title:`${s.video_id||'视频'} · 表现诊断`,module:'review',brief:`请只依据下面的真实导入快照作初步诊断。缺少发布版、逐秒曲线、对照或流量信息时保留未知，提出最小补证。不得凭平均观看推断第3秒流失。\n数据来源记录：${s.id}\n${JSON.stringify(s,null,2)}`});}}catch(err){toast(err.message);await refresh();}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-work],[data-asset]'))e.target.click();});
document.addEventListener('input',e=>{if(e.target.id==='asset-search'){search=e.target.value;const pos=e.target.selectionStart;render();$('#asset-search')?.focus();$('#asset-search')?.setSelectionRange(pos,pos);}});
document.addEventListener('change',e=>{const form=e.target.closest('#work-form');if(!form)return;if(e.target.name==='source_video_asset_id'){const frame=form.elements.last_frame_asset_id,frames=lastFrameAssets(e.target.value),selected=frames.some(a=>a.id===frame.value)?frame.value:'';frame.innerHTML=assetOptions(frames,selected,'请选择该视频的实际末帧');}if(['module','change_scope','source_video_asset_id'].includes(e.target.name))syncWorkScope();});
document.addEventListener('submit',async e=>{const f=e.target;if(!['work-form','import-form','snapshot-form','asset-reject-form'].includes(f.id))return;e.preventDefault();const fd=new FormData(f),submit=f.querySelector('[type=submit]');if(submit)submit.disabled=true;try{if(f.id==='asset-reject-form'){const note=String(fd.get('note')||'').trim();if(note.length<8)throw Error('请填写至少8字的具体停用原因。');await api('/assets/'+encodeURIComponent(f.dataset.id)+'/reject','POST',{note});$('#dialog').close();await refresh();await preview(f.dataset.id);return toast('素材已停用，原文件和历史记录保留。');}if(f.id==='work-form'){const data=workPayload(f,fd);const w=f.dataset.id?await api('/works/'+f.dataset.id,'PATCH',data):await api('/works','POST',{...data,auto_continue:fd.has('auto_continue')});route='tasks';selected=w.id;toast('任务已保存。');}else if(f.id==='import-form'){const data=Object.fromEntries(fd);data.tags=String(data.tags||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean);delete data.file;const file=fd.get('file');if(file&&file.size){if(file.size>5*1024*1024)throw Error('上传文件请控制在5MB以内；较大文件可填写项目原路径。');const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});await api('/upload','POST',{...data,name:file.name,base64});}else if(data.path)await api('/assets','POST',data);else if(data.content)await api('/notes','POST',data);else throw Error('请选择文件、填写原路径或保存笔记。');route='library';selected=null;toast('已入库，原始证据和验证状态仍需核查。');}else if(f.id==='snapshot-form'){await api('/snapshots','POST',JSON.parse(fd.get('snapshot')));toast('数据快照已保存，缺失值保持未知。');}$('#dialog').close();await refresh();}catch(err){toast(err.message);if(submit)submit.disabled=false;}});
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
setInterval(async()=>{if(polling||$('#dialog').open||document.activeElement?.tagName==='INPUT')return;polling=true;try{const next=await api('/state');if(JSON.stringify(next)!==JSON.stringify(state)){state=next;render();}}catch{}finally{polling=false;}},3500);
