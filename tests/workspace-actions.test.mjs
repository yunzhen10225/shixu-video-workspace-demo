import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceAction,pageActions,workspaceButton} from '../public/workspace-actions.js';
import {readFileSync} from 'node:fs';

test('拾序 Agent 可以从工作台导航和页内入口打开，飞书连接归设置',()=>{
 const source=p=>readFileSync(new URL('../public/'+p,import.meta.url),'utf8');
 const main=source('app.js');
 assert.match(main,/\['assistant','拾序 Agent','chat'\]/);
 assert.match(main,/data-ask-agent/);
 assert.match(main,/feishu:'飞书连接'/);
 assert.doesNotMatch(source('assistant.js'),/fa-connect|feishu\/events/);
 for(const p of ['assistant.js','app.js','model-center.js','integrations.js']){
   assert.doesNotMatch(source(p),/飞书助手/,'请区分全局拾序 Agent 和设置里的飞书连接');
 }
});

test('常用操作只打开现有页面或表单，不能提交或扣费',()=>{
 for(const [text,key] of [['查看用量','models'],['帮我打开飞书连接','feishu'],['导入素材','asset'],['新建一个产品','product'],
   ['帮我记录发布数据','snapshot'],['脚本盲评','score'],['打开复刻工具','studio'],['方法库在哪里？','methods']]){
   assert.equal(workspaceAction(text),key);
 }
 for(const text of ['不要打开飞书','导入素材后帮我写脚本','删除所有作品','帮我发给飞书','自动支付','为什么这条视频没有出单？']){
   assert.equal(workspaceAction(text),null);
 }
 for(const key of new Set(Object.values(pageActions).flat())){
   const btn=workspaceButton(key);
   assert.match(btn,/type="button"/);
   assert.doesNotMatch(btn,/data-(run|advance|delete|cancel|gen-frame)|submit/);
 }
});
