// The simulation: one world built from a level, stepped at a fixed rate.
//
// Rules for this folder: no DOM, no clock, no Math.random. Everything that
// changes is in world.state, which is plain JSON, so a save is JSON.stringify.
// Things the screen and speakers should react to are pushed to world.events,
// which whoever is presenting the game drains.

import { parseLevel } from './level.js';
import { PLAYER, SKILLS, ENEMY, hasSkill } from '../defs/units.js';
import { findPath, pointFree, tileBlocked, nearestFree, pathLength } from './path.js';
import { clearLine } from './vision.js';
import { followPath } from './move.js';
import { stepEnemy, emitNoise, raiseAlarm, setState, bark, isActive, canPlug, facingPlayer } from './ai.js';
import { deg, dist, turnToward, hashStr, hash2 } from './util.js';

export const TICK = 1 / 60;

export function createWorld(json) {
  const level = parseLevel(json);
  const n = level.W * level.H;
  const w = { level, W: level.W, H: level.H, block: new Uint8Array(n), vis: new Uint8Array(n), state: null, events: [] };
  w.state = initState(level);
  rebuildDynamic(w);
  return w;
}

function makeEnemy(e, n) {
  const K = ENEMY[e.kind];
  const f = deg(e.facing || 0);
  return {
    id: e.id, kind: e.kind, x: e.x, y: e.y, facing: f, look: f, lookOff: 0,
    homeX: e.x, homeY: e.y, homeF: f,
    route: e.route && e.route.length ? e.route.map((p) => ({ x: p.x, y: p.y, wait: p.wait || 0, look: p.look ?? null })) : null,
    routeI: 0, routeDir: 1, loop: e.loop || 'loop',
    sweep: e.sweep ?? K.sweep, group: e.group || null, disabled: false, vigilant: false,
    state: 'patrol', stateT: 0, waitT: 0, path: null, pathI: 0, repathT: 0, gx: 0, gy: 0,
    moving: false, moveDir: f, walked: 0,
    detect: 0, sees: false, wasSeeing: false, lastX: e.x, lastY: e.y, lastT: -99,
    tx: e.x, ty: e.y, reason: '', ref: null, arrived: false, dur: 0,
    aimT: 0, fireCd: 0, alarmCd: 0, cx: e.x, cy: e.y,
    sweepPhase: hash2(n, 7, 3) * 6.283, heard: 0, heardT: -99,
  };
}

function initState(level) {
  const s = {
    t: 0, seed: hashStr(level.id) | 0, status: 'playing', reason: '',
    player: null, enemies: [], bodies: [], items: [], projectiles: [], devices: [], noises: [],
    objectives: {}, flags: {}, fired: {}, alarmT: 0, incident: false, nextId: 1,
    stats: { alarms: 0, kills: 0, spotted: 0, bodiesFound: 0, shots: 0, hits: 0 },
  };
  let n = 0;
  for (const e of level.json.entities) {
    const i = Math.floor(e.x);
    const j = Math.floor(e.y);
    switch (e.type) {
      case 'player':
        s.player = {
          id: 'player', x: e.x, y: e.y, facing: deg(e.facing || 0), hp: PLAYER.hp, crouch: false,
          path: null, pathI: 0, run: false, moving: false, moveDir: 0, walked: 0, repathT: 0,
          action: null, intent: null, carrying: null, padOut: false, lowBefore: false,
          cd: { clip: 0, pad: 0 }, ammo: { emp: e.emp ?? SKILLS.emp.ammo }, stepT: 0, hurtT: 0, slowT: 0,
          // Which weapons he carries on this mission: all of them unless the level lists some.
          skills: Object.fromEntries(Object.keys(SKILLS).map((k) => [k, !e.skills || e.skills.includes(k)])),
        };
        break;
      case 'enemy':
        s.enemies.push(makeEnemy(e, n++));
        break;
      case 'door':
        s.devices.push({ id: e.id, type: 'door', i, j, x: i + 0.5, y: j + 0.5, open: !!e.open, auto: !!e.auto, remote: !!e.remote, requires: e.requires || null, needs: e.needs || '' });
        break;
      case 'terminal':
        s.devices.push({ id: e.id, type: 'terminal', i, j, x: i + 0.5, y: j + 0.5, used: false, repeat: !!e.repeat, duration: e.duration ?? 2.5, actions: e.actions || [], label: e.label || 'Use', look: e.look || 'console', requires: e.requires || null, needs: e.needs || '' });
        break;
      case 'container':
        s.devices.push({ id: e.id, type: 'container', i, j, x: i + 0.5, y: j + 0.5, count: 0 });
        break;
      case 'item':
        s.items.push({ id: e.id, type: 'pickup', kind: e.kind || 'keycard', x: e.x, y: e.y, flag: e.flag || e.id, name: e.name || 'item' });
        break;
      default:
        break;
    }
  }
  if (!s.player) throw new Error('level has no player');
  for (const o of level.json.objectives) s.objectives[o.id] = false;
  return s;
}

