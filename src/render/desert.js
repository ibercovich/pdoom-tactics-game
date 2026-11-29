// Dry infrastructure, painted with the ground chunks. Coordinates here are
// world tiles, except for the repeating off-map image which is in iso pixels.
import { HW, HH, isoX, isoY, makeCanvas } from './iso.js';

function stroke(g, ax, ay, bx, by, colour, width) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.stroke();
}

export function desertMarkings(g, ch, i, j, at) {
  if (ch === 'z') {
    for (const tread of [0.20, 0.53, 0.86]) {
      g.fillStyle = '#49474b';
      g.fillRect(i, j + tread, 1.01, 0.09);
      g.fillStyle = '#baa991';
      g.fillRect(i, j + tread, 1.01, 0.029);
    }
  }
  if (ch === '.') {
    g.fillStyle = '#bcb7a6';
    for (const [nx, ny] of [[1, 0], [0, 1]]) {
      const road = (step, across = 0) => at(i + nx * step + ny * across, j + ny * step + nx * across) === '.';
      const strip = (offset, from, length, thickness) => {
        if (nx) g.fillRect(i + offset, j + from, thickness, length);
        else g.fillRect(i + from, j + offset, length, thickness);
      };
      g.fillStyle = '#c1beb0';
      if (!road(-1)) strip(0.10, 0, 1.01, 0.045);
      if (!road(1)) strip(0.85, 0, 1.01, 0.045);
      if (!road(0, -1) || !road(0, 1)) continue;
      if (road(-1) && road(1) && !road(-2) && !road(2) && (nx ? j : i) % 3 !== 0) {
        g.fillStyle = '#caa668';
        strip(0.48, 0.02, 0.92, 0.055);
      }
      // Mark bays along the outer edge of wider vehicle aprons.
      if (!road(1) && road(-3) && (nx ? j : i) % 3 === 0) {
        if (nx) g.fillRect(i - 0.55, j, 1.40, 0.045);
        else g.fillRect(i, j - 0.55, 0.045, 1.40);
      }
    }
  }
  if (ch !== 'w' && ch !== 'k') return;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const next = at(i + dx, j + dy);
    if (!next || next === ch) continue;
    const x = i + 0.5 + dx * 0.5;
    const y = j + 0.5 + dy * 0.5;
    const edge = (inset, colour, width) => stroke(g,
      x - dy * 0.5 - dx * inset, y + dx * 0.5 - dy * inset,
      x + dy * 0.5 - dx * inset, y - dx * 0.5 - dy * inset, colour, width);
    if (ch === 'w') {
      if (next === 'u' || next === 'e') continue;
      // On the two banks facing the camera the dressed stone face drops to
      // the water. A little brass marker catches the light in every third bay.
      if (dx + dy < 0) {
        const ax = x - dy * 0.5, ay = y + dx * 0.5;
        const bx = x + dy * 0.5, by = y - dx * 0.5;
        const drop = next === 'm' ? 0.13 : 0.22;
        g.fillStyle = dx ? '#485057' : '#635b54';
        g.beginPath();
        g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(bx + drop, by + drop); g.lineTo(ax + drop, ay + drop);
        g.closePath(); g.fill();
        stroke(g, ax, ay, ax + drop, ay + drop, '#373d40', 0.029);
        if (next !== 'm' && (i + j) % 3 === 0) {
          stroke(g, x + drop * .4 - dy * .13, y + drop * .4 + dx * .13,
            x + drop * .4 + dy * .13, y + drop * .4 - dx * .13, '#f7d39c', 0.05);
        }
      }
      edge(0.04, '#313e41', 0.19);
      edge(-0.04, '#b0a795', 0.135);
      edge(-0.11, '#736d61', 0.035);
    } else {
      edge(0.10, '#534c45', 0.16);
      edge(0.12, '#c5a46b', 0.045);
      edge(0.29, '#807467', 0.04);
    }
  }
}

