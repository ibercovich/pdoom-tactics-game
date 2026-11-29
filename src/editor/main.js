// The level editor. It edits the level document directly (the same JSON the
// game loads), shows it through the game's own renderer, checks it as you go,
// saves it in the browser's database, and opens it in the game. Export and
// Import move a level in and out as a file. When the page is served by the
// project's dev server, "To project" also writes levels/<id>.json to disk.
//
// Query parameters: level=<id> opens that level; selftest=1 runs a scripted
// session of mouse and keyboard events and reports to the console.

import { blockOwner, clearFootprint, paintBlock, sceneryAt, paintScenery } from './footprints.js';
import { Assets } from '../render/assets.js';
import { Renderer } from '../render/renderer.js';
import { groundTexture, THEME_NAMES } from '../render/ground.js';
import { blockAppearance } from '../render/blocks.js';
import { buildingKinds } from '../render/buildings.js';
import { isoX, isoY } from '../render/iso.js';
import { GROUND, BLOCKS, EMPTY } from '../defs/tiles.js';
import { ENEMY, SKILLS, CHARACTERS } from '../defs/units.js';
import { blankLevel, normalizeLevel, serializeLevel } from '../sim/level.js';
import { checkLevel } from '../sim/check.js';
import { createWorld } from '../sim/world.js';
import { deg } from '../sim/util.js';
import { store, savedLevels } from '../game/store.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $('view');
const assets = new Assets('');
const renderer = new Renderer(canvas, assets);

const ed = {
  doc: null,
  world: null,
  tool: 'select',
  brush: { layer: 'ground', ch: '.' },
  sel: null, // id of the selected entity
  routing: false, // clicks add waypoints to the selected machine
  undo: [],
  redo: [],
  dirty: false,
  hover: null,
  drag: null,
  grid: true,
  cones: true,
  checkTimer: 0,
  builtIn: new Set(), // ids that ship with the game
  mine: new Set(), // ids saved in this browser
  api: false, // the dev server is there to write files
};

const TEMPLATES = [
  { key: 'player', label: 'Player start', color: '#28e0ff', make: () => ({ type: 'player', facing: 0 }) },
  { key: 'scout', label: 'Stumbler', color: '#9aa7b3', make: () => ({ type: 'enemy', kind: 'scout', facing: 0 }) },
  { key: 'enforcer', label: 'Enforcer', color: '#ffb020', make: () => ({ type: 'enemy', kind: 'enforcer', facing: 0 }) },
  { key: 'overseer', label: 'Overseer', color: '#ff3bd0', make: () => ({ type: 'enemy', kind: 'overseer', facing: 0 }) },
  { key: 'camera', label: 'Camera', color: '#ff4545', make: () => ({ type: 'enemy', kind: 'camera', facing: 90, sweep: 40 }) },
  { key: 'official', label: 'Export official', color:'#f6c785', make: () => ({type:'enemy',kind:'official',facing:0}) },
  { key: 'guard', label: 'Guard (a person)', color: '#ffd9a8', make: () => ({ type: 'enemy', kind: 'guard', facing: 0 }) },
  { key: 'door', label: 'Door', color: '#3dffb4', make: () => ({ type: 'door' }) },
  { key: 'autodoor', label: 'Door (machines only)', color: '#ffb020', make: () => ({ type: 'door', auto: true }) },
  { key: 'terminal', label: 'Console', color: '#28e0ff', make: () => ({ type: 'terminal', look: 'console', duration: 3, label: 'Use', actions: [] }) },
  { key: 'breaker', label: 'Breaker', color: '#ffb020', make: () => ({ type: 'terminal', look: 'breaker', duration: 1.5, label: 'Cut the power', actions: [] }) },
  { key: 'container', label: 'Dumpster', color: '#5c7a66', make: () => ({ type: 'container' }) },
  { key: 'item', label: 'Pickup', color: '#28e0ff', make: () => ({ type: 'item', kind: 'keycard', flag: 'badge', name: 'access badge' }) },
  { key: 'exit', label: 'Exit zone', color: '#3dffb4', make: () => ({ type: 'zone', kind: 'exit', w: 3, h: 3 }) },
  { key: 'zone', label: 'Text zone', color: '#ffd23d', make: () => ({ type: 'zone', w: 3, h: 3, say: 'Something worth saying.', who: 'eliezer' }) },
];
const PREFIX = { enemy: 'e', door: 'door', terminal: 'term', container: 'bin', item: 'item', zone: 'zone' };

const clone = (o) => JSON.parse(JSON.stringify(o));
const ent = (id) => ed.doc.entities.find((e) => e.id === id);
const status = (html) => ($('status').innerHTML = html);

// ------------------------------------------------------------- document

function setTile(layer, i, j, ch) {
  const d = ed.doc;
  if (i < 0 || j < 0 || i >= d.width || j >= d.height) return false;
  const row = d[layer][j];
  if (row[i] === ch) return false;
  d[layer][j] = row.slice(0, i) + ch + row.slice(i + 1);
  return true;
}
const getTile = (layer, i, j) => (i < 0 || j < 0 || i >= ed.doc.width || j >= ed.doc.height ? null : ed.doc[layer][j][i]);

const clearBlock = (i, j) => (sceneryAt(ed.doc, i, j) || getTile('blocks', i, j) === null)
  ? paintScenery(ed.doc, i, j, null) : clearFootprint(ed.doc.blocks, i, j);

function putBrush(i, j) {
  const b = ed.brush;
  if (b.layer === 'ground') return setTile('ground', i, j, b.ch);
  if (BLOCKS[b.ch]?.sceneryOnly || getTile('blocks', i, j) === null) return b.layer === 'blocks' && paintScenery(ed.doc, i, j, b.ch);
  return b.layer === 'blocks' && paintBlock(ed.doc.blocks, i, j, b.ch);
}

function pushUndo() {
  ed.undo.push(JSON.stringify(ed.doc));
  if (ed.undo.length > 120) ed.undo.shift();
  ed.redo.length = 0;
}

function restore(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(ed.doc));
  ed.doc = JSON.parse(from.pop());
  if (!ent(ed.sel)) ed.sel = null;
  rebuild();
  renderInspector();
}

/** Something changed: rebuild the world the renderer shows. Rect in tiles, or nothing for all. */
function rebuild(i0, j0, i1, j1, groundChanged = true) {
  normalizeLevel(ed.doc);
  if (ed.paletteTheme !== ed.doc.theme) {
    ed.paletteTheme = ed.doc.theme;
    buildPalette();
    markBrush();
  }
  try {
    ed.world = createWorld(clone(ed.doc));
  } catch (err) {
    status(`<span style="color:#ff8a8a">${err.message}</span>`);
    return;
  }
  if (i0 === undefined || !renderer.world) renderer.setWorld(ed.world, !!renderer.world);
  else renderer.updateWorld(ed.world, i0, j0, i1, j1, groundChanged);
  ed.dirty = true;
  $('save').classList.add('dirty');
  clearTimeout(ed.checkTimer);
  ed.checkTimer = setTimeout(runCheck, 250);
}

