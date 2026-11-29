// Cooling canal and screened intake. Cache the low works at sprite resolution
// and draw them with the ground, beneath the fence, sight cones and figures.
import { headwall, lowerLift, liftOutlets } from './river-lift.js';
import { hash2 } from '../sim/util.js';
import { HW, HH, ZH, isoX, isoY, makeCanvas } from './iso.js';

// In the ground painter's tile coordinates a vertical on screen changes x
// and y equally. Map the block texture onto the two visible faces and lid.
const rise = ZH / (2 * HH);
const coping = 0.11;
const copingWidth = 0.18;

function masonry(g, stone, x, y, length, width, top, base, skew = 0, frontBase = base) {
  g.save();
  g.translate(x - rise * top, y - rise * top);
  const face = (dx, dy, u, v, span, shade, bottom) => {
    g.save();
    g.translate(dx, dy);
    g.transform(u, v, rise, rise, 0, 0);
    const depth = top - bottom;
    g.fillStyle = stone;
    g.fillRect(0, 0, span, depth);
    const wash = g.createLinearGradient(0, 0, 0, depth);
    wash.addColorStop(0, shade);
    wash.addColorStop(1, bottom < 0 ? 'rgba(26,39,34,.64)' : shade);
    g.fillStyle = wash;
    g.fillRect(0, 0, span, depth);
    // Open joints and the lighter chipped arris on the shaded face.
    for (let n = 1; n * 0.375 < span - 0.01; n++) {
      const u = n * 0.375;
      g.fillStyle = 'rgba(53,49,43,.45)';
      g.fillRect(u - 0.008, 0, 0.016, depth);
      g.fillStyle = 'rgba(207,194,165,.33)';
      g.fillRect(u + 0.008, 0.012, 0.013, depth - 0.012);
      if (n % 3 === 1) {
        g.fillStyle = 'rgba(102,75,38,.27)';
        g.fillRect(u - 0.038, depth * 0.34, 0.026, depth * 0.66);
      }
    }
    g.restore();
  };
  face(0, width, 1, skew / length, length, 'rgba(39,43,48,.20)', frontBase);
  face(length, skew, 0, 1, width, 'rgba(30,38,45,.36)', base);
  g.transform(1, skew / length, 0, 1, 0, 0);
  g.fillStyle = stone;
  g.fillRect(0, 0, length, width);
  // Coping units are cut from the same casting, with one course across
  // the narrow wall. Carry each toe joint round over the cap.
  if (width <= copingWidth) {
    for (let n = 1; n * 0.375 < length - 0.01; n++) {
      g.fillStyle = 'rgba(62,55,47,.38)';
      g.fillRect(n * 0.375 - 0.008, 0, 0.016, width);
    }
  }
  g.fillStyle = 'rgba(223,221,204,.50)';
  g.fillRect(0, width - 0.014, length, 0.014);
  g.restore();
}

function rack(g, x, y, width) {
  // Inclined flat bars extend from the sill below the waterline up to
  // the first edge of the deck. Two transverse angles hold them together.
  g.save();
  g.beginPath();
  g.rect(x - 1, y - 1, 2, width + 1 - rise * coping);
  g.clip(); // the towpath coping conceals the submerged ends of the near bars
  const bar = (ax, ay, az, bx, by, bz, color, weight) => {
    g.strokeStyle = color;
    g.lineWidth = weight;
    g.beginPath();
    g.moveTo(ax - rise * az, ay - rise * az);
    g.lineTo(bx - rise * bz, by - rise * bz);
    g.stroke();
  };
  for (const [xx, z] of [[x + 0.11, -0.06], [x, 0.23]]) {
    bar(xx, y, z, xx, y + width, z, '#4b3c34', 0.059);
    bar(xx, y, z + 0.018, xx, y + width, z + 0.018, '#9e7d65', 0.018);
  }
  const count = Math.ceil(width / 0.078);
  for (let i = 0; i <= count; i++) {
    const yy = y + width * i / count;
    bar(x + 0.13, yy, -0.11, x - 0.015, yy, 0.26, '#53382c', 0.053);
    bar(x + 0.13, yy - 0.014, -0.10, x - 0.015, yy - 0.014, 0.26, '#966e55', 0.019);
  }
  // The bottom tie and its two bearing shoes distinguish the screen from a fence.
  bar(x + 0.08, y, 0.045, x + 0.08, y + width, 0.045, '#664d3d', 0.042);
  for (const v of [y, y + width]) {
    bar(x - 0.03, v, 0.11, x + 0.29, v, 0.11, '#63534a', 0.086);
  }
  g.restore();
}

