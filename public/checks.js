// Pure preflight for both the Vercel handler and the browser. No media is inspected.
const text = value => String(value ?? '').normalize('NFKC').trim();
const list = value => Array.isArray(value) ? value : [];
const positive = n => Number.isFinite(Number(n)) && Number(n) > 0;
const dedupe = rows => [...new Set(rows)];
const spoken = line => /^(?:[（(\[]?(?:无口播|无旁白|无对白|无|静默|纯画面|仅环境音|无声|none|silent|no vo(?:iceover)?|n\/a)[)）\]]?|[-—]+)$/i.test(text(line)) ? '' : text(line);
const lineKey = s => text(s).toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
function countUnits(line) {
  // Count spoken English contractions as a single word. Character counts for CJK are descriptive only.
  const chars = Array.from(line).filter(ch => cjk.test(ch)).length;
  return chars + (line.replace(new RegExp(cjk, 'gu'), ' ').match(/\d+(?:[.,]\d+)*|[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu) || []).length;
}

function rateLimit(script, max) {
  const limits = [positive(max) ? Number(max) : 180];
  if (positive(script.max_wpm)) limits.push(Number(script.max_wpm));
  const constraints = text(script.constraints);
  const patterns = [
    /(\d{2,3})\s*(?:wpm\b|words?\s*(?:per|\/)\s*(?:min(?:ute)?s?)\b|(?:个)?(?:英文)?(?:单)?词\s*(?:\/|每)\s*分)/gi,
    /每分钟(?:最多|不超过|不高于|不超|控制在|限)?\s*(\d{2,3})\s*(?:个)?(?:英文)?(?:单)?词/g,
    /\bwpm\s*(?:[<≤:=]+|limit|max)?\s*(\d{2,3})\b/gi
  ];
  for (const re of patterns) for (const m of constraints.matchAll(re)) if (positive(m[1])) limits.push(Number(m[1]));
  return Math.min(...limits);
}

function millis(time) {
  const parts = time.replace(/(?:秒|s(?:ec(?:onds?)?)?)$/i, '').trim().replace(',', '.').split(':');
  if (parts.length > 3 || !/^\d+(?:\.\d{1,3})?$/.test(parts.at(-1))) return NaN;
  if (parts.slice(0,-1).some(x => !/^\d+$/.test(x)) || parts.slice(1).some(x => Number(x) >= 60)) return NaN;
  return Math.round(parts.reduce((sum, x) => sum * 60 + Number(x), 0) * 1000);
}
function interval(value) {
  const parts = text(value).replace(/^\[|\]$/g, '').split(/\s*(?:-->|[-–—~至到]|\bto\b)\s*/i);
  if (parts.length !== 2) return null;
  const [start, end] = parts.map(millis);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) return null;
  return {start, end};
}

