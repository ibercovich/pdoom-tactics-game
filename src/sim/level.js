// The level document and what the simulation reads out of it.
//
// A level is plain JSON. `ground` and `blocks` are arrays of strings, one
// string per row (y), one character per tile (x), using the characters in
// src/defs/tiles.js. Everything with behaviour is in `entities`.

import { GROUND, BLOCKS, EMPTY } from '../defs/tiles.js';
import { hashStr } from './util.js';
import { ENEMY, SKILLS, CHARACTERS } from '../defs/units.js';

export const FORMAT = 1;

export function blankLevel(width = 40, height = 32, ground = '.') {
  return {
    format: FORMAT,
    id: 'untitled',
    title: 'Untitled',
    source: '',
    blurb: '',
    briefing: [],
    theme: 'city',
    width,
    height,
    ground: Array.from({ length: height }, () => ground.repeat(width)),
    blocks: Array.from({ length: height }, () => EMPTY.repeat(width)),
    entities: [{ id: 'player', type: 'player', x: 2.5, y: 2.5, facing: 0 }],
    objectives: [],
    bonus: [],
  };
}

/** Make every row exactly `width` long and fill in defaults. Mutates and returns. */
export function normalizeLevel(json) {
  json.format = FORMAT;
  const W = json.width | 0;
  const H = json.height | 0;
  const fix = (rows, fill) => {
    const out = [];
    for (let j = 0; j < H; j++) {
      let row = (rows && rows[j]) || '';
      if (row.length < W) row += fill.repeat(W - row.length);
      else if (row.length > W) row = row.slice(0, W);
      out.push(row);
    }
    return out;
  };
  json.ground = fix(json.ground, '.');
  json.blocks = fix(json.blocks, EMPTY);
  json.entities = json.entities || [];
  json.objectives = json.objectives || [];
  json.bonus = json.bonus || [];
  json.briefing = json.briefing || [];
  json.theme = json.theme || 'city';
  return json;
}

/**
 * A fingerprint of everything in a level that a saved game depends on. A quick save is stamped with it,
 * and one made on another version of the level (the map restyled, machines moved, another man) is not offered.
 */
export function levelStamp(json) {
  return `3:${hashStr(JSON.stringify([json.width, json.height, json.ground, json.blocks, json.entities, json.objectives, json.deadline, json.transfer])).toString(36)}`;
}

/**
 * Does it rain on this level? `weather` says ('rain' or 'clear'); left out, the theme decides
 * (the lab, desert and rural themes are dry). Rain is drawn, heard and left in puddles by this one answer.
 */
export const rains = (json) => (json.weather ? json.weather !== 'clear' : !['lab', 'desert', 'rural'].includes(json.theme));

/** JSON with one grid row per line, so levels diff and hand-edit well. */
export function serializeLevel(json) {
  const { ground, blocks, entities, ...rest } = json;
  const head = JSON.stringify(rest, null, 2).replace(/\n}$/, '');
  const rows = (name, arr) => `  "${name}": [\n${arr.map((r) => '    ' + JSON.stringify(r)).join(',\n')}\n  ]`;
  const ents = `  "entities": [\n${entities.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]`;
  return `${head},\n${rows('ground', ground)},\n${rows('blocks', blocks)},\n${ents}\n}\n`;
}

/**
 * Read a level document into the grids the simulation uses.
 * walk: 1 where a tile can never be walked on. vis: 0 clear, 1 low cover, 2 opaque.
 */
export function parseLevel(json) {
  normalizeLevel(json);
  const W = json.width;
  const H = json.height;
  const walk = new Uint8Array(W * H);
  const vis = new Uint8Array(W * H);
  const hide = new Uint8Array(W * H);
  const height = new Float32Array(W * H);
  // For a prop that covers more than one tile: index of its anchor tile + 1.
  const anchor = new Int32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const g = GROUND[json.ground[j][i]] || GROUND['.'];
      const b = BLOCKS[json.blocks[j][i]];
      if (!g.walk) walk[k] = 1;
      if (b) {
        if (!b.walk) walk[k] = 1;
        vis[k] = Math.max(vis[k], b.vis);
        if (b.hide) hide[k] = 1;
        height[k] = b.h;
      }
    }
  }
  const zones = [];
  for (const e of json.entities) if (e.type === 'zone') zones.push(e);
  return {
    json,
    id: json.id,
    W,
    H,
    walk,
    vis,
    hide,
    height,
    anchor,
    zones,
    groundAt: (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? null : GROUND[json.ground[j][i]] || GROUND['.']),
    blockAt: (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? null : BLOCKS[json.blocks[j][i]] || null),
    blockChar: (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? EMPTY : json.blocks[j][i]),
  };
}

const ENTITY_TYPES = ['player', 'enemy', 'door', 'terminal', 'container', 'item', 'zone'];

