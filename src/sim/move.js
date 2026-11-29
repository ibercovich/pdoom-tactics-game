// Moving a figure along a route.

import { findPath, tileBlocked } from './path.js';
import { dist } from './util.js';

/**
 * Advance u along u.path. Returns 1 while moving, 0 when the route is done or
 * there is none, -1 when something now stands in the way (the route is dropped).
 */
export function followPath(w, u, speed, dt, robot) {
  if (!u.path) {
    u.moving = false;
    return 0;
  }
  let left = speed * dt;
  while (left > 0 && u.pathI < u.path.length) {
    const t = u.path[u.pathI];
    const dx = t.x - u.x;
    const dy = t.y - u.y;
    const d = Math.hypot(dx, dy);
    let nx;
    let ny;
    let step;
    if (d <= left) {
      nx = t.x;
      ny = t.y;
      step = d;
    } else {
      nx = u.x + (dx / d) * left;
      ny = u.y + (dy / d) * left;
      step = left;
    }
    if (tileBlocked(w, Math.floor(nx), Math.floor(ny), robot)) {
      u.path = null;
      u.moving = false;
      return -1;
    }
    if (d > 1e-5) u.moveDir = Math.atan2(dy, dx);
    u.x = nx;
    u.y = ny;
    u.walked += step;
    left -= step;
    if (d <= step + 1e-9) u.pathI++;
  }
  if (u.pathI >= u.path.length) {
    u.path = null;
    u.moving = false;
    return 0;
  }
  u.moving = true;
  return 1;
}

/**
 * Walk a machine toward a point, finding and refreshing the route as needed.
 * Returns 'moving', 'arrived' or 'fail' (no way there).
 */
export function moveTo(w, e, x, y, speed, dt) {
  e.repathT -= dt;
  const moved = Math.abs(e.gx - x) > 0.4 || Math.abs(e.gy - y) > 0.4;
  if (!e.path || (e.repathT <= 0 && moved)) {
    if (dist(e.x, e.y, x, y) < 0.12) {
      e.path = null;
      e.moving = false;
      return 'arrived';
    }
    const path = findPath(w, e.x, e.y, x, y, { robot: true, radius: 0.3 });
    e.repathT = 0.3;
    e.gx = x;
    e.gy = y;
    if (!path) {
      e.path = null;
      e.moving = false;
      return 'fail';
    }
    e.path = path;
    e.pathI = 0;
  }
  const r = followPath(w, e, speed, dt, true);
  if (r === 0) return 'arrived';
  return 'moving';
}
