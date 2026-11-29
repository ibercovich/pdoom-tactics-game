// The far fields share the Gulf horizon's atlas size and chunk cache. All
// the marks inside the fence are flat paint baked into the ground chunks.
import { hash2 } from '../sim/util.js';
import { HW, HH, makeCanvas } from './iso.js';

export function harvestField(pattern) {
  const atlas = makeCanvas(32 * HW, 32 * HH);
  const g = atlas.getContext('2d');
  g.setTransform(HW, HH, -HW, HH, 0, 0);
  g.fillStyle = pattern('rural_stubble');
  g.fillRect(-32, -32, 96, 96);
  for (let y = -32; y < 48; y += 16) {
    for (let x = -32; x < 48; x += 16) {
      g.fillStyle = pattern('rural_wheat');
      g.fillRect(x + 0.5, y + 1.4, 9, 14.2);
      g.fillStyle = pattern('rural_pasture');
      g.fillRect(x, y, 0.5, 16);
      g.fillRect(x, y + 0.7, 16, 0.65);
      g.fillStyle = 'rgba(44,39,32,.28)';
      g.fillRect(x, y + 0.8, 16, 0.11);
      g.fillRect(x, y + 1.1, 16, 0.11);
    }
  }
  g.resetTransform();
  const field = g.createPattern(atlas, 'repeat');
  field.setTransform(new DOMMatrix([1 / (2 * HW), -1 / (2 * HW), 1 / (2 * HH), 1 / (2 * HH), 0, 0]));
  return field;
}

// Screen-blend the painted silver crests on water only. A moon disk seen
// straight from the isometric camera would appear to sit on the ground.
export function moonReflection(g, level, img) {
  const y = level.H * 0.71, x = 3;
  g.save();
  g.beginPath();
  for (let j = Math.max(0, Math.floor(y) - 5); j < Math.min(level.H, y + 5); j++) {
    for (let i = 0; i < Math.min(level.W, 7); i++) if (level.json.ground[j][i] === 'w') g.rect(i, j, 1, 1);
  }
  g.clip();
  g.translate(x, y);
  g.transform(1 / (2 * HW), -1 / (2 * HW), 1 / (2 * HH), 1 / (2 * HH), 0, 0);
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.77;
  g.drawImage(img, -111, -91, 222, 182);
  g.restore();
}

