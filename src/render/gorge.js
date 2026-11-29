// A river that runs in a gorge. The user's idea for mission 3's railway bridge (2026-11-29): "make the bridge connect
// with the land at land level instead? you can make the water be deeper in the river instead so the legs of the
// bridge go down from ground level, like a canyon". Drawing only: to the rules the water is the same flat tiles.
//
// The water is drawn as if its surface lay some way below the fields. Seen from above at this angle, a sunken
// surface shows only where the near bank does not hide it, and above it the far bank's cut face is exposed. On
// screen both come from one picture, M, of where the water is: the face is M less M moved down by the depth, and the
// water still shows where both are. So the cut follows every ragged bank exactly, in the map and beyond it.
//
// A level asks for it with  "gorge": { "depth": <height units>, "wall": <texture>,
//   "cuts": [{ "rect": [x, y, w, h], "depth": ..., "wall": ... }] }
// where a cut is a stretch of water with a shallower or differently lined channel of its own (mission 3's cooling
// channel, in concrete). Depths are in the units of a block's height (ZH pixels each).
import { organicMasks, MR } from './masks.js';
import { bankSpur, riverLanding, pumpPipe } from './waterworks.js';
import { GROUND } from '../defs/tiles.js';
import { HW, HH, ZH, fromIso, makeCanvas } from './iso.js';
import { clamp } from '../sim/util.js';

export const gorgeOf = (json) => (json.gorge && json.theme === 'rural' ? json.gorge : null);

export class Gorge {
  /**
   * @param level the parsed level
   * @param opts.horizon the FieldHorizon that paints the water beyond the map (or null)
   * @param opts.texture name => image, for the faces
   * @param opts.masks the organic ground masks, if already made
   */
  constructor(level, { horizon = null, texture, masks = null }) {
    this.level = level;
    const cfg = gorgeOf(level.json);
    this.horizon = horizon;
    this.masks = masks || organicMasks(level);
    this.texture = texture;
    this.deep = { px: cfg.depth * ZH, wall: cfg.wall || 'rock', rect: null };
    this.cuts = (cfg.cuts || []).map(c => ({ ...c, px: c.depth * ZH, wall: c.wall || this.deep.wall }));
    this.landing = cfg.landing;
    this.pumps = [];
    for (const cut of this.cuts) {
      const [x,y,w] = cut.rect;
      for (let i = x; i < x + w; i++) if (level.json.blocks[y - 1]?.[i] === 'y') this.pumps.push({ pos: [i,y - 1], cut });
    }
    this.up = Math.ceil(Math.max(this.deep.px, ...this.cuts.map(c => c.px)) * 1.6 + 4);
    if (horizon) horizon.faceReach = this.up / (2 * HH);
    this.walls = new Map();
    this.pads = new Map();
  }

  /** The face texture, in screen space: an overhead texture on a vertical face reads as rough rock or concrete. */
  wallPattern(ctx, name) {
    if (!this.walls.has(name)) {
      const img = this.texture(name);
      const p = ctx.createPattern(img, 'repeat');
      const k = (name === 'rural_gorge_a' ? 295 : 110) / img.width;
      p.setTransform(new DOMMatrix().scale(k, k));
      this.walls.set(name, p);
    }
    return this.walls.get(name);
  }

