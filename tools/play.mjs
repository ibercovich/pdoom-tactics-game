#!/usr/bin/env node
// Play the game a few orders at a time, without a screen. Time only passes
// while orders are being carried out, so this is the game with a tactical
// pause between every decision. The session is kept in .play/<session>.json.
//
//   node tools/play.mjs new <level>          start a mission
//   node tools/play.mjs "<orders>"           give orders, let time run, see what happened
//   node tools/play.mjs look [radius]        the map again (no time passes); radius 0 shows all of it
//   node tools/play.mjs save <slot> | load <slot> | undo
//   node tools/play.mjs notes                the field notes shown so far, again
//   node tools/play.mjs shot <out.png> [zoom]   the current moment drawn by the real renderer (dev server must be up)
//   ... --session=<name>                     use another session (default "main")
//
// Orders are separated by semicolons and run one after another:
//   walk x y | sneak x y | run x y | go x y   move (go keeps the current stance)
//   crouch | stand | stop | wait <seconds>
//   plug <enemy> | emp <enemy> | clip x y | pad x y | pickup     (only the weapons this mission gives you: the YOU line lists them)
//   carry <enemy whose body it is> | drop | stash <container> | use <console or door>
// An order runs until it is done. Everything stops early, as a player would,
// when a machine starts to notice you, an alarm goes up or you are shot; put
// "!" in front of an order to carry on regardless. Stopping early only stops
// the clock: he is still walking where he was told until you say otherwise.
// The first time a kind of machine comes into view, or a weapon's moment comes,
// the clock stops and a FIELD NOTE says what it is and how it behaves.
//
// To watch a session in the browser: http://localhost:5180/?watch=main
//
// Reading the map (x runs right, y runs down; one character is one tile):
//   @ you        0-9 A-Z machines, numbered as in the list below the map (a number or an id names one in an order)
//   :  a machine sees anything here     .  it sees only a standing figure here
//   # B M L N H K J C X S ^  walls, buildings, containers, racks, cliffs: block movement and sight
//   T O R t                  trees, boulders, transformers: the same
//   x = v V + o q P          low cover (crates, barriers, cars, barrels): blocks movement; a crouching figure behind it is hidden
//   F G i n a                fence, glass, lamp, sign, antenna: block movement, not sight
//   b                        bush: walkable; crouched inside it you cannot be seen, nor can a body left there
//   ~ water   D closed door   _ open door   $ console or breaker   U dumpster
//   % body   * paperclip   & datapad   ! something to pick up

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createWorld, step, command, saveState, loadState } from '../src/sim/world.js';
import { ascii } from '../src/sim/debug.js';
import { isActive } from '../src/sim/ai.js';
import { ENEMY, SKILLS, hasSkill } from '../src/defs/units.js';
import { dueNotes } from '../src/sim/intro.js';
import { noteText } from '../src/defs/notes.js';
import { dist, toDeg } from '../src/sim/util.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const rest = args.filter((a) => !a.startsWith('--'));
const name = flags.session || 'main';
const dir = join(root, '.play');
const file = join(dir, `${name}.json`);
mkdirSync(dir, { recursive: true });

const loadLevel = (id) => JSON.parse(readFileSync(join(root, 'levels', `${id}.json`), 'utf8'));
function open() {
  if (!existsSync(file)) {
    console.error(`no session "${name}": start one with  node tools/play.mjs new <level>`);
    process.exit(1);
  }
  const ses = JSON.parse(readFileSync(file, 'utf8'));
  const w = createWorld(loadLevel(ses.level));
  loadState(w, ses.state);
  for (const k of (ses.known && ses.known.enemies) || []) known.enemies.add(k);
  for (const k of (ses.known && ses.known.weapons) || []) known.weapons.add(k);
  return { ses, w };
}
function store(ses, w) {
  ses.known = { enemies: [...known.enemies], weapons: [...known.weapons] };
  ses.state = saveState(w);
  ses.stamp = (ses.stamp || 0) + 1;
  writeFileSync(file, JSON.stringify(ses));
}

