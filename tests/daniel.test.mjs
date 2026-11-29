// Daniel: a second character, who switches nothing off. His four skills, and
// the forecast in particular, which has to be exactly right or it is worse
// than nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankLevel, validateLevel } from '../src/sim/level.js';
import { createWorld, step, command } from '../src/sim/world.js';
import { forecast, GLIMPSE } from '../src/sim/forecast.js';
import { SKILLS, CHARACTERS, hasSkill, charOf } from '../src/defs/units.js';

function arena(edit = () => {}, player = {}) {
  const json = blankLevel(30, 14, 'c');
  json.id = 'arena';
  json.entities = [{ id: 'player', type: 'player', who: 'daniel', x: 2.5, y: 6.5, facing: 0, ...player }];
  edit(json);
  return createWorld(json);
}
function run(w, seconds, onEvent) {
  for (let n = 0; n < Math.round(seconds * 60) && w.state.status === 'playing'; n++) {
    step(w);
    for (const ev of w.events) if (onEvent) onEvent(ev);
    w.events.length = 0;
  }
}
const guard = (extra = {}) => ({ id: 'g', type: 'enemy', kind: 'scout', x: 12.5, y: 6.5, facing: 0, sweep: 0, ...extra });
const walker = (extra = {}) => guard({ x: 6.5, y: 2.5, route: [{ x: 6.5, y: 2.5 }, { x: 26.5, y: 2.5 }], loop: 'pingpong', ...extra });

test('Daniel has his own four skills, two hit points, and no hands for machines', () => {
  const w = arena((json) => json.entities.push(guard()));
  const p = w.state.player;
  assert.equal(p.who, 'daniel');
  assert.equal(charOf(p), CHARACTERS.daniel);
  assert.equal(p.hp, 2);
  for (const k of Object.keys(SKILLS)) assert.equal(hasSkill(p, k), CHARACTERS.daniel.skills.includes(k), k);
  assert.equal(command(w, { type: 'plug', id: 'g' }), false, 'he cannot pull a plug');
  assert.equal(command(w, { type: 'clip', x: 5.5, y: 6.5 }), false);
  // He is quicker than Eliezer at every pace.
  for (const pace of ['walk', 'run', 'crouch']) assert.ok(CHARACTERS.daniel.speed[pace] > CHARACTERS.eliezer.speed[pace], pace);
  // A level cannot name somebody who does not exist.
  const json = blankLevel(8, 8, 'c');
  json.entities = [{ id: 'player', type: 'player', who: 'nobody', x: 2.5, y: 2.5 }];
  assert.ok(validateLevel(json).errors.some((e) => e.includes('nobody')));
});

test('Slowdown: the machines get a third of the time, he gets all of it', () => {
  const measure = (slow) => {
    const w = arena((json) => json.entities.push(walker()));
    w.state.player.y = 12.5;
    w.state.player.crouch = true;
    run(w, 1);
    if (slow) assert.ok(command(w, { type: 'slow' }));
    const e = w.state.enemies[0];
    const x0 = e.x;
    command(w, { type: 'move', x: 8.5, y: 12.5 });
    const px = w.state.player.x;
    run(w, 3);
    return { machine: e.x - x0, him: w.state.player.x - px, w };
  };
  const a = measure(false);
  const b = measure(true);
  assert.ok(Math.abs(b.machine / a.machine - SKILLS.slow.factor) < 0.05, `machine went ${b.machine.toFixed(2)} against ${a.machine.toFixed(2)}`);
  assert.ok(Math.abs(b.him - a.him) < 0.01, 'he moved as far as ever');
  // It ends, and cannot be used again at once.
  run(b.w, SKILLS.slow.dur);
  assert.equal(b.w.state.slowT, 0);
  assert.equal(command(b.w, { type: 'slow' }), false, 'recovering');
  run(b.w, SKILLS.slow.cd);
  assert.ok(command(b.w, { type: 'slow' }), 'and again after the wait');
});

