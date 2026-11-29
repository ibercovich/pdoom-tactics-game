// The ground, painted once into big cached tiles ("chunks") so that a frame
// only has to blit a few images. A chunk holds: the ground textures, with
// ragged edges where natural ground meets anything else; kerbs and puddles;
// the shadows of everything standing on it; and pools of light.

import { FieldHorizon, RURAL_FAR_BANK } from './horizon.js';
import { organicMasks } from './masks.js';
import { Gorge, gorgeOf } from './gorge.js';
import { ValleyRail } from './railway.js';
import { canalBed, canalTile, Waterworks } from './waterworks.js';
import { harvestField, ruralMarkings, moonReflection } from './rural.js';
import { blockAppearance } from './blocks.js';
import { solarGround, SolarPanels, desertMarkings, monumentInlay, equipmentPad } from './desert.js';
import { isNightPort, portLayout, paintPortWorks, paintQuay } from './port.js';
import { PortCampus } from './port-campus.js';
import { GROUND, BLOCKS } from '../defs/tiles.js';
import { HW, HH, fromIso, makeCanvas } from './iso.js';
import { hash2, vnoise, clamp, lerp } from '../sim/util.js';
import { rains } from '../sim/level.js';
import { layoutBuildings } from './buildings.js';
import { layoutWalls, quarterGround, AE, AW, AS, AN } from './walls.js';

const CS = 512; // chunk size in iso pixels
const SHADOW_DX = -0.2; // where a shadow falls, in tiles per unit of height
const SHADOW_DY = 0.46;

