const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const minute=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const time=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
const origin=i=>i.via==='feishu'?'飞书私聊':'工作台';
const phase=i=>i.stale?'已存档':({needs:'正在调研',script:'正在写稿',error:'需处理',done:'脚本已生成'})[i.phase];
const labels={needs:'买家调研',script:'分镜脚本',trace:'过程与归因'};
const entry='?view=assistant';
export const projectUrl=id=>entry+'&product='+encodeURIComponent(id);
const bot='https://applink.feishu.cn/client/bot/open?appId=cli_aa607fe9ce385cb1';
const modelName=id=>id==='codex-default'?'Codex':id;
export async function cloudRequest(op,id='',input){
  let response;
  try{
    response=await fetch('/api/agent?op='+op+(id?'&id='+encodeURIComponent(id):''),{
      method:input?'POST':'GET',credentials:'same-origin',redirect:'error',cache:'no-store',
      headers:{'x-shixu':'1',...(input?{'content-type':'application/json'}:{})},
      ...(input?{body:JSON.stringify(input)}:{}),signal:AbortSignal.timeout(20000)
    });
  }catch{throw Error('暂时无法连接云端，请检查网络。')}
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'云端工作台暂时无法响应。'),{status:response.status});
  return data;
}
const productRequest=(id='',input)=>cloudRequest('products',id,input);
export const workHtml=id=>'<div class="pf" data-product-view="'+esc(id)+'" aria-busy="true">正在读取作品…</div>';
export const queueHtml=(mode='compact')=>'<div class="pf" data-product-queue="'+mode+'"></div>';
const safeLink=(url,text)=>{
  try{
    const u=new URL(url);
    if(/^https?:$/.test(u.protocol))return `<a target="_blank" rel="noopener noreferrer" href="${esc(u.href)}">${esc(text||u.hostname)} ↗</a>`;
  }catch{}
  return '';
};
function unavailable(msg){
  return `<div class="pf-fail"><span role="alert">${esc(msg)}</span></div>`;
}
function row(i){
  return `<a class="pf-row" href="${projectUrl(i.id)}"><span><b>${esc(i.title)}</b><small>${origin(i)} · ${minute(i.updated_at)}</small></span>
  <span class="pf-state ${i.phase==='error'?'pf-warn':''}">${phase(i)} ›</span></a>`;
}
export function signIn(node,done){
  node.innerHTML=`<section class="pf-connect"><div class="pf-line"><h2>云端作品</h2><button type="button" class="btn small" data-pf-pair>用飞书登录</button></div>
    <p class="pf-note">登录后可在这里查看飞书发起的调研和脚本。关掉电脑后，任务也会继续。</p>
    <div data-pf-login aria-live="polite"></div></section>`;
  const button=node.querySelector('[data-pf-pair]'),box=node.querySelector('[data-pf-login]');
  const fail=e=>{box.textContent=e.message;button.disabled=false;button.textContent='重新获取'};
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const pair=await cloudRequest('pair','',{});
      const text='登录拾序 '+pair.code;
      box.innerHTML=`<p>把下面这句话发给你的拾序机器人，5 分钟内有效。只发送自己申请的登录码。</p>
        <div class="pf-pair"><code>${esc(text)}</code><button type="button" class="small-link" data-copy-code>复制</button></div>
        <a href="${bot}" target="_blank" rel="noopener noreferrer">打开飞书机器人 ↗</a>`;
      box.querySelector('button').onclick=async e=>{
        const b=e.currentTarget;
        try{await navigator.clipboard.writeText(text);b.textContent='已复制'}catch{b.textContent='请选中复制'}
      };
      button.textContent='等待验证';
      const poll=async()=>{
        if(!box.isConnected)return;
        if(Date.now()>pair.expires)return fail(Error('登录码已过期。'));
        try{if((await cloudRequest('session')).signed){if(box.isConnected)done();return}}
        catch(e){return fail(e)}
        setTimeout(poll,3500);
      };
      setTimeout(poll,2300);
    }catch(e){fail(e)}
  };
}
export async function mountProducts(node){
  if(!node||node.querySelector('[data-pf-pair]:disabled'))return;
  const side=node.dataset.productQueue==='compact';
  const bar=`<div class="pf-line"><h2>云端作品</h2><div class="pf-actions"><button class="small-link" type="button" data-pf-load>刷新</button><button type="button" class="small-link" data-pf-exit>退出</button></div></div>`;
  if(!node.innerHTML)node.textContent='正在读取云端作品…';
  try{
    const {items}=await productRequest();
    if(!node.isConnected)return;
    node.innerHTML=bar+(items.length?(side?items.slice(0,4):items).map(row).join(''):'<p class="pf-note">还没有云端作品。可以在这里或飞书私聊提交新品。</p>')+
      (side&&items.length>4?'<a href="?view=tasks">查看全部云端作品 →</a>':'');
    const refresh=node.querySelector('[data-pf-load]');
    refresh.onclick=()=>mountProducts(node);
    node.querySelector('[data-pf-exit]').onclick=async()=>{
      try{await cloudRequest('logout','',{});location.reload()}catch(e){node.innerHTML=unavailable(e.message)}
    };
    setTimeout(()=>{if(refresh.isConnected&&!document.hidden)void mountProducts(node)},items.some(i=>['needs','script'].includes(i.phase))?4500:20000);
  }catch(e){
    if(e.status===401)return signIn(node,()=>{node.innerHTML='';void mountProducts(node)});
    node.innerHTML=unavailable(e.message);
  }
}
function research(item){
 const r=item.research;
 if(!r)return '<p class="pf-empty">调研完成后，这里会列出买家问题、场景和资料来源。</p>';
 const s=r.structured;
 const supplied=item.brief.replace(/([^\n])(商品页|买家评论|用户反馈|商品链接|资料来源)[：:]/g,'$1\n$2：').split('\n').filter(x=>x.includes('http')).map(line=>{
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
   ${e.usage?.search?`<small>网页检索　${esc(e.usage.search.model)} · ${e.usage.search.count==null?'未取得结果':e.usage.search.count+' 条线索'}${e.usage.search.id?' · '+esc(e.usage.search.id):''}</small>`:''}
   ${e.usage?.upstream?`<small>服务商回执　${esc(e.usage.upstream)}</small>`:''}
   ${e.usage?.provider?`<small>${esc(e.usage.provider)}　${typeof e.usage.cost==='number'?'文字调用 $'+esc(e.usage.cost):'金额以服务商账单为准'}</small>`:''}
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
     <h1>${esc(item.title)}</h1><small>云端作品 · ${origin(item)} · ${esc(item.market)} · ${esc(item.platform)} · ${minute(item.created_at)}</small></div>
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
          <small>${item.research?'1 次文字调用':'1 次检索、至多 2 次文字调用'} · SandBase 按量计费</small><p role="alert"></p></form>`:''}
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
     if(e.status===401){
       root.removeAttribute('aria-busy');
       item=null;
       signIn(root,()=>void update());
     }else if(!item)fail(e);
     else if(!root.querySelector('.pf-offline'))root.insertAdjacentHTML('afterbegin','<p class="pf-fail pf-offline" role="status">连接已中断，当前为上次读取的内容。请稍后刷新。</p>');
   }finally{loading=false;if(item&&!root.querySelector('.pf-offline'))watch()}
 }
 void update();
}