test('Slowdown gives him three times as long before a machine is sure', () => {
  const until = (slow) => {
    const w = arena((json) => json.entities.push(guard({ x: 12.5, facing: 180 })));
    w.state.player.x = 7.5; // standing in plain view, five tiles off
    if (slow) command(w, { type: 'slow' });
    let at = null;
    run(w, 6, (ev) => {
      if (ev.type === 'spotted' && at === null) at = w.state.t;
    });
    return at;
  };
  const plain = until(false);
  const slowed = until(true);
  assert.ok(plain > 0 && slowed > plain * 2.5, `spotted after ${plain && plain.toFixed(2)}s, and after ${slowed && slowed.toFixed(2)}s slowed`);
});

test('Race: a dash faster than a run, silent, and he is crouched again after it', () => {
  const w = arena((json) => json.entities.push(guard({ x: 9.5, y: 2.5, facing: 270 }))); // back turned, four tiles off: it would hear a run
  const p = w.state.player;
  command(w, { type: 'crouch', on: true });
  assert.ok(command(w, { type: 'race', x: 16.5, y: 6.5 }));
  assert.equal(p.crouch, false, 'upright while dashing');
  let steps = 0;
  run(w, 1, (ev) => {
    if (ev.type === 'noise' && ev.kind === 'steps') steps++;
  });
  assert.ok(p.x - 2.5 > CHARACTERS.daniel.speed.run * 1.0 + 1, `covered ${(p.x - 2.5).toFixed(1)} tiles in a second`);
  assert.equal(steps, 0, 'no footsteps');
  assert.equal(w.state.enemies[0].state, 'patrol', 'and the machine with its back turned heard nothing');
  run(w, 3);
  assert.ok(Math.abs(p.x - 16.5) < 0.3, 'he arrived');
  assert.equal(p.raceT, 0);
  assert.equal(p.crouch, true, 'crouched again');
  assert.equal(w.state.stats.races, 1);
  assert.equal(command(w, { type: 'race', x: 2.5, y: 6.5 }), false, 'recovering');
  // Eliezer cannot.
  const e = arena(() => {}, { who: 'eliezer' });
  assert.equal(command(e, { type: 'race', x: 6.5, y: 6.5 }), false);
});

test('Whistle: Stumblers and Enforcers come, an Overseer only looks, a camera hears nothing', () => {
  const w = arena((json) => {
    json.entities.push(guard({ id: 's', kind: 'scout', x: 8.5, y: 2.5, facing: 270 }));
    json.entities.push(guard({ id: 'e', kind: 'enforcer', x: 8.5, y: 10.5, facing: 90 }));
    json.entities.push(guard({ id: 'o', kind: 'overseer', x: 9.5, y: 1.5, facing: 270 }));
    json.entities.push(guard({ id: 'c', kind: 'camera', x: 6.5, y: 0.5, facing: 0 }));
    json.entities.push(guard({ id: 'far', kind: 'scout', x: 28.5, y: 6.5, facing: 0 }));
  });
  const by = (id) => w.state.enemies.find((q) => q.id === id);
  w.state.player.x = 5.5;
  assert.ok(command(w, { type: 'whistle' }));
  step(w);
  assert.equal(by('s').state, 'investigate');
  assert.equal(by('e').state, 'investigate', 'unlike a paperclip, it brings an Enforcer');
  assert.equal(by('o').state, 'distracted', 'an Overseer turns and looks');
  assert.equal(by('c').state, 'patrol');
  assert.equal(by('far').state, 'patrol', 'out of earshot');
  assert.ok(Math.abs(by('s').tx - 5.5) < 0.01 && Math.abs(by('s').ty - 6.5) < 0.01, 'they come to where it was blown');
  assert.equal(command(w, { type: 'whistle' }), false, 'not twice in a breath');
  // One already on its way to look at something does not turn for the whistle (the mission's hint relies on it).
  const busy = arena((json) => json.entities.push(guard({ id: 's', x: 8.5, y: 2.5, facing: 270 })));
  const m = busy.state.enemies[0];
  m.state = 'investigate';
  m.reason = 'noise';
  m.tx = 20.5;
  m.ty = 2.5;
  busy.state.player.x = 5.5;
  command(busy, { type: 'whistle' });
  step(busy);
  assert.ok(Math.abs(m.tx - 20.5) < 0.01, 'it carries on to what it was going to look at');
});

