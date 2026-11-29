// Playing the game from a script. A script is a generator function taking a
// driver `g`; every bare `yield` lets one tick of the simulation pass. The same
// script runs headless in Node (tests, tools/sim.mjs) and in the browser
// (?script=...), which is how a level is proved winnable and how a screenshot
// of the middle of a mission is taken.

import { command, step, TICK } from './world.js';
import { seeLevel } from './vision.js';
import { isActive } from './ai.js';
import { dist } from './util.js';

export function makeDriver(w) {
  const fail = (msg) => {
    throw new Error(`${msg} (t=${w.state.t.toFixed(1)}, player at ${w.state.player.x.toFixed(1)},${w.state.player.y.toFixed(1)})`);
  };
  const g = {
    w,
    get s() {
      return w.state;
    },
    get p() {
      return w.state.player;
    },
    enemy: (id) => w.state.enemies.find((e) => e.id === id) || fail(`no enemy ${id}`),
    device: (id) => w.state.devices.find((d) => d.id === id) || fail(`no device ${id}`),
    bodyOf: (id) => w.state.bodies.find((b) => b.src === id),
    cmd: (c) => command(w, c),
    /** Could machine `id` see a figure at this point right now? */
    sees(id, x, y, crouched = false) {
      const e = g.enemy(id);
      if (!isActive(e) || e.state === 'looped' || e.disabled) return false;
      const lvl = seeLevel(w, e, x, y);
      return lvl === 2 || (lvl === 1 && !crouched);
    },
    /** Does any machine see this point? */
    watched(x, y, crouched = false) {
      return w.state.enemies.some((e) => g.sees(e.id, x, y, crouched));
    },
    *wait(t) {
      const end = w.state.t + t;
      while (w.state.t < end) yield;
    },
    *until(fn, timeout = 40, what = 'a condition') {
      const end = w.state.t + timeout;
      while (!fn()) {
        if (w.state.t >= end) fail(`timed out waiting for ${what}`);
        yield;
      }
    },
    *idle(timeout = 90) {
      yield;
      yield* g.until(() => !g.p.path && !g.p.action && !g.p.intent, timeout, 'the player to finish');
    },
    /** Walk to a point. mode: 'walk' (default), 'run' or 'crouch'. */
    *go(x, y, mode = 'walk') {
      if (!g.p.carrying) g.cmd({ type: 'crouch', on: mode === 'crouch' });
      if (!g.cmd({ type: 'move', x, y, run: mode === 'run' })) fail(`cannot move to ${x},${y}`);
      yield* g.idle();
      if (dist(g.p.x, g.p.y, x, y) > 0.75) fail(`did not arrive at ${x},${y}`);
    },
    *plug(id) {
      if (!g.cmd({ type: 'plug', id })) fail(`cannot plug ${id}`);
      yield* g.until(() => g.enemy(id).state === 'off' || (!g.p.intent && !g.p.action), 40, `${id} to be unplugged`);
      if (g.enemy(id).state !== 'off') fail(`failed to unplug ${id}`);
      yield* g.idle();
    },
    *emp(id) {
      if (!g.cmd({ type: 'emp', id })) fail(`cannot fire at ${id}`);
      yield* g.idle();
      if (g.enemy(id).state !== 'off') fail(`EMP did not stop ${id}`);
    },
    *carry(id) {
      const b = g.bodyOf(id) || fail(`no body of ${id}`);
      if (!g.cmd({ type: 'carry', id: b.id })) fail(`cannot carry ${id}`);
      yield* g.idle();
      if (!g.p.carrying) fail(`did not pick up ${id}`);
    },
    *drop() {
      if (!g.cmd({ type: 'drop' })) fail('nothing to drop');
      yield* g.idle();
    },
    *stash(deviceId) {
      if (!g.cmd({ type: 'stash', id: deviceId })) fail(`cannot stash in ${deviceId}`);
      yield* g.idle();
      if (g.p.carrying) fail(`body not stashed in ${deviceId}`);
    },
    *use(deviceId) {
      const d = g.device(deviceId);
      const before = d.type === 'door' ? d.open : d.used;
      if (!g.cmd({ type: 'use', id: deviceId })) fail(`cannot use ${deviceId}`);
      yield* g.idle();
      if ((d.type === 'door' ? g.device(deviceId).open : g.device(deviceId).used) === before) fail(`${deviceId} was not operated`);
    },
    *clip(x, y) {
      yield* g.until(() => g.p.cd.clip <= 0, 10, 'the paperclip cooldown');
      if (!g.cmd({ type: 'clip', x, y })) fail('cannot throw a paperclip');
      yield* g.idle();
    },
    *pad(x, y) {
      yield* g.until(() => g.p.cd.pad <= 0 && !g.p.padOut, 30, 'the datapad');
      if (!g.cmd({ type: 'pad', x, y })) fail('cannot place the datapad');
      yield* g.idle();
    },
  };
  return g;
}

/**
 * Run a script to its end, or until the mission ends or maxTime passes.
 * Returns { status, t, error, log } where log holds every event with its time.
 */
export function runScript(w, script, opts = {}) {
  const g = makeDriver(w);
  const it = script(g);
  const log = [];
  const maxTicks = Math.round((opts.maxTime ?? 900) / TICK);
  let error = null;
  let finished = false;
  for (let n = 0; n < maxTicks; n++) {
    if (!finished) {
      try {
        finished = it.next().done;
      } catch (err) {
        error = err.message;
        break;
      }
    }
    if (finished && !opts.runOn) break;
    step(w);
    for (const ev of w.events) log.push({ t: +w.state.t.toFixed(2), ...ev });
    w.events.length = 0;
    if (opts.onTick) opts.onTick(w);
    if (w.state.status !== 'playing') break;
  }
  return { status: w.state.status, t: w.state.t, error, log, finished };
}
