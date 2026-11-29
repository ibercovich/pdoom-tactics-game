// The soft-edged outlines of natural ground (grass, dirt, rock...), shared by the ground painter and the river gorge.
import { GROUND } from '../defs/tiles.js';
import { makeCanvas } from './iso.js';
import { vnoise, clamp, lerp } from '../sim/util.js';

export const MR = 8; // mask pixels per tile

/** For each natural ground type, a soft-edged picture of where it lies (MR pixels a tile, over the whole map). */
export function organicMasks(level) {
  const { W, H, json } = level;
  const present = new Set();
  for (const row of json.ground) for (const ch of row) if (GROUND[ch] && GROUND[ch].organic) present.add(ch);
  const masks = {};
  const at = (i, j, ch) => (json.ground[clamp(j, 0, H - 1)][clamp(i, 0, W - 1)] === ch ? 1 : 0);
  for (const ch of present) {
    const cv = makeCanvas(W * MR, H * MR);
    const g = cv.getContext('2d');
    const img = g.createImageData(W * MR, H * MR);
    const d = img.data;
    const seed = ch.charCodeAt(0);
    for (let py = 0; py < H * MR; py++) {
      const y = (py + 0.5) / MR;
      const fy = y - 0.5;
      const j0 = Math.floor(fy);
      const ty = fy - j0;
      for (let px = 0; px < W * MR; px++) {
        const x = (px + 0.5) / MR;
        const fx = x - 0.5;
        const i0 = Math.floor(fx);
        const tx = fx - i0;
        const c = lerp(lerp(at(i0, j0, ch), at(i0 + 1, j0, ch), tx), lerp(at(i0, j0 + 1, ch), at(i0 + 1, j0 + 1, ch), tx), ty);
        let a = 0;
        if (c >= 0.98) a = 1;
        else if (c > 0.03) {
          const n = vnoise(x * 1.9, y * 1.9, seed) * 0.65 + vnoise(x * 5.3, y * 5.3, seed + 1) * 0.35;
          a = ch === 'u'
            ? clamp((c + (n - 0.5) * 0.8 - 0.22) / 0.23, 0, 1)
            : clamp((c + (n - 0.5) * 0.62 + 0.1 - 0.44) / 0.12, 0, 1);
        }
        const k = (py * W * MR + px) * 4;
        d[k] = d[k + 1] = d[k + 2] = 255;
        d[k + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    masks[ch] = cv;
  }
  return masks;
}
