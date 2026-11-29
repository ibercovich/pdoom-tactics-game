// Share bounded off-map chunks between themes. Field atlases repeat every
// 1024 × 512 iso pixels; six-tile water textures repeat over three chunks.
import { HW, HH, fromIso, makeCanvas } from './iso.js';
import { hash2 } from '../sim/util.js';

// Where the river's far (west) bank runs in the harvest valley, beyond the map.
export const RURAL_FAR_BANK = -9;

export class FieldHorizon {
  constructor(level, field, water, bank) {
    this.W = level.W;
    this.H = level.H;
    this.field = field;
    this.water = water;
    this.edges = [];
    this.banks = [];
    this.bank = bank;
    this.bridgeSeats = bank && level.json.gorge && (level.json.scenery || []).filter(p => p.ch === '{');
    this.farTiles = new Map();
    const { W, H, json } = level;
    this.nearBanks = [];
    if (bank && json.theme === 'rural' && json.gorge) {
      for (const [row, end] of [[json.ground[0], 0], [json.ground[H - 1], H]]) {
        const x = row.match(/^w+/)?.[0].length;
        if (x && x < W) this.nearBanks.push({ x, end });
      }
    }
    const runs = (n, tile, rect) => {
      for (let a = 0; a < n;) {
        const sea = tile(a) === 'w';
        let b = a + 1;
        while (b < n && (tile(b) === 'w') === sea) b++;
        const bounds = rect(a, b);
        // Beyond a finite river's far bank the fields resume.
        if (sea && bank && bounds[0] < bank.x) {
          this.edges.push({ sea: false, rect: [bounds[0], bounds[1], bank.x + 2, bounds[3]] });
          bounds[0] = bank.x - 2;
          this.banks.push([bounds[1], bounds[3]]);
        }
        this.edges.push({ sea, rect: bounds });
        a = b;
      }
    };
    // The map camera has bounded pan and zoom. Extend corner runs to the
    // visible limits below instead of allocating an unbounded sea or desert.
    runs(W, i => json.ground[0][i], (a, b) => [a || -Infinity, -Infinity, b === W ? Infinity : b, 0]);
    runs(W, i => json.ground[H - 1][i], (a, b) => [a || -Infinity, H, b === W ? Infinity : b, Infinity]);
    runs(H, j => json.ground[j][0], (a, b) => [-Infinity, a, 0, b]);
    runs(H, j => json.ground[j][W - 1], (a, b) => [W, a, Infinity, b]);
  }

  paint(g, v) {
    const loX = fromIso(v.x0, v.y0).x, hiX = fromIso(v.x1, v.y1).x;
    const loY = fromIso(v.x1, v.y0).y, hiY = fromIso(v.x0, v.y1).y;
    if (loX >= 0 && loY >= 0 && hiX <= this.W && hiY <= this.H) return;
    g.save();
    g.transform(HW, HH, -HW, HH, 0, 0);
    // Join touching runs before rasterizing so an uninterrupted field or sea
    // has the same pixels whichever corner supplied the cached terrain.
    const land = new Path2D(), water = new Path2D();
    for (const { sea, rect: [x0, y0, x1, y1] } of this.edges) {
      const x = Math.max(x0, loX), y = Math.max(y0, loY);
      const w = Math.min(x1, hiX) - x, h = Math.min(y1, hiY) - y;
      if (w > 0 && h > 0) (sea ? water : land).rect(x, y, w, h);
    }
    g.fillStyle = this.field;
    g.fill(land);
    g.fillStyle = this.water;
    g.fill(water);
    if (this.bank && loX < this.bank.x + 2 && hiX > this.bank.x - 2) {
      // Only the far side meanders. The playable bank follows the rule grid.
      const shoreline = y => this.shoreline(y);
      for (const [from, to] of this.banks) {
        const y0 = Math.max(from, Math.floor(loY)), y1 = Math.min(to, Math.ceil(hiY));
        if (y1 <= y0) continue;
        for (const [margin, material] of [[0, this.bank.grass], [0.55, this.field]]) {
          g.fillStyle = material;
          g.beginPath();
          g.moveTo(this.bank.x - 2.1, y0);
          for (let y = y0; y <= y1; y += 0.5) g.lineTo(shoreline(y) - margin, y);
          g.lineTo(this.bank.x - 2.1, y1);
          g.fill();
        }
      }
    }
    this.nearBank(g, loX, hiX, loY, hiY, false);
    g.restore();
    this.panels?.paint(g, loX, loY, hiX, hiY);
    this.campus?.paintGround(g, v);
  }

  /** Where the far bank's water ends, at a given y. */
  shoreline(y) {
    let x = this.bank.x + 0.98 * Math.sin(y * 0.16) + 0.40 * Math.sin(y * 0.51);
    if (this.nearBanks.length) x += 0.18 * (hash2(Math.round(2*y), 3, 91) - 0.5);
    for (const seat of this.bridgeSeats || []) {
      const t = Math.max(0, 1 - Math.max(0, Math.abs(y - seat.y - 1) - 1.4) / 5);
      x += (seat.x + 0.14 - x) * t * t * (3 - 2 * t);
    }
    return x;
  }

