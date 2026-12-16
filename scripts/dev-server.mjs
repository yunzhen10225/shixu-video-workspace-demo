import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import scoreHandler from '../api/demo/score.js';
import stageHandler from '../api/demo/run-stage.js';
import frameHandler from '../api/demo/generate-frame.js';
import centerHandler from '../api/demo/center.js';
const handlers = new Map([['/api/demo/score',scoreHandler],['/api/demo/run-stage',stageHandler],
  ['/api/demo/generate-frame',frameHandler],['/api/demo/center',centerHandler]]);

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PUBLIC_DIR = join(ROOT, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8'
};

const port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (handlers.has(url.pathname)) {
    req.query = Object.fromEntries(url.searchParams);
    let raw = '';
    for await (const chunk of req) raw += chunk;
    req.body = raw;
    res.status = code => { res.statusCode = code; return res; };
    res.json = obj => { res.end(JSON.stringify(obj)); return res; };
    return handlers.get(url.pathname)(req, res);
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const file = join(PUBLIC_DIR, rel);
  if (existsSync(file) && statSync(file).isFile()) {
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    return res.end(readFileSync(file));
  }
  res.writeHead(404);
  res.end('Not Found');
}).listen(port, '127.0.0.1', () => {
  console.log(`Shixu Demo preview running at http://127.0.0.1:${port}`);
});
