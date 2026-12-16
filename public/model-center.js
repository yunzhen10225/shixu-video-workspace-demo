import {account,currentMonth,disconnect,signedIn,settings,setSettings,listEntries,saveEntry,services} from './model-access.js';
import {usageSummary} from './usage-summary.js';

const currency=x=>Number.isSafeInteger(x)?'¥'+(x/100).toFixed(2):'—';
const count=x=>Number.isFinite(x)?x.toLocaleString('zh-CN'):'—';
const ms=x=>Number.isFinite(x)?(x/1000).toFixed(1)+' 秒':'—';
const dates=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai',hour12:false});
const names={ok:'已完成',error:'失败',unknown:'待核对',cancelled:'未调用',reserved:'已预留'};
const roles={admin:'管理员',member:'团队成员',guest:'当前浏览器'};
const descriptions={stage:'调研、脚本、拆解和复盘',score:'七维评分',frame:'场景和商品图合成',hypit:'由本机拾序准备与生成'};
const icons={stage:'file',score:'chart',frame:'library',hypit:'film'};
const stat=(title,value,detail)=>`<div><small>${title}</small><strong>${value}</strong><small>${detail}</small></div>`;
const action=(key,label,cl='small-link')=>`<button type="button" class="${cl}" data-center="${key}">${label}</button>`;
const status=(s,ok)=>`<span class="mc-state ${ok?'':'idle'}">${s}</span>`;
const numInput=(title,value,step='1',optional=false)=>`<label class="field">${title}<input type="number" min="0" max="1000000" step="${step}" name="amount" value="${value??''}" ${optional?'placeholder="留空不限"':'required'}></label>`;
const table=(headers,rows)=>`<div class="mc-table"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;

export function createCenter({esc,icon,modal,toast,getState}){
 let data,month=currentMonth(),tab='service',filter='',limit=30,seq=0;
 const root=document.createElement('section');
 root.className='mc';
 const stats=()=>{
  const t=data.summary.totals;
  const fees=stat('已登记实付',currency(t.costFen),t.priced+' 笔有账单');
  if(data.role==='admin'){
    const b=data.balances;
    const progress=data.budgetFen>0?`<progress aria-label="剩余预算" max="${data.budgetFen}" value="${Math.max(0,b.remainingFen)}"></progress>`:'按实付与预留计算';
    return stat('剩余预算',b.remainingFen==null?'未设置':currency(b.remainingFen),progress)+
      fees+stat('待结算预留',currency(b.heldFen),'含进行中和待核对任务')+stat('月度预算上限',data.budgetFen==null?'未设置':currency(data.budgetFen),'额度不足暂停新任务');
  }
  const info=stat('记录总数',count(t.total),t.ok+' 次完成 · '+t.error+' 次失败')+stat('模型用量',count(t.tokens),t.tokens==null?'暂无用量回执':'仅统计已返回的 Token');
  if(data.role==='member')return stat('可用点数',data.limit==null?'未分配':count(data.limit-data.used),'本月已用及预留 '+count(data.used)+' 点')+info+stat('平均耗时',ms(t.avgMs),'按有耗时的记录计算');
  const cap=settings().limit;
  return info+fees+stat('每月调用上限',cap==null?'未设置':count(cap)+' 次','仅约束本浏览器');
 };
 const isGuest=()=>data.role==='guest';
 const isAdmin=()=>data.role==='admin';
 const newest=()=>month===data.thisMonth;
 function serviceView(){
  const opts=settings();
  const rows=Object.entries(services).map(([k,name])=>{
    const item=data.catalog[k],t=data.summary.services[k],rule=data.rules?.[k];
    const paused=rule?.enabled===false||(isGuest()&&opts[k]===false);
    const missing=isGuest()&&!data.guestAllowed;
    const needsHold=isAdmin()&&data.budgetFen!=null&&!rule?.holdFen;
    const label=item.local?'在本机使用':paused?'已暂停':missing?'仅限团队':!item.model?(k==='score'?'本地规则':'未配置'):needsHold?'待设预留':'已配置';
    const val=isGuest()?count(t.total)+' 次':isAdmin()?(rule?.holdFen==null?'未设置':currency(rule.holdFen)):count(rule?.points)+' 点';
    const go=item.local?'<button class="small-link" data-route="studio">去复刻</button>':
      isAdmin()||isGuest()?action('service-'+k,'管理'):action('list-'+k,'明细');
    const accountInfo=isAdmin()?`<small>${esc(data.accounts?.[k]||'—')}</small>`:'';
    return `<tr><td><div class="mc-desc"><i>${icon(icons[k])}</i><div><b>${name}</b><small>${descriptions[k]}</small></div></div></td>
      <td>${esc(item.model||'—')}${accountInfo}</td><td>${status(label,label==='已配置')}</td><td>${item.local?'—':val}</td>${isAdmin()?'<td>'+currency(t.costFen)+'</td>':''}<td>${go}</td></tr>`;
  }).join('');
  return `<section class="surface mc-panel"><div class="between"><h2>服务连接</h2>${action('refresh','刷新状态')}</div>
   ${table(['用途',isAdmin()?'默认模型与计费账号':'默认模型','接入状态',isGuest()?'当月记录':isAdmin()?'单次预留':'单次用量',...(isAdmin()?['已登记实付']:[]),'操作'],rows)}
   <p class="mc-note">已配置表示服务端已设置凭据。实际调用请查看用量明细。${isGuest()?'暂停及次数限制仅在此浏览器生效。':''}</p></section>
   <div class="mc-links"><button data-route="settings" data-section="feishu">${icon('link')}<span><b>飞书连接</b><small>打开机器人私聊或查看企业回调</small></span>${icon('right')}</button>
   <a href="http://127.0.0.1:8765/?models=1" target="_blank" rel="noopener noreferrer">${icon('device')}<span><b>本机模型管理</b><small>查看本机视频、配音与转写记录</small></span>${icon('right')}</a></div>`;
 }
 function usage(){
  const rows=data.entries.filter(e=>!filter||e.service===filter);
  const cost=data.role!=='member';
  const head=['时间（北京）','服务与模型',...(isAdmin()?['成员']:[]),'状态','Token','耗时',cost?'实付':'点数'];
  const state=getState(),links=new Map();
  for(const event of state.process_events||[]){
    if(!event.receipt_id)continue;
    const w=state.works.find(x=>x.id===event.work_id);
    if(w)links.set(event.receipt_id,`<button class="small-link" data-desk="trace" data-owner="${esc(w.id)}">回看过程 · ${esc(w.title.slice(0,14))}</button>`);
  }
  const list=rows.slice(0,limit).map(e=>`<tr><td>${dates.format(new Date(e.at))}</td>
   <td>${esc(services[e.service])}<small>${esc(e.model)}</small>${links.get(e.id)||(e.feishu?'<small>飞书 · '+esc(e.feishu.thread)+' · 第 '+esc(e.feishu.round)+' 轮</small>':'')}</td>
   ${isAdmin()?`<td>${esc(e.member)}</td>`:''}
   <td>${status(names[e.status]||'待核对',e.status==='ok')}</td><td>${count(e.tokens)}</td><td>${ms(e.elapsedMs)}</td>
   <td>${!cost?count(e.points):['reserved','cancelled'].includes(e.status)?'—':action('bill-'+esc(e.id),e.costFen==null?'登记费用':currency(e.costFen))}</td></tr>`).join('');
  return `<section class="surface mc-panel"><div class="between"><h2>用量明细 · ${rows.length}</h2><select id="mc-filter" aria-label="按服务筛选"><option value="">全部服务</option>
    ${Object.entries(services).filter(([id])=>id!=='hypit').map(([id,t])=>`<option value="${id}" ${filter===id?'selected':''}>${t}</option>`).join('')}</select></div>
    ${rows.length?table(head,list):'<div class="mc-empty"><h3>这个月还没有匹配的记录</h3><p>运行调研、盲评或生成首帧后，可以在这里核对。</p><button class="btn" data-route="tasks">打开作品任务</button></div>'}
    ${rows.length>limit?action('more','查看更多','btn small'):''}
    <p class="mc-note">${cost?'实付按服务商账单登记，未登记的费用不计为零。':'点数包含进行中任务的预留。'}${isGuest()?'仅记录本功能上线后在当前浏览器收到的调用回执。':''}</p></section>`;
 }
 function members(){
  return `<section class="surface mc-panel"><div class="between"><h2>团队成员</h2><small>按北京时间每月重新计算</small></div>
  ${data.members.length?table(['成员','月度点数','已用及预留','剩余','操作'],data.members.map((m,i)=>`<tr><td>${esc(m.id)}</td><td>${count(m.limit)}</td><td>${m.used}</td><td>${m.limit==null?'—':m.limit-m.used}</td><td>${action('member-'+i,'调整额度')}</td></tr>`).join('')):'<div class="mc-empty">暂未绑定成员。请在服务端配置受邀成员或飞书身份。</div>'}</section>`;
 }
 function draw(){
   const admin=isAdmin(),guest=isGuest();
   if(!admin&&tab==='members')tab='service';
   const tabs={service:'API 接入',usage:'用量明细',...(admin&&{members:'成员额度'})};
   root.innerHTML=`<div class="page-title"><div><h1>模型与用量</h1><p>${roles[data.role]}${data.member&&data.role==='member'?' · '+esc(data.member):''}</p></div>
    <div class="actions"><input aria-label="账单月份" id="mc-month" type="month" max="${data.thisMonth}" value="${month}">
    ${guest?action('login','团队接入','btn'):action('exit','退出团队','btn')}
    ${guest||admin?action('budget',guest?'设置调用上限':'设置月度预算','btn primary'):''}</div></div>
    <div class="mc-stats surface">${stats()}</div>
    <div class="tabs">${Object.entries(tabs).map(([k,t])=>`<button data-center="tab-${k}" aria-pressed="${tab===k}">${t}</button>`).join('')}</div>
    ${tab==='service'?serviceView():tab==='usage'?usage():members()}`;
 }
 async function fetchData(change,credential){
   const ver=++seq;
   const next=await account(month,change,credential);
   if(ver!==seq||!root.isConnected)return;
   if(next.role==='guest'){
     next.entries=listEntries(month);
     next.summary=usageSummary(next.entries,{month});
   }else next.entries.sort((a,b)=>b.at.localeCompare(a.at));
   data=next;
   draw();
 }
 function failed(e){
   root.innerHTML=`<h1>模型与用量</h1><div class="surface mc-empty"><p role="alert">${esc(e.message)}</p>${action('refresh','重新加载','btn')} ${signedIn()?action('exit','退出团队','btn'):''}</div>`;
 }
 function show(title,fields,save,submit='保存'){
   modal(title,`<form id="mc-form">${fields}<p class="attention" role="alert"></p><div class="form-foot"><button class="btn" type="button" data-close>取消</button><button class="btn primary" type="submit">${submit}</button></div></form>`);
   const form=document.querySelector('#mc-form');
   form.onsubmit=async e=>{
     e.preventDefault();
     const b=form.querySelector('[type=submit]');b.disabled=true;
     try{await save(new FormData(form));if(form.isConnected)form.closest('dialog').close();toast(submit==='连接'?'已连接工作区':'已保存')}
     catch(error){b.disabled=false;form.querySelector('[role=alert]').textContent=error.message}
   };
 }
 async function handle(key){
   if(key==='exit'){disconnect();data=null;root.replaceChildren();tab='service';month=currentMonth();return fetchData()}
   if(key==='refresh')return fetchData();
   const [kind,id]=key.split('-');
   if(kind==='tab'||kind==='list'){tab=kind==='list'?'usage':id;filter=kind==='list'?id:'';limit=30;draw();return}
   if(key==='more'){limit+=30;draw();return}
   if(key==='login'){
     if(!data.team)return modal('团队接入',`<p>本站尚未连接团队账本。当前用量仅保存在此浏览器，无法跨设备分配额度。</p><p class="hint">管理员需在部署端配置共享存储、管理凭据与成员身份。请勿在网页填写模型密钥。</p><div class="form-foot"><button class="btn" data-route="settings" data-section="feishu">查看飞书连接</button><button class="btn primary" data-close>知道了</button></div>`);
     return show('连接工作区','<label class="field">工作区访问凭据<input type="password" name="code" autocomplete="off" minlength="24" maxlength="256" required></label><p class="hint">连接只在当前页面有效，作品仍会保存在此浏览器。请使用个人设备，勿输入模型 API 密钥。</p>',f=>fetchData(null,String(f.get('code')).trim()),'连接');
   }
   if(isAdmin()&&!newest()&&kind!=='bill')return toast('请回到本月调整团队设置。');
   const guest=isGuest(),opts=settings();
   const local=async patch=>{setSettings({...opts,...patch});await fetchData()};
   const amount=f=>f.get('amount')===''?null:Number(f.get('amount'));
   const fen=n=>n==null?null:Math.round(n*100);
   if(kind==='budget')return show(guest?'每月调用上限':'平台月度预算',
      numInput(guest?'每月最多调用次数':'预算上限（元）',guest?opts.limit:data.budgetFen==null?null:data.budgetFen/100,guest?'1':'.01',true)+
      `<p class="hint">${guest?'仅限制此浏览器的文字、盲评和生图请求。次数按收到的回执统计，清除浏览器数据会重置。':'先为每个服务设置预留金额。预留不足时不再提交，实际扣费以服务商账单为准。'}</p>`,
      f=>guest?local({limit:amount(f)}):fetchData({kind:'budget',budgetFen:fen(amount(f))}));
   if(kind==='service'){
     const rule=data.rules?.[id];
     const enabled=(guest?opts[id]:rule.enabled)!==false;
     const fields=`<label class="field">${guest?'本浏览器调用':'团队服务'}<select name="enabled"><option value="on">启用</option><option value="off" ${enabled?'':'selected'}>暂停</option></select></label>`+
       (guest?'<p class="hint">只影响此浏览器，不改变平台账号或其他人的权限。</p>':numInput('单次预留（元）',rule.holdFen==null?null:rule.holdFen/100,'.01',true)+
       `<label class="field">每次占用点数<input name="points" type="number" min="0" max="100000" step="1" value="${rule.points}" required></label><p class="hint">有月度预算时，单次预留必须大于零。凭据在服务端管理。</p>`);
     return show('管理'+services[id],fields,f=>{
       const enabled=f.get('enabled')==='on';
       return guest?local({[id]:enabled}):fetchData({kind:'service',service:id,enabled,points:Number(f.get('points')),holdFen:fen(amount(f))});
     });
   }
   if(kind==='member'){
     const m=data.members[+id];
     return show('调整成员额度',numInput(esc(m.id)+' 每月可用点数',m.limit),f=>fetchData({kind:'member',member:m.id,limit:amount(f)}));
   }
   if(kind==='bill'){
     const e=data.entries.find(x=>x.id===key.slice(5));
     return show('登记实付金额',`<p>${esc(services[e.service])} · ${esc(e.model)}</p><p class="hint">${dates.format(new Date(e.at))}　按账单填写，未查到请留待核对。</p>`+
       numInput('实际支付（元）',e.costFen==null?null:e.costFen/100,'.01'),async f=>{
       const costFen=fen(amount(f));
       if(guest){saveEntry({...e,costFen});await fetchData()}
       else await fetchData({kind:'bill',costFen,previous:e.costFen,id:e.id});
     });
   }
 }
 root.addEventListener('click',e=>{
   const button=e.target.closest('[data-center]');
   if(button)handle(button.dataset.center).catch(failed);
 });
 root.addEventListener('change',e=>{
   if(e.target.id==='mc-filter'){filter=e.target.value;limit=30;draw()}
   if(e.target.id==='mc-month'&&e.target.value&&e.target.validity.valid){month=e.target.value;fetchData().catch(failed)}
 });
 return node=>{
   if(!node){seq++;return}
   node.append(root);
   if(!data)root.innerHTML='<h1>模型与用量</h1><p role="status">正在读取服务状态…</p>';
   fetchData().catch(failed);
 };
}