// What this session's player has been told about so far, and what is waiting to be printed.
const known = { enemies: new Set(), weapons: new Set() };
const pending = [];
/** A machine counts as in view when it is on the map that gets printed and not far off. */
const inView = (w) => (e) => {
  const p = w.state.player;
  return dist(e.x, e.y, p.x, p.y) <= 12 && Math.abs(e.y - p.y) <= 10;
};
/** Collect any notes that have come due. Returns whether there were any. */
function intros(w, reach = null) {
  const list = dueNotes(w, known, inView(w), reach);
  pending.push(...list);
  return list.length > 0;
}
const ORDER = { plug: 'plug <machine>', clip: 'clip x y', pad: 'pad x y (and "pickup" to take it back)', emp: 'emp <machine>' };
function printNotes(list, w) {
  // A machine's note compares it with what he carries; a weapon's, with the machines met so far.
  const p = w.state.player;
  const view = { enemies: known.enemies, weapons: new Set(Object.keys(SKILLS).filter((k) => hasSkill(p, k))) };
  for (const n of list) {
    const lines = noteText(n.kind, n.id, view);
    if (n.kind === 'weapon') lines.splice(2, 0, `In this tool the order is: ${ORDER[n.id]}`);
    console.log('\n' + lines.map((l, i) => (i ? '   | ' : '== FIELD NOTE · ') + l).join('\n'));
  }
  if (list.length) console.log('');
}

const DIRS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const arrow = (a) => DIRS[Math.round((((toDeg(a) % 360) + 360) % 360) / 45) % 8];

function report(w, radius = 15) {
  const s = w.state;
  const p = s.player;
  const view = radius > 0 ? { x0: Math.floor(p.x - radius * 1.25), x1: Math.ceil(p.x + radius * 1.25), y0: Math.floor(p.y - radius * 0.75), y1: Math.ceil(p.y + radius * 0.75) } : {};
  console.log(ascii(w, { ...view, legend: false }).split('\n').slice(0, -2).join('\n'));
  const inView = (x, y) => radius <= 0 || (Math.abs(x - p.x) <= radius * 1.25 + 1 && Math.abs(y - p.y) <= radius * 0.75 + 1);
  const hidden = p.crouch && w.level.hide[Math.floor(p.y) * w.W + Math.floor(p.x)];
  console.log(
    `YOU (${p.x.toFixed(1)},${p.y.toFixed(1)}) ${hidden ? 'hidden in a bush' : p.crouch ? 'crouched' : 'standing'} hp ${p.hp}/3` +
      `${p.carrying ? ' · carrying a body' : ''}${p.action ? ' · busy: ' + p.action.kind : ''}${p.path ? ' · walking' : ''}` +
      ' · carries: ' +
      [
        hasSkill(p, 'plug') && 'plug',
        hasSkill(p, 'clip') && `paperclip ${p.cd.clip > 0 ? 'in ' + p.cd.clip.toFixed(1) + 's' : 'ready'}`,
        hasSkill(p, 'pad') && `datapad ${p.padOut ? 'out' : p.cd.pad > 0 ? 'in ' + p.cd.pad.toFixed(1) + 's' : 'ready'}`,
        hasSkill(p, 'emp') && `EMP ${p.ammo.emp}`,
      ].filter(Boolean).join(', '),
  );
  const labels = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  s.enemies.forEach((e, n) => {
    if (e.state === 'off' && !ENEMY[e.kind].fixed) return; // its body is listed under THINGS
    if (!inView(e.x, e.y) && (e.state === 'patrol' || e.state === 'off')) return;
    const K = ENEMY[e.kind];
    const what = e.state === 'off' ? 'OFF' : `${e.state}${e.disabled ? ' (no power)' : ''}`;
    console.log(
      `  ${labels[n]} ${e.id} ${K.name} ${what} (${e.x.toFixed(1)},${e.y.toFixed(1)})` +
        (isActive(e) ? ` looks ${arrow(e.look)} ${e.moving ? 'walking ' + arrow(e.facing) : 'still'}${e.detect > 0 ? ' NOTICING ' + Math.round(e.detect * 100) + '%' : ''}${e.vigilant ? ' wary' : ''}` : '') +
        ` · ${dist(e.x, e.y, p.x, p.y).toFixed(1)} away`,
    );
  });
  const things = [];
  for (const d of s.devices) {
    if (!inView(d.x, d.y)) continue;
    things.push(d.type === 'door' ? `${d.id} door ${d.open ? 'open' : d.auto ? 'shut (machines only)' : d.remote ? 'shut (remote)' : d.requires && !s.flags[d.requires] ? 'locked' : 'shut'} (${d.x},${d.y})` : d.type === 'container' ? `${d.id} dumpster (${d.x},${d.y})` : `${d.id} "${d.label}"${d.used ? ' done' : ''} (${d.x},${d.y})`);
  }
  for (const b of s.bodies) if (!b.carried && !b.stashed && inView(b.x, b.y)) things.push(`body of ${b.src} (${b.x.toFixed(1)},${b.y.toFixed(1)})${b.found ? ' FOUND' : ''}`);
  for (const it of s.items) if (inView(it.x, it.y)) things.push(`${it.type === 'pickup' ? it.name + ' (walk over it to take it)' : it.type === 'pad' ? 'datapad' : 'paperclip'} (${it.x.toFixed(1)},${it.y.toFixed(1)})`);
  for (const z of w.level.zones) if (z.kind === 'exit' && inView(z.x + z.w / 2, z.y + z.h / 2)) things.push(`exit "${z.id}" (${z.x}..${z.x + z.w},${z.y}..${z.y + z.h})`);
  if (things.length) console.log('THINGS: ' + things.join(' · '));
  console.log('GOALS: ' + w.level.json.objectives.map((o) => `[${s.objectives[o.id] ? 'x' : ' '}] ${o.text}`).join('  ') + ` · alarms ${s.stats.alarms}, switched off ${s.stats.kills}, bodies found ${s.stats.bodiesFound}${s.alarmT > 0 ? ' · ALARM' : ''}`);
  if (s.status !== 'playing') console.log(`*** MISSION ${s.status.toUpperCase()} at ${s.t.toFixed(1)}s ***`);
}

