// How buildings are dressed. A level only says "building here" (H), "tower
// here" (K) or "hall here" (J), tile by tile. For drawing, each solid mass of
// one kind is cut into lots, and every lot becomes a building of its own: a
// number of storeys, a facade style, a roof with a parapet and things standing
// on it. None of this touches the game's rules: what blocks sight and movement
// is still decided by the tile alone.

import { BLOCKS } from '../defs/tiles.js';
import { hash2 } from '../sim/util.js';

export const STOREY = 2; // tiles of height per storey

/**
 * storeys: the choices for how many a lot has. crown: the band above the top
 * storey (parapet wall, plant floor). parapet: how far the roof sits below the
 * top of the walls. lotW / lotD: how wide and deep a lot may be.
 * A style names the textures of its ground floor and upper floors; `fallback`
 * is used while that art does not exist.
 */
export const KINDS = {
  H: {
    storeys: [2, 2, 3], crown: 0.4, parapet: 0.3, lotW: [3, 5], lotD: [4, 6],
    styles: [
      { base: 'fa_brick_base', upper: 'fa_brick_upper', crown: 'wall_brick', roof: 'roof_gravel', fallback: 'facade', coping: '#5d5f62', balcony: true },
      { base: 'fa_concrete_base', upper: 'fa_concrete_upper', crown: 'wall_concrete', roof: 'roof_concrete', fallback: 'facade', coping: '#66707a' },
      { base: 'fa_stucco_base', upper: 'fa_stucco_upper', crown: 'wall_concrete', roof: 'roof_gravel', fallback: 'facade', coping: '#59645f' },
    ],
  },
  K: {
    storeys: [3, 4], crown: 1, parapet: 0.3, lotW: [3, 4], lotD: [3, 4],
    styles: [{ base: 'fa_tower_base', upper: 'fa_tower_upper', crown: null, roof: 'roof_metal', fallback: 'facade_tower', coping: '#3d4a58', tower: true }],
  },
  J: {
    storeys: [1], crown: 0.8, parapet: 0.14, lotW: [6, 9], lotD: [99, 99],
    styles: [{ base: 'hall_base', upper: 'wall_hall', crown: 'wall_hall', roof: 'roof_metal', fallback: 'wall_hall', coping: '#3a4652', hall: true }],
  },
};

const TINTS = ['#ffffff', '#efe9e0', '#e2e9f1', '#ece2d4', '#dde6e6', '#f3ece6'];
function gulfStyle(surface, coping, base = surface) {
  return { base, upper: surface, crown: 'gulf_cladding', roof: 'gulf_apron', fallback: surface, coping };
}
const curtain = gulfStyle('gulf_curtain', '#9daeb4');
const screen = gulfStyle('gulf_screen', '#bcbac3', 'gulf_lobby');
const bronze = gulfStyle('gulf_bronze', '#b89a66');
const metal = gulfStyle('gulf_cladding', '#a2acaa');
const louvres = gulfStyle('gulf_louvres', '#a38e72');
const DESERT_KINDS = {
  H: { ...KINDS.H, styles: [screen, bronze, curtain] },
  K: { ...KINDS.K, styles: [curtain, bronze] },
  J: { ...KINDS.J, styles: [metal, louvres] },
};
export const buildingKinds = (theme) => theme === 'desert' ? DESERT_KINDS : KINDS;
const NEON = ['#ff3bd0', '#28e0ff', '#ffb020'];

/** Is the window (or sign, or lobby) `n` of storey `k` in column `col` of a lot lit, dark, or lit an odd colour? */
export function windowState(seed, col, k, n) {
  const r = hash2(seed * 31 + col * 7 + k * 3, n + 1, 5);
  if (k === 0) return r < 0.22 ? 'off' : 'on';
  return r < 0.5 ? 'off' : r < 0.85 ? 'on' : r < 0.95 ? 'cyan' : 'pink';
}

/**
 * Cut the level's buildings into lots. Returns, and remembers on the level:
 *   h     render height of every tile (the block's own height where it is not a building)
 *   lotAt index + 1 of the lot a tile belongs to, or 0
 *   lots  [{ ch, x0, y0, x1, y1, storeys, style, seed, h, tint, items, neon }]
 */