// These are signals for review, never proof of a claim or of audience fit.
const topics = [
  ['收纳', /收纳|装袋|装回|塞进|塞回|折起|装包|折叠后|pack(?:ing)? (?:it |this )?(?:up|away)|\bbag\b|\bstorage\b/i],
  ['展开', /展开|搭建|组装|打开|开合|秒开|setup|set (?:it )?up|assembl|unfold|pop[s]? open/i],
  ['舒适', /舒适|坐感|久坐|腰|酸痛|支撑背部|comfort|lower back|sagging|back pain/i],
  ['稳定', /稳固|稳定|摇晃|防滑|防陷|下陷|sturd|stable|wobbl|slip/i],
  ['尺寸', /容量|尺寸|装得下|能否放下|尺寸适配|dimensions|will it fit|how big/i],
  ['价格', /价格|费用|便宜|划算|price|afford|save money/i]
];
function checkFocus(label, value, focus, warnings) {
  const wanted = topics.filter(([, re]) => re.test(focus));
  if (!wanted.length || wanted.some(([, re]) => re.test(value))) return;
  const other = topics.find(([, re]) => re.test(value));
  if (other) warnings.push(`${label}可能从「${wanted[0][0]}」转向「${other[0]}」。核对是否仍在测试同一个购买问题。`);
}
const digits = {一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const properties = [
  ['拉链', /拉链|拉锁|\b(?:zipper(?:s|ed)?|unzipp?ing|unzip|zip (?:it|the bag|up)|zips? (?:shut|closed))\b/i],
  ['抽绳', /抽绳|束口绳|\bdrawstrings?\b/i],
  ['肩带', /肩带|\bshoulder straps?\b/i],
  ['单手提起', /(?:单手|一只手).{0,5}(?:提起|提走|拎起|拎走)|(?:carry|lift|pick up).{0,16}one[- ]hand|one[- ]handed (?:carry|lift)/i],
  ['单手收纳', /(?:单手|一只手).{0,6}(?:收拢|收纳|折起|装袋|收椅|折叠)|one[- ]hand(?:ed)?.{0,8}\b(?:fold|pack)|\b(?:fold|pack).{0,14}one[- ]hand/i],
  ['单手展开', /(?:单手|一只手).{0,6}(?:打开|展开|秒开|一甩)|one[- ]hand(?:ed)?.{0,8}(?:open|setup|unfold)|(?:unfold|open).{0,14}one[- ]hand/i],
  ['快速展开', /(?<![零一二两三四五六七八九十\d])秒(?:开|展开)|瞬间.{0,4}(?:打开|展开)|(?:open|unfold)s? instantly|instant(?:ly)? (?:setup|open)/i],
  ['加宽脚垫', /加宽(?:的)?(?:脚垫|椅脚)|(?:extra[- ]wide|wider) (?:feet|foot\s*pads?)/i],
  ['加宽底座', /加宽(?:的)?底座|(?:extra[- ]wide|wider) base/i],
  ['防陷或防滑', /防陷|不陷入|不下陷|不会打滑|防滑|non[- ]slip|won['’]t sink/i],
  ['腰背支撑', /腰部.{0,6}支撑|腰背支撑|不塌腰|脊椎.{0,6}支撑|lumbar support|ergonomic support/i]
];
const questionOrLimit = /[?？]|待核|待补|待测|未核|未测|未实测|未知|不确定|未经|没有证据|是否|能否|可否|不承诺|不宣称|不保证|尚无|不具备|不能|严禁|不要|不可|无法|未确认|待确认|尚未|未提供|没有|并非|无拉链|无肩带|无抽绳|不带|不含|不配备|未配备|\b(?:unknown|unverified|not|never|cannot|can['’]t|without)\b/i;
const clauses = input => text(input).split(/[。!！;；，,\n]+|\.\s+|(?<=[?？])/u).filter(x => x && !questionOrLimit.test(x));
function measureSubject(clause, unit) {
  if (unit === '秒') {
    if (/收纳|装袋|装回|折起|折叠收|打包|\bpack|\bfold(?:s|ing)? (?:it )?(?:up|away)/i.test(clause)) return '收纳';
    if (/展开|打开|秒开|搭建|组装|\bopen|setup|set (?:it )?up|unfold/i.test(clause)) return '展开';
  }
  if (/^(?:kg|lb|g)$/.test(unit)) {
    if (/承重|负荷|承载|负重|capacity|hold|support/i.test(clause)) return '承重';
    if (/自重|重约|重量|净重|weigh/i.test(clause)) return '自重';
  }
  return '';
}
function quantities(clause) {
  const found = [];
  const pattern = /(\d+(?:\.\d+)?|(?<![一二两三四五六七八九十])[一二两三四五六七八九十]|\b(?:one|two|three|four|five|six|seven|eight|nine|ten))[-\s]*(秒|seconds?\b|s\b|千克|公斤|kg\b|克|g\b|磅|lbs?\b|pounds?\b|厘米|cm\b|毫米|mm\b|英寸|inch(?:es)?\b|%)/gi;
  for (const m of clause.matchAll(pattern)) {
    const n = digits[m[1].toLowerCase()] ?? Number(m[1]);
    const u = m[2].toLowerCase();
    const unit = /^(秒|s)/.test(u) ? '秒' : /^(公斤|千克|kg)/.test(u) ? 'kg' : /^(克|g)/.test(u) ? 'g' : /^(磅|lb|pound)/.test(u) ? 'lb' : /^(厘米|cm)/.test(u) ? 'cm' : /^(毫米|mm)/.test(u) ? 'mm' : u === '%' ? '%' : '英寸';
    const before = clause.slice(0,m.index);
    if (unit === '秒' && (/(?:前|第|镜头|剪辑|停留|保持|静止|定格|计时|视频|画面|等待|拍摄|预留|延时|停顿|稳|时长|hold|pause|wait|shot)\s*$/i.test(before) || /镜头|取景|延时|摄影|录制|分镜|转场/.test(clause) && !/搞定|即可|只需|就能|以内|不到/.test(clause))) continue;
    if (unit === 'mm' && /镜头|焦距|lens|focal/i.test(clause)) continue;
    const subject = measureSubject(clause,unit);
    if (unit === '秒' && !subject && /机位|拍|特写|近景|运镜|推镜|慢放|空镜|口播|字幕|景别|cut|show you/i.test(clause)) continue;
    found.push({subject, value:n + unit});
  }
  return found;
}
function checkClaims(parts, proof, errors, warnings) {
  const verified = clauses(proof);
  const numbers = verified.flatMap(quantities);
  const unsupported = new Map();
  const times = new Map();
  for (const [id, input] of parts) for (const clause of clauses(input)) {
    for (const {subject,value} of quantities(clause)) {
      const key = subject + value;
      if (!numbers.some(n => n.value === value && (!subject || n.subject === subject))) unsupported.set(key, unsupported.get(key) || id);
      if (subject && value.endsWith('秒')) {
        const recorded = times.get(subject);
        if (recorded && recorded.value !== value) {
          warnings.push(recorded.id + ' 与 ' + id + ' 的' + subject + '时间分别为 ' + recorded.value + ' 和 ' + value + '，请核对是否同一动作并统一口径。');
        } else times.set(subject,{id,value});
      }
    }
    for (const [key,re] of properties) {
      if (re.test(clause) && !verified.some(p => re.test(p))) unsupported.set(key, unsupported.get(key) || id);
    }
  }
  for (const [label,id] of unsupported) errors.push(`${id}「${label}」未匹配到已核实的商品事实。补充同款实测或规格依据，或改为待验证的提问。`);
  if (proof && parts.some(([,v])=>/\d|单手|加宽|支撑|承重|秒|\bseconds?\b/i.test(v))) {
    warnings.push('需人工核对每项参数的对象、条件和对应原片。数字或关键词一致不能验证实际性能。');
  }
}

export function checkScript(script, options = {}) {
  script = script || {};
  const errors = [], warnings = [], shots = [], ids = new Set(), claims = [];
  const raw = list(script.shots);
  const lines = raw.map(s => spoken(s?.voiceover));
  // A Chinese direction in one line should not disable timing checks on English shots.
  const cjkLanguage = /^(zh|ja|ko)(?:$|[-_])/i.test(options.language || script.language || '');
  const useChars = cjkLanguage || lines.some(l => cjk.test(l));
  const limit = cjkLanguage || !lines.some(l => l && !cjk.test(l)) ? null : rateLimit(script, options.max_wpm);
  const maximum = positive(options.max_duration_seconds) ? Number(options.max_duration_seconds) : null;
  const declared = Number(script.duration_seconds);
  if (!raw.length) errors.push('缺少分镜。请先生成带起止时间的脚本。');
  if (!positive(declared)) errors.push('请填写有效的脚本总时长。');
  if (maximum && declared > maximum) errors.push(`脚本标注 ${declared} 秒，超出任务要求的 ${maximum} 秒。`);
  if (useChars) warnings.push('含中日韩语。字数仅用于估算，未按英文语速判断，请按镜试读计时。');
  const speed = (count, seconds) => limit && seconds ? Math.ceil(count * 60 / seconds - 1e-7) : null;
  let last = 0, words = 0, valid = true;
  for (const [i,row] of raw.entries()) {
    const s = row || {}, id = text(s.id) || 'S' + (i + 1);
    if (ids.has(id.toLowerCase())) errors.push(`${id} 镜号重复，请分配不同镜号。`);
    ids.add(id.toLowerCase());
    const time = interval(s.time_range);
    if (!time) {
      errors.push(`${id} 起止时间无效。请按 0–3 秒的格式填写，结束必须晚于开始。`);
      valid = false;
    } else {
      if (time.start !== last) errors.push(i === 0 ? '首镜应从 0 秒开始。' : `${id} 与前镜${time.start > last ? '断档' : '重叠'}，应从 ${last / 1000} 秒开始。`);
      last = time.end;
    }
    const seconds = time ? (time.end - time.start) / 1000 : 0;
    if (seconds && s.duration_seconds != null && Math.round(Number(s.duration_seconds) * 1000) !== time.end - time.start) {
      errors.push(`${id} 的标注时长与起止时间不符，请统一为 ${seconds} 秒。`);
    }
    const count = countUnits(lines[i]), wpm = cjk.test(lines[i]) ? null : speed(count, seconds);
    words += count;
    shots.push({id, words:count, seconds, wpm});
    if (wpm && wpm > limit) errors.push(`${id} 的 ${count} 词需要 ${wpm} 词/分。按 ${limit} 词/分，${seconds} 秒最多留 ${Math.floor(seconds * limit / 60 + 1e-7)} 词。`);
    if (!text(s.visual)) warnings.push(`${id} 未写画面动作，补上主体和动作。`);
    if (s.sab_layer === 'A' && !text(s.visible_result)) warnings.push(`${id} 缺少观众能亲眼看到的结果。`);
    claims.push([id + ' 画面', s.visual], [id + ' 口播', lines[i]], [id + ' 可见结果', s.visible_result], [id + ' 音效', s.sfx]);
  }
  const seconds = valid ? last / 1000 : 0;
  const wpm = useChars ? null : speed(words,seconds);
  if (seconds && positive(declared) && Math.round(declared*1000) !== last) errors.push(`末镜结束于 ${seconds} 秒，与脚本标注的 ${declared} 秒不符。`);
  if (maximum && seconds > maximum && declared !== seconds) errors.push(`末镜超出 ${maximum} 秒的时长上限。`);
  if (wpm && wpm > limit) errors.push(`全片 ${words} 词，按 ${limit} 词/分至少需 ${Math.ceil(words * 600 / limit) / 10} 秒，超过当前 ${seconds} 秒。请删减口播。`);
  const hook = spoken(script.hook_line);
  if (hook) {
    const key = lineKey(lines[0]), label = lineKey(hook);
    if (!(key === label || key.startsWith(label + ' ') || (useChars && key.startsWith(label)))) errors.push('主开头与首镜口播不一致，请同步首句或注明纯画面开场。');
    if (limit && !cjk.test(hook) && shots[0]?.seconds > 3 && countUnits(hook) * 20 > limit) warnings.push('主开头按当前语速超过 3 秒，建议提前说出核心问题。');
    checkFocus('主开头', hook, options.focus, warnings);
  } else if (lines[0]) warnings.push('未单列主开头，请核对首句。');
  for (const [i,v] of list(script.hook_ab_variants).entries()) {
    const label = text(v?.label) || `备选开头 ${i+1}`;
    const line = spoken(v?.hook_line);
    if (!line) continue;
    const span = Math.min(3,shots[0]?.seconds || 3);
    if (!cjk.test(line) && speed(countUnits(line),span) > limit) warnings.push(`${label}超出 ${span} 秒的口播容量，采用前请缩短。`);
    checkFocus(label, line, options.focus, warnings);
  }
  if (text(options.focus) && !raw.some(s => text(s?.objection))) warnings.push('请指出哪一镜、哪个动作回应了选定的购买顾虑。');
  claims.push(['卖点',script.sab?.product_action],['用户利益',script.sab?.user_benefit],['片尾',script.cta_line]);
  checkClaims(claims,options.proof,errors,warnings);
  return {ok:!errors.length, errors:dedupe(errors), warnings:dedupe(warnings), shots, words, seconds, wpm, limit};
}

export function checkProduction(production, script, options = {}) {
  const report = checkScript(script,options);
  const {errors,warnings} = report;
  const lines = list(production?.sections).flatMap(sec=>list(sec?.bullets).map(text)).filter(Boolean);
  if (!lines.length) errors.push('缺少制作明细，请逐镜补齐拍摄动作与素材分工。');
  const full = lines.join('\n');
  // A production instruction can introduce an unsupported mechanism even when the script is clean.
  for (const line of lines) {
    if (!/拉链|拉锁|抽绳|束口绳|肩带|zipper|zip it|drawstring|shoulder strap/i.test(line)) continue;
    const missing = [];
    checkClaims([['制作单',line]], options.proof, missing, []);
    errors.push(...missing.filter(msg=>/「(?:拉链|抽绳|肩带)」/.test(msg)));
  }
  const live = /(?<!无需|不用|没有|缺少|不做|无|不)实拍|真人拍摄|现场拍摄|实录|原片|live[- ]action|real footage/i;
  const ai = /\bAI\b|生成图|合成|垫图/i;
  if (!live.test(full)) warnings.push('请注明哪些商品动作需实拍，或说明为何本片无需实拍。');
  if (!ai.test(full)) warnings.push('未说明生成画面的使用范围。纯实拍时可标注不使用 AI。');
  for (const [i,shot] of report.shots.entries()) {
    const escaped = shot.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const marker = new RegExp('(?:^|[^a-z0-9])(?:'+escaped+'|第\\s*'+(i+1)+'\\s*镜|镜头\\s*'+(i+1)+')(?![a-z0-9])','i');
    const rows = lines.filter(l=>marker.test(l));
    if (!rows.length) { errors.push(`制作单缺少 ${shot.id}，请用同一镜号标出拍摄要求。`); continue; }
    const original = interval(script.shots[i]?.time_range);
    const instructions = rows.map(row => row.slice(row.match(marker).index).replace(marker, ''));
    const cue = /^[\s:：\[【(]*(\d[\d:.]*\s*(?:s|秒)?\s*[-~–—至]\s*\d[\d:.]*\s*(?:s|秒)?)/i;
    if (!instructions.some(line => /\p{L}/u.test(line.replace(cue, '')))) {
      warnings.push(`${shot.id} 提到了镜号，请补充该镜的主体和拍摄动作。`);
    }
    for (const instruction of instructions) {
      const match = instruction.match(cue);
      if (!match) continue;
      const planned = interval(match[1]);
      if (!planned || (original && (planned.start !== original.start || planned.end !== original.end))) {
        errors.push(`${shot.id} 制作单时间与脚本不一致，按同一版分镜更新。`);
      }
    }
    if (script.shots[i]?.sab_layer === 'A' && !rows.some(l=>live.test(l))) {
      warnings.push(`${shot.id} 未明确实拍分工。确认商品操作和性能由同款实拍证明，生成画面只作辅助。`);
    }
  }
  for (const [pattern,advice] of [
    [/构图|对焦|九宫格|居中|防抖|稳定机位|三脚架|支架|稳镜/, '补充构图、对焦及开拍前防抖要求。'],
    [/打光|补光|环境光|自然光|侧光|漫反射/, '注明环境光与是否需要局部补光。'],
    [/场景|背景|置景|道具|生活痕迹/, '核对本地环境和随手道具是否符合真实使用场景。'],
    [/配音|气口|语气|停顿|试读|无口播/, '核对配音重音与多余停顿。'],
    [/切镜|节奏|有效画面|动作完成|信息点/, '补充切镜与有效画面安排，保留完整的关键动作。']
  ]) if (!pattern.test(full)) warnings.push(advice);
  const density = full.match(/(\d+)\s*秒内?[^。\n]{0,15}?(\d+)\s*个(?:核心)?有效画面/);
  if (density && Number(density[1]) !== report.seconds) warnings.push(`节奏说明按 ${density[1]} 秒规划，脚本实际为 ${report.seconds} 秒，请统一。`);
  if (density && Number(density[2]) < Number(density[1]) * 15/20) warnings.push('有效画面偏少。20 秒 15–17 个信息点仅作节奏参考，请逐镜标注画面变化，不要切断关键证明动作。');
  warnings.push('仅检查文字制作单。成片仍须人工看原片、听配音，核对动作、商品和剪辑连续性。');
  return {...report, ok:!errors.length, errors:dedupe(errors), warnings:dedupe(warnings)};
}