test('the forecast is what then happens', () => {
  const w = arena((json) => {
    json.entities.push(walker({ id: 'a' }));
    json.entities.push(guard({ id: 'b', kind: 'enforcer', x: 24.5, y: 4.5, facing: 180, route: [{ x: 24.5, y: 4.5, wait: 1 }, { x: 16.5, y: 4.5, wait: 1 }], loop: 'pingpong' }));
  });
  w.state.player.y = 12.5;
  w.state.player.crouch = true;
  run(w, 2.3);
  command(w, { type: 'move', x: 9.5, y: 12.5 });
  const before = JSON.stringify(w.state);
  const f = forecast(w);
  assert.equal(JSON.stringify(w.state), before, 'looking ahead changes nothing');
  assert.equal(f.player.length, SKILLS.forecast.horizon / SKILLS.forecast.every);
  // Let the same seconds really pass, and compare at every sample.
  for (let i = 0; i < f.player.length; i++) {
    run(w, f.every);
    assert.ok(Math.abs(w.state.player.x - f.player[i].x) < 1e-9 && Math.abs(w.state.player.y - f.player[i].y) < 1e-9, `he is where it said at +${f.player[i].t.toFixed(1)}s`);
    w.state.enemies.forEach((e, n) => {
      const q = f.enemies[n].pts[i];
      assert.ok(Math.abs(e.x - q.x) < 1e-9 && Math.abs(e.y - q.y) < 1e-9 && e.state === q.state, `${e.id} is where it said at +${q.t.toFixed(1)}s`);
    });
  }
});

test('the forecast says when and where he would be noticed, and by what', () => {
  const w = arena((json) => json.entities.push(guard({ x: 16.5, facing: 180 })));
  // Standing, about to walk straight down its line of sight.
  command(w, { type: 'move', x: 12.5, y: 6.5 });
  const f = forecast(w);
  assert.ok(f.seenAt !== null && f.seenBy === 'g', 'it will notice him');
  let at = null;
  run(w, 6, () => {});
  // Replay from the start to find the real moment.
  const w2 = arena((json) => json.entities.push(guard({ x: 16.5, facing: 180 })));
  command(w2, { type: 'move', x: 12.5, y: 6.5 });
  for (let n = 1; n <= 360 && at === null; n++) {
    step(w2);
    if (w2.state.enemies[0].sees) at = n / 60;
  }
  assert.ok(Math.abs(at - f.seenAt) < 1e-9, `forecast ${f.seenAt}, actual ${at}`);
  // A flicker shorter than a fifth of a second is not a sighting: nothing comes of one in the game.
  assert.ok(GLIMPSE > 0.1 && GLIMPSE < 0.5);
  assert.ok(f.spottedAt === null || f.spottedAt > f.seenAt);
  // Somewhere it cannot see, the forecast is clear.
  const safe = arena((json) => json.entities.push(guard({ x: 16.5, facing: 0 })));
  command(safe, { type: 'move', x: 6.5, y: 6.5 });
  assert.equal(forecast(safe).seenAt, null);
});

test('a bonus for never racing', async () => {
  const { bonusResults } = await import('../src/sim/world.js');
  const w = arena((json) => {
    json.bonus = [{ id: 'calm', type: 'noRace', text: 'Never race' }];
  });
  assert.equal(bonusResults(w)[0].ok, true);
  command(w, { type: 'race', x: 6.5, y: 6.5 });
  assert.equal(bonusResults(w)[0].ok, false);
});
