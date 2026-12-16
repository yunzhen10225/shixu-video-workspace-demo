import test from 'node:test';
import assert from 'node:assert/strict';
import {checkScript, checkProduction} from '../public/checks.js';

function draft() {
  return {
    kind: 'script', language: 'en-US', duration_seconds: 6, hook_line: "Can't find your keys?",
    shots: [
      {id: 'S1', time_range: '0.0s - 2.0s', visual: '在口袋找钥匙', voiceover: 'Can’t find your keys?'},
      {id: 'S2', time_range: '00:02.000–00:06.000', sab_layer: 'A', visual: '把钥匙挂在架子上',
        voiceover: "Here's where I keep mine.", visible_result: '钥匙挂在门边', objection: '出门前难找'}
    ]
  };
}

test('handles mixed timestamps and curly apostrophes without editing the input', () => {
  const s = draft();
  const before = structuredClone(s);
  const r = checkScript(s, {max_wpm: 120, max_duration_seconds: 6});
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.deepEqual(r.shots, [
    {id:'S1', words:4, seconds:2, wpm:120}, {id:'S2', words:5, seconds:4, wpm:75}
  ]);
  assert.equal(r.wpm, 90);
  assert.equal(r.seconds, 6);
  assert.equal(r.words, 9);
  assert.deepEqual(s, before);
});

test('enforces the tighter speed limit even if the average fits', () => {
  const s = draft();
  s.constraints = ['英文语速控制在 115 词/分以内'];
  const r = checkScript(s, {max_wpm: 140});
  assert.equal(r.limit, 115);
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /S1.+最多留 3 词/);
  s.constraints = ['up to 160 WPM'];
  const slow = checkScript(s, {max_wpm: 80});
  assert.equal(slow.limit, 80);
  assert.match(slow.errors.join(' '), /全片 9 词.+6.8 秒/);
});

test('rejects late start, gaps, overlaps, duplicate IDs, reversed and unparseable time', () => {
  for (const [idx, time, pattern] of [
    [0,'1s-2s',/从 0 秒/], [1,'2.01–6秒',/断档/], [1,'1.99s–6s',/重叠/],
    [1,'6–2',/无效/], [1,'2至2',/无效/], [1,'2.1s',/无效/], [1,'2s-00:60',/无效/]
  ]) {
    const s = draft();
    s.shots[idx].time_range = time;
    assert.match(checkScript(s).errors.join(' '),pattern);
  }
  const s = draft();
  s.shots[1].id = 's1';
  assert.match(checkScript(s).errors.join(' '),/镜号重复/);
  assert.equal(checkScript(null).ok,false);
});

test('uses actual end and declared duration independently of the task cap', () => {
  const s = draft();
  s.duration_seconds = 4;
  const r = checkScript(s,{max_duration_seconds: 5});
  assert.equal(r.seconds,6);
  assert.match(r.errors.join(' '),/不符/);
  assert.match(r.errors.join(' '),/超出 5 秒/);
  s.duration_seconds = 9;
  assert.match(checkScript(s,{max_duration_seconds:6}).errors.join(' '),/标注 9 秒/);
  s.shots[1].duration_seconds = 3;
  assert.match(checkScript(s).errors.join(' '), /S2.+标注时长/);
});

test('warns about a drifting alternative, blocks adoption without first-shot sync', () => {
  const s = draft();
  s.hook_ab_variants = [{label:'B',hook_line:'What if setup now takes less time?'}];
  const r = checkScript(s,{focus:'收纳'});
  assert.equal(r.ok,true);
  assert.match(r.warnings.join(' '), /B.+收纳.+展开/);
  assert.match(r.warnings.join(' '), /超出 2 秒/);
  s.hook_line = s.hook_ab_variants[0].hook_line;
  assert.match(checkScript(s).errors.join(' '),/首镜口播不一致/);
});

test('does not apply English WPM to CJK or count intentionally silent cues as words', () => {
  for (const [language, hook] of [['zh-CN','钥匙呢？'],['ja','鍵は？']]) {
    const s = draft();
    s.hook_line = s.shots[0].voiceover = hook;
    s.shots[1].voiceover = '（无口播）';
    const r = checkScript(s, {language, max_wpm:1});
    assert.equal(r.ok,true);
    assert.equal(r.limit,null);
    assert.equal(r.wpm,null);
    assert.equal(r.shots[0].wpm,null);
    assert.equal(r.shots[1].words,0);
    assert.match(r.warnings.join(' '), /试读/);
  }
});

