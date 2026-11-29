// The simulation: one world built from a level, stepped at a fixed rate.
//
// Rules for this folder: no DOM, no clock, no Math.random. Everything that
// changes is in world.state, which is plain JSON, so a save is JSON.stringify.
// Things the screen and speakers should react to are pushed to world.events,
// which whoever is presenting the game drains.

import { squad, selectPlayer, permits, inside } from './squad.js';
import { parseLevel, levelStamp } from './level.js';
import { PLAYER, SKILLS, FREIGHT, ENEMY, CHARACTERS, charOf, hasSkill } from '../defs/units.js';
import { findPath, pointFree, tileBlocked, nearestFree, pathLength } from './path.js';
import { clearLine } from './vision.js';
import { followPath } from './move.js';
import { stepEnemy, emitNoise, raiseAlarm, setState, bark, isActive, isApproach, makeFriendly, canPlug, canUpdate, facingPlayer } from './ai.js';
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
    // A guard may be a spy; `look` is which of the two uniforms she wears, and says nothing about that.
    spy: !!e.spy, look2: n % 2, snapT: 5 + hash2(n, 3, 11) * 8, snapHold: 0, revealed: false, gone: false,
    // Where a spy walks to when she leaves with a box (`leave` in the level: a point outside the fence); failing that, where she started.
    leaveX: e.leave ? e.leave.x : e.x, leaveY: e.leave ? e.leave.y : e.y,
    busy: '', throttleT: 0, friendly: false,
  };
}

function initState(level) {
  const s = {
    t: 0, seed: hashStr(level.id) | 0, status: 'playing', reason: '',
    stamp: levelStamp(level.json), player: null, others: [], flagOwners: {}, enemies: [], bodies: [], items: [], projectiles: [], devices: [], noises: [],
    objectives: {}, flags: {}, fired: {}, alarmT: 0, incident: false, nextId: 1,
    slowT: 0, // seconds of Slowdown left: the machines run at a fraction of their speed
    stats: { alarms: 0, kills: 0, spotted: 0, bodiesFound: 0, shots: 0, hits: 0, races: 0, compromised: 0, updated: 0 },
  };
  let n = 0;
  for (const e of level.json.entities) {
    const i = Math.floor(e.x);
    const j = Math.floor(e.y);
    switch (e.type) {
      case 'player': {
        const who = CHARACTERS[e.who] ? e.who : 'eliezer';
        if (s.player && squad(s).some(p => p.who === who)) throw new Error(`duplicate playable character: ${who}`);
        const C = CHARACTERS[who];
        const member = {
          id: e.id, slot: s.player ? s.others.length + 1 : 0, who, x: e.x, y: e.y, facing: deg(e.facing || 0), hp: C.hp, crouch: false,
          path: null, pathI: 0, run: false, moving: false, moveDir: 0, walked: 0, repathT: 0,
          action: null, intent: null, carrying: null, padOut: false, lowBefore: false,
          cd: { clip: 0, pad: 0, slow: 0, race: 0, whistle: 0, throttle: 0, update: 0 }, ammo: { emp: e.emp ?? SKILLS.emp.ammo, gift: e.gifts ?? SKILLS.gift.ammo }, stepT: 0, hurtT: 0, slowT: 0,
          leash: null, leashT: 0, leashStep: 0, // a spy has him: whose, and for how much longer
          raceT: 0, raceLow: false, // a dash in progress, and whether he was crouched before it
          // What he carries on this mission: his own four, unless the level lists fewer.
          skills: Object.fromEntries(Object.keys(SKILLS).map((k) => [k, (e.skills || C.skills).includes(k)])),
        };
        if (e.honeypot && who === 'jensen') {
          const x = e.x + (e.x % 1 <= 0.5 ? 0.42 : -0.42);
          member.handler = { x, y: e.y, facing: member.facing, walked: 0, trail: [{ x, y:e.y, at: -FREIGHT.escortGap }] };
        }
        member.cargo = null;
        if (s.player) s.others.push(member);
        else s.player = member;
        break;
      }
      case 'enemy':
        s.enemies.push(makeEnemy(e, n++));
        break;
      case 'door':
        s.devices.push({ owner: e.owner || null, id: e.id, type: 'door', i, j, x: i + 0.5, y: j + 0.5, open: !!e.open, auto: !!e.auto, remote: !!e.remote, requires: e.requires || null, needs: e.needs || '' });
        break;
      case 'terminal':
        s.devices.push({ owner: e.owner || null, id: e.id, type: 'terminal', i, j, x: i + 0.5, y: j + 0.5, transferLights: !!e.transferLights, quota: e.quota || 0, loads: [], used: false, repeat: !!e.repeat, duration: e.duration ?? 2.5, actions: e.actions || [], label: e.label || 'Use', look: e.look || 'console', requires: e.requires || null, needs: e.needs || '' });
        break;
      case 'container':
        s.devices.push({ owner: e.owner || null, id: e.id, type: 'container', i, j, x: i + 0.5, y: j + 0.5, count: 0 });
        break;
      case 'item':
        s.items.push({ owner: e.owner || null, id: e.id, type: 'pickup', kind: e.kind || 'keycard', x: e.x, y: e.y, flag: e.flag || e.id, name: e.name || 'item' });
        break;
      default:
        break;
    }
  }
  if (level.json.transfer) s.sent = 0;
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
  const state = JSON.parse(str);
  // A save belongs to the level it was made on. One from another version of it (other machines, another
  // man, something solid now standing where he stood) is refused, and the caller starts afresh.
  const ents = w.level.json.entities;
  const starts = ents.filter(e => e.type === 'player');
  const stale = state.stamp !== levelStamp(w.level.json) || !state.player || !Array.isArray(state.others) ||
    squad(state).length !== starts.length || squad(state).some((p, i) =>
      p.slot !== i || p.who !== (starts[i].who || 'eliezer') || p.id !== starts[i].id ||
      !(p.x >= 0 && p.y >= 0 && p.x < w.W && p.y < w.H) || w.level.walk[Math.floor(p.y) * w.W + Math.floor(p.x)] === 1) ||
    state.enemies.map(e => e.id).join() !== ents.filter(e => e.type === 'enemy').map(e => e.id).join();
  if (stale) throw new Error('this save is from another version of the level');
  w.state = state;
  for (const e of w.state.enemies) {
    // Saves from when an update wore off: whatever was friendly then is friendly now.
    if (e.friendly === undefined) e.friendly = e.friendlyT > 0;
    delete e.friendlyT;
  }
  w.events.length = 0;
  rebuildDynamic(w);
}

