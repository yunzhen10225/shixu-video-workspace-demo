import {parseProductRequest} from './product-brief.js';
const local=['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='8765';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const minute=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const time=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
const origin=i=>i.via==='feishu'?'飞书私聊':'工作台';
const phase=i=>i.stale?'已存档':({needs:'正在调研',script:'正在写稿',error:'需处理',done:'脚本已生成'})[i.phase];
const labels={needs:'买家调研',script:'分镜脚本',trace:'过程与归因'};
const entry='?view=assistant';
const projectUrl=id=>'/?work='+encodeURIComponent(id);
const personalURL=id=>'http://127.0.0.1:8765/'+(id?'?work='+encodeURIComponent(id):entry);
const modelName=id=>id==='codex-default'?'工作台默认模型 · Codex':id;
export function personalPlan(brief){
  return personalURL()+'#'+new URLSearchParams({brief});
}
async function productRequest(id='',input){
  if(!local)throw Error('请在个人工作台查看。');
  let res;
  try{
    res=await fetch('/api/agent-products'+(id?'/'+encodeURIComponent(id):''),{
      method:input?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{'x-video-ops':'1',...(input?{'content-type':'application/json'}:{})},
      ...(input?{body:JSON.stringify(input)}:{}),signal:AbortSignal.timeout(12000)
    });
  }catch{throw Error('本机工作台未连接。请确认工作台已启动，或在本机直接打开。')}
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'无法读取作品。');
  return data;
}
export const workHtml=id=>'<div class="pf" data-product-view="'+esc(id)+'" aria-busy="true">正在读取作品…</div>';
export const queueHtml=(mode='compact')=>'<div class="pf" data-product-queue="'+mode+'"></div>';
const safeLink=(url,text)=>{
  try{
    const u=new URL(url);
    if(/^https?:$/.test(u.protocol))return `<a target="_blank" rel="noopener noreferrer" href="${esc(u.href)}">${esc(text||u.hostname)} ↗</a>`;
  }catch{}
  return '';
};
function unavailable(msg,id){
  return `<div class="pf-fail"><span role="alert">${esc(msg)}</span> <a href="${personalURL(id)}" target="_blank" rel="noopener noreferrer">打开本机工作台 ↗</a></div>`;
}
function row(i){
  return `<a class="pf-row" href="${projectUrl(i.id)}"><span><b>${esc(i.title)}</b><small>${origin(i)} · ${minute(i.updated_at)}</small></span>
  <span class="pf-state ${i.phase==='error'?'pf-warn':''}">${phase(i)} ›</span></a>`;
}
export async function mountProducts(node){
  if(!node)return;
  const side=node.dataset.productQueue==='compact';
  const title=side?'个人作品':'个人作品 · 飞书与工作台';
  const bar=`<div class="pf-line"><h2>${title}</h2><button class="small-link" type="button" data-pf-load>刷新</button></div>`;
  if(!local){
    node.innerHTML=`<div class="pf-line"><h2>${title}</h2><a href="${personalURL()}" target="_blank" rel="noopener noreferrer" data-pf-open>打开个人工作台 ↗</a></div>
     <p class="pf-note">查看飞书提交的新品、调研依据和历次脚本。需在已启动拾序的电脑上打开。</p>`;
    return;
  }else{
    if(!node.innerHTML)node.textContent='正在读取个人作品…';
    try{
      const {items}=await productRequest();
      if(!node.isConnected)return;
      node.innerHTML=bar+(items.length?(side?items.slice(0,4):items).map(row).join(''):'<p class="pf-note">还没有新品。可以在这里或飞书私聊里提交。</p>');
    }catch(e){node.innerHTML=bar+unavailable(e.message)}
  }
  node.querySelector('[data-pf-load]').onclick=()=>mountProducts(node);
}
function research(item){
 const r=item.research;
 if(!r)return '<p class="pf-empty">调研完成后，这里会列出买家问题、场景和资料来源。</p>';
 const s=r.structured;
 const supplied=item.brief.split('\n').filter(x=>x.includes('http')).map(line=>{
  const url=line.match(/https?:\/\/[^\s，。]+/)?.[0];
  return url?`<p>${esc(line.replace(url,'').trim())} ${safeLink(url)}</p>`:'';
 }).join('');
 const sourced=(s.grounded_sources||[]).map(x=>safeLink(x.url,x.title)).filter(Boolean);
 return `<h3>购买动机</h3><p>${esc(s.audience?.core_persona||'人群待核实')}</p>
   <ol class="pf-pains">${s.pains.map(p=>`<li><b>${esc(p.tag)}</b><small>${esc(p.evidence_level||'待验证')}</small>
      <p>${esc(p.summary_zh||p.quote_original)}</p>${p.quote_original&&p.summary_zh?`<p>“${esc(p.quote_original)}”</p>`:''}${!p.source_is_search?safeLink(p.source_url):''}</li>`).join('')}</ol>
   <h3>使用场景</h3>${s.real_scenes.map(s=>`<p><b>${esc(s.scene_name)}</b>　${esc(s.usage_context||s.visual_details)}</p>`).join('')}
   <h3>证据与限制</h3><p>${esc(s.stage0_verdict?.rationale||'未验证市场阶段。')}</p>
   ${r.warning?`<p class="pf-fail">${esc(r.warning)}</p>`:''}
   ${r.queries?.length?`<details><summary>检索记录 · ${r.queries.length} 条</summary>${r.queries.map(q=>'<p>'+esc(q)+'</p>').join('')}</details>`:''}
   ${supplied?`<h4>随需求提交的资料</h4>${supplied}`:''}
   ${sourced.length?`<details><summary>检索来源 · ${sourced.length} 条待核实</summary><div class="pf-sources">${sourced.join('')}</div></details>`:'<p class="pf-note">本轮没有额外网页出处。</p>'}
   <details><summary>完整调研报告</summary><pre>${esc(r.report)}</pre></details>`;
}
function script(item,index){
 const draft=item.drafts[index];
 if(!draft)return '<p class="pf-empty">分镜脚本会在调研后生成。</p>';
 const s=draft.structured;
 return `<div class="pf-line"><h3>${esc(item.creative_requirements.max_duration_seconds)} 秒分镜</h3>
   <div class="pf-actions">${item.drafts.length>1?`<select aria-label="脚本版本" data-version>${item.drafts.map((d,i)=>`<option value="${i}" ${i===index?'selected':''}>第 ${i+1} 版</option>`).join('')}</select>`:''}
   <button type="button" class="small-link" data-pf-copy>复制脚本</button></div></div>
   ${draft.change?`<p>修改要求 · ${esc(draft.change)}</p>`:''}
   <div class="pf-shots">${s.shots.map(x=>`<article><time>${esc(x.time_range)}</time><div><b>${esc(x.voiceover||'无口播')}</b><p>${esc(x.visual)}</p>${x.sfx?`<small>声音　${esc(x.sfx)}</small>`:''}</div></article>`).join('')}</div>
   <p class="pf-note">探索稿 · 请核实商品动作和画面证据后再制作。</p>
   ${s.hook_ab_variants?.length?`<details><summary>备选开场</summary>${s.hook_ab_variants.map(x=>`<p>${esc(x.hook_line)}</p>`).join('')}</details>`:''}
   <details><summary>查看完整脚本</summary><pre>${esc(draft.report)}</pre></details>`;
}
function trace(item){
 return `<h3>执行记录</h3><p class="pf-note">${item.research?`已保存 1 份调研${item.drafts.length?'和 '+item.drafts.length+' 版脚本':''}。${item.drafts.length>1?'各版沿用同一份调研。':''}`:'按发生时间记录提交、执行与回传。'}</p><ol class="pf-log">${item.events.map(e=>`<li><time>${time(e.at)}</time><div><b>${esc(e.label)}</b> · ${esc(e.who)}
   ${e.detail?`<p>${esc(e.detail)}</p>`:''}
   ${e.model?`<small>${esc(modelName(e.model))} · ${e.tokens==null?'用量未返回':esc(e.tokens)+' Token'}</small>`:''}
   ${e.receipt||e.resultId||e.basis?.length?'<details class="pf-proof"><summary>查看依据与回执</summary>':''}
   ${e.receipt?`<small>调用回执　${esc(e.receipt)}</small>`:''}
   ${e.resultId?`<small>结果编号　${esc(e.resultId)}</small>`:''}
   ${e.basis?.length?`<small>引用调研　${esc(e.basis.join('、'))}</small>`:''}
   ${e.methods?.length?`<small>方法卡　${esc(e.methods.join('、'))}</small>`:''}
   ${e.receipt||e.resultId||e.basis?.length?'</details>':''}
   </div></li>`).join('')}</ol><small>作品编号　${esc(item.id)}</small>`;
}
export function mountProduct(root){
 if(!root||root.dataset.started)return;
 root.dataset.started='1';
 const id=root.dataset.productView;
 let timer,loading=false,item,tab='',index=-1,updating=false;
 const fail=e=>{root.innerHTML=unavailable(e.message,id);root.removeAttribute('aria-busy')};
 function draw(){
   const written=root.querySelector('.pf-change textarea')?.value;
   const active=!item.stale&&['script','needs'].includes(item.phase);
   const version=item.drafts.length;
   const result=item.drafts.at(-1);
   const viewing=tab||(result?'script':item.research?'needs':'trace');
   const researchItem=item.research?.structured;
   const pain=researchItem?.pains?.[0]?.tag;
   const scene=researchItem?.real_scenes?.[0]?.scene_name;
   document.title=item.title+' · 拾序';
   root.removeAttribute('aria-busy');
   root.innerHTML=`<header class="pf-line pf-header"><div>
     <a href="${entry}">← 拾序 Agent</a>
     <h1>${esc(item.title)}</h1><small>${origin(item)} · ${esc(item.market)} · ${esc(item.platform)} · ${minute(item.created_at)}</small></div>
     <span class="pf-state ${item.phase==='error'?'pf-warn':''}">${phase(item)}${version?' · 第 '+version+' 版':''}</span></header>
     ${item.stale?'<p class="pf-fail">原作品已变动。这里只展示当时留存的版本。</p>':''}
     <div class="pf-grid">
       <section class="pf-sheet"><div class="pf-tabs" role="group" aria-label="作品内容">
       ${Object.entries(labels).map(([k,label])=>`<button type="button" data-pane="${k}" aria-pressed="${viewing===k}">${label}</button>`).join('')}</div>
       ${viewing==='needs'?research(item):viewing==='script'?script(item,index<0?version-1:index):trace(item)}
       </section>
       <aside class="pf-sheet">
        <h3>任务进度</h3>
        <ol class="pf-steps">${[['提交新品',true,origin(item)],['买家调研',item.research,pain],['分镜脚本',result,version?'第 '+version+' 版 · 待核实':'']].map(([label,ok,sub],i)=>`<li class="${ok?'pf-ok':''}"><i>${ok?'✓':i+1}</i><span><b>${label}</b><small>${esc(sub||(i===2&&!item.research?'等待调研':phase(item)))}</small></span></li>`).join('')}</ol>
        ${item.error?`<p class="pf-fail">${esc(item.error)}</p>`:''}
        ${scene?`<p><small>选用场景</small>${esc(scene)}</p>`:''}
        ${!item.stale&&!active?`<form class="pf-change">
          ${item.error?'':'<label>修改最新一版脚本<textarea name="change" required rows="3" maxlength="1000" placeholder="例如，先展示拿出碗的动作，再解释原因"></textarea></label>'}
          <button class="btn primary" type="submit">${item.error?'继续未完成的步骤':'确认生成第 '+(version+1)+' 版'}</button>
          <small>预计调用 ${item.research?'1':'至多 2'} 次文字模型</small><p role="alert"></p></form>`:''}
        <details><summary>原始需求</summary><pre>${esc(item.brief)}</pre></details>
       </aside>
     </div>`;
   root.querySelectorAll('[data-pane]').forEach(b=>b.onclick=()=>{tab=b.dataset.pane;draw()});
   const selector=root.querySelector('[data-version]');
   if(selector)selector.onchange=()=>{index=Number(selector.value);draw()};
   const button=root.querySelector('[data-pf-copy]');
   if(button)button.onclick=async()=>{
     const d=item.drafts[index<0?version-1:index];
     try{await navigator.clipboard.writeText(d.structured.shots.map(s=>[s.time_range,s.visual,s.voiceover].join('\n')).join('\n\n'));button.textContent='已复制'}
     catch{button.textContent='请选中脚本复制'}
   };
   const form=root.querySelector('form.pf-change');
   if(form?.elements.change&&written)form.elements.change.value=written;
   if(form)form.onsubmit=async e=>{
     e.preventDefault();
     if(updating)return;
     const change=form.elements.change?.value.trim()||'';
     if(!item.error&&!change)return;
     updating=true;form.querySelector('button').disabled=true;
     const requestId=form.dataset.requestId||=crypto.randomUUID();
     try{
       item=await productRequest(id,{confirmed:true,requestId,version,change});
       tab='';index=-1;draw();
     }catch(e){form.querySelector('[role=alert]').textContent=e.message;form.querySelector('button').disabled=false}
     finally{updating=false;watch()}
   };
 }
 function watch(){
   clearTimeout(timer);
   if(!root.isConnected||item.stale)return;
   const busy=['needs','script'].includes(item.phase);
   timer=setTimeout(()=>{
     if(!root.isConnected)return;
     if(document.hidden||updating||root.querySelector('.pf-change textarea')?.value)watch();
     else void update();
   },busy?3000:12000);
 }
 async function update(){
   if(loading||updating)return;
   loading=true;
   try{
     const next=await productRequest(id);
     if(!root.isConnected||updating)return;
     if(next.updated_at!==item?.updated_at||next.stale!==item?.stale){
       if(root.querySelector('.pf-change textarea')?.value)return;
       if(item&&next.drafts.length!==item.drafts.length)index=-1;
       item=next;
       draw();
     }
   }catch(e){
     if(!item)fail(e);
     else if(!root.querySelector('.pf-offline'))root.insertAdjacentHTML('afterbegin','<p class="pf-fail pf-offline" role="status">连接已中断，当前为上次读取的内容。请稍后刷新。</p>');
   }finally{loading=false;if(item&&!root.querySelector('.pf-offline'))watch()}
 }
 void update();
}

