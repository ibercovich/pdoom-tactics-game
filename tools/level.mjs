#!/usr/bin/env node
// Level tool.
//
//   node tools/level.mjs check [id ...]     validate levels (all when none named)
//   node tools/level.mjs map <id>           draw a level as text, with its entities
//   node tools/level.mjs gen <id> [--force] build levels/<id>.json from tools/gen/<id>.mjs
//   node tools/level.mjs index              rewrite levels/index.json from the level files
//
// `gen` refuses to overwrite an existing level unless --force is given, because
// the editor's saved work lives in the JSON.

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serializeLevel } from '../src/sim/level.js';
import { checkLevel } from '../src/sim/check.js';
import { createWorld } from '../src/sim/world.js';
import { ascii } from '../src/sim/debug.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const levelsDir = join(root, 'levels');
const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const names = rest.filter((a) => !a.startsWith('--'));
const load = (id) => JSON.parse(readFileSync(join(levelsDir, `${id}.json`), 'utf8'));
const allIds = () => readdirSync(levelsDir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.replace(/\.json$/, ''));

function check(id) {
  const json = load(id);
  const { errors, warnings } = checkLevel(json);
  const tag = errors.length ? 'FAIL' : warnings.length ? 'ok (warnings)' : 'ok';
  console.log(`${id}: ${tag} · ${json.width}x${json.height} · ${json.entities.length} entities`);
  for (const e of errors) console.log(`  error: ${e}`);
  for (const wn of warnings) console.log(`  warning: ${wn}`);
  return errors.length === 0;
}

function writeIndex(changed) {
  const prev = existsSync(join(levelsDir, 'index.json')) ? JSON.parse(readFileSync(join(levelsDir, 'index.json'), 'utf8')) : { levels: [] };
  const order = prev.levels.map((l) => l.id);
  const ids = allIds().sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const levels = ids.map((id) => {
    const old = prev.levels.find(l => l.id === id);
    if (old && changed && !changed.includes(id)) return old;
    const j = load(id);
    const crew = j.entities.filter(e => e.type === 'player').map(e => e.who || 'eliezer');
    const who = crew[0];
    return { id, title: j.title, source: j.source, blurb: j.blurb, ...(crew.length > 1 ? {crew} : {}), ...(who && who !== 'eliezer' ? { who } : {}), ...(j.art ? { art: j.art } : {}) };
  });
  writeFileSync(join(levelsDir, 'index.json'), JSON.stringify({ levels, upcoming: prev.upcoming || [] }, null, 2) + '\n');
  console.log(`index: ${ids.join(', ')}`);
}

if (cmd === 'check') {
  const ids = names.length ? names : allIds();
  const ok = ids.map(check).every(Boolean);
  process.exit(ok ? 0 : 1);
} else if (cmd === 'map') {
  const json = load(names[0]);
  const w = createWorld(json);
  console.log(ascii(w, { cones: !flags.has('--plain') }));
  console.log('\nentities:');
  for (const e of json.entities) {
    const { id, type, ...o } = e;
    console.log(`  ${String(id).padEnd(10)} ${type.padEnd(9)} ${JSON.stringify(o)}`);
  }
} else if (cmd === 'gen') {
  for (const id of names) {
    const out = join(levelsDir, `${id}.json`);
    if (existsSync(out) && !flags.has('--force')) {
      console.error(`${id}: levels/${id}.json exists; pass --force to replace it with the generated layout`);
      process.exit(1);
    }
    const mod = await import(pathToFileURL(join(root, 'tools', 'gen', `${id}.mjs`)).href + `?t=${Date.now()}`);
    writeFileSync(out, serializeLevel(mod.default()));
    console.log(`wrote levels/${id}.json`);
    check(id);
  }
  writeIndex(names);
} else if (cmd === 'index') {
  writeIndex();
} else {
  console.error('usage: node tools/level.mjs check|map|gen|index ...');
  process.exit(2);
}