function runCheck() {
  const { errors, warnings } = checkLevel(clone(ed.doc));
  $('problems').innerHTML =
    `<div class="ed-h">Checks</div>` +
    (errors.length || warnings.length
      ? errors.map((e) => `<div class="err">✕ ${escapeHtml(e)}</div>`).join('') + warnings.map((e) => `<div class="warn">! ${escapeHtml(e)}</div>`).join('')
      : '<div class="ok">✓ no problems found</div>');
  return { errors, warnings };
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function newId(type, kind) {
  const prefix = kind === 'camera' ? 'cam' : PREFIX[type] || type;
  for (let n = 1; ; n++) if (!ent(prefix + n)) return prefix + n;
}

function placeEntity(tpl, x, y) {
  const e = tpl.make();
  const i = Math.floor(x);
  const j = Math.floor(y);
  if (e.type === 'player') {
    const starts = ed.doc.entities.filter(o => o.type === 'player');
    e.who = Object.keys(CHARACTERS).find(name => !starts.some(p => (p.who || 'eliezer') === name));
    if (!e.who) return;
  }
  e.id = newId(e.type, e.kind);
  if (e.type === 'zone') {
    e.x = i;
    e.y = j;
  } else if (e.kind === 'camera') {
    e.x = +x.toFixed(1);
    e.y = +y.toFixed(1);
  } else {
    e.x = i + 0.5;
    e.y = j + 0.5;
  }
  // id first, then type: keeps the saved file readable
  ed.doc.entities.push({ id: e.id, ...e });
  ed.sel = e.id;
}

// -------------------------------------------------------------- palette

function swatchFor(layer, ch) {
  const sw = document.createElement('span');
  sw.className = 'sw';
  if (layer === 'ground') {
    const t = assets.texture(groundTexture(ed.doc.theme, GROUND[ch].tex));
    if (t.img.src) sw.style.backgroundImage = `url(${t.img.src})`;
    else sw.style.background = t.color;
  } else {
    let def = blockAppearance(ch, ed.doc.theme);
    const kind = buildingKinds(ed.doc.theme)[ch];
    if (kind && ed.doc.theme === 'desert') {
      const style = kind.styles[0];
      def = { ...def, id: 'preview_' + ch, side: style.upper, top: style.roof };
    }
    let s = null;
    try {
      if (def.thin) s = renderer.art.thinWall(def, 3, 0, 0);
      else if (def.shape === 'box') s = renderer.art.box(def, false, false, 0, 0, def.variants ? 1 : 0);
      else if (def.shape === 'prop') s = renderer.art.prop(def, 0, !!def.mirror);
      else if (def.shape === 'fence') s = renderer.art.fence(def, 3);
    } catch {
      s = null;
    }
    if (s) {
      const c = document.createElement('canvas');
      const k = Math.min(26 / s.img.width, 26 / s.img.height);
      c.width = Math.max(1, Math.round(s.img.width * k));
      c.height = Math.max(1, Math.round(s.img.height * k));
      c.getContext('2d').drawImage(s.img, 0, 0, c.width, c.height);
      sw.appendChild(c);
    }
  }
  return sw;
}

function buildPalette() {
  const root = $('ed-left');
  root.innerHTML = '';
  const section = (title, cls = '') => {
    const h = document.createElement('div');
    h.className = 'ed-h';
    h.textContent = title;
    root.appendChild(h);
    const box = document.createElement('div');
    box.className = 'pal ' + cls;
    root.appendChild(box);
    return box;
  };
  const add = (box, label, sw, brush, title) => {
    const b = document.createElement('button');
    b.appendChild(sw);
    b.appendChild(document.createTextNode(label));
    b.title = title || label;
    b.dataset.brush = JSON.stringify(brush);
    b.addEventListener('click', () => setBrush(brush));
    box.appendChild(b);
  };
  const g = section('Ground');
  for (const [ch, def] of Object.entries(GROUND)) add(g, def.name, swatchFor('ground', ch), { layer: 'ground', ch }, `${def.name}${def.walk ? '' : ' (cannot be walked on)'}`);
  const b = section('Things');
  for (const ch of Object.keys(BLOCKS)) {
    const def = blockAppearance(ch, ed.doc.theme);
    if (def.sceneryOnly && ed.doc.theme !== 'rural') continue;
    const what = def.walk ? (def.hide ? 'hides a crouching figure' : 'walkable') : def.vis === 2 ? 'blocks movement and sight' : def.vis === 1 ? 'low cover: blocks movement, hides a crouching figure' : 'blocks movement, not sight';
    add(b, def.name.replace(' (hiding place)', ''), swatchFor('blocks', ch), { layer: 'blocks', ch }, def.sceneryOnly ? def.name + ' · scenery' : `${def.name}: ${what}`);
  }
  const e = section('Entities', 'one');
  for (const t of TEMPLATES) {
    const sw = document.createElement('span');
    sw.className = 'sw dot';
    sw.style.background = t.color;
    add(e, t.label, sw, { layer: 'entity', key: t.key });
  }
  markBrush();
}

function markBrush() {
  const want = JSON.stringify(ed.brush);
  for (const b of $('ed-left').querySelectorAll('button')) b.classList.toggle('on', b.dataset.brush === want && ed.tool !== 'select' && ed.tool !== 'erase');
  for (const b of $('tools').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tool === ed.tool);
}

function setBrush(brush) {
  ed.brush = brush;
  ed.routing = false;
  if (brush.layer === 'entity') ed.tool = 'place';
  else if (ed.tool === 'select' || ed.tool === 'erase' || ed.tool === 'place' || ed.tool === 'pick') ed.tool = 'paint';
  markBrush();
}

function setTool(tool) {
  ed.tool = tool;
  ed.routing = false;
  if (tool !== 'select' && tool !== 'erase' && tool !== 'pick' && ed.brush.layer === 'entity') ed.brush = { layer: 'ground', ch: '.' };
  markBrush();
  renderInspector();
}

// ------------------------------------------------------------ inspector

function field(label, value, onChange, opts = {}) {
  const wrap = document.createElement('label');
  if (opts.wide) wrap.className = 'wide';
  wrap.appendChild(document.createTextNode(label));
  let input;
  if (opts.options) {
    input = document.createElement('select');
    for (const o of opts.options) {
      const op = document.createElement('option');
      op.value = o;
      op.textContent = o === '' ? '(none)' : o;
      input.appendChild(op);
    }
    input.value = value ?? '';
  } else if (opts.area) {
    input = document.createElement('textarea');
    input.value = value ?? '';
    if (opts.rows) input.style.minHeight = opts.rows * 16 + 'px';
  } else {
    input = document.createElement('input');
    input.type = opts.type || 'text';
    if (opts.type === 'checkbox') input.checked = !!value;
    else input.value = value ?? '';
    if (opts.step) input.step = opts.step;
  }
  input.addEventListener('change', () => {
    let v = opts.type === 'checkbox' ? input.checked : input.value;
    if (opts.type === 'number') v = v === '' ? undefined : Number(v);
    if (opts.json) {
      try {
        v = JSON.parse(input.value || 'null');
        input.classList.remove('bad');
      } catch {
        input.classList.add('bad');
        return;
      }
    }
    pushUndo();
    onChange(v);
    rebuild();
    if (opts.rerender) renderInspector();
  });
  wrap.appendChild(input);
  return wrap;
}

function renderInspector() {
  const root = $('inspector');
  root.innerHTML = '';
  const e = ent(ed.sel);
  const head = (t) => {
    const h = document.createElement('div');
    h.className = 'ed-h';
    h.textContent = t;
    root.appendChild(h);
  };
  const form = document.createElement('div');
  form.className = 'form';
  const set = (key) => (v) => {
    if (v === undefined || v === '' || v === false || v === null) delete e[key];
    else e[key] = v;
  };
  const hint = (t) => {
    const d = document.createElement('div');
    d.className = 'hint';
    d.textContent = t;
    form.appendChild(d);
  };

  if (!e) {
    const d = ed.doc;
    head('Level');
    const lset = (key) => (v) => (d[key] = v ?? '');
    form.appendChild(field('id', d.id, lset('id')));
    form.appendChild(field('title', d.title, lset('title')));
    form.appendChild(field('source', d.source, lset('source')));
    form.appendChild(field('blurb', d.blurb, lset('blurb'), { area: true, wide: true, rows: 3 }));
    form.appendChild(field('theme', d.theme, lset('theme'), { options: THEME_NAMES }));
    form.appendChild(field('weather', d.weather || '', (v) => {
      if (v) d.weather = v;
      else delete d.weather;
    }, { options: ['', 'rain', 'clear'] }));
    form.appendChild(field('art', d.art, lset('art')));
    form.appendChild(field('briefing (one paragraph per line)', (d.briefing || []).join('\n'), (v) => (d.briefing = String(v || '').split('\n').filter((s) => s.trim())), { area: true, wide: true, rows: 7 }));
    form.appendChild(field('objectives (JSON)', JSON.stringify(d.objectives, null, 1), (v) => (d.objectives = v || []), { area: true, wide: true, json: true, rows: 8 }));
    hint('type "flag" is met when something sets the flag; "reach" when the player stands in the zone; "off" when the targets are switched off. "requires" lists objectives that must come first.');
    form.appendChild(field('bonus goals (JSON)', JSON.stringify(d.bonus, null, 1), (v) => (d.bonus = v || []), { area: true, wide: true, json: true, rows: 5 }));
    hint('types: noAlarm, noKills, noBodies, noEmp, unhurt, time (with "limit" in seconds).');
    root.appendChild(form);
    head('Size');
    const size = document.createElement('div');
    size.className = 'form';
    size.innerHTML = `<label>width <input id="rz-w" type="number" value="${d.width}" min="8" max="96"></label><label>height <input id="rz-h" type="number" value="${d.height}" min="8" max="96"></label>`;
    root.appendChild(size);
    const row = document.createElement('div');
    row.className = 'ed-row';
    const b = document.createElement('button');
    b.className = 'ed-btn';
    b.textContent = 'Resize';
    b.addEventListener('click', () => {
      pushUndo();
      d.width = Math.max(8, Math.min(96, +$('rz-w').value | 0));
      d.height = Math.max(8, Math.min(96, +$('rz-h').value | 0));
      rebuild();
      renderInspector();
    });
    row.appendChild(b);
    root.appendChild(row);
    return;
  }

  head(`${e.type}${e.kind ? ' · ' + e.kind : ''}`);
  form.appendChild(field('id', e.id, (v) => {
    if (v && !ent(v)) {
      e.id = v;
      ed.sel = v;
    }
  }, { rerender: true }));
  form.appendChild(field('x', e.x, (v) => (e.x = v ?? e.x), { type: 'number', step: 0.5 }));
  form.appendChild(field('y', e.y, (v) => (e.y = v ?? e.y), { type: 'number', step: 0.5 }));
  if (e.type === 'player') {
    form.appendChild(field('facing °', e.facing, set('facing'), { type: 'number', step: 15 }));
    form.appendChild(field('who', e.who || 'eliezer', (v) => {
      if (v && v !== 'eliezer') e.who = v;
      else delete e.who;
      if (v !== 'jensen') delete e.honeypot;
    }, { rerender: true, options: Object.keys(CHARACTERS).filter(who => !ed.doc.entities.some(p => p !== e && p.type === 'player' && (p.who || 'eliezer') === who)) }));
    if (e.who === 'jensen') form.appendChild(field('honeypot escort', !!e.honeypot, set('honeypot'), {type:'checkbox'}));
    form.appendChild(field('EMP rounds', e.emp, set('emp'), { type: 'number' }));
    form.appendChild(field('skills (blank: all four of his own)', (e.skills || []).join(', '), (v) => {
      const list = String(v || '').split(/[\s,]+/).filter((k) => SKILLS[k]);
      if (list.length) e.skills = list;
      else delete e.skills;
    }, { wide: true }));
    hint('facing: 0 is down-right on screen, 90 down-left, 180 up-left, 270 up-right.');
  } else if (e.type === 'enemy') {
    form.appendChild(field('kind', e.kind, (v) => (e.kind = v), { options: Object.keys(ENEMY), rerender: true }));
    form.appendChild(field('facing °', e.facing, set('facing'), { type: 'number', step: 15 }));
    form.appendChild(field('sweep °', e.sweep, set('sweep'), { type: 'number', step: 5 }));
    form.appendChild(field('group', e.group, set('group')));
    hint('F turns it to face the cursor. A breaker or console with a "disable" action switches off every machine in the same group.');
    if (e.kind === 'guard') {
      // A guard may be a spy. Nothing on screen says so: she is told apart only by stopping to take photographs.
      form.appendChild(field('spy', e.spy, (v) => {
        if (v) e.spy = true;
        else {
          delete e.spy;
          delete e.leave;
        }
      }, { type: 'checkbox', rerender: true }));
      if (e.spy) {
        const leave = (axis) => (v) => {
          if (v === undefined) return;
          e.leave = e.leave || { x: e.x, y: e.y };
          e.leave[axis] = v;
        };
        form.appendChild(field('leaves by x', e.leave ? e.leave.x : '', leave('x'), { type: 'number', step: 0.5 }));
        form.appendChild(field('leaves by y', e.leave ? e.leave.y : '', leave('y'), { type: 'number', step: 0.5 }));
        hint('Handed a box, a spy walks to this point (put it outside the fence) and is gone for good. Charmed, she takes Jensen with her along her route.');
      }
    }
    if (!ENEMY[e.kind].fixed) {
      form.appendChild(field('route', e.loop || 'loop', (v) => (e.loop = v), { options: ['loop', 'pingpong'] }));
      const list = document.createElement('div');
      list.className = 'route';
      (e.route || []).forEach((p, n) => {
        const row = document.createElement('div');
        row.className = 'wp';
        row.innerHTML = `<span>${n + 1}</span><span>${p.x}, ${p.y}</span>`;
        const mk = (key, title) => {
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.title = title;
          inp.placeholder = key;
          inp.value = p[key] ?? '';
          inp.addEventListener('change', () => {
            pushUndo();
            if (inp.value === '') delete p[key];
            else p[key] = Number(inp.value);
            rebuild();
          });
          return inp;
        };
        row.appendChild(mk('wait', 'seconds to stand here'));
        row.appendChild(mk('look', 'direction to face while standing, in degrees'));
        const del = document.createElement('button');
        del.textContent = '×';
        del.title = 'remove this point';
        del.addEventListener('click', () => {
          pushUndo();
          e.route.splice(n, 1);
          if (!e.route.length) delete e.route;
          rebuild();
          renderInspector();
        });
        row.appendChild(del);
        list.appendChild(row);
      });
      const wrap = document.createElement('label');
      wrap.className = 'wide';
      wrap.appendChild(document.createTextNode(`waypoints (${(e.route || []).length})`));
      wrap.appendChild(list);
      form.appendChild(wrap);
    }
  } else if (e.type === 'door') {
    form.appendChild(field('starts open', e.open, set('open'), { type: 'checkbox' }));
    form.appendChild(field('machines only', e.auto, set('auto'), { type: 'checkbox' }));
    form.appendChild(field('remote only', e.remote, set('remote'), { type: 'checkbox' }));
    form.appendChild(field('needs flag', e.requires, set('requires')));
    form.appendChild(field('if locked say', e.needs, set('needs')));
    hint('"machines only" opens by itself when a machine comes near; the player can slip through behind it. "remote only" is opened by a console action.');
  } else if (e.type === 'terminal') {
    form.appendChild(field('look', e.look || 'console', (v) => (e.look = v), { options: ['console', 'breaker', 'rack', 'gpu', 'freight'], rerender: true }));
    if (e.look === 'freight') form.appendChild(field('case quota', e.quota, set('quota'), {type:'number', step:1}));
    form.appendChild(field('label', e.label, set('label')));
    form.appendChild(field('seconds', e.duration, set('duration'), { type: 'number', step: 0.5 }));
    form.appendChild(field('reusable', e.repeat, set('repeat'), { type: 'checkbox' }));
    form.appendChild(field('needs flag', e.requires, set('requires')));
    form.appendChild(field('if locked say', e.needs, set('needs')));
    form.appendChild(field('actions (JSON)', JSON.stringify(e.actions || [], null, 1), (v) => (e.actions = v || []), { area: true, wide: true, json: true, rows: 7 }));
    hint('{"do":"open"|"close"|"toggle","target":"door1"} · {"do":"disable"|"enable","group":"g"} · {"do":"flag","id":"name"} · {"do":"say","text":"..."} · {"do":"alarm"}');
  } else if (e.type === 'item') {
    form.appendChild(field('name', e.name, set('name')));
    form.appendChild(field('sets flag', e.flag, set('flag')));
  } else if (e.type === 'zone') {
    form.appendChild(field('width', e.w, (v) => (e.w = Math.max(1, v || 1)), { type: 'number' }));
    form.appendChild(field('height', e.h, (v) => (e.h = Math.max(1, v || 1)), { type: 'number' }));
    form.appendChild(field('kind', e.kind || '', set('kind'), { options: ['', 'exit'] }));
    form.appendChild(field('explains weapon here', e.teach || '', (v) => {
      if (v) e.teach = v;
      else delete e.teach;
    }, { options: ['', ...Object.keys(SKILLS)] }));
    form.appendChild(field('says', e.say, set('say'), { area: true, wide: true, rows: 4 }));
    form.appendChild(field('speaker', e.who || 'eliezer', (v) => (e.who = v), { options: ['eliezer', 'hint'] }));
    form.appendChild(field('needs flag', e.requires, set('requires')));
    form.appendChild(field('sets flag', e.flag, set('flag')));
    hint('An exit zone is only a place; an objective of type "reach" makes it the goal. Built-in flag "_kill" is set when the first machine is switched off.');
  }
  root.appendChild(form);

  const row = document.createElement('div');
  row.className = 'ed-row';
  const btn = (label, fn, on) => {
    const b = document.createElement('button');
    b.className = 'ed-btn';
    b.textContent = label;
    if (on) b.style.borderColor = b.style.color = 'var(--amber)';
    b.addEventListener('click', fn);
    row.appendChild(b);
  };
  if (e.type === 'enemy' && !ENEMY[e.kind].fixed) {
    btn(ed.routing ? 'Done adding (Esc)' : 'Add waypoints (W)', () => toggleRouting(), ed.routing);
    if (e.route) btn('Clear route', () => {
      pushUndo();
      delete e.route;
      rebuild();
      renderInspector();
    });
  }
  if (['terminal','door','zone','item'].includes(e.type)) form.appendChild(field('owner', e.owner || '', set('owner'), { options: ['', ...Object.keys(CHARACTERS)] }));
  if (e.type !== 'player') {
    btn('Duplicate', () => {
      pushUndo();
      const c = clone(e);
      c.id = newId(e.type, e.kind);
      c.x += 1;
      ed.doc.entities.push(c);
      ed.sel = c.id;
      rebuild();
      renderInspector();
    });
  }
  if (e.type !== 'player' || ed.doc.entities.filter(p => p.type === 'player').length > 1) btn('Delete', deleteSelected);
  root.appendChild(row);
}

function toggleRouting() {
  const e = ent(ed.sel);
  if (!e || e.type !== 'enemy' || ENEMY[e.kind].fixed) return;
  ed.routing = !ed.routing;
  ed.tool = 'select';
  if (ed.routing && !e.route) {
    pushUndo();
    e.route = [{ x: e.x, y: e.y }];
    rebuild();
  }
  markBrush();
  renderInspector();
}

function deleteSelected() {
  const e = ent(ed.sel);
  if (!e || (e.type === 'player' && ed.doc.entities.filter(p => p.type === 'player').length === 1)) return;
  pushUndo();
  ed.doc.entities = ed.doc.entities.filter((o) => o !== e);
  ed.sel = null;
  ed.routing = false;
  rebuild();
  renderInspector();
}

// ---------------------------------------------------------------- mouse

function at(ev) {
  const r = canvas.getBoundingClientRect();
  const px = ev.clientX - r.left;
  const py = ev.clientY - r.top;
  const w = renderer.cam.toWorld(px, py);
  return { px, py, x: w.x, y: w.y, i: Math.floor(w.x), j: Math.floor(w.y) };
}

function pickEntity(x, y) {
  let best = null;
  let bestD = 0.7;
  for (const e of ed.doc.entities) {
    if (e.type === 'zone') continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  if (best) return best;
  for (const e of ed.doc.entities) if (e.type === 'zone' && x >= e.x && y >= e.y && x < e.x + e.w && y < e.y + e.h) best = e;
  return best;
}

function floodFill(layer, i, j, ch) {
  const from = getTile(layer, i, j);
  if (from === null || from === ch) return false;
  const stack = [[i, j]];
  const cells = new Set();
  const W = ed.doc.width;
  while (stack.length) {
    const [x, y] = stack.pop();
    const k = y * W + x;
    if (getTile(layer, x, y) !== from || cells.has(k)) continue;
    cells.add(k);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const [w, h] = (layer === 'blocks' && BLOCKS[ch]?.span) || [1, 1];
  let changed = false;
  for (const k of [...cells].sort((a, b) => a - b)) {
    const x = k % W, y = Math.floor(k / W);
    let fits = x + w <= W;
    for (let dy = 0; dy < h && fits; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!cells.has(k + dy * W + dx)) fits = false;
      }
    }
    if (fits && putBrush(x, y)) {
      changed = true;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) cells.delete(k + dy * W + dx);
    }
  }
  return changed;
}

