// Tiny static file server for local play and tests.  node tools/serve.mjs [port]
// /api/scores runs the real leaderboard code against an in-memory database (cleared on restart).
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const port = +(process.argv[2] || 5173);
const { handle } = await import('../api/_board.js');
const { memoryRedis } = await import('./memredis.mjs');
const redis = memoryRedis();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain' };
http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/api/scores') {
      let body = '';
      for await (const c of req) { body += c; if (body.length > 4000) break; }
      const out = await handle({ method: req.method, body, ip: req.socket.remoteAddress }, redis);
      res.writeHead(out.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(out.body));
    }
    let f = normalize(join(root, p));
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    if ((await stat(f).catch(() => null))?.isDirectory()) f = join(f, 'index.html');
    const body = await readFile(f);
    res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log(`Dead Acre on http://localhost:${port}`));
