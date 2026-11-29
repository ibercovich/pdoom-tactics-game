// What a level is made of. A level stores two character grids: the ground and
// the things standing on it. One character per tile keeps a level readable and
// editable as text.

/**
 * Ground types.
 * organic: 0 = man-made with straight edges; 1+ = natural, drawn with ragged
 * edges that creep over the neighbours (a higher number creeps over a lower).
 */
export const GROUND = {
  '.': { id: 'asphalt', name: 'Asphalt', tex: 'asphalt', walk: true, organic: 0, color: '#23272f' },
  c: { id: 'concrete', name: 'Concrete', tex: 'concrete', walk: true, organic: 0, color: '#4a4f58' },
  p: { id: 'pavement', name: 'Pavement', tex: 'pavement', walk: true, organic: 0, color: '#3d424c' },
  m: { id: 'metal', name: 'Metal deck', tex: 'metal', walk: true, organic: 0, color: '#353d4a' },
  l: { id: 'lab', name: 'Lab floor', tex: 'lab', walk: true, organic: 0, color: '#2c3a48' },
  w: { id: 'water', name: 'Water', tex: 'water', walk: false, organic: 0, color: '#0f2b3a', water: true },
  d: { id: 'dirt', name: 'Dirt', tex: 'dirt', walk: true, organic: 1, color: '#3d3329' },
  s: { id: 'gravel', name: 'Gravel', tex: 'gravel', walk: true, organic: 2, color: '#474640' },
  r: { id: 'rock', name: 'Rock', tex: 'rock', walk: true, organic: 3, color: '#3b3f44' },
  f: { id: 'forest', name: 'Forest floor', tex: 'forest', walk: true, organic: 4, color: '#26301f' },
  g: { id: 'grass', name: 'Grass', tex: 'grass', walk: true, organic: 5, color: '#2c4225' },
};

/**
 * Things on a tile.
 * shape: 'box' is an extruded block textured on its faces; 'prop' is a sprite;
 *        'fence' is a thin see-through barrier that joins its neighbours.
 * vis:   0 = can be seen through, 1 = low cover (hides a crouching figure),
 *        2 = blocks sight.
 * walk:  can be walked through.
 * hide:  a crouching figure standing in it cannot be seen.
 */
function box(id, name, h, side, top, extra = {}) {
  return { id, name, shape: 'box', h, side, top, walk: false, vis: h >= 1 ? 2 : 1, ...extra };
}
function prop(id, name, h, extra = {}) {
  return { id, name, shape: 'prop', h, sprite: id, walk: false, vis: 2, ...extra };
}

export const BLOCKS = {
  '#': box('wall_concrete', 'Concrete wall', 1.7, 'wall_concrete', 'roof_concrete'),
  B: box('wall_brick', 'Brick wall', 1.7, 'wall_brick', 'roof_concrete'),
  M: box('wall_metal', 'Metal wall', 1.7, 'wall_metal', 'roof_metal'),
  L: box('wall_lab', 'Lab wall', 1.7, 'wall_lab', 'roof_metal'),
  G: box('wall_glass', 'Glass wall', 1.7, 'wall_glass', 'roof_metal', { vis: 0, glass: true }),
  // The wall of a room you look into: drawn as a thin panel cut off low, so the
  // inside can be seen. It still blocks sight and movement like any wall.
  N: box('wall_cut', 'Room wall (cutaway)', 0.85, 'wall_lab', 'roof_metal', { vis: 2, thin: 0.2, cut: true }),
  H: box('building', 'Building', 4.4, 'facade', 'roof_gravel', { variants: 4 }),
  K: box('tower', 'Tower', 7, 'facade_tower', 'roof_gravel', { variants: 4 }),
  J: box('hall', 'Datacentre hall', 2.8, 'wall_hall', 'roof_metal', { variants: 2 }),
  '=': box('barrier', 'Low barrier', 0.55, 'wall_concrete', 'roof_concrete'),
  x: box('crate', 'Crate', 0.62, 'crate', 'crate_top', { inset: 0.1 }),
  X: box('crate_stack', 'Crate stack', 1.3, 'crate', 'crate_top', { inset: 0.06 }),
  C: box('container', 'Shipping container', 1.4, 'container', 'container_top', { variants: 3 }),
  S: box('server', 'Server rack', 1.55, 'server', 'server_top', { inset: 0.08, light: { color: '#28e0ff', r: 1.6, a: 0.25 } }),
  '^': box('cliff', 'Cliff', 2.3, 'cliff', 'rock', { variants: 2 }),
  F: { id: 'fence', name: 'Chain-link fence', shape: 'fence', h: 1.3, walk: false, vis: 0 },
  T: prop('tree_pine', 'Pine', 3.4, { variants: 3 }),
  O: prop('tree_oak', 'Broadleaf tree', 3, { variants: 3 }),
  b: prop('bush', 'Bush (hiding place)', 0.8, { walk: true, vis: 0, hide: true, variants: 3 }),
  R: prop('boulder', 'Boulder', 1.2, { variants: 2 }),
  o: prop('rock_small', 'Small rock', 0.5, { vis: 1, variants: 2 }),
  i: prop('lamp', 'Street lamp', 2.6, { vis: 0, light: { color: '#ffc46b', r: 5.2, a: 0.55, z: 2.4 } }),
  n: prop('neon', 'Neon sign', 2.4, { vis: 0, light: { color: '#ff3bd0', r: 4.4, a: 0.5, z: 1.8 } }),
  // A car covers two tiles: 'v' runs along x and 'V' along y, each followed by a '+'.
  v: prop('car', 'Car (lengthwise x)', 0.9, { vis: 1, variants: 2, span: [2, 1] }),
  V: prop('car', 'Car (lengthwise y)', 0.9, { vis: 1, variants: 2, span: [1, 2], mirror: true }),
  '+': { id: 'blocker', name: 'Invisible low obstacle', shape: 'none', h: 0.9, walk: false, vis: 1 },
  q: prop('barrel', 'Barrel', 0.7, { vis: 1 }),
  t: prop('transformer', 'Transformer', 1.5, { light: { color: '#5ad1ff', r: 2.2, a: 0.3, z: 1 } }),
  a: prop('antenna', 'Antenna', 2.8, { vis: 0 }),
  P: prop('cooler', 'Cooling unit', 1, { vis: 1 }),
};

export const GROUND_CHARS = Object.keys(GROUND);
export const BLOCK_CHARS = Object.keys(BLOCKS);
export const EMPTY = ' ';
