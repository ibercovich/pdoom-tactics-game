#!/usr/bin/env node
// Draw the game's logo. Everything is stroked geometry, so it needs no font
// and scales to anything: the wordmark "p(doom)" with the first o of doom as
// an off switch, TACTICS under it, and a square mark (the off switch in a
// fedora) for icons.
//
//   node tools/logo.mjs        writes assets/logo/*.svg and renders the PNGs with headless Chrome
//
// The numbers at the top are the design; change them and run it again.

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'logo');
mkdirSync(out, { recursive: true });

const CYAN = '#28e0ff';
const AMBER = '#ffb020';
const INK = '#eaf7ff';
const MAG = '#ff3bd0';
const NIGHT = '#05090e';

const f = (n) => +n.toFixed(2);
const pol = (cx, cy, r, deg) => [f(cx + r * Math.cos((deg * Math.PI) / 180)), f(cy + r * Math.sin((deg * Math.PI) / 180))];
/** An arc of a circle from one angle to another, clockwise on screen (degrees, 0 = east, 90 = south). */
function arc(cx, cy, r, a0, a1) {
  const [x0, y0] = pol(cx, cy, r, a0);
  const [x1, y1] = pol(cx, cy, r, a1);
  return `M${x0},${y0}A${r},${r} 0 ${((a1 - a0 + 360) % 360) > 180 ? 1 : 0} 1 ${x1},${y1}`;
}
const circle = (cx, cy, r) => `M${f(cx - r)},${cy}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0`;
const lineP = (x0, y0, x1, y1) => `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`;
/** The off switch: a ring open at the top and a bar through the gap. */
const power = (cx, cy, r) => [arc(cx, cy, r, -52, 232), lineP(cx, cy - r * 1.32, cx, cy - r * 0.12)];

// ------------------------------------------------------------- "p(doom)"

/** The wordmark's paths, with the x of its right edge. Baseline at y = B. */
function wordmark(x0, B, r) {
  const gap = r * 0.62; // between letters
  const cyan = [];
  const amber = [];
  let x = x0;
  // p
  cyan.push(circle(x + r, B - r, r), lineP(x, B - 2 * r, x, B + r * 1.25));
  x += 2 * r + gap;
  // (
  const paren = (px, dir) => `M${f(px + dir * r * 0.34)},${f(B - r * 2.75)}Q${f(px - dir * r * 0.5)},${f(B - r * 0.95)} ${f(px + dir * r * 0.34)},${f(B + r * 0.85)}`;
  cyan.push(paren(x + r * 0.2, 1));
  x += r * 0.56 + gap;
  // d
  cyan.push(circle(x + r, B - r, r), lineP(x + 2 * r, B - r * 3.05, x + 2 * r, B));
  x += 2 * r + gap;
  // o, as the off switch
  amber.push(...power(x + r, B - r, r));
  x += 2 * r + gap;
  // o
  cyan.push(circle(x + r, B - r, r));
  x += 2 * r + gap;
  // m: a stem and two arches
  const a = r * 0.82;
  cyan.push(`M${f(x)},${f(B - 2 * r)}L${f(x)},${B}`);
  cyan.push(`M${f(x)},${f(B - 2 * r + a)}a${a},${a} 0 0 1 ${f(2 * a)},0L${f(x + 2 * a)},${B}`);
  cyan.push(`M${f(x + 2 * a)},${f(B - 2 * r + a)}a${a},${a} 0 0 1 ${f(2 * a)},0L${f(x + 4 * a)},${B}`);
  x += 4 * a + gap;
  // )
  cyan.push(paren(x + r * 0.36, -1));
  x += r * 0.56;
  return { cyan, amber, right: x };
}

// --------------------------------------------------------------- TACTICS

/** Capitals of height h starting at x, top at y. Returns paths and the right edge. */
function caps(text, x0, y, h, track) {
  const paths = [];
  let x = x0;
  for (const ch of text) {
    const w = { T: h * 0.78, A: h * 0.86, C: h * 0.8, I: 0, S: h * 0.6 }[ch];
    if (ch === 'T') paths.push(lineP(x, y, x + w, y), lineP(x + w / 2, y, x + w / 2, y + h));
    if (ch === 'A') paths.push(`M${f(x)},${f(y + h)}L${f(x + w / 2)},${f(y)}L${f(x + w)},${f(y + h)}`, lineP(x + w * 0.2, y + h * 0.66, x + w * 0.8, y + h * 0.66));
    if (ch === 'C') paths.push(arc(x + h / 2, y + h / 2, h / 2, 42, 318));
    if (ch === 'I') paths.push(lineP(x, y, x, y + h));
    if (ch === 'S') {
      const q = h / 4;
      const cx = x + w / 2;
      const [sx, sy] = pol(cx, y + q, q, -38);
      const [ex, ey] = pol(cx, y + 3 * q, q, 142);
      paths.push(`M${sx},${sy}A${q},${q} 0 1 0 ${f(cx)},${f(y + 2 * q)}A${q},${q} 0 1 1 ${ex},${ey}`);
    }
    x += w + track;
  }
  return { paths, right: x - track };
}

// ---------------------------------------------------------------- the hat

