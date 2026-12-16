import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ackFrame, decodeFrame, encodeFrame, header, pingFrame} from '../cloud/feishu-wire.mjs';

const hex = data => Uint8Array.from(Buffer.from(data.replace(/\s/g, ''), 'hex'));
// Fixed protobuf tags and byte counts from the upstream .proto, independent of encodeFrame.
const prefix = `
  08 ffffffffffffffffff01 10 80808080808080808001 18 2a 20 01
  2a 0d 0a04 74797065 1205 6576656e74
  2a 12 0a0a 6d6573736167655f6964 1204 6f6d5f78`;
const metadata = '3203 726177 3a04 6a736f6e';
const trace = '4a05 7472616365';
const wire = hex(prefix + metadata + '4202 7b7d' + trace);

test('心跳与控制帧按服务编号编码，空心跳不附带业务数据', () => {
  const ping = hex('0800 1000 18c102 2000 2a0c 0a04 74797065 1204 70696e67');
  assert.deepEqual(pingFrame(321), ping);
  const pong = decodeFrame(hex('0800 1000 18c102 2000 2a0c 0a04 74797065 1204 706f6e67 4202 7b7d').buffer);
  assert.equal(pong.method, 0);
  assert.equal(header(pong, 'type'), 'pong');
  assert.equal(pong.service, 321);
  assert.equal(pong.seqId, 0n);
  assert.deepEqual(pong.payload, hex('7b7d'));
});

test('解码保留完整 64 位编号、分片头和可选字段，支持子数组', () => {
  const frame = decodeFrame(Uint8Array.of(0, ...wire, 1).subarray(1,-1));
  assert.deepEqual(frame, {
    seqId:18446744073709551615n, logId:9223372036854775808n, service:42, method:1,
    headers:[{key:'type', value:'event'}, {key:'message_id', value:'om_x'}],
    payloadEncoding:'raw', payloadType:'json', payload:hex('7b7d'), logIdNew:'trace'
  });
  assert.equal(header(frame, 'message_id'), 'om_x');
  assert.equal(header(frame, 'seq'), '');
  assert.deepEqual(encodeFrame(frame), wire);
});

test('普通事件以原帧回执，携带耗时和成功状态且不修改输入', () => {
  const frame = decodeFrame(wire);
  const expected = hex(prefix + '2a0b 0a06 62697a5f7274 1201 37' +
    metadata + '420c 7b22636f6465223a3230307d' + trace);
  assert.deepEqual(ackFrame(frame, '', 7), expected);
  assert.deepEqual(encodeFrame(frame), wire);
});

test('飞书交互卡片将多字节提示作为 Base64 封装到 data', () => {
  const content = '收到新品，开始调研。🌱';
  const ack = decodeFrame(ackFrame(decodeFrame(wire), content));
  const response = JSON.parse(new TextDecoder().decode(ack.payload));
  assert.equal(response.code, 200);
  assert.equal(header(ack, 'type'), 'event');
  assert.equal(header(ack, 'biz_rt'), '0');
  assert.deepEqual(JSON.parse(Buffer.from(response.data, 'base64').toString('utf8')),
    {toast:{type:'info', content}});
});

test('保留原始分片字节，跳过其他版本添加的字段', () => {
  const payload = new Uint8Array(260).fill(0xff);
  const data = hex(prefix + '5001 590102030405060708 6202 0102 6d01020304 428402' + 'ff'.repeat(260));
  const frame = decodeFrame(data);
  assert.deepEqual(frame.payload, payload);
  assert.deepEqual(encodeFrame(frame), hex(prefix + '428402' + 'ff'.repeat(260)));
});

test('拒绝截断帧、缺少必要字段的帧和会丢精度的整数', () => {
  for (const invalid of ['08', '08ffffffffffffffffff02', '0800 1000 1800',
    '0800 1000 1800 2001 2a02 0a00', prefix+'4202 00', prefix+'43', '0a00']) {
    assert.throws(() => decodeFrame(hex(invalid)), /飞书/);
  }
  assert.throws(() => encodeFrame({...decodeFrame(wire), logId:2**63}), TypeError);
  assert.throws(() => pingFrame(2**31), RangeError);
});