function applyRect(i0, j0, i1, j1, outline) {
  const a = Math.min(i0, i1);
  const b = Math.max(i0, i1);
  const c = Math.min(j0, j1);
  const d = Math.max(j0, j1);
  for (let j = c; j <= d; j++) {
    for (let i = a; i <= b; i++) {
      if (outline && i !== a && i !== b && j !== c && j !== d) continue;
      if (ed.tool === 'erase') clearBlock(i, j);
      else putBrush(i, j);
    }
  }
  rebuild(a, c, b, d, ed.tool !== 'erase' && ed.brush.layer === 'ground');
}

canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener('mousedown', (ev) => {
  const m = at(ev);
  if (ev.button !== 0) {
    ed.drag = { kind: 'pan', px: ev.clientX, py: ev.clientY };
    return;
  }
  if (ev.altKey && ed.tool !== 'rect') return void pickTile(m);
  const sel = ent(ed.sel);
  if (ed.routing && sel) {
    pushUndo();
    sel.route = sel.route || [];
    sel.route.push(ev.shiftKey ? { x: +m.x.toFixed(2), y: +m.y.toFixed(2) } : { x: m.i + 0.5, y: m.j + 0.5 });
    rebuild();
    renderInspector();
    return;
  }
  switch (ed.tool) {
    case 'select': {
      // A waypoint of the selected machine first (but not one it is standing on), then any entity.
      if (sel && sel.route) {
        const n = sel.route.findIndex((p) => Math.hypot(p.x - m.x, p.y - m.y) < 0.45 && Math.hypot(p.x - sel.x, p.y - sel.y) > 0.3);
        if (n >= 0) {
          pushUndo();
          ed.drag = { kind: 'waypoint', n };
          return;
        }
      }
      const e = pickEntity(m.x, m.y);
      ed.sel = e ? e.id : null;
      if (e) {
        pushUndo();
        // A machine standing on a point of its route takes that point with it.
        const home = e.route ? e.route.find((p) => Math.hypot(p.x - e.x, p.y - e.y) < 0.05) : null;
        ed.drag = { kind: 'move', dx: e.x - m.x, dy: e.y - m.y, moved: false, home };
      }
      renderInspector();
      break;
    }
    case 'place': {
      const tpl = TEMPLATES.find((t) => t.key === ed.brush.key);
      pushUndo();
      placeEntity(tpl, m.x, m.y);
      rebuild(m.i - 1, m.j - 1, m.i + 1, m.j + 1, false);
      ed.tool = 'select';
      markBrush();
      renderInspector();
      break;
    }
    case 'paint':
    case 'erase':
      pushUndo();
      ed.drag = { kind: 'paint', last: null };
      paintAt(m);
      break;
    case 'rect':
      pushUndo();
      ed.drag = { kind: 'rect', i0: m.i, j0: m.j, i1: m.i, j1: m.j, outline: ev.altKey };
      break;
    case 'fill':
      if (ed.brush.layer === 'entity') break;
      pushUndo();
      if (floodFill(ed.brush.layer, m.i, m.j, ed.brush.ch)) rebuild();
      else ed.undo.pop();
      break;
    case 'pick':
      pickTile(m);
      break;
    default:
      break;
  }
});

