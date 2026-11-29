// Jensen and the people he works on: guards, who are not machines, and the
// spies among them, who cannot be told from guards except by what they do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankLevel } from '../src/sim/level.js';
import { createWorld, step, command, bonusResults, loadState, saveState } from '../src/sim/world.js';
import { emitNoise, raiseAlarm, canPlug, canUpdate, makeFriendly } from '../src/sim/ai.js';
import { ascii } from '../src/sim/debug.js';
import { coneShape, seeLevel } from '../src/sim/vision.js';
import { SKILLS, CHARACTERS, ENEMY, hasSkill } from '../src/defs/units.js';

function arena(edit = () => {}, player = {}) {
  const json = blankLevel(30, 14, 'c');
  json.id = 'arena';
  json.entities = [{ id: 'player', type: 'player', who: 'jensen', x: 2.5, y: 6.5, facing: 0, ...player }];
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
const guard = (extra = {}) => ({ id: 'g', type: 'enemy', kind: 'guard', x: 9.5, y: 6.5, facing: 180, sweep: 0, ...extra });
const robot = (extra = {}) => ({ id: 'r', type: 'enemy', kind: 'scout', x: 9.5, y: 2.5, facing: 0, sweep: 0, ...extra });
const said = (w) => w.events.filter((e) => e.type === 'say').map((e) => e.text);

test('Jensen has his own four skills and none of anybody else', () => {
  const w = arena((json) => json.entities.push(robot()));
  const p = w.state.player;
  for (const k of Object.keys(SKILLS)) assert.equal(hasSkill(p, k), CHARACTERS.jensen.skills.includes(k), k);
  assert.equal(command(w, { type: 'plug', id: 'r' }), false);
  assert.ok(CHARACTERS.jensen.speed.walk < CHARACTERS.eliezer.speed.walk, 'he strolls');
});

test('a guard who is sure of him raises the alarm and follows, but has nothing to shoot with', () => {
  const w = arena((json) => json.entities.push(guard()));
  let shots = 0;
  let alarm = false;
  run(w, 8, (ev) => {
    if (ev.type === 'shot') shots++;
    if (ev.type === 'alarm') alarm = true;
  });
  const g = w.state.enemies[0];
  assert.ok(alarm && w.state.stats.alarms === 1, 'she called it in');
  assert.equal(shots, 0, 'she is unarmed');
  assert.equal(w.state.player.hp, CHARACTERS.jensen.hp);
  assert.ok(Math.hypot(g.x - w.state.player.x, g.y - w.state.player.y) < 2.2, 'and she came over to him');
  assert.equal(ENEMY.guard.weaponRange, 0);
});

test('Charm: he walks up to her in plain view, and she has eyes for nothing else for a while', () => {
  const w = arena((json) => json.entities.push(guard()));
  const g = w.state.enemies[0];
  assert.ok(command(w, { type: 'charm', id: 'g' }));
  let alarm = false;
  run(w, 5, (ev) => {
    if (ev.type === 'alarm') alarm = true;
  });
  assert.equal(alarm, false, 'walking up to speak to her is not being caught');
  assert.equal(g.state, 'looped');
  assert.equal(g.busy, 'charm');
  // While it lasts she does not notice him, however plainly he stands there.
  run(w, SKILLS.charm.dur - 4);
  assert.equal(w.state.stats.alarms, 0);
  assert.equal(g.detect, 0);
  run(w, 5);
  assert.notEqual(g.state, 'looped', 'it wears off');
  // One who has already called it in is past talking to.
  const late = arena((json) => json.entities.push(guard()));
  run(late, 6);
  late.events.length = 0;
  assert.equal(command(late, { type: 'charm', id: 'g' }), false);
  assert.deepEqual(said(late), ['She has already called it in. Too late for a chat.']);
});

test('Charm on a spy runs the other way: he follows her and takes no orders, then comes back to himself', () => {
  const w = arena((json) => json.entities.push(guard({ spy: true, route: [{ x: 9.5, y: 6.5, wait: 2 }, { x: 22.5, y: 6.5, wait: 2 }], loop: 'pingpong' })));
  const p = w.state.player;
  const g = w.state.enemies[0];
  assert.ok(command(w, { type: 'charm', id: 'g' }));
  run(w, 5);
  assert.ok(p.leashT > 0 && p.leash === 'g', 'she has him');
  assert.equal(g.revealed, true, 'and now he knows what she is');
  assert.equal(w.state.stats.compromised, 1);
  assert.equal(command(w, { type: 'move', x: 2.5, y: 2.5 }), false, 'he is not listening');
  assert.equal(command(w, { type: 'crouch', on: true }), false);
  const x0 = p.x;
  run(w, 4);
  assert.ok(p.x > x0 + 1 && Math.hypot(p.x - g.x, p.y - g.y) < 3, 'he trails after her');
  run(w, SKILLS.charm.backfire);
  assert.equal(p.leashT, 0);
  assert.equal(p.leash, null);
  assert.ok(command(w, { type: 'move', x: 4.5, y: 6.5 }), 'and takes orders again');
  // A bonus can ask that it never happen.
  w.level.json.bonus = [{ id: 'own', type: 'noLeash', text: 'Never compromised' }];
  assert.equal(bonusResults(w)[0].ok, false);
});

test('Gift: a guard is lost in it for a long time; a spy takes it and is gone for good', () => {
  const w = arena((json) => {
    json.entities.push(guard());
    json.entities.push(guard({ id: 's', spy: true, x: 22.5, y: 10.5, facing: 0, leave: { x: 27.5, y: 12.5 } })); // far off, with her back to all this
  });
  const p = w.state.player;
  const [g, s] = w.state.enemies;
  s.detect = 0;
  assert.ok(command(w, { type: 'gift', id: 'g' }));
  run(w, 5);
  assert.equal(g.busy, 'gift');
  assert.equal(p.ammo.gift, SKILLS.gift.ammo - 1);
  // Over to the other one, and the same to her.
  p.x = 19.5;
  p.y = 10.5;
  assert.ok(command(w, { type: 'gift', id: 's' }));
  run(w, 3);
  assert.equal(s.revealed, true);
  assert.equal(s.state, 'leaving');
  raiseAlarm(w, p.x, p.y, p);
  emitNoise(w, s.x, s.y, 10, 'emp');
  assert.equal(s.state, 'leaving', 'neither the radio nor a loud noise calls her back');
  run(w, 9);
  assert.equal(s.state, 'off');
  assert.equal(s.gone, true);
  assert.ok(Math.hypot(s.x - 27.5, s.y - 12.5) < 0.6, 'she left by the way the level gave her');
  assert.equal(w.state.bodies.length, 0, 'nobody is lying on the floor');
  assert.equal(g.state, 'looped', 'the first is still admiring hers');
  run(w, SKILLS.gift.dur);
  assert.notEqual(g.state, 'looped');
  // Three boxes, and then none.
  p.ammo.gift = 0;
  w.events.length = 0;
  g.state = 'patrol';
  assert.equal(command(w, { type: 'gift', id: 'g' }), false);
  assert.deepEqual(said(w), ['No boxes left. Supply is constrained.']);
});

test('Throttle: a machine at half speed that sees little more than half as far', () => {
  const walker = robot({ route: [{ x: 6.5, y: 2.5 }, { x: 26.5, y: 2.5 }], loop: 'pingpong', x: 6.5 });
  const distance = (throttled) => {
    const w = arena((json) => json.entities.push(walker));
    w.state.player.y = 5.5;
    w.state.player.x = 4.5;
    w.state.player.crouch = true;
    run(w, 0.5);
    if (throttled) assert.ok(command(w, { type: 'throttle', id: 'r' }));
    const e = w.state.enemies[0];
    const x0 = e.x;
    run(w, 4);
    return { d: e.x - x0, w, e };
  };
  const a = distance(false);
  const b = distance(true);
  assert.ok(Math.abs(b.d / a.d - SKILLS.throttle.speed) < 0.06, `${b.d.toFixed(2)} against ${a.d.toFixed(2)}`);
  // Sight: a point just inside its reach is outside it while throttled.
  const far = ENEMY.scout.range * 0.9;
  const e = b.e;
  e.look = 0;
  assert.equal(seeLevel(b.w, e, e.x + far, e.y), 0, 'throttled, it does not see that far');
  e.throttleT = 0;
  assert.ok(seeLevel(b.w, e, e.x + far, e.y) > 0, 'unthrottled, it does');
  // It wears off, and there is a wait.
  assert.equal(command(b.w, { type: 'throttle', id: 'r' }), false);
  // Not on a person, and not on something he cannot see.
  const w = arena((json) => {
    json.entities.push(guard());
    for (let j = 0; j < 14; j++) json.blocks[j] = json.blocks[j].slice(0, 15) + '#' + json.blocks[j].slice(16);
    json.entities.push(robot({ id: 'hidden', x: 20.5, y: 6.5 }));
  });
  w.state.enemies[0].state = 'looped';
  w.state.enemies[0].dur = 99;
  assert.equal(command(w, { type: 'throttle', id: 'g' }), false);
  assert.deepEqual(said(w), ['She does not run on my chips.']);
  w.events.length = 0;
  assert.equal(command(w, { type: 'throttle', id: 'hidden' }), false);
  assert.deepEqual(said(w), ['I need to see it, and closer than this.']);
});

test('Driver Update: he walks up behind a machine, and from then on it is friendly for good', () => {
  for (const kind of ['scout', 'enforcer']) {
    for (const who of Object.keys(CHARACTERS)) {
      // It walks away from him along a long beat; he comes up behind it.
      const w = arena((json) => json.entities.push(robot({ kind, x: 6.5, y: 6.5, facing: 0, route: [{ x: 6.5, y: 6.5 }, { x: 26.5, y: 6.5 }], loop: 'pingpong' })));
      const { player: p, enemies: [e], stats } = w.state;
      assert.ok(command(w, { type: 'update', id: 'r' }), 'the order is taken from across the yard: he walks up to it');
      assert.equal(e.friendly, false, 'nothing happens at a distance');
      run(w, 8);
      assert.equal(e.friendly, true, `${kind}: he reached it and put a hand on it`);
      assert.equal(stats.updated, 1);
      assert.equal(stats.spotted + stats.alarms + stats.kills, 0);
      assert.equal(w.state.bodies.length, 0, 'it leaves no body');
      assert.equal(e.state, 'patrol');
      // Whoever the player's character is, it does not see him, hear him or answer the radio. For good.
      p.who = who;
      assert.equal(seeLevel(w, e, p.x, p.y), 0);
      assert.equal(seeLevel(w, e, e.x + 1, e.y), 0, 'even at point blank, in front of it');
      assert.match(ascii(w), / friendly/);
      assert.equal(ascii(w, { legend: false }), ascii(w, { cones: false, legend: false }), 'the text map draws no cone for it');
      assert.ok(coneShape(w, e).far.some((d) => d > 0), 'the renderer still has its cone to draw in grey');
      w.state.items.push({ type: 'pad', id: 'pad', x: e.x + 2, y: e.y });
      for (const noise of ['steps', 'clip', 'clank', 'whistle', 'emp']) emitNoise(w, e.x, e.y, 10, noise);
      raiseAlarm(w, p.x, p.y, e);
      p.x = e.x + 3; // standing in its way, in its cone
      p.y = e.y;
      p.crouch = false;
      let walked = 0;
      for (let n = 0; n < 60; n++) {
        const x = e.x;
        run(w, 1);
        walked += Math.abs(e.x - x);
      }
      assert.equal(e.friendly, true, 'a minute later it is still friendly');
      assert.equal(e.state, 'patrol');
      assert.equal(e.detect, 0);
      assert.equal(stats.spotted + stats.hits, 0);
      assert.equal(w.state.items.length, 1, 'it walked past the datapad');
      assert.ok(walked > 30, `${kind} kept walking its beat (${walked.toFixed(1)} tiles in a minute)`);
      // It survives a save, and there is nothing more to do to it.
      p.who = 'jensen'; // (the save is his: one with somebody else in his place would be refused)
      p.x = 2.5;
      loadState(w, saveState(w));
      assert.equal(w.state.enemies[0].friendly, true);
      w.events.length = 0;
      assert.equal(command(w, { type: 'update', id: 'r' }), false);
      assert.deepEqual(said(w), ['That one already works for me.']);
    }
  }
});

test('Driver Update goes by the rules of the off switch', () => {
  // Not from the front of one that has seen him.
  const seen = arena((json) => json.entities.push(robot({ y: 6.5, facing: 180 }), robot({ id: 'backup', x: 17.5, y: 6.5 })));
  run(seen, 2.4);
  assert.equal(seen.state.enemies[0].state, 'alert');
  seen.events.length = 0;
  assert.equal(command(seen, { type: 'update', id: 'r' }), false);
  assert.deepEqual(said(seen), ['Not while it is looking at me.']);
  // The engagement is the off switch's, machine for machine.
  for (const kind of ['scout', 'enforcer', 'overseer', 'camera']) {
    const w = arena((json) => json.entities.push(robot({ kind, x: 12.5, y: 6.5, facing: 0 })));
    const e = w.state.enemies[0];
    assert.equal(canUpdate(e, w.state.player), canPlug(e, w.state.player), `${kind}: as the off switch would`);
    assert.equal(canUpdate(e, w.state.player), ENEMY[kind].plug === 'always');
  }
  // A camera is out of reach; a person takes no updates; a machine he cannot get to is not updated from afar.
  const w = arena((json) => {
    json.entities.push(robot({ kind: 'camera', id: 'cam', x: 12.5, y: 2.5 }), guard(), robot({ id: 'far', x: 25.5, y: 10.5, facing: 0 }));
  });
  w.state.enemies[1].state = 'looped';
  w.state.enemies[1].dur = 99;
  assert.equal(command(w, { type: 'update', id: 'cam' }), false);
  assert.equal(command(w, { type: 'update', id: 'g' }), false);
  assert.deepEqual(said(w), ['Out of reach. That one answers to a console, not to me.', 'She does not run on my chips.']);
  assert.ok(command(w, { type: 'update', id: 'far' }));
  step(w);
  assert.equal(w.state.enemies[2].friendly, false, 'he has to walk there first');
  assert.equal(w.state.player.cd.update, 0, 'and there is nothing to recharge');
  // An Overseer is too sharp to walk up to, until it is throttled.
  const o = arena((json) => json.entities.push(robot({ kind: 'overseer', x: 8.5, y: 6.5, facing: 0, route: [{ x: 8.5, y: 6.5 }, { x: 26.5, y: 6.5 }], loop: 'pingpong' })));
  const ov = o.state.enemies[0];
  assert.equal(command(o, { type: 'update', id: 'r' }), false);
  assert.deepEqual(said(o), ['Too sharp to walk up to. Throttle it first.']);
  assert.ok(command(o, { type: 'throttle', id: 'r' }));
  assert.ok(command(o, { type: 'update', id: 'r' }));
  run(o, 8);
  assert.equal(ov.friendly, true, 'throttled, it took the update');
  assert.equal(o.state.stats.spotted + o.state.stats.alarms, 0);
  // If the throttle runs out before he gets there, he gives it up.
  const late = arena((json) => json.entities.push(robot({ kind: 'overseer', x: 26.5, y: 6.5, facing: 0 })), { x: 2.5, y: 12.5 });
  assert.equal(command(late, { type: 'throttle', id: 'r' }), false, 'out of range of a throttle');
  late.state.enemies[0].throttleT = 1;
  assert.ok(command(late, { type: 'update', id: 'r' }));
  run(late, 3);
  assert.equal(late.state.player.intent, null);
  assert.equal(late.state.enemies[0].friendly, false);
});

test('an update drops what the machine was doing, the alarm it raised stands, and old saves keep their friends', () => {
  for (const state of ['investigate', 'hunt', 'search']) {
    const w = arena((json) => json.entities.push(robot({ facing: 0 })));
    const e = w.state.enemies[0];
    Object.assign(e, { state, detect: 0.8, vigilant: true, heard: 3, aimT: 1, tx: 20.5, ty: 6.5 });
    assert.ok(canUpdate(e, w.state.player), `${state}: it is not looking at him, so he may walk up to it`);
    makeFriendly(e);
    assert.equal(e.friendly, true);
    assert.equal(e.detect + e.aimT + e.heard, 0);
    assert.equal(e.vigilant, false);
    assert.ok(e.state === 'patrol' || e.state === 'return');
  }
  // One raises the alarm; he updates the other, which had come running. The alarm stands; the updated one is out of it.
  const w = arena((json) => json.entities.push(robot({ y: 6.5, facing: 180 }), robot({ id: 'backup', x: 17.5, y: 10.5, facing: 0 })));
  const [e, backup] = w.state.enemies;
  run(w, 2.4);
  assert.equal(w.state.stats.alarms, 1);
  assert.equal(backup.state, 'hunt');
  makeFriendly(backup);
  assert.ok(w.state.alarmT > 0, 'the alarm already raised stands');
  raiseAlarm(w, w.state.player.x, w.state.player.y, e);
  assert.equal(backup.state, 'patrol', 'it ignores a fresh radio call');
  // A quick save from when an update wore off: what was friendly then is friendly now.
  const old = JSON.parse(saveState(w));
  delete old.enemies[0].friendly;
  delete old.enemies[1].friendly;
  old.enemies[0].friendlyT = 0;
  old.enemies[1].friendlyT = 3.5;
  loadState(w, JSON.stringify(old));
  assert.equal(w.state.enemies[0].friendly, false);
  assert.equal(w.state.enemies[1].friendly, true);
  assert.equal('friendlyT' in w.state.enemies[1], false);
});

test('a guard holds her beat only after seeing the approach, until another order or the deadline', () => {
  const yard = () => arena((json) => {
    for (let j = 0; j < 12; j++) json.blocks[j] = json.blocks[j].slice(0, 6) + 'F' + json.blocks[j].slice(7);
    json.entities.push(guard({ x: 9.5, y: 2.5, route: [{ x: 9.5, y: 12.5 }] }), robot({ x: 2.5, y: 1.5, facing: 180 }));
  }, { x: 4.5, y: 2.5 });
  for (const order of ['gift', 'charm']) {
    const w = yard();
    const [g] = w.state.enemies;
    // Looking away, she takes a step on her route before she notices him.
    g.look = g.facing = 0;
    assert.ok(command(w, { type: order, id: g.id }));
    step(w);
    assert.ok(g.moving);
    g.look = g.facing = Math.PI;
    const y = g.y;
    run(w, 1);
    assert.equal(g.y, y);
    assert.equal(g.moving, false);
    assert.ok(Math.abs(Math.sin(g.look)) > 0.1, 'she turns as his path bends around the fence');
    // What is done from where he stands does not interrupt the walk; an order to do something else does.
    assert.ok(command(w, { type: 'throttle', id: 'r' }));
    assert.equal(w.state.player.intent && w.state.player.intent.id, g.id, 'a throttle on the way leaves him walking up to her');
    assert.ok(command(w, { type: 'stop' }));
    assert.equal(w.state.player.intent, null, 'any other order calls it off');
    assert.equal(w.state.player.path, null);
    w.state.player.x = 25.5;
    run(w, 1);
    assert.ok(g.y > y + 0.5);
  }
  const w = yard();
  const [g] = w.state.enemies;
  assert.ok(command(w, { type: 'gift', id: g.id }));
  run(w, SKILLS.charm.approachWait - 0.1);
  assert.equal(g.y, 2.5);
  run(w, 1);
  assert.equal(w.state.player.intent, null);
  assert.equal(w.state.player.ammo.gift, SKILLS.gift.ammo);
  assert.ok(g.y > 2.5 && g.detect > 0, 'she resumes walking and can notice him again');
});

test('both social skills explain a mechanical target and cost no box', () => {
  const w = arena((json) => json.entities.push(robot(), robot({ id: 'cam', kind: 'camera' })));
  for (const type of ['charm', 'gift']) for (const id of ['r', 'cam']) {
    w.events.length = 0;
    assert.equal(command(w, { type, id }), false);
    assert.deepEqual(said(w), ['Machines take drivers. This is for people.']);
    assert.equal(w.state.player.intent, null);
    assert.equal(w.state.player.ammo.gift, SKILLS.gift.ammo);
  }
});

test('a spy gives herself away only by taking photographs; a guard never does', () => {
  const beat = { route: [{ x: 9.5, y: 6.5, wait: 1 }, { x: 22.5, y: 6.5, wait: 1 }], loop: 'pingpong' };
  const snaps = (spy) => {
    const w = arena((json) => json.entities.push(guard({ spy, ...beat })));
    w.state.player.y = 12.5;
    w.state.player.x = 1.5;
    w.state.player.crouch = true;
    let n = 0;
    run(w, 60, (ev) => {
      if (ev.type === 'snap') n++;
    });
    return n;
  };
  assert.equal(snaps(false), 0);
  const n = snaps(true);
  assert.ok(n >= 3 && n <= 8, `${n} photographs in a minute`);
  // And nothing else about her says so: the same kind, the same uniform rule.
  const w = arena((json) => {
    json.entities.push(guard({ id: 'a' }));
    json.entities.push(guard({ id: 'b', spy: true, y: 9.5 }));
  });
  const [a, b] = w.state.enemies;
  assert.equal(a.kind, b.kind);
  assert.equal(b.revealed, false);
});

test('Eliezer against a person: no plug, no EMP, but she will read', () => {
  const w = arena((json) => json.entities.push(guard({ facing: 0 })), { who: 'eliezer' });
  assert.equal(command(w, { type: 'plug', id: 'g' }), false);
  assert.deepEqual(said(w), ['That is a person. There is no plug.']);
  w.events.length = 0;
  w.state.player.x = 4.5;
  assert.equal(command(w, { type: 'emp', id: 'g' }), false);
  assert.deepEqual(said(w), ['An EMP does nothing to a person.']);
  assert.equal(w.state.player.ammo.emp, SKILLS.emp.ammo);
});
