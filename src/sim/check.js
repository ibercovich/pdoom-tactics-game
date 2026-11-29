// A fuller check of a level than validateLevel: it builds the world and makes
// sure the mission's places can actually be walked to. Used by the editor and
// by tools/level.mjs.

import { validateLevel } from './level.js';
import { createWorld, rebuildDynamic } from './world.js';
import { squad, permits } from './squad.js';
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
  const team = squad(w.state);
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
  function checkReach(id, x, y, owner) {
    const reachable = team.some(p => permits({owner}, p) && findPath(w, p.x, p.y, x, y, { snap: 2 }));
    if (!reachable) errors.push(`${id} cannot be reached by ${owner || 'any player'}, even with every door open`);
  }
  for (const d of w.state.devices) {
    if (d.type !== 'door') checkReach(d.id, d.x, d.y, d.owner);
  }
  for (const o of json.objectives.filter(o => o.type === 'reach')) {
    const z = w.level.zones.find(z => z.id === o.zone);
    if (z) checkReach(z.id, z.x + z.w / 2, z.y + z.h / 2, o.owner || z.owner);
  }
  for (const it of w.state.items) checkReach(it.id, it.x, it.y, it.owner);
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
