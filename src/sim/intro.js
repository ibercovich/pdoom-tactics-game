// When the player should be told about something: a kind of machine the first
// time one is in front of him, a weapon the first time it matters. The game
// shows a box for each (src/game/notes.js); the play tool prints the same note
// as text. Nothing here changes the world.

import { ENEMY, SKILLS, hasSkill, charOf } from '../defs/units.js';
import { isActive } from './ai.js';
import { dist } from './util.js';

/** The zones of this level that introduce a weapon at a place of their own. */
const teachers = (w, weapon) => w.level.zones.filter((z) => z.teach === weapon);
const inside = (p, z) => p.x >= z.x && p.y >= z.y && p.x < z.x + z.w && p.y < z.y + z.h;

/**
 * What to tell the player about now, in the order to show it.
 *
 * known   { enemies: Set, weapons: Set }: what has been covered already. It is added to.
 * inView  (enemy) => is this machine in front of the player's eyes (on screen; on the printed map)?
 * reach   a weapon he is reaching for at this moment, if any: it is explained before it is used.
 *
 * A machine is due the first time one of its kind is in view. A weapon he
 * carries is due when he stands in a zone that teaches it (`teach` on a zone)
 * or reaches for it. Failing those: his first skill (Eliezer's off switch,
 * Daniel's forecast) comes with the first machine he meets, and a weapon that is the only one he has not been
 * told about (the new thing a mission adds) comes up at once. Somebody who
 * starts on a late mission carrying four unknown things is not handed four
 * notes in a row: the others wait until he reaches for them.
 */
export function dueNotes(w, known, inView, reach = null) {
  const s = w.state;
  const p = s.player;
  const out = [];
  const introduce = (id) => {
    known.field ||= new Set();
    if (known.field.has(id)) return;
    known.field.add(id);
    out.push({kind: 'field', id});
  };
  if (s.others.length) introduce('squad');
  if (p.handler) introduce('handler');
  if (p.who === 'jensen' && (p.cargo || s.devices.some(d => d.look === 'gpu' && inView(d)))) introduce('cargo');
  if (w.level.json.transfer && s.devices.some(d => d.transferLights && inView(d))) introduce('transfer');
  const fresh = s.enemies
    .filter((e) => isActive(e) && !e.disabled && ENEMY[e.kind] && !known.enemies.has(e.kind) && inView(e))
    .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
  for (const e of fresh) {
    if (known.enemies.has(e.kind)) continue;
    known.enemies.add(e.kind);
    out.push({ kind: 'enemy', id: e.kind });
  }
  const unknown = Object.keys(SKILLS).filter((k) => hasSkill(p, k) && !known.weapons.has(k));
  for (const k of unknown) {
    if (k !== reach) {
      if (!known.enemies.size && !s.others.length) continue;
      const at = teachers(w, k);
      if (at.length ? !at.some((z) => (!z.owner || z.owner === p.who) && inside(p, z)) : k !== charOf(p).skills[0] && unknown.length > 1) continue;
    }
    known.weapons.add(k);
    out.push({ kind: 'weapon', id: k });
  }
  return out;
}
