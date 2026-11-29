// Cable attachment points measured on the keyed sprites at zoom 1. Use the
// same world origin as their feet, independent of camera and device pixels.
import { HW, HH, isoX, isoY, makeCanvas } from './iso.js';

const phases = [[-41, -129], [41, -129], [-52, -98], [51, -98], [-62, -60], [62, -60]];
const shield = [0, -177];
const bells = [[-30, -132], [-3, -118], [26, -105]];
const centre = (p, w, h) => [isoX(p.x + w / 2, p.y + h / 2), isoY(p.x + w / 2, p.y + h / 2)];
const pin = ([x, y], [dx, dy]) => [x + dx, y + dy];

function circuitsOf(scenery, ch) {
  const circuits = new Map();
  for (const p of scenery) {
    if (p.ch !== ch || !p.line) continue;
    if (!circuits.has(p.line)) circuits.set(p.line, []);
    circuits.get(p.line).push(p);
  }
  for (const supports of circuits.values()) {
    supports.sort(ch === '(' ? (a, b) => a.x - b.x : (a, b) => a.y - b.y || a.x - b.x);
  }
  return circuits.values();
}

export function lineSpans(scenery, ch) {
  const spans = [];
  for (const supports of circuitsOf(scenery, ch)) {
    for (let i = 1; i < supports.length; i++) spans.push([supports[i - 1], supports[i]]);
  }
  return spans;
}

// Repeat the final pole pitch beyond all possible camera positions. Include
// one support beyond the rectangle so even its last visible wire has an end.
export function visibleScenery(doc, camera) {
  const placed = doc.scenery || [];
  if (!camera || !placed.some(p => p.repeat)) return placed;
  const result = [...placed];
  const mx = camera.vw / (2 * 0.45) + 220, my = camera.vh / (2 * 0.45) + 220;
  for (const ch of ['Z', '(']) for (const line of circuitsOf(placed, ch)) {
    if (line.length < 2) continue;
    for (const [end, prev] of [[line[0], line[1]], [line.at(-1), line.at(-2)]]) {
      if (!end.repeat) continue;
      const dx = end.x - prev.x, dy = end.y - prev.y;
      if (!dx && !dy) continue;
      for (let x = end.x + dx, y = end.y + dy; ; x += dx, y += dy) {
        result.push({ ch, x, y, line: end.line });
        const sx = isoX(x, y), sy = isoY(x, y);
        if (sx < -doc.height * HW - mx || sx > doc.width * HW + mx ||
            sy < -my || sy > (doc.width + doc.height) * HH + my) break;
      }
    }
  }
  return result;
}

export function cablePaths(doc, scenery) {
  const cables = [];
  const wire = (a, b, sag, fine = false) => cables.push({ a, b, sag, fine });
  for (const [a, b] of lineSpans(scenery, 'Z')) {
    const sag = Math.min(40, Math.hypot(a.x - b.x, a.y - b.y) * 0.94);
    const start = centre(a, 2, 2), end = centre(b, 2, 2);
    for (const offset of phases) wire(pin(start, offset), pin(end, offset), sag);
    wire(pin(start, shield), pin(end, shield), sag * 0.65, true);
  }
  for (const p of scenery.filter(p => p.ch === '}')) {
    const towers = scenery.filter(q => q.ch === 'Z' && q.line === p.line);
    towers.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const gantry = centre(p, 3, 1);
    if (towers.length) {
      const mast = centre(towers[0], 2, 2);
      bells.forEach((bell, i) => wire(pin(mast, phases[i * 2]), pin(gantry, bell), 12));
    }
    // The three transformer bushings are on the near end of the painted bus.
    for (let y = p.y - 2; y <= p.y; y++) for (let x = p.x - 3; x < p.x + 3; x++) {
      if (doc.blocks[y]?.[x] !== '6') continue;
      const bus = centre({ x, y }, 4, 3);
      [[-47, -79], [-23, -73], [0, -66]].forEach((lug, i) => wire(pin(gantry, bells[i]), pin(bus, lug), 6));
    }
  }
  for (const [a, b] of lineSpans(scenery, '(')) {
    for (const offset of [[-6, -81], [6, -77]]) {
      wire(pin(centre(a, 1, 1), offset), pin(centre(b, 1, 1), offset), 7, true);
    }
  }
  return cables;
}

