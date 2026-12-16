import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32} from 'node:zlib';
import {packHypit} from '../public/hypit-package.js';

const plan = {
  subject:'other', goal:'保留收纳动作', prompt:'用 @image1 替换商品，保留 @video1 的动作。',
  start:1.25, end:6, resolution:'720p', sound:'original',
  shots:[{start:0,end:1}, {start:1,end:3,source:'/private/movie.mp4'}, {start:3,end:10}],
  apiKey:'secret', original:'video.mp4'
};
// Minimal container headers let these tests exercise packaging without an encoder or model.
const webm = (audio = false) => new Blob([
  Uint8Array.of(0x1a,0x45,0xdf,0xa3), 'webm', 'V_VP9', audio ? 'A_OPUS' : '',
  Uint8Array.of(0x1f,0x43,0xb6,0x75), new Uint8Array(132000)
], {type:'video/webm; codecs=vp9'});
function box(name, data) {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(8 + data.length);
  return Buffer.concat([size,Buffer.from(name),data]);
}
function mp4(audio = false) {
  const tracks = Buffer.from('hdlr12345678vide' + (audio ? 'hdlr12345678soun' : ''));
  return new Blob([box('ftyp',Buffer.from('isom')),box('mdat',Buffer.alloc(16)),box('moov',tracks)],{type:'video/mp4'});
}
const png = new File([Uint8Array.of(137,80,78,71,13,10,26,10)],'../../private.png',{type:'image/png'});
const jpeg = new File([Uint8Array.of(255,216,255,219)],'untrusted.jpg',{type:'image/jpeg'});

async function unpack(archive) {
  assert.equal(archive.type,'application/zip');
  const data = Buffer.from(await archive.arrayBuffer()), end = data.length - 22;
  assert.equal(data.readUInt32LE(end),0x06054b50);
  const count = data.readUInt16LE(end + 10);
  let entry = data.readUInt32LE(end + 16);
  assert.equal(entry + data.readUInt32LE(end + 12),end);
  const files = {};
  for (let i = 0; i < count; i++) {
    assert.equal(data.readUInt32LE(entry),0x02014b50);
    const length = data.readUInt16LE(entry + 28);
    const name = data.toString('utf8',entry + 46,entry + 46 + length);
    const local = data.readUInt32LE(entry + 42);
    assert.equal(data.readUInt32LE(local),0x04034b50);
    assert.equal(data.readUInt16LE(local + 6),0x800);
    assert.equal(data.readUInt16LE(local + 8),0);
    assert.equal(data.toString('utf8',local + 30,local + 30 + length),name);
    const start = local + 30 + length;
    const file = data.subarray(start,start + data.readUInt32LE(entry + 24));
    assert.equal(file.length,data.readUInt32LE(local + 18));
    assert.equal(crc32(file),data.readUInt32LE(local + 14));
    assert.equal(crc32(file),data.readUInt32LE(entry + 16));
    files[name] = file;
    entry += 46 + length;
  }
  assert.equal(entry,end);
  return files;
}

test('离线工程按商品、角色顺序打包，核对 ZIP 目录、媒体和中文文件名', async () => {
  const motion = webm();
  const archive = await packHypit(plan,{motion,character:jpeg,product:png,original:new Blob(['secret'])});
  const files = await unpack(archive);
  assert.deepEqual(Object.keys(files),['motion.webm','product.png','character.jpg','plan.json','project.svml','video.svrun','package.json','说明.md']);
  assert.deepEqual(files['motion.webm'],Buffer.from(await motion.arrayBuffer()));
  assert.deepEqual(files['product.png'],Buffer.from(await png.arrayBuffer()));
  assert.deepEqual(files['character.jpg'],Buffer.from(await jpeg.arrayBuffer()));
  assert.doesNotMatch(Buffer.from(await archive.arrayBuffer()).toString(),/private\.png|untrusted|movie\.mp4|secret|apiKey/);
  const saved = JSON.parse(files['plan.json']);
  assert.deepEqual(saved.shots,[{start:1.25,end:3},{start:3,end:6}]);
  assert.deepEqual(saved.images,['product.png','character.jpg']);
  assert.deepEqual(JSON.parse(files['package.json']).hypit,{project:true});
  assert.match(files['说明.md'].toString(),/配回原声/);
  assert.match(files['video.svrun'].toString(),/target output="edit.video"/);
  const source = files['project.svml'].toString();
  assert.match(source,/id="picture1" src=".\/product.png"/);
  assert.match(source,/id="picture2" src=".\/character.jpg"/);
  assert.match(source,/resolution="720p".*generate-audio="false"/);
});

test('MP4 动作片可不带参考图，提示词不能插入新标签', async () => {
  const files = await unpack(await packHypit({...plan,sound:'generate',prompt:'<&></text:Value><x/>'},{motion:mp4()}));
  const source = files['project.svml'].toString();
  assert.match(source,/src=".\/motion.mp4"/);
  assert.match(source,/generate-audio="true"/);
  assert.match(source,/&lt;&amp;&gt;&lt;\/text:Value&gt;&lt;x\/&gt;/);
  assert.doesNotMatch(source,/<asset:Image|<x\/>/);
  assert.equal(Object.hasOwn(files,'motion.webm'),false);
});

test('真人、未声明主体、原片、带声音或格式错误的动作片均被拒绝', async () => {
  for (const subject of ['person','auto',undefined]) {
    await assert.rejects(packHypit({...plan,subject},{motion:webm()}),/去头/);
  }
  for (const motion of [undefined, new File([webm()],'source.webm',{type:'video/webm'}),
    webm(true), mp4(true), new Blob(['not a video'],{type:'video/mp4'}), new Blob([],{type:'video/webm'})]) {
    await assert.rejects(packHypit(plan,{motion}),/无声/);
  }
});

test('空提示词、非法配置、无效选段、未知图片格式均不写入工程', async () => {
  for (const patch of [{prompt:''},{resolution:'720p"/>'},{sound:'auto'},{end:3},{end:40},{shots:[]},
    {shots:[{start:9,end:12}]},{shots:[{start:0,end:NaN}]}]) {
    await assert.rejects(packHypit({...plan,...patch},{motion:webm()}));
  }
  await assert.rejects(packHypit(plan,{motion:webm(),character:new Blob(['<svg/>'],{type:'image/png'})}),/参考图/);
});