const THEMES = {
  city: { shadow: 0.42, lift: '#3c3c40', puddles: 0.07 },
  wild: { shadow: 0.36, lift: '#40423c', puddles: 0.02 },
  lab: { shadow: 0.4, lift: '#303438', puddles: 0 },
  rural: { shadow: 0.38, lift: '#151721', puddles: 0, textures: {
    // The walkway beside the cooling channel ('m') is a concrete towpath here, not near-black steel grating
    // (the user saw it as "a black strip ... which makes no sense", 2026-11-29).
    water: 'rural_river', concrete: 'rural_apron', metal: 'rural_apron',
  } },
  desert: { shadow: 0.40, lift: '#191b21', puddles: 0, textures: {
    asphalt: 'gulf_asphalt', concrete: 'gulf_apron', pavement: 'gulf_apron', water: 'gulf_water', lab: 'gulf_floor',
  } },
};
export const THEME_NAMES = Object.keys(THEMES);
export const groundTexture = (theme, name) => THEMES[theme]?.textures?.[name] || name;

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
    this.wet = rains(level.json); // puddles only where it rains
    this.x0 = -level.H * HW;
    this.y0 = 0;
    this.cols = Math.ceil(((level.W + level.H) * HW) / CS);
    this.rows = Math.ceil(((level.W + level.H) * HH) / CS);
    this.chunks = new Array(this.cols * this.rows).fill(null);
    this.patterns = new Map();
    const n = CS * scale;
    this.scratch = makeCanvas(n, n).getContext('2d');
    this.masks = this.buildMasks();
    this.setHorizon();
    this.setWaterworks();
  }

  setWaterworks() {
    const { json } = this.level;
    this.waterworks?.close();
    this.waterworks = json.theme === 'rural' ? new Waterworks(json, this.pattern('rural_canal_blocks'),
      this.assets.props, this.gorge, this.x0, this.cols * CS, this.rows * CS) : null;
  }

  setHorizon() {
    const theme = this.level.json.theme;
    if (theme === 'desert') {
      this.horizon = new FieldHorizon(this.level, solarGround(this.pattern('gulf_sand')), this.pattern('water'));
      if (isNightPort(this.level.json)) {
        this.horizon.campus = new PortCampus(this.horizon, this.pattern('gulf_hardstand'),
          this.pattern('asphalt'), this.pattern('rural_riprap'));
      }
      const panel = this.assets.props.gulf_panel;
      if (panel) this.horizon.panels = new SolarPanels(panel, this.horizon);
    } else if (theme === 'rural') {
      const field = harvestField(name => this.pattern(name));
      this.horizon = new FieldHorizon(this.level, field, this.pattern('water'), { x: RURAL_FAR_BANK, grass: this.pattern('rural_pasture') });
      if (this.level.json.railway) this.horizon.rail = new ValleyRail(this.level.json, this.pattern('rural_ballast'), this.pattern('rural_track'), this.pattern('rural_pasture'));
    } else this.horizon = null;
    this.gorge = gorgeOf(this.level.json)
      ? new Gorge(this.level, { horizon: this.horizon, masks: this.masks, texture: (name) => this.assets.texture(name).img })
      : null;
    if (this.horizon) this.horizon.finish = this.gorge ? (ctx, view, S) => this.gorge.apply(ctx, view, S) : null;
  }

  pattern(name) {
    name = groundTexture(this.level.json.theme, name);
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
    return organicMasks(this.level);
  }

  invalidate() {
    for (const c of this.chunks) c?.close?.();
    this.chunks.fill(null);
    this.masks = this.buildMasks();
    if (this.gorge) this.gorge.masks = this.masks;
    this.setWaterworks();
  }

  /** The level changed within a rectangle of tiles: repaint only the chunks that can show it. */
  update(level, lights, props, i0, j0, i1, j1, groundChanged) {
    const sceneryChanged = JSON.stringify(this.level.json.scenery) !== JSON.stringify(level.json.scenery);
    const railChanged = this.horizon?.rail && (groundChanged || sceneryChanged);
    this.level = level;
    this.lights = lights;
    this.props = props;
    this.theme = THEMES[level.json.theme] || THEMES.city;
    this.wet = rains(level.json); // puddles only where it rains
    if (railChanged) {
      this.setHorizon();
      this.invalidate();
      return;
    }
    if (groundChanged) {
      if (this.horizon && (i0 <= 0 || j0 <= 0 || i1 >= level.W - 1 || j1 >= level.H - 1)) {
        this.setHorizon();
        this.invalidate();
        return;
      }
      this.masks = this.buildMasks();
      if (this.gorge) {
        this.gorge.level = level;
        this.gorge.masks = this.masks;
      }
    }
    if (sceneryChanged || groundChanged) this.setWaterworks();
    const m = level.json.theme === 'rural' || portLayout(level, this.assets) ? 20 : 7; // include long potroom shadows on repaint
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
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const k = r * this.cols + c;
      this.chunks[k]?.close?.();
      this.chunks[k] = null;
    }
  }

  buildChunk(cx, cy) {
    const { W, H, json } = this.level;
    const port = portLayout(this.level, this.assets);
    const S = this.scale;
    const n = CS * S;
    let cv = this.horizon && typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : makeCanvas(n, n);
    let g = cv.getContext('2d');
    const ox = this.x0 + cx * CS;
    const oy = this.y0 + cy * CS;
    const world = (ctx) => {
      const s = ctx.canvas.width / CS;
      ctx.setTransform(HW * s, HH * s, -HW * s, HH * s, -ox * s, -oy * s);
    };
    const flat = (ctx) => {
      const s = ctx.canvas.width / n;
      ctx.setTransform(s, 0, 0, s, 0, 0);
    };
    if (this.horizon) {
      g.setTransform(S, 0, 0, S, -ox * S, -oy * S);
      this.horizon.paint(g, { x0: ox, y0: oy, x1: ox + CS, y1: oy + CS });
    }

    // Which tiles can show in this chunk.
    const cs = [fromIso(ox, oy), fromIso(ox + CS, oy), fromIso(ox, oy + CS), fromIso(ox + CS, oy + CS)];
    const pad = 2;
    const i0 = clamp(Math.floor(Math.min(...cs.map((p) => p.x))) - pad, 0, W);
    const i1 = clamp(Math.ceil(Math.max(...cs.map((p) => p.x))) + pad, 0, W);
    const j0 = clamp(Math.floor(Math.min(...cs.map((p) => p.y))) - pad, 0, H);
    const j1 = clamp(Math.ceil(Math.max(...cs.map((p) => p.y))) + pad, 0, H);
    const rail = this.horizon?.rail;
    const railBed = () => {
      g.setTransform(S, 0, 0, S, -ox * S, -oy * S);
      rail.paint(g, { x0: ox, y0: oy, x1: ox + CS, y1: oy + CS });
    };
    if (i1 <= i0 || j1 <= j0) {
      if (this.gorge) this.gorge.apply(g, { x0: ox, y0: oy, x1: ox + CS, y1: oy + CS }, S);
      if (rail) railBed();
      if (this.waterworks) cv = this.waterworks.bake(cv, ox, oy, CS);
      return cv.transferToImageBitmap?.() || cv;
    }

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

    // Underpaint the tidal edge so the sand mask can round a bank inward as
    // well as creep out into the water. The walk grid keeps its exact outline.
    // (A muddy shore gets the same wherever it is: its bank curves into its own tiles as well as out of them.)
    const shores = !this.horizon && json.ground.some((row) => row.includes(';'));
    if (this.horizon || shores) {
      g.fillStyle = this.pattern('water');
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        if (!GROUND[json.ground[j][i]]?.organic) continue;
        if (shores && !GROUND[json.ground[j][i]].shore) continue;
        if (json.ground[j - 1]?.[i] === 'w' || json.ground[j + 1]?.[i] === 'w' ||
            json.ground[j][i - 1] === 'w' || json.ground[j][i + 1] === 'w') g.fillRect(i, j, 1, 1);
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

    // A river in a gorge: its far bank's cut face, and the water below the fields (see gorge.js).
    if (this.gorge) this.gorge.apply(g, { x0: ox, y0: oy, x1: ox + CS, y1: oy + CS }, S);

    if (json.theme === 'rural' && json.canal) {
      world(g);
      canalBed(g, json.canal, name => this.pattern(name));
    }

    // Lift the whole ground a little: the art is painted for deep night.
    world(g);
    g.globalCompositeOperation = 'color-dodge';
    g.fillStyle = this.theme.lift;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    if (json.theme === 'rural' && !this.gorge && i0 < 7 && j0 < H * 0.71 + 5 && j1 > H * 0.71 - 5) {
      moonReflection(g, this.level, this.assets.texture('rural_moonwake').img);
    }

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
        if (ch === 'w' && !canalTile(json.canal, i, j)) {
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
        if (json.theme === 'rural') ruralMarkings(g, ch, i, j, gr, json.blocks[j][i]);
        if (json.theme === 'desert') {
          desertMarkings(g, ch, i, j, gr);
          if (json.blocks[j][i] === 'U' && ch === 'k') monumentInlay(g, i + 1, j + 1);
        }
        if (this.wet && this.theme.puddles && (ch === '.' || ch === 'p' || ch === 'c') && hash2(i, j, 31) < this.theme.puddles) {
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

    if (this.horizon) {
      for (const p of this.props) {
        if (!p.pad || p.x < i0 - 2 || p.x > i1 + 2 || p.y < j0 - 2 || p.y > j1 + 2) continue;
        equipmentPad(g, p.x, p.y, p.pad, this.pattern('concrete'));
      }
    }

    if (port) {
      paintPortWorks(g, port, this.pattern('concrete'), i0, j0, i1, j1);
      const {dock} = port;
      if (dock && this.assets.props.port_lighter && dock.x+3 >= i0 && dock.x-8 <= i1 && dock.y+10 >= j0 && dock.y-1 <= j1) {
        paintQuay(g, json, dock, this.pattern('concrete'));
      }
    }
    if (rail) railBed();
    if (this.waterworks) {
      cv = this.waterworks.bake(cv, ox, oy, CS);
      g = cv.getContext('2d');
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
        if (port?.covered[j * W + i]) continue;
        const b = json.theme === 'rural' ? blockAppearance(json.blocks[j][i], 'rural') : BLOCKS[json.blocks[j][i]];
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
    if (this.horizon) {
      // Project the keyed silhouettes towards the shaded side of the sprites.
      // A palm's fronds and the space under a table survive in the shadow.
      for (const p of this.props) {
        if (p.x < i0 - 6 || p.x > i1 + 6 || p.y < j0 - 6 || p.y > j1 + 6) continue;
        if (!p.img) continue;
        sc.setTransform(S, 0, 0.48 * S, -0.24 * S, ((p.x - p.y) * HW - ox) * S, ((p.x + p.y) * HH - oy) * S);
        sc.drawImage(p.img, -p.w / 2, -p.h * (1 + p.foot), p.w, p.h);
      }
      flat(sc);
      sc.globalCompositeOperation = 'source-in';
      sc.fillStyle = '#0c1422';
      sc.fillRect(0, 0, n, n);
      sc.globalCompositeOperation = 'source-over';
      any = true;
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
    return cv.transferToImageBitmap?.() || cv;
  }

  /** Draw the visible chunks. ctx is already in iso space. Builds at most `budget` new chunks. */
  draw(ctx, view, budget = 2) {
    const initialBudget = budget;
    if (this.horizon) this.horizon.drawOutside(ctx, view, this.x0, CS, this.cols, this.rows);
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
    this.horizon?.campus?.drawBuildings(ctx, view);
    this.waterworks?.drawExterior(ctx, view);
    if (this.gorge) {
      if (this.lastView && budget > 0 && budget === initialBudget) this.warmAhead(view, this.lastView);
      this.lastView = view;
    }
    return pending;
  }

  // A pan can expose a whole row of Retina chunks in one frame. On a frame
  // with no visible builds, prepare at most one tile ahead of the camera.
  warmAhead(view, previous) {
    const dx = view.x0 - previous.x0, dy = view.y0 - previous.y0;
    const speed = Math.max(Math.abs(dx), Math.abs(dy));
    if (speed === 0 || speed >= CS / 2) return;
    const lead = CS / 4;
    const col = x => clamp(Math.floor((x - this.x0) / CS), 0, this.cols - 1);
    const row = y => clamp(Math.floor((y - this.y0) / CS), 0, this.rows - 1);
    const firstCol = col(view.x0 - (dx < 0 ? lead : 0));
    const lastCol = col(view.x1 + (dx > 0 ? lead : 0));
    const firstRow = row(view.y0 - (dy < 0 ? lead : 0));
    const lastRow = row(view.y1 + (dy > 0 ? lead : 0));
    for (let r = firstRow; r <= lastRow; r++) for (let c = firstCol; c <= lastCol; c++) {
      const k = r * this.cols + c;
      if (this.chunks[k]) continue;
      this.chunks[k] = this.buildChunk(c, r);
      return;
    }
  }
}

export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
