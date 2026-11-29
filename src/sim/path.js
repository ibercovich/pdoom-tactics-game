// Route finding on the tile grid: A* over tiles, then the route is pulled
// straight wherever a figure of the given radius can walk the direct line.
//
// w.block holds 0 = free, 1 = solid, 2 = a closed door that opens by itself
// for machines (solid for the player, free for machines).

const SQRT2 = Math.SQRT2;

let gScore = new Float32Array(0);
let came = new Int32Array(0);
let stamp = new Uint32Array(0);
let closed = new Uint32Array(0);
let stampN = 0;
const heap = [];

function heapPush(node, f) {
  let i = heap.length;
  heap.push(node, f);
  while (i > 0) {
    const p = ((i / 2 - 1) >> 1) * 2;
    if (heap[p + 1] <= f) break;
    heap[i] = heap[p];
    heap[i + 1] = heap[p + 1];
    i = p;
  }
  heap[i] = node;
  heap[i + 1] = f;
}

function heapPop() {
  const top = heap[0];
  const f = heap.pop();
  const node = heap.pop();
  const n = heap.length;
  if (n > 0) {
    let i = 0;
    for (;;) {
      let c = i * 2 + 2;
      if (c >= n) break;
      if (c + 2 < n && heap[c + 3] < heap[c + 1]) c += 2;
      if (heap[c + 1] >= f) break;
      heap[i] = heap[c];
      heap[i + 1] = heap[c + 1];
      i = c;
    }
    heap[i] = node;
    heap[i + 1] = f;
  }
  return top;
}

export function tileBlocked(w, i, j, robot) {
  if (i < 0 || j < 0 || i >= w.W || j >= w.H) return true;
  const b = w.block[j * w.W + i];
  return b === 1 || (b === 2 && !robot);
}

/** Can a disc of radius r stand at this point? */
export function pointFree(w, x, y, r, robot) {
  return (
    !tileBlocked(w, Math.floor(x - r), Math.floor(y - r), robot) &&
    !tileBlocked(w, Math.floor(x + r), Math.floor(y - r), robot) &&
    !tileBlocked(w, Math.floor(x - r), Math.floor(y + r), robot) &&
    !tileBlocked(w, Math.floor(x + r), Math.floor(y + r), robot)
  );
}

/** Can a disc of radius r be slid along the straight line between two points? */
export function walkLine(w, x0, y0, x1, y1, r, robot) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(d / 0.2));
  for (let s = 0; s <= n; s++) {
    const t = s / n;
    if (!pointFree(w, x0 + dx * t, y0 + dy * t, r, robot)) return false;
  }
  return true;
}

/** The free tile nearest to a point, searching outward in rings; null if none within `max`. */
export function nearestFree(w, x, y, robot, max = 4, fromX = x, fromY = y) {
  const ci = Math.floor(x);
  const cj = Math.floor(y);
  if (!tileBlocked(w, ci, cj, robot)) return { i: ci, j: cj };
  for (let r = 1; r <= max; r++) {
    let best = null;
    let bestD = Infinity;
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        if (tileBlocked(w, i, j, robot)) continue;
        // Prefer the tile closest to the target, then closest to where we are coming from.
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - y) * 4 + Math.hypot(i + 0.5 - fromX, j + 0.5 - fromY) * 0.01;
        if (d < bestD) {
          bestD = d;
          best = { i, j };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * A route as a list of points, not including the start. Returns null when
 * there is no way. opts.robot lets the route pass self-opening doors.
 */
export function findPath(w, x0, y0, x1, y1, opts = {}) {
  const robot = !!opts.robot;
  const r = opts.radius ?? 0.28;
  const W = w.W;
  const H = w.H;
  const N = W * H;
  if (gScore.length < N) {
    gScore = new Float32Array(N);
    came = new Int32Array(N);
    stamp = new Uint32Array(N);
    closed = new Uint32Array(N);
    stampN = 0;
  }
  let si = Math.floor(x0);
  let sj = Math.floor(y0);
  if (tileBlocked(w, si, sj, robot)) {
    const f = nearestFree(w, x0, y0, robot, 2);
    if (!f) return null;
    si = f.i;
    sj = f.j;
  }
  let exact = true;
  let gi = Math.floor(x1);
  let gj = Math.floor(y1);
  if (tileBlocked(w, gi, gj, robot)) {
    const f = nearestFree(w, x1, y1, robot, opts.snap ?? 3, x0, y0);
    if (!f) return null;
    gi = f.i;
    gj = f.j;
    exact = false;
  }
  const start = sj * W + si;
  const goal = gj * W + gi;
  const id = ++stampN;
  heap.length = 0;
  gScore[start] = 0;
  came[start] = -1;
  stamp[start] = id;
  heapPush(start, 0);
  let found = start === goal;
  while (heap.length && !found) {
    const cur = heapPop();
    if (closed[cur] === id) continue;
    closed[cur] = id;
    if (cur === goal) {
      found = true;
      break;
    }
    const ci = cur % W;
    const cj = (cur / W) | 0;
    const g = gScore[cur];
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (tileBlocked(w, ni, nj, robot)) continue;
        if (di && dj && (tileBlocked(w, ci + di, cj, robot) || tileBlocked(w, ci, cj + dj, robot))) continue;
        const n = nj * W + ni;
        if (closed[n] === id) continue;
        const ng = g + (di && dj ? SQRT2 : 1);
        if (stamp[n] === id && gScore[n] <= ng) continue;
        stamp[n] = id;
        gScore[n] = ng;
        came[n] = cur;
        const hx = Math.abs(ni - gi);
        const hy = Math.abs(nj - gj);
        heapPush(n, ng + Math.max(hx, hy) + (SQRT2 - 1) * Math.min(hx, hy));
      }
    }
  }
  if (!found) return null;

  const tiles = [];
  for (let n = goal; n !== -1; n = came[n]) tiles.push(n);
  tiles.reverse();
  const pts = tiles.map((n) => ({ x: (n % W) + 0.5, y: ((n / W) | 0) + 0.5 }));
  pts[0] = { x: x0, y: y0 };
  // End on the exact point asked for when a figure can stand there.
  if (exact && pointFree(w, x1, y1, r, robot)) {
    if (pts.length > 1) pts[pts.length - 1] = { x: x1, y: y1 };
    else pts.push({ x: x1, y: y1 });
  } else if (pts.length === 1) pts.push({ x: gi + 0.5, y: gj + 0.5 });

  // Pull the route straight.
  const out = [];
  let a = 0;
  while (a < pts.length - 1) {
    let b = pts.length - 1;
    while (b > a + 1 && !walkLine(w, pts[a].x, pts[a].y, pts[b].x, pts[b].y, r, robot)) b--;
    out.push(pts[b]);
    a = b;
  }
  return out;
}

export function pathLength(x, y, path) {
  let d = 0;
  for (const p of path) {
    d += Math.hypot(p.x - x, p.y - y);
    x = p.x;
    y = p.y;
  }
  return d;
}