// Straighten the two bank edges under the coping, with the same world-space
// texture phase and moonlight as the river and fields on either side.
export function canalBed(g, { rect: [x, y, length, width] }, texture) {
  g.fillStyle = texture('rural_pasture');
  g.fillRect(x + 0.08, y - 0.42, length - 0.08, 0.46);
  g.fillStyle = texture('water');
  g.fillRect(x, y, length, width);
  // The headwall shelters the basin from the river chop. Leave the faint
  // surface detail beneath the local wakes at the pipes and trash rack.
  g.fillStyle = 'rgba(25,42,44,.48)';
  g.fillRect(x, y, length, width);
  g.fillStyle = texture('rural_apron');
  g.fillRect(x + length - 1.12, y, 1.12, width);
}

function canalWalls(g, stone, [x, y, length, width]) {
  const wallLength = length - 0.65;
  const near = y + width;
  masonry(g, stone, x, y, wallLength, copingWidth, coping, -0.19);
  // Shallow shade reflected onto the water under the north coping.
  const shadow = g.createLinearGradient(0, y + 0.40, 0, y + 0.76);
  shadow.addColorStop(0, 'rgba(13,22,24,.36)');
  shadow.addColorStop(1, 'rgba(13,22,24,0)');
  g.fillStyle = shadow;
  g.fillRect(x + 0.28, y + 0.40, wallLength - 0.28, 0.36);
  masonry(g, stone, x + headwall.offset, y, headwall.thickness, width, headwall.height, -0.24);
  masonry(g, stone, x, near - copingWidth, wallLength, copingWidth, coping, 0);
  // The last wet tile carries the fence. A transverse cap supports its
  // toe and closes the tail bay where the yard apron starts.
  masonry(g, stone, x + wallLength - 0.52, y, 0.52, width, coping, 0);
}

function intake(g, stone, pumps, x, y) {
  // Water gathers at the bars: broken ripples, with just a few crests
  // catching moonlight. Keep them inside the screen's two bearing points.
  for (let i = 0; i < 38; i++) {
    const u = x - 0.53 - 0.95 * hash2(i, 1, 71) ** 2;
    const v = y + 1.43 + 1.28 * hash2(i, 2, 71);
    g.strokeStyle = i % 5 ? 'rgba(118,158,175,.28)' : 'rgba(173,201,202,.50)';
    g.lineWidth = i % 5 ? 0.016 : 0.024;
    g.beginPath();
    g.moveTo(u - 0.12, v + 0.016);
    g.quadraticCurveTo(u, v - 0.026, u + 0.045, v);
    g.stroke();
  }
  rack(g, x - 0.47, y + 1.16, 1.68);
  masonry(g, stone, x - 0.20, y + 0.77, 1.24, 2.23, coping + 0.02, -0.06, 0, 0);

  if (!pumps) return;
  // Contact beneath the beds, two saddle pairs and two elbow sockets.
  for (const v of [1.50, 2.36]) {
    g.fillStyle = 'rgba(22,21,20,.44)';
    g.fillRect(x + 0.08, y + v - 0.14, 0.87, 0.37);
    const shadow = g.createLinearGradient(0, y + v, 0, y + v + 0.36);
    shadow.addColorStop(0, 'rgba(18,23,25,0)');
    shadow.addColorStop(0.55, 'rgba(18,23,25,.32)');
    shadow.addColorStop(1, 'rgba(18,23,25,0)');
    g.fillStyle = shadow;
    g.fillRect(x + 0.85, y + v, 3.66, 0.36);
    for (const [u, dv] of [[1.92, 0], [3.53, 0], [4.55, 0.30]]) {
      g.fillStyle = 'rgba(25,26,24,.32)';
      g.beginPath();
      g.ellipse(x + u - 0.045, y + v + dv + 0.035, 0.27, 0.18, 0, 0, 2 * Math.PI);
      g.fill();
    }
  }
  // Register the left tip of the near motor skid (37.5% down the painting)
  // on the deck. Converting back to screen axes preserves the keyed art.
  g.save();
  const dz = rise * (coping + 0.02);
  g.translate(x + 0.03 - dz, y + 2.85 - dz);
  g.transform(0.5 / HW, -0.5 / HW, 0.5 / HH, 0.5 / HH, 0, 0);
  g.drawImage(pumps.img, 0, -pumps.h * 0.375, pumps.w, pumps.h);
  g.restore();
}

