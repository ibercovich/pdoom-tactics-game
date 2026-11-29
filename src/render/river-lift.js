// A pair of screened lift pumps at river level. The lower drawing uses the
// same silhouette as the bridge piers. Only the goosenecks clear the rim.
import { HW, HH, ZH, isoX, isoY, makeCanvas } from './iso.js';
import { hash2 } from '../sim/util.js';

export const headwall = { offset: -0.10, thickness: 0.46, height: 0.22 };

const point = (x, y, z) => [isoX(x, y), isoY(x, y, z)];
const lanes = ([, y, , width]) => [y + width * 0.24, y + width * 0.76];
const riserX = x => x - 0.82;

function barrel(g, a, b, diameter, flange = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const k = diameter / (2 * Math.hypot(dx, dy));
  // The crown catches moonlight on the upper (or left, on a riser) side.
  const nx = -dy * k, ny = dx * k;
  const light = g.createLinearGradient(a[0] - nx, a[1] - ny, a[0] + nx, a[1] + ny);
  const palette = flange ? ['#4d4038', '#998572', '#827163', '#4b3e36', '#322e2b']
                         : ['#544135', '#927968', '#786052', '#513f33', '#37332e'];
  [0, 0.19, 0.44, 0.82, 1].forEach((v, i) => light.addColorStop(v, palette[i]));
  g.strokeStyle = light;
  g.lineWidth = diameter;
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  g.stroke();
}

// Sample a straight barrel from the yard pump painting. Its upper pipe
// runs at the same 2:1 angle. The narrow clip excludes the yard and saddle.
function deliveryMain(g, metal, a, b) {
  const len = b[0] - a[0], half = 5.0;
  if (!metal) return barrel(g, a, b, 8.8);
  g.save();
  g.beginPath();
  g.moveTo(a[0], a[1] - half);
  g.lineTo(b[0], b[1] - half);
  g.lineTo(b[0], b[1] + half);
  g.lineTo(a[0], a[1] + half);
  g.clip();
  const k = half * 2 / 27;
  for (let u = 0; u < len; u += 52 * k) {
    g.drawImage(metal.img, 225, 90, 53, 56,
      a[0] + u, a[1] + u * 0.5 - 15 * k, 53 * k, 56 * k);
  }
  g.restore();
}

// Broken concentric arcs on the water plane, denser just under an outlet.
function disturbance(g, cx, cy, radius, seed) {
  for (let n = 0; n < 42; n++) {
    const r = radius * (0.18 + 0.82 * hash2(n, seed, 34));
    const a = 6.28 * hash2(n, seed, 82);
    g.strokeStyle = n % 5 ? 'rgba(109,153,160,.46)' : 'rgba(199,215,204,.72)';
    g.lineWidth = 0.5 + hash2(n, seed, 61) * 0.7;
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.41, 0, a, a + 0.12 + hash2(n, seed, 25) * 0.5);
    g.stroke();
  }
}

function wetPump(g, sprite, px, py) {
  // Register the delivery flange to the pipe axis. The surface cuts the
  // lower third of the screen and the plinth parallel to their long axis.
  const { img, w, h } = sprite;
  g.save();
  g.translate(px - w * 0.91, py - h * 0.80);
  g.globalAlpha = 0.19;
  g.drawImage(img, 0, 0, w, h);
  g.globalAlpha = 1;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  g.lineTo(w, h * 0.26 + w * 0.5);
  g.lineTo(0, h * 0.26);
  g.clip();
  g.drawImage(img, 0, 0, w, h);
  g.restore();
}

