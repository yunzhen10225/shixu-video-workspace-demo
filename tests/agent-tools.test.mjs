import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot} from '../public/flow.js';
import {parseMetrics} from '../public/metric-input.js';
import {intent} from '../public/brief.js';
import {requestedFocus,resolveAsk,scan,evidence,runFocus,agentInput,rate} from '../public/agent-tools.js';

const sample=()=>({
  works:[{id:'w',title:'登山杖选购',platform:'TikTok'},{id:'z',title:'旅行版'}],
  results:[{workId:'w',id:'sc',module:'script',revision:4},{workId:'z',id:'two',module:'script',report:'演示登山杖，内部草稿'}],
  snapshots:[{id:'snap-demo-01',demo:true,views:1900,product_clicks:20,orders:3,video_id:'example'},
    {work_id:'w',id:'ss',result_id:'sc',video_id:'abc789',account:'@private',traffic_source:'自然推荐',
     published_at:'2025-10-06T09:00Z',captured_at:'2025-10-09T09:00Z',views:1000,product_clicks:20,orders:null}]
});
test('查作品不会默认变成写脚本，明确的创作要求仍走任务卡',()=>{
  assert.equal(intent('帮我看看登山杖最近的视频为什么不出单'),'lookup');
  assert.equal(intent('登山杖的脚本该查哪些数据？'),'lookup');
  assert.equal(intent('给登山杖写一条 15 秒的脚本'),'script');
  assert.equal(intent('拆解这个开头'),'breakdown');
  assert.equal(intent('英国宠物产品调研'),'needs');
  assert.equal(intent('复盘 这条视频播放 1000 次，3 单'),'review');
});
test('按标题和稿件找产品，多条需手选，精确视频 ID 可追问',()=>{
  const state=sample();
  assert.equal(resolveAsk(state,'哪些视频已经到期？').mode,'queue');
  const product=resolveAsk(state,'帮我看看登山杖为什么不出单');
  assert.equal(product.choices.length,2);
  const pick=resolveAsk(state,'查 abc789 的成交');
  assert.equal(pick.snapshotId,'ss');
  const again=resolveAsk(state,'那它的广告呢',pick);
  assert.equal(again.focus,'traffic');
  assert.equal(again.videoId,'abc789');
  assert.match(runFocus(state,evidence(state,again),again.focus),/广告花费 未知/);
  assert.equal(resolveAsk(state,'帮我看看收纳包的表现',again).mode,'choose');
  assert.equal(evidence(state,{...pick,videoId:'unknown'}),null);
});
test('演示不进入待办，回查模拟数据不跳到正式作品',()=>{
  const state=sample();
  const choice=resolveAsk(state,'哪条商品点击占比最低',resolveAsk(state,'用演示数据试试'));
  assert.equal(evidence(state,choice).example,true);
  assert.equal(scan(state).length,1);
  assert.equal(evidence(state,{mode:'example',snapshotId:'ss'}),null);
});
test('仅传选中快照的指标，订单未知与 0 分开，不能从播放推推荐',()=>{
  const state=sample();
  const item=evidence(state,resolveAsk(state,'查 abc789'));
  const prompt=agentInput(item,'想知道下一步怎么做','sales');
  assert.doesNotMatch(prompt,/abc789|@private|内部草稿|example/);
  assert.match(prompt,/未知/);
  assert.match(runFocus(state,item,'sales'),/订单还没记录/);
  item.snap.orders=0;
  assert.match(runFocus(state,item,'sales'),/订单为 0/);
  assert.match(runFocus(state,item,'traffic'),/不能从播放/);
  assert.equal(rate(null,200),'未知');assert.equal(rate(15,0),'未知');assert.equal(rate(0,200),'0.00%');
});

test('旧稿能补齐发布平台，新导入数据不能悄悄改写脚本平台',()=>{
  const state=sample(), raw={video_id:'v111',platform:'Instagram',captured_at:'2025-10-12T11:22Z'};
  const fields=parseMetrics(raw);
  assert.equal(snapshot(state,{...fields,result_id:'two'}).platform,'Instagram');
  assert.throws(()=>snapshot(state,{...fields,result_id:'sc'}),/平台与脚本/);
  assert.throws(()=>parseMetrics({...raw,platform:123}),/发布平台/);
});

test('追问明确指定来源时留在同一条视频，即使前一句在讨论成交目标',()=>{
 const state=sample();
 const question='这条演示视频没有设定成交目标。先帮我核对流量来源，能确定有多少播放来自推荐吗？';
 const demo={mode:'example',snapshotId:'snap-demo-01',focus:'sales'};
 const choice=resolveAsk(state,question,demo);
 assert.deepEqual(choice,{...demo,focus:'traffic'});
 assert.match(runFocus(state,evidence(state,choice),choice.focus),/推荐流量占比未记录/);
 assert.equal(requestedFocus(question),'traffic');
 assert.equal(requestedFocus('期间没有开启广告'),null);
 assert.equal(requestedFocus('先别查推荐，什么时候到期？'),'timing');
 assert.equal(requestedFocus('看看开头有没有可比版本'),'opening');
 assert.equal(requestedFocus('成交几次？'),'sales');
});
