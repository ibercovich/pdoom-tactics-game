// Restyle the current Jensen mission, preserving its complete traversal and
// vision grids. The older first-layout generator predates the playable Jensen.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BLOCKS } from '../../src/defs/tiles.js';
import { serializeLevel } from '../../src/sim/level.js';
import { paintBlock } from '../../src/editor/footprints.js';

function finishValley(level) {
  if (!level.gorge || (level.gorge.depth === 0.72 && level.gorge.wall === 'rock')) {
    level.gorge = {
      depth: 4.02, wall: 'rural_gorge_a',
      cuts: [{ rect: [6, 19, 12, 4], depth: 0.25, wall: 'rural_apron' }],
      landing: [6, 36.65],
    };
    // Set the three existing poles clear of both joints when converting
    // the old valley. Subsequent editor placements keep their coordinates.
    for (const p of level.scenery || []) {
      if (p.ch === '(' && p.line === 'railway' && [-26, -11, 7].includes(p.x) && p.y === 45) p.y = 48;
    }
  }
  level.canal ??= { rect: [6, 20, 12, 2] };
  level.canal.liftIntakeX ??= -1;
  for (const cut of level.gorge.cuts || []) delete cut.outfall;
  if (level.railway) return level; // Keep subsequent editor stamps and erasures.
  // The line leaves the bridge straight for three tiles before it bends south (the user saw it curve away
  // the moment it left the abutment, 2026-11-29).
  level.railway = { westY: 43, eastY: 50, bend: 9, tangent: 27, turnout: 15 };
  level.scenery ??= [];
  const siding = level.scenery.find(p => p.ch === '8');
  if (siding) Object.assign(siding, { x: 27, y: 46 });
  level.scenery.push(
    { ch: '{', x: -10, y: 42 },
    { ch: '[', x: 15, y: 19 },
    { ch: '}', x: 40, y: 6, line: 'rectifier' },
    { ch: ']', x: 16, y: 48 },
  );
  // The long span crosses the occupied yard. Both feet are out in the fields.
  for (const [x, y] of [[28, -49], [28, -35], [39, 52], [39, 66]]) {
    const tower = { ch: 'Z', x, y, line: 'rectifier' };
    if (y === -49 || y === 66) tower.repeat = true;
    level.scenery.push(tower);
  }
  for (const x of [-26, -11, 7, 20, 35, 50, 65]) {
    const pole = { ch: '(', x, y: x < 8 ? 48 : 52, line: 'railway' };
    if (x === -26 || x === 65) pole.repeat = true;
    level.scenery.push(pole);
  }
  return level;
}

export function harvestSmelter(level) {
  if (level.id !== 'covert-ai-projects') throw new Error('Expected the covert smelter mission');
  if (level.theme === 'rural') return finishValley(level);
  const ground = level.ground.map(row => [...row]);
  const blocks = level.blocks.map(row => [...row]);
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const tile = ground[y][x], block = blocks[y][x];
      if ('fgsd'.includes(tile)) {
        if (x >= 18 && x <= 46 && y >= 6 && y <= 38) ground[y][x] = 'c';
        else if (((x === 10 || x === 11) && y > 22) || tile === 'd') ground[y][x] = 't';
        else if (x < 10 || (y >= 18 && y <= 24) || x === 17 || y === 39) ground[y][x] = 'n';
        else ground[y][x] = (y < 12 && x < 30 || y > 32 && x < 17 || x >= 47) ? 'h' : 'a';
      }
      if (tile === 'l') ground[y][x] = 'b';
      if (block === 'T' && x > 10 && x !== 17 && (x + 3 * y) % 5 !== 0) blocks[y][x] = 'k';
      if (block === 'b' && ground[y][x] !== 'n' && (x + y) % 3) blocks[y][x] = 'g';
      if (tile === 'w' && x === 5 && (y % 11 < 4 || y % 7 === 1)) blocks[y][x] = 'r';
    }
  }
  // The pump uses an existing opaque obstacle beside the cooling-water intake.
  blocks[18][9] = 'y';
  blocks[40][30] = 'I';
  blocks[6][18] = blocks[38][46] = 'd';
  blocks[34][21] = blocks[31][39] = 'm';
  for (let y = 35; y <= 38; y++) for (let x = 31; x <= 32; x++) ground[y][x] = 'v';
  ground[33][25] = ground[33][26] = 'p';
  // New galvanised routes from the chillers to the two ends of the hall.
  for (let y = 9; y <= 16; y++) ground[y][44] = 'j';
  for (let x = 42; x <= 44; x++) ground[15][x] = 'j';
  for (let x = 19; x <= 22; x++) ground[17][x] = 'j';
  ground[18][19] = 'j';
  level.ground = ground.map(row => row.join(''));
  level.blocks = blocks.map(row => row.join(''));
  // Fill every former hall/tower cell with a complete opaque footprint.
  for (const [x, y, ch] of [[22, 6, '3'], [29, 6, '4'], [32, 6, '5'], [37, 6, '4'],
    [40, 6, '6'], [22, 9, '2'], [22, 12, '1'], [39, 9, '7'], [25, 33, 'f']]) {
    const [w, h] = BLOCKS[ch].span;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (BLOCKS[level.blocks[j][i]]?.vis !== 2) throw new Error('Structure would claim an open tile');
    }
    paintBlock(level.blocks, x, y, ch);
  }
  level.theme = 'rural';
  level.weather = 'clear';
  level.scenery = [
    { ch: '8', x: 19, y: -3 }, { ch: '9', x: 9, y: -12 },
    { ch: 'Z', x: 42, y: -3, line: 'rectifier' }, { ch: 'Z', x: 37, y: -12, line: 'rectifier' }, { ch: 'Z', x: 32, y: -21, line: 'rectifier' },
    { ch: '9', x: -17, y: 34 },
  ];
  level.blurb = 'Across the stubble fields, the old aluminium works is drawing a city’s worth of power. Its stacks are cold. Read the serial numbers inside.';
  level.briefing[2] = 'The smelter by the wheat fields was built forty years ago. When aluminium prices fell, the potlines went cold. The new fence went up this harvest. Get into the old potroom and read the serials on three racks. If they match chips signed off as scrap, Jensen will recognise his own silicon.';
  return finishValley(level);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = new URL('../../levels/covert-ai-projects.json', import.meta.url);
  writeFileSync(path, serializeLevel(harvestSmelter(JSON.parse(readFileSync(path, 'utf8')))));
}
