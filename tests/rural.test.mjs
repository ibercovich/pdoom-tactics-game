import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { GROUND, BLOCKS } from '../src/defs/tiles.js';
import { blankLevel, parseLevel, rains } from '../src/sim/level.js';
import { Ground, THEME_NAMES, groundTexture } from '../src/render/ground.js';
import { layoutBuildings } from '../src/render/buildings.js';
import { footprintDepth } from '../src/render/depth.js';
import { blockAppearance } from '../src/render/blocks.js';
import { blockOwner, paintBlock, clearFootprint, paintScenery, sceneryAt } from '../src/editor/footprints.js';
import { harvestSmelter } from '../tools/gen/harvest-smelter.mjs';
import { railRoutes, bridgeLift, RAIL_HALF_GAUGE, PIER_DEPTH } from '../src/render/railway.js';
import { gorgeOf } from '../src/render/gorge.js';
import { cablePaths, lineSpans, visibleScenery } from '../src/render/conductors.js';
import { Camera, isoX, isoY, fromIso, HH, ZH } from '../src/render/iso.js';

const load = id => JSON.parse(readFileSync(new URL('../levels/' + id + '.json', import.meta.url)));
const sum = bytes => createHash('sha256').update(bytes).digest('hex');
const doc = load('covert-ai-projects');

test('each of the 2,200 cells and the complete Jensen entity list match the original mission', () => {
  const { walk, vis, hide } = parseLevel(doc);
  assert.equal(sum(walk), 'ab50824b696e8105c6b31b559a0dc20111c23ddbe24d96dfe395ae96057ff10e');
  assert.equal(sum(vis.map(v => +(v === 2))), '2d14c950b4e2114e22e26bf8c9d473589f5e2f8cd44b403e4744a92672f44418');
  assert.equal(sum(vis.map(v => +(v === 1))), 'b489f016e90e140bde913d9736bb1c95775fcedb2b06b3309bed6066df0216d2');
  assert.equal(sum(hide), '011daa7d747bc14a33892c6fd558dac08c15a01f9741b7bf8a143ab00e2e892f');
  assert.equal(sum(JSON.stringify(doc.entities)), 'e2453c065df5994b05f0984f7d1fd2d59f42c8c3cefd019c3a5af3f8da214d4f');
});

test('harvest weather follows the shared weather switch and rereading the transform preserves edits', () => {
  assert.ok(THEME_NAMES.includes('rural'));
  assert.equal(doc.theme, 'rural');
  assert.equal(doc.weather, 'clear');
  assert.equal(rains(doc), false);
  assert.equal(rains({ theme: 'rural' }), false);
  assert.equal(rains({ theme: 'rural', weather: 'rain' }), true);
  assert.deepEqual(harvestSmelter(structuredClone(doc)), doc);
});

test('each occupied landmark cell has an editor owner, and exterior buildings stay beyond the grid', () => {
  for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) {
    const ch = doc.blocks[y][x], def = BLOCKS[ch];
    if (ch === '|') assert.ok(BLOCKS[blockOwner(doc.blocks, x, y).ch].span);
    if (!def?.span) continue;
    const [w, h] = def.span;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      assert.deepEqual(blockOwner(doc.blocks, i, j), { i: x, j: y, ch });
    }
    const rows = blankLevel(w, h).blocks;
    assert.ok(paintBlock(rows, 0, 0, ch));
    assert.ok(clearFootprint(rows, w - 1, h - 1));
    assert.equal(rows.join('').trim(), '');
  }
  for (const { ch, x, y } of doc.scenery) {
    if (BLOCKS[ch].sceneryOnly) continue;
    const [w, h] = BLOCKS[ch].span;
    assert.ok(x + w <= 0 || y + h <= 0 || x >= doc.width || y >= doc.height);
  }
});