// The canal and the movable editor stamp each get a tightly bounded decal.
// They share the ground pass, including exterior stamps in the editor.
function decal(x, y, w, h, paint) {
  const left = Math.floor(isoX(x, y + h)) - 2;
  const top = Math.floor(isoY(x, y)) - 26;
  const width = Math.ceil(isoX(x + w, y)) + 2 - left;
  const height = Math.ceil(isoY(x + w, y + h)) + 10 - top;
  const cv = typeof OffscreenCanvas === 'undefined'
    ? makeCanvas(width * 2, height * 2) : new OffscreenCanvas(width * 2, height * 2);
  const g = cv.getContext('2d');
  g.setTransform(HW * 2, HH * 2, -HW * 2, HH * 2, -left * 2, -top * 2);
  paint(g);
  return { img: cv.transferToImageBitmap?.() || cv, x: left, y: top, w: width, h: height };
}

function waterworks(json, stone, props, gorge) {
  const pieces = [];
  if (json.canal) {
    const [x, y, w, h] = json.canal.rect;
    const lift = gorge && Number.isFinite(json.canal.liftIntakeX);
    if (lift) pieces.push(lowerLift(json.canal, gorge, props));
    pieces.push(decal(x - 1.2, y - 0.35, w + 1.2, h + 0.7, g => {
      canalWalls(g, stone, json.canal.rect);
      if (lift) liftOutlets(g, json.canal, props.rural_lift_elbow);
    }));
  }
  for (const { ch, x, y } of json.scenery || []) {
    if (ch === '[') pieces.push(decal(x - 1.7, y + 0.5, 6.7, 2.55, g => intake(g, stone, props.rural_canal_pumps, x, y)));
  }
  return pieces;
}

export class Waterworks {
  constructor(json, stone, props, gorge, x0, width, height) {
    this.pieces = waterworks(json, stone, props, gorge);
    this.interior = [];
    this.exterior = [];
    for (const p of this.pieces) {
      const inside = p.x >= x0 && p.x + p.w <= x0 + width && p.y >= 0 && p.y + p.h <= height;
      (inside ? this.interior : this.exterior).push(p);
    }
  }

  // Composite onto the existing raster once. The river keeps its original
  // texture sampling at the mouth, and a warm frame has the usual chunk blit.
  bake(tile, x, y, size) {
    const visible = this.interior.filter(p => p.x < x + size && p.y < y + size && p.x + p.w > x && p.y + p.h > y);
    if (!visible.length) return tile;
    const cv = typeof OffscreenCanvas === 'undefined'
      ? makeCanvas(size * 2, size * 2) : new OffscreenCanvas(size * 2, size * 2);
    const g = cv.getContext('2d');
    g.scale(2, 2);
    g.drawImage(tile, 0, 0, size, size);
    for (const p of visible) g.drawImage(p.img, p.x - x, p.y - y, p.w, p.h);
    return cv; // the ground painter adds tree shadows and light pools at this scale
  }

  // A hand-painted editor stamp can straddle or fall outside the chunk array.
  drawExterior(g, view) {
    for (const p of this.exterior) {
      if (p.x < view.x1 && p.y < view.y1 && p.x + p.w > view.x0 && p.y + p.h > view.y0) {
        g.drawImage(p.img, p.x, p.y, p.w, p.h);
      }
    }
  }

  close() {
    for (const p of this.pieces) p.img.close?.();
  }
}