export function productIntake(){
 return `<div class="pf"><form class="pf-sheet pf-intake">
    <h2>提交新品</h2><label>产品名称和要求<textarea name="text" maxlength="1800" required placeholder="例如，折叠宠物碗，面向美国 TikTok，调研后写一条 15 秒英文脚本" rows="3"></textarea></label>
    <div class="pf-line"><span>买家调研 → 分镜脚本 → 版本留档</span><button class="btn primary" type="submit">预览任务</button></div>
    <div class="pf-preview" aria-live="polite"></div></form></div>`;
}
export function submitProduct(root,preview=false){
 if(!root||root.dataset.started)return;
 root.dataset.started='1';
 const box=root.querySelector('.pf-preview');
 const input=root.elements.text;
 const trigger=root.querySelector('[type=submit]');
 input.oninput=()=>{box.innerHTML='';trigger.hidden=false};
 root.onsubmit=e=>{
   e.preventDefault();
   const raw=input.value.trim();
   const parsed=parseProductRequest(raw)||parseProductRequest('新品：'+raw);
   if(!parsed){box.textContent='请先写清产品名称和任务，单独调研或写稿请从作品任务发起。';return}
   trigger.hidden=true;
   box.innerHTML=`<h3>${esc(parsed.title)}</h3><p>${esc(parsed.market)} · ${esc(parsed.platform)} · ${parsed.creative_requirements.max_duration_seconds} 秒</p>
     <p>调研与脚本探索稿保存在同一件作品，最多使用两次文字模型。</p>
     <button class="btn primary" type="button">确认并开始</button><p role="alert"></p>`;
   const button=box.querySelector('button'),requestId=crypto.randomUUID();
   button.onclick=async()=>{
      input.disabled=button.disabled=true;
      try{const item=await productRequest('',{confirmed:true,requestId,text:parsed.brief});location.assign(projectUrl(item.id))}
      catch(e){box.querySelector('[role=alert]').textContent=e.message;input.disabled=button.disabled=false}
   };
 };
 if(preview&&local){
   const brief=new URLSearchParams(location.hash.slice(1)).get('brief');
   if(!brief)return;
   history.replaceState(null,'',location.pathname+location.search);
   if(brief.length>input.maxLength){box.textContent='任务要求超过 1800 字，请精简后再提交。';return}
   input.value=brief;
   root.requestSubmit();
 }
}
