// Night Tide's working buildings sit on the foundations of the original lots.
// All coordinates here describe paint. Devices keep their simulation positions.
import { isoX, isoY } from './iso.js';

export const isNightPort = (doc) => doc.id === 'china-steals-agent-2' && doc.theme === 'desert';

// Only replace complete foundations. A repainted lot in an editor copy goes
// back to the ordinary tile renderer, including its original roof furniture.
const foundations = [
  ['port_dispatch', 17, 52, 4, 5, 'H'],
  ['port_tide', 18, 12, 7, 6, 'H'],
  ['port_training', 60, 7, 18, 6, 'J'],
  ['port_freight', 71, 52, 10, 3, 'J'],
  ['port_rollers', 72, 64, 3, 1, 'P'],
  ['port_rollers', 77, 64, 3, 1, 'P'],
  ['port_pumps', 14, 22, 2, 1, 'P'],
  ['port_pumps', 20, 22, 2, 1, 'P'],
];
const layouts = new WeakMap();
const rackFaces = [[67, 21], [73, 21], [79, 21], [67, 27], [73, 27]];
export function portLayout(level, assets) {
  if (!isNightPort(level.json)) return null;
  if (layouts.has(level)) return layouts.get(level);
  const covered = new Uint8Array(level.W * level.H);
  const buildings = [];
  for (const [name, x, y, w, h, tile] of foundations) {
    const sprite = assets.props[name];
    if (
      !sprite ||
      !Array.from({ length: h }, (_, j) => level.json.blocks[y + j]?.slice(x, x + w)).every((row) => row === tile.repeat(w))
    ) continue;
    for (let j = y; j < y + h; j++) covered.fill(1, j * level.W + x, j * level.W + x + w);
    buildings.push({ name, x, y, w, h, sprite });
  }
  const dock = level.json.entities.find((e) => e.id === 'lighter' && e.look === 'freight');
  const result = { buildings, covered, dock };
  layouts.set(level, result);
  return result;
}

export function addPortStatics(layout, level, assets, depth, statics, contact) {
  function place(name, sprite, x, y, radius) {
    statics.push({
      img: sprite.img,
      x: isoX(x, y) - sprite.w / 2,
      y: isoY(x, y) - sprite.h * (1 + sprite.foot),
      w: sprite.w,
      h: sprite.h,
      d: depth(x, y) + .03,
      a: 1,
      tall: true,
      portName: name,
    });
    contact.push({ x, y, r: radius, img: sprite.img, w: sprite.w, h: sprite.h, foot: sprite.foot });
  }
  for (const { name, sprite, x, y, w, h } of layout.buildings) {
    place(name, sprite, x + w / 2, y + h / 2, Math.min(w, h) * .65);
  }
  const door = level.json.entities.find((e) => e.id === 'bayDoor' && e.type === 'door');
  if (door && assets.props.port_canopy) place('port_canopy', assets.props.port_canopy, door.x - .2, door.y + .10, .7);
  const hatch = level.json.entities.find((e) => e.id === 'westCase' && e.look === 'gpu');
  if (hatch && assets.props.port_counter) place('port_counter', assets.props.port_counter, hatch.x - 1, hatch.y - 2, .7);
  if (level.json.transfer) {
    for (const [index, [i, j]] of rackFaces.entries()) {
      if (level.json.blocks[j]?.[i] !== 'S') continue;
      // Place the indicator on the front face of the actual rack. Its narrow
      // bounds and painter's depth keep it behind anyone walking the aisle.
      statics.push({
        x: isoX(i + .18, j + .92),
        y: isoY(i + .18, j + .92, 1.42),
        d: depth(i + .5, j + .5) + .04,
        w: 25,
        h: 15,
        tall: false,
        a: 1,
        transferBank: index,
      });
    }
  }
}

