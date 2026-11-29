// Playing the game from a script. A script is a generator function taking a
// driver `g`; every bare `yield` lets one tick of the simulation pass. The same
// script runs headless in Node (tests, tools/sim.mjs) and in the browser
// (?script=...), which is how a level is proved winnable and how a screenshot
// of the middle of a mission is taken.

import { command, step, TICK } from './world.js';
import { forecast } from './forecast.js';
import { SKILLS, charOf } from '../defs/units.js';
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
    select(who) {
      if (!command(w, { type: 'select', who })) fail(`no playable ${who}`);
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
      const result = () => d.type === 'door' ? d.open : d.look === 'freight' ? d.loads.length : d.used;
      const before = result();
      if (!g.cmd({ type: 'use', id: deviceId })) fail(`cannot use ${deviceId}`);
      yield* g.idle();
      if (result() === before) fail(`${deviceId} was not operated`);
    },
    /** Jensen: talk to a guard, or hand her a box (he walks up to her first); throttle or update a machine in view. */
    *charm(id) {
      if (!g.cmd({ type: 'charm', id })) fail(`cannot charm ${id}`);
      yield* g.until(() => !g.p.intent && !g.p.action, 40, `the chat with ${id}`);
      if (g.enemy(id).busy !== 'charm' && !(g.p.leashT > 0)) fail(`${id} was not charmed`);
    },
    *gift(id) {
      if (!g.cmd({ type: 'gift', id })) fail(`cannot give ${id} a box`);
      yield* g.until(() => !g.p.intent && !g.p.action, 40, `handing ${id} the box`);
      const e = g.enemy(id);
      if (e.busy !== 'gift' && e.state !== 'leaving' && e.state !== 'off') fail(`${id} did not take the box`);
    },
    *throttle(id) {
      yield* g.until(() => g.p.cd.throttle <= 0, 40, 'the throttle to be ready');
      if (!g.cmd({ type: 'throttle', id })) fail(`cannot throttle ${id}`);
    },
    /** He walks up to it, as for the off switch, and it is friendly from then on. */
    *update(id) {
      if (!g.cmd({ type: 'update', id })) fail(`cannot update ${id}`);
      yield* g.until(() => !g.p.intent && !g.p.action, 40, `the update of ${id}`);
      if (!g.enemy(id).friendly) fail(`${id} did not take the update`);
    },
    /** Daniel: slow the machines; dash to a point; whistle where he stands. */
    *slow() {
      yield* g.until(() => g.p.cd.slow <= 0, 60, 'Slowdown to be ready');
      if (!g.cmd({ type: 'slow' })) fail('cannot slow things down');
    },
    *race(x, y) {
      yield* g.until(() => g.p.cd.race <= 0, 30, 'Race to be ready');
      if (!g.cmd({ type: 'race', x, y })) fail(`cannot race to ${x},${y}`);
      yield* g.until(() => !g.p.path, 20, `the dash to ${x},${y}`);
    },
    *whistle() {
      yield* g.until(() => g.p.cd.whistle <= 0, 30, 'the whistle');
      if (!g.cmd({ type: 'whistle' })) fail('cannot whistle');
    },
    /**
     * Daniel's way of moving: go there by the first of `modes` ('crouch', 'walk',
     * 'run', 'race', comma-separated) that the forecast says is unseen, waiting
     * for one if need be. The forecast looks as far ahead as the leg takes plus
     * `spare` seconds (give it more when he must stand there afterwards, at a
     * breaker say). Waiting is itself watched: if staying put is about to get
     * him seen, the script fails and says where. Returns the mode used.
     */
    *careful(x, y, modes = 'crouch', spare = 0.6) {
      const list = modes.split(',');
      const C = charOf(g.p);
      const pace = { crouch: C.speed.crouch, walk: C.speed.walk, run: C.speed.run, race: SKILLS.race.speed };
      let how = null;
      let n = 0;
      yield* g.until(() => {
        if (n++ % 6) return false; // a look every tenth of a second is plenty
        for (const m of list) {
          if (m === 'race' && g.p.cd.race > 0) continue;
          const horizon = Math.min(9, (Math.abs(x - g.p.x) + Math.abs(y - g.p.y)) / pace[m] + spare);
          const order = m === 'race' ? { type: 'race', x, y } : { type: 'move', x, y, run: m === 'run' };
          // The copy has to be in the stance the order will be carried out in.
          const low = g.p.crouch;
          if (m !== 'race') g.cmd({ type: 'crouch', on: m === 'crouch' });
          const f = forecast(w, horizon, 0.5, order);
          // A scripted win takes no chances: not even a glimpse.
          if (f && f.seenAt === null && f.glimpseAt === null) {
            how = m;
            return true;
          }
          g.cmd({ type: 'crouch', on: low });
        }
        const here = forecast(w, 2.5, 0.5);
        if (here && here.glimpseAt !== null) fail(`waiting for a way to ${x},${y}, about to be seen by ${here.seenBy}`);
        return false;
      }, 120, `a clear way to ${x},${y}`);
      if (how === 'race') yield* g.race(x, y);
      else yield* g.go(x, y, how);
      return how;
    },
    /** Is standing here safe for the next `seconds`? */
    quiet: (seconds = 6) => {
      const f = forecast(w, seconds, 0.5);
      return !f || f.glimpseAt === null;
    },
    /** What the next few seconds hold if he keeps doing what he is doing (see src/sim/forecast.js). */
    forecast: (horizon, every, order) => forecast(w, horizon, every, order),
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
