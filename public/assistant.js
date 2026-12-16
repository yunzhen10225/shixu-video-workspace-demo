import {parseBrief,tasks,excerpt,intent} from './brief.js';
import {account,currentMonth} from './model-access.js';

import {createAgent} from './agent-view.js';

const examples={
 script:'给美国 TikTok 用户写一条 15 秒的登山杖视频脚本。用爬短台阶时换握把的动作，展示不同握法。',
 needs:'调研美国露营者购买折叠椅时最关心的三个问题，区分证据和猜测。',
 breakdown:'拆解这段商品视频的开场、卖点和下单理由。画面和字幕如下：',
 review:'请对比两条视频的开头，判断下一条要改什么。发布时间、播放和留存数据如下：'
};
export function createAssistant({esc,icon,api,refresh,getState,toast,snapshotForm}){
 const root=document.createElement('section');
 root.className='mc fa';
 root.innerHTML=`<div class="page-title"><div><h1>飞书助手</h1><p>查询当前浏览器里的作品，或发起创作任务。</p></div><div class="actions"><button class="btn" data-route="models">${icon('models')} 模型与用量</button></div></div>
 <div class="fa-layout"><section class="surface fa-main"><div class="between"><h2>拾序 Agent</h2><button type="button" id="fa-clear" class="small-link">新对话</button></div>
 <div id="fa-conversation" aria-live="polite"></div>
 <form id="fa-form"><div class="tabs"><button type="button" data-assist="lookup">问助手</button>${Object.entries(tasks).map(([k,t])=>`<button type="button" data-assist="${k}">${t}</button>`).join('')}</div>
 <label for="fa-input" class="fa-label">任务要求</label>
 <textarea id="fa-input" rows="3" maxlength="1800" required></textarea>
 <div class="between"><button type="button" id="fa-example" class="small-link">填入示例</button><button type="submit" class="btn primary"><span id="fa-label">发送</span> ${icon('arrow')}</button></div>
 </form></section>
 <aside class="stack"><section class="surface" id="fa-follow"></section><section class="surface"><div class="mc-desc"><i>${icon('link')}</i><h2>在飞书中使用</h2></div>
 <div id="fa-connect" role="status">正在检查配置…</div></section>
 <section class="surface"><h2>最近对话</h2><div id="fa-recent"></div></section>
 <details class="surface"><summary>企业接入</summary><p>管理员在飞书开放平台配置私聊消息和交互卡片回调，并在服务端绑定员工身份和额度。</p>
 <a href="https://open.feishu.cn/app" target="_blank" rel="noopener noreferrer" class="small-link">打开飞书开放平台 ↗</a>
 <p>企业回调地址</p><code>https://shixu-demo-live.vercel.app/api/feishu/events</code>
 <button type="button" class="small-link" id="fa-copy">复制回调地址</button></details></aside></div>`;
 const $=s=>root.querySelector('#fa-'+s),input=$('input');
 let kind='lookup',draft=null,activeId='',running=false,price=null;
 let followUp='';
 const recent=()=>getState().works.filter(w=>w.assistant===true);
 const agent=createAgent({esc,icon,api,refresh,getState,root,snapshotForm,price:()=>price,draw:()=>draw()});
 const clear=()=>{followUp='';activeId='';draft=null;kind='lookup';input.value='';agent.reset()};
 const draw=()=>{
   const lookup=agent.render();
   $('label').textContent=kind==='lookup'?'发送':'预览任务卡';
   $('clear').disabled=agent.busy();
   $('follow').hidden=!!draft||running;
   $('recent').closest('section').hidden=!!draft||running;
   root.querySelectorAll('[data-assist]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.assist===kind));
   input.placeholder=kind==='lookup'?(agent.active()?'继续问，或输入新的任务…':'比如，帮我看看登山杖为什么不出单？'):examples[kind];
   const list=recent();
   const w=list.find(w=>w.id===activeId);
   const r=w&&getState().results.find(r=>r.workId===w.id);
   $('recent').innerHTML=list.slice(0,6).map(w=>`<button class="fa-history" data-history="${esc(w.id)}"><b>${esc(w.title)}</b><small>${esc(tasks[w.module]||'作品')} · ${w.status==='running'?'运行中':w.status==='draft'?'草稿':'查看结果'}</small></button>`).join('')||'<p>在这里提交的任务会保存在当前浏览器的作品列表里。</p>';
   $('conversation').innerHTML=draft?
    `<section class="fa-card"><div class="between"><h3>${esc(tasks[draft.module])} · 待确认</h3><button class="small-link" id="fa-edit">修改要求</button></div>
      <p>${esc(draft.brief)}</p><small>${esc(draft.market)} · ${esc(draft.platform)} ${draft.module==='script'?' · '+draft.creative_requirements.max_duration_seconds+' 秒':''}</small>
      <div class="between"><small>${price==null?'仅调用文字模型，不发送飞书消息。':'本次占用 '+price+' 点'}</small><button type="button" class="btn primary" id="fa-submit" ${running?'disabled':''}>确认并运行</button></div></section>`:
    w?`<div class="fa-ask">${esc(w.brief)}</div>
      <section class="fa-card"><div class="between"><h3>${esc(tasks[w.module]||'作品')} · ${w.status==='running'?'正在生成':r?.failed?'未完成':r?'已返回':'已保存'}</h3>
      <div class="actions"><button type="button" class="small-link" data-desk="trace" data-owner="${esc(w.id)}">过程与归因</button><button class="small-link" data-work="${esc(w.id)}">打开作品 ${icon('right')}</button></div></div>
      <p>${w.status==='running'?'可以离开这个页面，结果会保留在原作品中。':esc(r?excerpt(r):'已保留当前草稿。')}</p>
      ${w.status!=='running'?'<button class="small-link" id="fa-revise">补充要求</button>':''}</section>`:
    lookup;
   $('form').hidden=!!draft||agent.busy()||agent.confirming()||w?.status==='running';
   if($('edit'))$('edit').onclick=()=>{draft=null;draw();input.focus()};
   if($('revise'))$('revise').onclick=()=>{followUp=w.id;kind=Object.hasOwn(tasks,w.module)?w.module:'script';input.value=w.brief.slice(0,1650)+'\n补充要求：';draw();input.focus()};
   if($('submit'))$('submit').onclick=async()=>{
    if(running||agent.busy())return;
    running=true;$('submit').disabled=true;
    try{
      const work=await api('/works','POST',{...draft,follow_up:followUp&&w?.module===draft.module?followUp:undefined,assistant:true,run:true});
      agent.reset();activeId=work.id;followUp='';input.value='';draft=null;
      await refresh();
    }catch(e){toast(e.message)}
    finally{running=false;draw()}
   };
 };
 $('form').onsubmit=e=>{
   e.preventDefault();
   if(running||agent.busy()||!input.value.trim())return;
   try{
     const module=kind==='lookup'?intent(input.value):kind;
     if(module==='lookup'){
       agent.question(input.value.trim());activeId='';followUp='';draft=null;input.value='';
     }else{
       draft=parseBrief(input.value,module);kind=draft.module;
     }
     draw();
   }catch(error){toast(error.message)}
 };
 input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&kind==='lookup'){
     e.preventDefault();$('form').requestSubmit();
   }
 };
 $('example').onclick=()=>{followUp='';input.value=examples[kind]||examples.script;input.focus()};
 $('clear').onclick=()=>{if(!running&&!agent.busy()){clear();draw();input.focus()}};
 root.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b||running||agent.busy())return;
   if(b.dataset.agent!=null){
     if(activeId){activeId='';followUp='';kind='lookup';input.value=''}
     return agent.execute(b.dataset.agent);
   }
   if(b.dataset.assist){followUp='';kind=b.dataset.assist;draw()}
   if(b.dataset.history){agent.reset();followUp='';activeId=b.dataset.history;draft=null;input.value='';draw()}
 });
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(root.querySelector('code').textContent);toast('已复制回调地址')}catch{toast('请选中回调地址复制')}};
 const mount=(node,entry)=>{
   if(!node)return;
   if(!agent.busy()&&!running&&entry){
     clear();
     if(entry==='queue')agent.showQueue();
     if(entry==='example')agent.showExamples();
     if(entry.workId)agent.showWork(entry.workId);
   }
   node.append(root);draw();
   account(currentMonth()).then(data=>{
     if(!node.isConnected)return;
     const {configured,url}=data.feishu;
     price=data.role==='member'?data.rules.stage.points:null;
     $('connect').innerHTML=`<p>${configured?'服务器已配置飞书回调。请在机器人私聊中发送「脚本」和需求，核对后提交。':'企业回调尚未接通。可先用左侧窗口完成任务，消息不会同步到飞书。'}</p>
     ${url?`<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开拾序机器人 ↗</a>`:''}
     <small>仅有应用权限的企业成员可打开。</small>`;
     if(draft||agent.confirming())draw();
   }).catch(()=>{$('connect').textContent='暂时无法核对飞书配置。'});
 };
 mount.afterSave=s=>{clear();agent.afterSave(s)};
 return mount;
}
