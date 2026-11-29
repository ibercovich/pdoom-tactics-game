// The ground, painted once into big cached tiles ("chunks") so that a frame
// only has to blit a few images. A chunk holds: the ground textures, with
// ragged edges where natural ground meets anything else; kerbs and puddles;
// the shadows of everything standing on it; and pools of light.

import { GROUND, BLOCKS } from '../defs/tiles.js';
import { HW, HH, fromIso, makeCanvas } from './iso.js';
import { hash2, vnoise, clamp, lerp } from '../sim/util.js';
import { layoutBuildings } from './buildings.js';
import { layoutWalls, quarterGround, AE, AW, AS, AN } from './walls.js';

const CS = 512; // chunk size in iso pixels
const MR = 8; // mask pixels per tile
const SHADOW_DX = -0.2; // where a shadow falls, in tiles per unit of height
const SHADOW_DY = 0.46;

const THEMES = {
  city: { shadow: 0.42, lift: '#3c3c40', puddles: 0.07 },
  wild: { shadow: 0.36, lift: '#40423c', puddles: 0.02 },
  lab: { shadow: 0.4, lift: '#303438', puddles: 0 },
};

export class Ground {
  /**
   * @param level  parsed level
   * @param assets Assets
   * @param lights [{x, y, color, r, a}] pools of light to bake in
   * @param props  [{x, y, r}] soft contact shadows for sprites
   */
  constructor(level, assets, lights, props, scale = 1) {
    this.level = level;
    this.assets = assets;
    this.lights = lights;
    this.props = props;
    this.scale = scale;
    this.theme = THEMES[level.json.theme] || THEMES.city;
    this.x0 = -level.H * HW;
    this.y0 = 0;
    this.cols = Math.ceil(((level.W + level.H) * HW) / CS);
    this.rows = Math.ceil(((level.W + level.H) * HH) / CS);
    this.chunks = new Array(this.cols * this.rows).fill(null);
    this.patterns = new Map();
    const n = CS * scale;
    this.scratch = makeCanvas(n, n).getContext('2d');
    this.masks = this.buildMasks();
  }

  pattern(name) {
    let p = this.patterns.get(name);
    if (!p) {
      const t = this.assets.texture(name);
      p = this.scratch.createPattern(t.img, 'repeat');
      const k = t.span / t.size;
      p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      this.patterns.set(name, p);
    }
    return p;
  }

  /** For each natural ground type, a soft-edged picture of where it lies. */
  buildMasks() {
    const { W, H, json } = this.level;
    const present = new Set();
    for (const row of json.ground) for (const ch of row) if (GROUND[ch] && GROUND[ch].organic) present.add(ch);
    const masks = {};
    const at = (i, j, ch) => (json.ground[clamp(j, 0, H - 1)][clamp(i, 0, W - 1)] === ch ? 1 : 0);
    for (const ch of present) {
      const cv = makeCanvas(W * MR, H * MR);
      const g = cv.getContext('2d');
      const img = g.createImageData(W * MR, H * MR);
      const d = img.data;
      const seed = ch.charCodeAt(0);
      for (let py = 0; py < H * MR; py++) {
        const y = (py + 0.5) / MR;
        const fy = y - 0.5;
        const j0 = Math.floor(fy);
        const ty = fy - j0;
        for (let px = 0; px < W * MR; px++) {
          const x = (px + 0.5) / MR;
          const fx = x - 0.5;
          const i0 = Math.floor(fx);
          const tx = fx - i0;
          const c = lerp(lerp(at(i0, j0, ch), at(i0 + 1, j0, ch), tx), lerp(at(i0, j0 + 1, ch), at(i0 + 1, j0 + 1, ch), tx), ty);
          let a = 0;
          if (c >= 0.98) a = 1;
          else if (c > 0.03) {
            const n = vnoise(x * 1.9, y * 1.9, seed) * 0.65 + vnoise(x * 5.3, y * 5.3, seed + 1) * 0.35;
            a = clamp((c + (n - 0.5) * 0.62 + 0.1 - 0.44) / 0.12, 0, 1);
          }
          const k = (py * W * MR + px) * 4;
          d[k] = d[k + 1] = d[k + 2] = 255;
          d[k + 3] = a * 255;
        }
      }
      g.putImageData(img, 0, 0);
      masks[ch] = cv;
    }
    return masks;
  }

