// Thin walls. A wall tile blocks the whole tile for the game's rules, but a
// room you look into reads badly when its walls are drawn a tile thick. A block
// marked `thin` is drawn as a slim panel through the middle of its tile,
// joining whichever neighbours are walls, and a door is drawn as a leaf between
// two posts in the same line. The ground on either side is painted with the
// neighbouring floor, so the floor runs up to the wall. Drawing only.

import { BLOCKS } from '../defs/tiles.js';

export const AE = 1; // an arm of wall toward +x
export const AW = 2; // toward -x
export const AS = 4; // toward +y
export const AN = 8; // toward -y

/**
 * arms: for each tile, which way a thin wall or door there runs (0 where there is neither).
 * doors: tile index -> { axis: 'x' | 'y', h } for every door.
 */
export function layoutWalls(level) {
  if (level._walls) return level._walls;
  const { W, H, json } = level;
  const arms = new Uint8Array(W * H);
  const doors = new Map();
  const doorAt = new Set();
  for (const e of json.entities) if (e.type === 'door') doorAt.add(Math.floor(e.y) * W + Math.floor(e.x));
  const inside = (i, j) => i >= 0 && j >= 0 && i < W && j < H;
  const def = (i, j) => (inside(i, j) ? BLOCKS[json.blocks[j][i]] || null : null);
  const joins = (i, j) => {
    if (!inside(i, j)) return false;
    if (doorAt.has(j * W + i)) return true;
    const d = def(i, j);
    return !!d && (!!d.thin || (d.shape === 'box' && !d.inset && d.h >= 0.6));
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const d = def(i, j);
      const isDoor = doorAt.has(k);
      if (!(d && d.thin) && !isDoor) continue;
      let m = (joins(i + 1, j) ? AE : 0) | (joins(i - 1, j) ? AW : 0) | (joins(i, j + 1) ? AS : 0) | (joins(i, j - 1) ? AN : 0);
      if (isDoor) {
        // A door runs straight through its tile, in line with the wall it is in.
        const axis = m & (AE | AW) ? 'x' : m & (AS | AN) ? 'y' : 'x';
        m = axis === 'x' ? AE | AW : AS | AN;
        const beside = axis === 'x' ? [def(i - 1, j), def(i + 1, j)] : [def(i, j - 1), def(i, j + 1)];
        const wall = beside.find((n) => n && (n.thin || n.shape === 'box'));
        doors.set(k, { axis, h: wall ? Math.min(wall.h, 1.6) : 1.5 });
      } else if (!m) m = AE | AW;
      arms[k] = m;
    }
  }
  level._walls = { arms, doors };
  return level._walls;
}

/**
 * The ground character to paint in one quarter of a thin wall's tile: the
 * floor of whatever lies on that side of the wall. (dx, dy) names the quarter.
 */
export function quarterGround(level, walls, i, j, dx, dy) {
  const { W, H, json } = level;
  const open = (a, b) => {
    if (a < 0 || b < 0 || a >= W || b >= H || walls.arms[b * W + a]) return null;
    const d = BLOCKS[json.blocks[b][a]];
    if (d && d.shape === 'box') return null;
    return json.ground[b][a];
  };
  const m = walls.arms[j * W + i];
  const alongX = !(m & (AS | AN));
  const alongY = !(m & (AE | AW));
  // Straight wall: the tile directly on that side. Corner or junction: the tile diagonally into the quarter.
  const order = alongX ? [[0, dy], [dx, dy]] : alongY ? [[dx, 0], [dx, dy]] : [[dx, dy], [dx, 0], [0, dy]];
  for (const [a, b] of order) {
    const g = open(i + a, j + b);
    if (g) return g;
  }
  return json.ground[j][i];
}
