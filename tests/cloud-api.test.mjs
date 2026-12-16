import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {browserSessions} from '../cloud/sessions.mjs';
import {cloudApi} from '../api/agent.js';
import {asPersonal} from '../cloud/socket.mjs';

test('浏览器须经私聊配对，一次性登录码绑定申请的浏览器，退出立即失效',()=>{
 const db=new DatabaseSync(':memory:');
 let now=0;
 const auth=browserSessions({exec:(q,...v)=>db.prepare(q).all(...v)},()=>now);
 const first=auth.create(),other=auth.create();
 assert.equal(auth.allowed(first.id),false);
 assert.equal(auth.accept(first.code),true);
 assert.equal(auth.accept(first.code),false);
 assert.equal(auth.allowed(other.id),false);
 assert.equal(auth.allowed(first.id),true);
 now+=301000;
 assert.equal(auth.accept(other.code),false);
 auth.logout(first.id);assert.equal(auth.allowed(first.id),false);
 const last=auth.create();auth.accept(last.code);now+=8*86400000;
 assert.equal(auth.allowed(last.id),false);
 db.close();
});
test('公开版的会话票据只能经安全 Cookie 返回，不放在 JSON 或作品链接里',async()=>{
 const api=cloudApi(async()=>Response.json({id:'a'.repeat(64),code:'AB1234CDEF12',expires:120}));
 const headers={'x-shixu':'1',origin:'https://shixu-demo-live.vercel.app'};
 const out={setHeader(k,v){this[k]=v},status(s){this.code=s;return this},json(v){this.value=v}};
 await api({query:{op:'pair'},method:'POST',headers},out);
 assert.equal(out.code,200);
 assert.match(out['Set-Cookie'],/Secure; SameSite=Lax; HttpOnly/);
 assert.equal(out.value.id,undefined);
 await api({query:{op:'products'},method:'GET',headers},out);
 assert.equal(out.code,401);
 await api({query:{op:'products'},method:'POST',headers:{...headers,origin:'https://thirdparty.example'}},out);
 assert.equal(out.code,403);
});
test('只接受本人在指定机器人中的私聊，群聊、其他账号和其他应用不进入工作台',()=>{
 const m={schema:'2.0',header:{event_type:'im.message.receive_v1',app_id:'cli_test'},event:{
    sender:{sender_id:{open_id:'ou_test'},sender_type:'user'},
    message:{message_id:'om_test',chat_type:'p2p',message_type:'text',content:'{"text":"新品：测试"}'}
 }};
 const config={appId:'cli_test'};
 assert.equal(asPersonal(m,config,'ou_test').content,'新品：测试');
 assert.equal(asPersonal(m,config,'ou_other'),undefined);
 assert.equal(asPersonal(m,{appId:'cli_2'},'ou_test'),undefined);
 m.event.message.chat_type='group';
 assert.equal(asPersonal(m,config,'ou_test'),undefined);
});
