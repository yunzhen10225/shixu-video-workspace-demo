// Feishu pbbp2.Frame schema: github.com/larksuite/oapi-sdk-go/blob/v3_main/ws/pbbp2.pb.go
// Worker-safe subset of protobuf: preserve both 64-bit identifiers without rounding.
const utf8 = new TextEncoder();
const text = new TextDecoder('utf-8', {fatal:true});
const bytes = value => {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw TypeError('飞书帧需要二进制数据。');
};

function* fields(data) {
  let at = 0;
  function varint() {
    let n = 0n;
    for (let shift = 0n; shift <= 63n; shift += 7n) {
      const b = data[at++];
      if (b === undefined || (shift === 63n && b > 1)) throw Error('飞书帧整数不完整或越界。');
      n |= BigInt(b & 127) << shift;
      if (b < 128) return n;
    }
  }
  while (at < data.length) {
    const tag = varint();
    if (tag < 8n || tag > 0xffffffffn) throw Error('飞书帧字段编号无效。');
    const id = Number(tag >> 3n), wire = Number(tag & 7n);
    if (wire === 0) {
      yield [id, wire, varint()];
      continue;
    }
    const length = wire === 2 ? Number(varint()) : wire === 1 ? 8 : wire === 5 ? 4 : -1;
    if (length < 0 || length > data.length - at) throw Error('飞书帧字段类型或长度无效。');
    yield [id, wire, data.subarray(at, at + length)];
    at += length;
  }
}

function readHeader(data) {
  let key, value;
  for (const [id, wire, raw] of fields(data)) {
    if (id > 2) continue;
    if (wire !== 2) throw Error('飞书帧头格式无效。');
    if (id === 1) key = text.decode(raw);
    else value = text.decode(raw);
  }
  if (key === undefined || value === undefined) throw Error('飞书帧头缺少键或值。');
  return {key, value};
}

export function decodeFrame(input) {
  const frame = {headers:[], payload:new Uint8Array()};
  for (const [id, wire, raw] of fields(bytes(input))) {
    if (id > 9) continue;
    if (wire !== (id <= 4 ? 0 : 2)) throw Error('飞书帧字段类型不匹配。');
    switch (id) {
      case 1: frame.seqId = raw; break;
      case 2: frame.logId = raw; break;
      case 3: frame.service = Number(BigInt.asIntN(32, raw)); break;
      case 4: frame.method = Number(BigInt.asIntN(32, raw)); break;
      case 5: frame.headers.push(readHeader(raw)); break;
      case 6: frame.payloadEncoding = text.decode(raw); break;
      case 7: frame.payloadType = text.decode(raw); break;
      case 8: frame.payload = raw; break;
      case 9: frame.logIdNew = text.decode(raw); break;
    }
  }
  if ([frame.seqId, frame.logId, frame.service, frame.method].includes(undefined))
    throw Error('飞书帧缺少必填字段。');
  return frame;
}

function varint(value) {
  if (typeof value !== 'bigint' && !Number.isSafeInteger(value)) throw TypeError('飞书帧整数需要精确值。');
  let n = BigInt(value);
  if (n < 0n || n > 0xffffffffffffffffn) throw RangeError('飞书帧整数越界。');
  const result = [];
  while (n >= 128n) {
    result.push(Number(n & 127n) | 128);
    n >>= 7n;
  }
  result.push(Number(n));
  return result;
}

function int32(value) {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)
    throw RangeError('飞书服务或方法编号无效。');
  return varint(BigInt.asUintN(64, BigInt(value)));
}

function join(parts) {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    result.set(p, at);
    at += p.length;
  }
  return result;
}

// All length-delimited field numbers in this schema fit in a single tag byte.
const field = (id, value) => [[id * 8 + 2], varint(value.length), value];
export function encodeFrame(frame) {
  const parts = [[8], varint(frame.seqId), [16], varint(frame.logId),
    [24], int32(frame.service), [32], int32(frame.method)];
  for (const {key, value} of frame.headers || []) {
    if (typeof key !== 'string' || typeof value !== 'string') throw TypeError('飞书帧头需要字符串。');
    const data = join([...field(1, utf8.encode(key)), ...field(2, utf8.encode(value))]);
    parts.push(...field(5, data));
  }
  if (frame.payloadEncoding) parts.push(...field(6, utf8.encode(frame.payloadEncoding)));
  if (frame.payloadType) parts.push(...field(7, utf8.encode(frame.payloadType)));
  if (frame.payload?.byteLength) parts.push(...field(8, bytes(frame.payload)));
  if (frame.logIdNew) parts.push(...field(9, utf8.encode(frame.logIdNew)));
  return join(parts);
}

export function header(frame, key) {
  return frame.headers.find(h => h.key === key)?.value ?? '';
}

export function pingFrame(service) {
  return encodeFrame({seqId:0n, logId:0n, method:0, service,
    headers:[{key:'type', value:'ping'}]});
}

// SDK response envelope: github.com/larksuite/node-sdk/blob/main/ws-client/index.ts
// For card.action.trigger the callback JSON is UTF-8 inside base64, not a top-level toast.
export function ackFrame(frame, toastText = '', elapsedMs = 0) {
  const response = {code:200};
  if (toastText) {
    const json = JSON.stringify({toast:{type:'info', content:toastText}});
    let raw = '';
    for (const b of utf8.encode(json)) raw += String.fromCharCode(b);
    response.data = btoa(raw);
  }
  const headers = [...frame.headers, {key:'biz_rt', value:String(elapsedMs)}];
  return encodeFrame({...frame, headers, payload:utf8.encode(JSON.stringify(response))});
}
