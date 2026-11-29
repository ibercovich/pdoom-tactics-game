// Rail alignments are in tile coordinates. Constant end tangents continue
// through every visible horizon chunk, regardless of window size or zoom.
import { clamp, hash2 } from '../sim/util.js';
import { HW, HH, ZH, fromIso } from './iso.js';

function ease(x, from, to) {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

export function railRoutes(doc) {
  const layout = doc.railway;
  if (!layout) return [];
  const { westY, eastY, turnout, bend, tangent } = layout;
  const through = x => westY + (eastY - westY) * ease(x, bend, tangent);
  const routes = [{ from: -Infinity, to: Infinity, y: through }];
  for (const p of (doc.scenery || []).filter(p => p.ch === '8' && p.x > turnout)) {
    const endY = p.y + 1;
    routes.push({ from: turnout, to: p.x + 12,
      y: x => through(Math.min(x, p.x)) - (through(p.x) - endY) * ease(x, turnout, p.x), siding: p });
  }
  return routes;
}

// The registered painting spans 16 tiles between rail tips. Its centreline
// passes through its footprint centre; its near and far rails are ±0.29 tiles.
export const RAIL_HALF_GAUGE = 0.29;
export const BRIDGE_SPAN = 16;
export const PIER_DEPTH = 4.02; // rail plane to the centres of the two wet foundations, in ZH

export function bridgeLift(doc) {
  return doc.theme === 'rural' && doc.gorge ? 0 : PIER_DEPTH * ZH / (2 * HH);
}

// The end plates extend a few pixels past the bright rail tips. Continue
// the steel web and its polished head over the caps into the ballast.
export function finishBridgeRails(canvas, sprite) {
  const g = canvas.getContext('2d'), scale = canvas.width / sprite.w;
  g.save();
  g.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height * (1 + sprite.foot));
  g.transform(HW, HH, -HW, HH, 0, 0);
  for (const direction of [-1, 1]) {
    const end = direction * BRIDGE_SPAN / 2;
    for (const [half, down, rgb] of [[0.049,0.068,'77,66,57'], [0.045,0.025,'101,98,92'], [0.029,0,'182,185,185']]) {
      const start = end - direction * 0.12 + down, stop = end + direction * 0.42 + down;
      const steel = g.createLinearGradient(start, 0, stop, 0);
      for (const [t,a] of [[0,0],[0.16,1],[0.58,1],[1,0]]) steel.addColorStop(t, `rgba(${rgb},${a})`);
      g.fillStyle = steel;
      for (const dy of [-RAIL_HALF_GAUGE, RAIL_HALF_GAUGE]) g.fillRect(start, dy + down - half, stop-start, half*2);
    }
  }
  g.restore();
}

export class ValleyRail {
  constructor(doc, ballast, ruts, bank = null) {
    this.bank = bank; // the embankment's grassy side
    this.routes = railRoutes(doc);
    this.bridges = (doc.scenery || []).filter(p => p.ch === '{').sort((a,b) => a.x - b.x);
    this.lift = bridgeLift(doc);
    this.ballast = ballast;
    this.ruts = ruts;
    this.doc = doc;
    const ys = [doc.railway.westY, doc.railway.eastY, ...this.routes.slice(1).map(r => r.siding.y + 1)];
    this.north = Math.min(...ys) - 3 - this.lift;
    this.south = Math.max(...ys) + 2;
    this.lanes = [];
    for (const m of doc.ground.at(-1).matchAll(/t+/g)) {
      const x = m.index, y = this.routes[0].y(x + 1);
      if (Math.abs(y - doc.height) <= 8) this.lanes.push({ x, w: m[0].length, end: Math.max(doc.height + 3, y + 2) });
    }
    for (const lane of this.lanes) this.south = Math.max(this.south, lane.end);
  }

  intersects(v) {
    return fromIso(v.x0, v.y1).y >= this.north && fromIso(v.x1, v.y0).y <= this.south;
  }

