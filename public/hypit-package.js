const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({length:256}, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
  return i;
});

async function crc32(blob) {
  let value = 0xffffffff;
  for await (const chunk of blob.stream()) {
    for (const byte of chunk) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255];
  }
  return ~value >>> 0;
}

// ZIP32, method 0. Keep large media as Blob parts instead of copying the whole archive.
async function zip(entries) {
  const local = [], directory = [], now = new Date();
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  let offset = 0, directorySize = 0;
  for (const [name, data] of entries) {
    const label = utf8.encode(name);
    const blob = data instanceof Blob ? data : new Blob([data]);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true); // UTF-8 file names
    header.setUint16(10, time, true);
    header.setUint16(12, date, true);
    header.setUint32(14, await crc32(blob), true);
    header.setUint32(18, blob.size, true);
    header.setUint32(22, blob.size, true);
    header.setUint16(26, label.length, true);
    const record = new DataView(new ArrayBuffer(46));
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    new Uint8Array(record.buffer, 6).set(new Uint8Array(header.buffer, 4));
    record.setUint32(42, offset, true);
    local.push(header, label, blob);
    directory.push(record, label);
    offset += header.byteLength + label.length + blob.size;
    directorySize += record.byteLength + label.length;
    if (offset + directorySize > 0xffffffff) throw Error('工程包过大，请缩短选段或压缩图片。');
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...directory, end], {type:'application/zip'});
}

const ascii = bytes => new TextDecoder('latin1').decode(bytes);
const mime = file => file.type.split(';')[0].trim().toLowerCase();

// Check the recorder's container and tracks. The caller supplies a new, trimmed canvas recording.
async function motionName(file) {
  const error = '请重新录制选段，使用无声的 WebM 或 MP4 动作片，不能直接打包原片。';
  if (!(file instanceof Blob) || 'name' in file || !file.size) throw Error(error);
  if (mime(file) === 'video/webm') {
    const header = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
    const metadata = ascii(header).split('\x1f\x43\xb6\x75', 1)[0]; // First WebM cluster
    if (header.length >= 4 && new DataView(header.buffer).getUint32(0) === 0x1a45dfa3 &&
        metadata.includes('webm') && metadata.includes('V_') && !metadata.includes('A_') &&
        metadata.length < header.length) return 'motion.webm';
  }
  if (mime(file) === 'video/mp4') {
    let video = false, media = false;
    for (let pos = 0; pos + 8 <= file.size;) {
      const header = new DataView(await file.slice(pos, pos + 16).arrayBuffer());
      const type = ascii(new Uint8Array(header.buffer, 4, 4));
      if (pos === 0 && type !== 'ftyp') break;
      let size = header.getUint32(0) || file.size - pos;
      if (size === 1 && header.byteLength >= 16) size = Number(header.getBigUint64(8));
      if (size < 8 || pos + size > file.size) throw Error(error);
      if (type === 'moov') {
        const metadata = ascii(await file.slice(pos, pos + size).arrayBuffer());
        if (/hdlr.{8}soun/s.test(metadata)) throw Error(error);
        video = /hdlr.{8}vide/s.test(metadata);
      }
      if (type === 'mdat' && size > 8) media = true;
      pos += size;
    }
    if (video && media) return 'motion.mp4';
  }
  throw Error(error);
}