function describe(ev, w) {
  switch (ev.type) {
    case 'say':
      return `${ev.who === 'hint' ? 'HINT' : 'ELIEZER'}: ${ev.text}`;
    case 'bark':
      return ev.text.length > 2 ? `${ev.id}: "${ev.text}"` : ev.kind === 'alert' ? `${ev.id} is ALERT (!)` : `${ev.id} is curious (?)`;
    case 'spotted':
      return `SPOTTED by ${ev.id}`;
    case 'alarm':
      return 'ALARM RAISED';
    case 'shot':
      return ev.emp ? 'you fire the EMP' : `${ev.from} SHOOTS you (hp ${w.state.player.hp})`;
    case 'objective':
      return `objective done: ${ev.text}`;
    case 'sfx':
      return { powerdown: 'a machine powers down', hack: 'console used', loop: 'a machine starts reading the datapad', lift: 'body lifted', drop: 'body put down', stash: 'body stashed', door: null, plug: null, throw: null, place: 'datapad placed', pickup: 'picked something up' }[ev.name] ?? null;
    case 'noise':
      return ev.kind === 'clip' ? 'the paperclip lands' : null;
    case 'won':
      return 'MISSION WON';
    case 'lost':
      return 'MISSION LOST';
    default:
      return null;
  }
}

