// Everything that stands on the ground and does not move: walls, buildings,
// crates, fences, trees, cars. Each becomes a sprite with a depth; the renderer
// draws them back to front, interleaved with the figures.
//
// A wall or building is an extruded box: its two visible sides and its top are
// each a texture drawn through an affine transform, so the geometry is exact
// whatever the art. Sprites are cached by shape, so a long wall costs a few
// images however many tiles it has.

import { exteriorBase } from './rural.js';
import { bridgeReflection } from './waterworks.js';
import { bridgeLift, finishBridgeRails, PIER_DEPTH } from './railway.js';
import { Gorge, gorgeOf } from './gorge.js';
import { FieldHorizon, RURAL_FAR_BANK } from './horizon.js';
import { visibleScenery, OverheadLines } from './conductors.js';
import { footprintDepth } from './depth.js';
import { portLayout, addPortStatics } from './port.js';
import { BLOCKS } from '../defs/tiles.js';
import { HW, HH, ZH, isoX, isoY, makeCanvas } from './iso.js';
import { hash2 } from '../sim/util.js';
import { buildingKinds, STOREY, layoutBuildings, windowState } from './buildings.js';
import { layoutWalls, AE, AW, AS, AN } from './walls.js';

const LED_LAMP = { ...BLOCKS.i, sprite: 'lamp_led', light: { ...BLOCKS.i.light, color: '#bdddf4', a: 0.48 } };
const DESERT_BLOCKS = {
  M: { ...BLOCKS.M, id: 'gulf_service_wall', side: 'gulf_louvres', top: 'gulf_apron' },
  N: { ...BLOCKS.N, id: 'gulf_room_wall', side: 'gulf_cladding' },
  '=': { ...BLOCKS['='], id: 'gulf_barrier', side: 'gulf_plaza', top: 'gulf_apron' },
  o: { ...BLOCKS.o, sprite: 'gulf_stone' },
};
// Retain the tile's rules and footprint while changing its visible material.
const ruralProp = (ch, sprite, name, extra = {}) => ({
  ...BLOCKS[ch], id: sprite, shape: 'prop', sprite, name, ...extra,
});
const RURAL_BLOCKS = {
  T: ruralProp('T', 'rural_poplar', 'Poplar', { id: 'tree_poplar' }),
  O: ruralProp('O', 'rural_willow', 'Pollarded willow', { id: 'tree_willow' }),
  R: ruralProp('R', 'rural_bale', 'Round hay bale'),
  o: ruralProp('o', 'rural_trough', 'Stone trough'),
  b: ruralProp('b', 'rural_hedge', 'Thick hedge (hiding place)'),
  x: ruralProp('x', 'rural_ingots', 'Banded ingots'),
  X: ruralProp('X', 'rural_anodes', 'Spent anode pallet'),
  C: ruralProp('C', 'rural_carbon', 'Carbon bunker'),
  q: ruralProp('q', 'rural_ladle', 'Crucible ladle'),
  v: ruralProp('v', 'rural_pickup', 'Farm pickup (along x)'),
  V: ruralProp('V', 'rural_pickup', 'Farm pickup (along y)'),
  i: ruralProp('i', 'rural_lamp', 'Timber sodium lamp', {
    light: { color: '#ffb35d', r: 5.4, a: 0.58, z: 2.20, dx: -0.18, dy: 0.17 },
  }),
  a: ruralProp('a', 'rural_deadpole', 'Old power pole'),
  N: { ...BLOCKS.N, id: 'rural_room_wall', side: 'rural_wall' },
};
export function blockAppearance(ch, theme, i = 0, j = 0) {
  if (theme === 'rural') return RURAL_BLOCKS[ch] || BLOCKS[ch];
  if (theme !== 'desert') return BLOCKS[ch];
  if (ch === 'i' && (i + j) % 3 !== 0) return LED_LAMP;
  return DESERT_BLOCKS[ch] || BLOCKS[ch];
}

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
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
// Which edges of a roof carry a parapet: bits for the +x, +y, -x and -y sides.
const PE = 1;
const PS = 2;
const PW = 4;
const PN = 8;

