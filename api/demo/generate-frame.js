import { metered } from '../../lib/center.mjs';
// Vercel Serverless Function: Composite real target-country scene base image + uploaded product photo into a first-frame image using Gemini native image generation
const frameBucket = new Map();
function allowFrameIp(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${ip}:${day}`;
  const count = frameBucket.get(key) || 0;
  if (count >= 8) return false;
  frameBucket.set(key, count + 1);
  return true;
}

async function fetchImageAsInlineData(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) return null;
  try {
    const resp = await fetch(url.trim(), {
      headers: { 'User-Agent': 'ShixuWorkspace/1.0' },
      signal: AbortSignal.timeout(6500)
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(ct)) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return null;
    return { mimeType: ct === 'image/jpg' ? 'image/jpeg' : ct, data: buf.toString('base64') };
  } catch {
    return null;
  }
}

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  return { mimeType, data: m[2] };
}

async function callGeminiImage({ apiKey, model, parts }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['IMAGE', 'TEXT']
    }
  };
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000)
  });
  const data = await resp.json();
  if (!resp.ok) {
    const err = new Error(data.error?.message || `Gemini 生图接口错误 (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  const candParts = data.candidates?.[0]?.content?.parts || [];
  let imagePart = null;
  let caption = '';
  for (const p of candParts) {
    if (p.inlineData?.data && !imagePart) {
      imagePart = p.inlineData;
    } else if (typeof p.text === 'string' && !p.thought) {
      caption += p.text;
    }
  }
  if (!imagePart) {
    throw new Error('模型未返回图片数据，请换一张清晰的实景图或产品图重试。');
  }
  return {
    dataUrl: `data:${imagePart.mimeType || 'image/png'};base64,${imagePart.data}`,
    usage:data.usageMetadata,
    caption: caption.trim()
  };
}

export default metered('frame',handler);
async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
  if (!allowFrameIp(ip)) {
    return res.status(429).json({ localLimit:true,error: '今日首帧合成次数已达上限（8张/天），请明天再试。' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: '尚未配置 GEMINI_API_KEY，请在 Vercel 环境变量中配置后重试。' });
  }

  const startedAt = Date.now();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const productTitle = String(body.productTitle || 'Consumer Product').trim();
  const market = String(body.market || 'United States').trim();
  const sceneName = String(body.sceneName || 'Authentic daily life scene').trim();
  const sceneDetails = String(body.sceneDetails || '').trim();
  const hookLine = String(body.hookLine || '').trim();

  try {
    const [sceneInline, productInline] = await Promise.all([
      fetchImageAsInlineData(body.sceneImageUrl),
      Promise.resolve(parseDataUrl(body.productImageDataUrl))
    ]);

    const parts = [];
    if (sceneInline) parts.push({ inlineData: sceneInline });
    if (productInline) parts.push({ inlineData: productInline });

    const roleGuide = sceneInline && productInline
      ? 'Image 1 is the REAL target-country background scene. Image 2 is the REAL product reference. Composite the exact product from Image 2 naturally into the real environment of Image 1.'
      : sceneInline
        ? `Image 1 is the REAL target-country background scene. Naturally place a realistic "${productTitle}" into this exact environment.`
        : productInline
          ? `Image 1 is the REAL product reference. Place this exact product naturally into an authentic, real-life ${market} scene: ${sceneName}.`
          : `Create a candid real-life vertical UGC video opening frame featuring "${productTitle}" in an authentic ${market} environment: ${sceneName}.`;

    const promptText = [
      roleGuide,
      `Target market aesthetic: ${market}. Scene context: ${sceneName}.`,
      sceneDetails ? `Authentic environment details to preserve: ${sceneDetails}.` : '',
      hookLine ? `Opening shot mood/action cue: ${hookLine}.` : '',
      'Requirements: Candid 9:16 vertical smartphone UGC shot, natural ambient daylight, realistic contact shadows and reflections, held by a real hand or resting naturally in use, zero studio/e-commerce white-background feel, NO text, NO captions, NO watermarks, NO logos overlaid.'
    ].filter(Boolean).join('\n');

    parts.push({ text: promptText });

    const candidates = [
      process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image',
      'gemini-2.0-flash-exp-image-generation'
    ];
    let result = null;
    let usedModel = '';
    let lastErr = null;
    for (const model of [...new Set(candidates)]) {
      try {
        result = await callGeminiImage({ apiKey, model, parts });
        usedModel = model;
        break;
      } catch (e) {
        lastErr = e;
        if (!/404|not found|not supported|unavailable/i.test(String(e.message || ''))) {
          throw e;
        }
      }
    }
    if (!result) throw lastErr || new Error('生图模型暂不可用');

    return res.status(200).json({
      ok: true,
      model: usedModel,
      usage: result.usage || null,
      used_scene_image: Boolean(sceneInline),
      used_product_image: Boolean(productInline),
      dataUrl: result.dataUrl,
      caption: result.caption,
      latency_ms: Date.now() - startedAt
    });
  } catch (err) {
    return res.status(500).json({ error: '未能完成首帧合成，请检查素材和模型服务状态。' });
  }
}
