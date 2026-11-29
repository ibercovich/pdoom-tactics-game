// Everything that stands on the ground and does not move: walls, buildings,
// crates, fences, trees, cars. Each becomes a sprite with a depth; the renderer
// draws them back to front, interleaved with the figures.
//
// A wall or building is an extruded box: its two visible sides and its top are
// each a texture drawn through an affine transform, so the geometry is exact
// whatever the art. Sprites are cached by shape, so a long wall costs a few
// images however many tiles it has.

import { BLOCKS } from '../defs/tiles.js';
import { HW, HH, ZH, isoX, isoY, makeCanvas } from './iso.js';
import { hash2 } from '../sim/util.js';

export const SS = 2; // sprite pixels per iso pixel

// How a texture maps onto a box: tiles covered by one repeat sideways (su) and
// upward (sv; 'fit' stretches one copy over the whole face), and on top (tu).
const UV = {
  crate: { su: 1, sv: 'fit', tu: 1, fit: true },
  crate_stack: { su: 1, sv: 0.65, tu: 1, fit: true },
  server: { su: 1, sv: 'fit', tu: 1, fit: true },
  container: { su: 2, sv: 'fit', tu: 2 },
  barrier: { su: 2, sv: 2, tu: 3 },
};

const P = (x, y, z) => [(x - y) * HW, (x + y) * HH - z * ZH];

export class BlockArt {
  constructor(assets) {
    this.assets = assets;
    this.cache = new Map();
  }

  /**
   * The sprite of one box tile.
   * hideL / hideR: the left / right side is covered by a neighbour.
   * ui, uj: the tile's position modulo the texture repeat, for continuity.
   */
  box(def, hideL, hideR, ui, uj, variant) {
    const key = `${def.id}|${hideL ? 1 : 0}${hideR ? 1 : 0}|${ui},${uj}|${variant}`;
    let s = this.cache.get(key);
    if (s) return s;
    const h = def.h;
    const uv = UV[def.id] || { su: 2, sv: 2, tu: 0 };
    const side = this.assets.texture(def.side);
    const top = this.assets.texture(def.top);
    const su = uv.su;
    const tu = uv.tu || top.span;
    const a = def.inset || 0;
    const b = 1 - a;
    const topOnly = hideL && hideR;
    const hpx = topOnly ? 2 * HH : 2 * HH + h * ZH;
    const cv = makeCanvas(2 * HW * SS + 2, hpx * SS + 2);
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const OX = HW * SS + 1;
    const OY = h * ZH * SS + 1;
    const alpha = def.glass ? 0.5 : 1;

    const drawSide = (origin, ux, uy, uoff, shade, grad) => {
      const [lx, ly] = origin;
      // Unit space of the face: u across (0..b-a), v down from the top (0..h).
      g.setTransform(ux * SS, uy * SS, 0, ZH * SS, OX + lx * SS, OY + ly * SS);
      g.globalAlpha = alpha;
      const T = side.size;
      const wide = b - a;
      if (uv.sv === 'fit') {
        const sx = uv.fit ? 0 : (uoff * T) / su;
        g.drawImage(side.img, sx, 0, uv.fit ? T : (T / su) * wide, T, 0, 0, wide, h);
      } else {
        const sv = uv.sv;
        for (let k = 0; k * sv < h - 1e-6; k++) {
          const seg = Math.min(sv, h - k * sv);
          const off = uv.fit ? 0 : def.variants ? Math.floor(hash2(variant * 7 + k, uoff + 3, 11) * su) : uoff;
          const sw = uv.fit ? T : (T / su) * wide;
          g.drawImage(side.img, (off * T) / su, T * (1 - seg / sv), sw, (T * seg) / sv, 0, h - k * sv - seg, wide, seg);
        }
      }
      g.globalAlpha = 1;
      g.fillStyle = `rgba(4,7,16,${shade})`;
      g.fillRect(0, 0, wide, h);
      const gr = g.createLinearGradient(0, Math.max(0, h - 1.1), 0, h);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, `rgba(0,0,0,${grad})`);
      g.fillStyle = gr;
      g.fillRect(0, Math.max(0, h - 1.1), wide, Math.min(h, 1.1));
    };