export function canalTile(canal, i, j) {
  if (!canal) return false;
  const [x, y, w, h] = canal.rect;
  return i >= x && i < x + w && j >= y && j < y + h;
}

// Mirror the actual painted iron and masonry about the river surface. Scan
// lines displace the reflection sideways and break it into the dark ripples.
export function bridgeReflection(sprite, waterDepth) {
  const { img, w, h, foot } = sprite;
  // Flip each column at its own wet edge. The short return faces of a
  // foundation meet the water on a different diagonal from its long face.
  const scale = img.width / w;
  const source = makeCanvas(img.width, img.height);
  const ctx = source.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, img.width, img.height).data;
  const mirror = makeCanvas(w, h + waterDepth + 40);
  const g = mirror.getContext('2d');
  const surface = makeCanvas(w, mirror.height).getContext('2d');
  const intercept = h * (1 + foot) - w / 4 + waterDepth;
  for (let x = 0; x < w; x++) {
    const line = x * 0.5 + intercept;
    let axis = line + 16;
    for (let y = Math.min(img.height - 1, Math.ceil((line + 23) * scale)); y > (line - 28) * scale; y--) {
      if (pixels[4 * (y * img.width + Math.floor(x * scale)) + 3] > 128) {
        axis = y / scale;
        const ripple = hash2(Math.floor(x / 3), Math.floor(axis / 6), 7);
        surface.fillStyle = ripple > 0.64 ? 'rgba(169,186,187,.48)' : 'rgba(15,32,41,.60)';
        surface.fillRect(x, axis + 0.5 + ripple, 1.4, 1.1);
        if (ripple > 0.75) surface.fillRect(x - 1, axis + 3.2 + ripple, 2, 0.7);
        break;
      }
    }
    g.setTransform(1, 0, 0, -1, 0, axis * 2);
    g.drawImage(img, x * scale, 0, scale, img.height, x, 0, 1, h);
  }
  const ripples = makeCanvas(w, mirror.height);
  const r = ripples.getContext('2d');
  for (let y = 0; y < mirror.height; y += 2) {
    r.globalAlpha = 0.12 + hash2(y, 0, 13) * 0.16;
    const drift = 1.5 * Math.sin(y * 0.33) + 0.8 * Math.sin(y * 1.31);
    r.drawImage(mirror, 0, y, w, 1.5, drift, y, w, 1.5);
  }
  r.globalAlpha = 1;
  r.drawImage(surface.canvas, 0, 0);
  return { img: ripples, w, h: ripples.height };
}