function pickTile(m) {
  const b = sceneryAt(ed.doc, m.i, m.j)?.ch || blockOwner(ed.doc.blocks, m.i, m.j).ch;
  const g = getTile('ground', m.i, m.j);
  if (g === null && !b) return;
  setBrush(b && b !== EMPTY && b !== '+' && b !== '|' ? { layer: 'blocks', ch: b } : { layer: 'ground', ch: g });
  ed.tool = 'paint';
  markBrush();
}

function paintAt(m) {
  const d = ed.drag;
  if (d.last && d.last.i === m.i && d.last.j === m.j) return;
  d.last = { i: m.i, j: m.j };
  const changed = ed.tool === 'erase' ? clearBlock(m.i, m.j) : putBrush(m.i, m.j);
  if (changed) rebuild(m.i - 1, m.j - 1, m.i + 1, m.j + 1, ed.tool !== 'erase' && ed.brush.layer === 'ground');
}

window.addEventListener('mousemove', (ev) => {
  const m = at(ev);
  ed.hover = m;
  const d = ed.drag;
  const inside = m.i >= 0 && m.j >= 0 && m.i < ed.doc.width && m.j < ed.doc.height;
  const scenery = sceneryAt(ed.doc, m.i, m.j);
  const ground = inside && GROUND[getTile('ground', m.i, m.j)]?.name;
  const thing = inside && blockAppearance(getTile('blocks', m.i, m.j), ed.doc.theme)?.name;
  const what = [ground, thing, BLOCKS[scenery?.ch]?.name].filter(Boolean).join(' + ') || 'outside';
  status(`<b>${m.i}, ${m.j}</b> · ${what}${ed.routing ? ' · <b>click to add waypoints, Esc to finish</b>' : ''}`);
  if (!d) return;
  if (d.kind === 'pan') {
    renderer.cam.x -= (ev.clientX - d.px) / renderer.cam.zoom;
    renderer.cam.y -= (ev.clientY - d.py) / renderer.cam.zoom;
    renderer.cam.clamp();
    d.px = ev.clientX;
    d.py = ev.clientY;
  } else if (d.kind === 'paint') paintAt(m);
  else if (d.kind === 'rect') {
    d.i1 = m.i;
    d.j1 = m.j;
  } else if (d.kind === 'move' || d.kind === 'waypoint') {
    const e = ent(ed.sel);
    if (!e) return;
    const t = d.kind === 'waypoint' ? e.route[d.n] : e;
    let x = m.x + (d.dx || 0);
    let y = m.y + (d.dy || 0);
    if (e.type === 'zone' && d.kind === 'move') {
      x = Math.round(x);
      y = Math.round(y);
    } else if (ev.shiftKey || (e.kind === 'camera' && d.kind === 'move')) {
      x = Math.round(x * 10) / 10;
      y = Math.round(y * 10) / 10;
    } else {
      x = Math.floor(x) + 0.5;
      y = Math.floor(y) + 0.5;
    }
    if (t.x !== x || t.y !== y) {
      t.x = x;
      t.y = y;
      if (d.home) {
        d.home.x = x;
        d.home.y = y;
      }
      d.moved = true;
      rebuild(Math.floor(x) - 2, Math.floor(y) - 2, Math.floor(x) + 2, Math.floor(y) + 2, false);
    }
  }
});