    if (!topOnly) {
      if (!hideL) drawSide(P(a, b, h), HW, HH, ui % su, 0.34, 0.38);
      if (!hideR) drawSide(P(b, b, h), HW, -HH, (su - 1 - (uj % su) + su) % su, 0.04, 0.34);
    }
    // Top.
    {
      const [tx, ty] = P(a, a, h);
      const oy = topOnly ? 1 - ty * SS : OY;
      g.setTransform(HW * SS, HH * SS, -HW * SS, HH * SS, OX + tx * SS, oy + ty * SS);
      const T = top.size;
      const wide = b - a;
      if (uv.fit) g.drawImage(top.img, 0, 0, T, T, 0, 0, wide, wide);
      else g.drawImage(top.img, ((ui % tu) * T) / tu, ((uj % tu) * T) / tu, (T / tu) * wide, (T / tu) * wide, 0, 0, wide, wide);
      g.fillStyle = 'rgba(190,215,240,0.05)';
      g.fillRect(0, 0, wide, wide);
      // Rim light along the two front edges, and a dark line at the back ones.
      g.setTransform(SS, 0, 0, SS, OX, topOnly ? 1 + h * ZH * SS : OY);
      const line = (p, q, style, w) => {
        g.strokeStyle = style;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      };
      if (!hideL) line(P(a, b, h), P(b, b, h), 'rgba(210,230,255,0.22)', 0.8);
      if (!hideR) line(P(b, b, h), P(b, a, h), 'rgba(210,230,255,0.3)', 0.8);
      if (!topOnly && !hideL && !hideR) line(P(b, b, h), P(b, b, 0), 'rgba(0,0,0,0.3)', 0.8);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    s = { img: cv, ox: -HW - 1 / SS, oy: (topOnly ? -h * ZH : -h * ZH) - 1 / SS, w: cv.width / SS, h: cv.height / SS };
    this.cache.set(key, s);
    return s;
  }