export function lowerLift(canal, gorge, props) {
  const sprite = props.rural_lift_intake;
  const [rim, y, , width] = canal.rect;
  const foot = canal.liftIntakeX, z = -gorge.deep.px / ZH + 0.08;
  const wall = riserX(rim);
  const x = Math.floor(isoX(foot, y + width) - 75);
  const top = Math.floor(Math.min(isoY(wall, y), isoY(foot, y, z) - 50) - 6);
  const w = Math.ceil(isoX(rim, y) + 12 - x);
  const h = Math.ceil(isoY(rim, y + width, z) + 20 - top);
  const cv = makeCanvas(w * 2, h * 2);
  const g = cv.getContext('2d');
  g.setTransform(2, 0, 0, 2, -x * 2, -top * 2);
  for (const v of lanes(canal.rect)) {
    const [px, py] = point(foot, v, z);
    disturbance(g, px - 43, py - 18, 24, Math.round(v * 20));
    if (sprite) wetPump(g, sprite, px, py);
    deliveryMain(g, props.rural_canal_pumps, [px - 1, py - 0.5], point(wall, v, z));
    // The union overlaps the painted open flange at the pump nose.
    barrel(g, [px - 0.8, py - 0.4], [px + 1.6, py + 0.8], 10.5, true);
    const elbow = props.rural_lift_elbow;
    const [cx, crown] = point(wall, v, -0.12);
    const base = isoY(wall, v, z - 0.08);
    if (elbow) {
      // Continue the straight iron from the painted elbow down to the toe.
      for (let sy = crown; sy < base; sy += 11) {
        g.drawImage(elbow.img, 6, 52, 20, 23, cx - 5, sy, 10, Math.min(11.5, base - sy));
      }
    } else barrel(g, [cx, base], [cx, crown], 9);
    // Flanged barrel joints and wall straps on bolted anchor plates.
    for (let u = foot + 0.44; u < wall; u += 1.26) {
      barrel(g, point(u, v, z), point(u + 0.09, v, z), 10.5, true);
    }
    for (let height = -0.36; height > z; height -= 0.90) {
      const [bx, by] = point(wall, v, height);
      barrel(g, [bx + 3, by], point(rim, v - 0.10, height), 4, true);
      g.fillStyle = '#514d44';
      g.fillRect(bx - 7, by, 14, 4);
      barrel(g, [bx, by + 3], [bx, by], 11, true);
      g.fillStyle = '#a3947e';
      for (const dx of [-6, 5]) g.fillRect(bx + dx, by + 1, 1, 1);
    }
  }
  // The basin sits above solid earth. A submerged riser can project into
  // its water tiles even though the near bank completely conceals it.
  g.transform(HW, HH, -HW, HH, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(...canal.rect);
  const rect = { x, y: top, w, h };
  return { ...rect, img: gorge.clip(cv, rect) };
}

export function liftOutlets(g, canal, sprite) {
  if (!sprite) return;
  const [rim] = canal.rect;
  const { w, h } = sprite;
  for (const v of lanes(canal.rect)) {
    g.save();
    const capOffset = headwall.height * ZH / (2 * HH);
    g.fillStyle = 'rgba(27,28,27,.38)';
    g.fillRect(rim + headwall.offset - capOffset, v + 0.03 - capOffset, headwall.thickness, 0.18);
    g.transform(0.5 / HW, -0.5 / HW, 0.5 / HH, 0.5 / HH, 0, 0);
    const left = isoX(riserX(rim), v) - w * 0.15;
    const reach = riserX(rim) + w * (0.92 - 0.15) / HW;
    const mouth = [left + w * 0.92, isoY(reach, v, 0.13)];
    const top = mouth[1] - h * 0.61;
    const [mx, my] = mouth;
    // The short jet drops into the basin on the field side of the cap.
    disturbance(g, mx + 4, my + 10, 12, Math.round(v * 11));
    for (let n = 0; n < 13; n++) {
      const offset = (hash2(n, 3, 48) - 0.5) * 6.5;
      g.strokeStyle = n % 5 ? 'rgba(111,151,157,.42)' : 'rgba(192,208,207,.70)';
      g.lineWidth = 0.45 + hash2(n, 7, 34) * 0.65;
      g.beginPath();
      g.moveTo(mx + offset, my);
      g.quadraticCurveTo(mx + offset + 4, my + 3, mx + offset + 4.5, my + 9 + hash2(n, 2, 42) * 2);
      g.stroke();
    }
    // The submerged end of the vertical barrel goes behind the bulkhead.
    // Trim just that leg along the transverse rim, keeping the outlet clear.
    const wallX = rim + headwall.offset;
    const bankY = isoY(wallX, v, headwall.height) + (wallX - riserX(rim)) * HH;
    const edge = sx => bankY - (sx - isoX(riserX(rim), v)) * 0.5;
    g.beginPath();
    g.moveTo(left, top);
    g.lineTo(left + w, top);
    g.lineTo(left + w, top + h);
    g.lineTo(left + w * 0.32, top + h);
    g.lineTo(left + w * 0.32, edge(left + w * 0.32));
    g.lineTo(left, edge(left));
    g.clip();
    g.drawImage(sprite.img, left, top, w, h);
    g.restore();
  }
}
