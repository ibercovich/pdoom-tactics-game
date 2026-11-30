// Loading the art. assets/manifest.json (written by tools/assets.py) lists the
// textures, prop sprites and illustrations that exist. Anything missing gets a
// plain drawn stand-in, so the game runs with no art at all.

import { makeCanvas } from './iso.js';
import { hash2 } from '../sim/util.js';

const FALLBACK = {
  asphalt: '#23272f', concrete: '#444b55', pavement: '#3a4049', metal: '#333b47', lab: '#1f3a4c', water: '#0d2a36',
  dirt: '#3d3026', gravel: '#474640', rock: '#3b3f44', forest: '#2a3020', grass: '#2a4424',
  roof_concrete: '#4c5158', roof_gravel: '#2a2d31', roof_metal: '#2f4656', crate_top: '#4a5138', container_top: '#1f5a5c', server_top: '#1c2228',
  wall_concrete: '#3f4a52', wall_brick: '#4a2d27', wall_metal: '#3d4a57', wall_lab: '#8a959c', facade: '#3a424a', facade_tower: '#24344e',
  wall_hall: '#34404d', container: '#1f5a5c', crate: '#4a5138', server: '#182028', cliff: '#3a4248', wall_glass: '#2b4a5c',
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not load ' + src));
    img.src = src;
  });
}

function fallbackTexture(name) {
  const size = 64;
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = FALLBACK[name] || '#555';
  g.fillRect(0, 0, size, size);
  for (let n = 0; n < 500; n++) {
    const x = Math.floor(hash2(n, 1, 5) * size);
    const y = Math.floor(hash2(n, 2, 5) * size);
    g.fillStyle = hash2(n, 3, 5) < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    g.fillRect(x, y, 1 + (n % 2), 1);
  }
  return { img: c, span: 2, size, color: FALLBACK[name] || '#555', fallback: true };
}

export class Assets {
  constructor(base = '') {
    this.base = base;
    this.tex = {};
    this.props = {};
    this.chars = {};
    this.ui = {};
  }

  async load(onProgress) {
    let manifest = { tex: {}, props: {}, ui: {} };
    try {
      const res = await fetch(this.base + 'assets/manifest.json', { cache: 'no-cache' });
      if (res.ok) manifest = await res.json();
    } catch {
      /* no art: stand-ins everywhere */
    }
    const jobs = [];
    let done = 0;
    const tick = () => onProgress && onProgress(++done / jobs.length);
    for (const [name, m] of Object.entries(manifest.tex || {})) {
      jobs.push(
        loadImage(this.base + m.src)
          .then((img) => {
            this.tex[name] = { img, span: m.span, size: img.width, color: m.color, lit: m.lit || null };
          })
          .catch(() => {})
          .then(tick),
      );
    }
    for (const [name, m] of Object.entries(manifest.props || {})) {
      jobs.push(
        loadImage(this.base + m.src)
          .then((img) => {
            this.props[name] = { img, w: m.w, h: m.h, foot: m.foot };
          })
          .catch(() => {})
          .then(tick),
      );
    }
    const gestures = manifest.idleGestures;
    const idleImage = gestures ? loadImage(this.base + gestures.src).catch(() => null) : null;
    for (const [name, m] of Object.entries(manifest.chars || {})) {
      jobs.push(
        Promise.all([loadImage(this.base + m.src), idleImage])
          .then(([img, atlas]) => {
            const strip = gestures?.strips[name];
            const gesture = atlas && strip ? { ...strip, img: atlas } : null;
            this.chars[name] = { img, n: m.n, cw: m.cw, ch: m.ch, idle: m.idle || 0, gesture };
          })
          .catch(() => {})
          .then(tick),
      );
    }
    for (const [name, m] of Object.entries(manifest.ui || {})) this.ui[name] = this.base + m.src;
    await Promise.all(jobs);
    return this;
  }

  texture(name) {
    return this.tex[name] || (this.tex[name] = fallbackTexture(name));
  }

  /** Every sprite for a prop: "bush" finds bush, bush_1, bush_2... */
  propSet(base) {
    const out = [];
    if (this.props[base]) out.push(this.props[base]);
    for (let n = 1; n < 9; n++) if (this.props[`${base}_${n}`]) out.push(this.props[`${base}_${n}`]);
    return out;
  }
}