/** Let time run until `done()` or trouble. Returns why it stopped. */
function runFor(w, done, maxSeconds, careful, log) {
  const s = w.state;
  const end = s.t + maxSeconds;
  let seenSince = null;
  let steps = 0;
  for (;;) {
    step(w);
    let trouble = null;
    for (const ev of w.events) {
      if (ev.type === 'noise' && ev.kind === 'steps') steps++;
      const text = describe(ev, w);
      if (text) log.push(`  ${s.t.toFixed(1).padStart(6)}  ${text}`);
      if (ev.type === 'spotted' || ev.type === 'alarm' || (ev.type === 'shot' && !ev.emp)) trouble = trouble || 'trouble';
    }
    w.events.length = 0;
    if (s.status !== 'playing') return 'the mission ended';
    const watcher = s.enemies.find((e) => e.sees && e.state !== 'alert');
    if (watcher) {
      if (seenSince === null) seenSince = s.t;
      if (careful && s.t - seenSince >= 0.2) {
        if (steps) log.push(`          (${steps} noisy footsteps)`);
        return `${watcher.id} is noticing you`;
      }
    } else seenSince = null;
    if (careful && trouble) return 'stopped: you are in trouble';
    if (intros(w) && careful) return 'something new: read the field note below';
    if (done()) break;
    if (s.t >= end) {
      if (steps) log.push(`          (${steps} noisy footsteps)`);
      return 'gave up waiting for it to finish';
    }
  }
  if (steps) log.push(`          (${steps} noisy footsteps)`);
  return null;
}

function orders(w, text) {
  const s = w.state;
  const log = [];
  const idle = () => !s.player.path && !s.player.action && !s.player.intent;
  let stopped = null;
  for (let raw of text.split(';').map((t) => t.trim()).filter(Boolean)) {
    const careful = !raw.startsWith('!');
    if (!careful) raw = raw.slice(1).trim();
    const [verb, a, b, c] = raw.split(/\s+/);
    const p = s.player;
    let ok = true;
    let wait = 60;
    // A machine can be named by its id or by its number on the map.
    const LABELS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const who = s.enemies.some((e) => e.id === a) ? a : a && a.length === 1 && s.enemies[LABELS.indexOf(a)] ? s.enemies[LABELS.indexOf(a)].id : a;
    const body = () => s.bodies.find((o) => o.src === who && !o.stashed) || s.bodies.find((o) => o.id === a);
    switch (verb) {
      case 'walk':
      case 'sneak':
      case 'run':
      case 'go':
        if (verb !== 'go' && !p.carrying) command(w, { type: 'crouch', on: verb === 'sneak' });
        ok = command(w, { type: 'move', x: +a, y: +b, run: verb === 'run' || c === 'run' });
        break;
      case 'crouch':
        ok = command(w, { type: 'crouch', on: true });
        break;
      case 'stand':
        ok = command(w, { type: 'crouch', on: false });
        break;
      case 'stop':
        ok = command(w, { type: 'stop' });
        break;
      case 'wait':
        stopped = runFor(w, () => false, +a || 1, careful, log);
        if (stopped === 'gave up waiting for it to finish') stopped = null;
        continue;
      case 'plug':
      case 'emp':
      case 'clip':
      case 'pad':
        if (!hasSkill(p, verb)) {
          log.push(`  ?? he does not carry that on this mission (${Object.keys(SKILLS).filter((k) => hasSkill(p, k)).join(', ')} only)`);
          ok = false;
          break;
        }
        intros(w, verb); // reaching for a weapon for the first time: its note comes up
        if (verb === 'clip' || verb === 'pad') ok = command(w, { type: verb, x: +a, y: +b });
        else {
          ok = command(w, { type: verb, id: who });
          if (!ok && !s.enemies.some((e) => e.id === who)) log.push(`  ?? there is no machine called "${a}"`);
        }
        break;
      case 'pickup': {
        const pad = s.items.find((it) => it.type === 'pad');
        ok = !!pad && command(w, { type: 'pickup', id: pad.id });
        if (!pad) log.push('  ?? pickup takes back a datapad you have put down; badges and the like are collected by walking over them');
        break;
      }
      case 'carry':
        ok = !!body() && command(w, { type: 'carry', id: body().id });
        break;
      case 'drop':
        ok = command(w, { type: 'drop' });
        break;
      case 'stash':
      case 'use':
        ok = command(w, { type: verb, id: a });
        break;
      default:
        log.push(`  ?? unknown order "${raw}"`);
        ok = false;
    }
    for (const ev of w.events) {
      const t = describe(ev, w);
      if (t) log.push(`  ${s.t.toFixed(1).padStart(6)}  ${t}`);
    }
    w.events.length = 0;
    if (!ok) {
      log.push(`  -- the game refused: ${raw}`);
      stopped = 'an order was refused';
      break;
    }
    stopped = runFor(w, idle, wait, careful, log);
    if (stopped) break;
  }
  return { log, stopped };
}

