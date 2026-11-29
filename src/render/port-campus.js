// Night Tide's mainland campus. Distances in the layout are tiles, widths are
// projected pixels. These are pictures on the horizon, outside the level grid.
import { HW, HH, isoX, isoY } from './iso.js';

// Disjoint rectangles so their covered areas add when a foundation spans plots.
const grounds = [
  [1, -46, 46, -0.15],
  [53, -48, 158, -0.15],
  [100.15, -0.15, 158, 78],
];

// Centres of the building footprints. The north plots are separated by the
// tidal channel. The active steel lift sits where the two service roads meet.
const buildings = [
  ['compute-hall', 24.85, -10, 1340],
  ['cooling-plant', 9, -26, 610],
  ['solar-hall', 32, -29, 1050],
  ['compute-hall', 77.3, -11.5, 1320],
  ['solar-hall', 67, -32, 980],
  ['cooling-plant', 83, -33, 820],
  ['solar-hall', 104, -28, 1300],
  ['compute-hall', 133, -38, 1460],
  ['compute-hall', 137, -17, 1430],
  ['steel-frame', 118, 1, 1430],
  ['cooling-plant', 144, 1, 760],
  ['solar-hall', 113, 31, 1460],
  ['compute-hall', 139, 20, 1160],
  ['cooling-plant', 139, 39, 800],
  ['solar-hall', 131, 61, 1170],
  ['foundations', 113.5, 62.5, 1030],
  ['cooling-plant', 148, 61, 690],
];

// Fraction of the projected base width that runs along the world's X axis.
// The remainder runs along Y and the roof rises above this ground footprint.
const footprintX = {
  'compute-hall': 0.74, 'solar-hall': 0.24, 'steel-frame': 0.68,
  'cooling-plant': 0.49, 'foundations': 0.40,
};

const roads = [
  [2, -3, 41.5, 1.7], [2, -19, 41.5, 2], [2, -44, 41.5, 1.6],
  [2, -44, 1.6, 42], [42, -44, 1.5, 42],
  [55, -3, 47.6, 1.7], [55, -20, 41, 1.7], [55, -46, 100.4, 1.6], [55, -46, 1.5, 44],
  [95, -46, 1.7, 43], [100.8, -3, 1.8, 78.5], [102, 10, 53.4, 1.65], [102, 50, 53.4, 2],
  [102, 74, 53.4, 1.5], [124, 11, 1.8, 64], [153.8, -46, 1.6, 121],
];

let artwork;
function campusArtwork() {
  if (!artwork) {
    artwork = new Map();
    for (const [name] of buildings) {
      if (artwork.has(name)) continue;
      const image = new Image();
      image.src = new URL('../../assets/scenery/port/' + name + '.webp', import.meta.url).href;
      artwork.set(name, image);
    }
  }
  return artwork;
}

export class PortCampus {
  constructor(horizon, gravel, asphalt, riprap) {
    this.gravel = gravel;
    this.asphalt = asphalt;
    this.riprap = riprap;
    this.yard = new Path2D();
    this.bank = new Path2D();
    this.bounds = [];
    for (const { sea, rect: [a, b, c, d] } of horizon.edges) {
      if (d !== 0 && a !== horizon.W) continue;
      if (sea) {
        // Rock armour follows the actual inlet and seaward edge of the yard.
        if (d === 0) {
          for (const x of [a, c]) if (Number.isFinite(x)) this.bank.rect(x - 1.2, -48, 2.4, 48);
        } else {
          for (const y of [b, d]) this.bank.rect(a, y - 1.2, 58, 2.4);
        }
        continue;
      }
      for (const [x0, y0, x1, y1] of grounds) {
        const x = Math.max(a, x0), y = Math.max(b, y0);
        const endX = Math.min(c, x1), endY = Math.min(d, y1);
        if (x >= endX || y >= endY) continue;
        this.yard.rect(x, y, endX - x, endY - y);
        this.bounds.push([x, y, endX, endY]);
      }
    }
    this.lanes = new Path2D();
    for (const road of roads) this.lanes.rect(...road);
    this.hallShadows = new Path2D();
    const art = campusArtwork();
    this.buildings = [];
    for (const [name, x, y, width] of buildings) {
      const span = width / HW;
      const w = span * footprintX[name], h = span - w;
      // An edited shoreline can run through a foundation. Place the whole
      // building on graded land or leave the plot empty.
      let covered = 0;
      for (const [a, b, c, d] of this.bounds) {
        covered += Math.max(0, Math.min(x + w / 2, c) - Math.max(x - w / 2, a)) *
          Math.max(0, Math.min(y + h / 2, d) - Math.max(y - h / 2, b));
      }
      if (covered < w * h - 1e-6) continue;
      if (name === 'compute-hall' || name === 'solar-hall') {
        this.hallShadows.rect(x - w / 2 + 0.2, y - h / 2 + 0.2, w - 0.4, h - 0.4);
      }
      this.buildings.push({
        image: art.get(name), left: isoX(x, y) - width / 2, bottom: isoY(x, y) + width / 4, w: width,
      });
    }
    this.buildings.sort((a, b) => a.bottom - b.bottom);
  }

  intersects({ x0, y0, x1, y1 }) {
    const minX = (x0 / HW + y0 / HH) / 2, maxX = (x1 / HW + y1 / HH) / 2;
    const minY = (y0 / HH - x1 / HW) / 2, maxY = (y1 / HH - x0 / HW) / 2;
    return this.bounds.some(([a, b, c, d]) => minX < c && maxX > a && minY < d && maxY > b);
  }

  // The graded earth and service roads bake into the existing terrain chunks.
  paintGround(g, view) {
    if (!this.intersects(view)) return;
    g.save();
    g.transform(HW, HH, -HW, HH, 0, 0);
    g.clip(this.yard);
    g.fillStyle = this.gravel;
    g.fill(this.yard);
    g.globalAlpha = 0.42;
    g.fillStyle = this.asphalt;
    g.fill(this.lanes);
    g.globalAlpha = 1;
    g.fillStyle = this.riprap;
    g.fill(this.bank);
    g.fillStyle = 'rgba(16,19,23,.29)';
    const scale = Math.abs(g.getTransform().a / HW);
    g.shadowColor = 'rgba(12,16,21,.48)';
    g.shadowBlur = 12 * scale;
    g.shadowOffsetX = -13 * scale;
    g.shadowOffsetY = 6 * scale;
    g.fill(this.hallShadows);
    g.restore();
  }

  // Stream the buildings only when this mission opens. Drawing them over
  // the cached ground lets late image decodes appear without rebuilding it.
  drawBuildings(g, view) {
    for (const { image, left, bottom, w } of this.buildings) {
      if (!image.complete || !image.naturalWidth || left >= view.x1 || left + w <= view.x0 || bottom <= view.y0) continue;
      const h = w * image.naturalHeight / image.naturalWidth;
      if (bottom - h < view.y1) g.drawImage(image, left, bottom - h, w, h);
    }
  }
}
