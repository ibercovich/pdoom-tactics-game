// A long shed can overlap a guard at either end of its front wall. Sorting by
// its centre alone cannot put both guards in front and the rear crane behind.
// Treat its whole base as one tile in the painter's order. A footprint follows
// every tile along its north and west sides, including another whole footprint.
import { BLOCKS } from '../defs/tiles.js';

export function footprintDepth(level, paintedBases = []) {
  const { W, H, json } = level;
  const bases = [...paintedBases];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const def = BLOCKS[json.blocks[y][x]];
    if (def?.span && def.vis === 2) bases.push({ x, y, w: def.span[0], h: def.span[1] });
  }
  if (!bases.some(b => Math.max(b.w, b.h) > 4)) return null;
  const owners = new Array(W * H);
  for (const b of bases) {
    for (let y = b.y; y < Math.min(H, b.y + b.h); y++) {
      for (let x = b.x; x < Math.min(W, b.x + b.w); x++) owners[y * W + x] = b;
    }
  }
  const ranks = new Float64Array(W * H);
  function rank(x, y) {
    if (x < 0 || y < 0) return 0;
    const base = owners[y * W + x];
    const i = base?.x ?? x, j = base?.y ?? y;
    const k = j * W + i;
    if (ranks[k]) return ranks[k];
    const w = base?.w ?? 1, h = base?.h ?? 1;
    ranks[k] = i + j + (w + h) / 2;
    for (let a = i; a < Math.min(i + w, W); a++) ranks[k] = Math.max(ranks[k], rank(a, j - 1) + 1);
    for (let b = j; b < Math.min(j + h, H); b++) ranks[k] = Math.max(ranks[k], rank(i - 1, b) + 1);
    return ranks[k];
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rank(x, y);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    if (i < 0 || j < 0 || i >= W || j >= H) return x + y;
    const base = owners[j * W + i];
    return base ? ranks[base.y * W + base.x] : ranks[j * W + i] + (x - i) + (y - j) - 1;
  };
}
