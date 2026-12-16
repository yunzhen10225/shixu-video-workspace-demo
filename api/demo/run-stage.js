import { metered } from '../../lib/center.mjs';
import { executeStage } from '../../lib/engine.mjs';

const rateBucket = new Map();
function allowIp(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${ip}:${day}`;
  const count = rateBucket.get(key) || 0;
  if (count >= 20) return false;
  rateBucket.set(key, count + 1);
  return true;
}

export default metered('stage',handler);
export async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
  if (!allowIp(ip)) {
    return res.status(429).json({ localLimit:true,error: '今日体验次数已达上限（20次/天），请明天再试。' });
  }
  return executeStage(req.body, res);
}
