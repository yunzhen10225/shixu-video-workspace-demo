import test from 'node:test';
import assert from 'node:assert/strict';
import {frameDifference, detectCuts} from '../public/shot-boundaries.js';

function frame(r, g, b, alpha = 255) {
  const rgba = new Uint8ClampedArray(64 * 36 * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([r, g, b, alpha], i);
  return rgba;
}
const black = frame(0, 0, 0), white = frame(255, 255, 255);
const series = diffs => diffs.map((diff, i) => ({time: i * 0.16, diff}));
function cutsOf(frames) {
  const samples = series(frames.map((f, i) => i ? frameDifference(frames[i-1], f) : 0));
  return detectCuts(samples, frames.length * 0.16);
}

test('画面差异归一化，对称且忽略透明度，尺寸不匹配时提示', () => {
  assert.equal(frameDifference(black, white), 1);
  assert.equal(frameDifference(white, frame(255, 255, 255, 0)), 0);
  const other = frame(21, 18, 3);
  assert.equal(frameDifference(black, other), frameDifference(other, black));
  assert.throws(() => frameDifference(black, white.slice(4)), /尺寸/);
});

test('保留两个硬切，包括亮度接近的不同色彩', () => {
  const a = frame(190, 25, 20), b = frame(25, 108, 20);
  assert.deepEqual(cutsOf([...Array(6).fill(a), ...Array(5).fill(b), ...Array(7).fill(white)]),
    [6 * 0.16, 11 * 0.16]);
});

test('静帧、压缩噪声、持续运动和短片不虚构切点', () => {
  assert.deepEqual(cutsOf(Array(13).fill(black)), []);
  assert.deepEqual(cutsOf(Array.from({length:16}, (_, i) => frame(i, 14 - i, i % 3))), []);
  const moving = series([0, .24, .26, .22, .34, .23, .32, .25, .27, .21, .31, .23, .25]);
  assert.deepEqual(detectCuts(moving, 2), []);
  assert.deepEqual(detectCuts(series([0, 0, 1, 0, 0]), 0.68), []);
  assert.deepEqual(detectCuts([], 12), []);
});

test('单帧闪光、片头和片尾极短变化不切镜', () => {
  assert.deepEqual(cutsOf([...Array(6).fill(black), white, ...Array(6).fill(black)]), []);
  assert.deepEqual(detectCuts(series([0, .95, .02, .01, .78, .83, .03, .01, .95]), 1.42), []);
});

test('邻近候选仅留最强位置，后续独立切点保留且输入不变', () => {
  const samples = series([0, .01, .02, .41, .03, .75, .03, .02, .02, .6, .01, .02, .02]);
  const before = JSON.stringify(samples);
  assert.deepEqual(detectCuts(samples, 2), [.8, 1.44]);
  assert.equal(JSON.stringify(samples), before);
});
