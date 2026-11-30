// Draws a frame. Order: cached ground; things painted on the ground (view
// cones, rings, markers); everything standing, back to front; faint copies of
// the figures so they show through walls; glows; marks above heads; rain.

import { BLOCKS } from '../defs/tiles.js';
import { Camera, HW, HH, ZH, isoX, isoY, makeCanvas } from './iso.js';
import { Ground, hexA } from './ground.js';
import { BlockArt, buildStatics } from './blocks.js';
import { layoutWalls } from './walls.js';
import { drawEliezer, drawRobot, drawBody, drawCamera, drawSheet, shadow, screenDir, stateTone, STATE_COLOR } from './units.js';
import { coneShape } from '../sim/vision.js';
import { ENEMY, SKILLS, charOf } from '../defs/units.js';
import { isActive } from '../sim/ai.js';
import { dist, hash2, hashStr } from '../sim/util.js';
import { rains } from '../sim/level.js';
import { isNightPort, berthGeometry, drawBerth, onCargo, drawPortInstrument, drawTransferBank, drawChainWheel } from './port.js';

const R2 = Math.SQRT2;
const CONE_RGB = { friendly: '188,193,198', calm: '60,255,160', wary: '255,205,60', alert: '255,70,70', loop: '183,123,255' };
const FIG = 1.3; // figures are drawn a little larger than life so they read
const FONT = '"JetBrains Mono", "SF Mono", Menlo, Consolas, monospace';

// Each strip starts in a planted rest pose. Let the actor settle after a
// walk or an action, play its gesture, then leave a quiet interval.
function idleBeat(anim, time, ready) {
  if (!ready) {
    anim.idleSince = null;
    return 0;
  }
  if (anim.idleSince == null || time < anim.idleSince) anim.idleSince = time;
  const elapsed = time - anim.idleSince - anim.idleDelay;
  if (elapsed < 0) return 0;
  return 1 + Math.floor((elapsed % (4.2 + anim.idleDelay)) / 0.15);
}