async function imageName(file, role) {
  if (file instanceof Blob && file.size > 0 && file.size < 30 * 1024 * 1024) {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const type = mime(file);
    if (type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return role + '.jpg';
    if (type === 'image/png' && bytes[0] === 137 && ascii(bytes.slice(1, 8)) === 'PNG\r\n\x1a\n') return role + '.png';
    if (type === 'image/webp' && /^RIFF.{4}WEBP/s.test(ascii(bytes))) return role + '.webp';
  }
  throw Error('参考图需为小于 30 MB 的 JPG、PNG 或 WebP 图片。');
}

function project({prompt, resolution, sound, motion, images}) {
  const xml = prompt.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<?svml using="@hypit/markup@1"?>
<svml>
  <import as="asset" from="@hypit/media@1"/>
  <import as="text" from="@hypit/text@1"/>
  <import as="seedance" from="@hypit/seedance@1"/>
  <asset:Video id="movement" src="./${motion}"/>
  ${images.map((name,i) => `<asset:Image id="picture${i+1}" src="./${name}"/>`).join('\n  ')}
  <text:Value id="direction">${xml}</text:Value>
  <seedance:ReferenceVideo id="edit" model="2.5" prompt={direction}
      duration="-1" resolution="${resolution}" aspect-ratio="adaptive" generate-audio="${sound === 'generate'}">
    ${images.map((_,i) => `<seedance:Reference image={picture${i+1}} person-reference="false"/>`).join('\n    ')}
    <seedance:Reference video={movement} person-reference="false"/>
  </seedance:ReferenceVideo>
</svml>`;
}

export async function packHypit(plan, {motion, product, character} = {}) {
  if (plan?.subject !== 'other') throw Error('仅非真人素材可直接导出。真人换角请在本机先去头补背景，核对结果后再生成。');
  const {goal, prompt, start, end, resolution, sound, shots} = plan;
  if (![start, end].every(Number.isFinite) || start < 0 || end - start < 3.99999 || end - start > 30.00001)
    throw Error('请选择连续 4–30 秒的动作片段。');
  if (![goal, prompt].every(x => typeof x === 'string' && x.trim()) || /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(prompt))
    throw Error('请填写复刻要求并检查提示词。');
  if (!['480p','720p'].includes(resolution) || !['silent','generate','original'].includes(sound))
    throw Error('请选择画质和声音方式。');
  if (!Array.isArray(shots) || !shots.length || shots.some(s => !Number.isFinite(s?.start) || !Number.isFinite(s?.end) || s.start < 0 || s.start >= s.end))
    throw Error('请先拆解并核对原片的分镜时间。');
  const selected = shots.filter(s => s.end > start && s.start < end)
    .map(s => ({start:Math.max(start, s.start), end:Math.min(end, s.end)}));
  if (!selected.length) throw Error('当前选段没有对应的分镜，请重新选择。');
  const name = await motionName(motion);
  const files = [[name, motion]], images = [];
  for (const [role, file] of [['product',product], ['character',character]]) {
    if (file == null) continue;
    const label = await imageName(file, role);
    files.push([label, file]);
    images.push(label);
  }
  if (product && character && product.size + character.size >= 46 * 1024 * 1024)
    throw Error('参考图合计过大，请压缩到 46 MB 以内。');
  // Only export reviewed fields and fixed asset names, never the original plan object.
  const review = {subject:'other', goal, prompt, start, end, resolution, sound, shots:selected, motion:name, images};
  const modes = {original:'生成时无声。请在本机保留原视频，生成后按选段时间配回原声。', silent:'生成无声画面。', generate:'由模型生成声音。'};
  const note = `# 拾序 · Hypit 复刻工程

选段为原片第 ${start} 至 ${end} 秒，画质为 ${resolution}。${modes[sound]}

1. 解压后播放 ${name}，对照 plan.json 核对动作、切点、提示词和参考图。如有真人面部，请停止并转到本机真人换角流程。
2. 在本机安装 Hypit，配置 Seedance 2.5 模型和账号，再打开 video.svrun。工程包不含账号凭据。
3. 付费前核片，确认素材、费用和使用权后再提交。本次导出未上传或生成视频。
`;
  return zip([...files, ['plan.json',JSON.stringify(review,null,2)], ['project.svml',project(review)],
    ['video.svrun','<?svml using="@hypit/markup/run@1"?><svrun version="1"><author source="./project.svml"/><target output="edit.video"/></svrun>'],
    ['package.json',JSON.stringify({name:'shixu-video',version:'1.0.0',private:true,type:'module',hypit:{project:true}},null,2)],
    ['说明.md',note]]);
}