  pad(name, w, h) {
    let c = this.pads.get(name);
    if (!c || c.width < w || c.height < h) {
      c = makeCanvas(Math.max(w, c?.width || 0), Math.max(h, c?.height || 0));
      this.pads.set(name, c);
    }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, c.width, c.height);
    return g;
  }

  /** The world tiles that iso rectangle v can show. */
  tilesOf(v) {
    const cs = [fromIso(v.x0, v.y0), fromIso(v.x1, v.y0), fromIso(v.x0, v.y1), fromIso(v.x1, v.y1)];
    const { W, H } = this.level;
    return {
      i0: clamp(Math.floor(Math.min(...cs.map((p) => p.x))) - 1, 0, W), i1: clamp(Math.ceil(Math.max(...cs.map((p) => p.x))) + 1, 0, W),
      j0: clamp(Math.floor(Math.min(...cs.map((p) => p.y))) - 1, 0, H), j1: clamp(Math.ceil(Math.max(...cs.map((p) => p.y))) + 1, 0, H),
    };
  }

  /** Is there water anywhere in iso rectangle v? */
  wet(v) {
    if (this.horizon?.wetIn(v)) return true;
    const { i0, i1, j0, j1 } = this.tilesOf(v);
    const rows = this.level.json.ground;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (rows[j][i] === 'w') return true;
    return false;
  }

  // Store the playable silhouette at the source shore masks' resolution.
  // Include one tile of horizon so that filtering across the map boundary
  // samples continuous water on both sides.
  rebuildAtlas() {
    const { W, H, json } = this.level;
    const atlas = makeCanvas((W + 2) * MR, (H + 2) * MR);
    const a = atlas.getContext('2d');
    a.setTransform(MR / (2 * HW), -MR / (2 * HW), MR / (2 * HH), MR / (2 * HH), MR, MR);
    this.horizon?.paintWater(a, {
      x0: -(H + 2) * HW, x1: (W + 2) * HW, y0: -2 * HH, y1: (W + H + 2) * HH,
    });
    a.setTransform(MR, 0, 0, MR, MR, MR);
    const water = (i, j) => json.ground[j]?.[i] === 'w';
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const bank = GROUND[json.ground[j][i]]?.organic &&
        (water(i - 1, j) || water(i + 1, j) || water(i, j - 1) || water(i, j + 1));
      if (water(i, j) || bank) a.fillRect(i, j, 1, 1);
    }
    a.globalCompositeOperation = 'destination-out';
    for (const mask of Object.values(this.masks)) a.drawImage(mask, 0, 0, W, H);
    this.atlas = atlas;
    this.maskSource = this.masks;
    this.moon = null;
    this.landingArt = null;
  }

  paintMask(g, v) {
    if (this.maskSource !== this.masks) this.rebuildAtlas();
    this.horizon?.paintWater(g, v);
    const { W, H } = this.level;
    g.save();
    g.transform(HW, HH, -HW, HH, 0, 0);
    g.drawImage(this.atlas, -1, -1, W + 2, H + 2);
    g.restore();
  }

  /** M for iso rectangle v and `up` pixels above it, at scale S: row r of v is row r + up * S of the result. */
  maskOf(v, S, name = 'mask') {
    const w = Math.ceil((v.x1 - v.x0) * S), h = Math.ceil((v.y1 - v.y0 + this.up) * S);
    const m = this.pad(name, w, h);
    m.setTransform(S, 0, 0, S, -v.x0 * S, -(v.y0 - this.up) * S);
    this.paintMask(m, { x0: v.x0, y0: v.y0 - this.up, x1: v.x1, y1: v.y1 });
    return m.canvas;
  }

  /**
   * Cut the gorge into a painted piece of ground: g's canvas holds iso rectangle v at scale S, from its top left.
   * Returns false if there was no water to cut.
   */
  apply(g, v, scale) {
    const S = 0.5; // coverage and soft shading only; rock and scenery stay native
    if (!this.wet({ x0: v.x0, y0: v.y0 - this.up, x1: v.x1, y1: v.y1 })) return false;
    const w = Math.ceil((v.x1 - v.x0) * S), h = Math.ceil((v.y1 - v.y0) * S);
    const M = this.maskOf(v, S);
    const U = this.up * S;
    // Draw M as it lies t iso pixels higher, i.e. at each p, whether p - t is water.
    const M_ = (ctx, t) => ctx.drawImage(M, 0, U - t * S, w, h, 0, 0, w, h);
    const k = this.pad('work', w, h);
    const layers = this.pad('shading', w, h);
    const out = () => layers.drawImage(k.canvas, 0, 0, w, h, 0, 0, w, h);
    const flush = () => {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(layers.canvas, 0, 0, w, h, 0, 0, w * scale / S, h * scale / S);
      layers.clearRect(0, 0, w, h);
      g.restore();
    };
    const fresh = () => {
      k.globalCompositeOperation = 'source-over';
      k.globalAlpha = 1;
      k.clearRect(0, 0, w, h);
    };
    const tint = (style, alpha = 1) => {
      k.globalCompositeOperation = 'source-in';
      k.globalAlpha = alpha;
      k.fillStyle = style;
      k.fillRect(0, 0, w, h);
      k.globalAlpha = 1;
    };
    // The water of one stretch: all of M, less (or only) the cuts' rectangles.
    const base = this.pad('stretch', w, h);
    const stretch = () => {
      fresh();
      k.drawImage(base.canvas, 0, 0, w, h, 0, 0, w, h);
    };
    // The moon glints in midstream at water height. Both silhouettes
    // matter here: the far wall and the foreground rim can hide the glint.
    const moonX = (-2.5 - this.level.H * 0.71) * HW;
    const moonY = (-2.5 + this.level.H * 0.71) * HH + this.deep.px;
    if (v.x0 < moonX+111 && v.x1 > moonX-111 && v.y0 < moonY+91 && v.y1 > moonY-91) {
      if (!this.moon) {
        const art = makeCanvas(444, 364);
        art.getContext('2d').drawImage(this.texture('rural_moonwake'), 0, 0, art.width, art.height);
        this.moon = this.clip(art, { x: moonX-111, y: moonY-91, w: 222 }, { water: true });
      }
      g.save();
      g.setTransform(scale, 0, 0, scale, -v.x0 * scale, -v.y0 * scale);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.72;
      g.drawImage(this.moon, moonX-111, moonY-91, 222, 182);
      g.restore();
    }
    const tiles = this.tilesOf(v);
    for (const r of [this.deep, ...this.cuts]) {
      if (r.rect) {
        const [x, y, w, h] = r.rect;
        if (tiles.i1 <= x || tiles.i0 >= x + w || tiles.j1 <= y || tiles.j0 >= y + h) continue;
      }
      base.clearRect(0, 0, w, h);
      M_(base, 0);
      base.save();
      base.setTransform(HW * S, HH * S, -HW * S, HH * S, -v.x0 * S, -v.y0 * S);
      if (r.rect) {
        base.globalCompositeOperation = 'destination-in';
        base.fillRect(...r.rect);
      } else {
        base.globalCompositeOperation = 'destination-out';
        for (const c of this.cuts) base.fillRect(...c.rect);
      }
      base.restore();
      // The far bank's shadow on the water below it.
      for (const [reach, a] of [[1.25, 0.22], [1.6, 0.16]]) {
        stretch();
        k.globalCompositeOperation = 'destination-out';
        M_(k, r.px * reach);
        tint('#03070b', a);
        out();
      }
      // The face: M less M a depth higher, in rock or concrete, darkening with depth and wet at the foot.
      stretch();
      k.globalCompositeOperation = 'destination-out';
      M_(k, r.px);
      // Apply coverage to a native-resolution rock sample, then shade it
      // with one small translucent layer. Texture phase is in iso space.
      flush();
      const face = this.pad('face', Math.ceil(w * scale / S), Math.ceil(h * scale / S));
      face.setTransform(scale, 0, 0, scale, -v.x0 * scale, -v.y0 * scale);
      face.fillStyle = this.wallPattern(face, r.wall);
      face.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      face.setTransform(1, 0, 0, 1, 0, 0);
      face.globalCompositeOperation = 'destination-in';
      face.drawImage(k.canvas, 0, 0, w, h, 0, 0, w * scale / S, h * scale / S);
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(face.canvas, 0, 0);
      g.restore();
      // Keep the face coverage separate while accumulating translucent tints.
      const shade = this.pad('depthShade', w, h);
      shade.fillStyle = 'rgba(10, 19, 27, 0.12)';
      shade.fillRect(0, 0, w, h);
      shade.globalAlpha = 0.054;
      for (let n = 1; n <= 10; n++) M_(shade, r.px * n / 11);
      k.globalCompositeOperation = 'source-in';
      k.drawImage(shade.canvas, 0, 0);
      out();
      // A narrow damp seam softens the join from the vertical face into
      // the dark water. It follows the lowered silhouette round every bend.
      stretch();
      k.globalCompositeOperation = 'destination-in';
      M_(k, r.px - 2.4);
      k.globalCompositeOperation = 'destination-out';
      M_(k, r.px + 1.2);
      tint('rgba(59,68,65,.50)');
      out();
      // The lip along its top, catching the moon.
      stretch();
      k.globalCompositeOperation = 'destination-out';
      M_(k, 1.6);
      tint('rgba(176, 168, 132, 0.55)');
      out();
    }
    // The near bank's edge, where the fields stop short of the drop.
    fresh();
    M_(k, 1.4);
    k.globalCompositeOperation = 'destination-out';
    M_(k, 0);
    tint('rgba(150, 146, 120, 0.42)');
    out();
    flush();
    const depth = this.deep.px / ZH;
    const inView = (pos, run) => {
      if (!pos) return false;
      const x = (pos[0] - pos[1]) * HW, y = (pos[0] + pos[1]) * HH;
      return x + 70 >= v.x0 && x - run * HW - 80 <= v.x1 && y + this.deep.px + 55 >= v.y0 && y - 45 <= v.y1;
    };
    const stairs = Math.ceil(depth / 0.23) * 0.46;
    const landing = inView(this.landing, stairs);
    g.save();
    g.setTransform(scale, 0, 0, scale, -v.x0 * scale, -v.y0 * scale);
    if (landing) this.drawLanding(g, depth, stairs);
    for (const pump of this.pumps) if (inView(pump.pos, 3)) pumpPipe(g, pump.pos, pump.cut.depth);
    g.restore();
    return true;
  }

  // Bake the riprap behind the actual bank and the treads above it at
  // sprite resolution. Adjacent chunks sample the same stair and shore.
  drawLanding(g, depth, stairs) {
    const [bx, by] = this.landing;
    const x = Math.floor((bx - by) * HW - stairs * HW - 80), y = Math.floor((bx + by) * HH - 45);
    const w = Math.ceil(stairs * HW + 150), h = Math.ceil(this.deep.px + 100);
    if (!this.landingArt) {
      const art = makeCanvas(w * 2, h * 2);
      const p = art.getContext('2d');
      p.setTransform(2, 0, 0, 2, -x*2, -y*2);
      bankSpur(p, this.landing, depth, stairs, 0.46, 0.17, this.wallPattern(p, 'rural_riprap'));
      this.landingArt = this.clip(art, { x, y, w });
      const steps = this.landingArt.getContext('2d');
      steps.setTransform(2, 0, 0, 2, -x*2, -y*2);
      riverLanding(steps, this.landing, depth);
    }
    g.drawImage(this.landingArt, x, y, w, h);
  }

  /**
   * A picture standing in the gorge (the bridge, its reflection), placed at iso rectangle r. Returns a copy that keeps
   * only what can be seen: below the fields only where the gorge is open on screen, or with `water`, only on the
   * sunken water itself. `above(ctx)` fills, in world coordinates, the ground the picture covers that is above the
   * fields (its deck), which is kept whatever is below.
   */
  clip(img, r, { above = null, water = false } = {}) {
    const S = img.width / r.w;
    const w = img.width, h = img.height;
    const v = { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + h / S };
    const M = this.maskOf(v, S, 'clipMask');
    const U = this.up * S;
    const keep = this.pad('keep', w, h);
    keep.drawImage(M, 0, -U);
    if (water) {
      keep.globalCompositeOperation = 'destination-in';
      keep.drawImage(M, 0, -(U - this.deep.px * S));
      keep.globalCompositeOperation = 'source-over';
    }
    if (above) {
      keep.setTransform(S, 0, 0, S, -v.x0 * S, -v.y0 * S);
      keep.transform(HW, HH, -HW, HH, 0, 0);
      keep.fillStyle = '#000';
      above(keep);
      keep.setTransform(1, 0, 0, 1, 0, 0);
    }
    const out = makeCanvas(w, h);
    const o = out.getContext('2d');
    o.drawImage(img, 0, 0, w, h);
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(keep.canvas, 0, 0, w, h, 0, 0, w, h);
    o.globalCompositeOperation = 'source-over';
    return out;
  }
}