// Index curves into small world-aligned tiles. Rasterise on first sight at
// double resolution and blit the same samples as the camera slides beneath.
const SIZE = 256, PAD = 2;
const surface = (w, h) => typeof OffscreenCanvas === 'undefined' ? makeCanvas(w, h) : new OffscreenCanvas(w, h);
export class OverheadLines {
  constructor(doc, scenery) {
    this.tiles = new Map();
    this.visible = new Map();
    for (const cable of cablePaths(doc, scenery)) this.index(cable);
  }

  index({ a, b, sag, fine }) {
    const count = Math.max(3, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 18));
    const path = new Path2D(), tiles = new Set();
    let prev = a;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      // Normalised catenary, zero deflection at either clamp.
      const drop = sag * (Math.cosh(1) - Math.cosh(2 * t - 1)) / (Math.cosh(1) - 1);
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t + drop;
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
      const x0 = Math.floor(Math.min(prev[0], x) - PAD), x1 = Math.ceil(Math.max(prev[0], x) + PAD);
      const y0 = Math.floor(Math.min(prev[1], y) - PAD), y1 = Math.ceil(Math.max(prev[1], y) + PAD);
      for (let row = Math.floor(y0 / SIZE); row < Math.ceil(y1 / SIZE); row++) {
        for (let col = Math.floor(x0 / SIZE); col < Math.ceil(x1 / SIZE); col++) {
          const key = col + ',' + row;
          tiles.add(key);
          let tile = this.tiles.get(key);
          if (!tile) {
            tile = { wires: [], x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
            this.tiles.set(key, tile);
          }
          tile.x0 = Math.max(col * SIZE, Math.min(tile.x0, x0));
          tile.x1 = Math.min((col + 1) * SIZE, Math.max(tile.x1, x1));
          tile.y0 = Math.max(row * SIZE, Math.min(tile.y0, y0));
          tile.y1 = Math.min((row + 1) * SIZE, Math.max(tile.y1, y1));
        }
      }
      prev = [x, y];
    }
    for (const key of tiles) this.tiles.get(key).wires.push({ path, fine });
  }

  raster(bounds, scale) {
    // Round the crop out to whole samples even on the half-resolution level.
    const x = 2 * Math.floor(bounds.x0 / 2), y = 2 * Math.floor(bounds.y0 / 2);
    const w = 2 * Math.ceil(bounds.x1 / 2) - x, h = 2 * Math.ceil(bounds.y1 / 2) - y;
    let source = surface(2 * w, 2 * h);
    const ink = source.getContext('2d');
    ink.setTransform(2, 0, 0, 2, -2 * x, -2 * y);
    for (const { path, fine } of bounds.wires) {
      ink.strokeStyle = fine ? '#333b3e' : '#20262d';
      ink.lineWidth = fine ? 1.1 : 1.8;
      ink.stroke(path);
      ink.strokeStyle = fine ? '#929794' : '#a9aeab';
      ink.lineWidth = fine ? 0.34 : 0.61;
      ink.stroke(path);
    }
    // Minify once in world space; successive subpixel pans sample the same
    // filtered coverage instead of skipping alternate strands of the wire.
    if (scale < 2) {
      const reduced = surface(w * scale, h * scale);
      const ctx = reduced.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, reduced.width, reduced.height);
      source = reduced;
    }
    return { img: source.transferToImageBitmap?.() || source, x, y, w, h };
  }

  draw(g, view, pixels) {
    const scale = pixels >= 1.35 ? 2 : pixels >= 0.75 ? 1 : 0.5;
    const left = Math.floor(view.x0 / SIZE), right = Math.floor(view.x1 / SIZE);
    const top = Math.floor(view.y0 / SIZE), bottom = Math.floor(view.y1 / SIZE);
    const window = this.window;
    if (!window || window.left !== left || window.right !== right || window.top !== top ||
        window.bottom !== bottom || window.scale !== scale) {
      const prev = this.visible;
      this.visible = new Map();
      for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
        const key = i + ',' + j, bounds = this.tiles.get(key);
        if (!bounds) continue;
        const reuse = window?.scale === scale && prev.get(key);
        this.visible.set(key, reuse || this.raster(bounds, scale));
        if (reuse) prev.delete(key);
      }
      for (const tile of prev.values()) tile.img.close?.();
      this.window = { left, right, top, bottom, scale };
    }
    for (const tile of this.visible.values()) g.drawImage(tile.img, tile.x, tile.y, tile.w, tile.h);
  }
}
