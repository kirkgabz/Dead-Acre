// Leaderboard tests: the checks and storage in api/_board.js, run against an in-memory Redis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, checkEntry, LIMIT, RATE } from '../api/_board.js';
import { memoryRedis } from '../tools/memredis.mjs';
import { checksum } from '../src/sim/save.js';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const run = (o = {}) => { const e = { name: 'Ada', days: 12, kills: 340, score: 1880, seed: 12345, mode: 'endless', daily: '', date: '2026-12-08', ...o }; e.sum = o.sum ?? checksum(e); return e; };
let ipN = 0;
const post = (exec, body, ip = 'ip' + ipN++) => handle({ method: 'POST', body: JSON.stringify(body), ip }, exec);

test('a valid run is accepted and cleaned', () => {
  const { entry, error } = checkEntry(run({ name: '  <Ada>`  ' }), NOW);
  assert.equal(error, undefined);
  assert.deepEqual(entry, { name: 'Ada', days: 12, kills: 340, score: 1880, seed: 12345, mode: 'endless', daily: '', date: '2026-12-08' });
});

test('bad runs are refused', () => {
  const refuse = (e) => assert.ok(checkEntry(e, NOW).error, JSON.stringify(e));
  refuse(null);
  refuse(run({ name: '' }));
  refuse(run({ name: 'x'.repeat(25) }));
  refuse(run({ days: -1 }));
  refuse(run({ kills: 1.5 }));
  refuse(run({ mode: 'god' }));
  refuse({ ...run(), score: 1890 });                   // edited after the checksum
  refuse(run({ score: 12 * 400 + 340 * 2 + 5001 }));  // above what the game can give
  refuse(run({ date: '2026-11-01' }));                 // too old
  refuse(run({ date: '2027-01-01' }));                 // in the future
  refuse(run({ mode: 'daily', daily: '2026-10-01' })); // old daily challenge
  assert.equal(checkEntry(run({ mode: 'daily', daily: '2026-12-08' }), NOW).error, undefined);
});

test('scores are stored, ranked, and listed best first', async () => {
  const exec = memoryRedis();
  const today = new Date().toISOString().slice(0, 10);
  const a = await post(exec, run({ name: 'Low', score: 500, date: today }));
  const b = await post(exec, run({ name: 'High', score: 3000, date: today }));
  assert.equal(a.status, 200); assert.equal(a.body.rank, 1);
  assert.equal(b.body.rank, 1);
  const again = await post(exec, run({ name: 'High', score: 3000, date: today }));
  assert.match(again.body.message, /already/);
  const list = await handle({ method: 'GET' }, exec);
  assert.deepEqual(list.body.entries.map((e) => e.name), ['High', 'Low']);
  const bad = await post(exec, run({ name: 'Cheat', score: 99999999, date: today }));
  assert.equal(bad.status, 400);
  assert.equal((await post(exec, 'not json')).status, 400);
  assert.equal((await handle({ method: 'DELETE' }, exec)).status, 405);
});

test(`the board keeps only the best ${LIMIT}`, async () => {
  const exec = memoryRedis();
  const today = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < LIMIT + 20; i++) await post(exec, run({ name: 'P' + i, days: 10, kills: 0, score: 1000 + i, seed: i, date: today }));
  const [size] = await exec([['ZCARD', 'deadacre:board']]);
  assert.equal(size, LIMIT);
  const list = (await handle({ method: 'GET' }, exec)).body.entries;
  assert.equal(list[0].score, 1000 + LIMIT + 19);
});

test('one connection cannot flood the board', async () => {
  const exec = memoryRedis();
  const today = new Date().toISOString().slice(0, 10);
  let last;
  for (let i = 0; i <= RATE; i++) last = await post(exec, run({ seed: i, date: today }), 'same-ip');
  assert.equal(last.status, 429);
});

test('a broken database gives a clear error, not a crash', async () => {
  const out = await handle({ method: 'GET' }, async () => { throw new Error('down'); });
  assert.equal(out.status, 503);
});