  invalidate() {
    this.chunks.fill(null);
    this.masks = this.buildMasks();
  }

  /** The level changed within a rectangle of tiles: repaint only the chunks that can show it. */
  update(level, lights, props, i0, j0, i1, j1, groundChanged) {
    this.level = level;
    this.lights = lights;
    this.props = props;
    this.theme = THEMES[level.json.theme] || THEMES.city;
    if (groundChanged) this.masks = this.buildMasks();
    const m = 7; // shadows and light reach this far
    const xs = [];
    const ys = [];
    for (const [x, y] of [[i0 - m, j0 - m], [i1 + m, j0 - m], [i0 - m, j1 + m], [i1 + m, j1 + m]]) {
      xs.push((x - y) * HW);
      ys.push((x + y) * HH);
    }
    const c0 = clamp(Math.floor((Math.min(...xs) - this.x0) / CS), 0, this.cols - 1);
    const c1 = clamp(Math.floor((Math.max(...xs) - this.x0) / CS), 0, this.cols - 1);
    const r0 = clamp(Math.floor((Math.min(...ys) - this.y0) / CS), 0, this.rows - 1);
    const r1 = clamp(Math.floor((Math.max(...ys) - this.y0) / CS), 0, this.rows - 1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.chunks[r * this.cols + c] = null;
  }

  buildChunk(cx, cy) {
    const { W, H, json } = this.level;
    const S = this.scale;
    const n = CS * S;
    const cv = makeCanvas(n, n);
    const g = cv.getContext('2d');
    const ox = this.x0 + cx * CS;
    const oy = this.y0 + cy * CS;
    const world = (ctx) => ctx.setTransform(HW * S, HH * S, -HW * S, HH * S, -ox * S, -oy * S);
    const flat = (ctx) => ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Which tiles can show in this chunk.
    const cs = [fromIso(ox, oy), fromIso(ox + CS, oy), fromIso(ox, oy + CS), fromIso(ox + CS, oy + CS)];
    const pad = 2;
    const i0 = clamp(Math.floor(Math.min(...cs.map((p) => p.x))) - pad, 0, W);
    const i1 = clamp(Math.ceil(Math.max(...cs.map((p) => p.x))) + pad, 0, W);
    const j0 = clamp(Math.floor(Math.min(...cs.map((p) => p.y))) - pad, 0, H);
    const j1 = clamp(Math.ceil(Math.max(...cs.map((p) => p.y))) + pad, 0, H);
    if (i1 <= i0 || j1 <= j0) return cv;

    // 1. Every tile with its own texture, hard-edged, in runs.
    world(g);
    const e = 0.012;
    const organic = new Set();
    const walls = layoutWalls(this.level);
    for (let j = j0; j < j1; j++) {
      const row = json.ground[j];
      let i = i0;
      while (i < i1) {
        if (walls.arms[j * W + i]) {
          // Under a thin wall or a door, each side of the tile takes the floor of that side.
          for (const dx of [-1, 1]) {
            for (const dy of [-1, 1]) {
              const q = GROUND[quarterGround(this.level, walls, i, j, dx, dy)] || GROUND['.'];
              if (q.organic) organic.add(quarterGround(this.level, walls, i, j, dx, dy));
              g.fillStyle = this.pattern(q.tex);
              g.fillRect(i + (dx > 0 ? 0.5 : 0) - e, j + (dy > 0 ? 0.5 : 0) - e, 0.5 + 2 * e, 0.5 + 2 * e);
            }
          }
          i++;
          continue;
        }
        const ch = row[i];
        let k = i + 1;
        while (k < i1 && row[k] === ch && !walls.arms[j * W + k]) k++;
        const def = GROUND[ch] || GROUND['.'];
        if (def.organic) organic.add(ch);
        g.fillStyle = this.pattern(def.tex);
        g.fillRect(i - e, j - e, k - i + 2 * e, 1 + 2 * e);
        i = k;
      }
    }

    // 2. Natural ground again, ragged, spilling over its neighbours.
    const sc = this.scratch;
    const order = [...organic].sort((a, b) => GROUND[a].organic - GROUND[b].organic);
    for (const ch of order) {
      flat(sc);
      sc.globalCompositeOperation = 'source-over';
      sc.clearRect(0, 0, n, n);
      world(sc);
      sc.drawImage(this.masks[ch], 0, 0, W, H);
      sc.globalCompositeOperation = 'source-in';
      sc.fillStyle = this.pattern(GROUND[ch].tex);
      sc.fillRect(i0 - 1, j0 - 1, i1 - i0 + 2, j1 - j0 + 2);
      flat(g);
      g.drawImage(sc.canvas, 0, 0);
    }

    // Lift the whole ground a little: the art is painted for deep night.
    world(g);
    g.globalCompositeOperation = 'color-dodge';
    g.fillStyle = this.theme.lift;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    // 3. Kerbs where pavement meets road, the water's edge, and puddles.
    world(g);
    const gr = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? null : json.ground[j][i]);
    g.lineCap = 'butt';
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const ch = gr(i, j);
        const sides = [[i + 1, j, i + 1, j, i + 1, j + 1], [i - 1, j, i, j, i, j + 1], [i, j + 1, i, j + 1, i + 1, j + 1], [i, j - 1, i, j, i + 1, j]];
        if (ch === 'p' || ch === 'c') {
          for (const [ni, nj, ax, ay, bx, by] of sides) {
            if (gr(ni, nj) !== '.') continue;
            g.strokeStyle = 'rgba(0,0,0,0.5)';
            g.lineWidth = 0.14;
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
            g.stroke();
            g.strokeStyle = 'rgba(170,185,200,0.35)';
            g.lineWidth = 0.05;
            const ox2 = (i + 0.5 - (ax + bx) / 2) * 0.16;
            const oy2 = (j + 0.5 - (ay + by) / 2) * 0.16;
            g.beginPath();
            g.moveTo(ax + ox2, ay + oy2);
            g.lineTo(bx + ox2, by + oy2);
            g.stroke();
          }
        }
        if (ch === 'w') {
          for (const [ni, nj, ax, ay, bx, by] of sides) {
            const o = gr(ni, nj);
            if (!o || o === 'w' || GROUND[o].organic) continue;
            g.strokeStyle = 'rgba(0,0,0,0.6)';
            g.lineWidth = 0.22;
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
            g.stroke();
          }
        }
        if (this.theme.puddles && (ch === '.' || ch === 'p' || ch === 'c') && hash2(i, j, 31) < this.theme.puddles) {
          const px = i + 0.2 + hash2(i, j, 32) * 0.6;
          const py = j + 0.2 + hash2(i, j, 33) * 0.6;
          for (let b = 0; b < 3; b++) {
            const r = 0.22 + hash2(i + b, j, 34) * 0.3;
            const bx = px + (hash2(i, j + b, 35) - 0.5) * 0.7;
            const by = py + (hash2(i + b, j + b, 36) - 0.5) * 0.7;
            const grad = g.createRadialGradient(bx, by, 0, bx, by, r);
            grad.addColorStop(0, 'rgba(70,120,150,0.30)');
            grad.addColorStop(0.75, 'rgba(30,60,90,0.22)');
            grad.addColorStop(1, 'rgba(30,60,90,0)');
            g.fillStyle = grad;
            g.beginPath();
            g.arc(bx, by, r, 0, 6.3);
            g.fill();
          }
        }
      }
    }

    // 4. Shadows: every solid thing's footprint swept along the light.
    flat(sc);
    sc.globalCompositeOperation = 'source-over';
    sc.clearRect(0, 0, n, n);
    world(sc);
    sc.fillStyle = '#000';
    let any = false;
    const lay = layoutBuildings(this.level);
    for (let j = Math.max(0, j0 - 5); j < j1; j++) {
      for (let i = i0; i < Math.min(W, i1 + 3); i++) {
        const b = BLOCKS[json.blocks[j][i]];
        if (!b || b.shape !== 'box') continue;
        if (b.thin) {
          const m = walls.arms[j * W + i];
          const lo = 0.5 - b.thin / 2;
          const hi = 0.5 + b.thin / 2;
          const sx = SHADOW_DX * b.h;
          const sy = SHADOW_DY * b.h;
          const arms = [];
          if (m & AN) arms.push([lo, 0, hi, hi]);
          if (m & AW) arms.push([0, lo, hi, hi]);
          if (m & AE) arms.push([lo, lo, 1, hi]);
          if (m & AS) arms.push([lo, lo, hi, 1]);
          for (const [x0, y0, x1, y1] of arms) {
            sc.beginPath();
            sc.moveTo(i + x0, j + y0);
            sc.lineTo(i + x1, j + y0);
            sc.lineTo(i + x1, j + y1);
            sc.lineTo(i + x1 + sx, j + y1 + sy);
            sc.lineTo(i + x0 + sx, j + y1 + sy);
            sc.lineTo(i + x0 + sx, j + y0 + sy);
            sc.closePath();
            sc.fill();
          }
          any = true;
          continue;
        }
        const inset = b.inset || 0;
        const tall = Math.min(lay.h[j * W + i] || b.h, 7.5); // the tallest towers would black out the street
        const dx = SHADOW_DX * tall;
        const dy = SHADOW_DY * tall;
        const ax = i + inset;
        const ay = j + inset;
        const bx = i + 1 - inset;
        const by = j + 1 - inset;
        // The hull of the square and the square moved by (dx, dy), dx < 0 < dy.
        sc.beginPath();
        sc.moveTo(ax, ay);
        sc.lineTo(bx, ay);
        sc.lineTo(bx, by);
        sc.lineTo(bx + dx, by + dy);
        sc.lineTo(ax + dx, by + dy);
        sc.lineTo(ax + dx, ay + dy);
        sc.closePath();
        sc.fill();
        any = true;
      }
    }
    if (any) {
      flat(g);
      g.globalAlpha = this.theme.shadow;
      g.drawImage(sc.canvas, 0, 0);
      g.globalAlpha = 1;
    }
    world(g);
    for (const p of this.props) {
      if (p.x < i0 - 3 || p.x > i1 + 3 || p.y < j0 - 3 || p.y > j1 + 3) continue;
      const cx2 = p.x - p.r * 0.25;
      const cy2 = p.y + p.r * 0.3;
      const grad = g.createRadialGradient(cx2, cy2, 0, cx2, cy2, p.r);
      grad.addColorStop(0, 'rgba(0,0,0,0.5)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx2, cy2, p.r, 0, 6.3);
      g.fill();
    }

    // 5. Pools of light.
    g.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      if (l.x < i0 - l.r || l.x > i1 + l.r || l.y < j0 - l.r || l.y > j1 + l.r) continue;
      const grad = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      grad.addColorStop(0, hexA(l.color, l.a * 0.55));
      grad.addColorStop(0.35, hexA(l.color, l.a * 0.28));
      grad.addColorStop(1, hexA(l.color, 0));
      g.fillStyle = grad;
      g.beginPath();
      g.arc(l.x, l.y, l.r, 0, 6.3);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    flat(g);
    return cv;
  }

  /** Draw the visible chunks. ctx is already in iso space. Builds at most `budget` new chunks. */
  draw(ctx, view, budget = 2) {
    const c0 = clamp(Math.floor((view.x0 - this.x0) / CS), 0, this.cols - 1);
    const c1 = clamp(Math.floor((view.x1 - this.x0) / CS), 0, this.cols - 1);
    const r0 = clamp(Math.floor((view.y0 - this.y0) / CS), 0, this.rows - 1);
    const r1 = clamp(Math.floor((view.y1 - this.y0) / CS), 0, this.rows - 1);
    let pending = 0;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const k = r * this.cols + c;
        if (!this.chunks[k]) {
          if (budget <= 0) {
            pending++;
            continue;
          }
          budget--;
          this.chunks[k] = this.buildChunk(c, r);
        }
        // A hair of overlap hides the seam between neighbouring chunks at odd zooms.
        ctx.drawImage(this.chunks[k], this.x0 + c * CS, this.y0 + r * CS, CS + 0.75, CS + 0.75);
      }
    }
    return pending;
  }
}

export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