window.addEventListener('mouseup', () => {
  const d = ed.drag;
  ed.drag = null;
  if (!d) return;
  if (d.kind === 'rect') applyRect(d.i0, d.j0, d.i1, d.j1, d.outline);
  else if ((d.kind === 'move' || d.kind === 'waypoint') && !d.moved) ed.undo.pop();
  else if (d.kind === 'move' || d.kind === 'waypoint') renderInspector();
});

canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    const m = at(ev);
    renderer.cam.zoomAt(m.px, m.py, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)));
  },
  { passive: false },
);

// ------------------------------------------------------------- keyboard

const keys = new Set();
window.addEventListener('keydown', (ev) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  const mod = ev.metaKey || ev.ctrlKey;
  if (mod && k === 's') {
    ev.preventDefault();
    return void save();
  }
  if (typing) return;
  if (mod && k === 'z') {
    ev.preventDefault();
    return void (ev.shiftKey ? restore(ed.redo, ed.undo) : restore(ed.undo, ed.redo));
  }
  if (mod) return;
  keys.add(k);
  if (k.startsWith('Arrow')) ev.preventDefault();
  const tool = { v: 'select', b: 'paint', r: 'rect', g: 'fill', e: 'erase', i: 'pick' }[k];
  if (tool) return setTool(tool);
  if (k === 'Escape') {
    if (ed.routing) ed.routing = false;
    else ed.sel = null;
    markBrush();
    renderInspector();
  } else if (k === 'Delete' || k === 'Backspace') deleteSelected();
  else if (k === 'w') toggleRouting();
  else if (k === 'p') play();
  else if (k === 'f') {
    const e = ent(ed.sel);
    if (e && ed.hover && (e.type === 'enemy' || e.type === 'player')) {
      pushUndo();
      e.facing = Math.round((Math.atan2(ed.hover.y - e.y, ed.hover.x - e.x) * 180) / Math.PI / 5) * 5;
      if (e.facing < 0) e.facing += 360;
      rebuild(Math.floor(e.x) - 1, Math.floor(e.y) - 1, Math.floor(e.x) + 1, Math.floor(e.y) + 1, false);
      renderInspector();
    }
  }
});
window.addEventListener('keyup', (ev) => keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => renderer.resize());
window.addEventListener('beforeunload', (ev) => {
  if (ed.dirty && !params.has('selftest')) ev.preventDefault();
});