export function layoutBuildings(level) {
  if (level._buildings) return level._buildings;
  const { W, H, json } = level;
  const kinds = buildingKinds(json.theme);
  const h = new Float32Array(W * H);
  const lotAt = new Int32Array(W * H);
  const lots = [];
  const ch = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? ' ' : json.blocks[j][i]);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const b = BLOCKS[ch(i, j)];
      if (b && b.shape === 'box') h[j * W + i] = b.h;
    }
  }
  const seen = new Uint8Array(W * H);
  let regionN = 0;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = ch(i, j);
      const K = kinds[c];
      if (!K || seen[j * W + i]) continue;
      // The connected mass of this kind, and the box round it.
      const tiles = [];
      const stack = [[i, j]];
      seen[j * W + i] = 1;
      let x0 = i;
      let x1 = i;
      let y0 = j;
      let y1 = j;
      while (stack.length) {
        const [a, b] = stack.pop();
        tiles.push([a, b]);
        x0 = Math.min(x0, a);
        x1 = Math.max(x1, a);
        y0 = Math.min(y0, b);
        y1 = Math.max(y1, b);
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const na = a + da;
          const nb = b + db;
          if (ch(na, nb) === c && !seen[nb * W + na]) {
            seen[nb * W + na] = 1;
            stack.push([na, nb]);
          }
        }
      }
      const region = ++regionN;
      // Cut lines across the box: lots a few tiles wide and deep, the last one taking up the slack.
      const cuts = (from, to, [lo, hi], salt) => {
        const out = [from];
        let at = from;
        for (let n = 0; ; n++) {
          const step = lo + Math.floor(hash2(region * 13 + salt, n, 71) * (hi - lo + 1));
          if (at + step + 1 >= to) break;
          at += step;
          out.push(at);
        }
        out.push(to + 1);
        return out;
      };
      const xs = cuts(x0, x1, K.lotW, 1);
      const ys = cuts(y0, y1, K.lotD, 2);
      const index = new Map();
      for (const [a, b] of tiles) {
        let xi = 0;
        while (xs[xi + 1] <= a) xi++;
        let yi = 0;
        while (ys[yi + 1] <= b) yi++;
        const key = xi * 100 + yi;
        let n = index.get(key);
        if (n === undefined) {
          const seed = Math.floor(hash2(region * 7 + xi, yi + 3, 19) * 1e6);
          const storeys = K.storeys[Math.floor(hash2(seed, 1, 23) * K.storeys.length)];
          n = lots.length;
          index.set(key, n);
          lots.push({
            ch: c, theme: json.theme, x0: xs[xi], y0: ys[yi], x1: xs[xi + 1], y1: ys[yi + 1], storeys, seed,
            style: Math.floor(hash2(seed, 2, json.theme === 'desert' && c === 'H' ? 13 : 23) * K.styles.length),
            h: storeys * STOREY + K.crown,
            tint: TINTS[Math.floor(hash2(seed, 3, 23) * TINTS.length)],
            tiles: [], items: [], neon: null,
          });
        }
        lots[n].tiles.push([a, b]);
        lotAt[b * W + a] = n + 1;
        h[b * W + a] = lots[n].h;
      }
    }
  }
  for (const lot of lots) furnish(lot, lotAt, lots, W, H);
  level._buildings = { h, lotAt, lots };
  return level._buildings;
}

// What a roof may carry. Most roofs are bare or nearly so, and no two lots
// side by side get the same set: a roof crowded with gear, or the same gear on
// every roof, reads as wallpaper.
const ROOF_KITS = {
  H: [[], [], [], [], ['roof_hut'], ['roof_hut'], ['roof_hut', 'roof_tank'], ['cooler'], ['cooler', 'cooler'], ['roof_vents'], ['roof_skylight'], ['antenna'], ['roof_tank']],
  K: [[], ['roof_mast'], ['roof_mast'], ['roof_billboard'], ['roof_billboard', 'cooler'], ['roof_vents']],
  J: [['chillers'], ['chillers'], ['chillers'], ['chillers', 'roof_vents'], ['chillers'], [], ['roof_vents']],
};

