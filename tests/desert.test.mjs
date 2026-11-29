import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BLOCKS, GROUND } from '../src/defs/tiles.js';
import { blankLevel, levelStamp, parseLevel } from '../src/sim/level.js';
import { createWorld } from '../src/sim/world.js';
import { seeLevel } from '../src/sim/vision.js';
import { buildingKinds, KINDS, layoutBuildings } from '../src/render/buildings.js';
import { groundTexture } from '../src/render/ground.js';
import { blockAppearance } from '../src/render/blocks.js';
import { blockOwner, paintBlock, clearFootprint } from '../src/editor/footprints.js';
import { portLayout, berthGeometry } from '../src/render/port.js';
import { Renderer } from '../src/render/renderer.js';
import { Camera, isoX, isoY } from '../src/render/iso.js';

const load = id => JSON.parse(readFileSync(new URL('../levels/' + id + '.json', import.meta.url)));

test('Night Tide keeps its reviewed inspection patrol and paints only intact foundations', () => {
  const doc = load('china-steals-agent-2');
  assert.equal(levelStamp(doc), '3:1hrfu3v');
  const assets = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const before = portLayout(parseLevel(doc), assets);
  assert.equal(before.buildings.length, 8);
  const tide = before.buildings.find(b => b.name === 'port_tide');
  assert.ok(tide);
  paintBlock(doc.blocks, tide.x + 1, tide.y + 1, 'x');
  const after = portLayout(parseLevel(doc), assets);
  assert.equal(after.covered[tide.y * doc.width + tide.x], 0);
  assert.equal(after.buildings.length, before.buildings.length - 1);
});

test('the painted container and original quay control select the same freight device at any zoom', () => {
  const world = createWorld(load('china-steals-agent-2'));
  const dock = world.state.devices.find(d => d.id === 'lighter');
  const assets = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const berth = berthGeometry(dock, assets.props.port_lighter);
  const cam = new Camera();
  const renderer = Object.assign(Object.create(Renderer.prototype), { world, berth, cam, anim: new Map() });
  const pick = ([x, y]) => renderer.pick((x-cam.x)*cam.zoom + cam.vw/2, (y-cam.y)*cam.zoom + cam.vh/2);
  for (const zoom of [.55, 1.4, 2.5]) {
    cam.zoom = zoom;
    cam.lookAt(88, 79);
    assert.equal(pick(berth.point(.41, .59))?.obj, dock);
    assert.equal(pick(berth.point(.61, .55))?.obj, dock);
    assert.equal(pick(berth.point(.57, .36))?.obj, dock);
    assert.equal(pick([isoX(dock.x,dock.y), isoY(dock.x,dock.y)])?.obj, dock);
    assert.equal(pick(berth.point(.2, .99)), null);
  }
});

test('the entire PV table gives low cover and a bronze plinth stops sight', () => {
  for (const [ch, sight] of [['Y', 1], ['U', 0]]) {
    const doc = blankLevel(12, 12, 'u');
    paintBlock(doc.blocks, 5, 5, ch);
    doc.entities.push({ id: 'g', type: 'enemy', kind: 'scout', x: 6.5, y: 3.5, facing: 90 });
    const w = createWorld(doc);
    const guard = w.state.enemies[0];
    guard.look = Math.PI / 2;
    assert.equal(seeLevel(w, guard, 6.5, 7.5), sight);
    assert.equal(w.level.walk[5 * w.W + 5], 1);
    assert.equal(w.level.walk[5 * w.W + 6], 1);
    assert.equal(w.level.hide[5 * w.W + 6], 0);
  }
  for (const [ch, original] of [['h', 'b'], ['D', 'T'], ['j', 'i'], ['Y', 'x']]) {
    for (const key of ['vis', 'walk', 'hide']) assert.equal(BLOCKS[ch][key], BLOCKS[original][key]);
  }
  for (const ch of ['u', 'e', 'k', 'z']) assert.equal(GROUND[ch].walk, true);
});

test('a landmark occupies its whole rectangle; repaint or erase any part in the editor', () => {
  for (const ch of ['Y', 'U', 'A', 'E', 'Q', 'W', 'v', 'V']) {
    const doc = blankLevel(9, 9);
    const rows = doc.blocks;
    assert.ok(paintBlock(rows, 2, 3, ch));
    const [w, h] = BLOCKS[ch].span;
    const lvl = parseLevel(doc);
    for (let j = 3; j < 3 + h; j++) for (let i = 2; i < 2 + w; i++) {
      assert.deepEqual(blockOwner(rows, i, j), { i: 2, j: 3, ch });
      assert.equal(lvl.vis[j * 9 + i], BLOCKS[ch].vis);
      assert.equal(lvl.walk[j * 9 + i], 1);
    }
    assert.ok(clearFootprint(rows, 1 + w, 2 + h));
    assert.equal(rows.join('').trim(), '');
    paintBlock(rows, 2, 3, ch);
    assert.ok(paintBlock(rows, 1 + w, 2 + h, 'x'));
    assert.equal(rows.join('').trim(), 'x');
    paintBlock(rows, 8, 8, 'o');
    assert.equal(paintBlock(rows, 8, 8, ch), false);
    assert.equal(rows[8][8], 'o');
  }
});

test('the Gulf uses its own lots and the first two missions use their original facade kit and tiles', () => {
  for (const id of ['stumbling-agents', 'trillion-dollar-cluster']) {
    const doc = load(id);
    assert.equal(buildingKinds(doc.theme), KINDS);
    for (const ch of new Set(doc.ground.join(''))) assert.equal(groundTexture(doc.theme, GROUND[ch].tex), GROUND[ch].tex);
    for (const ch of new Set(doc.blocks.join(''))) assert.equal(blockAppearance(ch, doc.theme, 2, 3), BLOCKS[ch]);
    assert.doesNotMatch(doc.blocks.join(''), /[YDhjUAQEW|]/);
    assert.doesNotMatch(doc.ground.join(''), /[uekz]/);
  }
  const doc = load('china-steals-agent-2');
  assert.equal(doc.theme, 'desert');
  const { lots } = layoutBuildings(parseLevel(doc));
  const roofs = lots.flatMap(lot => lot.items);
  assert.ok(roofs.some(it => it.name === 'gulf_panel'));
  const surfaces = new Set();
  for (const lot of lots) {
    const style = buildingKinds(lot.theme)[lot.ch].styles[lot.style];
    assert.match(style.base, /^gulf_/);
    surfaces.add(style.upper);
    assert.equal(lot.neon, null);
  }
  assert.equal(surfaces.size, 5);
  assert.doesNotMatch(doc.blocks.join(''), /[TOb]/);
  assert.doesNotMatch(doc.ground.join(''), /[fg]/);
  for (let j = 0; j < doc.height; j++) for (let i = 0; i < doc.width; i++) {
    const ch = doc.blocks[j][i];
    if (ch === '|') assert.equal(BLOCKS[blockOwner(doc.blocks, i, j).ch].shape, 'prop');
    const span = BLOCKS[ch]?.span;
    if (span) for (let y = j; y < j + span[1]; y++) for (let x = i; x < i + span[0]; x++) {
      if (x !== i || y !== j) assert.equal(doc.blocks[y][x], BLOCKS[ch].vis === 2 ? '|' : '+');
    }
  }
});
