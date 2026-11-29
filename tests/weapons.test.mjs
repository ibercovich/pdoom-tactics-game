// Weapons are handed out mission by mission, and the field notes come up when
// they make sense: a machine when one of its kind is first in view, a weapon
// when its moment comes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankLevel, validateLevel } from '../src/sim/level.js';
import { createWorld, step, command, saveState, loadState } from '../src/sim/world.js';
import { dueNotes } from '../src/sim/intro.js';
import { SKILLS, hasSkill } from '../src/defs/units.js';

function arena(edit = () => {}, player = {}) {
  const json = blankLevel(26, 14, 'c');
  json.id = 'arena';
  json.entities = [{ id: 'player', type: 'player', x: 2.5, y: 6.5, facing: 0, ...player }];
  edit(json);
  return createWorld(json);
}
function run(w, seconds, onEvent) {
  for (let n = 0; n < seconds * 60 && w.state.status === 'playing'; n++) {
    step(w);
    for (const ev of w.events) if (onEvent) onEvent(ev);
    w.events.length = 0;
  }
}
const guard = (extra = {}) => ({ id: 'g', type: 'enemy', kind: 'scout', x: 12.5, y: 6.5, facing: 0, sweep: 0, ...extra });
const level = (id) => JSON.parse(readFileSync(new URL(`../levels/${id}.json`, import.meta.url), 'utf8'));

test('a level that lists no weapons gives him all four; one that lists some gives only those', () => {
  const all = arena();
  for (const k of Object.keys(SKILLS)) assert.ok(hasSkill(all.state.player, k), k);
  const some = arena(() => {}, { skills: ['plug', 'clip'] });
  assert.deepEqual(some.state.player.skills, { plug: true, clip: true, pad: false, emp: false });
  assert.ok(!hasSkill(some.state.player, 'pad') && !hasSkill(some.state.player, 'emp'));
  // It is part of the state, so it survives a save.
  const again = arena(() => {}, { skills: ['plug', 'clip'] });
  loadState(again, saveState(some));
  assert.deepEqual(again.state.player.skills, some.state.player.skills);
  // A state saved before weapons could be held back has no list: all of them.
  delete again.state.player.skills;
  assert.ok(hasSkill(again.state.player, 'emp'));
});

test('an order for a weapon he does not carry is refused', () => {
  const w = arena((json) => json.entities.push(guard()), { skills: ['plug'] });
  assert.equal(command(w, { type: 'clip', x: 8.5, y: 6.5 }), false, 'no paperclips');
  assert.equal(command(w, { type: 'pad', x: 3.5, y: 6.5 }), false, 'no datapad');
  assert.equal(command(w, { type: 'emp', id: 'g' }), false, 'no EMP');
  assert.equal(command(w, { type: 'plug', id: 'g' }), true, 'the off switch he has');
  run(w, 12);
  assert.equal(w.state.enemies[0].state, 'off');
  assert.equal(w.state.items.length, 0, 'nothing was thrown or put down');
});

test('a level cannot list a weapon that does not exist', () => {
  const json = blankLevel(12, 12, 'c');
  json.entities = [
    { id: 'player', type: 'player', x: 2.5, y: 6.5, skills: ['plug', 'laser'] },
    { id: 'z', type: 'zone', x: 1, y: 1, w: 2, h: 2, teach: 'banana' },
  ];
  const { errors } = validateLevel(json);
  assert.ok(errors.some((e) => e.includes('laser')), errors.join('; '));
  assert.ok(errors.some((e) => e.includes('banana')), errors.join('; '));
});

