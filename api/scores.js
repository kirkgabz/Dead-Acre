// Vercel function for the leaderboard: GET /api/scores lists the top runs, POST /api/scores adds one.
// The Upstash Redis connection comes from environment variables that Vercel adds when you connect
// Upstash to the project (see the README). Nothing secret is in the code or the repository.
import { handle } from './_board.js';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

// Runs Redis commands through Upstash's REST pipeline in one request.
async function exec(commands) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error(`Upstash responded ${r.status}`);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}

export default async function handler(req, res) {
  if (!URL_ || !TOKEN) return res.status(503).json({ ok: false, error: 'The leaderboard database is not connected yet.' });
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const out = await handle({ method: req.method, body: req.body, ip }, exec);
  res.setHeader('Cache-Control', out.cache ? 'public, max-age=0, s-maxage=10, stale-while-revalidate=30' : 'no-store');
  return res.status(out.status).json(out.body);
}
