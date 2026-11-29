// A text picture of the world, for playing and checking levels without a screen.

import { ENEMY } from '../defs/units.js';
import { seeLevel } from './vision.js';
import { isActive } from './ai.js';
import { toDeg } from './util.js';

const LABELS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Draw the map as text. Blocks show as their level character; walkable ground
 * as a space (or '~' for water). Over that: '@' the player, a digit or letter
 * per machine (a camera that is off in lower case), '%' a body, 'D' a closed
 * door, '_' an open one, '$' a terminal, 'U' a container, '*' paperclip,
 * '&' datapad, '!' a pickup. Tiles a machine can see are ':' (sees anything)
 * and '.' (sees only a standing figure).
 */
// The desert's tiles, shown as the symbol of the kind of thing they are to the rules, so that the text map
// keeps one meaning per character (a palm is not a closed door, a monument not a dumpster): a date palm is a
// tree, saltbush a bush, a solar table low cover, a bollard a post, and every landmark a building.
const SHOWN = { D: 'T', h: 'b', Y: 'x', j: 'i', U: '#', A: '#', Q: '#', E: '#', W: '#', '|': '#' };

export function ascii(w, opts = {}) {
  const s = w.state;
  const { W, H } = w;
  const x0 = Math.max(0, opts.x0 ?? 0);
  const y0 = Math.max(0, opts.y0 ?? 0);
  const x1 = Math.min(W, opts.x1 ?? W);
  const y1 = Math.min(H, opts.y1 ?? H);
  const grid = [];
  for (let j = 0; j < H; j++) {
    const row = [];
    for (let i = 0; i < W; i++) {
      const b = w.level.json.blocks[j][i];
      const g = w.level.groundAt(i, j);
      row.push(b !== ' ' ? SHOWN[b] || b : g.walk ? ' ' : '~');
    }
    grid.push(row);
  }
  const put = (x, y, ch) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    if (i >= 0 && j >= 0 && i < W && j < H) grid[j][i] = ch;
  };
  if (opts.cones !== false) {
    for (const e of s.enemies) {
      if (!isActive(e) || e.state === 'looped' || e.disabled) continue;
      const R = Math.ceil(ENEMY[e.kind].range);
      for (let j = Math.max(0, Math.floor(e.y) - R); j <= Math.min(H - 1, Math.floor(e.y) + R); j++) {
        for (let i = Math.max(0, Math.floor(e.x) - R); i <= Math.min(W - 1, Math.floor(e.x) + R); i++) {
          if (grid[j][i] !== ' ' && grid[j][i] !== '.') continue;
          const lvl = seeLevel(w, e, i + 0.5, j + 0.5);
          if (lvl === 2) grid[j][i] = ':';
          else if (lvl === 1 && grid[j][i] === ' ') grid[j][i] = '.';
        }
      }
    }
  }
  for (const d of s.devices) put(d.x, d.y, d.type === 'door' ? (d.open ? '_' : 'D') : d.type === 'terminal' ? '$' : 'U');
  for (const it of s.items) put(it.x, it.y, it.type === 'clip' ? '*' : it.type === 'pad' ? '&' : '!');
  for (const b of s.bodies) if (!b.carried && !b.stashed) put(b.x, b.y, '%');
  const legend = [];
  s.enemies.forEach((e, n) => {
    const ch = LABELS[n % LABELS.length];
    // A machine that is off shows as its body ('%'), wherever that has been taken; a dead camera stays put.
    if (isActive(e) || ENEMY[e.kind].fixed) put(e.x, e.y, isActive(e) ? ch : ch.toLowerCase());
    legend.push(
      `${ch} ${e.id.padEnd(8)} ${e.kind.padEnd(8)} ${e.state.padEnd(11)} (${e.x.toFixed(1)},${e.y.toFixed(1)}) look ${((toDeg(e.look) + 360) % 360).toFixed(0).padStart(3)}° detect ${e.detect.toFixed(2)}${e.friendly ? ' friendly' : ''}${e.sees ? ' SEES' : ''}${e.disabled ? ' disabled' : ''}${e.vigilant ? ' vigilant' : ''}`,
    );
  });
  const p = s.player;
  for (const o of s.others) put(o.x, o.y, o.who[0]);
  put(p.x, p.y, '@');
  const lines = [];
  let ruler = '    ';
  for (let i = x0; i < x1; i++) ruler += i % 10 === 0 ? String((i / 10) % 10 | 0) : i % 5 === 0 ? '.' : ' ';
  lines.push(ruler);
  for (let j = y0; j < y1; j++) lines.push(String(j).padStart(3) + ' ' + grid[j].slice(x0, x1).join(''));
  lines.push(
    `t=${s.t.toFixed(1)} ${s.status} · player (${p.x.toFixed(1)},${p.y.toFixed(1)}) hp ${p.hp}${p.crouch ? ' crouched' : ''}${p.carrying ? ' carrying' : ''}${p.action ? ' doing ' + p.action.kind : ''} · alarms ${s.stats.alarms} kills ${s.stats.kills}`,
  );
  const objs = w.level.json.objectives.map((o) => `[${s.objectives[o.id] ? 'x' : ' '}] ${o.id}`).join('  ');
  if (objs) lines.push(objs);
  if (opts.legend !== false) lines.push(...legend);
  return lines.join('\n');
}
