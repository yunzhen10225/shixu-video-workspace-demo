import {active,experiments,pairText} from './flow.js';
import {demo} from './attribution.js';
import {followups} from './followup-data.js';

export const focusNames={sales:'核对成交',traffic:'核对流量',timing:'核对采集时间',opening:'对照开头'};
export const dueLabels={due:'待补数据',check:'待核对',ready:'待复盘',waiting:'观察中',reviewed:'已复盘'};
const fmt=n=>n==null?'未知':Number(n).toLocaleString('zh-CN');
export const rate=(n,d)=>n!=null&&d>0?(100*n/d).toFixed(2)+'%':'未知';
export const stamp=t=>t&&Number.isFinite(new Date(t).getTime())?new Date(t).toLocaleString('zh-CN',{hour12:false}):'时间未知';
export const pending=rows=>rows.filter(r=>['due','check','ready'].includes(r.status));
const order=['due','check','ready','waiting','reviewed'];
export function scan(state,now=Date.now()){
  return followups(state,now).sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||(a.dueAt||0)-(b.dueAt||0));
}
export function scripts(state){
  return state.works.flatMap(work=>{
    const script=active(state,work,'script');
    return script?[{work,script}]:[];
  });
}
const norm=x=>String(x||'').toLowerCase().replace(/[\s，。？、：！“”【】·|｜]/g,'');
// A direct request to inspect a field on the selected video outranks earlier model suggestions.
export function requestedFocus(text){
  const parts=String(text||'').split(/[。！？?!，,；;\n]/).reverse();
  for(const part of parts){
    if(!/查|核对|看|多少|几次|怎么|多久|是否|何时|什么时候|能确定|对照|比一比|来自|占比|哪|呢|吗/.test(part))continue;
    if(/推荐|投放|流量|渠道|广告|来源/.test(part))return 'traffic';
    if(/开头|首句|对照|版本|开场/.test(part))return 'opening';
    if(/时间|小时|到期|何时|多久|什么时候/.test(part))return 'timing';
    if(/点击|出单|订单|成交|播放|转化/.test(part))return 'sales';
  }
  return null;
}
export function resolveAsk(state,query,context={},rows=scan(state)){
  const q=norm(query);
  if((context.mode!=='example'||/全部演示|所有演示|换一/.test(q))&&/演示|示例|模拟/.test(q)&&!/不要|不用|别用/.test(q))return {mode:'examples'};
  if(/到期|待办|需要复盘|哪些.*复盘|今天.*任务|该复盘|待复盘|待处理|提醒|所有.*视频/.test(q))return {mode:'queue'};
  const picks=[...rows,...scripts(state).filter(({work,script})=>!rows.some(r=>r.workId===work.id&&r.resultId===script.id))
    .map(({work,script})=>({workId:work.id,resultId:script.id}))];
  const byId=picks.filter(row=>row.videoId&&norm(row.videoId).length>=3&&q.includes(norm(row.videoId)));
  const titleOf=row=>state.works.find(x=>x.id===row.workId)?.title||'';
  const exact=byId.length?byId:picks.filter(row=>norm(titleOf(row)).length>=2&&q.includes(norm(titleOf(row))));
  const terms=q.split(/最近|一下|为什么|怎么|之前|我想|帮我|今天|现在|哪条|哪款|哪一个|哪一条|这条|那些|这个|视频|脚本|数据|复盘|核对|记录|有多少|查看|上传|播放|点击|订单|开头|首句|成交|对比|投放|账号|流量|效果|发布|商品|占比|最多|最少|最低|最高|不出单|没出单|广告|推荐|[的查问帮请看下了吗呢]/).filter(t=>t.length>=2);
  const selected=exact.length?exact:picks.filter(row=>{
    const w=state.works.find(x=>x.id===row.workId);
    const script=state.results.find(r=>r.id===row.resultId);
    const source=norm([w?.title,w?.brief,script?.report,row.account].filter(Boolean).join('｜'));
    return terms.some(t=>source.includes(t));
  });
  const direct=requestedFocus(query);
  if(direct&&!exact.length&&['one','example'].includes(context.mode)&&!/(?:其他作品|所有|全部|换一|换个|换成|真实作品)/.test(q)&&(!selected.length||/这条|这版|它的|刚才/.test(q)))return {...context,focus:direct};
  const focus=direct||(/首句|开头|对照|比一比|版本/.test(q)?'opening':/广告|推荐|投放|流量|渠道/.test(q)?'traffic':/多久|何时|时间|几小时|什么时候/.test(q)?'timing':'sales');
  const pointer=/^(?:那|它|这|刚才|接着|继续|怎么|哪|为什么|看|查|帮我|再|下一|有什么|还有|能不能|补|记录|我想|给我|首句|开头|对照|流量|订单|商品|点击|成交|播放|广告|推荐|发布|数据)/.test(q);
  if(selected.length===1)return {mode:'one',...selected[0],focus};
  if(!exact.length&&context.mode==='examples'&&/哪|订单|成交|点击|商品|播放|比较/.test(q)){
    const demos=state.snapshots.filter(s=>demo(s)&&/^snap-demo-0[1-4]$/.test(s.id));
    const val=s=>/订单|成交/.test(q)?s.orders:/播放量|播放最多/.test(q)?s.views:s.views>0&&s.product_clicks!=null?s.product_clicks/s.views:null;
    const first=demos.filter(s=>val(s)!=null).sort((a,b)=>(/低|少|差/.test(q)?1:-1)*(val(a)-val(b)))[0];
    if(first)return {mode:'example',snapshotId:first.id,focus};
  }
  if(!selected.length&&pointer&&!/(?:帮我|看看|查查).{2,18}的/.test(q)&&['one','example'].includes(context.mode)&&!/(全部|所有|其他作品|真实|换个|换一)/.test(q)){
    return {...context,focus};
  }
  return {mode:'choose',choices:selected.length?selected:picks,matched:selected.length};
}