export function monumentInlay(g, cx, cy) {
  // A compass rose cut in the stone around the plinth. Brass at the points
  // and a dark stone band remain visible beyond the bronze silhouette.
  for (const [radius, width, colour] of [[2.14, 0.13, '#645e56'], [2.14, 0.037, '#cfb787'], [2.33, 0.045, '#9a835e']]) {
    g.beginPath();
    for (let n = 0; n < 8; n++) {
      const a = (n + 0.5) * Math.PI / 4;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (n === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.lineWidth = width;
    g.strokeStyle = colour;
    g.stroke();
  }
}

// The plinth marks the whole collision rectangle even under a narrow mast.
// Raised limestone on a dark reveal, with a brass earthing lug at each corner.
export function equipmentPad(g, cx, cy, [w, h], stone) {
  const x = cx - w / 2, y = cy - h / 2;
  g.fillStyle = '#3c3d42';
  g.fillRect(x, y, w, h);
  g.fillStyle = stone;
  g.fillRect(x + 0.06, y + 0.06, w - 0.19, h - 0.19);
  g.strokeStyle = '#c2b9a1';
  g.lineWidth = 0.035;
  g.strokeRect(x + 0.10, y + 0.10, w - 0.27, h - 0.27);
  for (const dx of [0.20, w - 0.43]) for (const dy of [0.20, h - 0.43]) {
    g.fillStyle = '#63574a';
    g.fillRect(x + dx, y + dy, 0.21, 0.21);
    g.fillStyle = '#c6ad7a';
    g.fillRect(x + dx + 0.06, y + dy + 0.06, 0.09, 0.09);
  }
}

const fieldShade = 'rgba(15,22,32,.24)';

export function solarGround(sand) {
  const atlas = makeCanvas(32 * HW, 32 * HH);
  const g = atlas.getContext('2d');
  g.setTransform(HW, HH, -HW, HH, 0, 0);
  g.fillStyle = sand;
  g.fillRect(-48, -48, 96, 96);
  // Narrow service roads divide the distant arrays into leases. The atlas
  // repeats after 16 tiles along either grid axis.
  for (let lane = -32; lane <= 32; lane += 16) {
    g.fillStyle = '#63594b';
    g.fillRect(lane + 13.8, -32, 1.15, 80);
    g.fillRect(-32, lane + 14.3, 80, 1.15);
    g.fillStyle = '#867a67';
    g.fillRect(lane + 13.87, -32, 0.05, 80);
    g.fillRect(-32, lane + 14.38, 80, 0.05);
  }
  g.resetTransform();
  g.fillStyle = fieldShade;
  g.fillRect(0, 0, atlas.width, atlas.height);
  const field = g.createPattern(atlas, 'repeat');
  field.setTransform(new DOMMatrix([1 / (2 * HW), -1 / (2 * HW), 1 / (2 * HH), 1 / (2 * HH), 0, 0]));
  return field;
}

// Stamp complete tables into the ground chunks. Both chunks that share a
// table decide whether it fits using the same world coordinates.
export class SolarPanels {
  constructor(panel, horizon) {
    const { w, h, foot } = panel;
    this.top = -h * (1 + foot);
    this.stamp = makeCanvas(w, h);
    const g = this.stamp.getContext('2d');
    g.fillStyle = 'rgba(20,22,29,.35)';
    g.beginPath();
    g.ellipse(w / 2 - 8, 4 - this.top, w * 0.38, 7, 0.37, 0, Math.PI * 2);
    g.fill();
    g.drawImage(panel.img, 0, 0, w, h);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = fieldShade;
    g.fillRect(0, 0, this.stamp.width, this.stamp.height);

    // Inverse-project the stamp's four corners. Its extents on the two
    // world axes are identical because it is centred horizontally.
    this.min = (this.top / HH - this.stamp.width / (2 * HW)) / 2;
    this.max = ((this.top + this.stamp.height) / HH + this.stamp.width / (2 * HW)) / 2;
    this.obstacles = [
      [0, 0, horizon.W, horizon.H],
      ...horizon.edges.filter(edge => edge.sea).map(edge => edge.rect),
      ...(horizon.campus?.bounds || []),
    ];
  }

  obstructed(x0, y0, x1, y1) {
    return this.obstacles.some(([a, b, c, d]) => x0 < c && x1 > a && y0 < d && y1 > b);
  }

  // A neighbouring shore or yard can suppress a table that would extend
  // into an otherwise all-field chunk. Those chunks need their own cache key.
  nearEdge(x0, y0, x1, y1) {
    const span = this.max - this.min;
    return this.obstructed(x0 - span, y0 - span, x1 + span, y1 + span);
  }

  paint(g, x0, y0, x1, y1) {
    const firstI = 2 * Math.ceil((x0 - this.max - 1) / 2);
    for (let j = Math.ceil(y0 - this.max - 0.5); j + 0.5 + this.min < y1; j++) {
      const row = j & 15;
      if (row > 12 || row % 3 !== 0) continue;
      for (let i = firstI; i + 1 + this.min < x1; i += 2) {
        if ((i & 15) >= 12) continue;
        const x = i + 1, y = j + 0.5;
        if (this.obstructed(x + this.min, y + this.min, x + this.max, y + this.max)) continue;
        g.drawImage(this.stamp, isoX(x, y) - this.stamp.width / 2, isoY(x, y) + this.top);
      }
    }
  }
}
