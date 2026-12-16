import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { methods, coverage, videoIndex, recommendMethods as pick } from '../public/methods.js';

test('匿名主题和未驳回的方法逐条对应，不能把来源篇数当成方法数', () => {
  assert.deepEqual(coverage.groups.map(g=>g.videos),[74,35,58,32,22,71,16,80]);
  assert.deepEqual(coverage.groups.map(g=>g.cards),[10,12,11,22,18,13,5,20]);
  assert.deepEqual([coverage.videos,coverage.sourceVideos,coverage.cards,coverage.opening,coverage.direction],[388,70,111,36,75]);
  assert.equal(coverage.verified,false);
  assert.equal(new Set(methods.map(m=>m.title)).size,111);
  assert.equal(new Set(methods.map(m=>m.id)).size,111);
  assert.deepEqual(videoIndex.flatMap(v=>v.methods).sort(),methods.map(m=>m.id).sort());
  for (const v of videoIndex) {
    assert.ok(v.tags.length >= 2);
    for(const id of v.methods) assert.equal(methods.find(m=>m.id===id)?.group,v.group);
  }
  for (const m of methods) {
    assert.match(m.id,/^M\d{3}$/);
    assert.match(m.role,/^(opening|proof|voice|staging|direction|pacing|testing)$/);
    assert.ok(m.rule && m.when && m.boundary && m.tags.length);
  }
});

test('公开索引只含允许的字段，不带远程链接、本机位置或长数字标识', () => {
  const raw=readFileSync(new URL('../public/knowledge.js',import.meta.url),'utf8');
  assert.doesNotMatch(raw,/https?:|file:|[a-z]:[\\/]|[\\/](?:home|users|data)[\\/]|[0-9]{12,}|\.sqlite|\.json|\.mp4|@\w+|[a-f0-9]{32}/i);
  for (const v of videoIndex) assert.deepEqual(Object.keys(v).sort(),['group','methods','tags']);
  for (const m of methods) assert.deepEqual(Object.keys(m).sort(),['boundary','group','id','role','rule','sourceKind','tags','title','when']);
});

test('优先保留手选顺序并去重，越界值和无效字段不能补出假方法', () => {
  const q={ids:['M081','M081','unknown','M001'],module:'review'};
  assert.deepEqual(pick(q,2).map(m=>m.id),['M081','M001']);
  assert.deepEqual(pick(q,0),[]);
  assert.deepEqual(pick(q,-2),[]);
  assert.equal(pick(q,1.5).length,1);
  assert.equal(pick({tier:'toString',module:'__proto__',ids:null}).length,5);
  assert.deepEqual(pick(q),pick(q));
  assert.ok(pick(q).every(m=>methods.includes(m)));
});

test('同一商品在不同阶段返回不同入口，切换场景和痛点会改变推荐', () => {
  const variants=['latent','hesitant','high_intent'].map(tier=>pick({module:'script',tier}));
  assert.equal(new Set(variants.map(group=>group[0].id)).size,3);
  for(const result of variants) assert.ok(new Set(result.map(m=>m.role)).size>=3);
  assert.ok(pick({module:'script',scene:'折叠收纳'},3).some(m=>m.tags.includes('收纳')));
  assert.ok(pick({module:'script',pain:['新手担心安装太难']},2).some(m=>m.tags.includes('新手')));
  assert.ok(pick({module:'production',pain:{detail:'反光看不清'}},3).some(m=>m.tags.includes('光线')));
  assert.equal(pick({module:'editing',pain:'配音气口'},1)[0].role,'voice');
  assert.equal(pick({module:'review'},1)[0].role,'testing');
  assert.ok(pick({module:'breakdown'},1)[0].tags.includes('拆解'));
});

test('只有图片时优先明确待验材料，不把当场试用当成现成证明', () => {
  const result=pick({module:'production',brief:'目前只有一张商品图，尚未拿到样品。',pain:'适配或安装'});
  assert.ok(result.some(m=>m.id==='M066'));
  assert.ok(!result.some(m=>m.id==='M052'));
});
