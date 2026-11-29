// How the machines behave: what they notice and what they do about it.
//
// States: patrol, distracted (turns to look), investigate (walks over to look),
// alert (sees the player: shoots), hunt (runs to where the player was reported),
// search, return, looped (taken up with something: reading the datapad, a
// guard being talked to or admiring a gift: `busy` says
// which), dying (being unplugged), leaving (a spy walking off with a GPU), off.
//
// A guard (`human` in ENEMY) is a person. She sees and raises the alarm like a
// machine but carries no weapon: once sure, she follows and keeps calling it in.
// A guard marked `spy` gives herself away only by what she does: every so often
// she stops to photograph what she is guarding.

import { squad } from './squad.js';
import { ENEMY, AI, SKILLS, PLAYER } from '../defs/units.js';
import { seeLevel } from './vision.js';
import { findPath, pathLength } from './path.js';
import { followPath, moveTo } from './move.js';
import { turnToward, deg, dist, rand, clamp, lerp, TAU, angNorm, angDiff } from './util.js';

const CALM = new Set(['patrol', 'distracted', 'return']);
export const isCalm = (e) => CALM.has(e.state);
export const isActive = (e) => e.state !== 'off' && e.state !== 'dying';
/** Its pace just now: a throttled machine moves at a fraction of its speed. */
const pace = (e, v) => v * (e.throttleT > 0 ? SKILLS.throttle.speed : 1);
export const isApproach = (it) => it && (it.kind === 'charm' || it.kind === 'gift');
export const approaching = (p, e) => {
  const it = p.action || p.intent;
  return !!(isApproach(it) && it.id === e.id);
};
/** Does a sound or a radio call reach it? Not one with its power cut, taken up with something, leaving, or his. */
const listens = (e) => isActive(e) && !e.disabled && e.state !== 'looped' && e.state !== 'leaving' && !e.friendly;
/** It has seen the player and is looking that way: there is no walking up to it. */
export const facingPlayer = (e, p) => e.state === 'alert' && Math.abs(angDiff(e.look, Math.atan2(p.y - e.y, p.x - e.x))) < deg(100);
export const canPlug = (e, p) => {
  const rule = ENEMY[e.kind].plug;
  if (!isActive(e) || rule === 'never') return false;
  if (rule === 'stunned' && e.state !== 'looped') return false;
  return !(p && facingPlayer(e, p));
};

export function setState(e, state) {
  e.state = state;
  e.stateT = 0;
  e.path = null;
  e.moving = false;
  e.arrived = false;
  e.aimT = 0;
  e.waitT = 0;
}

export function bark(w, id, text, kind = '') {
  w.events.push({ type: 'bark', id, text, kind });
}

/**
 * Can he push this machine a driver update? The rules of the off switch: he walks up and puts a hand on it,
 * not from the front of one that has seen him, never a camera (out of reach) or a person. An Overseer, which
 * the off switch takes only while a datapad has it, takes an update only while it is throttled (or reading).
 */
export const canUpdate = (e, p) => {
  const rule = ENEMY[e.kind].plug;
  if (!isActive(e) || rule === 'never' || e.friendly) return false;
  if (rule === 'stunned' && e.state !== 'looped' && !(e.throttleT > 0)) return false;
  return !(p && facingPlayer(e, p));
};

/**
 * Updated: friendly for good. It goes on with its rounds (a patrol keeps its place in its route, including
 * any wait at a waypoint) and from now on reacts to nothing any player's character does.
 */
export function makeFriendly(e) {
  if (e.state !== 'patrol' && e.state !== 'return') setState(e, 'patrol');
  e.friendly = true;
  e.busy = '';
  e.detect = 0;
  e.sees = e.wasSeeing = e.vigilant = false;
  e.aimT = e.fireCd = e.alarmCd = e.heard = 0;
  e.lastT = e.heardT = -99;
  e.reason = '';
  e.ref = null;
}

function investigate(w, e, x, y, reason, ref = null) {
  // It says "?" when something first catches its attention, not every time what it is looking at moves.
  const fresh = e.state !== 'investigate';
  setState(e, 'investigate');
  e.tx = x;
  e.ty = y;
  e.reason = reason;
  e.ref = ref;
  if (fresh) bark(w, e.id, '?', 'curious');
}

