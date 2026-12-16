import {cloudRequest} from './product-agent.js';
import {account,currentMonth} from './model-access.js';

export async function mountFeishu(node,esc,toast){
 if(!node)return;
 const callback='https://shixu-demo-live.vercel.app/api/feishu/events';
 node.innerHTML=`<section class="surface"><h2>飞书私聊</h2><div id="fa-connect" role="status">正在检查云端连接…</div>
 <p class="hint">私聊发送「新品：产品名」并确认。调研和脚本保存在云端作品里，关机后也会继续执行。</p>
 <div class="actions"><button class="btn" data-ux="example">查看审批示例</button></div></section>
 <details class="surface"><summary>企业接入</summary><p>管理员在飞书开放平台配置私聊消息和交互卡片回调，再绑定员工和用量额度。个人试用无需改动企业回调。</p>
 <a href="https://open.feishu.cn/app" target="_blank" rel="noopener noreferrer" class="small-link">打开飞书开放平台 ↗</a>
 <p>企业回调地址</p><code>${callback}</code>
 <button type="button" class="small-link" id="fa-copy">复制回调地址</button></details>`;
 node.querySelector('#fa-copy').onclick=async()=>{try{await navigator.clipboard.writeText(callback);toast('已复制回调地址')}catch{toast('请选中回调地址复制')}};
 const box=node.querySelector('#fa-connect');
 try{
   const [{feishu},cloud]=await Promise.all([account(currentMonth()),cloudRequest('session')]);
   box.innerHTML=`<p>${cloud.ready?'个人机器人已连接云端':'个人机器人正在连接'}</p>
     ${feishu.url?`<a class="btn primary" href="${esc(feishu.url)}" target="_blank" rel="noopener noreferrer">打开拾序机器人 ↗</a>`:''}`;
 }catch{box.textContent='暂时无法核对云端连接。'}
}
