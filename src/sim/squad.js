// Each character occurs exactly once in saved state. Keep the selected character
// at state.player for single-character callers. Simulation order is level order.
export function squad(s) {
  return [s.player, ...s.others].sort((a, b) => a.slot - b.slot);
}

export function selectPlayer(s, who) {
  if (s.player.who === who) return true;
  const i = s.others.findIndex(p => p.who === who);
  if (i < 0) return false;
  [s.player, s.others[i]] = [s.others[i], s.player];
  return true;
}

export const permits = (thing, p) => !thing.owner || thing.owner === p.who;
export const inside = (p, z) => p.x >= z.x && p.y >= z.y && p.x < z.x + z.w && p.y < z.y + z.h;