function line(g, ax, ay, bx, by, color, width) {
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

// These are recessed tracks, painted markings and grilles in the existing
// open rooms. None of them suggest an extra obstacle or cross a doorway.
export function paintPortWorks(g, port, pattern, i0, j0, i1, j1) {
  function near(x, y, w, h) {
    return x + w >= i0 && x <= i1 && y + h >= j0 && y <= j1;
  }
  function slab(x, y, w, h, pitch, opacity) {
    g.globalAlpha = opacity;
    g.fillStyle = pattern;
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
    for (let i = x + pitch; i < x + w; i += pitch) line(g, i, y, i, y + h, '#484b49', .028);
    for (let j = y + pitch; j < y + h; j += pitch) line(g, x, j, x + w, j, '#484b49', .028);
  }
  function stripe(x, y, w, h) {
    g.strokeStyle = '#b09359';
    g.lineWidth = .055;
    g.strokeRect(x, y, w, h);
  }
  g.save();
  for (const { name } of port.buildings) {
    if (name === 'port_freight' && near(67, 56, 19, 13)) {
      slab(67.61, 56.61, 17.78, 8.78, 2, .58);
      slab(67.61, 65.39, 9.78, 3, 2, .58);
      for (const y of [59.14, 61.06]) {
        line(g, 68.1, y, 84.9, y, '#263033', .12);
        line(g, 68.1, y, 84.9, y, '#949797', .035);
      }
      for (const x of [72, 77]) {
        stripe(x - .18, 63.8, 3.36, 1.34);
        stripe(x - .18, 58.8, 3.36, 1.34);
      }
      g.setLineDash([.55, .37]);
      line(g, 67.8, 63.52, 76.7, 63.52, '#baaa85', .065);
      g.setLineDash([]);
    }
    if (name === 'port_training' && near(62, 15, 24, 17)) {
      slab(62.61, 15.61, 22.78, 15.78, 1, .32);
      for (const y of [18.66, 24.66]) {
        line(g, 64.1, y, 81.7, y, '#283b43', .28);
        line(g, 64.1, y, 81.7, y, '#74898b', .055);
        for (const x of [66, 72, 78]) line(g, x + .5, y, x + .5, y + .55, '#849e9f', .09);
      }
    }
    if (name === 'port_dispatch' && near(14, 58, 10, 7)) {
      for (const y of [59.4, 61.4]) stripe(15.1, y, 2.45, 1.45);
      g.setLineDash([.36, .24]);
      line(g, 17.5, 64, 17.5, 61.85, '#978659', .072);
      g.setLineDash([]);
    }
    if (name === 'port_tide' && near(13, 12, 17, 16)) {
      // Chain race leaving the wheel, turning along the back of the control
      // room and entering the existing water pocket east of its wall.
      const race = [[21, 17.72], [21, 18.68], [27.58, 18.68], [27.58, 20.65]];
      for (const [width, color] of [[.74, '#938977'], [.54, '#414749'], [.31, '#222628']]) {
        g.beginPath();
        race.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        g.lineJoin = 'round';
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke();
      }
      for (let x = 21.15; x < 27.55; x += .22) {
        g.strokeStyle = '#978a71';
        g.lineWidth = .045;
        g.beginPath();
        g.ellipse(x, 18.68, .14, .072, 0, 0, Math.PI * 2);
        g.stroke();
      }
      for (let y = 18.87; y < 20.6; y += .19) {
        line(g, 27.36, y, 27.79, y, '#7e817b', .065);
      }
      for (const x of [14, 20]) {
        stripe(x - .08, 21.9, 2.18, 1.2);
        line(g, x + 1, 21.9, x + 1, 20.6, '#788c89', .18);
      }
    }
  }
  g.restore();
}

// Cast the old metal landing and its adjoining strip of shore in concrete.
// The slip water and the end of the walkable bank remain visible on both sides.
export function paintQuay(g, doc, dock, concrete) {
  const x = Math.floor(dock.x), y = Math.floor(dock.y);
  g.save();
  g.beginPath();
  for (let j = y; j < y + 10; j++) {
    for (let i = x - 7; i < x + 3; i++) {
      const tile = doc.ground[j]?.[i];
      if (tile && tile !== 'w' && (j < y + 2 || i < x - 1)) g.rect(i, j, 1.003, 1.003);
    }
  }
  g.clip();
  g.fillStyle = concrete;
  g.fillRect(x - 7, y, 10, 10);
  for (let j = y; j <= y + 10; j++) line(g, x - 7, j, x + 3, j, '#5c5752', .036);
  for (let i = x - 7; i <= x + 3; i += 2) line(g, i, y, i, y + 10, '#5c5752', .035);
  // Retain the planted hiding spots in open beds in the apron.
  for (let j = y; j < y + 10; j++) {
    for (let i = x - 7; i < x + 3; i++) {
      if (doc.blocks[j]?.[i] !== 'h') continue;
      g.fillStyle = '#82705b';
      g.fillRect(i - .13, j - .09, 1.25, 1.16);
      g.strokeStyle = '#b2a18c';
      g.lineWidth = .06;
      g.strokeRect(i - .13, j - .09, 1.25, 1.16);
    }
  }
  for (const [ax, ay, bx, by] of [[x - 1.12, y + 2, x - 1.12, y + 9], [x - 1, y + 1.88, x + 3, y + 1.88]]) {
    line(g, ax, ay, bx, by, '#a69165', .14);
    g.setLineDash([.21, .21]);
    line(g, ax, ay, bx, by, '#494643', .13);
    g.setLineDash([]);
  }
  g.restore();
}

// The stern lies just beyond the seaward edge of the original loading pier.
// Register the painted keel to the map's south axis without stretching cabin
// doors vertically. Coordinates on board are fractions of the sprite.
export function berthGeometry(dock, sprite) {
  const sternX = isoX(dock.x + .77, dock.y + 3.11), sternY = isoY(dock.x + .77, dock.y + 3.11);
  const w = sprite.w, h = sprite.h, shear = -.17;
  const x = sternX - .94 * w, y = sternY - .43 * h - shear * .94 * w;
  const point = (u, v) => [x + u * w, y + v * h + shear * u * w];
  return {
    x,
    y,
    w,
    h,
    shear,
    point,
    bounds: { x0: x, x1: Math.max(x + w, isoX(dock.x, dock.y) + 72), y0: y + shear * w - 30, y1: y + h + 8 },
  };
}

function deckLine(g, a, b, color, width) {
  line(g, ...a, ...b, color, width);
}

function mooringFace(g, shore) {
  const along = (end, drop = 0) => {
    const [x, y] = shore(-1.51, end);
    return [x, y + drop];
  };
  // The vertical face is on the existing west bank. Two separate fender
  // dolphins carry mooring loads beyond its end, with open water between.
  const start = 1.5, end = 7.95;
  g.fillStyle = '#514e48';
  g.beginPath();
  g.moveTo(...along(start));
  g.lineTo(...along(end));
  g.lineTo(...along(end, 11));
  g.lineTo(...along(start, 11));
  g.closePath();
  g.fill();
  deckLine(g, along(start), along(end), '#b6a58a', 3.2);
  deckLine(g, along(start, 10), along(end, 10), '#3a3e3c', 2);
  for (let t = 2; t < end; t += 1.25) {
    deckLine(g, along(t, 2), along(t, 10), '#333838', 1);
    deckLine(g, along(t + .4, 3), along(t + .4, 11), '#272b28', 5);
  }
  // A narrow steel rubbing beam on piles continues the quay at the shoal.
  // There is no pedestrian deck over the sea.
  deckLine(g, along(end, 6), along(14.1, 6), '#322e29', 6);
  deckLine(g, along(end, 4), along(14.1, 4), '#a0947b', 3);
  for (const t of [9.2, 11.7, 14.1]) {
    const [px, py] = along(t, 4);
    for (const dx of [-7, 7]) line(g, px + dx, py + 1, px + dx, py + 14, '#3e4039', 4);
    g.fillStyle = '#6e6958';
    g.beginPath();
    g.ellipse(px, py, 13, 6, 0, 0, 2 * Math.PI);
    g.fill();
    line(g, px, py - 1, px, py - 8, '#986e33', 5);
    line(g, px - 4, py - 8, px + 4, py - 8, '#dbb66e', 3);
  }
}

export function drawBerth(g, d, berth, assets) {
  const { x, y, w, h, shear, point } = berth;
  const shore = (dx, dy) => [isoX(d.x + dx, d.y + dy), isoY(d.x + dx, d.y + dy)];
  mooringFace(g, shore);
  g.save();
  g.transform(1, shear, 0, 1, x, y);
  g.drawImage(assets.props.port_lighter.img, 0, 0, w, h);
  g.restore();
  const [postX, postY] = shore(-1.51, 14.1);
  const fairlead = point(.31, .579);
  deckLine(g, [postX, postY - 5], fairlead, '#393129', 3);
  deckLine(g, [postX, postY - 6], fairlead, '#b39266', 1.2);

  drawReceivingCrate(g, d, assets, ...shore(0, 0));
}

function drawReceivingCrate(g, dock, assets, x, y) {
  const crate = assets.props.port_receiving_crate;
  if (!crate) return;
  g.save();
  // Work in sprite pixels so the cargo and the faceplate scale together.
  g.translate(x - crate.w / 2, y - crate.h * (1 + crate.foot));
  g.scale(crate.w / 178, crate.h / 96);
  const contact = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  contact.addColorStop(0, 'rgba(14,17,17,.53)');
  contact.addColorStop(1, 'rgba(14,17,17,0)');
  g.save();
  g.transform(88, -12, 0, 16, 92, 81);
  g.fillStyle = contact;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  g.drawImage(crate.img, 0, 0, 178, 96);

  const gpu = assets.props.gpu_box;
  for (let i = 0; gpu && i < Math.min(3, dock.loads.length); i++) {
    g.save();
    g.translate(43 * i, -5.7 * i);
    // The foam dividers and front rim sit above the cargo.
    g.beginPath();
    g.moveTo(25, 26); g.lineTo(62, 21); g.lineTo(80, 34); g.lineTo(43, 40);
    g.closePath();
    g.clip();
    g.drawImage(gpu.img, 27, 19, 51, 24);
    g.restore();
  }
  g.transform(1, -.133, 0, 1, 106, 60.4);
  g.font = 'bold 28px Menlo, Consolas, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = dock.loads.length >= dock.quota ? '#a0eac3' : '#f4d39b';
  g.fillText(`${dock.loads.length}/${dock.quota}`, 0, 1);
  g.restore();
}

// Project a click back onto the ship painting. Only the open container is an
// additional visual target; commands still go to the very same dock device.
const containerOutline = [[.328, .485], [.364, .476], [.575, .338], [.63, .40], [.63, .575], [.441, .716], [.367, .642], [
  .328,
  .634,
]];
export function onCargo(berth, px, py) {
  const u = (px - berth.x) / berth.w, v = (py - berth.y - berth.shear * (px - berth.x)) / berth.h;
  let inside = false;
  let [ax, ay] = containerOutline.at(-1);
  for (const [bx, by] of containerOutline) {
    if ((ay > v) !== (by > v) && u < ax + (v - ay) * (bx - ax) / (by - ay)) inside = !inside;
    ax = bx;
    ay = by;
  }
  return inside;
}

function operation(state, id) {
  for (const p of [state.player, ...state.others]) {
    if (p.action?.kind === 'use' && p.action.id === id) return Math.min(1, p.action.t / p.action.dur);
  }
  return 0;
}

export function drawTransferBank(g, sp, state) {
  g.save();
  g.transform(1, .5, 0, 1, sp.x, sp.y);
  g.fillStyle = '#142525';
  g.fillRect(0, 0, 23, 4.5);
  for (let k = 0; k < 5; k++) {
    g.fillStyle = sp.transferBank * 5 + k < state.sent ? '#334040' : '#93f4de';
    g.fillRect(1 + k * 4.4, 1, 3.2, 2.5);
  }
  g.restore();
}

export function drawChainWheel(g, sp, state) {
  const turn = state.flags.sailed ? 1 : operation(state, 'chain');
  if (!turn) return;
  // The visible part of the turning wheel is behind the stone jamb. Clip
  // the spoke highlights to that arch so the chain stays in its groove.
  g.save();
  g.translate(sp.x + .371 * sp.w, sp.y + .660 * sp.h);
  g.transform(.60, .29, 0, 1, 0, 0);
  g.beginPath();
  g.moveTo(-4, 2);
  g.lineTo(-64, 6);
  g.lineTo(-68, -38);
  g.lineTo(-32, -79);
  g.lineTo(-12, -62);
  g.closePath();
  g.clip();
  for (let k = 0; k < 10; k++) {
    const a = turn * Math.PI * 2 + k * Math.PI / 5, ax = Math.cos(a), ay = Math.sin(a);
    line(g, ax * 12, ay * 12, ax * 72, ay * 72, '#54483d', 4);
    line(g, ax * 13, ay * 13, ax * 70, ay * 70, '#87705a', 1.2);
  }
  g.restore();
}

function dial(g, x, y, fraction, radius) {
  g.fillStyle = '#252c2e';
  g.strokeStyle = '#a88b62';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  const angle = 2.42 + 3.8 * fraction;
  line(g, x, y, x + Math.cos(angle) * (radius - 1), y + Math.sin(angle) * (radius - 1), '#ffcb76', 1.7);
}

export function drawPortInstrument(g, d, state, cx, cy, assets, transfer) {
  if (d.id === 'prime' || d.id === 'chain') {
    const prime = d.id === 'prime', flag = prime ? 'pressure' : 'sailed';
    const progress = state.flags[flag] ? 1 : operation(state, d.id);
    dial(g, cx + 8, cy - 39, progress, 7);
  }
  if (d.id === 'release' && assets.props.port_relay) {
    const s = assets.props.port_relay, px = cx - s.w / 2, py = cy - s.h * (1 + s.foot);
    g.drawImage(s.img, px, py, s.w, s.h);
    const f = state.flags.gates ? 1 : operation(state, d.id);
    for (const [u, v] of [[.457, .54], [.735, .51]]) dial(g, px + u * s.w, py + v * s.h, f, 6.1);
  }
  if (d.id === 'trainingFeed' && assets.props.port_feed && transfer) {
    const s = assets.props.port_feed, px = cx - s.w / 2, py = cy - s.h * (1 + s.foot);
    g.drawImage(s.img, px, py, s.w, s.h);
    g.save();
    g.transform(1, .22, 0, 1, px + .12 * s.w, py + .39 * s.h);
    g.fillStyle = '#172124';
    g.fillRect(0, 0, 43, 16);
    for (let i = 0; i < transfer.pieces; i++) {
      g.fillStyle = i < state.sent ? '#304145' : '#8afbe8';
      g.fillRect(2 + Math.floor(i / 5) * 8, 2 + (i % 5) * 2.6, 5, 1.6);
    }
    g.restore();
    return true;
  }
  return false;
}