test('the missions hand the weapons out one at a time', () => {
  const carried = (id) => level(id).entities.find((e) => e.type === 'player').skills;
  assert.deepEqual(carried('stumbling-agents'), ['plug', 'clip']);
  assert.deepEqual(carried('trillion-dollar-cluster'), ['plug', 'clip', 'pad']);
  assert.deepEqual(carried('covert-ai-projects'), ['plug', 'clip', 'pad', 'emp']);
  // No hint talks about a weapon the mission does not give him.
  const words = { pad: /datapad|press d\b/i, emp: /\bemp\b|press f\b/i, clip: /paperclip|press s\b/i };
  for (const id of ['stumbling-agents', 'trillion-dollar-cluster']) {
    const L = level(id);
    const has = new Set(carried(id));
    for (const e of L.entities) {
      const text = [e.say, ...(e.actions || []).map((a) => a.text)].filter(Boolean).join(' ');
      for (const [k, re] of Object.entries(words)) if (!has.has(k)) assert.ok(!re.test(text), `${id} ${e.id} talks about the ${k}: "${text}"`);
    }
    for (const b of L.bonus || []) assert.ok(b.type !== 'noEmp' || has.has('emp'), `${id}: a bonus about a weapon he does not carry`);
  }
});

test('a Stumbler goes to a paperclip it sees lying there, though it never heard it land', () => {
  // The guard starts far out of earshot of the paperclip, then walks toward it.
  const w = arena((json) => json.entities.push(guard({ x: 22.5, facing: 180, route: [{ x: 22.5, y: 6.5 }, { x: 12.5, y: 6.5, wait: 30 }], loop: 'pingpong' })));
  w.state.player.y = 12.5;
  w.state.player.crouch = true;
  w.state.items.push({ id: 'clipX', type: 'clip', x: 8.5, y: 6.5, t: 0 });
  let got = false;
  run(w, 20, (ev) => {
    if (ev.type === 'bark' && ev.text === '+1 paperclip') got = true;
  });
  assert.ok(got, 'it collected the paperclip');
  assert.ok(!w.state.items.some((it) => it.type === 'clip'));
});

test('an Enforcer walks past a paperclip lying there', () => {
  const w = arena((json) => json.entities.push(guard({ kind: 'enforcer', x: 22.5, facing: 180, route: [{ x: 22.5, y: 6.5 }, { x: 12.5, y: 6.5, wait: 30 }], loop: 'pingpong' })));
  w.state.player.y = 12.5;
  w.state.player.crouch = true;
  w.state.items.push({ id: 'clipX', type: 'clip', x: 8.5, y: 6.5, t: 0 });
  run(w, 14);
  assert.equal(w.state.enemies[0].state, 'patrol');
  assert.ok(w.state.items.some((it) => it.type === 'clip'), 'the paperclip is still there');
});

test('field notes: a machine is due when one of its kind is first in view', () => {
  const w = arena((json) => {
    json.entities.push(guard({ x: 20.5 }));
    json.entities.push(guard({ id: 'c', kind: 'camera', x: 20.5, y: 2.5 }));
  });
  const known = { enemies: new Set(), weapons: new Set() };
  assert.deepEqual(dueNotes(w, known, () => false), [], 'nothing in view, nothing said, weapons included');
  const first = dueNotes(w, known, (e) => e.kind === 'scout');
  assert.deepEqual(first[0], { kind: 'enemy', id: 'scout' });
  assert.deepEqual(first.slice(1).map((n) => n.id), ['plug'], 'with the first machine comes the off switch, not four notes in a row');
  assert.deepEqual(dueNotes(w, known, () => false, 'emp'), [{ kind: 'weapon', id: 'emp' }], 'the rest come when he reaches for them');
  assert.deepEqual(dueNotes(w, known, (e) => e.kind === 'scout'), [], 'only once');
  assert.deepEqual(dueNotes(w, known, () => true), [{ kind: 'enemy', id: 'camera' }]);
  // A machine that is switched off introduces nothing.
  const w2 = arena((json) => json.entities.push(guard()));
  w2.state.enemies[0].state = 'off';
  assert.deepEqual(dueNotes(w2, { enemies: new Set(), weapons: new Set() }, () => true), []);
});

