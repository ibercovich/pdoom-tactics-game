import test from 'node:test';
import assert from 'node:assert/strict';
import { blankLevel, validateLevel } from '../src/sim/level.js';
import { createWorld, command, step, saveState, loadState } from '../src/sim/world.js';
import { forecast } from '../src/sim/forecast.js';
import { squad } from '../src/sim/squad.js';

function arena() {
  const l = blankLevel(30, 20);
  l.entities.push({ type:'player', id:'runner', who:'daniel', x:12.5, y:12.5 },
    { type:'player', id:'vendor', who:'jensen', x:25.5, y:15.5 });
  return l;
}
const run = (w, seconds) => { for (let i = 0; i < 60 * seconds; i++) step(w); };

test('switching preserves orders, pose, inventory and selection across a save', () => {
  const w = createWorld(arena());
  command(w, {type:'crouch'});
  command(w, {type:'move', x:6.5, y:2.5});
  command(w, {type:'select', who:'daniel'});
  command(w, {type:'slow'});
  run(w, 1);
  const save = saveState(w);
  run(w, 5);
  const later = saveState(w);
  loadState(w, save);
  run(w, 5);
  assert.equal(saveState(w), later);
  const [e,d,j] = squad(w.state);
  assert.equal(w.state.player, d);
  assert.equal(e.x, 6.5);
  assert.ok(e.crouch && !e.path);
  assert.equal(j.x, 25.5);
  assert.ok(d.cd.slow > 0);
  assert.throws(() => loadState(w, JSON.stringify({...w.state,stamp:'2:old'})));
});

test('a watcher targets, shoots and kills an unselected man and the forecast locates him', () => {
  const l = arena();
  l.entities.push({type:'enemy', kind:'enforcer', id:'eye', x:10.5,y:12.5, facing:0});
  const w = createWorld(l);
  const f = forecast(w);
  assert.equal(f.seenWho, 'daniel');
  assert.equal(f.seenX,12.5);
  run(w, 8);
  assert.equal(w.state.casualty, 'daniel');
  assert.equal(w.state.status, 'lost');
  assert.equal(w.state.player.hp, 3);
  assert.equal(w.state.stats.alarms,1);
});

test('owned consoles, flags and exits require their character, even when off screen', () => {
  const l = arena();
  l.entities.push({type:'terminal',id:'lever',owner:'daniel',x:13.5,y:12.5,duration:1,actions:[{do:'flag',id:'on'}]},
    {type:'zone',kind:'exit',id:'exit',owner:'jensen',x:24,y:14,w:3,h:3});
  l.objectives=[{id:'on',type:'flag',owner:'daniel'},{id:'out',type:'reach',zone:'exit',requires:['on']}];
  const w = createWorld(l);
  assert.equal(command(w,{type:'use',id:'lever'}),false);
  command(w,{type:'select',who:'daniel'});
  command(w,{type:'use',id:'lever'});
  command(w,{type:'select',who:'eliezer'});
  run(w,2);
  assert.equal(w.state.status,'won');
  l.entities[1].who='jensen';
  assert.ok(validateLevel(l).errors.length);
});

test('the escort follows through corners and covers a guest, while a loaded Jensen is arrested', () => {
  const l = arena();
  l.entities[2].honeypot = true;
  l.entities.push({type:'enemy',kind:'official',id:'port',x:21.5,y:15.5,facing:0,sweep:0},
    {type:'terminal',id:'box',look:'gpu',owner:'jensen',x:26.5,y:15.5,duration:0.1,actions:[]});
  const w = createWorld(l);
  command(w,{type:'select',who:'jensen'});
  const p = w.state.player;
  command(w,{type:'move',x:25.5,y:16.5});
  run(w,3);
  assert.ok(Math.hypot(p.handler.x-p.x,p.handler.y-p.y) < 1);
  assert.equal(w.state.stats.spotted,0);
  for (const type of ['gift','charm','update','throttle']) assert.equal(command(w,{type,id:'port'}),false);
  command(w,{type:'use',id:'box'});
  run(w,1);
  assert.equal(p.cargo,'box');
  assert.equal(command(w,{type:'crouch'}),false);
  command(w,{type:'select',who:'eliezer'});
  run(w,10);
  assert.equal(w.state.reason,'arrest');
  assert.equal(w.state.casualty,'jensen');
  assert.equal(w.state.stats.hits,0);
});

