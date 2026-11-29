// A player mashing every order at random must never crash the simulation, put
// anyone inside a wall, or leave a number that is not a number in the state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld, step, command, saveState, loadState } from '../src/sim/world.js';
import { squad } from '../src/sim/squad.js';
import { ENEMY } from '../src/defs/units.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const levelsDir = join(root, 'levels');
const ids = readdirSync(levelsDir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomOrder(w, r) {
  const s = w.state;
  const p = s.player;
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const near = () => ({ x: p.x + (r() - 0.5) * 24, y: p.y + (r() - 0.5) * 24 });
  const roll = r();
  if (s.others.length && roll < 0.08) return {type: 'select', who: pick(s.others).who};
  if (roll < 0.34) return { type: 'move', ...near(), run: r() < 0.3 };
  if (roll < 0.42) return { type: 'crouch' };
  // Whoever it is, his own skills: at anybody and anything, whether or not they are meant for it.
  if (roll < 0.58 && s.enemies.length && p.who === 'jensen') return { type: pick(['charm', 'gift', 'throttle', 'update']), id: pick(s.enemies).id };
  if (roll < 0.58 && p.who === 'daniel') return roll < 0.5 ? { type: pick(['slow', 'whistle']) } : { type: 'race', ...near() };
  if (roll < 0.52 && s.enemies.length) return { type: 'plug', id: pick(s.enemies).id };
  if (roll < 0.58 && s.enemies.length) return { type: 'emp', id: pick(s.enemies).id };
  if (roll < 0.68) return { type: 'clip', ...near() };
  if (roll < 0.76) return { type: 'pad', ...near() };
  if (roll < 0.8 && s.items.some((i) => i.type === 'pad')) return { type: 'pickup', id: s.items.find((i) => i.type === 'pad').id };
  if (roll < 0.86 && s.bodies.length) return { type: 'carry', id: pick(s.bodies).id };
  if (roll < 0.9) return { type: 'drop' };
  if (roll < 0.96 && s.devices.length) {
    const d = pick(s.devices);
    return { type: d.type === 'container' ? 'stash' : 'use', id: d.id };
  }
  return { type: 'stop' };
}

function checkSane(w, where) {
  const s = w.state;
  const solid = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    return i < 0 || j < 0 || i >= w.W || j >= w.H || w.block[j * w.W + i] === 1;
  };
  for (const p of squad(s)) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.facing), `${where}: invalid position for ${p.who}`);
    assert.ok(!solid(p.x, p.y), `${where}: ${p.who} is inside something solid at ${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    assert.ok(Number.isFinite(p.leashT) && p.leashT >= 0 && p.ammo.gift >= 0 && p.ammo.emp >= 0, `${where}: invalid leash or inventory for ${p.who}`);
    if (p.handler) assert.ok(!solid(p.handler.x, p.handler.y), `${where}: the handler is inside something solid`);
  }
  for (const e of s.enemies) {
    assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.look) && Number.isFinite(e.detect), `${where}: ${e.id} has a number that is not a number`);
    assert.ok(Number.isFinite(e.throttleT) && Number.isFinite(e.snapT), `${where}: ${e.id} has a timer that is not a number`);
    if (!ENEMY[e.kind].fixed && e.state !== 'off') assert.ok(!solid(e.x, e.y), `${where}: ${e.id} is inside something solid at ${e.x.toFixed(2)},${e.y.toFixed(2)}`);
  }
  for (const b of s.bodies) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${where}: a body has no position`);
}

for (const id of ids) {
  test(`level ${id} survives a player mashing random orders`, (t) => {
    const ends = [];
    const json = JSON.parse(readFileSync(join(levelsDir, `${id}.json`), 'utf8'));
    for (let seed = 1; seed <= 12; seed++) {
      const r = rng(seed * 7919);
      const w = createWorld(JSON.parse(JSON.stringify(json)));
      // Hard to kill, so the session goes on long enough to reach odd states.
      for (const p of squad(w.state)) p.hp = 1e9;
      let next = 0;
      for (let n = 0; n < 60 * 240 && w.state.status === 'playing'; n++) {
        if (w.state.t >= next) {
          command(w, randomOrder(w, r));
          next = w.state.t + 0.15 + r() * 2.2;
        }
        step(w);
        w.events.length = 0;
        if (n % 30 === 0) checkSane(w, `${id} seed ${seed} t=${w.state.t.toFixed(1)}`);
        // A save taken at any moment loads and carries on.
        if (n % 2400 === 1200) loadState(w, saveState(w));
      }
      checkSane(w, `${id} seed ${seed} end`);
      // Then the player vanishes. Within two minutes every machine still
      // running must be back on its rounds: nobody left searching for ever,
      // standing lost somewhere, or stuck.
      if (w.state.status === 'playing') {
        for (const p of squad(w.state)) {
          command(w, { type: 'select', who: p.who });
          command(w, { type: 'stop' });
          p.action = p.intent = p.path = null;
          p.hp = 0;
        }
        // This part exercises two minutes of AI recovery, past the next model deadline.
        if (json.transfer) w.state.flags[json.transfer.isolate] = true;
        w.state.items = w.state.items.filter((i) => i.type !== 'pad');
        for (let n = 0; n < 60 * 120; n++) {
          step(w);
          w.events.length = 0;
        }
        for (const e of w.state.enemies) {
          if (e.state === 'off' || ENEMY[e.kind].fixed) continue;
          assert.equal(e.state, 'patrol', `${id} seed ${seed}: ${e.id} is still "${e.state}" two minutes after the player vanished`);
          if (!e.route || e.route.length < 2) {
            assert.ok(Math.hypot(e.x - e.homeX, e.y - e.homeY) < 0.5, `${id} seed ${seed}: ${e.id} did not go back to its post (at ${e.x.toFixed(1)},${e.y.toFixed(1)})`);
          }
        }
      }
      ends.push(`${w.state.status}@${w.state.t.toFixed(0)}s k${w.state.stats.kills} a${w.state.stats.alarms}`);
      const text = saveState(w);
      assert.ok(!text.includes('null,null') && !/"(x|y)":null/.test(text), `${id} seed ${seed}: a position became null in the save`);
    }
    t.diagnostic(ends.join(' · '));
  });
}