// ------------------------------------------------------------- files

async function listLevels(selected) {
  let index = { levels: [] };
  try {
    index = await (await fetch('levels/index.json', { cache: 'no-cache' })).json();
  } catch {
    /* no built-in levels */
  }
  const mine = await savedLevels().catch(() => []);
  ed.builtIn = new Set(index.levels.map((l) => l.id));
  ed.mine = new Set(mine.map((l) => l.id));
  const sel = $('lv');
  sel.innerHTML = '';
  const add = (id, text) => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = text;
    sel.appendChild(o);
  };
  for (const l of index.levels) add(l.id, `${l.title} (${l.id})${ed.mine.has(l.id) ? ' · edited here' : ''}`);
  for (const l of mine) if (!ed.builtIn.has(l.id)) add(l.id, `${l.title} (${l.id}) · yours`);
  if (selected && ![...sel.options].some((o) => o.value === selected)) add(selected, `${selected} (not saved)`);
  if (selected) sel.value = selected;
  showFileButtons();
  return index;
}

/** Which of Revert, Delete and To project make sense for the level that is open. */
function showFileButtons() {
  const id = ed.doc && ed.doc.id;
  $('revert').hidden = !(ed.builtIn.has(id) && ed.mine.has(id));
  $('delete').hidden = !(ed.mine.has(id) && !ed.builtIn.has(id));
  $('todisk').hidden = !ed.api;
}

function openDoc(doc) {
  ed.doc = normalizeLevel(doc);
  ed.sel = null;
  ed.undo.length = ed.redo.length = 0;
  ed.routing = false;
  renderer.world = null;
  rebuild();
  ed.dirty = false;
  $('save').classList.remove('dirty');
  const p = ed.doc.entities.find((e) => e.type === 'player');
  renderer.cam.zoom = 1;
  renderer.cam.lookAt(p ? p.x : ed.doc.width / 2, p ? p.y : ed.doc.height / 2);
  renderInspector();
  showFileButtons();
  history.replaceState(null, '', `?level=${encodeURIComponent(ed.doc.id)}${params.has('selftest') ? '&selftest=1' : ''}`);
}