test('two physical loads fill one hold and a lifted case cannot be counted twice', () => {
  const l=arena();
  for (const [id,x,look] of [['left',24.5,'gpu'],['right',26.5,'gpu'],['hold',25.5,'freight']])
    l.entities.push({type:'terminal',id,x,y:16.5,look,owner:'jensen',quota:2,duration:0.1,actions:[{do:'flag',id}]});
  const w=createWorld(l);
  command(w,{type:'select',who:'jensen'});
  const use=id=>{assert.ok(command(w,{type:'use',id}));run(w,3)};
  use('left');
  assert.equal(command(w,{type:'use',id:'right'}),false);
  use('hold');
  assert.equal(w.state.flags.hold,undefined);
  assert.equal(command(w,{type:'use',id:'left'}),false);
  use('right');
  use('hold');
  assert.deepEqual(w.state.devices.at(-1).loads,['left','right']);
  assert.equal(w.state.flags.hold,true);
});

test('the buffer crosses even after isolation, and each missed deadline can end the night', () => {
  const l = arena();
  l.transfer = {pieces: 3, interval: 1, next: 4, isolate: 'isolated'};
  l.deadline = 6;
  const missedCopy = createWorld(l);
  run(missedCopy, 5);
  assert.equal(missedCopy.state.sent, 3);
  assert.equal(missedCopy.state.reason, 'checkpoint');

  const missedTide = createWorld(l);
  missedTide.state.flags.isolated = true;
  run(missedTide, 7);
  assert.equal(missedTide.state.sent, 3);
  assert.equal(missedTide.state.status, 'lost');
  assert.equal(missedTide.state.reason, 'tide');
});

test('the freight walk uses the escort in torchlight and avoids even a single glimpse', async () => {
  const file = new URL('../levels/china-steals-agent-2.json', import.meta.url);
  const {readFileSync} = await import('node:fs');
  const {runScript} = await import('../src/sim/driver.js');
  const {seeLevel} = await import('../src/sim/vision.js');
  const {default: walk} = await import('../levels/china-steals-agent-2.walk.js');
  const w = createWorld(JSON.parse(readFileSync(file)));
  const operators = new Set();
  let escorted = 0;
  const result = runScript(w, walk, {onTick() {
    const s = w.state;
    operators.add(s.player.who);
    for (const e of s.enemies) assert.ok(!e.sees, `${e.id} saw ${e.target} at ${s.t}`);
    const guest = squad(s).find(p => p.handler);
    if (!guest.run && !guest.crouch && !guest.cargo &&
        s.enemies.some(e => e.kind === 'official' && seeLevel(w, e, guest.x, guest.y))) escorted++;
  }});
  assert.equal(result.status, 'won');
  assert.equal(operators.size, 3);
  assert.ok(escorted > 60, 'the host walks Jensen past a torch');
  assert.ok(result.t >= 360 && result.t <= 720);
  assert.equal(w.state.devices.find(d => d.look === 'freight').loads.length, 3);
  assert.equal(w.state.stats.shots, 0);
});

test('the level checker uses the assigned member’s starting bank', async () => {
  const {checkLevel} = await import('../src/sim/check.js');
  const l = arena();
  l.blocks = l.blocks.map(row => row.slice(0, 10) + '#' + row.slice(11));
  l.entities.push({id:'switch', type:'terminal', owner:'daniel', x:20.5, y:12.5, actions:[]});
  assert.deepEqual(checkLevel(l).errors, []);
  l.entities.at(-1).owner = 'eliezer';
  assert.ok(checkLevel(l).errors.some(e => e.includes('cannot be reached by eliezer')));
});