test('the canal lines existing water up to the fence and the screened intake is drawing only', () => {
  const [x, y, width, height] = doc.canal.rect;
  assert.deepEqual(doc.canal.rect, [6, 20, 12, 2]);
  for (let j = y; j < y + height; j++) {
    assert.equal(doc.ground[j][x - 1], 'w'); // the headwall sits over unchanged water cells
    assert.equal(doc.ground[j].slice(x, x + width), 'w'.repeat(width));
    assert.equal(doc.blocks[j][x + width - 1], 'F');
  }
  assert.equal(doc.ground[y + height].slice(8, 18), 'm'.repeat(10));
  assert.deepEqual(doc.scenery.find(p => p.ch === '['), { ch: '[', x: 15, y: 19 });
  const bare = structuredClone(doc);
  delete bare.canal;
  assert.ok(paintScenery(bare, 19, 21, null));
  const withWorks = parseLevel(structuredClone(doc)), without = parseLevel(bare);
  for (const grid of ['walk', 'vis', 'hide']) assert.deepEqual(withWorks[grid], without[grid]);
  assert.deepEqual(bare.entities, doc.entities);
});

test('the valley generator replaces the gravity outfall with the screened lift at the riverbed', () => {
  const old = structuredClone(doc);
  old.gorge.cuts[0].outfall = [6, 21];
  delete old.canal.liftIntakeX;
  assert.deepEqual(harvestSmelter(old), doc);
  assert.ok(doc.gorge.cuts.every(c => !('outfall' in c)));
  // Lowering the intakes moves their projected waterline towards the
  // viewer. Their delivery flanges must still be visible short of the rim.
  const projectedX = doc.canal.liftIntakeX + doc.gorge.depth * ZH / (2 * HH);
  assert.ok(projectedX < doc.canal.rect[0] - 1);
  const { props } = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  assert.ok(props.rural_lift_intake && props.rural_lift_elbow);
});

test('a pan warms at most one uncached chunk ahead per frame', () => {
  const builds = [];
  const ground = { cols: 3, rows: 3, x0: -512, y0: 0, chunks: [], buildChunk(c, r) { builds.push([c, r]); return {}; } };
  ground.chunks[1] = {};
  ground.chunks[2] = {};
  const view = { x0: 10, x1: 520, y0: 50, y1: 500 };
  const previous = { ...view, y0: 49 };
  Ground.prototype.warmAhead.call(ground, view, view);
  assert.deepEqual(builds, []);
  for (let n = 1; n <= 2; n++) {
    Ground.prototype.warmAhead.call(ground, view, previous);
    assert.equal(builds.length, n);
  }
  assert.deepEqual(builds, [[1,1], [2,1]]);
});

test('the through rails meet both bridge seats, cross the farm track and turn out under the hoppers', () => {
  const [main, spur] = railRoutes(doc);
  const bridge = doc.scenery.find(p => p.ch === '{');
  assert.equal(main.from, -Infinity);
  assert.equal(main.to, Infinity);
  assert.equal(main.y(-10000), bridge.y + 1);
  assert.equal(main.y(bridge.x + 16), bridge.y + 1);
  assert.ok(bridge.x <= -9 && bridge.x + 16 >= 6);
  assert.equal(doc.ground[Math.floor(main.y(10))][10], 't');
  assert.equal(main.y(spur.from), spur.y(spur.from));
  for (const x of [spur.siding.x, spur.to]) {
    assert.equal(spur.y(x), spur.siding.y + 1);
    assert.ok(main.y(x) > spur.y(x) + 1);
  }
  assert.equal(main.y(10000), main.y(spur.to));
});

test('only an opted-in rural level cuts the river to the bridge footings', () => {
  assert.equal(gorgeOf({ theme: 'rural' }), null);
  for (const id of ['stumbling-agents', 'trillion-dollar-cluster', 'china-steals-agent-2']) {
    const other = load(id);
    assert.equal(gorgeOf(other), null);
    assert.equal(gorgeOf({ ...other, gorge: doc.gorge }), null);
  }
  assert.equal(gorgeOf(doc).depth, PIER_DEPTH);
  assert.equal(bridgeLift(doc), 0);
  assert.ok(Math.abs(PIER_DEPTH * ZH - 161) < 0.5);
  assert.equal(doc.gorge.cuts[0].depth * ZH, 10);
});