  // Continue the playable bank beyond the two end rows. Use this same
  // outline to paint the grass and to cut the foreground out of the water.
  nearBank(g, loX, hiX, loY, hiY, mask) {
    for (const { x, end } of this.nearBanks) {
      if (loX > x + 0.1 || hiX < x - 1.7) continue;
      const a = end ? Math.max(end, Math.floor(loY)) : Math.floor(loY);
      const b = end ? Math.ceil(hiY) : Math.min(end, Math.ceil(hiY));
      if (a >= b) continue;
      if (mask) g.globalCompositeOperation = 'destination-out';
      else g.fillStyle = this.bank.grass;
      g.beginPath();
      g.moveTo(x + 0.08, a);
      for (let y = a; y <= b; y += 0.5) {
        const d = Math.abs(y - end);
        const cut = (1 - Math.cos(d * 0.21)) * 0.47 + (1 - Math.cos(d * 0.73)) * 0.18;
        g.lineTo(x - cut, y);
      }
      g.lineTo(x + 0.08, b);
      g.fill();
    }
  }

  /** The off-map water alone, as an opaque silhouette (see gorge.js): the same rectangles and the same far bank as paint(). */
  paintWater(g, v) {
    const loX = fromIso(v.x0, v.y0).x, hiX = fromIso(v.x1, v.y1).x;
    const loY = fromIso(v.x1, v.y0).y, hiY = fromIso(v.x0, v.y1).y;
    if (loX >= 0 && loY >= 0 && hiX <= this.W && hiY <= this.H) return;
    g.save();
    g.transform(HW, HH, -HW, HH, 0, 0);
    g.fillStyle = '#000';
    for (const { sea, rect: [x0, y0, x1, y1] } of this.edges) {
      if (!sea) continue;
      const x = Math.max(x0, loX), y = Math.max(y0, loY);
      const w = Math.min(x1, hiX) - x, h = Math.min(y1, hiY) - y;
      if (w > 0 && h > 0) g.fillRect(x, y, w, h);
    }
    if (this.bank && loX < this.bank.x + 2 && hiX > this.bank.x - 2) {
      g.globalCompositeOperation = 'destination-out';
      for (const [from, to] of this.banks) {
        const y0 = Math.max(from, Math.floor(loY)), y1 = Math.min(to, Math.ceil(hiY));
        if (y1 <= y0) continue;
        g.beginPath();
        g.moveTo(this.bank.x - 2.1, y0);
        for (let y = y0; y <= y1; y += 0.5) g.lineTo(this.shoreline(y), y);
        g.lineTo(this.bank.x - 2.1, y1);
        g.fill();
      }
    }
    this.nearBank(g, loX, hiX, loY, hiY, true);
    g.restore();
  }

  /** Does any off-map water lie in this rectangle of iso pixels? */
  wetIn(v) {
    const loX = fromIso(v.x0, v.y0).x, hiX = fromIso(v.x1, v.y1).x;
    const loY = fromIso(v.x1, v.y0).y, hiY = fromIso(v.x0, v.y1).y;
    return this.edges.some(({ sea, rect: [a, b, c, d] }) => sea && loX < c && hiX > a && loY < d && hiY > b);
  }

  drawOutside(g, v, origin, size, cols, rows) {
    if (v.x0 >= origin && v.x1 < origin + size * cols && v.y0 >= 0 && v.y1 < size * rows) return;
    for (let j = Math.floor(v.y0 / size); j <= Math.floor(v.y1 / size); j++) {
      for (let i = Math.floor((v.x0 - origin) / size); i <= Math.floor((v.x1 - origin) / size); i++) {
        if (i >= 0 && i < cols && j >= 0 && j < rows) continue;
        const x = origin + i * size, y = j * size;
        // Most of the exterior is the same field (two atlas phases) or the
        // same sea. Share those tiles instead of caching a copy per location.
        const lx = fromIso(x, y).x, hx = fromIso(x + size, y + size).x;
        const ly = fromIso(x + size, y).y, hy = fromIso(x, y + size).y;
        let materials = 0;
        for (const { sea, rect: [a, b, c, d] } of this.edges) {
          if (lx < c && hx > a && ly < d && hy > b) materials |= sea ? 1 : 2;
        }
        // (A tile of open water just across from the far bank can still show that bank's cut face, if there is a gorge.)
        const nearBank = this.finish && this.bank && (lx < this.bank.x + 2 + this.faceReach ||
          this.nearBanks.some(b => hx > b.x - 1.8 && lx < b.x + 0.1));
        const key = materials === 2 ? 'field' + (i & 1) :
          materials === 1 && !nearBank ? 'sea' + ((i % 3 + 3) % 3) + ((j % 3 + 3) % 3) : i + ',' + j;
        const view = { x0: x, y0: y, x1: x + size, y1: y + size };
        const railway = this.rail?.intersects(view);
        const unique = railway || this.campus?.intersects(view) ||
          (materials === 2 && this.panels?.nearEdge(lx, ly, hx, hy));
        const cache = unique ? (this.detailTiles ??= new Map()) : this.farTiles;
        const tileKey = unique ? i + ',' + j : key;
        let tile = cache.get(tileKey);
        if (!tile) {
          tile = makeCanvas(size, size);
          const ctx = tile.getContext('2d');
          ctx.translate(-x, -y);
          this.paint(ctx, view);
          this.finish?.(ctx, view, 1);
          if (railway) this.rail.paint(ctx, view);
          if (cache.size >= (unique || this.finish ? 48 : 8)) cache.delete(cache.keys().next().value);
          cache.set(tileKey, tile);
        }
        g.drawImage(tile, x, y, size + 0.75, size + 0.75);
      }
    }
  }
}