  /** Chain-link fence joining whichever neighbours it has. mask bits: +x, -x, +y, -y. */
  fence(def, mask) {
    const key = `fence|${mask}`;
    let s = this.cache.get(key);
    if (s) return s;
    const h = def.h;
    const cv = makeCanvas(2 * HW * SS + 2, (2 * HH + h * ZH) * SS + 2);
    const g = cv.getContext('2d');
    const OX = HW * SS + 1;
    const OY = h * ZH * SS + 1;
    if (!(mask & 15)) mask = 3;
    const panel = (ax, ay, bx, by) => {
      const A = P(ax, ay, h);
      const B = P(bx, by, h);
      g.setTransform((B[0] - A[0]) * SS, (B[1] - A[1]) * SS, 0, h * ZH * SS, OX + A[0] * SS, OY + A[1] * SS);
      g.fillStyle = 'rgba(120,150,165,0.10)';
      g.fillRect(0, 0, 1, 1);
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.max(2, Math.round(len * 7));
      g.save();
      g.beginPath();
      g.rect(0, 0, 1, 1);
      g.clip();
      g.beginPath();
      for (let k = -n; k <= 2 * n; k++) {
        g.moveTo(k / n, 0);
        g.lineTo(k / n + 0.4, 1);
        g.moveTo(k / n, 0);
        g.lineTo(k / n - 0.4, 1);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.strokeStyle = 'rgba(150,175,190,0.34)';
      g.lineWidth = 0.9;
      g.stroke();
      g.restore();
      g.setTransform(SS, 0, 0, SS, OX, OY);
      g.strokeStyle = 'rgba(175,195,210,0.75)';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(A[0], A[1]);
      g.lineTo(B[0], B[1]);
      g.stroke();
      g.strokeStyle = 'rgba(60,72,84,0.9)';
      g.lineWidth = 1.6;
      for (const [x, y] of [[ax, ay], [bx, by]]) {
        const t = P(x, y, h + 0.05);
        const f = P(x, y, 0);
        g.beginPath();
        g.moveTo(t[0], t[1]);
        g.lineTo(f[0], f[1]);
        g.stroke();
      }
    };
    // Back panels first so the nearer ones draw over them.
    if (mask & 8) panel(0.5, 0, 0.5, 0.5);
    if (mask & 2) panel(0, 0.5, 0.5, 0.5);
    if (mask & 1) panel(0.5, 0.5, 1, 0.5);
    if (mask & 4) panel(0.5, 0.5, 0.5, 1);
    g.setTransform(1, 0, 0, 1, 0, 0);
    s = { img: cv, ox: -HW - 1 / SS, oy: -h * ZH - 1 / SS, w: cv.width / SS, h: cv.height / SS };
    this.cache.set(key, s);
    return s;
  }

  /** A sprite prop. Falls back to a drawn stand-in when there is no art. */
  prop(def, variant, mirror) {
    const key = `prop|${def.sprite}|${variant}|${mirror ? 1 : 0}`;
    let s = this.cache.get(key);
    if (s) return s;
    const set = this.assets.propSet(def.sprite);
    if (set.length) {
      const p = set[variant % set.length];
      let img = p.img;
      if (mirror) {
        const cv = makeCanvas(img.width, img.height);
        const g = cv.getContext('2d');
        g.translate(img.width, 0);
        g.scale(-1, 1);
        g.drawImage(img, 0, 0);
        img = cv;
      }
      s = { img, w: p.w, h: p.h, foot: p.foot };
    } else s = drawnProp(def);
    this.cache.set(key, s);
    return s;
  }

  /** A device: 'terminal', 'breaker', 'dumpster'. */
  device(name) {
    return this.prop({ sprite: name, id: name, h: 1 }, 0, false);
  }

  door(open) {
    return this.box({ id: open ? 'door_open' : 'door', h: open ? 0.06 : 1.5, side: 'wall_metal', top: 'roof_metal', inset: open ? 0 : 0.04 }, false, false, 0, 0, 0);
  }
}

/** Stand-ins and the few props that are always drawn: lamp, neon sign. */
function drawnProp(def) {
  const hpx = Math.max(24, def.h * ZH + 10);
  const wpx = def.id === 'lamp' || def.id === 'neon' ? 44 : 54;
  const cv = makeCanvas(wpx * SS, hpx * SS);
  const g = cv.getContext('2d');
  g.scale(SS, SS);
  const cx = wpx / 2;
  const base = hpx - 4;
  if (def.id === 'lamp') {
    g.strokeStyle = '#1d232b';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, base);
    g.lineTo(cx, 16);
    g.quadraticCurveTo(cx, 8, cx + 10, 8);
    g.stroke();
    g.strokeStyle = '#3a4450';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx - 0.8, base);
    g.lineTo(cx - 0.8, 16);
    g.stroke();
    g.fillStyle = '#141a20';
    g.fillRect(cx - 3.5, base - 5, 7, 5);
    g.fillRect(cx + 6, 6, 10, 4);
    const gl = g.createRadialGradient(cx + 11, 11, 0, cx + 11, 11, 10);
    gl.addColorStop(0, 'rgba(255,236,190,1)');
    gl.addColorStop(0.3, 'rgba(255,196,107,0.7)');
    gl.addColorStop(1, 'rgba(255,196,107,0)');
    g.fillStyle = gl;
    g.fillRect(cx, 0, 22, 22);
  } else if (def.id === 'neon') {
    g.fillStyle = '#161b22';
    g.fillRect(cx - 1.5, 30, 3, base - 30);
    g.fillStyle = '#0d1016';
    g.fillRect(cx - 14, 4, 28, 40);
    g.strokeStyle = '#2a323d';
    g.lineWidth = 1;
    g.strokeRect(cx - 14, 4, 28, 40);
    const tube = (x0, y0, x1, y1, col) => {
      g.shadowColor = col;
      g.shadowBlur = 8;
      g.strokeStyle = col;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.strokeStyle = '#fff';
      g.lineWidth = 0.7;
      g.stroke();
      g.shadowBlur = 0;
    };
    tube(cx - 9, 11, cx + 9, 11, '#ff3bd0');
    tube(cx - 9, 11, cx - 9, 24, '#ff3bd0');
    tube(cx - 9, 24, cx + 9, 24, '#ff3bd0');
    tube(cx + 9, 24, cx + 9, 37, '#28e0ff');
    tube(cx - 9, 37, cx + 9, 37, '#28e0ff');
  } else {
    // A plain lump the right size, for art that has not been made yet.
    const r = Math.min(wpx / 2 - 4, hpx / 2);
    const gr = g.createRadialGradient(cx - r * 0.3, base - r * 1.3, 2, cx, base - r, r * 1.2);
    gr.addColorStop(0, '#5a6b5e');
    gr.addColorStop(1, '#1f2a24');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(cx, base - r * 0.9, r, r * 0.9, 0, 0, 6.3);
    g.fill();
  }
  return { img: cv, w: wpx, h: hpx, foot: -4 / hpx };
}

