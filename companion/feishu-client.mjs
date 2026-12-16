import {spawn as spawnProcess} from 'node:child_process';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';

function consume(key) {
  if (!['card.action.trigger','im.message.receive_v1'].includes(key))
    throw Error('个人试用只接受卡片操作和私聊消息。');
  return ['event','consume',key,'--as','bot'];
}

export function createPersonalClient({exe,profile='video-ops',spawn=spawnProcess}) {
  function start(args) {
    try {
      return spawn(exe,[...args,'--profile',profile],{windowsHide:true,shell:false,stdio:'pipe'});
    } catch {
      throw Error('无法启动飞书客户端，请检查本机安装。');
    }
  }

  // Never include CLI diagnostics, arguments or response bodies in thrown errors.
  function request(args,message,input='') {
    return new Promise((resolve,reject) => {
      const child=start(args);
      const timer=setTimeout(fail,30000);
      let out='',failed=false;
      function fail() {
        if (failed) return;
        failed=true;
        clearTimeout(timer);
        reject(Error(message));
        if (!child.killed && child.exitCode===null) child.kill();
      }
      for (const stream of [child,child.stdin,child.stdout,child.stderr]) stream.on('error',fail);
      child.stderr.resume();
      child.stdout.setEncoding('utf8').on('data',part => { out+=part; });
      child.once('close',code => {
        clearTimeout(timer);
        try {
          const data=JSON.parse(out);
          if (args[0]==='auth' && data?.identities) return resolve(data);
          if (code===0 && data?.ok===true) return resolve(data.data);
        } catch {}
        reject(Error(message));
      });
      child.stdin.end(input);
    });
  }

  async function status() {
    const result=await request(['auth','status','--json'],'请检查飞书应用登录状态。');
    if (!result?.identities) throw Error('无法核实飞书身份。');
    return result;
  }
  async function preflight(key) {
    const result=await request([...consume(key),'--dry-run'],'未能检查飞书接收配置。');
    if (result?.decision?.event_key!==key) throw Error('未能核实飞书接收配置。');
    return result.decision;
  }
  async function send({owner,card,uuid},dry=false) {
    if (typeof owner!=='string' || !/^ou_[\w-]+$/.test(owner) ||
        typeof uuid!=='string' || !/^[\w-]{1,50}$/.test(uuid) || !card || typeof dry!=='boolean')
      throw Error('请核对个人卡片和接收人。');
    const args=['im','+messages-send','--user-id',owner,'--as','bot','--msg-type','interactive',
      '--idempotency-key',uuid,'--content','-'];
    if (dry) args.push('--dry-run');
    const input=JSON.stringify(card);
    const result=await request(args,dry?'未能检查飞书卡片。':'飞书未确认收到卡片，请检查发送记录。',input);
    if (dry) {
      const api=result?.api;
      const item=api?.[0], body=item?.body;
      try {
        if (api?.length===1 && item.method==='POST' && item.params?.receive_id_type==='open_id' &&
            body.receive_id===owner && body.msg_type==='interactive' && body.uuid===uuid &&
            isDeepStrictEqual(JSON.parse(body.content),JSON.parse(input))) return true;
      } catch {}
      throw Error('飞书发送预览与原卡片或接收人不一致。');
    }
    if (typeof result?.message_id!=='string' || !result.message_id.trim())
      throw Error('飞书未返回卡片编号，请检查发送记录。');
    return result.message_id;
  }

  async function listen(key,onEvent,onExit) {
    const child=start(consume(key));
    return new Promise((resolve,reject) => {
      let ready=false, stopped=false;
      const timer=setTimeout(failed,30000);
      function stop() {
        if (stopped) return;
        stopped=true;
        clearTimeout(timer);
        child.stdin.end();
        if (!child.killed && child.exitCode===null) child.kill();
      }
      function failed() {
        if (stopped) return;
        stop();
        if (ready) onExit();
        else reject(Error('飞书未就绪，请检查应用凭据与事件订阅。'));
      }
      child.on('error',failed);
      child.once('close',failed);
      child.stdin.on('error',failed);
      child.stdout.on('error',failed);
      // The CLI requires live stdin. Its stderr marker, not process startup, confirms readiness.
      createInterface({input:child.stderr}).on('error',failed).on('line',line => {
        if (stopped || ready || line.trim()!=='[event] ready event_key='+key) return;
        ready=true;
        clearTimeout(timer);
        resolve(stop);
        createInterface({input:child.stdout}).on('error',failed).on('line',async raw => {
          if (stopped || !raw.trim()) return;
          try { await onEvent(JSON.parse(raw)); }
          catch { failed(); }
        });
      });
    });
  }
  return {status,preflight,send,listen};
}