export class Renderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.assets = assets;
    this.art = new BlockArt(assets);
    this.cam = new Camera();
    this.dpr = 1;
    this.world = null;
    this.statics = [];
    this.lights = [];
    this.coneCache = new Map();
    this.anim = new Map();
    this.texts = [];
    this.beams = [];
    this.flashes = []; // a spy's camera going off: [{ x, y, at }]
    this.sparks = [];
    this.rain = Array.from({ length: 170 }, (_, n) => ({ x: hash2(n, 1, 77), y: hash2(n, 2, 77), v: 0.9 + hash2(n, 3, 77) * 0.7, l: 10 + hash2(n, 4, 77) * 16 }));
    this.stripes = {};
    this.glows = {};
    this.vignette = null;
    this.buildBudget = 2;
    this.frameMs = 0;
    this.options = { rain: true, fade: true };
    this.snap = 0;
  }

  /** The scene jumped (a level opened, a save loaded): show the next frames settled, not easing in. */
  settle() {
    this.snap = 3;
    this.coneCache.clear();
  }

  setWorld(world, keepCamera = false) {
    this.world = world;
    this.setPort(world);
    const { statics, lights, contact, depthAt, overhead } = buildStatics(world.level, this.art, this.cam);
    this.overhead = overhead;
    this.depthAt = depthAt;
    this.statics = statics;
    this.lights = lights;
    const groundLights = lights.filter((l) => !l.glow);
    for (const d of world.state.devices) if (d.type === 'terminal' && d.look !== 'rack') groundLights.push({ x: d.x, y: d.y, color: '#28e0ff', r: 2.2, a: 0.3 });
    this.ground = new Ground(world.level, this.assets, groundLights, contact, this.dpr > 1 ? 1.5 : 1);
    this.maxH = statics.reduce((m, s) => Math.max(m, s.h), 64);
    this.cam.setBounds(world.W, world.H);
    this.settle();
    if (!keepCamera) {
      this.anim.clear();
      this.texts.length = this.beams.length = this.sparks.length = this.flashes.length = 0;
      this.cam.lookAt(world.state.player.x, world.state.player.y);
    }
  }

  /**
   * The level changed a little (the editor). Rebuilds the sprite list and only
   * repaints the ground near the change: tiles i0..i1, j0..j1.
   */
  updateWorld(world, i0, j0, i1, j1, groundChanged) {
    if (!this.ground || world.W !== this.world.W || world.H !== this.world.H) return this.setWorld(world, true);
    this.world = world;
    this.setPort(world);
    const { statics, lights, contact, depthAt, overhead } = buildStatics(world.level, this.art, this.cam);
    this.overhead = overhead;
    this.depthAt = depthAt;
    this.statics = statics;
    this.lights = lights;
    const groundLights = lights.filter((l) => !l.glow);
    for (const d of world.state.devices) if (d.type === 'terminal' && d.look !== 'rack') groundLights.push({ x: d.x, y: d.y, color: '#28e0ff', r: 2.2, a: 0.3 });
    this.maxH = statics.reduce((m, s) => Math.max(m, s.h), 64);
    this.ground.update(world.level, groundLights, contact, i0, j0, i1, j1, groundChanged);
    this.coneCache.clear();
  }

  setPort(world) {
    this.port = isNightPort(world.level.json);
    const dock = this.port && world.state.devices.find(d => d.id === 'lighter' && d.look === 'freight');
    this.berth = dock && this.assets.props.port_lighter ? berthGeometry(dock, this.assets.props.port_lighter) : null;
  }

  resize() {
    const c = this.canvas;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    c.width = Math.round(w * this.dpr);
    c.height = Math.round(h * this.dpr);
    this.cam.vw = w;
    this.cam.vh = h;
    if (this.world?.level.json.railway) {
      const { statics, overhead } = buildStatics(this.world.level, this.art, this.cam);
      this.statics = statics;
      this.overhead = overhead;
    }
    this.vignette = null;
  }

  // ------------------------------------------------------------ effects

  /** Feed a simulation event to the effects. */
  onEvent(ev) {
    const s = this.world.state;
    const actor = s.others.find(p => p.who === ev.who) || s.player;
    if (ev.type === 'bark') {
      const col = ev.kind === 'alert' ? '#ff5555' : ev.kind === 'curious' ? '#ffd23d' : ev.kind === 'loop' ? '#c79bff' : '#cfe6ff';
      if (ev.text.length > 2) this.say(ev.id, ev.text, col, 2.2);
    } else if (ev.type === 'shot') {
      this.beams.push({ ...ev, t: 0, col: ev.emp ? '#28e0ff' : '#ff4545' });
      this.burst(ev.x1, ev.y1, ev.emp ? 0.8 : 0.6, ev.emp ? '#8ff3ff' : '#ffb0a0', 10);
    } else if (ev.type === 'sfx' && ev.name === 'powerdown') this.burst(ev.x, ev.y, 0.7, '#9fe8ff', 14);
    else if (ev.type === 'sfx' && ev.name === 'hack') this.burst(ev.x, ev.y, 0.8, '#28e0ff', 12);
    else if (ev.type === 'sfx' && ev.name === 'loop') this.burst(ev.x, ev.y, 0.9, '#c79bff', 12);
    else if (ev.type === 'snap') {
      // A spy's camera: a white pop of light, and nothing else to tell her by.
      this.burst(ev.x, ev.y, 1.0, '#ffffff', 16);
      this.flashes.push({ x: ev.x, y: ev.y, at: s.t });
    } else if (ev.type === 'sfx' && ev.name === 'throttle') this.burst(ev.x, ev.y, 0.9, '#ff8a3d', 10);
    else if (ev.type === 'sfx' && ev.name === 'update') this.burst(ev.x, ev.y, 0.9, '#28e0ff', 12);
    else if (ev.type === 'compromised') this.texts.push({ x: actor.x, y: actor.y, text: 'COMPROMISED', t: 0, dur: 2.4, col: '#ff3bd0', big: true });
    else if (ev.type === 'reinstated') this.texts.push({ x: actor.x, y: actor.y, text: 'reinstated', t: 0, dur: 2, col: '#3dffb4' });
    else if (ev.type === 'objective') this.texts.push({ x: actor.x, y: actor.y, text: 'objective complete', t: 0, dur: 2, col: '#3dffb4' });
  }

  /** Words over a figure's head; a new line from the same figure replaces its last. */
  say(id, text, col, dur = 2.4) {
    this.texts = this.texts.filter((q) => q.id !== id || q.big);
    this.texts.push({ id, text, t: 0, dur, col });
  }

  burst(x, y, z, col, n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283;
      const v = 0.6 + Math.random() * 1.8;
      this.sparks.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 1 + Math.random() * 2.5, t: 0, dur: 0.35 + Math.random() * 0.4, col });
    }
  }

  // ------------------------------------------------------------ helpers

  stripe(tone) {
    let p = this.stripes[tone];
    if (!p) {
      const c = makeCanvas(10, 10);
      const g = c.getContext('2d');
      g.strokeStyle = `rgba(${CONE_RGB[tone]},0.34)`;
      g.lineWidth = 2.4;
      g.beginPath();
      for (let k = -10; k <= 20; k += 10) {
        g.moveTo(k, 10);
        g.lineTo(k + 10, 0);
      }
      g.stroke();
      p = this.stripes[tone] = this.ctx.createPattern(c, 'repeat');
    }
    return p;
  }

  glow(color) {
    let c = this.glows[color];
    if (!c) {
      c = makeCanvas(96, 96);
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48);
      gr.addColorStop(0, hexA(color, 0.75));
      gr.addColorStop(0.25, hexA(color, 0.3));
      gr.addColorStop(1, hexA(color, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 96, 96);
      this.glows[color] = c;
    }
    return c;
  }

  circle(g, x, y, r) {
    g.beginPath();
    g.ellipse(isoX(x, y), isoY(x, y), r * HW * R2, r * HH * R2, 0, 0, 6.2832);
  }

  /** What is under a canvas position: { type: 'enemy'|'body'|'item'|'device', obj } or null. */
  pick(px, py) {
    const w = this.world;
    if (!w) return null;
    const s = w.state;
    const cam = this.cam;
    const ix = (px - cam.vw / 2) / cam.zoom + cam.x;
    const iy = (py - cam.vh / 2) / cam.zoom + cam.y;
    let best = null;
    let bestD = Infinity;
    const consider = (type, obj, cx, cy, hw, top, bottom, bias) => {
      if (ix < cx - hw || ix > cx + hw || iy < cy - top || iy > cy + bottom) return;
      const d = Math.hypot(ix - cx, (iy - (cy - (top - bottom) / 2)) * 0.6) + bias;
      if (d < bestD) {
        bestD = d;
        best = { type, obj };
      }
    };
    for (const e of s.enemies) {
      if (e.state === 'off' && !ENEMY[e.kind].fixed) continue;
      const K = ENEMY[e.kind];
      if (K.fixed) consider('enemy', e, isoX(e.x, e.y), isoY(e.x, e.y, 1.75), 12, 12, 12, 0);
      else consider('enemy', e, isoX(e.x, e.y), isoY(e.x, e.y), e.kind === 'enforcer' ? 20 : 15, (this.unitAnim(e.id).h || 60) + 6, 6, 0);
    }
    for (const b of s.bodies) if (!b.carried && !b.stashed) consider('body', b, isoX(b.x, b.y), isoY(b.x, b.y), 20, 10, 10, 4);
    for (const it of s.items) if (it.type === 'pad') consider('item', it, isoX(it.x, it.y), isoY(it.x, it.y), 12, 10, 8, 2);
    for (const d of s.devices) consider('device', d, isoX(d.x, d.y), isoY(d.x, d.y), d.look === 'freight' ? 80 : 28, d.type === 'door' ? 62 : 56, 14, 12);
    if (!best && this.berth && onCargo(this.berth, ix, iy)) return { type: 'device', obj: s.devices.find(d => d.id === 'lighter') };
    return best;
  }

  // -------------------------------------------------------------- frame

  draw(ui = {}, dt = 0.016) {
    const t0 = performance.now();
    const g = this.ctx;
    const cam = this.cam;
    const w = this.world;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = '#04060a';
    g.fillRect(0, 0, cw, ch);
    if (!w) return;
    const s = w.state;
    const p = s.player;
    const z = cam.zoom * this.dpr;
    g.setTransform(z, 0, 0, z, cw / 2 - cam.x * z, ch / 2 - cam.y * z);
    const view = cam.view(48);
    const time = ui.time ?? s.t;

    this.pending = this.ground.draw(g, view, this.buildBudget);
    this.drawZones(g, ui, time);
    if (!ui.editor || ui.cones) this.drawCones(g, ui, view);
    this.drawGroundMarks(g, ui, time);
    if (ui.underlay) ui.underlay(g, this);
    this.drawStanding(g, view, ui, time, dt);
    this.overhead?.draw(g, view, z);
    this.drawGlows(g, view, time);
    this.drawAbove(g, ui, time, dt);
    if (ui.overlay) ui.overlay(g, this);

    // Screen space.
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const theme = w.level.json.theme;
    // Slowdown: the rain hangs in the air, and the night goes blue.
    const slowed = s.slowT > 0;
    if (this.options.rain && rains(w.level.json) && !ui.editor) this.drawRain(g, slowed ? dt * SKILLS.slow.factor : dt);
    if (slowed) {
      g.fillStyle = `rgba(70,140,255,${0.1 * Math.min(1, s.slowT / 0.4)})`;
      g.fillRect(0, 0, this.cam.vw, this.cam.vh);
    }
    this.drawVignette(g, s, time, ui);
    this.frameMs = this.frameMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  /**
   * Daniel's forecast, on the ground: a dotted trail for every machine that
   * will move, a dot at each second, a tick at the end for which way it will
   * be facing; his own way in cyan; and a red ring where he would first be
   * noticed, with how soon.
   */
  drawForecast(g, f, p, s) {
    const per = Math.max(1, Math.round(1 / f.every));
    g.save();
    g.lineJoin = 'round';
    for (const e of f.enemies) {
      const live = s.enemies.find((q) => q.id === e.id);
      const last = e.pts[e.pts.length - 1];
      if (!live || !last || live.state === 'off' || ENEMY[e.kind].fixed) continue;
      if (dist(live.x, live.y, last.x, last.y) < 0.4) continue; // standing where it is: nothing to draw
      g.beginPath();
      g.moveTo(isoX(live.x, live.y), isoY(live.x, live.y));
      for (const q of e.pts) g.lineTo(isoX(q.x, q.y), isoY(q.x, q.y));
      g.strokeStyle = 'rgba(255,176,32,0.6)';
      g.lineWidth = 1.3;
      g.setLineDash([2, 4]);
      g.stroke();
      g.setLineDash([]);
      e.pts.forEach((q, i) => {
        if ((i + 1) % per) return;
        g.fillStyle = `rgba(255,190,70,${0.9 - 0.5 * (q.t / f.horizon)})`;
        g.beginPath();
        g.ellipse(isoX(q.x, q.y), isoY(q.x, q.y), 3, 1.6, 0, 0, 6.3);
        g.fill();
      });
      // Where it will be at the end, and which way it will be looking.
      const x = isoX(last.x, last.y);
      const y = isoY(last.x, last.y);
      const lx = last.x + Math.cos(last.look) * 1.3;
      const ly = last.y + Math.sin(last.look) * 1.3;
      g.strokeStyle = 'rgba(255,190,70,0.9)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(x, y, 9, 4.5, 0, 0, 6.3);
      g.moveTo(x, y);
      g.lineTo(isoX(lx, ly), isoY(lx, ly));
      g.stroke();
    }
    // His own way: what he is doing now, or what he would do if he went to the cursor.
    for (const leg of f.others) {
      const member = s.others.find(q => q.who === leg.who);
      if (!member) continue;
      g.beginPath();
      g.moveTo(isoX(member.x, member.y), isoY(member.x, member.y));
      for (const q of leg.pts) g.lineTo(isoX(q.x, q.y), isoY(q.x, q.y));
      g.strokeStyle = 'rgba(120,240,255,0.55)';
      g.setLineDash([2, 4]);
      g.stroke();
      g.setLineDash([]);
    }
    const end = f.player[f.player.length - 1];
    if (end && dist(p.x, p.y, end.x, end.y) > 0.3) {
      g.beginPath();
      g.moveTo(isoX(p.x, p.y), isoY(p.x, p.y));
      for (const q of f.player) g.lineTo(isoX(q.x, q.y), isoY(q.x, q.y));
      g.strokeStyle = f.seenAt === null ? 'rgba(120,240,255,0.75)' : 'rgba(255,120,120,0.75)';
      g.lineWidth = 1.5;
      g.setLineDash(f.asked ? [5, 4] : [2, 4]);
      g.stroke();
      g.setLineDash([]);
    }
    g.font = '700 9px Menlo, Consolas, monospace';
    g.textAlign = 'center';
    if (f.seenAt !== null) {
      const x = isoX(f.seenX, f.seenY);
      const y = isoY(f.seenX, f.seenY);
      g.strokeStyle = 'rgba(255,70,70,0.95)';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, y, 11, 5.5, 0, 0, 6.3);
      g.moveTo(x - 5, y - 2.5);
      g.lineTo(x + 5, y + 2.5);
      g.moveTo(x + 5, y - 2.5);
      g.lineTo(x - 5, y + 2.5);
      g.stroke();
      const text = `${s.others.length ? charOf({who:f.seenWho}).name + " " : ""}seen in ${f.seenAt.toFixed(1)}s`;
      g.fillStyle = 'rgba(5,9,14,0.8)';
      g.fillRect(x - 30, y - 22, 60, 12);
      g.fillStyle = '#ff8a8a';
      g.fillText(text, x, y - 13);
    } else if (f.asked && end) {
      const x = isoX(end.x, end.y);
      const y = isoY(end.x, end.y);
      g.fillStyle = 'rgba(5,9,14,0.8)';
      g.fillRect(x - 20, y - 22, 40, 12);
      g.fillStyle = '#7dffc8';
      g.fillText('clear', x, y - 13);
    }
    g.restore();
  }

  drawZones(g, ui, time) {
    const w = this.world;
    for (const zn of w.level.zones) {
      const exit = zn.kind === 'exit';
      if (!exit && !ui.editor) continue;
      const pts = [[zn.x, zn.y], [zn.x + zn.w, zn.y], [zn.x + zn.w, zn.y + zn.h], [zn.x, zn.y + zn.h]];
      g.beginPath();
      pts.forEach(([x, y], n) => (n ? g.lineTo(isoX(x, y), isoY(x, y)) : g.moveTo(isoX(x, y), isoY(x, y))));
      g.closePath();
      const pulse = 0.5 + 0.5 * Math.sin(time * 3);
      if (exit) {
        g.fillStyle = `rgba(61,255,180,${0.05 + pulse * 0.05})`;
        g.fill();
        g.strokeStyle = `rgba(61,255,180,${0.45 + pulse * 0.3})`;
        g.lineWidth = 1.5;
        g.setLineDash([8, 6]);
        g.lineDashOffset = -time * 14;
        g.stroke();
        g.setLineDash([]);
      } else {
        g.fillStyle = 'rgba(255,210,60,0.05)';
        g.fill();
        g.strokeStyle = 'rgba(255,210,60,0.4)';
        g.lineWidth = 1;
        g.setLineDash([4, 4]);
        g.stroke();
        g.setLineDash([]);
      }
    }
  }

  drawCones(g, ui, view) {
    const w = this.world;
    const s = w.state;
    const p = s.player;
    for (const e of s.enemies) {
      if (!isActive(e) || e.state === 'looped' || e.disabled) continue;
      const K = ENEMY[e.kind];
      const ex = isoX(e.x, e.y);
      const ey = isoY(e.x, e.y);
      const reach = K.range * HW * R2;
      if (ex < view.x0 - reach || ex > view.x1 + reach || ey < view.y0 - reach || ey > view.y1 + reach) continue;
      const tone = e.friendly ? 'friendly' : stateTone(e);
      const focus = ui.pinned === e.id || (ui.hover && ui.hover.obj === e);
      const strong = focus || e.detect > 0 || tone !== 'calm';
      if (ui.showAll === false && !strong) continue;
      const A = strong ? 1 : 0.5;
      const sh = coneShape(w, e, this.coneCache.get(e.id), 44);
      this.coneCache.set(e.id, sh);
      const rgb = CONE_RGB[tone];
      const pt = (i, d) => {
        const a = sh.a0 + sh.da * i;
        const x = e.x + Math.cos(a) * d;
        const y = e.y + Math.sin(a) * d;
        g.lineTo(isoX(x, y), isoY(x, y));
      };
      // Solid part: everything in it is seen.
      g.beginPath();
      g.moveTo(ex, ey);
      for (let i = 0; i <= sh.n; i++) pt(i, sh.near[i]);
      g.closePath();
      g.fillStyle = `rgba(${rgb},${0.2 * A})`;
      g.fill();
      // Striped part: only a standing figure is seen.
      g.beginPath();
      for (let i = 0; i <= sh.n; i++) pt(i, sh.far[i]);
      for (let i = sh.n; i >= 0; i--) pt(i, sh.near[i]);
      g.closePath();
      g.globalAlpha = A;
      g.fillStyle = this.stripe(tone);
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      g.moveTo(ex, ey);
      for (let i = 0; i <= sh.n; i++) pt(i, sh.far[i]);
      g.closePath();
      g.strokeStyle = `rgba(${rgb},${0.5 * A})`;
      g.lineWidth = focus ? 1.6 : 0.9;
      g.stroke();
      // Being noticed: a fill that runs out from the machine toward the player.
      if (e.detect > 0.01 && e.state !== 'alert') {
        const target = s.others.find(q => q.who === e.target) || p;
        const R = e.detect * dist(e.x, e.y, target.x, target.y) + 0.3;
        g.beginPath();
        g.moveTo(ex, ey);
        for (let i = 0; i <= sh.n; i++) pt(i, Math.min(sh.far[i], R));
        g.closePath();
        g.fillStyle = 'rgba(255,214,70,0.5)';
        g.fill();
      }
    }
  }

  drawGroundMarks(g, ui, time) {
    const s = this.world.state;
    const p = s.player;
    // Noise.
    for (const n of s.noises) {
      const k = Math.min(1, n.t / 0.4);
      const rgb = n.kind === 'emp' ? '40,224,255' : n.kind === 'clip' ? '255,210,60' : n.kind === 'clank' ? '255,150,60' : n.kind === 'whistle' ? '150,235,255' : '220,235,255';
      this.circle(g, n.x, n.y, n.r * k);
      g.strokeStyle = `rgba(${rgb},${(1 - n.t / 0.9) * (n.kind === 'steps' ? 0.35 : 0.7)})`;
      g.lineWidth = n.kind === 'steps' ? 1 : 2;
      g.stroke();
    }
    // Things lying on the ground.
    for (const it of s.items) {
      const x = isoX(it.x, it.y);
      const y = isoY(it.x, it.y);
      if (it.type === 'clip') {
        g.strokeStyle = '#d9e4ee';
        g.lineWidth = 1.1;
        g.beginPath();
        g.ellipse(x, y - 1, 3.4, 1.5, -0.4, 0, 6.3);
        g.stroke();
        g.beginPath();
        g.ellipse(x + 0.6, y - 1, 2, 0.8, -0.4, 0, 6.3);
        g.stroke();
        if (Math.sin(time * 6 + it.x) > 0.6) {
          g.fillStyle = '#fff';
          g.fillRect(x + 2, y - 4, 1.2, 1.2);
        }
      } else if (it.type === 'pad') {
        const pulse = 0.5 + 0.5 * Math.sin(time * 4);
        this.circle(g, it.x, it.y, SKILLS.pad.trigger);
        g.strokeStyle = `rgba(183,123,255,${0.35 + pulse * 0.35})`;
        g.lineWidth = 1.2;
        g.setLineDash([4, 3]);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#12161d';
        g.beginPath();
        g.moveTo(x - 7, y);
        g.lineTo(x, y - 4);
        g.lineTo(x + 7, y);
        g.lineTo(x, y + 4);
        g.closePath();
        g.fill();
        g.fillStyle = `rgba(200,160,255,${0.6 + pulse * 0.4})`;
        g.beginPath();
        g.moveTo(x - 5, y);
        g.lineTo(x, y - 2.9);
        g.lineTo(x + 5, y);
        g.lineTo(x, y + 2.9);
        g.closePath();
        g.fill();
      } else {
        const bob = Math.sin(time * 3 + it.x) * 2;
        g.fillStyle = 'rgba(40,224,255,0.25)';
        g.beginPath();
        g.ellipse(x, y, 9, 4.5, 0, 0, 6.3);
        g.fill();
        g.fillStyle = '#28e0ff';
        g.fillRect(x - 5, y - 13 + bob, 10, 7);
        g.fillStyle = '#04222a';
        g.fillRect(x - 3.5, y - 11.5 + bob, 3, 2);
      }
    }
    if (ui.editor) return;
    if (ui.forecast) this.drawForecast(g, ui.forecast, p, s);
    // Where he is going: the route he will actually take, which may not be the short way.
    if (p.path && p.pathI < p.path.length) {
      g.beginPath();
      g.moveTo(isoX(p.x, p.y), isoY(p.x, p.y));
      for (let n = p.pathI; n < p.path.length; n++) g.lineTo(isoX(p.path[n].x, p.path[n].y), isoY(p.path[n].x, p.path[n].y));
      g.strokeStyle = p.run ? 'rgba(255,210,60,0.4)' : 'rgba(40,224,255,0.38)';
      g.lineWidth = 1.3;
      g.setLineDash([3, 5]);
      g.lineDashOffset = -time * 10;
      g.stroke();
      g.setLineDash([]);
      const end = p.path[p.path.length - 1];
      this.circle(g, end.x, end.y, 0.16);
      g.fillStyle = p.run ? 'rgba(255,210,60,0.5)' : 'rgba(40,224,255,0.5)';
      g.fill();
    }
    // The player's ring, the order marker, and what the cursor is over.
    this.circle(g, p.x, p.y, 0.42);
    g.strokeStyle = p.crouch ? 'rgba(40,224,255,0.5)' : 'rgba(40,224,255,0.85)';
    g.lineWidth = 1.4;
    g.stroke();
    if (ui.marker && time - ui.marker.t < 0.6) {
      const k = (time - ui.marker.t) / 0.6;
      this.circle(g, ui.marker.x, ui.marker.y, 0.5 - k * 0.3);
      g.strokeStyle = `rgba(${ui.marker.run ? '255,210,60' : '40,224,255'},${1 - k})`;
      g.lineWidth = 2;
      g.stroke();
    }
    if (ui.hover && !ui.mode) {
      const o = ui.hover.obj;
      const col = ui.hover.type === 'enemy' ? '255,90,90' : '255,255,255';
      this.circle(g, o.x, o.y, ui.hover.type === 'device' ? 0.62 : 0.5);
      g.strokeStyle = `rgba(${col},0.8)`;
      g.lineWidth = 1.6;
      g.stroke();
    }
    // Aiming a skill.
    if (ui.mode && ui.cursor) {
      const c = ui.cursor;
      const m = ui.mode;
      const ground = m === 'clip' || m === 'pad' || m === 'race'; // aimed at a spot, not at a machine
      const range = m === 'clip' ? SKILLS.clip.range : m === 'emp' ? SKILLS.emp.range : m === 'pad' ? SKILLS.pad.placeReach : m === 'race' ? SKILLS.race.speed * SKILLS.race.dur : m === 'throttle' ? SKILLS.throttle.range : m === 'charm' || m === 'gift' || m === 'update' ? SKILLS[m].reach : SKILLS.plug.reach;
      this.circle(g, p.x, p.y, range);
      g.strokeStyle = 'rgba(40,224,255,0.4)';
      g.lineWidth = 1;
      g.setLineDash([6, 5]);
      g.stroke();
      g.setLineDash([]);
      const tx = ui.hover && ui.hover.type === 'enemy' && !ground ? ui.hover.obj.x : c.x;
      const ty = ui.hover && ui.hover.type === 'enemy' && !ground ? ui.hover.obj.y : c.y;
      const ok = ui.modeOk !== false;
      const rgb = ok ? '40,224,255' : '255,90,90';
      g.strokeStyle = `rgba(${rgb},0.6)`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(isoX(p.x, p.y), isoY(p.x, p.y, 0.7));
      g.lineTo(isoX(tx, ty), isoY(tx, ty, ground ? 0 : 0.7));
      g.stroke();
      const r = m === 'clip' ? SKILLS.clip.radius : m === 'pad' ? SKILLS.pad.trigger : 0.5;
      this.circle(g, tx, ty, r);
      g.fillStyle = `rgba(${rgb},0.08)`;
      g.fill();
      g.strokeStyle = `rgba(${rgb},0.8)`;
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  unitAnim(id) {
    let a = this.anim.get(id);
    if (!a) {
      a = { k: 0, idleDelay: 0.35 + (hashStr(id) % 1024) / 1024 * 1.8 };
      this.anim.set(id, a);
    }
    return a;
  }

  drawPlayer(g, p, time, dt, alpha) {
    const a = this.unitAnim(p.id);
    a.k += ((p.crouch ? 1 : 0) - a.k) * (this.snap && this.world.state.others.length ? 1 : Math.min(1, dt * 12));
    const f = screenDir(p.facing);
    const act = p.action ? ({ plug: 'plug', use: 'use', door: 'use', carry: 'use', stash: 'use', pad: 'use', pickup: 'use', clip: 'throw', emp: 'aim' }[p.action.kind] || null) : null;
    g.save();
    g.translate(isoX(p.x, p.y), isoY(p.x, p.y));
    g.globalAlpha = alpha;
    // Whoever the mission's man is has his own sheets; without them he borrows Eliezer's.
    const who = this.assets.chars[`${charOf(p).sheet}_walk_front`] ? charOf(p).sheet : 'eliezer';
    const base = a.k > 0.5 ? `${who}_sneak` : `${who}_walk`;
    const sheet = this.assets.chars[`${base}_front`];
    shadow(g, sheet ? 13 : 10.5 * FIG);
    if (sheet) {
      const bob = act ? Math.sin(time * 14) * 0.8 : 0;
      g.translate(0, bob);
      const beat = idleBeat(a, time, !p.moving && !p.action && !p.carrying && !p.cargo && p.hp > 0 && p.hurtT <= 0);
      a.h = drawSheet(g, this.assets.chars, base, a, f.fx, f.fy, p.walked * (a.k > 0.5 ? 5.2 : 4.4), p.moving, beat);
      if (p.cargo && this.assets.props.gpu_tray) {
        const box = this.assets.props.gpu_tray;
        g.drawImage(box.img, a.left ? -18 : -4, -a.h * 0.53, 23, 16);
      }
      if (p.carrying) {
        // The machine over his shoulder.
        const body = this.assets.props[`${(this.world.state.bodies.find((b) => b.id === p.carrying) || {}).kind}_body`];
        g.translate(a.left ? 5 : -5, -a.h + 14);
        if (body) g.drawImage(body.img, -body.w * 0.31, -body.h * 0.4, body.w * 0.62, body.h * 0.62);
      }
      if (p.hurtT > 0) {
        g.globalAlpha = alpha * 0.5;
        g.fillStyle = '#ff3030';
        g.beginPath();
        g.ellipse(0, -a.h / 2, 14, a.h / 2, 0, 0, 6.3);
        g.fill();
      }
    } else {
      g.scale(FIG, FIG);
      a.h = 46 * FIG;
      drawEliezer(g, { fx: f.fx, fy: f.fy, walk: p.walked * 5.4, moving: p.moving, k: a.k, carry: !!p.carrying, act, hurt: p.hurtT > 0 ? 1 : 0 });
    }
    g.restore();
  }

  drawEnemy(g, e, time, alpha) {
    const K = ENEMY[e.kind];
    const f = screenDir(e.facing);
    const l = screenDir(e.look);
    g.save();
    if (K.fixed) {
      g.translate(isoX(e.x, e.y), isoY(e.x, e.y, 1.75));
      g.globalAlpha = alpha;
      // A camera over open ground or a low wall stands on a pole of its own.
      const lvl = this.world.level;
      const under = lvl.blockAt(Math.floor(e.x), Math.floor(e.y));
      const top = under && under.shape === 'box' ? under.h : 0;
      if (top < 1.4) {
        g.strokeStyle = '#171d25';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(0, 12);
        g.lineTo(0, (1.75 - top) * ZH);
        g.stroke();
        g.strokeStyle = 'rgba(120,140,160,0.35)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(-0.9, 12);
        g.lineTo(-0.9, (1.75 - top) * ZH);
        g.stroke();
      }
      drawCamera(g, { lx: l.fx, ly: l.fy, tone: stateTone(e), off: e.state === 'off' || e.disabled });
    } else {
      let x = isoX(e.x, e.y);
      if (e.state === 'dying') x += Math.sin(time * 70) * 1.2;
      g.translate(x, isoY(e.x, e.y));
      g.globalAlpha = e.state === 'dying' ? alpha * 0.8 : alpha;
      const a = this.unitAnim(e.id);
      // Guards come in two uniforms (which says nothing about which of them is a spy).
      const base = e.kind === 'overseer' ? 'overseer' : ENEMY[e.kind].human ? `${e.kind}_${e.look2 ? 'b' : 'a'}_walk` : `${e.kind}_walk`;
      const sheet = this.assets.chars[`${base}_front`];
      const big = e.kind === 'enforcer';
      shadow(g, sheet ? (big ? 17 : 12) : (big ? 13 : 10.5) * FIG);
      const aiming = e.state === 'alert' && e.sees;
      if (sheet) {
        const tone = e.state === 'dying' ? 'off' : stateTone(e);
        const hover = e.kind === 'overseer' ? -4 + (e.moving ? Math.sin(time * 2.4 + e.x) * 2 : 0) : e.state === 'looped' ? Math.sin(time * 9) * 0.8 : 0;
        g.translate(0, hover);
        // Standing still, it faces where it is looking; walking, where it is going.
        const dir = e.moving ? f : l;
        const beat = idleBeat(a, time, !e.moving && isActive(e) && !e.disabled && e.state !== 'looped' && !aiming);
        a.h = drawSheet(g, this.assets.chars, base, a, dir.fx, dir.fy, e.walked * (e.kind === 'enforcer' ? 3.6 : 4.2), e.moving, beat);
        // A status light over the head, in the colour of its mood.
        g.shadowColor = STATE_COLOR[tone];
        g.shadowBlur = 8;
        g.fillStyle = STATE_COLOR[tone];
        g.beginPath();
        g.arc(0, -a.h - 3, 2.2, 0, 6.3);
        g.fill();
        g.shadowBlur = 0;
      } else {
        g.scale(FIG, FIG);
        a.h = ENEMY[e.kind].height * ZH * FIG;
        drawRobot(g, {
          kind: e.kind, fx: f.fx, fy: f.fy, lx: l.fx, ly: l.fy, walk: e.walked * 5.6, moving: e.moving,
          tone: e.state === 'dying' ? 'off' : stateTone(e), aim: aiming, loop: e.state === 'looped', t: time,
        });
      }
    }
    g.restore();
  }

  drawDevice(g, d, time, ui) {
    const s = this.world.state;
    const cx = isoX(d.x, d.y);
    const cy = isoY(d.x, d.y);
    if (d.type === 'door') {
      const info = layoutWalls(this.world.level).doors.get(d.j * this.world.W + d.i) || { axis: 'x', h: 1.5 };
      const sp = this.art.doorPanel(info.axis, d.open, info.h);
      g.drawImage(sp.img, isoX(d.i, d.j) + sp.ox, isoY(d.i, d.j) + sp.oy, sp.w, sp.h);
      // A light on each post: green can be opened, red is locked, amber opens only for machines.
      const locked = d.remote || (d.requires && !s.flags[d.requires]);
      const col = d.auto ? '#ffb020' : locked ? '#ff4545' : '#3dffb4';
      const posts = info.axis === 'x' ? [[d.i + 0.05, d.j + 0.5], [d.i + 0.95, d.j + 0.5]] : [[d.i + 0.5, d.j + 0.05], [d.i + 0.5, d.j + 0.95]];
      g.save();
      g.shadowColor = col;
      g.shadowBlur = 9;
      g.fillStyle = col;
      for (const [x, y] of posts) {
        g.beginPath();
        g.arc(isoX(x, y), isoY(x, y, sp.post) - 1.5, 2.3, 0, 6.3);
        g.fill();
      }
      g.restore();
      return;
    }
    if (d.look === 'gpu') {
      // The exchange stand still provides low cover once the portable case is gone.
      const stand = this.art.box(BLOCKS.x, false, false, d.i % 6, d.j % 6, 0);
      g.drawImage(stand.img, isoX(d.i, d.j) + stand.ox, isoY(d.i, d.j) + stand.oy, stand.w, stand.h);
      if (d.used) return;
    }
    if (this.berth && d.id === 'lighter' && d.look === 'freight') {
      drawBerth(g, d, this.berth, this.assets);
      return;
    }
    const freight = d.look === 'gpu' ? 'gpu_tray' : d.look === 'freight' ? 'quay_lighter' : null;
    if (freight && this.assets.props[freight]) {
      const a = this.assets.props[freight];
      g.drawImage(a.img, cx - a.w / 2, cy - a.h * (1 + a.foot) - (d.look === 'gpu' ? 15 : 0), a.w, a.h);
      const tray = this.assets.props.gpu_tray;
      if (d.look === 'freight' && tray) {
        d.loads.forEach((_, i) => g.drawImage(tray.img, cx - 27 + i * 10, cy - 24 + i * 4, 19, 13));
      }
      return;
    }
    const name = d.type === 'container' ? 'dumpster' : d.look === 'breaker' ? 'breaker' : d.look === 'rack' ? null : 'terminal';
    if (name && !(this.port && d.id === 'release' && this.assets.props.port_relay)) {
      const sp = this.art.device(name);
      g.drawImage(sp.img, cx - sp.w / 2, cy - sp.h * (1 + sp.foot), sp.w, sp.h);
    }
    const hasTransferPanel = this.port && drawPortInstrument(g, d, s, cx, cy, this.assets, this.world.level.json.transfer);
    if (d.transferLights && this.world.level.json.transfer && !hasTransferPanel) {
      const {pieces} = this.world.level.json.transfer;
      for (let i = 0; i < pieces; i++) {
        g.fillStyle = i < s.sent ? '#28333c' : '#75ffe3';
        g.fillRect(cx - 14 + (i % 5) * 5, cy - 14 - Math.floor(i/5)*4, 3, 2);
      }
    }
    if (d.type === 'terminal' && (!d.used || d.repeat)) {
      // A marker that says "this can be used".
      const bob = Math.sin(time * 3.2 + d.x) * 2.5;
      const y = cy - (name ? 78 : 86) + bob;
      g.save();
      g.shadowColor = '#28e0ff';
      g.shadowBlur = 10;
      g.fillStyle = '#28e0ff';
      g.beginPath();
      g.moveTo(cx, y + 7);
      g.lineTo(cx - 5, y);
      g.lineTo(cx, y - 7);
      g.lineTo(cx + 5, y);
      g.closePath();
      g.fill();
      g.restore();
    }
  }

  drawStanding(g, view, ui, time, dt) {
    const w = this.world;
    const s = w.state;
    const p = s.player;
    const hidden = p.crouch && w.level.hide[Math.floor(p.y) * w.W + Math.floor(p.x)];

    // The solar campus spans several screens. Skip distant figures and their
    // second, translucent pass. Include the full upright sprite and marker.
    const cull = w.level.json.theme === 'desert' || !!w.level.json.railway;
    const visible = (obj) => {
      if (!cull) return true;
      const x = isoX(obj.x, obj.y), y = isoY(obj.x, obj.y);
      return x >= view.x0 - 64 && x <= view.x1 + 64 && y >= view.y0 - 32 && y <= view.y1 + 140;
    };
    const depth = this.depthAt || ((x, y) => x + y);
    const dyn = [];
    for (const o of [p, ...s.others]) if (visible(o)) dyn.push({ d: depth(o.x, o.y), t: 0, o });
    for (const o of [p, ...s.others]) if (o.handler && visible(o.handler)) dyn.push({d:depth(o.handler.x,o.handler.y), t:4, o});
    for (const e of s.enemies) {
      const fixed = ENEMY[e.kind].fixed;
      if ((e.state === 'off' && !fixed) || !visible(e)) continue;
      dyn.push({ d: depth(e.x, e.y) + (fixed ? 0.7 : 0), t: 1, o: e });
    }
    for (const b of s.bodies) if (!b.carried && !b.stashed) dyn.push({ d: depth(b.x, b.y) - 0.35, t: 2, o: b });
    for (const d of s.devices) {
      const b = d.id === 'lighter' && this.berth?.bounds;
      if (visible(d) || (b && b.x0 <= view.x1 && b.x1 >= view.x0 && b.y0 <= view.y1 && b.y1 >= view.y0)) {
        dyn.push({ d: depth(d.i + 0.5, d.j + 0.5), t: 3, o: d });
      }
    }
    dyn.sort((a, b) => a.d - b.d);

    const drawDyn = (q) => {
      if (q.t === 0) this.drawPlayer(g, q.o, time, dt, q.o.crouch && w.level.hide[Math.floor(q.o.y) * w.W + Math.floor(q.o.x)] ? 0.7 : 1);
      else if (q.t === 1) this.drawEnemy(g, q.o, time, 1);
      else if (q.t === 2) {
        g.save();
        g.translate(isoX(q.o.x, q.o.y), isoY(q.o.x, q.o.y));
        const bs = this.assets.props[`${q.o.kind}_body`];
        if (bs) {
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.beginPath();
          g.ellipse(0, 2, bs.w * 0.5, bs.w * 0.2, 0, 0, 6.3);
          g.fill();
          if (Math.cos(q.o.facing) - Math.sin(q.o.facing) < 0) g.scale(-1, 1);
          g.drawImage(bs.img, -bs.w / 2, -bs.h / 2 - 2, bs.w, bs.h);
        } else {
          g.scale(FIG, FIG);
          drawBody(g, { kind: q.o.kind, facing: q.o.facing });
        }
        g.restore();
      } else if (q.t === 4) {
        const h = q.o.handler, dir = screenDir(h.facing);
        g.save();
        g.translate(isoX(h.x,h.y), isoY(h.x,h.y));
        shadow(g, 11);
        const sheet = q.o.crouch ? 'handler_sneak' : 'handler_walk';
        if (this.assets.chars[sheet + '_front']) {
          const anim = this.unitAnim('handler');
          const beat = idleBeat(anim, time, !q.o.moving);
          drawSheet(g, this.assets.chars, sheet, anim, dir.fx, dir.fy, h.walked * 4.4, q.o.moving, beat);
        }
        g.restore();
      } else this.drawDevice(g, q.o, time, ui);
    };

    // The slice of the sorted sprites that can be on screen.
    const st = this.statics;
    // Footprint ranks can reach across several diagonals. Use the sprite's
    // actual screen rectangle for culling in that case.
    const dMin = view.y0 / HH - 2;
    const dMax = this.depthAt ? Infinity : (view.y1 + this.maxH) / HH + 2;
    let lo = 0;
    let hi = this.depthAt ? 0 : st.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (st[m].d < dMin) lo = m + 1;
      else hi = m;
    }
    // Where the player is on screen, to fade whatever stands in front of him.
    const ppx = isoX(p.x, p.y);
    const ppy = isoY(p.x, p.y) - 28;
    const pd = depth(p.x, p.y);
    const fade = this.options.fade && !ui.editor;
    let qi = 0;
    for (let n = lo; n < st.length; n++) {
      const sp = st[n];
      if (sp.d > dMax) break;
      while (qi < dyn.length && dyn[qi].d < sp.d) drawDyn(dyn[qi++]);
      if (sp.x > view.x1 || sp.x + sp.w < view.x0 || sp.y > view.y1 || sp.y + sp.h < view.y0) continue;
      if (sp.transferBank !== undefined) {
        drawTransferBank(g, sp, s);
        continue;
      }
      let target = 1;
      if (fade && sp.tall && sp.d > pd + 0.4 && ppx > sp.x - 12 && ppx < sp.x + sp.w + 12 && ppy > sp.y - 20 && ppy < sp.y + sp.h + 6) target = 0.3;
      sp.a += (target - sp.a) * (this.snap > 0 ? 1 : 0.22);
      if (sp.a < 0.985) g.globalAlpha = sp.a;
      g.drawImage(sp.img, sp.x, sp.y, sp.w, sp.h);
      if (sp.portName === 'port_tide') drawChainWheel(g, sp, s);
      if (sp.a < 0.985) g.globalAlpha = 1;
    }
    while (qi < dyn.length) drawDyn(dyn[qi++]);
    if (this.snap > 0) this.snap--;

    // Faint copies, so nobody is ever fully hidden behind a wall.
    if (!ui.editor) {
      for (const o of [p, ...s.others]) if (visible(o)) this.drawPlayer(g, o, time, 0, 0.3);
      for (const e of s.enemies) if (e.state !== 'off' && !ENEMY[e.kind].fixed && visible(e)) this.drawEnemy(g, e, time, 0.26);
    }
  }

  drawGlows(g, view, time) {
    g.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      if (l.ground) continue;
      const x = isoX(l.x, l.y);
      const y = isoY(l.x, l.y, l.z || 0);
      const r = l.r * 13;
      if (x < view.x0 - r || x > view.x1 + r || y < view.y0 - r || y > view.y1 + r) continue;
      const flick = l.color === '#ff3bd0' ? 0.8 + 0.2 * Math.sin(time * 13 + l.x * 3) * Math.sin(time * 2.3 + l.y) : 1;
      g.globalAlpha = Math.min(1, l.a * 1.3) * flick;
      g.drawImage(this.glow(l.color), x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  drawAbove(g, ui, time, dt) {
    const w = this.world;
    const s = w.state;
    const p = s.player;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';

    // Beams and sparks.
    this.beams = this.beams.filter((b) => (b.t += dt) < 0.22);
    for (const b of this.beams) {
      const a = 1 - b.t / 0.22;
      g.save();
      g.shadowColor = b.col;
      g.shadowBlur = 12;
      g.strokeStyle = hexA(b.col, a);
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(isoX(b.x0, b.y0), isoY(b.x0, b.y0, 0.8));
      g.lineTo(isoX(b.x1, b.y1), isoY(b.x1, b.y1, 0.7));
      g.stroke();
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = 0.9;
      g.stroke();
      g.restore();
    }
    this.sparks = this.sparks.filter((k) => (k.t += dt) < k.dur);
    for (const k of this.sparks) {
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.z = Math.max(0, k.z + k.vz * dt);
      k.vz -= 9 * dt;
      g.fillStyle = hexA(k.col, 1 - k.t / k.dur);
      g.fillRect(isoX(k.x, k.y) - 1, isoY(k.x, k.y, k.z) - 1, 2, 2);
    }
    // A thrown paperclip in the air.
    for (const pr of s.projectiles) {
      const k = pr.t / pr.dur;
      const x = pr.x0 + (pr.x1 - pr.x0) * k;
      const y = pr.y0 + (pr.y1 - pr.y0) * k;
      const zz = 0.8 * (1 - k) + Math.sin(k * Math.PI) * 1.6;
      g.fillStyle = '#eaf2fa';
      g.fillRect(isoX(x, y) - 1.5, isoY(x, y, zz) - 1.5, 3, 3);
    }

    // A spy's camera flash: a quick white bloom at head height.
    // Timed by the mission's clock, not the frame's: a stopped or fast-forwarded game shows the moment it is at.
    this.flashes = this.flashes.filter((fl) => s.t >= fl.at && s.t - fl.at < 0.35);
    for (const fl of this.flashes) {
      const k = 1 - (s.t - fl.at) / 0.35;
      g.fillStyle = `rgba(255,255,255,${0.75 * k})`;
      g.beginPath();
      g.arc(isoX(fl.x, fl.y), isoY(fl.x, fl.y, 1.0), 6 + 26 * (1 - k), 0, 6.3);
      g.fill();
    }
    // Marks over the machines.
    for (const e of s.enemies) {
      if (!isActive(e) || e.disabled) continue;
      const K = ENEMY[e.kind];
      const x = isoX(e.x, e.y);
      const y = K.fixed ? isoY(e.x, e.y, 1.75) - 20 : isoY(e.x, e.y) - (this.unitAnim(e.id).h || 60) - 12;
      const tone = stateTone(e);
      if (e.revealed && isActive(e)) {
        // He knows what she is now.
        g.font = `bold 8px ${FONT}`;
        g.fillStyle = '#ff3bd0';
        g.fillText('SPY', x, y - 18);
      }
      if (e.throttleT > 0) {
        // Running hot: what is left of the throttle.
        g.strokeStyle = '#ff8a3d';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x + 14, y - 4, 5, -1.57, -1.57 + 6.283 * (e.throttleT / SKILLS.throttle.dur));
        g.stroke();
      }
      if (e.friendly) {
        // His, for good: a steady grey tick where the others carry their mood.
        g.strokeStyle = 'rgba(188,193,198,0.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y - 4, 7, 0, 6.3);
        g.stroke();
        g.beginPath();
        g.moveTo(x - 3.2, y - 4);
        g.lineTo(x - 0.8, y - 1.4);
        g.lineTo(x + 3.4, y - 6.6);
        g.stroke();
      } else if (e.state === 'looped') {
        // Taken up with something, and for how much longer: reading, a driver going in, a chat, a box.
        const [rgb, glyph] = { update: ['40,224,255', '↓'], charm: ['255,176,32', '“'], gift: ['61,255,180', '▣'] }[e.busy] || ['199,155,255', '∞'];
        const left = 1 - e.stateT / e.dur;
        g.strokeStyle = `rgba(${rgb},0.3)`;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(x, y - 4, 7, 0, 6.3);
        g.stroke();
        g.strokeStyle = `rgb(${rgb})`;
        g.beginPath();
        g.arc(x, y - 4, 7, -1.57, -1.57 + 6.283 * left);
        g.stroke();
        g.fillStyle = `rgb(${rgb})`;
        g.font = `bold 9px ${FONT}`;
        g.fillText(glyph, x, y - 1);
      } else if (tone === 'alert') {
        g.font = `bold 17px ${FONT}`;
        g.fillStyle = '#ff4545';
        g.strokeStyle = 'rgba(0,0,0,0.8)';
        g.lineWidth = 3;
        g.strokeText('!', x, y);
        g.fillText('!', x, y);
      } else if (e.detect > 0.02) {
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillRect(x - 11, y - 7, 22, 5);
        g.fillStyle = e.detect > 0.66 ? '#ff8a3d' : '#ffd23d';
        g.fillRect(x - 10, y - 6, 20 * Math.min(1, e.detect), 3);
      } else if (tone === 'wary') {
        g.font = `bold 15px ${FONT}`;
        g.fillStyle = '#ffd23d';
        g.strokeStyle = 'rgba(0,0,0,0.8)';
        g.lineWidth = 3;
        g.strokeText('?', x, y);
        g.fillText('?', x, y);
      }
    }

    // What the player is busy with.
    if (p.action && p.action.dur > 0.4) {
      const x = isoX(p.x, p.y);
      const y = isoY(p.x, p.y) - (this.unitAnim(p.id).h || 60) - 16;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 4.5;
      g.beginPath();
      g.arc(x, y, 7, 0, 6.3);
      g.stroke();
      g.strokeStyle = '#28e0ff';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(x, y, 7, -1.57, -1.57 + 6.283 * Math.min(1, p.action.t / p.action.dur));
      g.stroke();
    }

    // Names of things under the cursor, or of everything while H is held.
    const label = (x, y, text, col = '#cfe6ff') => {
      g.font = `10px ${FONT}`;
      const tw = g.measureText(text).width + 10;
      g.fillStyle = 'rgba(5,9,14,0.82)';
      g.fillRect(x - tw / 2, y - 11, tw, 14);
      g.fillStyle = col;
      g.fillText(text, x, y);
    };
    if (!ui.editor) {
      for (const d of s.devices) {
        const hov = ui.hover && ui.hover.obj === d;
        if (!hov && !ui.highlight) continue;
        let text = d.type === 'container' ? (p.carrying ? 'Stash the body' : `Dumpster${d.count ? ' (' + d.count + ')' : ''}`) : d.type === 'door' ? (d.open ? 'Close' : d.remote ? 'Sealed' : d.requires && !s.flags[d.requires] ? 'Locked' : 'Open') : d.used && !d.repeat ? 'Done' : d.label;
        label(isoX(d.x, d.y), isoY(d.x, d.y, 2.3), text, '#8ff3ff');
      }
      if (ui.hover && ui.hover.type === 'enemy') {
        const e = ui.hover.obj;
        const K = ENEMY[e.kind];
        label(isoX(e.x, e.y), (K.fixed ? isoY(e.x, e.y, 1.75) - 8 : isoY(e.x, e.y) - (this.unitAnim(e.id).h || 60)) - 30, K.name, '#ffb3b3');
      } else if (ui.hover && ui.hover.type === 'body') label(isoX(ui.hover.obj.x, ui.hover.obj.y), isoY(ui.hover.obj.x, ui.hover.obj.y) - 16, 'Carry');
      else if (ui.hover && ui.hover.type === 'item') label(isoX(ui.hover.obj.x, ui.hover.obj.y), isoY(ui.hover.obj.x, ui.hover.obj.y) - 14, 'Pick up');
      if (ui.highlight) for (const b of s.bodies) if (!b.carried && !b.stashed) label(isoX(b.x, b.y), isoY(b.x, b.y) - 16, 'Body');
    }

    // Words floating up from whoever said them.
    this.texts = this.texts.filter((q) => (q.t += dt) < q.dur);
    for (const q of this.texts) {
      let x = q.x;
      let y = q.y;
      let u0 = null;
      if (q.id) {
        const u = [p, ...s.others].find(o => o.who === q.id || o.id === q.id) || s.enemies.find(e => e.id === q.id);
        if (!u) continue;
        u0 = u;
        x = u.x;
        y = u.y;
      }
      const k = q.t / q.dur;
      if (q.big) continue; // '?' and '!' are shown by the marks above
      const top = q.id ? (ENEMY[u0 && u0.kind] && ENEMY[u0.kind].fixed ? 76 : this.unitAnim(u0.id).h || 60) : 52;
      g.font = `bold 10px ${FONT}`;
      g.globalAlpha = k < 0.75 ? 1 : (1 - k) * 4;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 3;
      g.lineJoin = 'round';
      const sx = isoX(x, y);
      const sy = isoY(x, y) - top - 28 - k * 12;
      g.strokeText(q.text, sx, sy);
      g.fillStyle = q.col;
      g.fillText(q.text, sx, sy);
      g.globalAlpha = 1;
    }
  }

  drawRain(g, dt) {
    const { vw, vh } = this.cam;
    g.strokeStyle = 'rgba(170,200,230,0.22)';
    g.lineWidth = 1;
    g.beginPath();
    for (const d of this.rain) {
      d.y += d.v * dt * 1.5;
      d.x -= d.v * dt * 0.22;
      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = Math.random() * 1.2;
      }
      const x = d.x * vw;
      const y = d.y * vh;
      g.moveTo(x, y);
      g.lineTo(x - d.l * 0.16, y + d.l);
    }
    g.stroke();
  }

  drawVignette(g, s, time, ui) {
    const { vw, vh } = this.cam;
    if (!this.vignette || this.vignette.width !== Math.ceil(vw / 4)) {
      const c = makeCanvas(vw / 4, vh / 4);
      const v = c.getContext('2d');
      const gr = v.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.35, c.width / 2, c.height / 2, c.width * 0.72);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(0,3,10,0.62)');
      v.fillStyle = gr;
      v.fillRect(0, 0, c.width, c.height);
      this.vignette = c;
    }
    if (!ui.editor) g.drawImage(this.vignette, 0, 0, vw, vh);
    if (s.alarmT > 0 && !ui.editor) {
      const a = 0.1 + 0.08 * Math.sin(time * 9);
      const gr = g.createRadialGradient(vw / 2, vh / 2, vh * 0.3, vw / 2, vh / 2, vw * 0.7);
      gr.addColorStop(0, 'rgba(255,40,40,0)');
      gr.addColorStop(1, `rgba(255,40,40,${a * 2})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, vw, vh);
    }
    if (s.player.hurtT > 0) {
      g.fillStyle = `rgba(255,30,30,${s.player.hurtT * 0.5})`;
      g.fillRect(0, 0, vw, vh);
    }
  }
}

export { STATE_COLOR };
