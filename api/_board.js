// Leaderboard rules, shared by the Vercel function (api/scores.js), the local dev server and the tests.
// Files in api/ that start with "_" are not deployed as functions of their own.
//
// Storage is one Redis sorted set: each member is a run's entry as JSON, scored by its points.
// Only the best LIMIT runs are kept.
import { checksum } from '../src/sim/save.js';

export const KEY = 'deadacre:board';
export const LIMIT = 500;       // runs kept on the board
export const SHOW = 100;        // runs sent to the game
export const RATE = 20;         // submissions per IP per hour
const DAY = 86400000;

const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
// UTC dates, as the game writes them; a run may end shortly before midnight and be sent after it
const recent = (s, now) => { const t = Date.parse(s); return t <= now + DAY && t >= now - 2 * DAY; };

// Returns { entry } with a clean copy of the run, or { error } saying why it was refused.
export function checkEntry(e, now = Date.now()) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return { error: 'No score was sent.' };
  if (typeof e.name !== 'string') return { error: 'The name is missing.' };
  const name = e.name.replace(/[\u0000-\u001f\u007f<>`]/g, '').trim();
  if (!name || name.length > 24) return { error: 'The name must be 1 to 24 characters.' };
  if (!int(e.days, 100000) || !int(e.kills, 100000000) || !int(e.score, 1000000000) || !int(e.seed, 4294967295)) return { error: 'The numbers in this score are not valid.' };
  if (e.mode !== 'endless' && e.mode !== 'daily') return { error: 'Unknown game mode.' };
  const daily = e.mode === 'daily' ? e.daily : '';
  if (e.mode === 'daily' && !(isDate(daily) && recent(daily, now))) return { error: 'This daily challenge is not current.' };
  if (!isDate(e.date) || !recent(e.date, now)) return { error: 'This score is too old to submit.' };
  if (e.sum !== checksum(e)) return { error: 'This score was changed after the game ended.' };
  // score = days*100 + kills*2 + rescued*20 + bosses*500 + milestones*50 (src/sim/sim.js):
  // this cap allows about 10 rescues a day plus a boss every week
  if (e.score > e.days * 400 + e.kills * 2 + 5000) return { error: 'This score is higher than the game allows.' };
  return { entry: { name, days: e.days, kills: e.kills, score: e.score, seed: e.seed, mode: e.mode, daily: daily || '', date: e.date } };
}

// exec(commands) runs Redis commands in one round trip and returns their results in order.
export async function topEntries(exec, n = SHOW) {
  const [members] = await exec([['ZREVRANGE', KEY, 0, n - 1]]);
  const out = [];
  for (const m of members || []) { try { out.push(JSON.parse(m)); } catch {} }
  return out;
}

export async function submitEntry(exec, raw, ip = 'unknown', now = Date.now()) {
  const rl = `deadacre:rl:${ip}`;
  const [count] = await exec([['INCR', rl]]);
  if (count === 1) await exec([['EXPIRE', rl, 3600]]);
  if (count > RATE) return { status: 429, body: { ok: false, error: 'Too many scores from this connection. Try again in an hour.' } };

  const { entry, error } = checkEntry(raw, now);
  if (error) return { status: 400, body: { ok: false, error } };
  const member = JSON.stringify(entry);
  const [added, , rank] = await exec([
    ['ZADD', KEY, entry.score, member],
    ['ZREMRANGEBYRANK', KEY, 0, -(LIMIT + 1)],
    ['ZREVRANK', KEY, member],
  ]);
  const place = rank == null ? null : rank + 1;
  if (!added) return { status: 200, body: { ok: true, rank: place, entry, message: 'This score is already on the board.' } };
  return { status: 200, body: { ok: true, rank: place, entry, message: place ? `Rank #${place}` : `Saved, but the board keeps only the top ${LIMIT}.` } };
}

// One request in, one response out. req: { method, body (object or JSON string), ip }.
export async function handle(req, exec) {
  try {
    if (req.method === 'GET') return { status: 200, cache: true, body: { entries: await topEntries(exec), updated: new Date().toISOString() } };
    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') {
        if (body.length > 2000) return { status: 413, body: { ok: false, error: 'Too much data.' } };
        try { body = JSON.parse(body); } catch { return { status: 400, body: { ok: false, error: 'Could not read the score.' } }; }
      }
      return await submitEntry(exec, body, req.ip);
    }
    return { status: 405, body: { ok: false, error: 'Use GET or POST.' } };
  } catch (err) {
    console.error('leaderboard', err);
    return { status: 503, body: { ok: false, error: 'The leaderboard is unavailable right now.' } };
  }
}