test('the four painted railheads and eight wheel treads meet the two track alignments', () => {
  const { props } = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const [main, spur] = railRoutes(doc);
  const bridge = doc.scenery.find(p => p.ch === '{');
  // Independent pixel picks from the 2x processed PNGs. Map them through
  // the actual sprite anchor and compare with the projected ground rails.
  function worldPixel(sprite, cx, cy, u, v) {
    return fromIso(isoX(cx,cy) - sprite.w/2 + u/2, isoY(cx,cy) - sprite.h*(1+sprite.foot) + v/2);
  }
  for (const [u,v,side,end] of [[82,23,-1,0],[54,46,1,0],[1080,521,-1,16],[1040,538,1,16]]) {
    const p = worldPixel(props.rural_railbridge, bridge.x+8, bridge.y+1, u,v);
    assert.ok(Math.abs(p.x - bridge.x - end) < 0.45);
    const error = (p.y - main.y(p.x) - side * RAIL_HALF_GAUGE) * 2 * HH;
    assert.ok(Math.abs(error) < 0.3, 'railhead offset ' + error);
  }
  const wheels = [[35,177],[79,199],[177,248],[223,271],[349,334],[395,357],[493,406],[539,429]];
  for (const [u,v] of wheels) {
    const p = worldPixel(props.rural_siding, spur.siding.x+6, spur.siding.y+1, u,v);
    assert.ok(p.x >= spur.siding.x && p.x < spur.to);
    assert.ok(Math.abs(p.y - spur.y(p.x) - RAIL_HALF_GAUGE) * 2 * HH < 0.25);
  }
});

test('the rectifier circuit crosses the yard in one aerial span and continues past the camera limits', () => {
  const terminal = doc.scenery.find(p => p.ch === '}');
  assert.equal(doc.blocks[terminal.y][terminal.x], '6');
  const towers = doc.scenery.filter(p => p.ch === 'Z');
  const through = cablePaths(doc, towers);
  assert.equal(through.length, (towers.length - 1) * 7);
  assert.ok(through.every(c => c.sag > 0));
  const tap = cablePaths(doc, [...towers, terminal]).slice(through.length);
  assert.equal(tap.length, 6);
  for (let i = 0; i < 3; i++) {
    assert.ok(through.some(c => c.a.every((v,j) => v === tap[i].a[j])));
    assert.deepEqual(tap[i].b, tap[i + 3].a);
    assert.ok(tap[i + 3].b[1] > tap[i + 3].a[1]);
  }
  const cam = new Camera();
  cam.setBounds(doc.width, doc.height);
  cam.zoom = 0.45;
  for (const [width, height] of [[1440, 900], [7680, 4320]]) {
    cam.vw = width;
    cam.vh = height;
    const scenery = visibleScenery(doc, cam);
    const spans = lineSpans(scenery, 'Z');
    const chain = [spans[0][0], ...spans.map(s => s[1])];
    assert.equal(chain.length, scenery.filter(p => p.ch === 'Z').length);
    assert.ok(chain.every(p => p.line === terminal.line));
    assert.ok(spans.some(([a,b]) => a.y < 0 && b.y >= doc.height));
    assert.ok(chain.every((p,i) => !i || spans[i - 1][0] === chain[i - 1]));
    for (const x of [cam.bounds.x0, cam.bounds.x1]) for (const y of [cam.bounds.y0, cam.bounds.y1]) {
      cam.x = x;
      cam.y = y;
      const v = cam.view(200);
      for (const end of [chain[0], chain.at(-1)]) {
        const sx = isoX(end.x + 1, end.y + 1), sy = isoY(end.x + 1, end.y + 1);
        assert.ok(sx < v.x0 || sx > v.x1 || sy < v.y0 || sy > v.y1);
      }
    }
  }
});

test('scenery brushes can erase, pick and repaint each new stamp without writing either rule grid', () => {
  const copy = structuredClone(doc);
  for (const p of doc.scenery.filter(p => BLOCKS[p.ch].sceneryOnly)) {
    const [w,h] = BLOCKS[p.ch].span;
    const x = p.x + w - 1, y = p.y + h - 1;
    assert.equal(sceneryAt(copy,x,y).ch, p.ch);
    assert.ok(paintScenery(copy,x,y,null));
    assert.ok(paintScenery(copy,p.x,p.y,p.ch));
    assert.equal(sceneryAt(copy,x,y).ch, p.ch);
    assert.equal(paintBlock(copy.blocks, 0, 0, p.ch), false);
  }
  for (const ch of ['{', '}', 'Z', '(']) assert.equal(paintScenery(copy, 10, 30, ch), false);
  assert.deepEqual([copy.ground, copy.blocks, copy.entities], [doc.ground, doc.blocks, doc.entities]);
  assert.deepEqual(parseLevel({ ...doc, scenery: [] }).walk, parseLevel(doc).walk);
});

