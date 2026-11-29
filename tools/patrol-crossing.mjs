// Reproduce the dispatch-case comparison. Build each condition first with
// tools/patrol-lab.mjs. Every checkpoint is earned by playing that build.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld, loadState, saveState } from '../src/sim/world.js';
import { runScript } from '../src/sim/driver.js';
import campaignWalk from '../levels/china-steals-agent-2.walk.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
for (const condition of ['original', 'pilot', 'solo', 'pair']) {
  const file = join(root, '.play', 'patrol-review', condition, 'levels/china-steals-agent-2.json');
  const world = createWorld(JSON.parse(readFileSync(file, 'utf8')));
  let checkpoint;
  runScript(world, campaignWalk, {
    onTick({ state: { player } }) {
      if (!checkpoint && player.cargo === 'westCase' && !player.path &&
          Math.hypot(player.x - 20.5, player.y - 73.5) < 0.01) checkpoint = saveState(world);
    },
  });
  if (!checkpoint) throw new Error(condition + ': the courier did not reach the dispatch road');
  let clean = 0;
  const windows = [];
  for (let n = 0; n < 128; n++) {
    loadState(world, checkpoint);
    const delay = n / 4;
    const { finished, error } = runScript(world, function* cross(g) {
      yield* g.wait(delay);
      yield* g.go(28.5, 73.5);
      yield* g.go(34.5, 73.5);
      yield* g.go(56.5, 71.5);
    });
    if (error) throw new Error(error);
    if (!finished || world.state.stats.alarms || world.state.status !== 'playing') continue;
    clean++;
    const last = windows.at(-1);
    if (last && last[1] + 0.25 === delay) last[1] = delay;
    else windows.push([delay, delay]);
  }
  console.log(condition, clean + '/128 clean crossings', JSON.stringify(windows));
}