test('a mixed-language script still checks the English shot individually', () => {
  const s = draft();
  s.shots[1].voiceover = '看这里';
  const r = checkScript(s,{max_wpm:100});
  assert.equal(r.wpm,null);
  assert.equal(r.shots[0].wpm,120);
  assert.match(r.errors.join(' '), /S1.+最多留 3 词/);
});

test('requires matching evidence for each claim, without treating directions as product facts', () => {
  const s = draft();
  s.shots[1].visual = '侧光，35mm 镜头，特写停留 2 秒';
  s.shots[1].visible_result = '能否单手收纳？';
  assert.equal(checkScript(s).ok,true);
  s.shots[1].visible_result = '单手秒开，加宽脚垫。';
  s.shots[1].voiceover = 'It opens in two seconds.';
  const r = checkScript(s,{proof:'能单手收纳，收纳实测 2 秒，加宽底座，未确认加宽脚垫。'});
  for (const claim of ['单手展开','快速展开','加宽脚垫','展开2秒']) {
    assert.ok(r.errors.some(e => e.includes(claim)), claim);
  }
  const verified = checkScript(s,{proof:'单手秒开，实测展开 2 秒，确认加宽脚垫。'});
  assert.deepEqual(verified.errors,[]);
  assert.match(verified.warnings.join(' '),/人工核对/);
  s.shots[1].visible_result = '3 秒展开';
  assert.match(checkScript(s).warnings.join(' '),/口播.+可见结果.+2秒.+3秒/);
});

test('distinguishes load capacity from item weight and catches claims outside voiceover', () => {
  const s = draft();
  s.sab = {user_benefit:'承重 5 公斤'};
  assert.match(checkScript(s,{proof:'产品自重 5kg'}).errors.join(' '), /承重5kg/);
  assert.equal(checkScript(s,{proof:'标明承重5千克'}).ok,true);
});

test('production matches complete shot IDs and timings, and does not grant media acceptance', () => {
  const s = draft();
  const p = {kind:'production',sections:[{title:'拍摄',bullets:[
    'S1 [0–2秒] 对焦口袋，实拍场景用自然光。',
    'S2 [2–6秒] 实拍挂好钥匙，不使用 AI。配音节奏留出停顿。'
  ]}]};
  const r = checkProduction(p,s);
  assert.deepEqual(r.errors,[]);
  assert.equal(r.ok,true);
  assert.match(r.warnings.join(' '),/成片仍须人工/);
  p.sections[0].bullets[1] = 'S20 [2–6秒] 实拍';
  assert.match(checkProduction(p,s).errors.join(' '),/缺少 S2/);
  p.sections[0].bullets[1] = 'S2 [3–6秒] AI 生成。20 秒内 2 个有效画面。';
  const stale = checkProduction(p,s);
  assert.match(stale.errors.join(' '),/S2.+时间与脚本不一致/);
  assert.match(stale.warnings.join(' '),/S2.+实拍/);
  assert.match(stale.warnings.join(' '),/20 秒.+6 秒/);
  assert.match(stale.warnings.join(' '),/有效画面偏少/);
  assert.equal(checkProduction({},s).ok,false);
});

test('checks the production cue even when a material reference appears first', () => {
  const p = {sections:[{bullets:['S1 [0-2秒]','S2 需实拍','S2 [1-6秒] 走到门边。']}]};
  const r = checkProduction(p,draft());
  assert.match(r.errors.join(' '),/S2.+时间与脚本不一致/);
  assert.match(r.warnings.join(' '),/S1.+拍摄动作/);
});

test('配件必须在同款证据里出现，口播、画面和音效都要检查',()=>{
  const sc={duration_seconds:3,shots:[{id:'S1',time_range:'0-3s',voiceover:'Zip it up.',visual:'单手提起椅袋',sfx:'拉链合拢'}]};
  const issue=proof=>checkScript(sc,{proof,max_wpm:180}).errors.join(' ');
  assert.match(issue('可装入收纳袋'),/拉链/);
  assert.match(issue('有拉链'),/单手提起/);
  assert.doesNotMatch(issue('拉链袋，单手提起有实拍'),/单手提起|拉链/);
  sc.shots[0].voiceover='See the bag.';
  sc.shots[0].visual='展示袋子';
  assert.match(issue('无拉链'),/音效.*拉链/);
  sc.shots[0].sfx='现场同期声';
  assert.equal(issue('布袋可装椅子'),'');
  assert.ok(checkProduction({sections:[{bullets:['S1 实拍椅袋，特写拉链。']}]},sc,{}).errors.some(x=>x.includes('拉链')));
});
