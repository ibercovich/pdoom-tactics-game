// The isometric projection and the camera.
//
// World space is the tile grid: x runs down-right on screen, y down-left, z up.
// "Iso space" is the projected picture in pixels at zoom 1; the camera then
// scales and scrolls iso space onto the canvas.

export const HW = 32; // half a tile's width on screen
export const HH = 16; // half a tile's height on screen
export const ZH = 40; // one unit of height on screen

export const isoX = (x, y) => (x - y) * HW;
export const isoY = (x, y, z = 0) => (x + y) * HH - z * ZH;

export function fromIso(sx, sy) {
  return { x: (sx / HW + sy / HH) / 2, y: (sy / HH - sx / HW) / 2 };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export class Camera {
  constructor() {
    this.x = 0; // centre of the view, in iso pixels
    this.y = 0;
    this.zoom = 1.4;
    this.vw = 800; // viewport in CSS pixels
    this.vh = 600;
    this.bounds = null;
  }
  setBounds(W, H) {
    this.bounds = { x0: -H * HW, x1: W * HW, y0: 0, y1: (W + H) * HH };
  }
  lookAt(wx, wy) {
    this.x = isoX(wx, wy);
    this.y = isoY(wx, wy);
    this.clamp();
  }
  clamp() {
    this.zoom = Math.min(2.5, Math.max(0.45, this.zoom));
    const b = this.bounds;
    if (!b) return;
    this.x = Math.min(b.x1, Math.max(b.x0, this.x));
    this.y = Math.min(b.y1, Math.max(b.y0, this.y));
  }
  /** Canvas position (CSS pixels) of a world point. */
  toScreen(wx, wy, wz = 0) {
    return [(isoX(wx, wy) - this.x) * this.zoom + this.vw / 2, (isoY(wx, wy, wz) - this.y) * this.zoom + this.vh / 2];
  }
  /** World point on the ground under a canvas position. */
  toWorld(px, py) {
    return fromIso((px - this.vw / 2) / this.zoom + this.x, (py - this.vh / 2) / this.zoom + this.y);
  }
  zoomAt(px, py, factor) {
    const before = this.toWorld(px, py);
    this.zoom *= factor;
    this.clamp();
    const [sx, sy] = this.toScreen(before.x, before.y);
    this.x += (sx - px) / this.zoom;
    this.y += (sy - py) / this.zoom;
    this.clamp();
  }
  /** The visible part of iso space, with a margin. */
  view(margin = 0) {
    const hw = this.vw / 2 / this.zoom + margin;
    const hh = this.vh / 2 / this.zoom + margin;
    return { x0: this.x - hw, x1: this.x + hw, y0: this.y - hh, y1: this.y + hh };
  }
}