/** The copy saved in this browser if there is one, otherwise the file that ships with the game. */
async function openLevel(id) {
  const mine = await store.get(`level:${id}`).catch(() => null);
  if (mine) return openDoc(mine);
  const res = await fetch(`levels/${id}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`no level "${id}"`);
  openDoc(await res.json());
}

const idOk = (id) => /^[a-z0-9][a-z0-9-]*$/.test(id);
const complain = (text) => status(`<span style="color:#ff8a8a">${escapeHtml(text)}</span>`);

/** Save into the browser's database. */
async function save() {
  const { errors } = runCheck();
  const id = ed.doc.id;
  if (!idOk(id)) return complain('the id may only have a-z, 0-9 and dashes');
  await store.set(`level:${id}`, clone(ed.doc));
  ed.dirty = false;
  $('save').classList.remove('dirty');
  await listLevels(id);
  status(`saved in this browser${ed.builtIn.has(id) ? ' as your copy of the built-in level' : ''}${errors.length ? ` · <span style="color:#ff8a8a">${errors.length} problem(s): it cannot be played yet</span>` : ''}`);
}

/** Hand the level over as a file. */
function exportFile() {
  const blob = new Blob([serializeLevel(clone(ed.doc))], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${ed.doc.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  status(`exported ${ed.doc.id}.json`);
}

async function importFile(file) {
  try {
    const doc = JSON.parse(await file.text());
    if (!doc || !Array.isArray(doc.ground) || !Array.isArray(doc.entities)) throw new Error('that file is not a level');
    openDoc(doc);
    ed.dirty = true;
    $('save').classList.add('dirty');
    await listLevels(ed.doc.id);
    status(`imported ${escapeHtml(file.name)}: Save keeps it in this browser`);
  } catch (err) {
    complain(`could not import: ${err.message}`);
  }
}

/** Throw away this browser's copy of a built-in level and go back to the one that ships. */
async function revert() {
  const id = ed.doc.id;
  await store.del(`level:${id}`);
  await listLevels(id);
  await openLevel(id);
  status('back to the built-in level');
}

async function deleteLevel() {
  const id = ed.doc.id;
  await store.del(`level:${id}`);
  const index = await listLevels();
  const next = index.levels[0] && index.levels[0].id;
  if (next) {
    await openLevel(next);
    $('lv').value = next;
  } else openDoc(blankLevel());
  status(`deleted ${escapeHtml(id)} from this browser`);
}

/** With the dev server: write levels/<id>.json into the project, where it can be committed. */
async function toDisk() {
  const id = ed.doc.id;
  if (!idOk(id)) return complain('the id may only have a-z, 0-9 and dashes');
  try {
    const res = await fetch(`api/levels/${id}`, { method: 'PUT', body: JSON.stringify(ed.doc) });
    if (!res.ok) throw new Error(await res.text());
    // The file is now the level; a copy left in the browser would hide later changes to it.
    await store.del(`level:${id}`);
    ed.dirty = false;
    $('save').classList.remove('dirty');
    await listLevels(id);
    status(`wrote levels/${id}.json into the project`);
  } catch (err) {
    complain(`could not write the file: ${err.message}`);
  }
}

/** Play the level as it is now, saved or not. */
async function play() {
  // Opened first, inside the click, or the browser treats it as a pop-up.
  const win = window.open('', 'rtt-play');
  await store.set('draft', clone(ed.doc));
  if (win) win.location = 'index.html?level=__draft';
  else location.href = 'index.html?level=__draft';
}

// ------------------------------------------------------------- drawing

function overlay(g) {
  const d = ed.doc;
  const cam = renderer.cam;
  const line = (x0, y0, x1, y1) => {
    g.moveTo(isoX(x0, y0), isoY(x0, y0));
    g.lineTo(isoX(x1, y1), isoY(x1, y1));
  };
  const diamond = (x, y, w, h) => {
    g.beginPath();
    g.moveTo(isoX(x, y), isoY(x, y));
    g.lineTo(isoX(x + w, y), isoY(x + w, y));
    g.lineTo(isoX(x + w, y + h), isoY(x + w, y + h));
    g.lineTo(isoX(x, y + h), isoY(x, y + h));
    g.closePath();
  };
  if (ed.grid && cam.zoom >= 0.5) {
    g.beginPath();
    for (let i = 0; i <= d.width; i++) line(i, 0, i, d.height);
    for (let j = 0; j <= d.height; j++) line(0, j, d.width, j);
    g.strokeStyle = 'rgba(180,220,255,0.09)';
    g.lineWidth = 1 / cam.zoom;
    g.stroke();
  }
  diamond(0, 0, d.width, d.height);
  g.strokeStyle = 'rgba(40,224,255,0.5)';
  g.lineWidth = 1.5 / cam.zoom;
  g.stroke();

  const label = (x, y, z, text, col) => {
    g.font = `${10 / Math.max(0.8, cam.zoom)}px Menlo, monospace`;
    g.textAlign = 'center';
    const sx = isoX(x, y);
    const sy = isoY(x, y, z);
    const tw = g.measureText(text).width + 6;
    g.fillStyle = 'rgba(4,8,13,0.8)';
    g.fillRect(sx - tw / 2, sy - 10 / Math.max(0.8, cam.zoom), tw, 13 / Math.max(0.8, cam.zoom));
    g.fillStyle = col;
    g.fillText(text, sx, sy);
  };
  for (const e of d.entities) {
    const selected = e.id === ed.sel;
    if (e.type === 'zone') {
      if (selected) {
        diamond(e.x, e.y, e.w, e.h);
        g.strokeStyle = '#ffb020';
        g.lineWidth = 2 / cam.zoom;
        g.stroke();
      }
      label(e.x + e.w / 2, e.y + e.h / 2, 0, e.id, e.kind === 'exit' ? '#3dffb4' : '#ffd23d');
      continue;
    }
    if (e.type === 'enemy' || e.type === 'player') {
      // Facing, and the route with its numbered points.
      const a = deg(e.facing || 0);
      g.beginPath();
      line(e.x, e.y, e.x + Math.cos(a) * 1.1, e.y + Math.sin(a) * 1.1);
      g.strokeStyle = selected ? '#ffb020' : 'rgba(255,255,255,0.7)';
      g.lineWidth = 2 / cam.zoom;
      g.stroke();
      if (e.route && e.route.length) {
        g.beginPath();
        e.route.forEach((p, n) => (n ? g.lineTo(isoX(p.x, p.y), isoY(p.x, p.y)) : g.moveTo(isoX(p.x, p.y), isoY(p.x, p.y))));
        if ((e.loop || 'loop') === 'loop' && e.route.length > 2) g.closePath();
        g.setLineDash([5 / cam.zoom, 4 / cam.zoom]);
        g.strokeStyle = selected ? '#ffb020' : 'rgba(255,120,120,0.55)';
        g.lineWidth = 1.5 / cam.zoom;
        g.stroke();
        g.setLineDash([]);
        if (selected) {
          e.route.forEach((p, n) => {
            g.beginPath();
            g.arc(isoX(p.x, p.y), isoY(p.x, p.y), 6 / cam.zoom, 0, 6.3);
            g.fillStyle = '#ffb020';
            g.fill();
            g.fillStyle = '#000';
            g.font = `bold ${8 / cam.zoom}px Menlo, monospace`;
            g.textAlign = 'center';
            g.fillText(String(n + 1), isoX(p.x, p.y), isoY(p.x, p.y) + 3 / cam.zoom);
          });
        }
      }
    }
    if (selected) {
      g.beginPath();
      g.ellipse(isoX(e.x, e.y), isoY(e.x, e.y), 30, 15, 0, 0, 6.3);
      g.strokeStyle = '#ffb020';
      g.lineWidth = 2 / cam.zoom;
      g.stroke();
    }
    const z = e.type === 'enemy' ? (e.kind === 'camera' ? 2.5 : 2.1) : e.type === 'player' ? 2.1 : e.type === 'item' ? 0.9 : 2.2;
    label(e.x, e.y, z, e.type === 'player' ? (e.who || 'eliezer').toUpperCase() : e.id, selected ? '#ffb020' : '#cfe6ff');
  }

  // The tile under the cursor, and the rectangle being dragged.
  const h = ed.hover;
  if (ed.drag && ed.drag.kind === 'rect') {
    const r = ed.drag;
    diamond(Math.min(r.i0, r.i1), Math.min(r.j0, r.j1), Math.abs(r.i1 - r.i0) + 1, Math.abs(r.j1 - r.j0) + 1);
    g.fillStyle = 'rgba(255,176,32,0.14)';
    g.fill();
    g.strokeStyle = '#ffb020';
    g.lineWidth = 1.5 / cam.zoom;
    g.stroke();
  } else if (h && h.i >= 0 && h.j >= 0 && h.i < d.width && h.j < d.height) {
    diamond(h.i, h.j, 1, 1);
    g.strokeStyle = ed.tool === 'erase' ? '#ff4545' : ed.tool === 'select' ? 'rgba(255,255,255,0.5)' : '#28e0ff';
    g.lineWidth = 1.5 / cam.zoom;
    g.stroke();
  }
}

const ui = { editor: true, cones: true, overlay, time: 0 };
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const cam = renderer.cam;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
  if (!typing) {
    const pan = (700 * dt) / cam.zoom;
    if (keys.has('ArrowLeft')) cam.x -= pan;
    if (keys.has('ArrowRight')) cam.x += pan;
    if (keys.has('ArrowUp')) cam.y -= pan;
    if (keys.has('ArrowDown')) cam.y += pan;
    cam.clamp();
  }
  ui.time = now / 1000;
  ui.cones = ed.cones;
  if (ed.world) renderer.draw(ui, dt);
  requestAnimationFrame(frame);
}

// ----------------------------------------------------------------- boot

async function boot() {
  renderer.resize();
  await assets.load((k) => ($('load-bar').style.width = Math.round(k * 100) + '%'));
  let index = await listLevels();
  $('loading').remove();
  for (const b of $('tools').querySelectorAll('button')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('grid').addEventListener('change', (ev) => (ed.grid = ev.target.checked));
  $('cones').addEventListener('change', (ev) => (ed.cones = ev.target.checked));
  $('undo').addEventListener('click', () => restore(ed.undo, ed.redo));
  $('redo').addEventListener('click', () => restore(ed.redo, ed.undo));
  $('save').addEventListener('click', save);
  $('play').addEventListener('click', play);
  $('export').addEventListener('click', exportFile);
  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', (ev) => {
    if (ev.target.files[0]) importFile(ev.target.files[0]);
    ev.target.value = '';
  });
  $('revert').addEventListener('click', revert);
  $('delete').addEventListener('click', deleteLevel);
  $('todisk').addEventListener('click', toDisk);
  // Is the project's dev server behind this page? Then files can be written too.
  ed.api = await fetch('api/levels', { cache: 'no-cache' }).then((r) => r.ok && (r.headers.get('content-type') || '').includes('json')).catch(() => false);
  $('lv').addEventListener('change', (ev) => openLevel(ev.target.value));
  $('new-g').innerHTML = Object.entries(GROUND).map(([ch, d]) => `<option value="${ch}">${d.name}</option>`).join('');
  $('new').addEventListener('click', () => ($('ed-new').hidden = false));
  $('new-cancel').addEventListener('click', () => ($('ed-new').hidden = true));
  $('new-ok').addEventListener('click', async () => {
    const id = $('new-id').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const doc = blankLevel(Math.max(8, Math.min(96, +$('new-w').value | 0)), Math.max(8, Math.min(96, +$('new-h').value | 0)), $('new-g').value);
    doc.id = id;
    doc.title = id.replace(/-/g, ' ');
    $('ed-new').hidden = true;
    openDoc(doc);
    ed.dirty = true;
    $('save').classList.add('dirty');
    await listLevels(id);
  });

  const want = params.get('level') || (index.levels[0] && index.levels[0].id);
  if (want) await openLevel(want).catch(() => openDoc(blankLevel()));
  else openDoc(blankLevel());
  index = await listLevels(ed.doc.id);
  requestAnimationFrame(frame);
  if (params.has('selftest')) selftest();
}

/** A scripted session through real mouse and key events; reports to the console. */
async function selftest() {
  const fails = [];
  const expect = (ok, what) => {
    if (!ok) fails.push(what);
  };
  const r = canvas.getBoundingClientRect();
  const fire = (target, type, x, y, extra = {}) => {
    const [sx, sy] = renderer.cam.toScreen(x, y);
    target.dispatchEvent(new MouseEvent(type, { clientX: r.left + sx, clientY: r.top + sy, button: 0, bubbles: true, ...extra }));
  };
  const click = (x, y, extra) => {
    fire(canvas, 'mousedown', x, y, extra);
    fire(window, 'mouseup', x, y, extra);
  };
  const key = (k, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  const p = ed.doc.entities.find((e) => e.type === 'player');
  const bx = Math.floor(p.x) + 2;
  const by = Math.floor(p.y);
  renderer.cam.lookAt(bx, by);

  // Paint a wall by dragging, then undo it.
  const before = getTile('blocks', bx, by);
  setBrush({ layer: 'blocks', ch: '#' });
  fire(canvas, 'mousedown', bx + 0.5, by + 0.5);
  fire(window, 'mousemove', bx + 1.5, by + 0.5);
  fire(window, 'mouseup', bx + 1.5, by + 0.5);
  expect(getTile('blocks', bx, by) === '#' && getTile('blocks', bx + 1, by) === '#', 'dragging the paint tool lays blocks');
  key('z', { ctrlKey: true });
  expect(getTile('blocks', bx, by) === before, 'undo restores the tiles');
  key('z', { ctrlKey: true, shiftKey: true });
  expect(getTile('blocks', bx, by) === '#', 'redo lays them again');
  key('z', { ctrlKey: true });

  // Rectangle of ground.
  setBrush({ layer: 'ground', ch: 'g' });
  key('r');
  fire(canvas, 'mousedown', bx + 0.5, by + 0.5);
  fire(window, 'mousemove', bx + 2.5, by + 1.5);
  fire(window, 'mouseup', bx + 2.5, by + 1.5);
  expect(getTile('ground', bx + 2, by + 1) === 'g' && getTile('ground', bx, by) === 'g', 'the rectangle tool fills ground');
  key('z', { ctrlKey: true });

  // A two-tile car, erased by its second half.
  setBrush({ layer: 'blocks', ch: 'v' });
  clearBlock(bx, by + 2);
  clearBlock(bx + 1, by + 2);
  click(bx + 0.5, by + 2.5);
  expect(getTile('blocks', bx, by + 2) === 'v' && getTile('blocks', bx + 1, by + 2) === '+', 'a car takes two tiles');
  key('e');
  click(bx + 1.5, by + 2.5);
  expect(getTile('blocks', bx, by + 2) === EMPTY && getTile('blocks', bx + 1, by + 2) === EMPTY, 'erasing half a car removes it all');

  // Place a machine, give it a route, move it, delete it.
  const n0 = ed.doc.entities.length;
  setBrush({ layer: 'entity', key: 'scout' });
  clearBlock(bx, by + 1);
  click(bx + 0.5, by + 1.5);
  const e = ent(ed.sel);
  expect(ed.doc.entities.length === n0 + 1 && e && e.kind === 'scout', 'clicking with an entity brush places it');
  if (e) {
    key('w');
    click(bx + 3.5, by + 1.5);
    key('Escape');
    expect(e.route && e.route.length === 2, 'W then a click adds a waypoint after the start');
    fire(canvas, 'mousedown', e.x, e.y);
    fire(window, 'mousemove', e.x, e.y + 1);
    fire(window, 'mouseup', e.x, e.y + 1);
    expect(ent(ed.sel) && ent(ed.sel).y === by + 2.5, 'dragging an entity moves it by whole tiles');
    key('Delete');
    expect(ed.doc.entities.length === n0, 'Delete removes the selected entity');
  }
  // Fill the remaining squad slots, then remove only the players placed here.
  const original = ed.doc.entities.filter(e => e.type === 'player');
  const added = [];
  for (let i = original.length; i < 3; i++) {
    setBrush({layer: 'entity', key: 'player'});
    click(bx + i + 0.5, by + 0.5);
    added.push(ed.sel);
  }
  const roster = ed.doc.entities.filter(e => e.type === 'player');
  expect(new Set(roster.map(p => p.who || 'eliezer')).size === 3, 'placing player starts fills distinct squad slots');
  setBrush({layer: 'entity', key: 'player'});
  click(bx + 3.5, by + 1.5);
  expect(ed.doc.entities.filter(e => e.type === 'player').length === 3, 'a fourth start is refused');
  for (const id of added) {
    ed.sel = id;
    key('Delete');
  }
  const { errors } = runCheck();
  expect(Array.isArray(errors), 'the check runs');

  // Save goes to the browser's database, shows in the list, and comes back.
  const realId = ed.doc.id;
  ed.doc.id = 'zz-selftest';
  ed.doc.title = 'Self test';
  await save();
  const back = await store.get('level:zz-selftest');
  expect(back && back.width === ed.doc.width && back.entities.length === ed.doc.entities.length, 'Save stores the level in the browser');
  expect([...$('lv').options].some((o) => o.value === 'zz-selftest' && o.textContent.includes('yours')), 'a saved level is listed as yours');
  expect(!$('delete').hidden && $('revert').hidden, 'a level of your own can be deleted, not reverted');
  await openLevel('zz-selftest');
  expect(ed.doc.title === 'Self test', 'and opens again from the browser');
  await deleteLevel();
  expect((await store.get('level:zz-selftest')) === undefined, 'Delete removes it');
  expect(ed.doc.id === realId || ed.builtIn.has(ed.doc.id), 'and a built-in level is open again');
  await new Promise((res) => setTimeout(res, 50));
  console.log(fails.length ? `selftest FAILED: ${fails.join('; ')}` : `selftest ok: paint, undo, redo, rect, car, erase, place, route, move, delete, save to ${await store.kind()}, reopen, delete level`);
}

window.EDITOR = { ed, renderer, store, setTool, setBrush, save, play, exportFile, toDisk, revert };
boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:240px;bottom:10px;color:#ff6b6b;z-index:99">${String(err.stack || err)}</pre>`);
});
