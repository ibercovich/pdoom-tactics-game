// Rules that came out of the first playtest (2026-11-28).
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankLevel } from '../src/sim/level.js';
import { createWorld, step, command } from '../src/sim/world.js';
import { PLAYER } from '../src/defs/units.js';

function arena(edit = () => {}) {
  const json = blankLevel(26, 14, 'c');
  json.id = 'arena';
  json.entities = [{ id: 'player', type: 'player', x: 2.5, y: 6.5, facing: 0 }];
  const set = (i, j, ch) => (json.blocks[j] = json.blocks[j].slice(0, i) + ch + json.blocks[j].slice(i + 1));
  const ground = (i, j, ch) => (json.ground[j] = json.ground[j].slice(0, i) + ch + json.ground[j].slice(i + 1));
  edit(json, set, ground);
  return createWorld(json);
}
function run(w, seconds, onEvent) {
  for (let n = 0; n < seconds * 60 && w.state.status === 'playing'; n++) {
    step(w);
    for (const ev of w.events) if (onEvent) onEvent(ev);
    w.events.length = 0;
  }
}
const guard = (extra = {}) => ({ id: 'g', type: 'enemy', kind: 'scout', x: 12.5, y: 6.5, facing: 180, sweep: 0, ...extra });

test('there is no leaving a mission while the alarm is up', () => {
  const w = arena((json) => {
    json.entities.push(guard());
    json.entities.push({ id: 'out', type: 'zone', kind: 'exit', x: 0, y: 0, w: 4, h: 14 });
    json.objectives = [{ id: 'out', type: 'reach', zone: 'out', text: 'Leave' }];
  });
  w.state.player.x = 6.5;
  w.state.player.hp = 99;
  w.state.objectives.out = false;
  // Start outside the zone, get seen, then walk into it under fire.
  run(w, 4);
  assert.ok(w.state.stats.alarms === 1 && w.state.alarmT > 0, 'the guard raised the alarm');
  command(w, { type: 'move', x: 2.5, y: 6.5, run: true });
  run(w, 4);
  assert.equal(w.state.status, 'playing', 'standing in the exit with the alarm up does not win');
  // The guard is dealt with and things calm down: now it counts.
  w.state.enemies[0].state = 'off';
  run(w, 12);
  assert.equal(w.state.status, 'won');
});

test('being shot slows him down', () => {
  const w = arena((json) => json.entities.push(guard()));
  w.state.player.x = 7.5;
  let hit = false;
  run(w, 6, (ev) => {
    if (ev.type === 'shot') hit = true;
  });
  assert.ok(hit, 'he was shot');
  w.state.player.hp = 99;
  w.state.player.slowT = PLAYER.slowAfterHit;
  const x0 = w.state.player.x;
  command(w, { type: 'move', x: 1.5, y: 6.5, run: true });
  for (let n = 0; n < 30; n++) {
    w.state.player.slowT = PLAYER.slowAfterHit; // keep him limping for the half second measured
    step(w);
  }
  const slow = x0 - w.state.player.x;
  assert.ok(slow < PLAYER.speed.run * 0.5 * 0.7, `limping he covered ${slow.toFixed(2)} tiles in half a second`);
});

test('a machine that has seen you cannot be unplugged from the front, only from behind', () => {
  const w = arena((json) => json.entities.push(guard()));
  const p = w.state.player;
  p.x = 8.5;
  p.hp = 99;
  run(w, 4);
  const g = w.state.enemies[0];
  assert.equal(g.state, 'alert');
  assert.equal(command(w, { type: 'plug', id: 'g' }), false, 'refused from in front');
  p.x = 15.5; // now behind it; it is still looking west
  g.look = Math.PI;
  g.facing = Math.PI;
  assert.equal(command(w, { type: 'plug', id: 'g' }), true, 'allowed from behind');
});