test('the original missions resolve every tile, lot, facade and rooftop to the pre-harvest appearance', () => {
  const baseline = {
  // (Mission 1's value is from after its square of water was given a lake's outline, 2026-11-29: on purpose. Before: c47b4a95...)
    'stumbling-agents': '0ddd7ccf4798d8e7564269e36d6e307adaf0eaa58e363bc1ac4fa8ef4862c9bd',
    'trillion-dollar-cluster': 'b6b6d2969196c1771a628df190fecf2c624043c588a5f4a1ee5bbbdfc087a3a0',
  // (Mission 4's value is from after its monument was enlarged and moved to the west bank, 2026-11-29: a change made on purpose,
  // in the same hour as the harvest theme and not by it. Before that it was 5bd057a1...)
    'china-steals-agent-2': '9b0de4d868424df3343e62e9b540a89d2687f88f131a07cea776d3b64dd40ac7',
  };
  for (const [id, expected] of Object.entries(baseline)) {
    const m = load(id);
    const hash = createHash('sha256');
    for (let j = 0; j < m.height; j++) for (let i = 0; i < m.width; i++) {
      const texture = groundTexture(m.theme, GROUND[m.ground[j][i]].tex);
      const appearance = blockAppearance(m.blocks[j][i], m.theme, i, j);
      hash.update(JSON.stringify([texture, appearance]));
    }
    hash.update(JSON.stringify(layoutBuildings(parseLevel(m)).lots));
    assert.equal(hash.digest('hex'), expected, id);
    assert.equal(m.scenery, undefined);
  }
});

test('the entire rear crane and both ends of the service lane sort on the correct side of the potrooms', () => {
  const d = footprintDepth(parseLevel(doc));
  const backShed = d(30.5, 10.5), frontShed = d(30.5, 13.5);
  assert.ok(d(34.5, 7.5) < backShed && backShed < frontShed);
  for (const x of [22.5, 30.5, 38.5]) assert.ok(d(x, 15.1) > frontShed);
  assert.equal(footprintDepth(parseLevel(load('china-steals-agent-2'))), null);
});

test('exterior brushes pick and erase a whole base without changing either grid', () => {
  const copy = structuredClone(doc);
  const count = copy.scenery.length;
  assert.equal(paintScenery(copy, -1, 0, '9'), false);
  assert.ok(paintScenery(copy, -30, 1, '9'));
  assert.equal(sceneryAt(copy, -26, 4).ch, '9');
  assert.ok(paintScenery(copy, -26, 4, null));
  assert.equal(copy.scenery.length, count);
  assert.deepEqual(copy.ground, doc.ground);
  assert.deepEqual(copy.blocks, doc.blocks);
});


test('every harvest brush has processed art, including the keyed multi-cell landmarks', () => {
  const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const files = new Set([manifest.ui[doc.art].src]);
  for (const bank of [doc.gorge, ...doc.gorge.cuts]) files.add(manifest.tex[bank.wall].src);
  for (const ch of new Set(doc.ground.join(''))) {
    files.add(manifest.tex[groundTexture(doc.theme, GROUND[ch].tex)].src);
  }
  for (const ch of new Set(doc.blocks.join('') + doc.scenery.map(p => p.ch).join(''))) {
    const sprite = blockAppearance(ch, doc.theme)?.sprite;
    if (sprite?.startsWith('rural_')) files.add(manifest.props[sprite].src);
  }
  for (const table of [manifest.props, manifest.tex]) {
    for (const [name, meta] of Object.entries(table)) if (name.startsWith('rural_')) files.add(meta.src);
  }
  for (const src of files) assert.ok(existsSync(new URL('../' + src, import.meta.url)), src);
});
