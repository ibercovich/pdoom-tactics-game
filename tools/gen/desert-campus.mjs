// Apply the Gulf art direction to the *existing* mission document. The first
// generator uses the same transform for a fresh build. Running this on an
// already restyled document preserves subsequent editor work.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { serializeLevel } from '../../src/sim/level.js';
import { BLOCKS } from '../../src/defs/tiles.js';

export function desertCampus(level) {
  if (level.id !== 'china-steals-agent-2') throw new Error('Expected the switch island mission');
  if (level.theme === 'desert') return level;
  const ground = level.ground.map(row => [...row]);
  const blocks = level.blocks.map(row => [...row]);
  const rect = (x, y, w, h, f) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) f(i, j);
  };
  const pave = (x, y, w, h, tile) => rect(x, y, w, h, (i, j) => {
    if (ground[j][i] !== 'w') ground[j][i] = tile;
  });
  const stamp = (ch, x, y) => {
    const def = BLOCKS[ch];
    const [w, h] = def.span;
    rect(x, y, w, h, (i, j) => {
      if (ground[j][i] === 'w') throw new Error('A foundation crosses the canal');
      blocks[j][i] = def.vis === 2 ? '|' : '+';
    });
    blocks[y][x] = ch;
  };
  rect(0, 0, level.width, level.height, (i, j) => {
    const ch = ground[j][i];
    if ('fg'.includes(ch)) ground[j][i] = 'u';
    if (ch === 's') ground[j][i] = 'e';
    if (ch === 'd') ground[j][i] = 'p';
    if (ch === 'r') ground[j][i] = 'c';
    if ('TO'.includes(blocks[j][i])) blocks[j][i] = 'D';
    if (blocks[j][i] === 'b') blocks[j][i] = 'h';
  });

  // Dry salt pockets at the coastal end of the sand sea.
  rect(0, 0, level.width, level.height, (i, j) => {
    if (ground[j][i] === 'u' && j > 72 + 2 * Math.sin(i / 4) && (i + 2 * j) % 35 < 21) ground[j][i] = 'e';
  });

  // Surveyed strings, with a service lane between fields. Clear only the
  // scattered planting and stones inside these outlying leases.
  function field(x, y, w, h, pitch = 3) {
    rect(x, y, w, h, (i, j) => {
      if ('Dho'.includes(blocks[j][i])) blocks[j][i] = ' ';
    });
    for (let j = y; j < y + h; j += pitch) {
      for (let i = x; i + 1 < x + w; i += 2) {
        if (blocks[j][i] === ' ' && blocks[j][i + 1] === ' ' &&
            'ue'.includes(ground[j][i]) && 'ue'.includes(ground[j][i + 1])) stamp('Y', i, j);
      }
    }
  }
  field(0, 0, 26, 9); field(0, 12, 8, 24); field(0, 39, 8, 25);
  field(2, 67, 9, 10); field(22, 74, 14, 3);
  field(27, 34, 6, 10); field(26, 12, 14, 5);
  field(58, 0, 32, 5); field(92, 1, 8, 30); field(92, 34, 8, 40);
  field(66, 38, 8, 5); field(64, 46, 6, 4);
  // The two service roads meet the public span. Preserve every water tile
  // and the metal decks at the pedestrian crossings.
  pave(33, 24, 3, 39, '.'); pave(57, 24, 3, 47, '.');
  pave(30, 44, 3, 3, 'c'); pave(60, 44, 4, 3, 'c');
  pave(14, 65, 4, 3, '.');
  // Public-road PV tables repurpose the footprint of pairs of low barriers.
  for (const [x, y] of [[11, 69], [13, 69], [11, 32], [13, 32], [34, 26], [61, 32], [76, 33], [61, 60], [46, 50], [48, 50]]) stamp('Y', x, y);

  // Four utilities take the place of parts of the inherited rear building
  // masses. The functional rooms and the walls carrying cameras stay put.
  function forecourt(x, y, w, h) {
    pave(x, y, w, h, 'c');
    rect(x, y, w, h, (i, j) => {
      if ('HKJDho'.includes(blocks[j][i])) blocks[j][i] = ' ';
    });
  }
  forecourt(10, 50, 7, 7); stamp('A', 11, 53);
  forecourt(10, 10, 8, 8); stamp('W', 12, 14);
  forecourt(78, 7, 7, 6); stamp('Q', 80, 9);
  forecourt(65, 50, 6, 5); stamp('E', 66, 52);
  blocks[55][67] = blocks[55][70] = 'j';
  // The mail landing is scored into shallow stone treads. An avenue on the
  // far side of the dispatch approach leads the eye from the shore to the dome.
  rect(13, 75, 5, 7, (i, j) => {
    if (ground[j][i] === 'm') ground[j][i] = 'z';
  });
  for (const y of [57, 61, 65]) blocks[y][9] = 'D';
  for (const y of [26, 30, 34, 38]) blocks[y][37] = 'D';

  // Behind the island road, the western bay remains live switchgear. The
  // eastern bay opens onto a civic terrace. The monument first stood here, with its
  // plinth centred on (50,40); the owner of the game then asked for it bigger and "on
  // top of the sand somewhere" (2026-11-29). A court of four date palms keeps its place,
  // so that the island blocks movement and sight exactly as it did.
  pave(47, 37, 7, 7, 'k');
  for (const [i, j] of [[47, 39], [50, 41], [51, 41]]) blocks[j][i] = ' ';
  rect(49, 39, 2, 2, (i, j) => (blocks[j][i] = 'D'));
  // The monument: three tiles square, on open sand on the west bank beside the junction
  // where the island road leaves the bank. The pond lies behind it (up-screen), so however
  // tall it is, it hides nothing a player walks on.
  stamp('U', 26, 47);
  // Lower the rear parapet beside its camera pier. Across the road, a short
  // string of panels takes the place of the two oil drums on the service deck.
  for (const x of [47, 48, 49, 51]) blocks[37][x] = '=';
  stamp('Y', 45, 48);
  blocks[43][52] = 'j';
  blocks[43][44] = 'j';
  // The stone quay and apron stop at the actual waterline.
  rect(10, 18, 24, 15, (i, j) => {
    if (level.ground[j][i] === 's') ground[j][i] = 'c';
  });
  rect(60, 54, 31, 19, (i, j) => {
    if (level.ground[j][i] === 's') ground[j][i] = 'c';
  });

  level.theme = 'desert';
  level.ground = ground.map(row => row.join(''));
  level.blocks = blocks.map(row => row.join(''));
  return level;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = new URL('../../levels/china-steals-agent-2.json', import.meta.url);
  const json = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, serializeLevel(desertCampus(json)));
}
