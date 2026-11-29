// A prop's rectangle lives in the document, so pathfinding, sight, undo and
// hand edits all see the same occupied cells.
import { BLOCKS, EMPTY } from '../defs/tiles.js';

const spanning = Object.entries(BLOCKS).filter(([, def]) => def.span && !def.sceneryOnly);
const filler = def => def.vis === 2 ? '|' : '+';

export function blockOwner(rows, x, y) {
  const ch = rows[y]?.[x];
  if (ch === '+' || ch === '|') {
    for (const [anchor, def] of spanning) {
      if (filler(def) !== ch) continue;
      for (let j = y - def.span[1] + 1; j <= y; j++) {
        for (let i = x - def.span[0] + 1; i <= x; i++) {
          if (rows[j]?.[i] === anchor) return { i, j, ch: anchor };
        }
      }
    }
  }
  return { i: x, j: y, ch };
}

function write(rows, x, y, ch) {
  rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
}

export function clearFootprint(rows, x, y) {
  const { i, j, ch } = blockOwner(rows, x, y);
  if (!ch || ch === EMPTY) return false;
  const def = BLOCKS[ch];
  const [w, h] = def?.span || [1, 1];
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if ((!dx && !dy) || rows[j + dy]?.[i + dx] === filler(def)) write(rows, i + dx, j + dy, EMPTY);
    }
  }
  return true;
}

export function paintBlock(rows, i, j, ch) {
  const def = BLOCKS[ch];
  if (def.sceneryOnly) return false;
  const [w, h] = def.span || [1, 1];
  if (!rows[j]?.[i] || !rows[j + h - 1]?.[i + w - 1] || blockOwner(rows, i, j).ch === ch) return false;
  for (let y = j; y < j + h; y++) {
    for (let x = i; x < i + w; x++) clearFootprint(rows, x, y);
  }
  for (let y = j; y < j + h; y++) {
    for (let x = i; x < i + w; x++) write(rows, x, y, x === i && y === j ? ch : filler(def));
  }
  return true;
}

// Scenery uses a separate layer, even where it shares water or a foundation.
export function sceneryAt(doc, x, y) {
  return doc.scenery?.find(p => {
    const [w, h] = BLOCKS[p.ch]?.span || [1, 1];
    return x >= p.x && x < p.x + w && y >= p.y && y < p.y + h;
  });
}

export function paintScenery(doc, x, y, ch) {
  if (!ch) {
    const old = sceneryAt(doc, x, y);
    if (!old) return false;
    doc.scenery.splice(doc.scenery.indexOf(old), 1);
    return true;
  }
  const def = BLOCKS[ch];
  if (doc.theme !== 'rural' || !def?.span || (!def.sceneryOnly && def.vis !== 2)) return false;
  const [w, h] = def.span;
  for (let j = Math.max(y, 0); j < Math.min(y + h, doc.height); j++) {
    for (let i = Math.max(x, 0); i < Math.min(x + w, doc.width); i++) {
      if (ch === '[' || (ch === '{' && doc.ground[j][i] === 'w')) continue;
      if (ch === '}' && BLOCKS[doc.blocks[j][i]]?.vis === 2) continue;
      return false;
    }
  }
  if (sceneryAt(doc, x, y)?.ch === ch) return false;
  const p = { ch, x, y };
  if (ch === 'Z') p.line = doc.scenery?.findLast(q => q.ch === ch)?.line || 'grid';
  if (ch === '}') p.line = doc.scenery?.find(q => q.ch === 'Z')?.line || 'grid';
  if (ch === '(') p.line = 'railway';
  doc.scenery = (doc.scenery || []).filter(q => {
    const [qw, qh] = BLOCKS[q.ch]?.span || [1, 1];
    return q.x + qw <= x || q.y + qh <= y || q.x >= x + w || q.y >= y + h;
  });
  doc.scenery.push(p);
  return true;
}