// Local x/y in tiles, z in block heights. These details go into the same
// ground cache as the bank, so their sub-tile detail costs nothing on a pan.
function bankDrawing(ctx, x, y, skew = 0) {
  const point = ([u, v, z]) => {
    const bankY = v + u * skew;
    return [(u - bankY) * HW, (u + bankY) * HH - z * ZH];
  };
  ctx.translate((x - y) * HW, (x + y) * HH);
  const path = points => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...point(p));
  };
  const face = (color, ...points) => {
    path(points);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  const line = (color, width, ...points) => {
    path(points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  return { face, line };
}

export function riverLanding(g, [x, y], depth) {
  g.save();
  const { face, line } = bankDrawing(g, x, y, 0.17);
  const steps = Math.ceil(depth / 0.23), stride = 0.46;
  const low = -depth + 0.12, run = steps * stride;
  const top = 0.48, end = top - run;
  // Two timber stringers and an iron-bolted tread at each rise.
  for (const v of [-0.44, 0.44]) {
    face('#332e29', [top,v,0], [end,v,low], [end,v,low-0.13], [top,v,-0.13]);
  }
  for (let n = steps - 1; n >= 0; n--) {
    const u = top - n * stride, z = low * n / steps;
    const a = u - stride;
    const below = z + low / steps;
    face('#433b30', [a,-0.48,z], [a,0.48,z], [a,0.48,below], [a,-0.48,below]);
    face(n%3 ? '#4a453c' : '#514b40', [a,0.48,z], [u,0.48,z], [u,0.48,below], [a,0.48,below]);
    face(n % 3 === 0 ? '#665f52' : '#595348', [a,-0.48,z], [u,-0.48,z], [u,0.48,z], [a,0.48,z]);
    line('#978d78', 0.8, [a,-0.47,z], [a,0.47,z]);
    for (let k = 0; k < 9; k++) {
      const grain = a + hash2(n,k,14) * stride, v = hash2(n,k,21) * 0.6 - 0.43;
      line(k%3 ? '#645d4e' : '#484338', 0.65, [grain,v,z], [grain+0.01,v+0.23,z]);
    }
    line('#544b40', 0.75, [a+0.22,-0.47,z], [a+0.22,0.47,z]);
    for (const v of [-0.38, 0.38]) line('#463d37', 1.25, [a+0.08,v,z], [a+0.12,v,z]);
  }
  // A small mooring stage and its piles at the foot of the flight.
  for (let n = 0; n < 7; n++) {
    const u = end - n * 0.18;
    face(n % 3 ? '#625c50' : '#726959', [u-0.17,-0.78,low], [u,-0.78,low], [u,0.78,low], [u-0.17,0.78,low]);
    for (let k = 0; k < 6; k++) {
      const grain = u - 0.17 * hash2(n,k,31), v = hash2(n,k,11)-0.73;
      line('#514c42', 0.75, [grain,v,low], [grain+0.01,v+0.30,low]);
    }
  }
  face('#403c33', [end-1.25,0.79,low], [end,0.79,low], [end,0.79,low-0.11], [end-1.25,0.79,low-0.11]);
  for (const v of [-0.67,0.67]) {
    line('#3e3930', 5.5, [end-1.16,v,low-0.11], [end-1.16,v,low+0.26]);
    line('#a59a82', 2.7, [end-1.19,v,low+0.26], [end-1.13,v,low+0.26]);
  }
  let last;
  for (let n = 0; n <= steps; n += 1) {
    if (n % 4 && n !== steps) continue;
    const u = top - n * stride, z = low * n / steps;
    line('#413b32', 3, [u,-0.47,z-0.10], [u,-0.47,z+0.47]);
    line('#9a8d73', 0.9, [u-0.025,-0.47,z], [u-0.025,-0.47,z+0.46]);
    const post = [u,-0.47,z+0.43];
    if (last) line('#afa48b', 1.3, last, [(u+last[0])/2,-0.47,(post[2]+last[2])/2-0.07], post);
    last = post;
  }
  g.restore();
}

// Riprap banks the timber flight. The visible flank
// runs down into the river, with larger wet stones at its foot.
export function bankSpur(g, [x,y], depth, run, width, skew, rock) {
  g.save();
  const {face, line} = bankDrawing(g,x,y,skew);
  const toe = [], rim = [], back = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, u = 0.46 - run * t;
    const z = -t * depth - 0.09, edge = width + hash2(i,1,48) * 0.22;
    rim.push([u,edge,z]);
    back.push([u,-edge,z + 0.04]);
    toe.push([u - 0.2 - hash2(i,2,18)*0.28, edge + 0.36 + (1-t)*0.7 + hash2(i,3,41)*0.24, -depth]);
  }
  face(rock, ...rim, ...toe.toReversed());
  face('rgba(20,30,32,.26)', ...rim, ...toe.toReversed());
  face(rock, ...rim, ...back.reverse());
  for (let i = 1; i < toe.length; i++) if (i % 3) line('rgba(145,162,163,.36)', 1, toe[i-1], toe[i]);
  g.restore();
}

export function pumpPipe(g, [x,y], channelDepth) {
  g.save();
  const { line } = bankDrawing(g, x, y);
  const path = [[0.11,0.96,0.11], [0.11,2.18,0.11], [0.11,2.32,0.02], [0.11,2.32,-channelDepth]];
  g.lineJoin = 'round';
  for (const [w,c] of [[6.5,'#282d2d'],[4.4,'#575c55'],[1.2,'#929385']]) line(c,w,...path);
  for (const v of [1.18,1.89]) line('#383e3c', 6.5, [0.11,v,0.11], [0.11,v+0.06,0.11]);
  g.restore();
}