test('field notes: a weapon a zone teaches waits for that zone, or for him to reach for it', () => {
  const make = () =>
    arena((json) => {
      json.entities.push(guard({ x: 20.5 }));
      json.entities.push({ id: 'z', type: 'zone', x: 8, y: 4, w: 4, h: 5, teach: 'clip' });
    }, { skills: ['plug', 'clip'] });
  let w = make();
  const known = { enemies: new Set(), weapons: new Set() };
  assert.deepEqual(dueNotes(w, known, () => true).map((n) => n.id), ['scout', 'plug'], 'the paperclip is held for its zone; weapons he does not carry are never mentioned');
  assert.deepEqual(dueNotes(w, known, () => true), []);
  w.state.player.x = 9.5;
  assert.deepEqual(dueNotes(w, known, () => true), [{ kind: 'weapon', id: 'clip' }], 'in the zone');
  // Reaching for it early brings it up early, even before any machine is met.
  w = make();
  const fresh = { enemies: new Set(), weapons: new Set() };
  assert.deepEqual(dueNotes(w, fresh, () => false, 'clip'), [{ kind: 'weapon', id: 'clip' }]);
  assert.deepEqual(dueNotes(w, fresh, () => false, 'clip'), []);
});

test('mission 1 teaches the paperclip where the patrol is, and both its weapons get a note on the way', () => {
  const w = createWorld(level('stumbling-agents'));
  const known = { enemies: new Set(), weapons: new Set() };
  const near = (e) => Math.hypot(e.x - w.state.player.x, e.y - w.state.player.y) < 12;
  const seen = [];
  const at = (x, y) => {
    w.state.player.x = x;
    w.state.player.y = y;
    seen.push(...dueNotes(w, known, near).map((n) => n.id));
  };
  at(2.5, 30.5);
  assert.deepEqual(seen, [], 'nothing at the start: no machine is near yet');
  at(8.5, 23.5);
  assert.deepEqual(seen, ['scout', 'plug']);
  at(14.5, 17.5);
  assert.deepEqual(seen, ['scout', 'plug', 'clip']);
  at(33.5, 15.5);
  assert.ok(seen.includes('camera'));
  assert.ok(!seen.includes('pad') && !seen.includes('emp'));
});

test('an EMP round reaches a camera mounted in a wall, from in front of it and at range', () => {
  // A wall across the arena with a camera in its south face, looking south.
  const make = (py) => {
    const w = arena((json) => {
      for (let i = 4; i < 20; i++) json.blocks[4] = json.blocks[4].slice(0, i) + '#' + json.blocks[4].slice(i + 1);
      json.entities.push({ id: 'cam', type: 'enemy', kind: 'camera', x: 12.5, y: 4.9, facing: 90, sweep: 0 });
    });
    w.state.player.x = 16.5; // off to one side, out of its cone
    w.state.player.y = py;
    w.state.player.crouch = true;
    return w;
  };
  const front = make(9.5);
  const from = { x: front.state.player.x, y: front.state.player.y };
  assert.ok(command(front, { type: 'emp', id: 'cam' }));
  run(front, 3);
  assert.equal(front.state.enemies[0].state, 'off', 'the camera is out');
  assert.equal(front.state.player.ammo.emp, SKILLS.emp.ammo - 1);
  assert.ok(Math.hypot(front.state.player.x - from.x, front.state.player.y - from.y) < 0.2, 'and he fired from where he stood');
  // From behind its wall there is no shot, and he says so: he does not walk off to find one.
  const behind = make(2.5);
  let said = '';
  assert.equal(command(behind, { type: 'emp', id: 'cam' }), false);
  for (const ev of behind.events) if (ev.type === 'say') said = ev.text;
  assert.equal(said, 'No clear shot from here.');
  run(behind, 1.5);
  assert.equal(behind.state.enemies[0].state, 'patrol');
  assert.equal(behind.state.player.ammo.emp, SKILLS.emp.ammo, 'no round spent');
  assert.ok(Math.abs(behind.state.player.y - 2.5) < 0.01, 'and he has not moved');
  // Out of range is refused the same way.
  const far = make(9.5);
  far.state.player.x = 24.5;
  assert.equal(command(far, { type: 'emp', id: 'cam' }), false);
});

