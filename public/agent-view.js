import {requestedFocus,scan,pending,stamp,dueLabels,evidence,runFocus,resolveAsk,rate,focusNames,agentInput} from './agent-tools.js';
import {observe} from './desk.js';
import {demo} from './attribution.js';
import {localMinute} from './metric-input.js';
import {version} from './process-log.js';

const memory='shixu:agent-context';
const saved=()=>{try{return JSON.parse(sessionStorage.getItem(memory))||null}catch{return null}};
const n=v=>v==null?'未知':Number(v).toLocaleString('zh-CN');
const label=s=>s.video_id.replace(/^TT-US-\d+-/,'').replace(/-(Hook[A-C]|Pacing\d+)$/,'');
const pointer=row=>({mode:'one',workId:row.workId,resultId:row.resultId,videoId:row.videoId,focus:'sales'});
const demoAsk='拿演示数据看看，哪条视频值得复查？';

export function createAgent({getState,esc,api,refresh,icon,snapshotForm,describe,root,draw,price}){
  let current=saved(), preview=null, reply=null, error='',running=false,actions=[],list=[];
  root.addEventListener('submit',event=>{
    if(event.target.id!=='ag-answer')return;
    event.preventDefault();
    const answer=event.target.elements.answer.value.trim();
    const item=current&&evidence(getState(),current);
    if(!answer||running||!item?.snap||item.snap.id!==reply?.snapshotId)return;
    const choice={...current,snapshotId:item.snap.id};
    const focus=requestedFocus(answer);
    if(focus){
      show({...choice,focus},answer);
      return;
    }
    const question=['本轮用户补充（未经核实） · '+answer,'上一轮助手追问 · '+reply.question,'最初问题 · '+current.question].join('\n');
    preview={choice,question,answer,preview:agentInput(item,question,choice.focus)};
    error='';draw();
  });
  const button=(name,fn,style='btn small')=>{
    const key=actions.push(fn)-1;
    return `<button type="button" class="${style}" data-agent="${key}" ${running?'disabled':''}>${esc(name)}</button>`;
  };
  const save=()=>{
    try{sessionStorage.setItem(memory,JSON.stringify(current&&{...current,choices:current.choices?.map(pointer)}))}catch{}
  };
  function select(next,question){
    current=next?{...next,question}:null;preview=reply=null;error='';save();
  }
  function ask(question){
    const state=getState();
    select(resolveAsk(state,question,current||{}),question);
  }
  function show(choice,q){
    select(choice,q);draw();
  }
  function choose(choice){
    show(pointer(choice),current?.mode==='choose'?current.question:'检查这条视频的发布记录');
  }
  function reset(){select(null)}
  function afterSave(s){
    if(s?.work_id&&!demo(s))select({mode:'one',workId:s.work_id,resultId:s.result_id,videoId:s.video_id,focus:'sales'},'已保存，检查这条视频');
  }
  function snapshot(item){
    snapshotForm(item.script.id);
    const f=document.querySelector('#snapshot-form');
    if(!item.snap)return;
    const s=item.snap;
    for(const k of ['video_id','platform','account','traffic_source','published_at']){
      if(k==='published_at'&&s[k]&&Number.isFinite(Date.parse(s[k]))){
        const date=new Date(s[k]);
        f.elements[k].step='0.001';
        f.elements[k].value=localMinute(date)+':'+String(date.getSeconds()).padStart(2,'0')+'.'+String(date.getMilliseconds()).padStart(3,'0');
      }else if(s[k])f.elements[k].value=s[k];
    }
  }
  function rowsHtml(state,rows){
    return rows.map(row=>{
      const work=state.works.find(w=>w.id===row.workId);
      const script=state.results.find(r=>r.id===row.resultId);
      const meta=[version(script),row.videoId,row.account,dueLabels[row.status]||'未关联发布数据'].filter(Boolean).join(' · ');
      const key=actions.push(()=>choose(row))-1;
      return `<button type="button" class="ag-row" data-agent="${key}"><span><strong>${esc(work?.title)}</strong><small>${esc(meta)}</small></span>${icon('right')}</button>`;
    }).join('');
  }
  function picker(state,rows){
    const queue=current.mode==='queue';
    const found=queue?rows:current.choices||resolveAsk(state,current.question,{},rows).choices||[];
    const title=queue?(rows.length?'有 '+pending(rows).length+' 条需要处理':'暂时没有已关联的发布记录'):
      (current.matched?'找到多个版本，请确定要看哪一条':'请选作品和版本，我会按发布记录核对');
    list=found;
    return `<section class="fa-card"><h3>${title}</h3>
      ${queue?'<small>只统计当前浏览器里绑定脚本的视频。演示数据不计入。</small>':''}
      ${found.length?`<div class="ag-list">${rowsHtml(state,found)}</div>`:'<p>先选脚本，登记视频 ID 和采集时间，就能跟进复盘。</p>'}
      <div class="actions">${queue?button('选择作品',()=>show({mode:'choose'},'选择作品')):''}
      ${button('用演示数据试试',()=>show({mode:'examples'},demoAsk),'small-link')}</div></section>`;
  }
  function examples(state){
    const rows=state.snapshots.filter(demo).filter(s=>/^snap-demo-0[1-4]$/.test(s.id));
    list=rows.map(s=>({mode:'example',snapshotId:s.id,focus:'sales'}));
    const sorted=rows.filter(s=>s.views>0&&s.product_clicks!=null).sort((a,b)=>a.product_clicks/a.views-b.product_clicks/b.views);
    const low=sorted[0];
    if(!low)return '<p>当前浏览器没有演示记录，请选择作品。</p>';
    const open=s=>show({mode:'example',snapshotId:s.id,focus:'sales'},'帮我查一下「'+label(s)+'」的成交情况');
    return `<section class="fa-card ag-demo"><small>演示数据 · 不计入作品和复盘</small>
      <h3>先复查「${esc(label(low))}」</h3>
      <p>每百次播放带来的商品点击最少，只有 ${(100*low.product_clicks/low.views).toFixed(2)} 次。先核对商品入口和流量来源，暂时不能归因于口播。</p>
      <div class="ag-table"><div><small>点击视频查看</small><small>播放</small><small>商品点击</small><small>点击 / 播放</small><small>订单</small></div>
      ${rows.map(s=>`<div class="${s===low?'ag-low':''}">${button(label(s),()=>open(s),'small-link')}<span>${n(s.views)}</span><span>${n(s.product_clicks)}</span><b>${rate(s.product_clicks,s.views)}</b><span>${n(s.orders)}</span></div>`).join('')}</div>
      <div class="actions">${button('核查这条视频',()=>open(low),'btn primary small')}${button('换成我的作品',()=>show({mode:'choose'},'选择作品'))}</div></section>`;
  }
  function inspect(state,rows){
    const item=evidence(state,current,rows);
    if(!item)return `<section class="fa-card">记录发生了变化，请重新选择作品。${button('重新选择',()=>show({mode:'queue'},'查看复盘提醒'))}</section>`;
    const {work,script,snap:s,row,example}=item;
    const title=example?label(s):work.title+' · '+version(script);
    const code=example?'演示数据 · 不写入正式作品':[row?.platform,row?.account,row?.videoId,dueLabels[row?.status]].filter(Boolean).join(' · ');
    const choice={...current,snapshotId:s?.id};
    const focus=current.focus||'sales';
    const fact=runFocus(state,item,focus);
    const trace=work?`<button type="button" class="small-link" data-desk="trace" data-owner="${esc(work.id)}">过程与归因</button>`:'';
    const selected=s&&reply?.snapshotId===s.id&&reply;
    if(preview&&preview.choice.snapshotId!==s?.id)preview=null;
    const change=k=>show({...choice,focus:k},focusNames[k]+' · '+title);
    const tools=s?Object.keys(focusNames).filter(k=>k!==focus&&!(example&&k==='opening')).map(k=>button(focusNames[k],()=>change(k),'small-link')).join(''):'';
    const ai=()=>{
      preview={choice,question:current.question,preview:agentInput(item,current.question,focus)};
      error='';draw();
    };
    if(preview)return `<section class="fa-card"><div class="between"><h3>${example?'演示数据 · ':''}让模型选择下一项核查</h3></div>
      <small>这次只发送下方内容，按文字分析计量。${price()==null?'':'预计占用 '+price()+' 点。'}</small>
      <pre class="ag-preview">${esc(preview.preview)}</pre>
      <div class="actions">${button(running?'正在分析…':'确认并分析',run,'btn primary small')}${button('返回',()=>{preview=null;draw()})}</div></section>`;
    const previous=work&&(state.process_events||[]).slice().reverse().find(e=>e.work_id===work.id&&e.kind==='observation'&&e.result_id===script.id&&e.snapshot_id===s?.id);
    const allowable=row?.status!=='check';
    return `<section class="fa-card">
      <div class="between"><h3>${esc(title)}</h3>${trace}</div><small>${esc(code)}</small>
      ${s?`<div class="ag-values">${[['播放',n(s.views)],['商品点击',n(s.product_clicks)],['点击 / 播放',rate(s.product_clicks,s.views)],['订单',n(s.orders)]].map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>
        <small>${esc([s.traffic_source||'来源未知',stamp(s.captured_at)+' 采集',row?.reason].filter(Boolean).join(' · '))}</small>`:''}
      <p>${esc(allowable?fact:'先核实发布记录，暂不推断原因。')}</p>
      ${previous?`<p>已记下下一步 · ${esc(previous.next)}</p>`:''}
      ${selected?`<div class="ag-response"><small>${esc(selected.model)} 选择了「${focusNames[selected.tool]}」</small>${selected.fact!==fact?`<p>${esc(selected.fact)}</p>`:''}
      ${selected.answer?`<small>你的补充 · ${esc(selected.answer)}</small>`:''}
      <strong>${esc(selected.question)}</strong><p>建议先试一次 · ${esc(selected.test)}</p>
      <form id="ag-answer"><input name="answer" maxlength="500" aria-label="回答助手" placeholder="回答这个问题，继续分析" required><button type="submit" class="btn small">继续核查</button></form></div>`:''}
      ${error?`<p role="alert">${esc(error)}</p>`:''}
      <div class="actions">
      ${s&&allowable&&!selected?button('让 AI 接着查',ai,'btn small primary'):''}
      ${!example?button(s?'补一条数据':'记录发布数据',()=>snapshot(item),s&&allowable?'btn small':'btn small primary'):''}
      ${item.current&&s&&allowable?button('记下下一步',()=>note(item,selected)):''}
      ${row?.status==='ready'?`<button type="button" class="btn small" data-diagnose="${esc(s.id)}">建立复盘任务</button>`:''}
      ${work?`<button class="small-link" data-work="${esc(work.id)}">打开作品</button>`:''}
      </div><div class="actions">${tools}${example?button('看全部演示',()=>show({mode:'examples'},demoAsk),'small-link'):''}</div></section>`;
  }
  function note(item,selected){
    observe(item.work);
    const form=document.querySelector('#dialog [data-edit="observe"]');
    if(form){
      const s=item.snap;
      form.elements.snapshot_id.value=s.id;
      form.elements.source.value='视频 '+s.video_id+' · '+stamp(s.captured_at);
      form.elements.fact.value='播放 '+n(s.views)+'，商品点击 '+n(s.product_clicks)+'，订单 '+n(s.orders);
      if(selected){
        form.elements.hypothesis.value=selected.question;
        form.elements.next.value=selected.test;
      }
    }
  }
  async function run(){
    if(!preview||running)return;
    running=true;draw();
    try{const result=await api('/agent-check','POST',preview);reply={...result,answer:preview.answer}}
    catch(e){error=e.message}
    finally{running=false;preview=null;draw();await refresh()}
  }
  function render(){
    const state=getState(),rows=scan(state),todo=pending(rows);
    actions=[];list=[];
    root.querySelector('#fa-follow').innerHTML=`<div class="between"><h2>复盘提醒</h2>${button('全部查看',()=>show({mode:'queue'},'查看复盘提醒'),'small-link')}</div>
      ${rows.length?rowsHtml(state,(todo.length?todo:rows.filter(r=>r.status==='waiting')).slice(0,2))||'<p>已关联的视频均有复盘记录。</p>':'<p>暂无关联视频。登记发布数据后，打开工作台就能看到到期提醒。</p>'}`;
    if(current?.mode==='progress'){
      const work=state.works.find(w=>w.id===current.workId);
      if(!work)return '<section class="fa-card">请重新选择作品。</section>';
      const step=describe(work);
      const editing=step.group==='draft'||step.group==='todo';
      const next=step.title==='草稿'?'先确认任务要求和素材，再从作品里运行本轮。':step.title==='待确认'?'先在作品里处理待确认事项。':'下一步可以在作品里'+step.action+'。';
      return `<section class="fa-card"><h3>${esc(work.title)}</h3><small>${esc(step.stage)} · ${esc(step.title)}</small>
        <p>${esc(next)}${work.module==='script'?'当前没有可核对发布数据的脚本版本。':''}</p><div class="actions">
        ${editing?`<button type="button" class="btn small primary" data-action="edit" data-id="${esc(work.id)}">修改要求</button>`:''}
        <button type="button" class="btn small" data-work="${esc(work.id)}">打开作品</button></div></section>`;
    }
    if(!current)return `<div class="fa-welcome"><i>${icon('chat')}</i><h2>今天想做什么？</h2>
      <p>发来一个新品，我会先调研买家需求，再写分镜脚本。</p>
      <div class="actions"><button type="button" class="btn primary" id="pf-sample">试试新品调研</button>${button('用演示数据试试',()=>show({mode:'examples'},demoAsk),'btn')}${button('查我的作品',()=>show({mode:'choose'},'选择作品'),'btn')}</div></div>`;
    const card=current.mode==='examples'?examples(state):['queue','choose'].includes(current.mode)?picker(state,rows):inspect(state,rows);
    return `<div class="fa-ask">${esc(current.question)}</div>${card}`;
  }
  function question(text){
    if(current?.mode==='progress'&&/这条|这个|这版|下一步|进度|卡在哪|怎么做|进展|到哪|为什么不出单/.test(text)&&!/其他|演示|示例|全部|到期/.test(text)){
      select({mode:'progress',workId:current.workId},text);return;
    }
    const which=text.trim().match(/^(?:选|看|第)?([1-9一二三四五六七八九])(?:条|个|号)?[。？]?$/)?.[1];
    const i=Number(which)||' 一二三四五六七八九'.indexOf(which);
    if(which&&list[i-1]){
      if(list[i-1].mode==='example')select(list[i-1],'核对第 '+i+' 条演示数据');
      else select(pointer(list[i-1]),current?.question||'核对视频');
    }else ask(text);
  }
  return {render,question,reset,afterSave,active:()=>!!current,busy:()=>running,
    execute:idx=>actions[idx]?.(),showQueue:()=>select({mode:'queue'},'哪些视频到复盘时间了？'),
    confirming:()=>!!preview,
    showWork:id=>{
      const rows=scan(getState()).filter(r=>r.workId===id);
      const script=getState().results.find(r=>r.workId===id&&r.module==='script'&&!r.stale&&!r.failed);
      if(!script&&!rows.length){select({mode:'progress',workId:id},'查看当前作品');return}
      if(script&&!rows.some(r=>r.resultId===script.id))rows.push({workId:id,resultId:script.id});
      select(rows.length===1?pointer(rows[0]):{mode:'choose',choices:rows,matched:rows.length},'核查这件作品的发布记录');
    },
    showExamples:()=>select({mode:'examples'},demoAsk)};
}