  paint(g, v) {
    if (!this.intersects(v)) return;
    const lo = Math.floor(fromIso(v.x0, v.y0).x) - 3;
    const hi = Math.ceil(fromIso(v.x1, v.y1).x + this.lift) + 3;
    g.save();
    g.transform(HW, HH, -HW, HH, 0, 0);
    // Carry the two existing wheel ruts off the grid to the loading road.
    for (const lane of this.lanes) {
      if (hi < lane.x || lo > lane.x + lane.w) continue;
      g.fillStyle = this.ruts;
      for (let y = this.doc.height; y < lane.end; y += 0.25) {
        const margin = 0.07 * hash2(lane.x, y * 4, 65);
        g.globalAlpha = Math.min(1, (lane.end - y) / 1.75);
        g.fillRect(lane.x + margin, y, lane.w - 2 * margin, 0.26);
      }
      g.globalAlpha = 1;
    }
    const paths = [];
    for (const route of this.routes) {
      let start = Math.max(lo, route.from);
      const end = Math.min(hi, route.to);
      const add = (a, b) => { if (b > a) paths.push({ a, b, route }); };
      for (const p of this.bridges) {
        if (p.y + 1 !== route.y(p.x) || p.x >= end || p.x + BRIDGE_SPAN <= start) continue;
        // A fraction of a sleeper under each open end avoids an antialiasing seam.
        add(start, Math.min(end, p.x + 0.15));
        start = Math.max(start, p.x + BRIDGE_SPAN - 0.15);
      }
      add(start, end);
    }
    const liftAt = (x, route) => {
      if (!this.lift) return 0;
      let k = 0;
      for (const p of this.bridges) if (p.y + 1 === route.y(p.x)) {
        const gap = Math.max(p.x - x, x - p.x - BRIDGE_SPAN, 0);
        k = Math.max(k, 1 - ease(gap, 0, 7));
      }
      return this.lift * k;
    };
    const point = (x, offset, route, raised = true) => {
      const L = raised ? liftAt(x, route) : 0;
      const y = route.y(x), slope = (route.y(x + 0.01) - route.y(x - 0.01)) * 50;
      const normal = offset / Math.hypot(1, slope);
      return [x - normal * slope - L, y + normal - L];
    };
    const strip = (a, b, route, low, high, color, ragged = false) => {
      const steps = Math.ceil((b - a) * 5);
      g.beginPath();
      for (const side of [0, 1]) for (let n = 0; n <= steps; n++) {
        const x = a + (b - a) * (side ? steps - n : n) / steps;
        const scatter = ragged ? (hash2(Math.floor(x * 5), side, 57) - 0.5) * 0.17 : 0;
        g.lineTo(...point(x, (side ? high : low) + scatter, route));
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    // The embankment's near face (the side towards the camera), from the raised shoulder down to the field.
    for (const { a, b, route } of paths) {
      const steps = Math.ceil((b - a) * 5);
      for (let n = 0; n < steps; n++) {
        const x0 = a + (b - a) * n / steps, x1 = a + (b - a) * (n + 1) / steps;
        if (liftAt(x0, route) < 0.01 && liftAt(x1, route) < 0.01) continue;
        g.beginPath();
        g.moveTo(...point(x0, 0.84, route));
        g.lineTo(...point(x1, 0.84, route));
        g.lineTo(...point(x1, 1.3, route, false));
        g.lineTo(...point(x0, 1.3, route, false));
        g.closePath();
        // Turf on the bank's side, darkening towards its foot, with a lighter lip under the ballast.
        g.fillStyle = this.bank || '#3b372f';
        g.fill();
        g.fillStyle = 'rgba(10, 12, 8, 0.38)';
        g.fill();
      }
      for (let n = 0; n < steps; n++) {
        const x0 = a + (b - a) * n / steps, x1 = a + (b - a) * (n + 1) / steps;
        if (liftAt(x0, route) < 0.01 && liftAt(x1, route) < 0.01) continue;
        const top0 = point(x0, 0.84, route), top1 = point(x1, 0.84, route);
        const foot0 = point(x0, 1.3, route, false), foot1 = point(x1, 1.3, route, false);
        const grad = g.createLinearGradient(top0[0], top0[1], foot0[0], foot0[1]);
        grad.addColorStop(0, 'rgba(120, 130, 90, 0.18)');
        grad.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
        g.beginPath();
        g.moveTo(...top0); g.lineTo(...top1); g.lineTo(...foot1); g.lineTo(...foot0);
        g.closePath();
        g.fillStyle = grad;
        g.fill();
      }
    }
    // Ballast before either road's metalwork so the turnout has one bed.
    for (const { a, b, route } of paths) {
      strip(a, b, route, -0.81, 0.84, '#484641', true);
      strip(a, b, route, -0.72, 0.73, this.ballast, true);
      for (let n = Math.ceil(a * 12); n / 12 < b; n++) {
        const x = n / 12, side = n % 2 ? 1 : -1;
        const [sx, sy] = point(x, side * (0.67 + 0.23 * hash2(n, 7, 94)), route);
        g.fillStyle = n % 3 ? '#6b6760' : '#42484b';
        g.fillRect(sx, sy, 0.05, 0.04);
      }
    }
    for (const { a, b, route } of paths) {
      for (let n = Math.ceil(a * 2.5); n / 2.5 < b; n++) {
        const x = n / 2.5, end = Math.min(x + 0.135, b);
        const wood = hash2(n, 0, 89) > 0.45 ? '#544638' : '#443d36';
        strip(x, end, route, -0.56, 0.56, wood);
        strip(x, Math.min(x + 0.026, b), route, -0.55, 0.55, '#86725a');
        for (const dy of [-RAIL_HALF_GAUGE, RAIL_HALF_GAUGE]) strip(x, end, route, dy - 0.10, dy + 0.10, '#514e48');
      }
      // Plank level crossings where the formation actually meets tractor ruts.
      for (let x = Math.ceil(a); x + 1 <= b; x++) {
        const y = route.y(x);
        const lane = this.lanes.some(p => x >= p.x && x < p.x + p.w && y >= this.doc.height && y <= p.end);
        if (!lane && this.doc.ground[Math.floor(y)]?.[x] !== 't') continue;
        for (let n = -3; n <= 3; n++) {
          strip(x, x + 1, route, n * 0.195 - 0.083, n * 0.195 + 0.083, n % 2 ? '#8b7962' : '#776653');
        }
      }
      for (const dy of [-RAIL_HALF_GAUGE, RAIL_HALF_GAUGE]) {
        g.save();
        g.translate(0.062, 0.062);
        strip(a, b, route, dy - 0.051, dy + 0.051, '#4d4239');
        g.restore();
        strip(a, b, route, dy - 0.055, dy + 0.055, '#554a41');
        strip(a, b, route, dy - 0.027, dy + 0.027, '#b5b8b9');
      }
    }
    g.restore();
    // The old wagon painting included this stop. Bolt it to the last pair
    // of sleepers so it also lines up when the siding is moved.
    for (const route of this.routes) {
      if (!route.siding || route.to < lo || route.to > hi) continue;
      const x = route.to - 0.20, y = route.y(x);
      const point = (u, v, z) => [(x+u-y-v)*HW, (x+u+y+v)*HH-z*ZH];
      const beam = (a, b, width, color) => {
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(...b);
        g.lineWidth = width;
        g.strokeStyle = color;
        g.stroke();
      };
      g.save();
      for (const dy of [-RAIL_HALF_GAUGE, RAIL_HALF_GAUGE]) {
        const top = point(-0.33, dy, 0.34);
        beam(point(-0.48,dy,0), top, 3.8, '#554a40');
        beam(point(0.12,dy,0), top, 4.1, '#514843');
      }
      beam(point(-0.33,-0.44,0.34), point(-0.33,0.44,0.34), 6.6, '#39332f');
      beam(point(-0.33,-0.44,0.36), point(-0.33,0.44,0.36), 3.8, '#8b7763');
      g.restore();
    }
  }
}
