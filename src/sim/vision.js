// Line of sight on the tile grid, and view cones.

import { ENEMY, SKILLS } from '../defs/units.js';
import { angDiff, deg } from './util.js';

/** Result of the last castRay; reused to avoid allocating in hot loops. */
export const ray = { dFull: 0, dLow: -1, hit: false };

/**
 * Walk a ray through the grid (Amanatides & Woo). Sets ray.dFull to the
 * distance at which sight ends (an opaque tile, the map edge, or maxDist) and
 * ray.dLow to the distance at which low cover was first crossed, or -1.
 */
export function castRay(w, x0, y0, dx, dy, maxDist) {
  const W = w.W;
  const H = w.H;
  const vis = w.vis;
  let i = Math.floor(x0);
  let j = Math.floor(y0);
  const stepI = dx > 0 ? 1 : -1;
  const stepJ = dy > 0 ? 1 : -1;
  const tDX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tMX = dx !== 0 ? (dx > 0 ? i + 1 - x0 : x0 - i) * tDX : Infinity;
  let tMY = dy !== 0 ? (dy > 0 ? j + 1 - y0 : y0 - j) * tDY : Infinity;
  let t = 0;
  ray.dLow = -1;
  ray.hit = false;
  for (;;) {
    if (tMX < tMY) {
      t = tMX;
      tMX += tDX;
      i += stepI;
    } else {
      t = tMY;
      tMY += tDY;
      j += stepJ;
    }
    if (t >= maxDist) {
      ray.dFull = maxDist;
      return ray;
    }
    if (i < 0 || j < 0 || i >= W || j >= H) {
      ray.dFull = t;
      ray.hit = true;
      return ray;
    }
    const v = vis[j * W + i];
    if (v === 2) {
      ray.dFull = t;
      ray.hit = true;
      return ray;
    }
    if (v === 1 && ray.dLow < 0) ray.dLow = t;
  }
}

/** Is there an unbroken line between two points (low cover does not break it)? */
export function clearLine(w, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  castRay(w, x0, y0, dx / d, dy / d, d);
  return !ray.hit;
}

/**
 * How well a machine sees a point: 0 not at all, 1 only something standing
 * there (the striped part of the cone), 2 anything there (the solid part).
 */
/** How far it sees just now: a throttled machine sees less far. */
export const sightRange = (e) => ENEMY[e.kind].range * (e.throttleT > 0 ? SKILLS.throttle.sight : 1);

export function seeLevel(w, e, tx, ty) {
  if (e.friendly || e.state === 'leaving') return 0;
  const K = ENEMY[e.kind];
  const R = sightRange(e);
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  if (d > R) return 0;
  if (d < 0.05) return 2;
  if (Math.abs(angDiff(e.look, Math.atan2(dy, dx))) > deg(K.fov) / 2) return 0;
  castRay(w, e.x, e.y, dx / d, dy / d, d);
  if (ray.hit) return 0;
  if (ray.dLow >= 0 || d > K.near * R) return 1;
  return 2;
}

/**
 * The shape of a view cone as two lists of distances along evenly spaced rays:
 * near[i] where the solid part ends and far[i] where sight ends.
 */
export function coneShape(w, e, out, rays = 40) {
  const K = ENEMY[e.kind];
  const R = sightRange(e);
  const half = deg(K.fov) / 2;
  const nearR = K.near * R;
  if (!out || out.n !== rays) out = { n: rays, a0: 0, da: 0, near: new Float32Array(rays + 1), far: new Float32Array(rays + 1) };
  out.a0 = e.look - half;
  out.da = (half * 2) / rays;
  for (let i = 0; i <= rays; i++) {
    const a = out.a0 + out.da * i;
    castRay(w, e.x, e.y, Math.cos(a), Math.sin(a), R);
    out.far[i] = ray.dFull;
    out.near[i] = Math.min(ray.dFull, nearR, ray.dLow >= 0 ? ray.dLow : Infinity);
  }
  return out;
}