function distract(w, e, x, y, dur) {
  const fresh = e.state !== 'distracted';
  setState(e, 'distracted');
  e.tx = x;
  e.ty = y;
  e.dur = dur;
  if (fresh) bark(w, e.id, '?', 'curious');
}

/** A sound at a point. Machines within the radius react according to its kind. */
export function emitNoise(w, x, y, radius, kind, ref = null) {
  const s = w.state;
  s.noises.push({ x, y, r: radius, kind, t: 0 });
  w.events.push({ type: 'noise', x, y, r: radius, kind });
  for (const e of s.enemies) {
    const K = ENEMY[e.kind];
    if (!listens(e) || K.fixed) continue;
    if (dist(e.x, e.y, x, y) > radius) continue;
    if (kind === 'emp') {
      e.vigilant = true;
      if (e.state !== 'alert') {
        setState(e, 'hunt');
        e.tx = x;
        e.ty = y;
        bark(w, e.id, '!', 'alert');
      }
    } else if (kind === 'clip') {
      const curious = e.state === 'investigate' && (e.reason === 'clip' || e.reason === 'noise');
      if (!isCalm(e) && !curious) continue;
      if (K.lure === 'follow') investigate(w, e, x, y, 'clip', ref);
      else if (K.lure === 'look') distract(w, e, x, y, 3.5);
    } else if (kind === 'clank') {
      if (isCalm(e)) investigate(w, e, x, y, 'noise');
    } else if (kind === 'whistle') {
      // A whistle is louder than a paperclip and means more: even an Enforcer comes. An Overseer only looks.
      // Only a calm machine: one already on its way to look at something does not turn for it.
      if (!isCalm(e)) continue;
      if (K.lure === 'ignore') distract(w, e, x, y, 3.5);
      else investigate(w, e, x, y, 'noise');
    } else if (kind === 'steps') {
      if (!isCalm(e)) continue;
      e.heard = s.t - e.heardT < 4 ? e.heard + 1 : 1;
      e.heardT = s.t;
      if (e.heard >= 3 && K.lure !== 'ignore') investigate(w, e, x, y, 'noise');
      else if (e.state !== 'distracted') distract(w, e, x, y, 2.2);
      else {
        e.tx = x;
        e.ty = y;
      }
    }
  }
}

/** Tell every machine in radio range of `src` where the intruder is. */
export function raiseAlarm(w, x, y, src) {
  const s = w.state;
  // One incident is one alarm, however many machines join in before it dies down.
  if (!s.incident) {
    s.incident = true;
    s.stats.alarms++;
    w.events.push({ type: 'alarm', x, y });
  }
  s.alarmT = AI.alarmHold;
  // Bodies lying where the trouble is are part of it, not a second discovery later.
  for (const b of s.bodies) if (!b.found && (dist(b.x, b.y, x, y) < 7 || dist(b.x, b.y, src.x, src.y) < 7)) b.known = true;
  for (const o of s.enemies) {
    if (o === src || !listens(o) || o.state === 'alert') continue;
    if (ENEMY[o.kind].fixed) continue;
    if (dist(o.x, o.y, src.x, src.y) > AI.commRadius) continue;
    o.vigilant = true;
    if (o.state !== 'hunt') {
      setState(o, 'hunt');
      bark(w, o.id, '!', 'alert');
    } else o.path = null;
    o.tx = x;
    o.ty = y;
  }
}

function spot(w, e, p) {
  const s = w.state;
  // One that was already hunting has its weapon up.
  const hot = e.state === 'hunt' || e.state === 'search';
  setState(e, 'alert');
  if (hot) e.aimT = ENEMY[e.kind].aim * 0.5;
  s.flags._spotted = true;
  e.vigilant = true;
  e.alarmCd = 1.5;
  s.stats.spotted++;
  bark(w, e.id, '!', 'alert');
  w.events.push({ type: 'spotted', who: p.who, id: e.id });
  raiseAlarm(w, p.x, p.y, e);
}

function fire(w, e, p) {
  const s = w.state;
  const K = ENEMY[e.kind];
  e.fireCd = K.fireCd;
  w.events.push({ type: 'shot', x0: e.x, y0: e.y, x1: p.x, y1: p.y, from: e.id, who: p.who });
  p.hp -= 1;
  p.hurtT = 0.5;
  p.slowT = PLAYER.slowAfterHit;
  s.stats.hits++;
  if (p.hp <= 0) {
    p.hp = 0;
    s.status = 'lost';
    s.reason = 'shot';
    s.casualty = p.who;
    w.events.push({ type: 'lost', reason: 'shot' });
  }
}