const [cmd, ...more] = rest;
if (cmd === 'new') {
  const w = createWorld(loadLevel(more[0]));
  const ses = { level: more[0], slots: {}, stamp: 0 };
  const log = [];
  runFor(w, () => true, 0.1, false, log);
  store(ses, w);
  console.log(`${w.level.json.title} (${w.level.json.source})\n${(w.level.json.briefing || []).join('\n')}\n`);
  if (log.length) console.log(log.join('\n'));
  printNotes(pending, w);
  report(w, +flags.radius || 15);
} else if (cmd === 'legend') {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
  console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
} else if (cmd === 'look') {
  const { w } = open();
  report(w, more[0] !== undefined ? +more[0] : 15);
} else if (cmd === 'notes') {
  const { w } = open();
  const all = [...[...known.enemies].map((id) => ({ kind: 'enemy', id })), ...[...known.weapons].map((id) => ({ kind: 'weapon', id }))];
  if (all.length) printNotes(all, w);
  else console.log('no field notes yet: they appear as you meet machines and reach for weapons');
} else if (cmd === 'save' || cmd === 'load' || cmd === 'undo') {
  const { ses, w } = open();
  const slot = cmd === 'undo' ? '_undo' : more[0] || 'quick';
  if (cmd === 'save') {
    ses.slots[slot] = ses.state;
    writeFileSync(file, JSON.stringify(ses));
    console.log(`saved "${slot}" at t=${w.state.t.toFixed(1)}`);
  } else {
    if (!ses.slots[slot]) {
      console.error(`no save "${slot}"`);
      process.exit(1);
    }
    loadState(w, ses.slots[slot]);
    store(ses, w);
    console.log(`loaded "${slot}"`);
    report(w, +flags.radius || 15);
  }
} else if (cmd === 'shot') {
  const { ses } = open();
  const q = `level=${ses.level}&state=.play/${name}.json&freeze=1&zoom=${more[1] || 1.3}`;
  const r = spawnSync('node', [join(root, 'tools', 'shot.mjs'), more[0] || 'play.png', q], { encoding: 'utf8' });
  console.log((r.stdout || '').split('\n').filter((l) => !l.includes('AudioContext')).join('\n').trim());
} else if (cmd) {
  const { ses, w } = open();
  if (w.state.status !== 'playing') {
    console.log(`the mission is over (${w.state.status}): load a save, undo, or start a new one`);
    process.exit(0);
  }
  ses.slots._undo = ses.state;
  const t0 = w.state.t;
  const { log, stopped } = orders(w, rest.join(' '));
  store(ses, w);
  console.log(`[${t0.toFixed(1)}s → ${w.state.t.toFixed(1)}s]`);
  if (log.length) console.log(log.join('\n'));
  if (stopped) console.log(`!! ${stopped}`);
  // Stopping early stops the clock, not him: say so, since it is easy to take for a refusal.
  const pl = w.state.player;
  const doing = pl.action ? pl.action.kind : pl.intent ? pl.intent.kind : pl.path ? 'walking' : null;
  const committed = pl.action && !pl.action.cancel;
  if (stopped && doing && w.state.status === 'playing') console.log(`   (he is still at it: ${doing}. "!wait 1" lets it go on${committed ? '; it is too far along to call off' : ', "stop" calls it off'})`);
  printNotes(pending, w);
  report(w, +flags.radius || 15);
} else {
  console.error('usage: node tools/play.mjs new <level> | "<orders>" | look [radius] | save <slot> | load <slot> | undo | shot <out.png> [zoom]');
  process.exit(2);
}
