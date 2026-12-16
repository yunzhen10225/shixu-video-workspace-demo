import {parseProductRequest} from './product-brief.js';
import {queueHtml,cloudRequest,projectUrl,signIn,mountProducts} from './product-agent.js';
import {parseBrief,tasks,excerpt,intent} from './brief.js';
import {account,currentMonth} from './model-access.js';

import {pageActions,workspaceAction,workspaceButton} from './workspace-actions.js';
import {createAgent} from './agent-view.js';

const examples={
 lookup:'新品：折叠宠物碗，面向美国 TikTok。先调研遛狗途中怎么给狗喂水，再写一条 15 秒英文脚本。',
 script:'给美国 TikTok 用户写一条 15 秒的登山杖视频脚本。用爬短台阶时换握把的动作，展示不同握法。',
 needs:'调研美国露营者购买折叠椅时最关心的三个问题，区分证据和猜测。',
 breakdown:'拆解这段商品视频的开场、卖点和下单理由。画面和字幕如下：',
 review:'请对比两条视频的开头，判断下一条要改什么。发布时间、播放和留存数据如下：'
};
export function createAssistant({esc,icon,api,refresh,getState,toast,snapshotForm,describe}){
 const root=document.createElement('section');
 root.className='mc fa';
 root.innerHTML=`<div class="page-title"><h1>拾序 Agent</h1><div class="actions"><button class="btn" data-route="models">${icon('models')} 模型与用量</button></div></div>
 <div class="fa-layout"><section class="surface fa-main"><div class="between"><h2 id="fa-context">工作台对话</h2><button type="button" id="fa-clear" class="small-link">新对话</button></div>
 <div id="fa-conversation" aria-live="polite"></div>
 <form id="fa-form"><div class="tabs"><button type="button" data-assist="lookup">问拾序</button>${Object.entries(tasks).map(([k,t])=>`<button type="button" data-assist="${k}">${t}</button>`).join('')}</div>
 <label for="fa-input" class="fa-label">任务要求</label>
 <textarea id="fa-input" rows="3" maxlength="1800" required></textarea>
 <div class="between"><button type="button" id="fa-example" class="small-link">填入示例</button><button type="submit" class="btn primary"><span id="fa-label">发送</span> ${icon('arrow')}</button></div>
 </form></section>
 <aside class="stack"><section class="surface">${queueHtml()}</section><section class="surface" id="fa-follow"></section><section class="surface"><h2>最近创作</h2><div id="fa-recent"></div></section>
 <section class="surface fa-shortcuts"><h2>常用操作</h2><div class="actions">${pageActions.assistant.map(workspaceButton).join('')}</div></section></aside></div>`;
 const $=s=>root.querySelector('#fa-'+s),input=$('input');
 let kind='lookup',draft=null,activeId='',running=false,price=null;
 let followUp='',command=null,scope='',here='';
 const recent=()=>getState().works.filter(w=>w.assistant===true);
 const agent=createAgent({esc,icon,api,refresh,getState,root,snapshotForm,describe,price:()=>price,draw:()=>draw()});
 const clear=()=>{command=null;followUp='';activeId='';draft=null;kind='lookup';input.value='';agent.reset()};
 const draw=()=>{
   const lookup=agent.render();
   $('label').textContent=kind==='lookup'?'发送':'预览任务卡';
   $('clear').disabled=agent.busy();
   $('follow').hidden=!!draft||running;
   $('recent').closest('section').hidden=!!draft||running||!recent().length;
   root.querySelectorAll('[data-assist]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.assist===kind));
   input.placeholder=kind==='lookup'?(agent.active()?'继续问，或输入新的任务…':'新品：产品名、市场和要求，或直接问我作品进度…'):examples[kind];
   const list=recent();
   const w=list.find(w=>w.id===activeId);
   const r=w&&getState().results.find(r=>r.workId===w.id);
   $('recent').innerHTML=list.slice(0,6).map(w=>`<button class="fa-history" data-history="${esc(w.id)}"><b>${esc(w.title)}</b><small>${esc(tasks[w.module]||'作品')} · ${w.status==='running'?'运行中':w.status==='draft'?'草稿':'查看结果'}</small></button>`).join('')||'<p>在这里提交的任务会保存在当前浏览器的作品列表里。</p>';
   $('conversation').innerHTML=command?.key==='products'?`<section class="fa-card">${queueHtml('wide')}</section>`:command?
    `<div class="fa-ask">${esc(command.text)}</div><section class="fa-card"><h3>接下来可以在这里操作</h3><div class="actions">${workspaceButton(command.key)}</div></section>`:
    draft?
    `<section class="fa-card"><div class="between"><h3>${esc(tasks[draft.module]||'新品调研与脚本')} · 待确认</h3><button class="small-link" id="fa-edit">修改要求</button></div>
      <p>${esc(draft.brief)}</p><small>${esc(draft.market)} · ${esc(draft.platform)} ${['product','script'].includes(draft.module)?' · '+draft.creative_requirements.max_duration_seconds+' 秒':''}</small>
      <div class="between"><small>${draft.module==='product'?'云端保存 · 1 次检索、至多 2 次文字调用，按 SandBase 用量计费':price==null?'确认后调用一次文字模型。':'本次占用 '+price+' 点'}</small><button type="button" class="btn primary" id="fa-submit" ${running?'disabled':''}>确认并运行</button></div></section>`:
    w?`<div class="fa-ask">${esc(w.brief)}</div>
      <section class="fa-card"><div class="between"><h3>${esc(tasks[w.module]||'作品')} · ${w.status==='running'?'正在生成':r?.failed?'未完成':r?'已返回':'已保存'}</h3>
      <div class="actions"><button type="button" class="small-link" data-desk="trace" data-owner="${esc(w.id)}">过程与归因</button><button class="small-link" data-work="${esc(w.id)}">打开作品 ${icon('right')}</button></div></div>
      <p>${w.status==='running'?'可以离开这个页面，结果会保留在原作品中。':esc(r?excerpt(r):'已保留当前草稿。')}</p>
      ${w.status!=='running'?'<button class="small-link" id="fa-revise">补充要求</button>':''}</section>`:
    lookup;
   if(command?.key==='products')void mountProducts($('conversation').querySelector('[data-product-queue]'));
   $('form').hidden=!!draft||agent.busy()||agent.confirming()||w?.status==='running';
   if($('edit'))$('edit').onclick=()=>{draft=null;draw();input.focus()};
   if($('revise'))$('revise').onclick=()=>{followUp=w.id;kind=Object.hasOwn(tasks,w.module)?w.module:'script';input.value=w.brief.slice(0,1650)+'\n补充要求：';draw();input.focus()};
   if($('submit'))$('submit').onclick=async()=>{
    if(running||agent.busy())return;
    running=true;$('submit').disabled=true;
    try{
      if(draft.module==='product'){
        const item=await cloudRequest('products','',{requestId:draft.requestId,confirmed:true,text:draft.brief});
        location.assign(projectUrl(item.id));return;
      }
      const work=await api('/works','POST',{...draft,follow_up:followUp&&w?.module===draft.module?followUp:undefined,assistant:true,run:true});
      agent.reset();activeId=work.id;followUp='';input.value='';draft=null;
      await refresh();
    }catch(e){
      if(e.status===401&&draft?.module==='product'){
        const box=document.createElement('div');
        box.className='pf fa-card';
        $('conversation').replaceChildren(box);
        signIn(box,()=>{running=false;draw();void mountProducts(root.querySelector('.stack [data-product-queue]'))});
        running=false;return;
      }
      toast(e.message);
    }
    running=false;draw()
   };
 };
 $('form').onsubmit=e=>{
   e.preventDefault();
   if(running||agent.busy()||!input.value.trim())return;
   try{
     if(kind==='lookup'&&/^(查看|打开|继续)(上次|最近|最新)?新品(任务)?$/.test(input.value.trim())){
       clear();command={key:'products',text:'查看新品'};draw();return;
     }
     const product=kind==='lookup'&&parseProductRequest(input.value);
     if(product){
       command=null;
       draft={...product,module:'product',requestId:crypto.randomUUID()};
       draw();return;
     }
     const key=kind==='lookup'&&workspaceAction(input.value);
     command=null;
     if(key){
       const text=input.value.trim();
       clear();command={key,text};draw();return;
     }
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
 $('clear').onclick=()=>{if(!running&&!agent.busy()){clear();scope=here;
     if(here){$('context').textContent='当前作品';agent.showWork(here)}
     draw();input.focus()}};
 root.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b||running||agent.busy())return;
   if(b.id==='pf-sample'){clear();input.value=examples.lookup;draw();input.focus();input.setSelectionRange(3,8);return}
   if(b.dataset.agent!=null||b.dataset.assist||b.dataset.history)command=null;
   if(b.dataset.agent!=null){
     if(activeId){activeId='';followUp='';kind='lookup';input.value=''}
     return agent.execute(b.dataset.agent);
   }
   if(b.dataset.assist){followUp='';kind=b.dataset.assist;draw()}
   if(b.dataset.history){agent.reset();followUp='';activeId=b.dataset.history;draft=null;input.value='';draw()}
 });
 const mount=(node,entry,context={})=>{
   if(!node)return;
   const next=context.workId??scope;
   here=context.workId||'';
   if(!agent.busy()&&!running&&!agent.confirming()&&!draft&&!input.value.trim()){
     if(next&&next!==scope)entry={workId:next};
     else if(next!==scope&&!entry)clear();
     scope=next;
   }
   $('context').textContent=next!==scope?'上次对话 · 尚未完成':here?'当前作品':context.title||'工作台对话';
   if(!agent.busy()&&!running&&entry){
     clear();
     if(entry==='queue')agent.showQueue();
     if(entry==='example')agent.showExamples();
     if(entry.workId){scope=entry.workId;agent.showWork(entry.workId);}else scope='';
   }
   node.append(root);draw();
   if(node.id==='assistant-mount')void mountProducts(root.querySelector('.stack [data-product-queue]'));
   account(currentMonth()).then(data=>{
     if(!node.isConnected)return;
     price=data.role==='member'?data.rules.stage.points:null;
     if(draft||agent.confirming())draw();
   }).catch(()=>{price=null});
 };
 mount.afterSave=s=>{clear();agent.afterSave(s)};
 return mount;
}
