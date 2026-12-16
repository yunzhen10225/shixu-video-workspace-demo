import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setImmediate as tick} from 'node:timers/promises';
import {createPersonalClient} from '../companion/feishu-client.mjs';

const key='card.action.trigger';
const card={header:{title:{tag:'plain_text',content:'私人问题'}}};
const msg={owner:'ou_test',uuid:'unique-card',card};
function fixture() {
  const calls=[];
  const client=createPersonalClient({exe:'fake-client',spawn(exe,args,options) {
    const child=Object.assign(new EventEmitter(),{
      stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),
      args,exe,options,exitCode:null,killed:false,input:'',
      finish(code=0) { this.exitCode=code; this.stdout.end(); this.stderr.end(); this.emit('close',code); },
      reply(data) { this.stdout.write(JSON.stringify({ok:true,data})); this.finish(); },
      kill() { this.killed=true; this.finish(1); }
    });
    child.stdin.setEncoding('utf8').on('data',s=>{child.input+=s});
    calls.push(child);
    return child;
  }});
  return {client,calls};
}

test('飞书身份原样返回，未授权的预检保留阻断原因，不得订阅其他事件',async () => {
  const {client,calls}=fixture();
  const state={identities:{bot:{available:false}}};
  const status=client.status();
  calls[0].stdout.write(JSON.stringify(state));
  calls[0].finish(1);
  assert.deepEqual(await status,state);
  assert.deepEqual(calls[0].args,['auth','status','--json','--profile','video-ops']);
  const preflight=client.preflight(key);
  const decision={event_key:key,status:'blocked'};
  calls[1].reply({decision});
  assert.deepEqual(await preflight,decision);
  assert.deepEqual(calls[1].args,['event','consume',key,'--as','bot','--dry-run','--profile','video-ops']);
  await assert.rejects(client.listen('other'));
  await assert.rejects(client.preflight('other'));
  assert.equal(calls.length,2);
});

test('飞书卡片仅由标准输入传入，预览校验原文、去重键和本人，实际发送须收到编号',async () => {
  const {client,calls}=fixture();
  const preview={method:'POST',params:{receive_id_type:'open_id'},body:{
    receive_id:msg.owner,msg_type:'interactive',uuid:msg.uuid,content:JSON.stringify(card)
  }};
  const check=client.send(msg,true);
  calls[0].reply({api:[preview]});
  assert.equal(await check,true);
  assert.ok(calls[0].args.includes('--dry-run'));
  for (const change of [{receive_id:'ou_other'},{content:'{}'},{uuid:'different'}]) {
    const mismatch=client.send(msg,true);
    calls.at(-1).reply({api:[{...preview,body:{...preview.body,...change}}]});
    await assert.rejects(mismatch,/不一致/);
  }
  const delivery=client.send(msg);
  const proc=calls.at(-1);
  assert.deepEqual(proc.options,{windowsHide:true,shell:false,stdio:'pipe'});
  assert.deepEqual(proc.args,['im','+messages-send','--user-id',msg.owner,'--as','bot',
    '--msg-type','interactive','--idempotency-key',msg.uuid,'--content','-','--profile','video-ops']);
  assert.equal(proc.input,JSON.stringify(card));
  proc.reply({message_id:'om_test'});
  assert.equal(await delivery,'om_test');
  const missing=client.send(msg);
  calls.at(-1).reply({});
  await assert.rejects(missing,/编号/);
  const failed=client.send(msg);
  calls.at(-1).stderr.write('ou_test 私人问题');
  calls.at(-1).stdout.write('密钥');
  calls.at(-1).finish(1);
  await assert.rejects(failed,e=>!/(ou_test|私人问题|密钥)/.test(e.message));
});

test('飞书监听仅在对应事件就绪后投递分行消息，主动停止不报警',async () => {
  const {client,calls}=fixture();
  const events=[];
  let exits=0, ready=false;
  const started=client.listen(key,e=>events.push(e),()=>{exits++}).then(stop=>{ready=true;return stop});
  const proc=calls[0];
  assert.deepEqual(proc.args,['event','consume',key,'--as','bot','--profile','video-ops']);
  proc.stderr.write('[event] ready event_key=im.message.receive_v1\n');
  proc.stdout.write('{"a":1}\n{"b');
  await tick();
  assert.equal(ready,false);
  assert.deepEqual(events,[]);
  proc.stderr.write('[event] ready event_');
  proc.stderr.write('key='+key+'\r\n');
  const stop=await started;
  assert.equal(proc.stdin.writableEnded,false);
  proc.stdout.write('":2}\r\n');
  await tick();
  assert.deepEqual(events,[{a:1},{b:2}]);
  stop();
  stop();
  assert.equal(proc.killed,true);
  assert.equal(exits,0);
});

test('飞书启动失败会拒绝连接，运行期间中断仅通知一次',async () => {
  const {client,calls}=fixture();
  let exits=0;
  const start=()=>client.listen('im.message.receive_v1',()=>{},()=>{exits++});
  const failure=start();
  calls[0].emit('error',Error('私密错误消息'));
  await assert.rejects(failure,/^Error: 飞书未就绪/);
  assert.equal(exits,0);
  const watch=start();
  calls[1].stderr.write('[event] ready event_key=im.message.receive_v1\n');
  await watch;
  calls[1].emit('error',Error('私密错误消息'));
  calls[1].finish(1);
  assert.equal(exits,1);
});