test('a paperclip thrown at a roof or into water comes down on open ground', () => {
  const w = arena((json, set, ground) => {
    json.entities.push(guard({ facing: 0, x: 8.5 }));
    for (let i = 11; i < 15; i++) for (let j = 4; j < 9; j++) set(i, j, 'H');
    for (let i = 4; i < 8; i++) for (let j = 10; j < 13; j++) ground(i, j, 'w');
  });
  command(w, { type: 'crouch', on: true }); // out of sight when the Stumbler walks back toward him
  assert.ok(command(w, { type: 'clip', x: 12.5, y: 6.5 }));
  run(w, 1.5);
  const clip = w.state.items.find((i) => i.type === 'clip');
  assert.ok(clip, 'it landed');
  assert.equal(w.block[Math.floor(clip.y) * w.W + Math.floor(clip.x)], 0, 'on a tile that can be walked on');
  run(w, 12);
  assert.equal(w.state.items.filter((i) => i.type === 'clip').length, 0, 'and the Stumbler walked over and took it');
  w.state.player.cd.clip = 0;
  assert.ok(command(w, { type: 'clip', x: 5.5, y: 11.5 }), 'aimed at the pond');
  run(w, 1.5);
  const wet = w.state.items.find((i) => i.type === 'clip');
  assert.ok(wet && w.block[Math.floor(wet.y) * w.W + Math.floor(wet.x)] === 0, 'it lands on the bank');
});

test('a console that makes a noise brings the calm machines in earshot, and only those', () => {
  const w = arena((json) => {
    json.entities.push(guard({ id: 'near', x: 10.5, y: 9.5, facing: 0 }));
    json.entities.push(guard({ id: 'far', x: 23.5, y: 12.5, facing: 0 }));
    json.entities.push({ id: 'b', type: 'terminal', x: 4.5, y: 6.5, look: 'breaker', duration: 0.5, actions: [{ do: 'noise', radius: 8 }] });
  });
  assert.ok(command(w, { type: 'use', id: 'b' }));
  run(w, 2);
  assert.equal(w.state.enemies[0].state, 'investigate');
  assert.equal(w.state.enemies[1].state, 'patrol');
  assert.equal(w.state.stats.alarms, 0, 'a noise is not an alarm');
});

test('an unlock action releases a machines-only door for good', () => {
  const w = arena((json, set) => {
    for (let j = 0; j < 14; j++) if (j !== 6) set(8, j, '#');
    json.entities.push({ id: 'd', type: 'door', x: 8.5, y: 6.5, auto: true });
    json.entities.push({ id: 'lever', type: 'terminal', x: 4.5, y: 5.5, duration: 0.5, actions: [{ do: 'unlock', target: 'd' }] });
  });
  assert.equal(command(w, { type: 'move', x: 12.5, y: 6.5 }), false, 'shut to the player at first');
  assert.ok(command(w, { type: 'use', id: 'lever' }));
  run(w, 3);
  assert.ok(w.state.devices[0].open);
  run(w, 5);
  assert.ok(w.state.devices[0].open, 'and it stays open with no machine near');
  assert.ok(command(w, { type: 'move', x: 12.5, y: 6.5 }));
});

test('one incident is one alarm; a later one is a second', () => {
  const w = arena((json, set) => {
    json.entities.push(guard());
    for (let j = 2; j < 12; j++) set(4, j, '#');
  });
  const p = w.state.player;
  p.x = 7.5;
  p.hp = 999;
  run(w, 5);
  assert.equal(w.state.stats.alarms, 1);
  // Behind the wall, then out again while it is still searching: the same incident.
  p.x = 2.5;
  run(w, 4);
  p.x = 7.5;
  run(w, 3);
  assert.equal(w.state.stats.alarms, 1, 'found again during the search: still one alarm');
  // Hide until it has gone back to its post, then show yourself again.
  p.x = 2.5;
  run(w, 60);
  assert.equal(w.state.alarmT <= 0, true);
  p.x = 7.5;
  run(w, 6);
  assert.equal(w.state.stats.alarms, 2);
});

test('zones: several required flags, and "unless" so a twin hint fires once', () => {
  const w = arena((json) => {
    json.entities.push({ id: 'a', type: 'zone', x: 0, y: 0, w: 26, h: 14, requires: ['one', 'two'], say: 'both' });
    json.entities.push({ id: 'h1', type: 'zone', x: 0, y: 0, w: 5, h: 14, who: 'hint', say: 'twin', flag: 'seen', unless: 'seen' });
    json.entities.push({ id: 'h2', type: 'zone', x: 0, y: 0, w: 26, h: 14, who: 'hint', say: 'twin', flag: 'seen', unless: 'seen' });
  });
  const said = [];
  run(w, 1, (ev) => ev.type === 'say' && said.push(ev.text));
  assert.deepEqual(said, ['twin']);
  w.state.flags.one = true;
  run(w, 1, (ev) => ev.type === 'say' && said.push(ev.text));
  assert.deepEqual(said, ['twin']);
  w.state.flags.two = true;
  run(w, 1, (ev) => ev.type === 'say' && said.push(ev.text));
  assert.deepEqual(said, ['twin', 'both']);
});
