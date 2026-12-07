// In-memory stand-in for the few Redis commands the leaderboard uses (api/_board.js).
// Used by the local dev server and the tests, so neither needs a real database.
export function memoryRedis() {
  const sets = new Map(), nums = new Map();
  const zset = (k) => { if (!sets.has(k)) sets.set(k, new Map()); return sets.get(k); };
  // ascending by score, then by member, as Redis orders a sorted set
  const asc = (k) => [...zset(k)].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[0]);
  // inclusive start..stop with negative indexes counted from the end; empty when they cross, like Redis
  const range = (list, a, b) => {
    const n = list.length;
    a = Math.max(0, a < 0 ? n + a : a); b = Math.min(n - 1, b < 0 ? n + b : b);
    return a > b ? [] : list.slice(a, b + 1);
  };
  const run = ([cmd, k, ...a]) => {
    switch (String(cmd).toUpperCase()) {
      case 'INCR': nums.set(k, (nums.get(k) || 0) + 1); return nums.get(k);
      case 'EXPIRE': return nums.has(k) ? 1 : 0;
      case 'ZADD': { const z = zset(k), had = z.has(a[1]); z.set(a[1], +a[0]); return had ? 0 : 1; }
      case 'ZREMRANGEBYRANK': { const gone = range(asc(k), +a[0], +a[1]); for (const m of gone) zset(k).delete(m); return gone.length; }
      case 'ZREVRANK': { const i = asc(k).reverse().indexOf(a[0]); return i < 0 ? null : i; }
      case 'ZREVRANGE': return range(asc(k).reverse(), +a[0], +a[1]);
      case 'ZCARD': return zset(k).size;
      default: throw new Error('memredis: unsupported ' + cmd);
    }
  };
  return async (commands) => commands.map(run);
}
