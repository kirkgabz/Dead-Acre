// Grid pathfinding: A* for soldiers, Dijkstra flow fields for zombies.

const SQRT2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

class Heap { // min-heap of node indices keyed by an external score array
  constructor(score) { this.a = []; this.s = score; }
  get size() { return this.a.length; }
  push(n) { const a = this.a, s = this.s; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (s[a[p]] <= s[a[i]]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, s = this.s, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && s[a[l]] < s[a[m]]) m = l; if (r < a.length && s[a[r]] < s[a[m]]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; }
    }
    return top;
  }
}

// pass(i) -> boolean for traversable tiles. The goal may be impassable (stations).
export function astar(W, H, pass, start, goal, maxIter = 20000) {
  if (start === goal) return [goal];
  const N = W * H, g = new Float32Array(N).fill(Infinity), f = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const gx = goal % W, gy = (goal / W) | 0;
  const h = (i) => { const dx = Math.abs(i % W - gx), dy = Math.abs(((i / W) | 0) - gy); return dx + dy + (SQRT2 - 2) * Math.min(dx, dy); };
  const open = new Heap(f);
  g[start] = 0; f[start] = h(start); open.push(start);
  let best = start, bestH = h(start), it = 0;
  while (open.size && it++ < maxIter) {
    const cur = open.pop();
    if (closed[cur]) continue;
    if (cur === goal) break;
    closed[cur] = 1;
    const cx = cur % W, cy = (cur / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + DX[k], ny = cy + DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (closed[n]) continue;
      if (n !== goal && !pass(n)) continue;
      if (k >= 4 && (!pass(cy * W + nx) || !pass(ny * W + cx))) continue; // no corner cutting
      const ng = g[cur] + (k >= 4 ? SQRT2 : 1);
      if (ng < g[n]) { g[n] = ng; from[n] = cur; const hh = h(n); f[n] = ng + hh; open.push(n); if (hh < bestH) { bestH = hh; best = n; } }
    }
  }
  let end = from[goal] >= 0 || goal === start ? goal : best; // unreachable: get as close as possible
  const path = [];
  for (let c = end; c !== -1 && c !== start; c = from[c]) path.push(c);
  path.reverse();
  return path;
}

// Line walk between tile centres: true if every tile on the line passes.
export function lineClear(W, pass, x0, y0, x1, y1, T) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), steps = Math.ceil(d / (T * 0.35));
  for (let s = 1; s < steps; s++) {
    const x = x0 + dx * s / steps, y = y0 + dy * s / steps;
    const i = ((y / T) | 0) * W + ((x / T) | 0);
    if (!pass(i)) return false;
  }
  return true;
}

// Remove redundant waypoints (string pulling). pts in pixels.
export function smooth(W, pass, pts, T) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  let a = 0;
  while (a < pts.length - 1) {
    let b = pts.length - 1;
    while (b > a + 1 && !lineClear(W, pass, pts[a][0], pts[a][1], pts[b][0], pts[b][1], T)) b--;
    out.push(pts[b]); a = b;
  }
  return out;
}

// Dijkstra flow field. cost(i) -> entry cost multiplier or Infinity. sources: [[idx, d0], ...]
export function flowField(W, H, cost, sources) {
  const N = W * H, dist = new Float32Array(N).fill(Infinity), heap = new Heap(dist);
  for (const [i, d0] of sources) { if (d0 < dist[i]) { dist[i] = d0; heap.push(i); } }
  const done = new Uint8Array(N);
  while (heap.size) {
    const cur = heap.pop();
    if (done[cur]) continue; done[cur] = 1;
    const cx = cur % W, cy = (cur / W) | 0, dc = dist[cur];
    for (let k = 0; k < 8; k++) {
      const nx = cx + DX[k], ny = cy + DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (done[n]) continue;
      const c = cost(n);
      if (c === Infinity) continue;
      if (k >= 4 && (cost(cy * W + nx) === Infinity || cost(ny * W + cx) === Infinity)) continue;
      const nd = dc + c * (k >= 4 ? SQRT2 : 1);
      if (nd < dist[n]) { dist[n] = nd; heap.push(n); }
    }
  }
  return dist;
}

export const NB_DX = DX, NB_DY = DY;