function trip(w, e, pad) {
  const s = w.state;
  s.items = s.items.filter((it) => it !== pad);
  const owner = squad(s).find(p => p.who === pad.owner) || s.player;
  owner.padOut = false;
  owner.cd.pad = SKILLS.pad.cd;
  setState(e, 'looped');
  e.dur = SKILLS.pad.stun;
  e.detect = 0;
  e.sees = false;
  bark(w, e.id, 'reading…', 'loop');
  w.events.push({ type: 'sfx', name: 'loop', x: e.x, y: e.y });
}

function nextWaypoint(e) {
  const n = e.route.length;
  if (n < 2) return;
  if (e.loop === 'pingpong') {
    if (e.routeI + e.routeDir < 0 || e.routeI + e.routeDir >= n) e.routeDir = -e.routeDir;
    e.routeI += e.routeDir;
  } else e.routeI = (e.routeI + 1) % n;
}

function face(e, a, dt, rate = AI.turnRate) {
  e.facing = turnToward(e.facing, a, deg(rate) * dt);
}

function patrol(w, e, K, dt) {
  const route = e.route;
  if (!route || route.length === 0) {
    if (dist(e.x, e.y, e.homeX, e.homeY) > 0.3) {
      setState(e, 'return');
      return;
    }
    e.moving = false;
    face(e, e.homeF, dt);
    return;
  }
  const wp = route[e.routeI];
  if (e.waitT > 0) {
    e.moving = false;
    e.waitT -= dt;
    if (wp.look != null) face(e, deg(wp.look), dt);
    if (e.waitT <= 0) nextWaypoint(e);
    return;
  }
  const r = moveTo(w, e, wp.x, wp.y, pace(e, K.speed.patrol), dt);
  if (r === 'moving') face(e, e.moveDir, dt);
  else if (r === 'arrived') {
    if (wp.wait > 0 || route.length < 2) e.waitT = wp.wait > 0 ? wp.wait : 2;
    else nextWaypoint(e);
  } else e.waitT = 1.5;
}

function search(w, e, K, dt) {
  const s = w.state;
  if (e.stateT >= AI.searchTime) {
    setState(e, 'return');
    bark(w, e.id, '…', '');
    return;
  }
  if (e.path) {
    const r = followPath(w, e, pace(e, K.speed.investigate), dt, true);
    if (r === 1) face(e, e.moveDir, dt);
    else e.waitT = 1.3;
    return;
  }
  e.moving = false;
  e.waitT -= dt;
  if (e.waitT > 0) return;
  for (let n = 0; n < 6; n++) {
    const a = rand(s) * TAU;
    const r = 1.5 + rand(s) * 3.5;
    const path = findPath(w, e.x, e.y, e.cx + Math.cos(a) * r, e.cy + Math.sin(a) * r, { robot: true, radius: 0.3, snap: 0 });
    if (path && pathLength(e.x, e.y, path) < 9) {
      e.path = path;
      e.pathI = 0;
      return;
    }
  }
  e.waitT = 0.8;
}

function stepCamera(w, e, dt, sees, p) {
  const s = w.state;
  if (e.state === 'alert') {
    if (sees) {
      face(e, Math.atan2(p.y - e.y, p.x - e.x), dt, 140);
      e.lookOff = 0;
      e.look = e.facing;
      s.alarmT = AI.alarmHold;
      e.alarmCd -= dt;
      if (e.alarmCd <= 0) {
        raiseAlarm(w, p.x, p.y, e);
        e.alarmCd = 2;
      }
    } else if (s.t - e.lastT > 3) {
      setState(e, 'patrol');
      e.detect = 0;
    }
    return;
  }
  if (sees && e.detect > 0.12) {
    // Something in frame: it stops panning and holds on it.
    return;
  }
  face(e, e.homeF, dt, 70);
  e.sweepPhase += (dt * TAU) / 9;
  e.lookOff = deg(e.sweep) * Math.sin(e.sweepPhase);
  e.look = angNorm(e.facing + e.lookOff);
}

