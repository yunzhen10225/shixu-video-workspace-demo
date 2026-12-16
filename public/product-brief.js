// Both the workspace and Feishu preview these same fields before starting a product.
const markets = [
  [/美国|美区|\bUSA?\b/i, '美国'], [/英国|英区|\bUK\b/i, '英国'],
  [/日本|日区|\bJP\b/i, '日本'], [/韩国|韩区|\bKR\b/i, '韩国'],
  [/中国大陆|国内|中国|\bCN\b/i, '中国大陆'], [/欧洲|\bEU\b/i,'欧洲'],
  [/东南亚|\bSEA\b/i,'东南亚'], [/中东|\bMENA\b/i,'中东'],
  [/加拿大|澳大利亚|澳洲|德国|法国|意大利|西班牙(?!语)|巴西|墨西哥|印尼|印度尼西亚|越南|泰国|马来西亚|菲律宾|新加坡|阿联酋|沙特/]
];
const platforms = [
  [/\b(?:tik\s*tok|tk)\b/i, 'TikTok'], [/\b(?:instagram|ins|ig|reels)\b/i, 'Instagram'],
  [/\b(?:youtube|yt|shorts)\b/i, 'YouTube'], [/\btwitter\b|平台\s*:?\s*X\b/i, 'X'], [/抖音|小红书|快手/]
];
const languages = [
  [/中文|汉语|普通话|\bzh-CN\b/i, 'zh-CN'], [/英文|英语|\ben-US\b/i, 'en-US'],
  [/日语|日文|\bja-JP\b/i, 'ja-JP'], [/韩语|韩文|\bko-KR\b/i, 'ko-KR'],
  [/西班牙语|西语/, 'es-ES'], [/德语|德文/, 'de-DE'], [/法语|法文/, 'fr-FR']
];
function findOption(text, options) {
  for (const [pattern, value] of options) {
    const match = text.match(pattern);
    if (match) return value || match[0];
  }
}

const product = /^(?:我(?:们)?(?:有|想推|准备上|要上|的|这次)?|这是)?(?:[一这][个款件种])?新(?:产)?品(?!牌)(?:名称|名)?\s*(?:叫做|叫|是|为)?[:\s]*/;
const research = /(?:先)?(?:做|跑)?(?:一下|个|一份)?(?:市场|需求|用户|竞品)?(?:调研|研究)/;
const script = /脚本|分镜|口播文案/;
const writing = /(?:写|起草|生成|出|做|创作|给)[^,。!?\n]{0,24}(?:脚本|分镜|口播文案)/;
const limited = /(?:不要|不用|不必|无需|不需要|别|先不|只要|只需|仅需|只|仅|暂不)(?:给我|帮我|先|做|写|出|生成|进行|再|\s)*(?:市场|需求|用户|竞品)?(?:调研|研究|脚本|分镜|口播文案)/;
const query = /^(?:查询|查看|打开|找出|看看|搜索|什么是|如何|怎么)|(?:已有|现有|上次的?|之前的?)(?:作品|任务|脚本)|在哪一步|进度如何|[?吗]$/;
const missingName = /^(?:新品|新产品|产品|商品|它|这|这个|这款|待定|未知|市场|平台|未命名|脚本|我的作品|这条作品|定义|进度|列表|先|请|先帮我|先给我)$|^(?:怎么|如何|什么|有哪些|能否|帮我|请|查一下|查看|查询|https?:\/\/)/;
const separator = /[,。;、\n]|面向|主打|目标市场|发布平台|(?:市场|平台|时长|语言)\s*:|\s+(?:(?:美国|英国|日本|韩国|美区|英区|日区|韩区)(?=\s|$)|tiktok|instagram|youtube|\d+\s*(?:秒|s\b))/i;

function productTitle(input, declared) {
  let subject = input.replace(product, '').replace(/^(?:给|为|针对|关于)\s*/, '');
  if (!declared) subject = subject.replace(/^(?:先)?(?:做)?(?:调研|研究)(?:一下)?[\s:]+/, '');
  const name = subject.split(separator,1)[0].split(research,1)[0].split(writing,1)[0];
  return name.replace(/(?:帮我|请|先去|先|做|跑)\s*$/, '').trim()
    .replace(/^(?:[一这][个款件种])?\s*[「“"《]?|[」”"》]$/g, '').trim();
}

export function parseProductRequest(text) {
  if (typeof text !== 'string') return null;
  // Evidence stays verbatim in the brief. Links and quoted reviews are not instructions.
  const input = text.trim().normalize('NFKC')
    .split(/(?:^|[\r\n。;])\s*(?:商品页|产品页|商品链接|用户评论|买家评论|评论原文|参考来源|参考链接|证据|资料)\s*[:\s]/i,1)[0]
    .replace(/https?:\/\/\S+/gi, '')
    .trim().replace(/^(?:请)?(?:帮我|麻烦你)?\s*/, '');
  if (query.test(input) || limited.test(input)) return null;

  const declared = product.test(input);
  const wantsResearch = research.test(input), wantsScript = script.test(input);
  if (wantsResearch !== wantsScript || (wantsScript && !writing.test(input)) || (!declared && !wantsResearch)) return null;

  // Isolate a name rather than forwarding a whole instruction as the product title.
  const title = productTitle(input,declared);
  if (!/[\p{L}\p{N}]/u.test(title) || title.length > 120 || missingName.test(title)) return null;

  const market = findOption(input.match(/(?:市场(?!调研|研究)|面向)\s*:?\s*([^,。;\n]+)/)?.[1] || input, markets) || '美国';
  const platform = findOption(input.match(/平台\s*:?\s*[^,。;\n]+/)?.[0] || input, platforms) || 'TikTok';
  const language = findOption(input, languages) || ({日本:'ja-JP', 韩国:'ko-KR', 中国大陆:'zh-CN'})[market] || 'en-US';
  const duration = Number(input.match(/(\d+)\s*(?:秒|s(?:ec(?:onds?)?)?\b)/i)?.[1] || 15);
  const wpm = Number(input.match(/(\d+)\s*(?:wpm\b|词\s*\/\s*分)/i)?.[1] || 180);
  if (duration < 1 || duration > 180 || wpm < 60 || wpm > 220) return null;
  return {title, brief:text, market, platform, creative_requirements:{language, max_duration_seconds:duration, max_wpm:wpm}};
}