/** Recompute what blocks walking and sight from the level plus the doors and devices. */
export function rebuildDynamic(w) {
  w.block.set(w.level.walk);
  w.vis.set(w.level.vis);
  for (const d of w.state.devices) {
    const k = d.j * w.W + d.i;
    if (d.type === 'door') {
      w.block[k] = d.open ? 0 : d.auto ? 2 : 1;
      w.vis[k] = d.open ? 0 : 2;
    } else {
      w.block[k] = 1;
      if (w.vis[k] < 1) w.vis[k] = 1;
    }
  }
}

export function saveState(w) {
  return JSON.stringify(w.state);
}

export function loadState(w, str) {
  w.state = JSON.parse(str);
  w.events.length = 0;
  rebuildDynamic(w);
}

const say = (w, text, who = 'eliezer') => w.events.push({ type: 'say', text, who });
const enemyById = (s, id) => s.enemies.find((e) => e.id === id);
const deviceById = (s, id) => s.devices.find((d) => d.id === id);

/**
 * A skill aimed at a spot out of reach makes him walk into range first. Refuse
 * when that walk is far longer than it looks (round a fence, through a gate):
 * he would stroll somewhere the player never meant.
 */
function tooFarRound(w, p, x, y, range) {
  const d = dist(p.x, p.y, x, y);
  if (d <= range) return false;
  const path = findPath(w, p.x, p.y, x, y, { radius: PLAYER.radius });
  if (!path) {
    say(w, 'No way to get there.');
    return true;
  }
  if (pathLength(p.x, p.y, path) > d * 2 + 6) {
    say(w, 'That is a long way round from here. Get closer first.');
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- commands

function setIntent(p, intent) {
  if (p.action && !p.action.cancel) return false;
  p.action = null;
  p.intent = intent;
  p.path = null;
  p.repathT = 0;
  p.run = false;
  return true;
}

/**
 * An order for the player character. Returns false when it cannot be obeyed.
 * move {x,y,run} · stop · crouch {on?} · plug {id} · emp {id} · clip {x,y} ·
 * pad {x,y} · pickup {id} · carry {id} · drop · stash {id} · use {id}
 */
export function command(w, c) {
  const s = w.state;
  const p = s.player;
  if (s.status !== 'playing') return false;
  // A weapon he was not given on this mission.
  if (SKILLS[c.type] && !hasSkill(p, c.type)) return false;
  switch (c.type) {
    case 'move': {
      if (p.action && !p.action.cancel) return false;
      const path = findPath(w, p.x, p.y, c.x, c.y, { radius: PLAYER.radius });
      if (!path) return false;
      p.action = null;
      p.intent = null;
      p.path = path;
      p.pathI = 0;
      p.run = !!c.run && !p.carrying;
      if (p.run) p.crouch = false;
      return true;
    }
    case 'stop':
      if (p.action && !p.action.cancel) return false;
      p.action = null;
      p.intent = null;
      p.path = null;
      return true;
    case 'crouch':
      if (p.carrying) return false;
      p.crouch = c.on ?? !p.crouch;
      if (p.crouch) p.run = false;
      return true;
    case 'plug': {
      const e = enemyById(s, c.id);
      if (!e || !isActive(e)) return false;
      if (!canPlug(e, p)) {
        say(w, ENEMY[e.kind].plug === 'never' ? 'No plug to pull on that. Cut its power or use the EMP.' : facingPlayer(e, p) ? 'It is looking straight at me. Not from the front.' : 'Too alert to walk up to. It has to be stunned first.');
        return false;
      }
      if (p.carrying) return false;
      return setIntent(p, { kind: 'plug', id: c.id });
    }
    case 'emp': {
      const e = enemyById(s, c.id);
      if (!e || !isActive(e) || p.carrying) return false;
      if (p.ammo.emp <= 0) {
        say(w, 'Out of EMP rounds.');
        return false;
      }
      // He does not go looking for a shot: walking into the open to take it was never what was meant.
      if (dist(p.x, p.y, e.x, e.y) > SKILLS.emp.range) {
        say(w, 'Too far for a shot. I need to be closer.');
        return false;
      }
      if (!empLine(w, p, e)) {
        say(w, 'No clear shot from here.');
        return false;
      }
      return setIntent(p, { kind: 'emp', id: c.id });
    }
    case 'clip': {
      if (p.carrying || p.cd.clip > 0) return false;
      // Thrown at a roof or into water, it comes down on the nearest open ground.
      let { x, y } = c;
      if (tileBlocked(w, Math.floor(x), Math.floor(y), false)) {
        const f = nearestFree(w, x, y, false, 4, p.x, p.y);
        if (!f) {
          say(w, 'Nowhere there for it to land.');
          return false;
        }
        x = f.i + 0.5;
        y = f.j + 0.5;
        // Said once a mission: four playtesters in a row took this for a bug.
        if (!s.flags._clipMoved) {
          s.flags._clipMoved = true;
          say(w, 'A paperclip cannot land on a roof, a crate or water: it comes down on the nearest open ground.', 'hint');
        }
      }
      if (tooFarRound(w, p, x, y, SKILLS.clip.range)) return false;
      return setIntent(p, { kind: 'clip', x, y });
    }
    case 'pad':
      if (p.carrying || p.padOut || p.cd.pad > 0) return false;
      if (tooFarRound(w, p, c.x, c.y, SKILLS.pad.placeReach)) return false;
      return setIntent(p, { kind: 'pad', x: c.x, y: c.y });
    case 'pickup':
      if (p.carrying || !s.items.some((it) => it.id === c.id && it.type === 'pad')) return false;
      return setIntent(p, { kind: 'pickup', id: c.id });
    case 'carry': {
      const b = s.bodies.find((o) => o.id === c.id);
      if (!b || b.carried || b.stashed || p.carrying) return false;
      return setIntent(p, { kind: 'carry', id: c.id });
    }
    case 'drop':
      if (!p.carrying || p.action) return false;
      p.intent = null;
      p.path = null;
      p.action = { kind: 'drop', t: 0, dur: 0.3 };
      return true;
    case 'stash': {
      const d = deviceById(s, c.id);
      if (!d || d.type !== 'container' || !p.carrying) return false;
      return setIntent(p, { kind: 'stash', id: c.id });
    }
    case 'use': {
      const d = deviceById(s, c.id);
      if (!d || d.type === 'container' || p.carrying) return false;
      if (d.type === 'terminal' && d.used && !d.repeat) return false;
      return setIntent(p, { kind: 'use', id: c.id });
    }
    default:
      return false;
  }
}

// ------------------------------------------------------------------ player

/**
 * Can an EMP round fired from where he stands reach this machine? The line is
 * traced from the machine outward: a camera sits in the face of a wall, and
 * traced toward it its own wall would always be in the way. One mounted like
 * that can only be hit from the side it looks out of; the wall is behind it.
 */
function empLine(w, p, e) {
  const inWall = w.vis[Math.floor(e.y) * w.W + Math.floor(e.x)] === 2;
  if (inWall && Math.cos(e.homeF) * (p.x - e.x) + Math.sin(e.homeF) * (p.y - e.y) <= 0) return false;
  return clearLine(w, e.x, e.y, p.x, p.y);
}

/** Would an EMP order for this machine be taken, from where he stands? */
export const canEmp = (w, e) => dist(w.state.player.x, w.state.player.y, e.x, e.y) <= SKILLS.emp.range && empLine(w, w.state.player, e);

/** Walk toward whatever the intent is about; start the action once in reach. */
function pursue(w, p, dt) {
  const s = w.state;
  const it = p.intent;
  let tx;
  let ty;
  let reach;
  let ok = true;
  const cancel = () => {
    p.intent = null;
    p.path = null;
    return false;
  };
  switch (it.kind) {
    case 'plug': {
      const e = enemyById(s, it.id);
      if (!e || !canPlug(e, p)) return cancel();
      tx = e.x;
      ty = e.y;
      reach = SKILLS.plug.reach;
      break;
    }
    case 'emp': {
      const e = enemyById(s, it.id);
      if (!e || !isActive(e)) return cancel();
      tx = e.x;
      ty = e.y;
      reach = SKILLS.emp.range;
      ok = empLine(w, p, e);
      break;
    }
    case 'carry': {
      const b = s.bodies.find((o) => o.id === it.id);
      if (!b || b.carried || b.stashed) return cancel();
      tx = b.x;
      ty = b.y;
      reach = 0.8;
      break;
    }
    case 'pickup': {
      const item = s.items.find((o) => o.id === it.id);
      if (!item) return cancel();
      tx = item.x;
      ty = item.y;
      reach = 0.8;
      break;
    }
    case 'use':
    case 'stash': {
      const d = deviceById(s, it.id);
      if (!d) return cancel();
      tx = d.x;
      ty = d.y;
      reach = 1.25;
      break;
    }
    case 'clip':
      tx = it.x;
      ty = it.y;
      reach = SKILLS.clip.range;
      break;
    case 'pad':
      tx = it.x;
      ty = it.y;
      reach = SKILLS.pad.placeReach;
      break;
    default:
      return cancel();
  }
  if (dist(p.x, p.y, tx, ty) <= reach && ok) {
    p.path = null;
    p.intent = null;
    begin(w, p, it, tx, ty);
    return !!p.action;
  }
  p.repathT -= dt;
  if (!p.path || p.repathT <= 0) {
    const stuck = !p.path && it.tried;
    if (stuck && it.kind !== 'plug' && it.kind !== 'emp') return cancel();
    p.repathT = 0.25;
    it.tried = true;
    const path = findPath(w, p.x, p.y, tx, ty, { radius: PLAYER.radius });
    if (!path) {
      say(w, 'No way to get there.');
      return cancel();
    }
    p.path = path;
    p.pathI = 0;
  }
  return false;
}

function begin(w, p, it, tx, ty) {
  const s = w.state;
  const faceTo = () => {
    if (dist(p.x, p.y, tx, ty) > 0.05) p.facing = Math.atan2(ty - p.y, tx - p.x);
  };
  switch (it.kind) {
    case 'plug': {
      const e = enemyById(s, it.id);
      faceTo();
      setState(e, 'dying');
      e.detect = 0;
      e.sees = false;
      p.action = { kind: 'plug', id: e.id, t: 0, dur: SKILLS.plug.dur };
      w.events.push({ type: 'sfx', name: 'plug', x: e.x, y: e.y });
      break;
    }
    case 'emp':
      if (p.ammo.emp <= 0) return;
      faceTo();
      p.action = { kind: 'emp', id: it.id, t: 0, dur: SKILLS.emp.aim + 0.3, fired: false };
      break;
    case 'carry':
      faceTo();
      p.action = { kind: 'carry', id: it.id, t: 0, dur: 0.5 };
      break;
    case 'pickup':
      p.action = { kind: 'pickup', id: it.id, t: 0, dur: 0.3 };
      break;
    case 'stash':
      if (!p.carrying) return;
      faceTo();
      p.action = { kind: 'stash', id: it.id, t: 0, dur: 0.7 };
      break;
    case 'use': {
      const d = deviceById(s, it.id);
      faceTo();
      if (d.requires && !s.flags[d.requires]) {
        say(w, d.needs || 'Locked.');
        return;
      }
      if (d.type === 'door') {
        if (d.remote) {
          say(w, d.needs || 'No handle on this side. Something else controls it.');
          return;
        }
        p.action = { kind: 'door', id: d.id, t: 0, dur: 0.35 };
      } else {
        if (d.used && !d.repeat) return;
        p.action = { kind: 'use', id: d.id, t: 0, dur: d.duration, cancel: true };
      }
      break;
    }
    case 'clip':
      if (p.cd.clip > 0) return;
      faceTo();
      p.action = { kind: 'clip', x: it.x, y: it.y, t: 0, dur: SKILLS.clip.windup + 0.2, fired: false };
      break;
    case 'pad':
      if (p.padOut || p.cd.pad > 0) return;
      faceTo();
      p.action = { kind: 'pad', x: it.x, y: it.y, t: 0, dur: SKILLS.pad.placeDur, cancel: true };
      break;
    default:
      break;
  }
}

function knockOut(w, e) {
  const s = w.state;
  e.state = 'off';
  e.detect = 0;
  e.sees = false;
  e.path = null;
  e.moving = false;
  s.stats.kills++;
  s.flags._kill = true;
  if (!ENEMY[e.kind].fixed) {
    s.bodies.push({ id: 'body' + s.nextId++, src: e.id, kind: e.kind, x: e.x, y: e.y, facing: e.facing, found: false, carried: false, stashed: false });
  }
  w.events.push({ type: 'sfx', name: 'powerdown', x: e.x, y: e.y });
}

function runActions(w, d) {
  const s = w.state;
  for (const a of d.actions) {
    switch (a.do) {
      case 'open':
      case 'close':
      case 'toggle': {
        const door = deviceById(s, a.target);
        if (door) door.open = a.do === 'toggle' ? !door.open : a.do === 'open';
        break;
      }
      case 'disable':
      case 'enable':
        for (const e of s.enemies) {
          if (e.group === a.group) {
            e.disabled = a.do === 'disable';
            e.detect = 0;
            e.sees = false;
          }
        }
        break;
      case 'flag':
        s.flags[a.id] = true;
        break;
      case 'say':
        say(w, a.text, a.who || 'eliezer');
        break;
      case 'alarm':
        raiseAlarm(w, d.x, d.y, d);
        break;
      case 'noise':
        // Something heavy and electrical: every calm machine in earshot comes to look.
        emitNoise(w, d.x, d.y, a.radius || 12, 'clank');
        break;
      case 'unlock': {
        // The door stops being anyone's: it stands open from now on.
        const door = deviceById(s, a.target);
        if (door) {
          door.auto = false;
          door.remote = false;
          door.requires = null;
          door.open = true;
        }
        break;
      }
      default:
        break;
    }
  }
  rebuildDynamic(w);
}

function stepAction(w, p, dt) {
  const s = w.state;
  const a = p.action;
  a.t += dt;
  if (a.kind === 'clip' && !a.fired && a.t >= SKILLS.clip.windup) {
    a.fired = true;
    p.cd.clip = SKILLS.clip.cd;
    const d = dist(p.x, p.y, a.x, a.y);
    s.projectiles.push({ kind: 'clip', x0: p.x, y0: p.y, x1: a.x, y1: a.y, t: 0, dur: Math.max(0.25, d / SKILLS.clip.speed) });
    w.events.push({ type: 'sfx', name: 'throw', x: p.x, y: p.y });
  }
  if (a.kind === 'emp' && !a.fired && a.t >= SKILLS.emp.aim) {
    a.fired = true;
    const e = enemyById(s, a.id);
    p.ammo.emp--;
    s.stats.shots++;
    if (e) {
      const hit = isActive(e) && empLine(w, p, e);
      w.events.push({ type: 'shot', x0: p.x, y0: p.y, x1: e.x, y1: e.y, from: 'player', emp: true });
      if (hit) knockOut(w, e);
    }
    emitNoise(w, p.x, p.y, SKILLS.emp.noise, 'emp');
  }
  if (a.t < a.dur) return;
  p.action = null;
  switch (a.kind) {
    case 'plug': {
      const e = enemyById(s, a.id);
      if (e && e.state === 'dying') knockOut(w, e);
      break;
    }
    case 'carry': {
      const b = s.bodies.find((o) => o.id === a.id);
      if (b && !b.carried && !b.stashed) {
        b.carried = true;
        p.carrying = b.id;
        // He has to stand to carry; he goes back down when the load is off his shoulder.
        p.lowBefore = p.crouch;
        p.crouch = false;
        p.run = false;
        w.events.push({ type: 'sfx', name: 'lift', x: p.x, y: p.y });
      }
      break;
    }
    case 'drop': {
      const b = s.bodies.find((o) => o.id === p.carrying);
      p.carrying = null;
      if (p.lowBefore) p.crouch = true;
      p.lowBefore = false;
      if (b) {
        b.carried = false;
        // At the feet, so a body dropped while standing in a bush is in the bush.
        b.x = p.x;
        b.y = p.y;
        b.facing = p.facing;
        w.events.push({ type: 'sfx', name: 'drop', x: b.x, y: b.y });
      }
      break;
    }
    case 'stash': {
      const b = s.bodies.find((o) => o.id === p.carrying);
      const d = deviceById(s, a.id);
      if (b && d) {
        b.carried = false;
        b.stashed = true;
        b.x = d.x;
        b.y = d.y;
        d.count++;
        p.carrying = null;
        if (p.lowBefore) p.crouch = true;
        p.lowBefore = false;
        w.events.push({ type: 'sfx', name: 'stash', x: d.x, y: d.y });
      }
      break;
    }
    case 'pickup': {
      const n = s.items.length;
      s.items = s.items.filter((o) => o.id !== a.id);
      if (s.items.length < n) {
        p.padOut = false;
        p.cd.pad = 1;
      }
      break;
    }
    case 'pad': {
      const free = pointFree(w, a.x, a.y, 0.15, false) && clearLine(w, p.x, p.y, a.x, a.y);
      s.items.push({ id: 'pad' + s.nextId++, type: 'pad', x: free ? a.x : p.x, y: free ? a.y : p.y, t: 0 });
      p.padOut = true;
      w.events.push({ type: 'sfx', name: 'place', x: p.x, y: p.y });
      break;
    }
    case 'door': {
      const d = deviceById(s, a.id);
      if (d) {
        d.open = !d.open;
        rebuildDynamic(w);
        w.events.push({ type: 'sfx', name: 'door', x: d.x, y: d.y });
      }
      break;
    }
    case 'use': {
      const d = deviceById(s, a.id);
      if (d) {
        d.used = true;
        w.events.push({ type: 'sfx', name: 'hack', x: d.x, y: d.y });
        runActions(w, d);
      }
      break;
    }
    default:
      break;
  }
}

function stepPlayer(w, dt) {
  const s = w.state;
  const p = s.player;
  if (p.cd.clip > 0) p.cd.clip = Math.max(0, p.cd.clip - dt);
  if (p.cd.pad > 0) p.cd.pad = Math.max(0, p.cd.pad - dt);
  if (p.hurtT > 0) p.hurtT -= dt;
  if (p.slowT > 0) p.slowT -= dt;
  if (p.action) {
    p.moving = false;
    stepAction(w, p, dt);
    return;
  }
  if (p.intent && pursue(w, p, dt)) {
    p.moving = false;
    return;
  }
  const sp = PLAYER.speed;
  const speed = (p.carrying ? sp.carry : p.crouch ? sp.crouch : p.run ? sp.run : sp.walk) * (p.slowT > 0 ? PLAYER.slowFactor : 1);
  followPath(w, p, speed, dt, false);
  if (p.moving) {
    p.facing = turnToward(p.facing, p.moveDir, deg(720) * dt);
    if (p.run && !p.crouch && !p.carrying) {
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = PLAYER.runNoiseEvery;
        emitNoise(w, p.x, p.y, PLAYER.runNoise, 'steps');
      }
    }
  } else {
    p.run = false;
    p.stepT = 0;
  }
  // Things lying on the ground are picked up by walking over them.
  for (const it of s.items) {
    if (it.type === 'pickup' && dist(p.x, p.y, it.x, it.y) < 0.6) {
      s.flags[it.flag] = true;
      s.items = s.items.filter((o) => o !== it);
      w.events.push({ type: 'sfx', name: 'pickup', x: it.x, y: it.y });
      say(w, `Got the ${it.name}.`, 'hint');
      break;
    }
  }
}

// ------------------------------------------------------------- everything else

function stepWorldThings(w, dt) {
  const s = w.state;
  const p = s.player;
  for (const pr of s.projectiles) {
    pr.t += dt;
    if (pr.t >= pr.dur) {
      pr.done = true;
      const id = 'clip' + s.nextId++;
      s.items.push({ id, type: 'clip', x: pr.x1, y: pr.y1, t: 0 });
      emitNoise(w, pr.x1, pr.y1, SKILLS.clip.radius, 'clip', id);
    }
  }
  if (s.projectiles.some((pr) => pr.done)) s.projectiles = s.projectiles.filter((pr) => !pr.done);
  let expired = false;
  for (const it of s.items) {
    if (it.type === 'clip') {
      it.t += dt;
      if (it.t > SKILLS.clip.life) expired = true;
    }
  }
  if (expired) s.items = s.items.filter((it) => it.type !== 'clip' || it.t <= SKILLS.clip.life);
  for (const n of s.noises) n.t += dt;
  if (s.noises.length && s.noises[0].t > 0.9) s.noises = s.noises.filter((n) => n.t <= 0.9);

  // Doors that open by themselves for machines.
  let changed = false;
  for (const d of s.devices) {
    if (d.type !== 'door' || !d.auto) continue;
    let want = false;
    for (const e of s.enemies) {
      if (isActive(e) && !ENEMY[e.kind].fixed && e.state !== 'looped' && dist(e.x, e.y, d.x, d.y) < 1.5) {
        want = true;
        break;
      }
    }
    if (!want && d.open && dist(p.x, p.y, d.x, d.y) < 0.85) want = true;
    if (want !== d.open) {
      d.open = want;
      changed = true;
      w.events.push({ type: 'sfx', name: 'door', x: d.x, y: d.y });
    }
  }
  if (changed) rebuildDynamic(w);

  // Zones: lines of dialogue and flags set by walking somewhere.
  for (const z of w.level.zones) {
    if (!z.say && !z.flag) continue;
    if (s.fired[z.id]) continue;
    if (z.requires && ![].concat(z.requires).every((f) => s.flags[f])) continue;
    if (z.unless && s.flags[z.unless]) continue;
    // How-to hints wait until nobody is shooting, unless they are about exactly that.
    if (z.who === 'hint' && !z.urgent && s.alarmT > 0) continue;
    if (p.x >= z.x && p.y >= z.y && p.x < z.x + z.w && p.y < z.y + z.h) {
      s.fired[z.id] = true;
      if (z.flag) s.flags[z.flag] = true;
      if (z.say) say(w, z.say, z.who || 'eliezer');
    }
  }

  // Objectives.
  const list = w.level.json.objectives;
  let all = list.some((o) => !o.optional);
  for (const o of list) {
    if (!s.objectives[o.id] && (o.requires || []).every((r) => s.objectives[r])) {
      let done = false;
      if (o.type === 'flag') done = !!s.flags[o.flag || o.id];
      else if (o.type === 'reach') {
        const z = w.level.zones.find((q) => q.id === o.zone);
        const inside = !!z && p.x >= z.x && p.y >= z.y && p.x < z.x + z.w && p.y < z.y + z.h;
        // There is no leaving with the alarm up.
        if (inside && z.kind === 'exit' && s.alarmT > 0) {
          if (!s.fired._hunted) {
            s.fired._hunted = true;
            say(w, 'Not with them on my heels. I have to lose them first.');
          }
        } else done = inside;
      } else if (o.type === 'off') done = (o.targets || []).every((id) => (enemyById(s, id) || {}).state === 'off');
      if (done) {
        s.objectives[o.id] = true;
        w.events.push({ type: 'objective', id: o.id, text: o.text });
      }
    }
    if (!o.optional && !s.objectives[o.id]) all = false;
  }
  if (all) {
    s.status = 'won';
    w.events.push({ type: 'won' });
  }
}

export function step(w, dt = TICK) {
  const s = w.state;
  if (s.status !== 'playing') return;
  s.t += dt;
  if (s.alarmT > 0) {
    s.alarmT -= dt;
    if (s.alarmT <= 0) {
      s.incident = false;
      s.fired._hunted = false;
    }
  }
  stepPlayer(w, dt);
  for (const e of s.enemies) stepEnemy(w, e, dt);
  stepWorldThings(w, dt);
}

/** Which of the level's bonus goals were met. Call when the mission is won. */
export function bonusResults(w) {
  const s = w.state;
  return (w.level.json.bonus || []).map((b) => {
    let ok = false;
    if (b.type === 'noAlarm') ok = s.stats.alarms === 0;
    else if (b.type === 'noKills') ok = s.stats.kills === 0;
    else if (b.type === 'noBodies') ok = s.stats.bodiesFound === 0;
    else if (b.type === 'noEmp') ok = s.stats.shots === 0;
    else if (b.type === 'time') ok = s.t <= b.limit;
    else if (b.type === 'unhurt') ok = s.stats.hits === 0;
    return { ...b, ok };
  });
}

export { bark };
