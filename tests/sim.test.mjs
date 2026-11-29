// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { blankLevel } from '../src/sim/level.js';
import { checkLevel } from '../src/sim/check.js';
import { createWorld, step, command, saveState, loadState } from '../src/sim/world.js';
import { runScript } from '../src/sim/driver.js';
import { seeLevel } from '../src/sim/vision.js';
import { findPath } from '../src/sim/path.js';
import { SKILLS } from '../src/defs/units.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const levelsDir = join(root, 'levels');
const ids = readdirSync(levelsDir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
const load = (id) => JSON.parse(readFileSync(join(levelsDir, `${id}.json`), 'utf8'));

/** A small open level with the player at the left; `edit` adds to it. */
function arena(edit = () => {}) {
  const json = blankLevel(24, 12, 'c');
  json.id = 'arena';
  json.entities = [{ id: 'player', type: 'player', x: 2.5, y: 6.5, facing: 0 }];
  const setBlock = (i, j, ch) => (json.blocks[j] = json.blocks[j].slice(0, i) + ch + json.blocks[j].slice(i + 1));
  edit(json, setBlock);
  return createWorld(json);
}
const run = (w, seconds) => {
  for (let n = 0; n < seconds * 60 && w.state.status === 'playing'; n++) {
    step(w);
    w.events.length = 0;
  }
};
const guard = (extra = {}) => ({ id: 'g', type: 'enemy', kind: 'scout', x: 12.5, y: 6.5, facing: 180, sweep: 0, ...extra });

// ------------------------------------------------------------- the levels

for (const id of ids) {
  test(`level ${id} passes its checks`, () => {
    const { errors } = checkLevel(load(id));
    assert.deepEqual(errors, []);
  });

  const script = join(levelsDir, `${id}.walk.js`);
  if (existsSync(script)) {
    test(`level ${id} can be won without being seen (scripted playthrough)`, async () => {
      const walk = (await import(pathToFileURL(script).href)).default;
      const w = createWorld(load(id));
      const res = runScript(w, walk, { maxTime: 1500 });
      assert.equal(res.error, null);
      assert.equal(res.status, 'won');
      assert.equal(w.state.stats.alarms, 0, 'the playthrough raised an alarm');
      assert.equal(w.state.stats.spotted, 0, 'someone spotted the player');
      assert.equal(w.state.stats.bodiesFound, 0, 'a body was found');

      // The simulation is deterministic: the same script gives the same game.
      const w2 = createWorld(load(id));
      const res2 = runScript(w2, walk, { maxTime: 1500 });
      assert.equal(res2.t, res.t);
      assert.equal(saveState(w2), saveState(w));
    });
  }
}

test('the campaign index lists every level file', () => {
  const index = JSON.parse(readFileSync(join(levelsDir, 'index.json'), 'utf8'));
  assert.deepEqual(index.levels.map((l) => l.id).sort(), [...ids].sort());
});

// ------------------------------------------------------------------ sight

test('a wall blocks sight; a crate only hides a crouching figure', () => {
  const w = arena((json, set) => {
    json.entities.push(guard());
    set(9, 3, '#');
    set(9, 9, 'x');
  });
  const g = w.state.enemies[0];
  g.look = Math.atan2(3.5 - 6.5, 6.5 - 12.5);
  assert.equal(seeLevel(w, g, 6.5, 3.5 - 0.0), 1, 'open ground beyond the solid part of the cone: standing only');
  g.look = Math.atan2(3.5 - 6.5, 9.5 - 12.5);
  assert.equal(seeLevel(w, g, 7.5, 2.5), 0, 'behind the wall');
  g.look = Math.atan2(9.5 - 6.5, 9.5 - 12.5);
  assert.equal(seeLevel(w, g, 10.5, 8.5), 2, 'close and in the open');
  assert.equal(seeLevel(w, g, 8.2, 9.9), 1, 'behind the crate: standing only');
  g.look = 0;
  assert.equal(seeLevel(w, g, 10.5, 6.5), 0, 'behind its back');
});

test('standing in front of a guard gets you shot; crouching beyond the solid cone does not', () => {
  const far = arena((json) => json.entities.push(guard()));
  far.state.player.x = 6.5; // 6 tiles away: past the solid part (4), inside the cone (8)
  run(far, 4);
  assert.ok(far.state.stats.spotted >= 1, 'a standing figure is noticed');

  const low = arena((json) => json.entities.push(guard()));
  low.state.player.x = 6.5;
  command(low, { type: 'crouch', on: true });
  run(low, 6);
  assert.equal(low.state.stats.spotted, 0, 'a crouching figure in the striped part is not');
});

test('a bush hides a crouching figure even close up', () => {
  const w = arena((json, set) => {
    json.entities.push(guard());
    set(10, 6, 'b');
  });
  w.state.player.x = 10.5;
  command(w, { type: 'crouch', on: true });
  run(w, 5);
  assert.equal(w.state.stats.spotted, 0);
  command(w, { type: 'crouch', on: false });
  run(w, 3);
  assert.ok(w.state.stats.spotted >= 1, 'standing up in the bush gives you away');
});

// ----------------------------------------------------------------- skills

test('a Stumbler walks to a paperclip; an Enforcer only turns to look', () => {
  for (const [kind, want] of [['scout', 'investigate'], ['enforcer', 'distracted']]) {
    const w = arena((json) => json.entities.push(guard({ kind, facing: 0 })));
    assert.ok(command(w, { type: 'clip', x: 9.5, y: 8.5 }));
    run(w, 1.5);
    assert.equal(w.state.enemies[0].state, want, kind);
  }
});

test('pulling the plug from behind leaves a body that can be carried and hidden', () => {
  const w = arena((json, set) => {
    json.entities.push(guard({ facing: 0 }));
    set(4, 6, 'b');
  });
  assert.ok(command(w, { type: 'plug', id: 'g' }));
  run(w, 8);
  assert.equal(w.state.enemies[0].state, 'off');
  assert.equal(w.state.stats.alarms, 0);
  const body = w.state.bodies[0];
  assert.ok(command(w, { type: 'carry', id: body.id }));
  run(w, 3);
  assert.equal(w.state.player.carrying, body.id);
  assert.equal(command(w, { type: 'crouch', on: true }), false, 'cannot crouch while carrying');
  assert.ok(command(w, { type: 'move', x: 4.5, y: 6.5 }));
  run(w, 8);
  assert.ok(command(w, { type: 'drop' }));
  run(w, 1);
  assert.equal(w.state.player.carrying, null);
  assert.equal(Math.floor(body.x), 4, 'the body lies in the bush');
});

test('an Overseer cannot be unplugged until the datapad has stunned it', () => {
  const w = arena((json) => json.entities.push(guard({ kind: 'overseer', facing: 0, route: [{ x: 12.5, y: 6.5 }, { x: 18.5, y: 6.5 }], loop: 'pingpong' })));
  assert.equal(command(w, { type: 'plug', id: 'g' }), false);
  const o = w.state.enemies[0];
  w.state.items.push({ id: 'pad1', type: 'pad', x: 15.5, y: 6.5, t: 0 });
  w.state.player.padOut = true;
  run(w, 4);
  assert.equal(o.state, 'looped');
  assert.ok(command(w, { type: 'plug', id: 'g' }));
  run(w, 7);
  assert.equal(o.state, 'off');
});

test('running is heard; walking is not', () => {
  const quiet = arena((json) => json.entities.push(guard({ facing: 0 })));
  command(quiet, { type: 'move', x: 10.5, y: 9.5 });
  run(quiet, 5);
  assert.equal(quiet.state.enemies[0].state, 'patrol');
  const loud = arena((json) => json.entities.push(guard({ facing: 0 })));
  command(loud, { type: 'move', x: 11.5, y: 8.5, run: true });
  run(loud, 2.2);
  assert.notEqual(loud.state.enemies[0].state, 'patrol');
});

test('an EMP round stops a camera, is loud, and runs out', () => {
  const w = arena((json) => {
    json.entities.push({ id: 'cam', type: 'enemy', kind: 'camera', x: 9.5, y: 6.5, facing: 0 });
    json.entities.push(guard({ id: 'far', x: 9.5, y: 10.5, facing: 0 }));
  });
  assert.ok(command(w, { type: 'emp', id: 'cam' }));
  run(w, 2);
  assert.equal(w.state.enemies[0].state, 'off');
  assert.equal(w.state.player.ammo.emp, SKILLS.emp.ammo - 1);
  assert.equal(w.state.enemies[1].state === 'patrol', false, 'the shot was heard');
});

// ------------------------------------------------------------ doors, saves

test('a machines-only door stops the player and opens for a machine', () => {
  const w = arena((json, set) => {
    for (let j = 0; j < 12; j++) if (j !== 6) set(8, j, '#');
    json.entities.push({ id: 'd', type: 'door', x: 8.5, y: 6.5, auto: true });
    json.entities.push(guard({ facing: 180, route: [{ x: 12.5, y: 6.5, wait: 1 }, { x: 5.5, y: 6.5, wait: 1 }], loop: 'pingpong' }));
  });
  const p = w.state.player;
  assert.equal(findPath(w, p.x, p.y, 11.5, 6.5, { snap: 0 }), null, 'the player has no way through');
  assert.ok(findPath(w, 12.5, 6.5, 5.5, 6.5, { robot: true, snap: 0 }), 'a machine does');
  p.y = 1.5; // out of the way
  command(w, { type: 'crouch', on: true });
  let opened = false;
  for (let n = 0; n < 60 * 8; n++) {
    step(w);
    if (w.state.devices[0].open) opened = true;
  }
  assert.ok(opened, 'the door opened as the machine came through');
  assert.ok(w.state.enemies[0].x < 8, 'and it walked through');
});

test('a quick save restores the game exactly', () => {
  const w = createWorld(load(ids[0]));
  command(w, { type: 'move', x: w.state.player.x + 2, y: w.state.player.y - 1 });
  run(w, 5);
  const save = saveState(w);
  run(w, 10);
  const later = saveState(w);
  loadState(w, save);
  assert.equal(saveState(w), save);
  run(w, 10);
  assert.equal(saveState(w), later, 'and play continues the same way from it');
});

// ------------------------------------------------------------------ rules

test('the simulation never touches the DOM, the clock or Math.random', () => {
  for (const dir of ['src/sim', 'src/defs']) {
    for (const f of readdirSync(join(root, dir))) {
      const text = readFileSync(join(root, dir, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const banned of ['document', 'window', 'Math.random', 'Date.now', 'performance.', 'localStorage']) {
        assert.equal(text.includes(banned), false, `${dir}/${f} uses ${banned}`);
      }
    }
  }
});