/** Problems a level has, as text. Errors stop it being playable; warnings do not. */
export function validateLevel(json) {
  const errors = [];
  const warnings = [];
  const W = json.width;
  const H = json.height;
  if (!(W > 0 && H > 0)) errors.push('width and height must be positive');
  if (json.weather && !['rain', 'clear'].includes(json.weather)) errors.push(`unknown weather "${json.weather}" (rain or clear)`);
  for (const [name, table] of [['ground', GROUND], ['blocks', BLOCKS]]) {
    const rows = json[name] || [];
    if (rows.length !== H) errors.push(`${name} has ${rows.length} rows, expected ${H}`);
    rows.forEach((row, j) => {
      if (row.length !== W) errors.push(`${name} row ${j} is ${row.length} long, expected ${W}`);
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (name === 'blocks' && ch === EMPTY) continue;
        if (!table[ch]) errors.push(`${name} row ${j} col ${i}: unknown character "${ch}"`);
      }
    });
  }
  if (errors.length) return { errors, warnings };

  const level = parseLevel(json);
  const ids = new Map();
  let players = 0;
  const blockedAt = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    return i < 0 || j < 0 || i >= W || j >= H || level.walk[j * W + i] === 1;
  };
  for (const e of json.entities) {
    if (!e.id) errors.push(`an entity of type ${e.type} has no id`);
    else if (ids.has(e.id)) errors.push(`duplicate entity id "${e.id}"`);
    else ids.set(e.id, e);
    if (!ENTITY_TYPES.includes(e.type)) errors.push(`${e.id}: unknown type "${e.type}"`);
    if (e.type === 'player') {
      players++;
      if (blockedAt(e.x, e.y)) errors.push('the player starts inside something solid');
      for (const k of e.skills || []) if (!SKILLS[k]) errors.push(`the player carries an unknown weapon "${k}"`);
      if (e.honeypot && e.who !== 'jensen') errors.push(`${e.id}: only Jensen has a handler`);
      if (e.who && !CHARACTERS[e.who]) errors.push(`the player is an unknown character "${e.who}"`);
    }
    if (e.type === 'zone' && e.teach && !SKILLS[e.teach]) errors.push(`${e.id}: explains an unknown weapon "${e.teach}"`);
    if (e.type === 'enemy') {
      if (!ENEMY[e.kind]) errors.push(`${e.id}: unknown enemy kind "${e.kind}"`);
      else if (!ENEMY[e.kind].fixed) {
        if (blockedAt(e.x, e.y)) errors.push(`${e.id}: stands inside something solid`);
        (e.route || []).forEach((p, n) => {
          if (blockedAt(p.x, p.y)) errors.push(`${e.id}: route point ${n} is inside something solid`);
        });
      }
      // Only a person can be a spy, and a spy needs somewhere to walk off to when she is handed a box.
      if (ENEMY[e.kind] && (e.spy || e.leave) && e.kind !== 'guard') errors.push(`${e.id}: only a guard can be a spy`);
      if (e.leave && blockedAt(e.leave.x, e.leave.y)) errors.push(`${e.id}: the point she leaves by is inside something solid`);
      if (e.spy && !e.leave) warnings.push(`${e.id}: a spy with no "leave" point vanishes where she started when she is given a box`);
    }
    if (e.type === 'door' || e.type === 'terminal' || e.type === 'container') {
      const i = Math.floor(e.x);
      const j = Math.floor(e.y);
      if (i < 0 || j < 0 || i >= W || j >= H) errors.push(`${e.id}: outside the map`);
      else if (BLOCKS[json.blocks[j][i]] && !BLOCKS[json.blocks[j][i]].walk) warnings.push(`${e.id}: shares a tile with a ${BLOCKS[json.blocks[j][i]].name}`);
    }
    if (e.type === 'zone' && !(e.w > 0 && e.h > 0)) errors.push(`${e.id}: zone needs a width and height`);
  }
  if (players < 1 || players > 3) errors.push(`expected one to three players, found ${players}`);
  const names = new Set(json.entities.filter(e => e.type === 'player').map(e => e.who || 'eliezer'));
  if (names.size !== players) errors.push('each player needs a different character');
  for (const thing of [...json.entities, ...json.objectives]) {
    if (thing.owner && !names.has(thing.owner)) errors.push(`${thing.id}: unknown owner ${thing.owner}`);
  }
  for (const e of json.entities) {
    for (const a of e.actions || []) {
      if (['open', 'close', 'toggle', 'unlock'].includes(a.do) && !ids.has(a.target)) errors.push(`${e.id}: action targets unknown door "${a.target}"`);
    }
  }
  const t = json.transfer;
  if (t && !(Number.isInteger(t.pieces) && t.pieces > 0 && t.interval > 0 && t.next > 0 && t.isolate)) errors.push('transfer needs pieces, interval, next and an isolation flag');
  if (json.deadline !== undefined && !(json.deadline > 0)) errors.push('deadline must be positive');
  for (const e of json.entities.filter(e => e.look === 'gpu' || e.look === 'freight')) {
    if (!names.has('jensen') || (e.owner && e.owner !== 'jensen')) errors.push(`${e.id}: GPU freight needs Jensen`);
    if (e.repeat) errors.push(`${e.id}: freight cannot be reusable`);
    if (e.look === 'freight' && !(Number.isInteger(e.quota) && e.quota > 0)) errors.push(`${e.id}: set a positive case quota`);
  }
  const objIds = new Set();
  for (const o of json.objectives) {
    if (!o.id) errors.push('an objective has no id');
    objIds.add(o.id);
    if (o.type === 'reach' && !ids.has(o.zone)) errors.push(`objective ${o.id}: unknown zone "${o.zone}"`);
    const zone = ids.get(o.zone);
    if (o.type === 'reach' && zone && (zone.type !== 'zone' || (zone.owner && o.owner && o.owner !== zone.owner))) errors.push(`objective ${o.id}: incompatible exit ${o.zone}`);
    if (o.type === 'off') for (const t of o.targets || []) if (!ids.has(t)) errors.push(`objective ${o.id}: unknown target "${t}"`);
  }
  for (const o of json.objectives) for (const r of o.requires || []) if (!objIds.has(r)) errors.push(`objective ${o.id}: requires unknown objective "${r}"`);
  if (!json.objectives.some((o) => !o.optional)) warnings.push('no required objectives: the mission cannot be won');
  return { errors, warnings };
}