export function evidence(state,choice,rows=scan(state)){
  if(choice.mode==='example'){
    const snap=state.snapshots.find(s=>s.id===choice.snapshotId&&demo(s));
    return snap?{snap,example:true}:null;
  }
  const work=state.works.find(w=>w.id===choice.workId);
  const script=work&&state.results.find(r=>r.id===choice.resultId&&r.workId===work.id&&r.module==='script'&&!r.failed);
  if(!script)return null;
  const own=rows.filter(r=>r.workId===work.id&&r.resultId===script.id);
  const row=choice.videoId?own.find(r=>r.videoId===choice.videoId):own.length===1?own[0]:null;
  if(!row&&(choice.videoId||own.length>1))return null;
  const snap=row&&state.snapshots.find(x=>x.id===row.snapshotId&&!demo(x)&&x.result_id===script.id&&x.work_id===work.id&&x.video_id===row.videoId);
  if(row&&!snap)return null;
  return {snap,work,script,row,current:active(state,work,'script')?.id===script.id};
}

export function runFocus(state,item,focus){
  const {row,work,script,snap:s,example}=item;
  if(!s)return '这版还没有关联发布记录。请先核对实际发布的版本，再补数据。';
  if(focus==='timing')return '发布于 '+stamp(s.published_at)+'，采集于 '+stamp(s.captured_at)+'。'+(row?.dueAt?'满 72 小时的时间为 '+stamp(row.dueAt)+'。':'');
  if(focus==='traffic')return ['广告花费 '+fmt(s.ad_cost),'推荐流量占比未记录。不能从播放量反推推荐量。请补同一时段的推荐播放次数或后台来源占比。'].join(' · ');
  if(focus==='opening'){
    const group=work&&experiments(state,work,'opening-tests')[0];
    if(!group)return '没有与这版关联的首句实验。需要保留相同画面和正文，单独更换首句再对照。';
    const lines=Object.entries(group.comparisons).flatMap(([key,pair])=>{
      const a=group.variants.A,b=group.variants[key];
      if(![a,b].some(v=>v.result_id===script.id))return [];
      if(pair.status==='matched_window'&&!pair.snapshot_ids.some(id=>state.snapshots.some(x=>x.id===id&&x.result_id===script.id&&x.video_id===s.video_id)))return [];
      return [a.version_code+' 对 '+b.version_code+' · '+pairText(pair)];
    });
    return lines.length?lines.join('\n')+'\n即使表现不同，也不能确定是开头造成的。':'当前对照没有选中这条视频，请在过程记录里核对。';
  }
  if(s.orders==null)return '订单还没记录，不能把它当成 0。先补齐同一视频、同一时段的成交数据。';
  if(s.product_clicks==null)return '商品点击数未知，暂时无法区分是没点商品，还是点了没买。';
  if(!s.views)return '没有可用的播放分母，请核对播放量与采集时段。';
  if(s.orders>0&&!s.product_clicks)return '记录里有成交但商品点击为 0，请先核对渠道、订单归属和统计周期。';
  if(!s.product_clicks)return '记录中商品点击为 0。先核实商品链接是否展示、点击统计是否完整，再考虑改视频。';
  const ratio='每百次播放有 '+(100*s.product_clicks/s.views).toFixed(2)+' 次商品点击。';
  return ratio+(s.orders===0?'有点击，记录到的订单为 0。先查订单归属、价格、运费和库存。':'这条记录有 '+fmt(s.orders)+' 单。还需核对成交口径和投放情况，不能单凭这条数据判断原因。');
}

// Keep the model input small and inspectable. Never include handles, video IDs, drafts or other works.
export function agentInput(item,question,focus){
  const s=item.snap;
  const data={
    记录:item.example?'模拟数据，仅供练习':('脚本 v'+item.script.revision+' · '+dueLabels[item.row.status]),
    视频发布:s.published_at,采集:s.captured_at,流量来源:s.traffic_source,播放:s.views,
    商品点击:s.product_clicks,订单:s.orders,三秒留存率:s.retention_3s,完播率:s.completion_rate,广告花费:s.ad_cost
  };
  return JSON.stringify({问题:question||focusNames[focus],当前核查:focusNames[focus],数据:data},(_,v)=>v==null?'未知':v,2);
}
