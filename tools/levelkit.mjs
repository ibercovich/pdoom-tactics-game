// A small kit for laying out a level in code. Used by the scripts in
// tools/gen/ that produced the first version of each level. Once a level has
// been touched in the editor, the JSON is the truth and its script is history:
// tools/level.mjs refuses to overwrite a level without --force.

import { blankLevel, normalizeLevel } from '../src/sim/level.js';
import { hash2 } from '../src/sim/util.js';

export class LevelKit {
  constructor(meta, width, height, ground = '.') {
    this.json = { ...blankLevel(width, height, ground), ...meta, entities: [] };
    this.W = width;
    this.H = height;
    this.gr = this.json.ground.map((r) => r.split(''));
    this.bl = this.json.blocks.map((r) => r.split(''));
    this.n = 0;
  }
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.W && y < this.H;
  }
  /** Fill a rectangle of ground. */
  g(x, y, w, h, ch) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.inside(i, j)) this.gr[j][i] = ch;
    return this;
  }
  /** Fill a rectangle of blocks (' ' clears). */
  b(x, y, w, h, ch) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.inside(i, j)) this.bl[j][i] = ch;
    return this;
  }
  /** The outline of a rectangle. */
  ring(x, y, w, h, ch) {
    this.b(x, y, w, 1, ch).b(x, y + h - 1, w, 1, ch).b(x, y, 1, h, ch).b(x + w - 1, y, 1, h, ch);
    return this;
  }
  put(ch, ...pts) {
    for (const [x, y] of pts) if (this.inside(x, y)) this.bl[y][x] = ch;
    return this;
  }
  /** A car: two tiles, lengthwise along x (dir 'x') or y. */
  car(x, y, dir = 'x') {
    if (dir === 'x') this.put('v', [x, y]).put('+', [x + 1, y]);
    else this.put('V', [x, y]).put('+', [x, y + 1]);
    return this;
  }
  /** Sprinkle a prop over the free tiles of a rectangle whose ground is one of `on`. */
  scatter(x, y, w, h, chars, density, seed = 1, on = null) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        if (!this.inside(i, j) || this.bl[j][i] !== ' ') continue;
        if (on && !on.includes(this.gr[j][i])) continue;
        const r = hash2(i, j, seed);
        if (r < density) this.bl[j][i] = chars[Math.floor(hash2(i, j, seed + 99) * chars.length)];
      }
    }
    return this;
  }
  /** Ragged patch of ground: a rectangle whose edge is eaten by noise. */
  patch(x, y, w, h, ch, seed = 1) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        if (!this.inside(i, j)) continue;
        const edge = Math.min(i - x, j - y, x + w - 1 - i, y + h - 1 - j);
        if (edge >= 1 || hash2(i, j, seed) < 0.6) this.gr[j][i] = ch;
      }
    }
    return this;
  }
  ent(e) {
    if (!e.id) e.id = `${e.type}${++this.n}`;
    this.json.entities.push(e);
    return this;
  }
  player(x, y, facing = 0) {
    return this.ent({ id: 'player', type: 'player', x, y, facing });
  }
  enemy(id, kind, x, y, facing, extra = {}) {
    return this.ent({ id, type: 'enemy', kind, x, y, facing, ...extra });
  }
  zone(id, x, y, w, h, extra = {}) {
    return this.ent({ id, type: 'zone', x, y, w, h, ...extra });
  }
  build() {
    this.json.ground = this.gr.map((r) => r.join(''));
    this.json.blocks = this.bl.map((r) => r.join(''));
    // Nothing may be left standing where an entity is.
    for (const e of this.json.entities) {
      if (e.type === 'zone') continue;
      const i = Math.floor(e.x);
      const j = Math.floor(e.y);
      if (e.type === 'enemy' && e.kind === 'camera') continue;
      if (this.inside(i, j) && this.bl[j][i] !== ' ' && this.bl[j][i] !== 'b') {
        const row = this.json.blocks[j];
        this.json.blocks[j] = row.slice(0, i) + ' ' + row.slice(i + 1);
      }
    }
    return normalizeLevel(this.json);
  }
}