test('an official follows and reports an unselected Daniel, without arresting or shooting him', () => {
  const l = arena();
  l.entities.push({id:'port', type:'enemy', kind:'official', x:10.5, y:12.5, facing:0, sweep:0});
  const w = createWorld(l);
  run(w, 10);
  assert.equal(w.state.status, 'playing');
  assert.equal(w.state.enemies[0].target, 'daniel');
  assert.equal(w.state.enemies[0].state, 'alert');
  assert.equal(w.state.stats.alarms, 1);
  assert.equal(w.state.stats.hits, 0);
});

test('fieldcraft arrives under the selected character and stays learned on switching back', async () => {
  const {dueNotes} = await import('../src/sim/intro.js');
  const l = arena();
  l.entities[2].honeypot = true;
  l.entities.push({id:'stack', type:'terminal', look:'gpu', x:24.5, y:15.5, actions:[]});
  const w = createWorld(l);
  const known = {enemies:new Set(), weapons:new Set(), field:new Set()};
  const due = () => dueNotes(w, known, () => true).filter(n => n.kind === 'field').map(n => n.id);
  assert.deepEqual(due(), ['squad']);
  command(w, {type:'select', who:'jensen'});
  assert.deepEqual(due(), ['handler', 'cargo']);
  command(w, {type:'select', who:'eliezer'});
  command(w, {type:'select', who:'jensen'});
  assert.deepEqual(due(), []);
});

test('playtest fixes: a return counts only while he is there; an order he cannot give says why', async () => {
  const fs = await import('node:fs');
  const { createWorld: create, command: cmd, step: tick } = await import('../src/sim/world.js');
  const L = JSON.parse(fs.readFileSync(new URL('../levels/china-steals-agent-2.json', import.meta.url), 'utf8'));
  const w = create(L);
  const s = w.state;
  const team = [s.player, ...s.others];
  const said = () => w.events.filter((e) => e.type === 'say').map((e) => e.text);
  // Eliezer's case is Jensen's: the refusal names whose it is and how to switch.
  const eli = team.find((p) => p.who === 'eliezer');
  if (s.player.who !== 'eliezer') cmd(w, { type: 'select', who: 'eliezer' });
  w.events.length = 0;
  assert.equal(cmd(w, { type: 'use', id: 'westCase' }), false);
  assert.ok(said().some((t) => /Jensen's to do\. Press \d/.test(t)), said().join(' / '));
  // A case in his hands: skills are refused with a reason.
  cmd(w, { type: 'select', who: 'jensen' });
  w.state.player.cargo = 'westCase';
  w.events.length = 0;
  assert.equal(cmd(w, { type: 'throttle', id: w.state.enemies[0].id }), false);
  assert.ok(said().some((t) => /no skills until it is aboard/.test(t)));
  w.state.player.cargo = null;
  // The harbour chain says what it is waiting for.
  assert.ok(L.entities.find((e) => e.id === 'chain').needs.includes('all three cases'));
  // The return to the steps: done while he stands there, undone when he walks off.
  const zone = w.level.zones.find((z) => z.id === 'steps');
  const ret = L.objectives.find((o) => o.type === 'reach');
  for (const r of ret.requires || []) s.objectives[r] = true;
  Object.assign(eli, { x: zone.x + 1.5, y: zone.y + 1.5, path: null, intent: null });
  tick(w);
  assert.equal(s.objectives[ret.id], true, 'there: done');
  Object.assign(eli, { x: zone.x + zone.w + 6.5, y: zone.y - 4.5 });
  tick(w);
  assert.equal(!!s.objectives[ret.id], false, 'gone again: not done');
  assert.notEqual(s.status, 'won');
});