/**
 * Turn a parsed level into the list of standing sprites, sorted back to front,
 * plus its lights and the soft contact shadows for its props.
 */
export function buildStatics(level, art) {
  const { W, H, json } = level;
  const statics = [];
  const lights = [];
  const contact = [];
  const blk = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? null : BLOCKS[json.blocks[j][i]] || null);
  const solid = (i, j, h) => {
    const b = blk(i, j);
    return !!b && b.shape === 'box' && !b.inset && !b.glass && b.h >= h;
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const def = blk(i, j);
      if (!def || def.shape === 'none') continue;
      const bx = isoX(i, j);
      const by = isoY(i, j);
      const r = hash2(i, j, 17);
      if (def.light) lights.push({ x: i + 0.5, y: j + 0.5, z: def.light.z ?? def.h * 0.7, ...def.light });
      if (def.shape === 'box') {
        const hideL = !def.inset && !def.glass && solid(i, j + 1, def.h);
        const hideR = !def.inset && !def.glass && solid(i + 1, j, def.h);
        const variant = def.variants ? 1 + Math.floor(r * def.variants) : 0;
        const s = art.box(def, hideL, hideR, i % 6, j % 6, variant);
        statics.push({ d: i + j + 1, img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: def.h >= 1, a: 1 });
      } else if (def.shape === 'fence') {
        const link = (ii, jj) => {
          const o = blk(ii, jj);
          return !!o && (o.shape === 'fence' || o.shape === 'box');
        };
        const mask = (link(i + 1, j) ? 1 : 0) | (link(i - 1, j) ? 2 : 0) | (link(i, j + 1) ? 4 : 0) | (link(i, j - 1) ? 8 : 0);
        const s = art.fence(def, mask);
        statics.push({ d: i + j + 1, img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: false, a: 1 });
      } else if (def.shape === 'prop') {
        const [sx, sy] = def.span || [1, 1];
        const s = art.prop(def, Math.floor(r * 97), !!def.mirror);
        const tree = def.id.startsWith('tree');
        const k = tree ? 0.88 + hash2(i, j, 23) * 0.26 : 1;
        const cx = isoX(i + sx / 2, j + sy / 2);
        const cy = isoY(i + sx / 2, j + sy / 2);
        const w = s.w * k;
        const h = s.h * k;
        statics.push({
          d: i + j + (sx + sy) / 2 + (def.hide ? 0.42 : 0) + (tree ? 0.05 : 0),
          img: s.img, x: cx - w / 2, y: cy - h * (1 + s.foot), w, h, tall: tree, a: 1,
        });
        if (def.id !== 'lamp' && def.id !== 'neon') contact.push({ x: i + sx / 2, y: j + sy / 2, r: tree ? 1.25 : 0.42 * Math.max(sx, sy) + 0.3 });
      }
    }
  }
  statics.sort((p, q) => p.d - q.d || p.x - q.x);
  return { statics, lights, contact };
}
