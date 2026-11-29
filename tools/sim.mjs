#!/usr/bin/env node
// Play a level without a screen.
//
//   node tools/sim.mjs <level> [--script=walk] [--until=SECONDS] [--every=SECONDS]
//                      [--events] [--view=x0,y0,x1,y1] [--quiet]
//
// <level> is a level id (levels/<id>.json) or a path. With --script the level's
// script levels/<id>.<script>.js is played; without, the player stands still.
// --until stops the clock at that time and prints the map; --every prints the
// map at that interval; --events prints everything that happened.

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWorld } from '../src/sim/world.js';
import { runScript } from '../src/sim/driver.js';
import { ascii } from '../src/sim/debug.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => {
  const [k, v] = a.slice(2).split('=');
  return [k, v ?? true];
}));
const [name] = args.filter((a) => !a.startsWith('--'));
if (!name) {
  console.error('usage: node tools/sim.mjs <level> [--script=walk] [--until=s] [--every=s] [--events] [--view=x0,y0,x1,y1]');
  process.exit(2);
}
const file = existsSync(name) ? resolve(name) : join(root, 'levels', `${name}.json`);
const json = JSON.parse(readFileSync(file, 'utf8'));
const w = createWorld(json);
const view = flags.view ? Object.fromEntries(String(flags.view).split(',').map((v, i) => [['x0', 'y0', 'x1', 'y1'][i], +v])) : {};

let script = function* idle() {
  for (;;) yield;
};
if (flags.script) {
  const sf = file.replace(/\.json$/, `.${flags.script}.js`);
  script = (await import(pathToFileURL(sf).href)).default;
}
const until = flags.until ? +flags.until : Infinity;
const every = flags.every ? +flags.every : 0;
let nextPrint = every;
const res = runScript(w, script, {
  maxTime: Math.min(until, 1800),
  onTick(world) {
    if (every && world.state.t >= nextPrint) {
      nextPrint += every;
      console.log(ascii(world, view) + '\n');
    }
  },
});
if (flags.events) {
  for (const ev of res.log) {
    if (ev.type === 'noise' && ev.kind === 'steps') continue;
    const { t, type, ...rest } = ev;
    console.log(`${String(t).padStart(7)}  ${type.padEnd(10)} ${JSON.stringify(rest)}`);
  }
}
if (!flags.quiet) console.log(ascii(w, view));
console.log(`\n${res.status.toUpperCase()} at t=${res.t.toFixed(1)}s${res.error ? ' · SCRIPT ERROR: ' + res.error : ''}${res.finished ? ' · script finished' : ''}`);
console.log('stats', JSON.stringify(w.state.stats));
process.exit(res.error ? 1 : 0);