/** A fedora sitting on a head of radius r centred at (cx, cy), tipped forward a little. */
function fedora(cx, cy, r) {
  const y = cy - r * 0.86; // where the brim crosses the head
  const brim = `M${f(cx - r * 1.5)},${f(y + r * 0.2)}Q${f(cx - r * 0.2)},${f(y - r * 0.2)} ${f(cx + r * 1.62)},${f(y + r * 0.02)}`;
  const crown =
    `M${f(cx - r * 0.86)},${f(y - r * 0.02)}` +
    `C${f(cx - r * 0.92)},${f(y - r * 0.75)} ${f(cx - r * 0.7)},${f(y - r * 0.98)} ${f(cx - r * 0.34)},${f(y - r * 0.98)}` +
    `Q${f(cx)},${f(y - r * 0.74)} ${f(cx + r * 0.36)},${f(y - r * 1.0)}` +
    `C${f(cx + r * 0.74)},${f(y - r * 1.0)} ${f(cx + r * 0.94)},${f(y - r * 0.8)} ${f(cx + r * 0.9)},${f(y - r * 0.1)}`;
  const band = `M${f(cx - r * 0.87)},${f(y - r * 0.3)}Q${f(cx)},${f(y - r * 0.46)} ${f(cx + r * 0.9)},${f(y - r * 0.38)}`;
  return { brim, crown, band, tilt: `rotate(-7 ${cx} ${y})` };
}

// ------------------------------------------------------------------ SVGs

const glow = (id, dev) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${dev}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
const group = (paths, color, width, extra = '') => `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}>${paths.map((d) => `<path d="${d}"/>`).join('')}</g>`;

/** The lockup: wordmark over TACTICS. `flat` leaves the glow off (small sizes, print). */
function lockup({ flat = false, background = null } = {}) {
  const r = 46;
  const s = 15;
  const B = 190;
  const wm = wordmark(58, B, r);
  const W = Math.round(wm.right + 58);
  const h = 34;
  const track = 30;
  const probe = caps('TACTICS', 0, 0, h, track);
  const tx = (W - probe.right) / 2;
  const ty = B + r * 1.25 + 34;
  const t = caps('TACTICS', tx, ty, h, track);
  const H = Math.round(ty + h + 34);
  const rule = (x0, x1) => lineP(x0, ty + h / 2, x1, ty + h / 2);
  const body =
    group(wm.cyan, CYAN, s, flat ? '' : 'filter="url(#g)"') +
    group(wm.amber, AMBER, s, flat ? '' : 'filter="url(#g)"') +
    group(t.paths, INK, 6.5, flat ? '' : 'filter="url(#gs)"') +
    group([rule(58, tx - 26), rule(t.right + 26, W - 58)], MAG, 2.5, 'opacity="0.85"');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<title>p(doom) Tactics</title><defs>${glow('g', 7)}${glow('gs', 3)}</defs>` +
    (background ? `<rect width="${W}" height="${H}" fill="${background}"/>` : '') +
    body +
    '</svg>\n'
  );
}

/** The square mark: the off switch wearing the hat. */
function mark({ flat = false, tile = true } = {}) {
  const S = 512;
  const cx = 256;
  const cy = 300;
  const r = 128;
  const hat = fedora(cx, cy, r);
  const sw = 34;
  // The ring is hidden where the hat sits; the bar comes down from under the brim.
  const ring = [arc(cx, cy, r, -38, 218), lineP(cx, cy - r * 0.62, cx, cy - r * 0.02)];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">` +
    `<title>p(doom) Tactics</title><defs>${glow('g', 12)}<radialGradient id="bg" cx="50%" cy="58%" r="70%"><stop offset="0" stop-color="#0d1a26"/><stop offset="1" stop-color="${NIGHT}"/></radialGradient></defs>` +
    (tile ? `<rect width="${S}" height="${S}" rx="96" fill="url(#bg)"/><rect x="5" y="5" width="${S - 10}" height="${S - 10}" rx="92" fill="none" stroke="${CYAN}" stroke-opacity="0.28" stroke-width="3"/>` : '') +
    group(ring, AMBER, sw, flat ? '' : 'filter="url(#g)"') +
    `<g transform="${hat.tilt}">` +
    `<path d="${hat.crown}Z" fill="${NIGHT}"/>` +
    group([hat.crown, hat.brim], CYAN, 24, flat ? '' : 'filter="url(#g)"') +
    group([hat.band], MAG, 12) +
    '</g></svg>\n'
  );
}

const files = {
  'logo.svg': lockup(),
  'logo-flat.svg': lockup({ flat: true }),
  'logo-dark.svg': lockup({ background: NIGHT }),
  'mark.svg': mark(),
  'mark-bare.svg': mark({ tile: false }),
};
for (const [name, svg] of Object.entries(files)) writeFileSync(join(out, name), svg);

// PNGs, for places that will not take an SVG. Chrome draws them; the background stays clear.
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function png(svgName, pngName, width) {
  const svg = files[svgName];
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
  const height = Math.round((width * h) / w);
  const page = join(out, `.render-${pngName}.html`);
  writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:${width}px;height:${height}px}</style><img src="${svgName}">`);
  const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${width},${height}`, `--screenshot=${join(out, pngName)}`, `file://${page}`], { encoding: 'utf8' });
  spawnSync('rm', ['-f', page]);
  console.log(r.status === 0 ? `  ${pngName}  ${width}x${height}` : `  ${pngName} FAILED: ${(r.stderr || '').slice(-200)}`);
}
console.log(`wrote ${Object.keys(files).join(', ')} to assets/logo`);
png('logo.svg', 'logo.png', 1600);
png('logo-dark.svg', 'logo-dark.png', 1600);
png('mark.svg', 'mark.png', 512);
png('mark.svg', 'mark-180.png', 180);
png('mark.svg', 'mark-32.png', 32);