/** What stands on a lot's roof, and whether it carries a neon sign. */
function furnish(lot, lotAt, lots, W, H) {
  const me = lots.indexOf(lot) + 1;
  const mine = (i, j) => i >= 0 && j >= 0 && i < W && j < H && lotAt[j * W + i] === me;
  const r = (salt) => hash2(lot.seed, salt, 43);
  if (lot.theme === 'desert') {
    // Two roof cells per PV table. Leave an inspection lane between strings
    // and a setback at either end, including on irregular lots.
    for (let j = lot.y0 + 1; j < lot.y1 - 1; j += 2) {
      for (let i = lot.x0 + 1; i < lot.x1 - 1; i += 2) {
        if (mine(i - 1, j) && mine(i, j) && mine(i + 1, j) && mine(i + 2, j) &&
            mine(i, j - 1) && mine(i, j + 1) && mine(i + 1, j - 1) && mine(i + 1, j + 1)) {
          lot.items.push({ name: 'gulf_panel', i: i + 0.5, j });
        }
      }
    }
    return;
  }
  // Pick a kit, stepping on if a lot already furnished next door has the same one.
  const kits = ROOF_KITS[lot.ch];
  const beside = new Set();
  for (const [i, j] of lot.tiles) {
    for (const [a, b] of [[i - 1, j], [i, j - 1], [i + 1, j], [i, j + 1]]) {
      const n = a >= 0 && b >= 0 && a < W && b < H ? lotAt[b * W + a] : 0;
      if (n && n !== me && lots[n - 1].kit !== undefined && lots[n - 1].ch === lot.ch) beside.add(lots[n - 1].kit);
    }
  }
  let kit = Math.floor(r(1) * kits.length);
  // (Not for halls: a datacentre is supposed to have a row of chillers on bay after bay.)
  for (let n = 0; lot.ch !== 'J' && n < kits.length && beside.has(kit) && kits[kit].length; n++) kit = (kit + 1) % kits.length;
  lot.kit = kit;

  // Tiles with roof on all four sides. Something standing on an edge tile hides
  // the parapet on the near sides and hangs out over the wall on the far ones
  // (a chiller is more than two tiles long). A lot too small to have such a
  // tile keeps a bare roof.
  const inner = lot.tiles.filter(([i, j]) => mine(i + 1, j) && mine(i, j + 1) && mine(i - 1, j) && mine(i, j - 1));
  const used = new Set();
  const take = (i, j, name) => {
    used.add(i * 1000 + j);
    lot.items.push({ name, i, j });
  };
  kits[kit].forEach((name, n) => {
    if (name === 'chillers') {
      // A short row of chillers along one line of a hall bay, not a grid of them.
      const rows = [...new Set(inner.map(([, j]) => j))];
      if (!rows.length) return;
      const row = rows[Math.floor(r(20) * rows.length)];
      const count = 2 + Math.floor(r(21) * 2);
      // A unit is over two tiles long: it needs roof two tiles either way to sit clear of the edges.
      const cols = inner.filter(([i, j]) => j === row && mine(i - 2, j) && mine(i + 2, j)).map(([i]) => i).sort((p, q) => p - q);
      for (let c = 0, placed = 0; c < cols.length && placed < count; c += 2, placed++) take(cols[c], row, 'roof_chiller');
      return;
    }
    let from = inner;
    // A billboard stands at the street edge of its roof, facing out.
    if (name === 'roof_billboard') from = lot.tiles.filter(([i, j]) => !mine(i, j + 1) && mine(i - 1, j) && mine(i + 1, j));
    const free = from.filter(([i, j]) => !used.has(i * 1000 + j));
    if (!free.length) return;
    // The second of a pair goes beside the first, so two units read as one installation.
    const first = lot.items[lot.items.length - 1];
    const near = n > 0 && first ? free.filter(([i, j]) => Math.abs(i - first.i) + Math.abs(j - first.j) === 1) : [];
    const pool = near.length ? near : free;
    const [i, j] = pool[Math.floor(r(30 + n) * pool.length)];
    take(i, j, name);
  });
  // A neon sign on the street front of some buildings, one floor up.
  if (lot.ch === 'H' && lot.storeys >= 2 && r(13) < 0.5) {
    lot.neon = { col: 1 + Math.floor(r(14) * Math.max(1, lot.x1 - lot.x0 - 2)), color: NEON[Math.floor(r(15) * NEON.length)] };
  }
}