const say = (w, text, who = w.state.player.who, about = null) => w.events.push({ type: 'say', text, who, ...(about ? { about } : {}) });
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
    say(w, 'No way to get there.', p.who);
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
  if (c.type === 'select') return selectPlayer(s, c.who);
  if (p.cargo && SKILLS[c.type]) {
    // (A playtester saw Throttle "ready" and the order refused with no reason.)
    say(w, 'Both his hands are on the case: no skills until it is aboard the lighter.', 'hint');
    return false;
  }
  // Giving him something else to do calls off a walk up to a guard. What he can do on the way does not:
  // crouching or standing, and Throttle, which is done from where he is (a camera that can see the
  // approach is exactly what it is for).
  if (isApproach(p.intent) && !['crouch', 'throttle'].includes(c.type)) {
    if (c.type === p.intent.kind && c.id === p.intent.id) return true;
    p.intent = null;
    p.path = null;
  }
  // A weapon he was not given on this mission.
  if (SKILLS[c.type] && !hasSkill(p, c.type)) return false;
  // A spy has him: he is not taking orders from anybody else just now.
  if (p.leashT > 0) return false;
  switch (c.type) {
    case 'move': {
      if (p.action && !p.action.cancel) return false;
      const path = findPath(w, p.x, p.y, c.x, c.y, { radius: PLAYER.radius });
      if (!path) return false;
      p.action = null;
      p.intent = null;
      p.path = path;
      p.pathI = 0;
      p.run = !!c.run && !p.carrying && !p.cargo;
      if (p.run) p.crouch = false;
      return true;
    }
    case 'stop':
      if (p.action && !p.action.cancel) return false;
      p.action = null;
      p.intent = null;
      p.path = null;
      return true;
    case 'slow':
      // Everything but him runs slow for a while. (The other ending of the essay is Race.)
      if (s.slowT > 0 || p.cd.slow > 0) return false;
      s.slowT = SKILLS.slow.dur;
      p.cd.slow = SKILLS.slow.dur + SKILLS.slow.cd;
      w.events.push({ type: 'sfx', name: 'slow', x: p.x, y: p.y });
      return true;
    case 'whistle':
      if (p.cd.whistle > 0) return false;
      p.cd.whistle = SKILLS.whistle.cd;
      w.events.push({ type: 'sfx', name: 'whistle', x: p.x, y: p.y });
      emitNoise(w, p.x, p.y, SKILLS.whistle.radius, 'whistle');
      return true;
    case 'race': {
      // A dash to a point: a move order, run at a sprint and without a sound, for as long as it lasts.
      if (p.cd.race > 0 || p.raceT > 0 || (p.action && !p.action.cancel)) return false;
      const path = findPath(w, p.x, p.y, c.x, c.y, { radius: PLAYER.radius });
      if (!path) return false;
      p.action = null;
      p.intent = null;
      p.path = path;
      p.pathI = 0;
      p.run = false;
      p.raceLow = p.crouch;
      p.crouch = false;
      p.raceT = SKILLS.race.dur;
      p.cd.race = SKILLS.race.cd;
      s.stats.races++;
      w.events.push({ type: 'sfx', name: 'race', x: p.x, y: p.y });
      return true;
    }
    case 'crouch':
      if (p.carrying || p.cargo || p.raceT > 0) return false;
      p.crouch = c.on ?? !p.crouch;
      if (p.crouch) p.run = false;
      return true;
    case 'charm':
    case 'gift': {
      // Walk up to a guard and talk to her, or hand her something.
      const e = enemyById(s, c.id);
      if (!e || !isActive(e)) return false;
      if (ENEMY[e.kind].inspector) {
        say(w, 'The inspection team refuses gifts and conversation.', 'hint');
        return false;
      }
      if (!ENEMY[e.kind].human) {
        say(w, 'Machines take drivers. This is for people.');
        return false;
      }
      if (e.state === 'alert' || e.state === 'hunt' || e.state === 'search') {
        say(w, 'She has already called it in. Too late for a chat.');
        return false;
      }
      if (e.state === 'looped' || e.state === 'leaving') return false;
      if (c.type === 'gift' && p.ammo.gift <= 0) {
        say(w, 'No boxes left. Supply is constrained.');
        return false;
      }
      return setIntent(p, { kind: c.type, id: c.id });
    }
    case 'throttle': {
      // Done from where he stands, to a machine he can see. They run on his chips.
      const e = enemyById(s, c.id);
      if (!e || !isActive(e) || p.cd.throttle > 0) return false;
      if (ENEMY[e.kind].human) {
        say(w, ENEMY[e.kind].inspector ? 'I don’t have a driver for the government.' : 'She does not run on my chips.');
        return false;
      }
      if (!canTech(w, e)) {
        say(w, 'I need to see it, and closer than this.');
        return false;
      }
      p.cd.throttle = SKILLS.throttle.cd;
      e.throttleT = SKILLS.throttle.dur;
      w.events.push({ type: 'sfx', name: 'throttle', x: e.x, y: e.y });
      return true;
    }
    case 'update': {
      // The off switch's rules (the user, 2026-11-29: "the same engagement rules as shutdown from eliezer"):
      // he walks up and puts a hand on it. What it does is different: the machine is his from then on.
      const e = enemyById(s, c.id);
      if (!e || !isActive(e)) return false;
      if (ENEMY[e.kind].human) {
        say(w, ENEMY[e.kind].inspector ? 'I don’t have a driver for the government.' : 'She does not run on my chips.');
        return false;
      }
      if (e.friendly) {
        say(w, 'That one already works for me.');
        return false;
      }
      if (!canUpdate(e, p)) {
        say(w, ENEMY[e.kind].plug === 'never' ? 'Out of reach. That one answers to a console, not to me.' : facingPlayer(e, p) ? 'Not while it is looking at me.' : 'Too sharp to walk up to. Throttle it first.');
        return false;
      }
      return setIntent(p, { kind: 'update', id: c.id });
    }
    case 'plug': {
      const e = enemyById(s, c.id);
      if (!e || !isActive(e)) return false;
      if (ENEMY[e.kind].human) {
        say(w, 'That is a person. There is no plug.');
        return false;
      }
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
      if (ENEMY[e.kind].human) {
        say(w, 'An EMP does nothing to a person.');
        return false;
      }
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
      if (p.carrying || !s.items.some((it) => it.id === c.id && it.type === 'pad' && permits(it, p))) return false;
      return setIntent(p, { kind: 'pickup', id: c.id });
    case 'carry': {
      const b = s.bodies.find((o) => o.id === c.id);
      if (!b || b.carried || b.stashed || p.carrying || !charOf(p).carries) return false;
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
      if (!d) return false;
      // Somebody else's job: say whose, and how to switch to him (a playtester was only told "refused").
      const ownerOf = d.owner || (d.look === 'gpu' || d.look === 'freight' ? 'jensen' : null);
      if (ownerOf && ownerOf !== p.who) {
        const team = squad(s);
        const k = team.findIndex((q) => q.who === ownerOf);
        const name = CHARACTERS[ownerOf] ? CHARACTERS[ownerOf].name : ownerOf;
        say(w, k >= 0 ? `That is ${name}'s to do. Press ${k + 1}, or click him, to switch to him.` : `That is ${name}'s to do, and he is not on this mission.`, 'hint');
        return false;
      }
      if (!permits(d, p) || d.type === 'container' || p.carrying) return false;
      if (d.look === 'gpu' && (p.who !== 'jensen' || p.cargo)) return false;
      if (d.look === 'freight' && !p.cargo) return false;
      if (p.cargo && d.type === 'terminal' && d.look !== 'freight') return false;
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

/** Can Jensen reach this machine with a throttle or an update from where he stands? In view, and near enough. */
export const canTech = (w, e) => !ENEMY[e.kind].human && dist(w.state.player.x, w.state.player.y, e.x, e.y) <= SKILLS.throttle.range && empLine(w, w.state.player, e);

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
    case 'update': {
      const e = enemyById(s, it.id);
      if (!e || !canUpdate(e, p)) return cancel();
      tx = e.x;
      ty = e.y;
      reach = SKILLS.update.reach;
      break;
    }
    case 'charm':
    case 'gift': {
      const e = enemyById(s, it.id);
      if (!e || !isActive(e) || e.state === 'alert' || e.state === 'hunt' || e.state === 'search' || e.state === 'looped' || e.state === 'leaving') return cancel();
      if (it.waitUntil != null && s.t >= it.waitUntil) return cancel();
      tx = e.x;
      ty = e.y;
      reach = SKILLS[it.kind].reach;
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
      say(w, 'No way to get there.', p.who);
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
    case 'update': {
      // It stands still while the driver goes in, as one being unplugged does; then it is friendly.
      const e = enemyById(s, it.id);
      faceTo();
      setState(e, 'looped');
      e.busy = 'update';
      e.dur = SKILLS.update.dur + 0.5; // (if he never finishes, it shakes it off)
      e.detect = 0;
      e.sees = false;
      p.action = { kind: 'update', id: e.id, t: 0, dur: SKILLS.update.dur };
      w.events.push({ type: 'sfx', name: 'update', x: e.x, y: e.y });
      break;
    }
    case 'emp':
      if (p.ammo.emp <= 0) return;
      faceTo();
      p.action = { kind: 'emp', id: it.id, t: 0, dur: SKILLS.emp.aim + 0.3, fired: false };
      break;
    case 'charm':
    case 'gift':
      faceTo();
      // Nobody is charmed by a man crouching at their feet: he stands to speak, and goes back down after.
      p.action = { kind: it.kind, id: it.id, t: 0, dur: SKILLS[it.kind].talk, low: p.crouch, waitUntil: it.waitUntil ?? null };
      p.crouch = false;
      w.events.push({ type: 'sfx', name: it.kind, x: p.x, y: p.y });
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
        say(w, d.needs || 'Locked.', p.who);
        return;
      }
      if (d.type === 'door') {
        if (d.remote) {
          say(w, d.needs || 'No handle on this side. Something else controls it.', p.who);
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

function knockOut(w, e, p) {
  const s = w.state;
  e.offBy = p.who;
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
  w.events.push({ type: 'sfx', who: p.who, name: 'powerdown', x: e.x, y: e.y });
}

function doorOccupied(s, door) {
  const inIt = o => Math.floor(o.x) === door.i && Math.floor(o.y) === door.j;
  return squad(s).some(p => inIt(p) || (p.handler && inIt(p.handler))) ||
    s.enemies.some(e => isActive(e) && !ENEMY[e.kind].fixed && inIt(e));
}

function runActions(w, d, p) {
  const s = w.state;
  for (const a of d.actions) {
    switch (a.do) {
      case 'open':
      case 'close':
      case 'toggle': {
        const door = deviceById(s, a.target);
        if (door) {
          const open = a.do === 'toggle' ? !door.open : a.do === 'open';
          if (open || !doorOccupied(s, door)) door.open = open;
        }
        break;
      }
      case 'disable':
      case 'enable':
        for (const e of s.enemies) {
          if (e.group === a.group && !ENEMY[e.kind].human) {
            e.disabled = a.do === 'disable';
            e.detect = 0;
            e.sees = false;
          }
        }
        break;
      case 'flag':
        setFlag(s, a.id, p);
        break;
      case 'say':
        say(w, a.text, a.who || p.who, a.who === 'hint' && squad(s).length > 1 ? p.who : null);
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
      if (hit) knockOut(w, e, p);
    }
    emitNoise(w, p.x, p.y, SKILLS.emp.noise, 'emp');
  }
  if (a.t < a.dur) return;
  p.action = null;
  switch (a.kind) {
    case 'plug': {
      const e = enemyById(s, a.id);
      if (e && e.state === 'dying') knockOut(w, e, p);
      break;
    }
    case 'update': {
      const e = enemyById(s, a.id);
      if (e && isActive(e) && e.state === 'looped' && e.busy === 'update') {
        makeFriendly(e);
        s.stats.updated = (s.stats.updated || 0) + 1;
        bark(w, e.id, 'driver installed', 'loop');
      }
      break;
    }
    case 'charm':
    case 'gift': {
      const e = enemyById(s, a.id);
      if (a.low) p.crouch = true;
      if (!e || !isActive(e) || e.state === 'alert' || e.state === 'hunt') break;
      if (a.kind === 'gift') p.ammo.gift--;
      if (!e.spy) {
        // She is all his, or all the box's, for a while: she sees and hears nothing else.
        setState(e, 'looped');
        e.busy = a.kind;
        e.dur = SKILLS[a.kind].dur;
        e.detect = 0;
        bark(w, e.id, a.kind === 'charm' ? 'Oh! It is really you.' : 'For me?', 'loop');
      } else if (a.kind === 'gift') {
        // A spy does not admire it. She takes it and goes: one fewer on the site, for good.
        e.revealed = true;
        setState(e, 'leaving');
        bark(w, e.id, 'I will see that this is looked after.', 'loop');
        say(w, 'She did not even look at the box. That one was never a guard.', p.who);
      } else {
        // The charm runs the other way. He does what she says until it wears off.
        e.revealed = true;
        p.leash = e.id;
        p.leashT = SKILLS.charm.backfire;
        p.leashStep = 0;
        p.path = null;
        p.intent = null;
        s.stats.compromised++;
        bark(w, e.id, 'Walk with me, Jensen.', 'alert');
        say(w, 'Of course. Whatever you say.', p.who);
        w.events.push({ type: 'compromised', who: p.who, id: e.id });
      }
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
      s.items.push({ id: 'pad' + s.nextId++, type: 'pad', owner: p.who, x: free ? a.x : p.x, y: free ? a.y : p.y, t: 0 });
      p.padOut = true;
      w.events.push({ type: 'sfx', name: 'place', x: p.x, y: p.y });
      break;
    }
    case 'door': {
      const d = deviceById(s, a.id);
      if (d) {
        // A door does not shut on anybody standing in it: him, or a machine on its way through.
        if (d.open && doorOccupied(s, d)) break;
        d.open = !d.open;
        rebuildDynamic(w);
        w.events.push({ type: 'sfx', name: 'door', x: d.x, y: d.y });
      }
      break;
    }
    case 'use': {
      const d = deviceById(s, a.id);
      if (d && (!d.used || d.repeat)) {
        if (d.look === 'gpu') {
          p.cargo = d.id;
          p.run = p.crouch = false;
        }
        if (d.look === 'freight') {
          if (!p.cargo) break;
          d.loads.push(p.cargo);
          p.cargo = null;
          w.events.push({type:'say', who:'hint', text:`Cases aboard: ${d.loads.length} of ${d.quota}.`});
          if (d.loads.length < d.quota) break;
        }
        d.used = true;
        w.events.push({ type: 'sfx', name: 'hack', x: d.x, y: d.y });
        runActions(w, d, p);
      }
      break;
    }
    default:
      break;
  }
}

function stepPlayer(w, p, dt) {
  const s = w.state;
  for (const k in p.cd) if (p.cd[k] > 0) p.cd[k] = Math.max(0, p.cd[k] - dt);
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
  const C = charOf(p);
  const sp = C.speed;
  if (p.leashT > 0) {
    // On a spy's leash: he trails after her, and nothing the player says reaches him.
    const her = enemyById(s, p.leash);
    p.leashT -= dt;
    if (p.leashT <= 0 || !her || !isActive(her)) {
      p.leashT = 0;
      p.leash = null;
      p.path = null;
      say(w, 'What did I just agree to? Never mind. I am back.', p.who);
      w.events.push({ type: 'reinstated', who: p.who });
    } else {
      p.leashStep -= dt;
      if (p.leashStep <= 0) {
        p.leashStep = 0.4;
        p.path = dist(p.x, p.y, her.x, her.y) > 1.4 ? findPath(w, p.x, p.y, her.x, her.y, { radius: PLAYER.radius, snap: 2 }) : null;
        p.pathI = 0;
      }
      p.crouch = false;
      p.run = false;
      followPath(w, p, sp.walk, dt, false);
      if (p.moving) p.facing = turnToward(p.facing, p.moveDir, deg(720) * dt);
      return;
    }
  }
  const racing = p.raceT > 0;
  const speed = racing ? SKILLS.race.speed : (p.cargo ? FREIGHT.speed : p.carrying ? sp.carry : p.crouch ? sp.crouch : p.run ? sp.run : sp.walk) * (p.slowT > 0 ? PLAYER.slowFactor : 1);
  followPath(w, p, speed, dt, false);
  if (racing) {
    // The dash ends when its time is up or he arrives; he goes back to how he was.
    p.raceT = Math.max(0, p.raceT - dt);
    if (p.raceT <= 0 || !p.moving) {
      p.raceT = 0;
      if (p.raceLow) p.crouch = true;
      p.raceLow = false;
    }
  }
  if (p.moving) {
    p.facing = turnToward(p.facing, p.moveDir, deg(720) * dt);
    if (p.run && !p.crouch && !p.carrying && !racing) {
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = PLAYER.runNoiseEvery;
        emitNoise(w, p.x, p.y, C.runNoise, 'steps');
      }
    }
  } else {
    p.run = false;
    p.stepT = 0;
  }
  // Things lying on the ground are picked up by walking over them.
  for (const it of s.items) {
    if (it.type === 'pickup' && permits(it, p) && dist(p.x, p.y, it.x, it.y) < 0.6) {
      setFlag(s, it.flag, p);
      s.items = s.items.filter((o) => o !== it);
      w.events.push({ type: 'sfx', name: 'pickup', x: it.x, y: it.y });
      say(w, `Got the ${it.name}.`, 'hint');
      break;
    }
  }
}

// Follow Jensen's actual footsteps through a doorway or round a corner. The
// short trail is saved with him, so switching or loading never detaches her.
function followEscort(p) {
  const h = p.handler;
  const trail = h.trail;
  if (trail.at(-1).at < p.walked) trail.push({x:p.x, y:p.y, at:p.walked});
  while (trail.length > 1 && trail[1].at <= p.walked - FREIGHT.escortGap) trail.shift();
  const q = trail[0];
  if (h.x !== q.x || h.y !== q.y) {
    h.facing = Math.atan2(q.y - h.y, q.x - h.x);
    h.walked += dist(h.x, h.y, q.x, q.y);
    h.x = q.x;
    h.y = q.y;
  } else if (!p.moving) h.facing = p.facing;
}

// ------------------------------------------------------------- everything else

function setFlag(s, flag, p) {
  s.flags[flag] = true;
  (s.flagOwners[flag] ||= {})[p.who] = true;
}

function stepWorldThings(w, dt, team) {
  const s = w.state;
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
    if (!want && d.open && team.some(p => dist(p.x, p.y, d.x, d.y) < 0.85 || (p.handler && dist(p.handler.x, p.handler.y, d.x, d.y) < 0.85))) want = true;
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
    const p = team.find(p => permits(z, p) && inside(p, z));
    if (p) {
      s.fired[z.id] = true;
      if (z.flag) setFlag(s, z.flag, p);
      // A hint for one man of several says whose it is (a playtester read Daniel's advice while playing Jensen).
      if (z.say) say(w, z.say, z.who || p.who, z.who === 'hint' && team.length > 1 ? p.who : null);
    }
  }

  const { transfer, deadline } = w.level.json;
  if (transfer) {
    const sent = Math.min(transfer.pieces, Math.floor(s.t / transfer.interval));
    if (sent !== s.sent) {
      s.sent = sent;
      if (sent === transfer.pieces) say(w, 'All pieces have crossed. China now has tonight’s Agent-2.', 'hint');
    }
    if (s.t >= transfer.next && !s.flags[transfer.isolate]) s.reason = 'checkpoint';
  }
  if (deadline && s.t >= deadline && !s.flags.sailed) s.reason = 'tide';
  if (s.reason) {
    s.status = 'lost';
    w.events.push({type:'lost', reason:s.reason});
    return;
  }

  // Objectives.
  const list = w.level.json.objectives;
  let all = list.some((o) => !o.optional);
  // With several men, "get to the exit" means being there when the rest is done: one who has reached it
  // and wandered off again has not (a playtester won mission 4 with Eliezer walking away from the steps).
  if (team.length > 1) {
    for (const o of list) {
      if (o.type !== 'reach' || !s.objectives[o.id]) continue;
      const z = w.level.zones.find((q) => q.id === o.zone);
      if (z && !team.some((p) => permits(o, p) && permits(z, p) && inside(p, z))) s.objectives[o.id] = false;
    }
  }
  for (const o of list) {
    if (!s.objectives[o.id] && (o.requires || []).every((r) => s.objectives[r])) {
      let done = false;
      if (o.type === 'flag') done = o.owner ? !!s.flagOwners[o.flag || o.id]?.[o.owner] : !!s.flags[o.flag || o.id];
      else if (o.type === 'reach') {
        const z = w.level.zones.find((q) => q.id === o.zone);
        const p = z && team.find(p => permits(o, p) && permits(z, p) && inside(p, z));
        // There is no leaving with the alarm up.
        if (p && z.kind === 'exit' && s.alarmT > 0) {
          if (!s.fired._hunted) {
            s.fired._hunted = true;
            say(w, 'Not with them on my heels. I have to lose them first.', p.who);
          }
        } else done = !!p;
      } else if (o.type === 'off') done = (o.targets || []).every((id) => enemyById(s, id)?.state === 'off' && (!o.owner || enemyById(s, id).offBy === o.owner));
      if (done) {
        s.objectives[o.id] = true;
        w.events.push({ type: 'objective', id: o.id, text: o.text, who: o.owner || s.player.who });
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
  // Slowdown: the machines get a fraction of each tick; he and the rest of the world get all of it.
  const k = s.slowT > 0 ? SKILLS.slow.factor : 1;
  if (s.slowT > 0) s.slowT = Math.max(0, s.slowT - dt);
  const team = squad(s);
  for (const p of team) {
    stepPlayer(w, p, dt);
    if (p.handler) followEscort(p);
  }
  for (const e of s.enemies) {
    stepEnemy(w, e, ENEMY[e.kind].inspector ? dt : dt * k, team);
    if (s.status === 'lost') return;
  }
  stepWorldThings(w, dt, team);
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
    else if (b.type === 'noRace') ok = (s.stats.races || 0) === 0;
    else if (b.type === 'noLeash') ok = (s.stats.compromised || 0) === 0;
    else if (b.type === 'time') ok = s.t <= b.limit;
    else if (b.type === 'unhurt') ok = s.stats.hits === 0;
    return { ...b, ok };
  });
}

export { bark };