export function ruralMarkings(g, ch, i, j, at, block) {
  if (ch === 'j') {
    g.save();
    g.translate(i + 0.5, j + 0.5);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      if (at(i + dx, j + dy) !== ch) continue;
      g.save();
      g.transform(dx, dy, -dy, dx, 0, 0);
      g.fillStyle = '#334454';
      g.fillRect(-0.11, -0.14, 0.62, 0.28);
      g.fillStyle = '#92a4ad';
      for (const y of [-0.14, 0.10]) g.fillRect(0, y, 0.51, 0.04);
      g.fillStyle = '#788992';
      for (const x of [0.07, 0.31]) g.fillRect(x, -0.14, 0.044, 0.28);
      g.restore();
    }
    g.restore();
  }
  if (ch === 'v') {
    // A scale flush with the haul road. Only the outside of the deck is striped.
    g.fillStyle = '#4d5050';
    g.fillRect(i, j, 1.01, 1.01);
    g.strokeStyle = '#303738';
    g.lineWidth = 0.035;
    g.strokeRect(i, j, 1, 1);
    for (const edge of [0, 1]) {
      if (at(i + (edge ? 1 : -1), j) === ch) continue;
      for (let n = 0; n < 4; n++) {
        g.fillStyle = n % 2 ? '#353a38' : '#a38a50';
        g.fillRect(i + edge * 0.85, j + n / 4, 0.15, 0.25);
      }
    }
  }
  if (ch === 'b') {
    // Keep the former cells on a larger pitch than the racks. Clip each
    // impression to potline flooring so the brush also works in a smaller room.
    const x = i - (i % 5), y = j - (j % 3);
    g.save();
    g.beginPath();
    g.rect(i, j, 1, 1);
    g.clip();
    g.strokeStyle = '#333b3d';
    g.lineWidth = 0.085;
    g.beginPath();
    g.roundRect(x + 0.38, y + 0.45, 3.9, 1.86, 0.26);
    g.stroke();
    g.strokeStyle = '#6b5e4f';
    g.lineWidth = 0.045;
    g.stroke();
    // Flattened copper collectors on either side of a bolted trench cover.
    g.fillStyle = '#474344';
    g.fillRect(i, y + 2.55, 1, 0.27);
    g.fillStyle = '#7b6858';
    g.fillRect(i, y + 2.55, 1, 0.045);
    g.fillStyle = '#899093';
    g.fillRect(i + 0.08, y + 2.66, 0.045, 0.045);
    g.restore();
    // Crane runway rail and the recently galvanised cable tray beside it.
    for (const dy of [-1, 1]) {
      if (at(i, j + dy) === ch) continue;
      const rail = j + (dy > 0 ? 0.81 : 0.09);
      g.fillStyle = '#464545';
      g.fillRect(i, rail, 1.01, 0.12);
      g.fillStyle = '#9ba2a0';
      g.fillRect(i, rail, 1.01, 0.036);
      g.fillStyle = '#34434c';
      g.fillRect(i, rail + 0.13, 1.01, 0.07);
    }
  }
  if (block === 'f' || (block === '+' && at(i, j) === 'p')) {
    // Steel rails and timber sleepers under the short yard hopper.
    for (const dx of [0.15, 0.62]) {
      g.fillStyle = '#443a33';
      g.fillRect(i + dx, j + 0.05, 0.13, 0.9);
    }
    for (const dy of [0.22, 0.78]) {
      g.fillStyle = '#929697';
      g.fillRect(i, j + dy, 1.01, 0.047);
    }
  }
}

// These short exterior foundations are depth-sorted below their sprite. In
// particular the hopper sleepers sit in ballast, even outside the ground cache.
export function exteriorBase(def, assets) {
  const [w, h] = def.span;
  const rail = def.id === 'rural_siding';
  const approach = rail ? 6 : 0;
  const width = (w + h + approach) * HW + 12, height = (w + h + approach) * HH + 12;
  const cv = typeof OffscreenCanvas === 'undefined' ? makeCanvas(width, height) : new OffscreenCanvas(width, height);
  const g = cv.getContext('2d');
  const ox = width / 2 + approach * HW / 2, oy = height / 2 + approach * HH / 2;
  g.setTransform(HW, HH, -HW, HH, ox, oy);
  const texture = assets.texture(rail ? 'rural_ballast' : 'rural_pasture');
  const pat = g.createPattern(texture.img, 'repeat');
  pat.setTransform(new DOMMatrix().scale(texture.span / texture.size));
  g.fillStyle = pat;
  g.beginPath();
  if (rail) {
    for (const side of [-1, 1]) {
      for (let n = 0; n <= 80; n++) {
        const t = side < 0 ? n / 80 : 1 - n / 80;
        const x = -w / 2 - approach + t * (w + approach);
        const y = side * (0.66 + hash2(n, side, 15) * 0.24);
        g.lineTo(x, y);
      }
    }
  } else {
    g.ellipse(0, 0, w * 0.53, h * 0.51, 0, 0, 2 * Math.PI);
  }
  g.fill();
  if (rail) {
    for (let x = -w / 2 - approach + 0.1; x < -w / 2 + 1; x += 0.40) {
      g.fillStyle = '#4c4039';
      g.fillRect(x, -0.62, 0.14, 1.24);
    }
    for (const y of [-0.42, 0.42]) {
      g.fillStyle = '#756456';
      g.fillRect(-w / 2 - approach, y, approach + 1.5, 0.058);
    }
  } else {
    g.fillStyle = 'rgba(21,23,26,.34)';
    g.beginPath();
    g.ellipse(-0.09, 0.1, w * 0.43, h * 0.37, 0, 0, 2 * Math.PI);
    g.fill();
  }
  return { img: cv.transferToImageBitmap?.() || cv, w: width, h: height, ox, oy };
}
