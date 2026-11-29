// A fuller check of a level than validateLevel: it builds the world and makes
// sure the mission's places can actually be walked to. Used by the editor and
// by tools/level.mjs.

import { validateLevel } from './level.js';
import { createWorld, rebuildDynamic } from './world.js';
import { findPath } from './path.js';

export function checkLevel(json) {
  const { errors, warnings } = validateLevel(json);
  if (errors.length) return { errors, warnings };
  let w;
  try {
    w = createWorld(JSON.parse(JSON.stringify(json)));
  } catch (err) {
    errors.push(err.message);
    return { errors, warnings };
  }
  const p = w.state.player;
  // Routes are walked with the doors as they start.
  for (const e of w.state.enemies) {
    for (const pt of e.route || []) {
      if (!findPath(w, e.x, e.y, pt.x, pt.y, { robot: true, snap: 0 })) {
        errors.push(`${e.id}: cannot walk to a point on its route (${pt.x}, ${pt.y})`);
        break;
      }
    }
  }
  // The player's goals must be reachable at least with every door open.
  for (const d of w.state.devices) if (d.type === 'door') d.open = true;
  rebuildDynamic(w);
  const need = [];
  for (const d of w.state.devices) if (d.type !== 'door') need.push([d.id, d.x, d.y]);
  for (const z of w.level.zones) if (json.objectives.some((o) => o.zone === z.id)) need.push([z.id, z.x + z.w / 2, z.y + z.h / 2]);
  for (const it of w.state.items) need.push([it.id, it.x, it.y]);
  for (const [name, x, y] of need) {
    if (!findPath(w, p.x, p.y, x, y, { snap: 2 })) errors.push(`${name} cannot be reached from the start, even with every door open`);
  }
  const flags = new Set();
  for (const e of json.entities) {
    for (const a of e.actions || []) if (a.do === 'flag') flags.add(a.id);
    if (e.type === 'item') flags.add(e.flag || e.id);
    if (e.type === 'zone' && e.flag) flags.add(e.flag);
  }
  for (const o of json.objectives) if (o.type === 'flag' && !flags.has(o.flag || o.id)) warnings.push(`objective ${o.id}: nothing sets the flag "${o.flag || o.id}"`);
  for (const e of json.entities) for (const f of [].concat(e.requires || [])) if (!f.startsWith('_') && !flags.has(f)) warnings.push(`${e.id}: needs "${f}", which nothing provides`);
  return { errors, warnings };
}