// Freeze the Gulf kit's painted surfaces. Blitting a live canvas can replay
// its texture transforms and lighting commands when Chrome flushes a frame.
function staticCanvas(w, h, freeze) {
  if (freeze && typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.ceil(w), Math.ceil(h));
  return makeCanvas(w, h);
}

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
  box(def, hideL, hideR, ui, uj, variant, freeze = false) {
    const key = `${def.id}|${hideL ? 1 : 0}${hideR ? 1 : 0}|${ui},${uj}|${variant}|${freeze}`;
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
    const cv = staticCanvas(2 * HW * SS + 2, hpx * SS + 2, freeze);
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
    s = { img: cv.transferToImageBitmap?.() || cv, ox: -HW - 1 / SS, oy: -h * ZH - 1 / SS, w: cv.width / SS, h: cv.height / SS };
    this.cache.set(key, s);
    return s;
  }

  /**
   * A texture multiplied by a tint and brightened a little, made once. Doing
   * this per tile instead would leave a pale fringe on every tile's soft edge.
   */
  dressed(tex, tint, lift) {
    const key = `D|${tex.img.src || tex.color}|${tint}|${lift}`;
    let c = this.cache.get(key);
    if (c) return c;
    const cv = makeCanvas(tex.size, tex.size);
    const g = cv.getContext('2d');
    g.drawImage(tex.img, 0, 0, tex.size, tex.size);
    if (lift) {
      g.globalCompositeOperation = 'color-dodge';
      g.fillStyle = lift;
      g.fillRect(0, 0, tex.size, tex.size);
    }
    if (tint && tint !== '#ffffff') {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = tint;
      g.fillRect(0, 0, tex.size, tex.size);
    }
    c = { img: cv, size: tex.size, span: tex.span, lit: tex.lit, color: tex.color };
    this.cache.set(key, c);
    return c;
  }

  /**
   * One tile of a building (see buildings.js). Its visible walls are drawn
   * storey by storey: a ground floor, upper floors whose windows are each lit
   * or dark, and a crown. The roof sits below the top of the walls, behind a
   * parapet on every edge that is not shared with the same building.
   *   par: which edges have a parapet (PE | PS | PW | PN)
   *   hideL / hideR: the left (+y) / right (+x) wall is covered by a neighbour
   *   colL / colR: which column of the lot's left / right wall this tile is
   *   ri, rj: the tile's own position, for the roof texture
   *   partyL / partyR: that wall faces a lower neighbouring building, so it is a blank side wall
   */
  building(lot, par, hideL, hideR, colL, colR, ri, rj, partyL = false, partyR = false) {
    const K = buildingKinds(lot.theme)[lot.ch];
    const style = K.styles[lot.style];
    const roof = this.dressed(this.assets.texture(style.roof), lot.tint, null);
    const tu = roof.span;
    const neonL = !hideL && lot.neon && colL === lot.neon.col ? lot.neon.color : '';
    const sd = (lot.seed % 5) + lot.style * 11;
    const balcony = style.balcony && lot.seed % 3 === 0;
    const key = `B|${style.base}|${lot.ch}${lot.style}|${lot.storeys}|${lot.tint}|${par}|${hideL ? '-' : `${colL % 4}${colL === 0 ? 'f' : ''}${neonL}${balcony ? 'b' : ''}${partyL ? 'p' : ''}`}|${hideR ? '-' : `${colR % 4}${colR === 0 ? 'f' : ''}${partyR ? 'p' : ''}`}|${hideL && hideR ? 0 : sd}|${ri % tu},${rj % tu}`;
    let s = this.cache.get(key);
    if (s) return s;
    const h = lot.h;
    const n = lot.storeys;
    const p = K.parapet;
    const crownH = h - n * STOREY;
    const topOnly = hideL && hideR;
    const M = 2; // margin, so neighbouring roof tiles can overlap a hair and leave no seam
    const cv = staticCanvas((2 * HW + 2 * M) * SS, ((topOnly ? 2 * HH : 2 * HH + h * ZH) + p * ZH + 2 * M) * SS, lot.theme === 'desert');
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const OX = (HW + M) * SS;
    const OY = (h * ZH + M) * SS;
    const flat = () => g.setTransform(SS, 0, 0, SS, OX, OY);
    const LIFT = '#34343c';
    const tex = (name) => this.dressed((name && this.assets.tex[name]) || this.assets.texture(style.fallback), lot.tint, LIFT);
    const partyTexture = lot.theme === 'desert' ? 'gulf_cladding' : 'fa_party';
    const hasParty = !!this.assets.tex[partyTexture] && !style.tower && !style.hall;
    const quad = (a, b, c, d, fill) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.lineTo(c[0], c[1]);
      g.lineTo(d[0], d[1]);
      g.closePath();
      g.fill();
    };

    const wall = (origin, ux, uy, col, shade, left, party) => {
      // Unit space of the wall: u across the tile (0..1), v down from the top (0..h).
      g.setTransform(ux * SS, uy * SS, 0, ZH * SS, OX + origin[0] * SS, OY + origin[1] * SS);
      g.save();
      g.beginPath();
      g.rect(0, 0, 1, h);
      g.clip();
      const half = col % 2;
      const c4 = col % 4;
      for (let k = 0; k < n; k++) {
        const vTop = h - (k + 1) * STOREY;
        // A hall has a loading door only in some bays; the rest is plain cladding.
        const blank = party && hasParty;
        const t = blank ? tex(partyTexture) : k === 0 && !(style.hall && c4 >= 2) ? tex(style.base) : tex(style.upper);
        const T = t.size;
        g.drawImage(t.img, (half * T) / 2, 0, T / 2, T, 0, vTop, 1, STOREY);
        (blank ? [] : t.lit || []).forEach((r, idx) => {
          if (Math.floor(((r[0] + r[2]) / 2) * 2) !== half) return;
          const x0 = Math.max(0, r[0] * 2 - half);
          const x1 = Math.min(1, r[2] * 2 - half);
          const y0 = vTop + r[1] * STOREY;
          const y1 = vTop + r[3] * STOREY;
          const state = windowState(sd, c4, k, idx);
          if (state === 'off') {
            // Dark, but still a window: the blinds and bars stay faintly there.
            g.globalCompositeOperation = 'multiply';
            g.fillStyle = style.tower ? '#2c3a4e' : '#18202e';
            g.fillRect(x0, y0, x1 - x0, y1 - y0);
            if (!style.tower) g.fillRect(x0, y0, x1 - x0, y1 - y0); // glass towers stay glassy; a house window goes black
            g.globalCompositeOperation = 'source-over';
            const sh = g.createLinearGradient(x0, y0, x1, y1);
            sh.addColorStop(0.35, 'rgba(120,160,200,0)');
            sh.addColorStop(0.5, 'rgba(120,160,200,0.10)');
            sh.addColorStop(0.65, 'rgba(120,160,200,0)');
            g.fillStyle = sh;
            g.fillRect(x0, y0, x1 - x0, y1 - y0);
            return;
          }
          let colour = r[4] || '#ffc070';
          if (state !== 'on') {
            if (lot.theme === 'desert') colour = state === 'cyan' ? '#cce8f3' : '#ffc886';
            else colour = state === 'cyan' ? '#46c8ff' : style.tower ? '#ffc070' : '#ff7ad9';
            g.globalCompositeOperation = 'color';
            g.fillStyle = colour;
            g.fillRect(x0, y0, x1 - x0, y1 - y0);
          }
          // The light spills a little onto the wall round it.
          g.globalCompositeOperation = 'lighter';
          const gx = (x0 + x1) / 2;
          const gy = (y0 + y1) / 2;
          const R = Math.max(x1 - x0, y1 - y0) * 0.95;
          const gl = g.createRadialGradient(gx, gy, 0, gx, gy, R);
          gl.addColorStop(0, rgba(colour, 0.26));
          gl.addColorStop(1, rgba(colour, 0));
          g.fillStyle = gl;
          g.fillRect(gx - R, gy - R, R * 2, R * 2);
          g.globalCompositeOperation = 'source-over';
        });
      }
      // The crown above the top storey.
      if (style.tower) {
        g.fillStyle = '#0f141b';
        g.fillRect(0, 0, 1, crownH);
        g.fillStyle = 'rgba(70,86,102,0.9)';
        for (let y = 0.14; y < crownH - 0.3; y += 0.1) g.fillRect(0.07, y, 0.86, 0.04);
        g.fillStyle = 'rgba(40,224,255,0.9)';
        g.fillRect(0, crownH - 0.16, 1, 0.05);
        g.globalCompositeOperation = 'lighter';
        const st = g.createLinearGradient(0, crownH - 0.4, 0, crownH + 0.12);
        st.addColorStop(0, 'rgba(40,224,255,0)');
        st.addColorStop(0.55, 'rgba(40,224,255,0.22)');
        st.addColorStop(1, 'rgba(40,224,255,0)');
        g.fillStyle = st;
        g.fillRect(0, crownH - 0.4, 1, 0.52);
        g.globalCompositeOperation = 'source-over';
      } else {
        const t = tex(style.crown);
        g.drawImage(t.img, (half * t.size) / 2, 0, t.size / 2, (t.size * crownH) / STOREY, 0, 0, 1, crownH);
        if (!style.hall) {
          // A cornice: a pale ledge with a shadow under it, and the coping on top.
          g.fillStyle = 'rgba(0,0,0,0.5)';
          g.fillRect(0, crownH - 0.03, 1, 0.09);
          g.fillStyle = 'rgba(205,215,225,0.22)';
          g.fillRect(0, crownH - 0.09, 1, 0.06);
        }
        g.fillStyle = rgba(style.coping, 0.9);
        g.fillRect(0, 0, 1, 0.07);
      }
      // Floor lines, so the storeys read.
      if (!style.hall) {
        g.fillStyle = 'rgba(0,0,0,0.28)';
        for (let k = 1; k < n; k++) g.fillRect(0, h - k * STOREY - 0.025, 1, 0.05);
      }
      if (col === 0) {
        // Where one building ends and the next begins: a joint, and a downpipe.
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(0, 0, 0.035, h);
        if (!style.tower && !style.hall && lot.theme !== 'desert') {
          g.fillStyle = 'rgba(22,27,34,0.95)';
          g.fillRect(0.085, crownH * 0.5, 0.04, h - crownH * 0.5);
          g.fillStyle = 'rgba(90,104,118,0.5)';
          g.fillRect(0.085, crownH * 0.5, 0.012, h - crownH * 0.5);
          g.fillStyle = 'rgba(12,15,20,0.95)';
          for (let y = crownH + 0.5; y < h; y += 0.9) g.fillRect(0.07, y, 0.07, 0.05);
        }
      }
      if (left && balcony && !party) {
        // Iron balconies along the upper floors.
        for (let k = 1; k < n; k++) {
          const v = h - k * STOREY;
          g.fillStyle = 'rgba(14,17,23,0.96)';
          g.fillRect(0, v - 0.075, 1, 0.075);
          g.fillRect(0, v - 0.56, 1, 0.035);
          g.fillStyle = 'rgba(30,36,45,0.9)';
          for (let x = 0.03; x < 1; x += 0.105) g.fillRect(x, v - 0.56, 0.022, 0.5);
          g.fillStyle = 'rgba(150,170,190,0.18)';
          g.fillRect(0, v - 0.56, 1, 0.012);
        }
      }
      if (left && neonL && !party) {
        // A light-box sign, one floor up: bars of light, not letters.
        const top = h - 2 * STOREY + 0.22;
        const tall = STOREY - 0.5;
        g.fillStyle = 'rgba(6,8,12,0.95)';
        g.fillRect(0.36, top, 0.28, tall);
        g.fillStyle = 'rgba(70,84,98,0.8)';
        g.fillRect(0.36, top, 0.28, 0.03);
        g.fillRect(0.36, top + tall - 0.03, 0.28, 0.03);
        for (let b = 0; b < 5; b++) {
          const y = top + 0.14 + b * ((tall - 0.28) / 4.4);
          const w = 0.1 + hash2(lot.seed, b, 61) * 0.12;
          const x = 0.5 - w / 2 + (hash2(lot.seed, b, 62) - 0.5) * 0.04;
          g.fillStyle = b === 2 ? '#ffffff' : neonL;
          g.fillRect(x, y, w, 0.085);
        }
        g.globalCompositeOperation = 'lighter';
        const gl = g.createRadialGradient(0.5, top + tall / 2, 0, 0.5, top + tall / 2, 1.15);
        gl.addColorStop(0, rgba(neonL, 0.42));
        gl.addColorStop(1, rgba(neonL, 0));
        g.fillStyle = gl;
        g.fillRect(-0.7, top - 0.7, 2.4, tall + 1.4);
        g.globalCompositeOperation = 'source-over';
      }
      // Shading: the wall away from the light is darker, and every wall darkens toward the street.
      g.fillStyle = `rgba(4,7,16,${shade})`;
      g.fillRect(0, 0, 1, h);
      const gr = g.createLinearGradient(0, h - 1.2, 0, h);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.3)');
      g.fillStyle = gr;
      g.fillRect(0, h - 1.2, 1, 1.2);
      g.restore();
    };
    if (!hideL) wall(P(0, 1, h), HW, HH, colL, 0.26, true, partyL);
    if (!hideR) wall(P(1, 1, h), HW, -HH, colR, 0.03, false, partyR);

    // The roof, sunk behind the parapets. Where a near edge has a parapet the
    // roof is hidden behind it, which is what clipping to that edge's line does.
    flat();
    g.save();
    const behind = (a, b) => {
      const dx = (b[0] - a[0]) * 4;
      const dy = (b[1] - a[1]) * 4;
      g.beginPath();
      g.moveTo(a[0] - dx, a[1] - dy);
      g.lineTo(b[0] + dx, b[1] + dy);
      g.lineTo(b[0] + dx, b[1] + dy - 900);
      g.lineTo(a[0] - dx, a[1] - dy - 900);
      g.closePath();
      g.clip();
    };
    if (par & PS) behind(P(0, 1, h), P(1, 1, h));
    if (par & PE) behind(P(1, 1, h), P(1, 0, h));
    {
      const o = P(0, 0, h - p);
      g.setTransform(HW * SS, HH * SS, -HW * SS, HH * SS, OX + o[0] * SS, OY + o[1] * SS);
      const T = roof.size;
      const e = 0.04;
      g.drawImage(roof.img, ((ri % tu) * T) / tu, ((rj % tu) * T) / tu, T / tu, T / tu, -e, -e, 1 + 2 * e, 1 + 2 * e);
      // Patches, stains and seams, different on every tile.
      const v = hash2(ri, rj, 83);
      if (v < 0.3) {
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(0.15 + hash2(ri, rj, 84) * 0.4, 0.15 + hash2(ri, rj, 85) * 0.4, 0.25 + v, 0.2 + hash2(ri, rj, 86) * 0.3);
      } else if (v < 0.45) {
        g.fillStyle = 'rgba(150,175,200,0.07)';
        g.fillRect(0.1, 0.1 + hash2(ri, rj, 87) * 0.6, 0.8, 0.07);
      }
      // The parapets shade the roof beside them.
      const shadeEdge = (x, y, w, hh, gx0, gy0, gx1, gy1) => {
        const sg = g.createLinearGradient(gx0, gy0, gx1, gy1);
        sg.addColorStop(0, 'rgba(0,0,0,0.42)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = sg;
        g.fillRect(x, y, w, hh);
      };
      if (par & PN) shadeEdge(0, 0, 1, 0.5, 0, 0.1, 0, 0.5);
      if (par & PE) shadeEdge(0.55, 0, 0.45, 1, 1, 0, 0.6, 0);
    }
    g.restore();
    flat();
    const t = style.hall ? 0.09 : 0.14;
    const cop = style.coping;
    // The far parapets show their inner faces; then the tops of all four.
    if (par & PN) quad(P(0, t, h), P(1, t, h), P(1, t, h - p), P(0, t, h - p), '#141a21');
    if (par & PW) quad(P(t, 0, h), P(t, 1, h), P(t, 1, h - p), P(t, 0, h - p), '#2a333d');
    if (par & PN) quad(P(0, 0, h), P(1, 0, h), P(1, t, h), P(0, t, h), rgba(cop, 1));
    if (par & PW) quad(P(0, 0, h), P(t, 0, h), P(t, 1, h), P(0, 1, h), rgba(cop, 1));
    if (par & PS) quad(P(0, 1 - t, h), P(1, 1 - t, h), P(1, 1, h), P(0, 1, h), rgba(cop, 1));
    if (par & PE) quad(P(1 - t, 0, h), P(1, 0, h), P(1, 1, h), P(1 - t, 1, h), rgba(cop, 1));
    const line = (a, b, st, w) => {
      g.strokeStyle = st;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    };
    if (par & PS) line(P(0, 1 - t, h), P(1, 1 - t, h), 'rgba(0,0,0,0.5)', 0.7);
    if (par & PE) line(P(1 - t, 0, h), P(1 - t, 1, h), 'rgba(0,0,0,0.5)', 0.7);
    if (!hideL) line(P(0, 1, h), P(1, 1, h), 'rgba(215,232,255,0.3)', 0.8);
    if (!hideR) line(P(1, 1, h), P(1, 0, h), 'rgba(215,232,255,0.38)', 0.8);
    if (!hideL && !hideR) line(P(1, 1, h), P(1, 1, 0), 'rgba(0,0,0,0.35)', 0.9);
    g.setTransform(1, 0, 0, 1, 0, 0);
    s = { img: cv.transferToImageBitmap?.() || cv, ox: -HW - M, oy: -h * ZH - M, w: cv.width / SS, h: cv.height / SS };
    this.cache.set(key, s);
    return s;
  }

  /**
   * The two visible sides of an upright slab [x0, y0, x1, y1] of height h, in
   * tile units, drawn into a sprite whose origin is (OX, OY). `skin` is a
   * dressed texture, or a colour for a plain slab.
   */
  slabSides(g, OX, OY, [x0, y0, x1, y1], h, skin, ui = 0, uj = 0) {
    const draw = (origin, ux, uy, len, from, shade) => {
      g.setTransform(ux * SS, uy * SS, 0, ZH * SS, OX + origin[0] * SS, OY + origin[1] * SS);
      if (typeof skin === 'string') {
        g.fillStyle = skin;
        g.fillRect(0, 0, len, h);
      } else {
        const T = skin.size;
        g.drawImage(skin.img, (from / 2) * T, T * (1 - Math.min(1, h / 2)), (len / 2) * T, T * Math.min(1, h / 2), 0, 0, len, h);
      }
      g.fillStyle = `rgba(4,7,16,${shade})`;
      g.fillRect(0, 0, len, h);
    };
    draw(P(x0, y1, h), HW, HH, x1 - x0, (ui % 2) + x0, 0.3);
    draw(P(x1, y1, h), HW, -HH, y1 - y0, (uj % 2) + (1 - y1), 0.05);
  }

  /**
   * A thin wall through the middle of its tile (see walls.js). mask: which
   * ways it runs. A `cut` wall gets the flat dark top with a bright outline
   * that says "this wall goes on up; it has been cut away so you can see in".
   */
  thinWall(def, mask, ui, uj) {
    const key = `T|${def.id}|${mask}|${ui % 2},${uj % 2}`;
    let s = this.cache.get(key);
    if (s) return s;
    const h = def.h;
    const lo = 0.5 - def.thin / 2;
    const hi = 0.5 + def.thin / 2;
    const M = 2;
    const cv = staticCanvas((2 * HW + 2 * M) * SS, (2 * HH + h * ZH + 2 * M) * SS, def.id === 'gulf_room_wall' || def.id === 'rural_room_wall');
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const OX = (HW + M) * SS;
    const OY = (h * ZH + M) * SS;
    const skin = this.dressed(this.assets.texture(def.side), null, '#34343c');
    // Far arms first, so the near ones draw over them.
    const arms = [];
    if (mask & AN) arms.push([lo, 0, hi, hi]);
    if (mask & AW) arms.push([0, lo, hi, hi]);
    if (mask & AE) arms.push([lo, lo, 1, hi]);
    if (mask & AS) arms.push([lo, lo, hi, 1]);
    for (const arm of arms) this.slabSides(g, OX, OY, arm, h, skin, ui, uj);
    g.setTransform(SS, 0, 0, SS, OX, OY);
    g.fillStyle = def.cut ? '#0a0f16' : '#3a444e';
    for (const [x0, y0, x1, y1] of arms.concat([[lo, lo, hi, hi]])) {
      g.beginPath();
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) g.lineTo(...P(x, y, h));
      g.closePath();
      g.fill();
    }
    // The outline of the whole top, not of each arm.
    g.strokeStyle = def.cut ? 'rgba(150,225,255,0.75)' : 'rgba(215,232,255,0.3)';
    g.lineWidth = 0.8;
    g.beginPath();
    const seg = (ax, ay, bx, by) => {
      g.moveTo(...P(ax, ay, h));
      g.lineTo(...P(bx, by, h));
    };
    if (mask & AE) (seg(hi, lo, 1, lo), seg(hi, hi, 1, hi));
    else seg(hi, lo, hi, hi);
    if (mask & AW) (seg(0, lo, lo, lo), seg(0, hi, lo, hi));
    else seg(lo, lo, lo, hi);
    if (mask & AS) (seg(lo, hi, lo, 1), seg(hi, hi, hi, 1));
    else seg(lo, hi, hi, hi);
    if (mask & AN) (seg(lo, 0, lo, lo), seg(hi, 0, hi, lo));
    else seg(lo, lo, hi, lo);
    g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
    s = { img: cv.transferToImageBitmap?.() || cv, ox: -HW - M, oy: -h * ZH - M, w: cv.width / SS, h: cv.height / SS };
    this.cache.set(key, s);
    return s;
  }

  /**
   * A door in line with its wall: two posts, and a leaf between them when it
   * is shut. axis: the way the wall runs. h: the height of that wall.
   */
  doorPanel(axis, open, h) {
    const key = `P|${axis}|${open ? 1 : 0}|${h}`;
    let s = this.cache.get(key);
    if (s) return s;
    const post = h + 0.14;
    const M = 2;
    const cv = makeCanvas((2 * HW + 2 * M) * SS, (2 * HH + post * ZH + 2 * M) * SS);
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const OX = (HW + M) * SS;
    const OY = (post * ZH + M) * SS;
    const leafSkin = this.dressed(this.assets.texture('wall_metal'), null, '#404048');
    const along = (a, b, half) => (axis === 'x' ? [a, 0.5 - half, b, 0.5 + half] : [0.5 - half, a, 0.5 + half, b]);
    const cap = (r, z, fill) => {
      g.setTransform(SS, 0, 0, SS, OX, OY);
      g.fillStyle = fill;
      g.beginPath();
      for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]) g.lineTo(...P(x, y, z));
      g.closePath();
      g.fill();
    };
    const drawPost = (r) => {
      this.slabSides(g, OX, OY, r, post, '#28313b');
      cap(r, post, '#4a5662');
    };
    if (open) {
      // The sill the leaf slides along.
      cap(along(0.1, 0.9, 0.06), 0.02, 'rgba(14,19,26,0.92)');
      cap(along(0.1, 0.9, 0.015), 0.025, 'rgba(120,150,170,0.5)');
    }
    drawPost(along(0, 0.1, 0.1));
    if (!open) {
      const leaf = along(0.1, 0.9, 0.05);
      this.slabSides(g, OX, OY, leaf, h - 0.04, leafSkin);
      cap(leaf, h - 0.04, '#39434e');
      // A bar across the face of the leaf, so it reads as a door and not a stretch of wall.
      const face = axis === 'x' ? [P(0.1, 0.55, (h - 0.04) * 0.62), P(0.9, 0.55, (h - 0.04) * 0.62)] : [P(0.55, 0.9, (h - 0.04) * 0.62), P(0.55, 0.1, (h - 0.04) * 0.62)];
      g.setTransform(SS, 0, 0, SS, OX, OY);
      g.strokeStyle = 'rgba(255,176,32,0.75)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(...face[0]);
      g.lineTo(...face[1]);
      g.stroke();
    }
    drawPost(along(0.9, 1, 0.1));
    g.setTransform(1, 0, 0, 1, 0, 0);
    s = { img: cv, ox: -HW - M, oy: -post * ZH - M, w: cv.width / SS, h: cv.height / SS, post };
    this.cache.set(key, s);
    return s;
  }

  /** Chain-link fence joining whichever neighbours it has. mask bits: +x, -x, +y, -y. */
  fence(def, mask, freeze = false) {
    const key = `fence|${mask}|${freeze}`;
    let s = this.cache.get(key);
    if (s) return s;
    const h = def.h;
    const cv = staticCanvas(2 * HW * SS + 2, (2 * HH + h * ZH) * SS + 2, freeze);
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
    s = { img: cv.transferToImageBitmap?.() || cv, ox: -HW - 1 / SS, oy: -h * ZH - 1 / SS, w: cv.width / SS, h: cv.height / SS };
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
    gl.addColorStop(0.3, rgba(def.light.color, 0.7));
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
export function buildStatics(level, art, camera) {
  const { W, H, json } = level;
  const statics = [];
  const lights = [];
  const contact = [];
  const port = portLayout(level, art.assets);
  const depthAt = footprintDepth(level, port?.buildings);
  const depth = depthAt || ((x, y) => x + y);
  let gorge;
  const canyon = gorgeOf(json);
  const cut = () => gorge ??= new Gorge(level, { horizon: new FieldHorizon(level, null, null, { x: RURAL_FAR_BANK }) });
  function placeProp(def, i, j, r, outside = false) {
    const [sx, sy] = def.span || [1, 1];
    const s = art.prop(def, Math.floor(r * 97), !!def.mirror);
    const tree = def.id.startsWith('tree');
    const k = tree ? 0.88 + hash2(i, j, 23) * 0.26 : 1;
    const cx = isoX(i + sx / 2, j + sy / 2);
    const cy = isoY(i + sx / 2, j + sy / 2);
    const w = s.w * k;
    const h = s.h * k;
    if (json.theme === 'desert' && def.span && def.vis === 2) {
      // Recessed lights at the occupied base, below eye level. Only the
      // stone and sand receive the pool; the art carries its own highlights.
      const bronze = def.id === 'gulf_monument';
      for (const offset of [0.12, 0.88]) lights.push({
        x: i + offset * sx, y: j + sy, color: bronze ? '#ffbd72' : '#ffe1ac',
        r: bronze ? 3.6 : 2.7, a: bronze ? 0.50 : 0.35, ground: true,
      });
    }
    if (outside && def.span && json.theme === 'rural' && !def.sceneryOnly && !(json.railway && def.id === 'rural_siding')) {
      const base = exteriorBase(def, art.assets);
      statics.push({ ...base, x: cx - base.ox, y: cy - base.oy, d: depth(i + sx / 2, j + sy / 2) - 0.02, a: 1, tall: false });
    }
    let img = s.img, x = cx - w / 2, y = cy - h * (1 + s.foot);
    const wetReeds = canyon && def.id === 'rural_reeds' && json.ground[j]?.[i] === 'w';
    if (wetReeds) {
      // The clumps grow on a shallow shelf just visible beyond the near rim.
      // Offset the roots riverward, lower them to the water and mask any
      // leaves hidden by the foreground. They cast no shadow on the field.
      const gorge = cut();
      const shelf = gorge.deep.px / (2 * HH) - 0.65 + 0.82 * r;
      x -= shelf * HW;
      y += gorge.deep.px - shelf * HH;
      const bed = makeCanvas(img.width, img.height);
      const water = bed.getContext('2d');
      const roots = (1 + s.foot) * bed.height;
      for (let n = 0; n < 14; n++) {
        const px = (0.24 + 0.52 * hash2(n,i,j)) * bed.width;
        const py = roots - 1.8 + 2.2 * Math.sin(n * 3.2);
        water.fillStyle = n % 4 ? '#3a4443' : '#819090';
        water.beginPath();
        water.ellipse(px, py, 1 + 4 * hash2(n,j,81), 1.1, 0, 0, Math.PI * 2);
        water.fill();
      }
      water.drawImage(img, 0, -2);
      img = gorge.clip(bed, { x, y, w, h });
    }
    if (outside && def.id === 'rural_railbridge') {
      y -= bridgeLift(json) * 2 * HH;
      const gorge = canyon && cut();
      const waterDepth = gorge ? gorge.deep.px : PIER_DEPTH * ZH;
      const reflection = bridgeReflection(s, waterDepth);
      if (gorge) {
        // The top projects into this strip. Underneath, the girder and
        // masonry disappear behind the same bank silhouette as the water.
        img = gorge.clip(img, { x, y, w, h }, { above: g => g.fillRect(i - 0.16, j + 0.24, sx + 0.32, 1.6) });
        finishBridgeRails(img, s);
        reflection.img = gorge.clip(reflection.img, { x, y, w, h: reflection.h }, { water: true });
      }
      statics.push({ ...reflection, x, y, d: depth(i, j) - 1, a: 1, tall: false });
    }
    statics.push({
      d: depth(i + sx / 2, j + sy / 2) + (def.hide ? 0.42 : 0) + (tree ? 0.05 : 0),
      img, x, y, w, h, tall: tree || (def.span && def.vis === 2), a: 1,
    });
    if (!outside && !wetReeds && (json.theme === 'desert' || (def.id !== 'lamp' && def.id !== 'neon'))) {
      const shadow = { x: i + sx / 2, y: j + sy / 2, r: tree ? 1.25 : 0.42 * Math.max(sx, sy) + 0.3 };
      if (json.theme === 'desert' || json.theme === 'rural') Object.assign(shadow, { img: s.img, w, h, foot: s.foot });
      if (json.theme === 'desert' && def.span && def.vis === 2 && def.id !== 'gulf_monument') shadow.pad = def.span;
      contact.push(shadow);
    }
  }
  const lay = layoutBuildings(level);
  const blk = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? null : BLOCKS[json.blocks[j][i]] || null);
  const solid = (i, j, h) => {
    const b = blk(i, j);
    return !!b && b.shape === 'box' && !b.inset && !b.glass && !b.thin && lay.h[j * W + i] >= h - 0.01;
  };
  const walls = layoutWalls(level);
  const lotOf = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : lay.lotAt[j * W + i]);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      if (port?.covered[j * W + i]) continue;
      const def = blockAppearance(json.blocks[j][i], json.theme, i, j);
      if (!def || def.shape === 'none') continue;
      const bx = isoX(i, j);
      const by = isoY(i, j);
      const r = hash2(i, j, 17);
      if (def.light) lights.push({ x: i + (def.span?.[0] ?? 1) / 2 + (def.light.dx || 0), y: j + (def.span?.[1] ?? 1) / 2 + (def.light.dy || 0), z: def.light.z ?? def.h * 0.7, ...def.light });
      const lotN = lotOf(i, j);
      if (lotN) {
        // A tile of a building: dressed by the lot it belongs to.
        const lot = lay.lots[lotN - 1];
        const K = buildingKinds(lot.theme)[lot.ch];
        const style = K.styles[lot.style];
        const hideL = solid(i, j + 1, lot.h);
        const hideR = solid(i + 1, j, lot.h);
        // A parapet wherever the roof does not carry on at the same level into the same building,
        // and no taller wall stands there instead.
        const edge = (ii, jj) => lotOf(ii, jj) !== lotN && !solid(ii, jj, lot.h + 0.05);
        const par = (edge(i + 1, j) ? PE : 0) | (edge(i, j + 1) ? PS : 0) | (edge(i - 1, j) ? PW : 0) | (edge(i, j - 1) ? PN : 0);
        const colL = i - lot.x0;
        const colR = lot.y1 - 1 - j;
        // A wall that looks onto a lower building next door is a blank side wall.
        const partyL = !hideL && lotOf(i, j + 1) !== 0;
        const partyR = !hideR && lotOf(i + 1, j) !== 0;
        const s = art.building(lot, par, hideL, hideR, colL, colR, i, j, partyL, partyR);
        statics.push({ d: depth(i + 0.5, j + 0.5), img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: true, a: 1 });
        // Light from shop windows, doorways and beacons falls on the ground in front.
        const sd = (lot.seed % 5) + lot.style * 11;
        const spill = (col, x, y) => {
          const name = style.hall && col % 4 >= 2 ? style.upper : style.base;
          const t = art.assets.tex[name];
          if (!t || !t.lit) return;
          t.lit.forEach((q, idx) => {
            if (Math.floor(((q[0] + q[2]) / 2) * 2) !== col % 2) return;
            if (windowState(sd, col % 4, 0, idx) !== 'off') lights.push({ x, y, color: q[4] || '#ffc070', r: 2.4, a: 0.26, ground: true });
          });
        };
        if (!hideL && !partyL) spill(colL, i + 0.5, j + 1.6);
        if (!hideR && !partyR) spill(colR, i + 1.6, j + 0.5);
        if (!hideL && !partyL && lot.neon && colL === lot.neon.col) lights.push({ x: i + 0.5, y: j + 1.25, z: STOREY * 1.5, color: lot.neon.color, r: 3.4, a: 0.42 });
        continue;
      }
      if (def.thin) {
        const s = art.thinWall(def, walls.arms[j * W + i], i, j);
        statics.push({ d: depth(i + 0.5, j + 0.5), img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: def.h >= 1, a: 1 });
        continue;
      }
      if (def.shape === 'box') {
        const hideL = !def.inset && !def.glass && solid(i, j + 1, def.h);
        const hideR = !def.inset && !def.glass && solid(i + 1, j, def.h);
        const variant = def.variants ? 1 + Math.floor(r * def.variants) : 0;
        const s = art.box(def, hideL, hideR, i % 6, j % 6, variant, json.theme === 'desert' || json.theme === 'rural');
        statics.push({ d: depth(i + 0.5, j + 0.5), img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: def.h >= 1, a: 1 });
      } else if (def.shape === 'fence') {
        const link = (ii, jj) => {
          const o = blk(ii, jj);
          return !!o && (o.shape === 'fence' || o.shape === 'box');
        };
        const mask = (link(i + 1, j) ? 1 : 0) | (link(i - 1, j) ? 2 : 0) | (link(i, j + 1) ? 4 : 0) | (link(i, j - 1) ? 8 : 0);
        const s = art.fence(def, mask, json.theme === 'desert' || json.theme === 'rural');
        statics.push({ d: depth(i + 0.5, j + 0.5), img: s.img, x: bx + s.ox, y: by + s.oy, w: s.w, h: s.h, tall: false, a: 1 });
      } else if (def.shape === 'prop') {
        placeProp(def, i, j, r);
      }
    }
  }
  // Outside coordinates denote the same north-west anchor as an editor stamp,
  // but never enter either rule grid.
  const scenery = json.theme === 'rural' ? visibleScenery(json, camera) : json.scenery || [];
  for (const { ch, x, y } of scenery) {
    if (ch === '[' && json.theme === 'rural' && art.assets.props.rural_canal_pumps) continue; // baked below feet and fence
    const def = blockAppearance(ch, json.theme, x, y);
    if (!def || def.shape !== 'prop') continue;
    const [w, h] = def.span || [1, 1];
    if (!def.sceneryOnly && x < W && y < H && x + w > 0 && y + h > 0) continue;
    placeProp(def, x, y, hash2(x, y, 17), true);
  }
  if (json.theme === 'rural') {
    for (const door of json.entities.filter(e => e.type === 'door')) {
      lights.push({ x: door.x, y: door.y, color: '#6fbdec', r: 3.1, a: 0.30, ground: true });
    }
  }
  // What stands on the roofs.
  for (const lot of lay.lots) {
    const z = lot.h - buildingKinds(lot.theme)[lot.ch].parapet;
    for (const it of lot.items) {
      if (port?.covered[it.j * W + it.i]) continue;
      const set = art.assets.propSet(it.name);
      if (!set.length) continue; // no art for it yet
      const s = set[Math.floor(hash2(it.i, it.j, 29) * set.length)];
      const cx = isoX(it.i + 0.5, it.j + 0.5);
      const cy = isoY(it.i + 0.5, it.j + 0.5, z);
      statics.push({ d: depth(it.i + 0.5, it.j + 0.5) + 0.02, img: s.img, x: cx - s.w / 2, y: cy - s.h * (1 + s.foot), w: s.w, h: s.h, tall: true, a: 1 });
      if (it.name === 'roof_mast') lights.push({ x: it.i + 0.5, y: it.j + 0.5, z: z + s.h / ZH - 0.1, color: '#ff4545', r: 1.1, a: 0.5, glow: true });
      if (it.name === 'roof_billboard') lights.push({ x: it.i + 0.5, y: it.j + 0.5, z: z + 1.2, color: '#28e0ff', r: 4, a: 0.4, glow: true });
    }
  }
  if (port) addPortStatics(port, level, art.assets, depth, statics, contact);
  statics.sort((p, q) => p.d - q.d || p.x - q.x);
  const overhead = json.theme === 'rural' ? new OverheadLines(json, scenery) : null;
  return { statics, lights, contact, depthAt, overhead };
}
