import { levelStamp } from '../sim/level.js';

// Each previous mission stays available to players who saved during that release.
// Match both stamps so an edited mission with the same ID still uses its own rules.
const releases = new Map([
  ['stumbling-agents', ['3:h8kqhn', '3:1wt42rt']],
  ['trillion-dollar-cluster', ['3:110vc67', '3:1fjd7gh']],
  ['covert-ai-projects', ['3:1sna3hy', '3:nv2gjv']],
  ['china-steals-agent-2', ['3:d6s0f5', '3:1hrfu3v']],
]);

export async function levelForSave(current, stamp, fetchLevel = fetch) {
  const currentStamp = levelStamp(current);
  if (stamp === currentStamp) return current;
  const release = releases.get(current.id);
  if (!release || stamp !== release[0] || currentStamp !== release[1]) return null;
  const response = await fetchLevel(`levels/pre-patrol/${current.id}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Could not fetch the saved mission');
  const previous = await response.json();
  if (previous.id !== current.id || levelStamp(previous) !== stamp) throw new Error('Incorrect saved mission');
  return previous;
}
