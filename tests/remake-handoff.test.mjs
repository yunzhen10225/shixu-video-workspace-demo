import test from 'node:test';
import assert from 'node:assert/strict';
import {sendToDesktop} from '../public/remake-media.js';
import {webTimeline} from '../companion/web-timeline.mjs';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const desktop='http://127.0.0.1:8765',site='https://shixu-demo-live.vercel.app';
test('只有新打开的本机页面能接收一次文件，来源、窗口和本次标识必须匹配',()=>{
  const sent=[],updates=[];
  let token;
  const peer={postMessage:(msg,target)=>sent.push([msg,target])};
  const win=new EventTarget();
  win.open=url=>{
    assert.equal(new URL(url).origin,desktop);
    token=new URLSearchParams(new URL(url).hash.slice(1)).get('shixu-transfer');
    return peer;
  };
  const reply=(type,origin=desktop,source=peer,nonce=token)=>
    win.dispatchEvent(Object.assign(new Event('message'),{origin,source,data:{type:'shixu:'+type,token:nonce}}));
  globalThis.window=win;
  try{
    sendToDesktop({video:'demo.mp4'}, {start:1,end:5.5,resolution:'480p',sound:'silent',goal:'换商品',subject:'other',secret:'private',
      shots:[{start:0},{start:2.08},{start:4},{start:5.5}]},
      text=>updates.push(text));
    assert.match(token,/^[a-f0-9]{32}$/);
    reply('ready',site);
    reply('ready',desktop,{});
    reply('ready',desktop,peer,'old');
    assert.equal(sent.length,0);
    reply('ready');
    reply('ready');
    assert.equal(sent.length,1);
    assert.equal(sent[0][1],desktop);
    assert.equal(sent[0][0].video,'demo.mp4');
    assert.equal(sent[0][0].type,'shixu:prepare');
    assert(!('secret' in sent[0][0].plan));
    assert.deepEqual(sent[0][0].plan.webCuts,[2.08,4]);
    reply('received');
    reply('cancelled');
    reply('ready');
    assert.equal(sent.length,1);
    assert.match(updates.at(-1),/取消/);
  }finally{
    reply('cancelled');
    delete globalThis.window;
  }
});

test('手动切开、合并与微调起止时间后，复刻沿用网页切点，原片变化仍可核对',()=>{
  const auto=[{at:['0.8','1.2']},{at:['3.3']}];
  const convert=cuts=>webTimeline(cuts,1,5.5,auto);
  assert.deepEqual(convert([2.08,4]).map(x=>x.time),['0–1.08 秒','1.08–3 秒','3–4.5 秒']);
  assert.deepEqual(convert([2.08,4]).map(x=>x.at),[['0.8'],['1.2'],['3.3']]);
  assert.equal(convert([]).length,1);
  assert.equal(convert(undefined),auto);
  for(const cuts of [null,[1],[5.5],[2,2],[4,3],['2'],[NaN]])assert.throws(()=>convert(cuts),/切点/);
});

test('桌面接收端忽略其他来源和旧请求，不会因为打开链接而存文件或提交制作',async()=>{
  const script=await readFile(new URL('../companion/receiver.js',import.meta.url),'utf8');
  const token='0123456789abcdef0123456789abcdef';
  const notices=[];
  let receive;
  const opener={postMessage:(msg,target)=>notices.push([msg,target])};
  const window={opener,addEventListener:(event,handler)=>{receive=handler}};
  window.top=window;
  const location={hash:'#shixu-transfer='+token};
  runInNewContext(script,{window,location,URLSearchParams});
  const data={type:'shixu:prepare',token};
  await receive({data,origin:'https://example.org',source:opener});
  await receive({data,origin:site,source:{}});
  await receive({data:{...data,token:'old'},origin:site,source:opener});
  assert.equal(notices.length,1);
  assert.equal(notices[0][0].type,'shixu:ready');
  assert.equal(notices[0][1],site);
  assert.doesNotMatch(script,/kind\s*:\s*['"]render['"]|\/api\/studio\/plan/);
});

test('收到文件时不写库，确认后才准备一次，旧服务与网页镜头数不同时显式带入网页切点',async()=>{
  const script=await readFile(new URL('../companion/receiver.js',import.meta.url),'utf8');
  const token='abcdef0123456789abcdef0123456789';
  for(const supportsCuts of [false,true]){
    const accept={},cancel={},status={},calls=[];
    let receive;
    const opener={postMessage(){}};
    const window={opener,addEventListener:(event,handler)=>{receive=handler},removeEventListener(){}};
    window.top=window;
    const dlg={querySelectorAll:()=>[cancel,accept],querySelector:()=>status,showModal(){}};
    const document={createElement:()=>dlg,body:{append(){}}};
    const location={hash:'#shixu-transfer='+token,replace(url){this.url=url}};
    const fetch=async(path,req)=>{
      if(path==='/api/health')return {json:async()=>({webTimeline:supportsCuts})};
      const data=req.body instanceof File?'file':JSON.parse(req.body);
      calls.push(data);
      const result=data==='file'?{id:'video'}:data.kind==='analyze'
        ?{id:'source',state:'done',shots:[{start:0,end:4,shot:1},{start:4,end:6,shot:2}]}:{id:'plan'};
      return {ok:true,json:async()=>result};
    };
    runInNewContext(script,{window,location,URLSearchParams,document,fetch,File});
    await receive({origin:site,source:opener,data:{type:'shixu:prepare',token,video:new File(['x'],'test.mp4'),
      plan:{subject:'other',resolution:'480p',sound:'silent',goal:'换商品',start:1,end:5.5,webCuts:[2.08,4]}}});
    assert.equal(calls.length,0);
    assert.equal(accept.disabled,false);
    await Promise.all([accept.onclick(),accept.onclick()]);
    assert.deepEqual(calls.map(c=>c.kind||c),['file','analyze','hypit']);
    assert.equal(location.url,'/?studio=hypit&job=plan');
    const params=calls.at(-1).params;
    if(supportsCuts){
      assert.deepEqual(params.webCuts,[2.08,4]);
      assert.equal(params.goal,'换商品');
    }else{
      assert.match(params.goal,/第 1\.08、3 秒切镜/);
      assert.match(params.goal,/以此处网页切点为准/);
    }
  }
});