test('the mission that adds one weapon introduces it at once; nothing else is piled on', () => {
  // Someone who has played mission 1 starts mission 2: the datapad is the one new thing.
  const w = createWorld(level('trillion-dollar-cluster'));
  const known = { enemies: new Set(['scout', 'camera']), weapons: new Set(['plug', 'clip']) };
  assert.deepEqual(dueNotes(w, known, () => false), [{ kind: 'weapon', id: 'pad' }]);
  // Someone who starts on mission 3 knowing nothing: one machine and the off switch, then nothing until asked.
  const w3 = createWorld(level('covert-ai-projects'));
  const fresh = { enemies: new Set(), weapons: new Set() };
  assert.deepEqual(dueNotes(w3, fresh, (e) => e.kind === 'scout').map((n) => n.id), ['scout', 'plug']);
  assert.deepEqual(dueNotes(w3, fresh, (e) => e.kind === 'scout'), []);
});

test('he goes back to a crouch when he puts a body down, if he was crouched when he lifted it', () => {
  const w = arena((json) => json.entities.push(guard({ x: 6.5, facing: 0 })));
  const p = w.state.player;
  command(w, { type: 'crouch', on: true });
  command(w, { type: 'plug', id: 'g' });
  run(w, 6);
  assert.equal(w.state.enemies[0].state, 'off');
  command(w, { type: 'carry', id: w.state.bodies[0].id });
  run(w, 3);
  assert.ok(p.carrying && !p.crouch, 'he stands to carry');
  command(w, { type: 'drop' });
  run(w, 1);
  assert.ok(!p.carrying && p.crouch, 'and is low again once it is down');
});

test('a paperclip aimed at something solid says, once, that it will land beside it', () => {
  const w = arena((json) => {
    json.blocks[6] = json.blocks[6].slice(0, 8) + 'X' + json.blocks[6].slice(9);
  });
  const hints = [];
  const note = () => {
    for (const ev of w.events) if (ev.type === 'say' && ev.who === 'hint') hints.push(ev.text);
    w.events.length = 0;
  };
  assert.ok(command(w, { type: 'clip', x: 8.5, y: 6.5 }));
  note();
  run(w, 5);
  assert.ok(command(w, { type: 'clip', x: 8.5, y: 6.5 }));
  note();
  assert.equal(hints.length, 1);
  assert.match(hints[0], /nearest open ground/);
});

test('putting the datapad down can be called off', () => {
  const w = arena();
  assert.ok(command(w, { type: 'pad', x: 3.5, y: 6.5 }));
  for (let n = 0; n < 60 && !w.state.player.action; n++) step(w);
  assert.equal(w.state.player.action.kind, 'pad');
  assert.ok(command(w, { type: 'stop' }), 'stop is taken');
  run(w, 2);
  assert.equal(w.state.items.length, 0, 'and no datapad is left lying there');
});

test('a machine says "?" once when its attention is caught, not on every glimpse', () => {
  const w = arena((json) => json.entities.push(guard({ x: 12.5, facing: 180 })));
  let barks = 0;
  // Running back and forth at the edge of its hearing: one thing to wonder about.
  command(w, { type: 'move', x: 6.5, y: 12.5, run: true });
  run(w, 2, (ev) => {
    if (ev.type === 'bark' && ev.kind === 'curious') barks++;
  });
  command(w, { type: 'move', x: 2.5, y: 12.5, run: true });
  run(w, 2, (ev) => {
    if (ev.type === 'bark' && ev.kind === 'curious') barks++;
  });
  assert.ok(barks <= 2, `${barks} "?" in four seconds`);
});
