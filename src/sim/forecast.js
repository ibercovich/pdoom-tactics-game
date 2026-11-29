// Daniel's Forecast: where everything will be over the next few seconds.
// The simulation is deterministic and its state is plain data, so this is not
// a guess: a copy of the world is run forward, with him carrying on doing what
// he is doing now, and what happens in the copy is what will happen unless he
// gives another order. Nothing here changes the real world.

import { squad } from './squad.js';
import { SKILLS } from '../defs/units.js';
import { step, command, TICK } from './world.js';

/**
 * Returns {
 *   horizon, every,
 *   player:  [{ t, x, y }]                     where he will be, every `every` seconds
 *   enemies: [{ id, kind, pts: [{ t, x, y, look, state }] }]
 *   seenAt:  seconds from now at which a machine first starts to notice him, or null.
 *            A glimpse shorter than GLIMPSE seconds is not counted: it comes to nothing
 *            in the game, and the play tool does not stop for one either.
 *   seenBy:  its id
 *   seenX, seenY: where he will be standing when it does
 *   spottedAt: seconds from now at which one is sure of him, or null
 *   glimpseAt: seconds from now at which anything first has him in view at all, however briefly
 * }
 * With `order`, the copy is given that order first ("what if I walked there?");
 * null comes back if the order would be refused.
 */
export const GLIMPSE = 0.2;

export function forecast(w, horizon = SKILLS.forecast.horizon, every = SKILLS.forecast.every, order = null) {
  const f = {
    level: w.level, W: w.W, H: w.H,
    block: new Uint8Array(w.block), vis: new Uint8Array(w.vis),
    state: JSON.parse(JSON.stringify(w.state)), events: [],
  };
  // "What if I did this?": an order given to the copy, not to him.
  if (order && !command(f, order)) return null;
  f.events.length = 0;
  const s = f.state;
  const out = {
    horizon, every, player: [], seenAt: null, seenBy: null, seenX: 0, seenY: 0, spottedAt: null, glimpseAt: null,
    enemies: s.enemies.map((e) => ({ id: e.id, kind: e.kind, pts: [] })),
  };
  const team = squad(s);
  out.others = s.others.map(p => ({who: p.who, pts: []}));
  const since = new Map(); // match simultaneous sightings to the person being watched
  const steps = Math.round(horizon / TICK);
  const stride = Math.max(1, Math.round(every / TICK));
  for (let n = 1; n <= steps && s.status === 'playing'; n++) {
    step(f);
    const t = n * TICK;
    for (const ev of f.events) if (ev.type === 'spotted' && out.spottedAt === null) out.spottedAt = t;
    f.events.length = 0;
    if (out.seenAt === null) {
      for (const p of team) {
        const watcher = s.enemies.find(e => e.sees && e.state !== 'off' && e.target === p.who);
        if (!watcher) {
          since.delete(p.who);
          continue;
        }
        out.glimpseAt ??= t;
        if (!since.has(p.who)) since.set(p.who, {t, id: watcher.id, x: p.x, y: p.y});
        const sight = since.get(p.who);
        if (t - sight.t >= GLIMPSE - 1e-9) {
          out.seenAt = sight.t;
          out.seenBy = sight.id;
          out.seenWho = p.who;
          out.seenX = sight.x;
          out.seenY = sight.y;
          break;
        }
      }
    }
    if (n % stride === 0) {
      out.player.push({ t, x: s.player.x, y: s.player.y });
      s.others.forEach((p, i) => out.others[i].pts.push({ t, x: p.x, y: p.y }));
      s.enemies.forEach((e, i) => out.enemies[i].pts.push({ t, x: e.x, y: e.y, look: e.look, state: e.state }));
    }
  }
  return out;
}