export function stepEnemy(w, e, dt, team = squad(w.state)) {
  const s = w.state;
  const K = ENEMY[e.kind];
  if (e.state === 'off' || e.state === 'dying') return;
  e.stateT += dt;
  if (e.fireCd > 0) e.fireCd -= dt;
  if (e.throttleT > 0) e.throttleT = Math.max(0, e.throttleT - dt);
  if (e.state === 'looped') {
    e.detect = 0;
    e.sees = false;
    e.moving = false;
    // Somebody being talked to looks at whoever is talking.
    const talker = team.find(p => p.who === 'jensen');
    if (e.busy === 'charm' && talker) face(e, Math.atan2(talker.y - e.y, talker.x - e.x), dt);
    if (e.stateT >= e.dur) {
      e.busy = '';
      setState(e, K.fixed ? 'patrol' : 'return');
      bark(w, e.id, '…', '');
    }
    return;
  }
  if (e.state === 'leaving') {
    // A spy with a GPU under her arm: off shift, and not coming back.
    e.detect = 0;
    e.sees = false;
    // She walks off the site (the level says where) and is gone when she gets there. Never longer than half a minute.
    const r = e.stateT < 1 ? 'moving' : moveTo(w, e, e.leaveX, e.leaveY, K.speed.investigate, dt);
    if (r === 'moving') face(e, e.moveDir, dt);
    if (r !== 'moving' || e.stateT > 30) {
      e.state = 'off';
      e.gone = true;
      e.moving = false;
      w.events.push({ type: 'sfx', name: 'gone', x: e.x, y: e.y });
    }
    return;
  }
  if (e.disabled) {
    e.detect = 0;
    e.sees = false;
    return;
  }

  // --- Does it see the player?
  // Hold the current visible target, otherwise notice the nearest visible
  // member. A change of target starts a fresh identification and aim.
  let p = null;
  let nearest = Infinity;
  for (const member of team) {
    if (member.hp <= 0 || member.leash === e.id) continue;
    // The handler vouches for an upright, unladen guest, even at the checkpoint.
    const recognised = e.state === 'alert' && e.target === member.who;
    if (K.inspector && !recognised && member.handler && !member.crouch && !member.run && !member.cargo) continue;
    const lvl = seeLevel(w, e, member.x, member.y);
    if (!lvl || (member.crouch && (lvl === 1 || w.level.hide[Math.floor(member.y) * w.W + Math.floor(member.x)]))) continue;
    const distance = dist(e.x, e.y, member.x, member.y);
    if (distance < nearest || member.who === e.target) {
      p = member;
      nearest = distance;
      if (member.who === e.target) break;
    }
  }
  const sees = !!p;
  p ||= team.find(member => member.who === e.target) || team.find(member => approaching(member, e)) || team[0];
  if (sees && e.target && e.target !== p.who) {
    e.detect = e.aimT = 0;
    e.wasSeeing = false;
    if (e.state === 'alert') setState(e, 'hunt');
  }
  if (sees) e.target = p.who;
  const d = dist(e.x, e.y, p.x, p.y);
  e.sees = sees;
  const approach = p.action || p.intent;
  if (K.human && approaching(p, e) && (sees || approach.waitUntil != null)
      && e.state !== 'alert' && e.state !== 'hunt' && e.state !== 'search') {
    // Having seen him coming, she holds her place even if his path bends behind cover.
    approach.waitUntil ??= s.t + SKILLS.charm.approachWait;
    if (e.state !== 'patrol') setState(e, 'patrol');
    e.detect = 0;
    e.wasSeeing = false;
    e.moving = false;
    face(e, Math.atan2(p.y - e.y, p.x - e.x), dt);
    e.lookOff = 0;
    e.look = e.facing;
    return;
  }
  if (sees) {
    e.lastX = p.x;
    e.lastY = p.y;
    e.lastT = s.t;
    if (e.state === 'alert') e.detect = 1;
    else {
      let T = K.detect * lerp(0.35, 1, clamp(d / K.range, 0, 1));
      if (e.vigilant) T *= 0.6;
      if (e.state === 'hunt' || e.state === 'search') T *= 0.4;
      e.detect += dt / T;
      if (e.detect >= 1) {
        e.detect = 1;
        spot(w, e, p);
      }
    }
  } else if (e.state !== 'alert' && e.detect > 0) {
    // Lost sight part-way through noticing: more than a glimpse is worth a look.
    const curious = e.state === 'investigate' && e.reason !== 'body' && e.reason !== 'pad';
    if (e.wasSeeing && e.detect >= 0.4 && (isCalm(e) || curious) && !K.fixed) investigate(w, e, e.lastX, e.lastY, 'glimpse');
    e.detect = Math.max(0, e.detect - dt * 0.6);
  }
  e.wasSeeing = sees;

  // --- Bodies and the datapad.
  if (e.state !== 'alert' && e.state !== 'hunt') {
    for (const b of s.bodies) {
      if (b.found || b.known || b.carried || b.stashed) continue;
      if (w.level.hide[Math.floor(b.y) * w.W + Math.floor(b.x)]) continue;
      if (seeLevel(w, e, b.x, b.y) !== 2) continue;
      if (K.fixed) {
        b.found = true;
        s.stats.bodiesFound++;
        bark(w, e.id, '!', 'alert');
        raiseAlarm(w, b.x, b.y, e);
      } else if (!(e.state === 'investigate' && e.reason === 'body')) investigate(w, e, b.x, b.y, 'body', b.id);
      break;
    }
    if (isCalm(e) && K.lure !== 'ignore' && !K.fixed) {
      for (const it of s.items) {
        if (it.type === 'pad' && seeLevel(w, e, it.x, it.y) === 2) {
          investigate(w, e, it.x, it.y, 'pad', it.id);
          break;
        }
        // A paperclip it did not hear land is still a paperclip: one that
        // collects them goes to any it sees lying about. (Once it has stood
        // over one and failed to reach it, it leaves that one alone.)
        if (it.type === 'clip' && K.lure === 'follow' && !it.dull && seeLevel(w, e, it.x, it.y) === 2) {
          investigate(w, e, it.x, it.y, 'clip', it.id);
          break;
        }
      }
    }
  }

  if (K.fixed) {
    stepCamera(w, e, dt, sees, p);
    return;
  }

  for (const it of s.items) {
    if (!e.friendly && it.type === 'pad' && dist(e.x, e.y, it.x, it.y) < SKILLS.pad.trigger) {
      trip(w, e, it);
      return;
    }
  }

  // Something has caught its eye: it stops and stares until it is sure, or the
  // thing is gone. (Walking on and happening to look away would let a figure
  // in plain view go unnoticed.)
  const staring = sees && e.detect > 0.12 && e.state !== 'alert';
  // A spy's tell: now and then, on her rounds, she stops and takes a picture of the place.
  if (e.spy && e.state === 'patrol' && !staring) {
    e.snapT -= dt;
    if (e.snapT <= 0) {
      e.snapT = 9 + rand(s) * 7;
      e.snapHold = 1.3;
      w.events.push({ type: 'snap', id: e.id, x: e.x, y: e.y });
    }
  }
  if (e.snapHold > 0 && e.state === 'patrol' && !staring) {
    e.snapHold -= dt;
    e.moving = false;
    return;
  }
  if (staring) {
    face(e, Math.atan2(p.y - e.y, p.x - e.x), dt, 220);
    e.moving = false;
  } else switch (e.state) {
    case 'patrol':
      patrol(w, e, K, dt);
      break;
    case 'distracted':
      e.moving = false;
      face(e, Math.atan2(e.ty - e.y, e.tx - e.x), dt);
      if (e.stateT >= e.dur) setState(e, 'patrol');
      break;
    case 'investigate':
      if (!e.arrived) {
        const r = moveTo(w, e, e.tx, e.ty, pace(e, K.speed.investigate), dt);
        if (r === 'moving') face(e, e.moveDir, dt);
        const close = dist(e.x, e.y, e.tx, e.ty) < (e.reason === 'body' ? 1.3 : 0.45);
        if (r !== 'moving' || close) {
          e.arrived = true;
          e.stateT = 0;
          e.path = null;
          e.moving = false;
          if (e.reason === 'body') {
            const b = s.bodies.find((o) => o.id === e.ref);
            e.vigilant = true;
            if (b && !b.found && !b.carried && !b.stashed) {
              b.found = true;
              s.stats.bodiesFound++;
              bark(w, e.id, '!', 'alert');
              raiseAlarm(w, b.x, b.y, e);
            }
          }
        }
      } else {
        if (e.reason === 'noise' || e.reason === 'glimpse') e.facing = angNorm(e.facing + deg(360 / AI.lookTime) * dt);
        else face(e, Math.atan2(e.ty - e.y, e.tx - e.x), dt);
        if (e.stateT >= AI.lookTime) {
          if (e.reason === 'clip') {
            // Only if it actually got to it.
            const clip = s.items.find((it) => it.id === e.ref);
            if (clip && dist(e.x, e.y, clip.x, clip.y) < 1.3) {
              s.items = s.items.filter((it) => it !== clip);
              bark(w, e.id, '+1 paperclip', 'loop');
            } else if (clip) clip.dull = true;
          }
          if (e.reason === 'body') {
            setState(e, 'search');
            e.cx = e.x;
            e.cy = e.y;
          } else setState(e, 'return');
        }
      }
      break;
    case 'alert':
      s.alarmT = AI.alarmHold;
      if (sees) {
        face(e, Math.atan2(p.y - e.y, p.x - e.x), dt, 540);
        e.alarmCd -= dt;
        if (e.alarmCd <= 0) {
          raiseAlarm(w, p.x, p.y, e);
          e.alarmCd = 1.5;
        }
        if (K.human) {
          // No weapon: she comes up to him and stays on him, and the alarm stays up with her.
          if (K.inspector && p.who === 'jensen' && d <= K.arrestReach) {
            s.status = 'lost';
            s.reason = 'arrest';
            s.casualty = p.who;
            w.events.push({type:'lost', reason:'arrest', who:p.who});
          } else if (d > (K.inspector && p.who === 'jensen' ? K.arrestReach : 1.6)) moveTo(w, e, p.x, p.y, pace(e, K.speed.chase), dt);
          else {
            e.path = null;
            e.moving = false;
          }
        } else if (d > K.weaponRange) {
          moveTo(w, e, p.x, p.y, pace(e, K.speed.chase), dt);
          e.aimT = 0;
        } else {
          e.path = null;
          e.moving = false;
          e.aimT += dt;
          if (e.aimT >= K.aim && e.fireCd <= 0) fire(w, e, p);
        }
      } else {
        e.aimT = 0;
        e.moving = false;
        if (s.t - e.lastT > AI.loseSightAfter) {
          setState(e, 'hunt');
          e.tx = e.lastX;
          e.ty = e.lastY;
        }
      }
      break;
    case 'hunt': {
      if (s.alarmT < 1) s.alarmT = 1; // the alarm is up for as long as anything is hunting
      const r = moveTo(w, e, e.tx, e.ty, pace(e, K.speed.chase), dt);
      if (r === 'moving') face(e, e.moveDir, dt, 420);
      if (r !== 'moving' || dist(e.x, e.y, e.tx, e.ty) < 0.6) {
        setState(e, 'search');
        e.cx = e.x;
        e.cy = e.y;
        e.waitT = 1;
      }
      break;
    }
    case 'search':
      if (s.alarmT < 1) s.alarmT = 1;
      search(w, e, K, dt);
      break;
    case 'return': {
      const t = e.route && e.route.length ? e.route[e.routeI] : { x: e.homeX, y: e.homeY };
      const r = moveTo(w, e, t.x, t.y, pace(e, K.speed.patrol * 1.15), dt);
      if (r === 'moving') face(e, e.moveDir, dt);
      else setState(e, 'patrol');
      break;
    }
  }

  // --- Where it is looking: the body's facing plus a sweep of the head.
  let amp;
  let period;
  const scanning = e.state === 'investigate' && e.arrived && (e.reason === 'noise' || e.reason === 'glimpse');
  if (e.state === 'alert' || e.state === 'distracted' || staring || scanning) {
    amp = 0;
    period = 2;
  } else if (e.moving) {
    amp = 8;
    period = 2.2;
  } else if (e.state === 'search' || e.state === 'investigate') {
    amp = 55;
    period = 2.6;
  } else {
    amp = e.sweep;
    period = 5;
  }
  e.sweepPhase += (dt * TAU) / period;
  const want = deg(amp) * Math.sin(e.sweepPhase);
  e.lookOff += (want - e.lookOff) * Math.min(1, dt * 8);
  e.look = angNorm(e.facing + e.lookOff);
}
