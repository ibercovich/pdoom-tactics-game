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
  // The muddy margin of a lake or pond: to the rules it is water (nobody walks on it, nothing is hidden by it),
  // to the eye it is bank. Painting some of a square of water with it gives the water an outline of its own.
  ';': { id: 'shore', name: 'Muddy shore (no footing)', tex: 'dirt', walk: false, organic: 1, color: '#33302a', shore: true },
  s: { id: 'gravel', name: 'Gravel', tex: 'gravel', walk: true, organic: 2, color: '#474640' },
  r: { id: 'rock', name: 'Rock', tex: 'rock', walk: true, organic: 3, color: '#3b3f44' },
  f: { id: 'forest', name: 'Forest floor', tex: 'forest', walk: true, organic: 4, color: '#26301f' },
  g: { id: 'grass', name: 'Grass', tex: 'grass', walk: true, organic: 5, color: '#2c4225' },
  a: { id: 'stubble', name: 'Cut wheat stubble', tex: 'rural_stubble', walk: true, organic: 3, color: '#756043' },
  h: { id: 'wheat', name: 'Standing wheat rows', tex: 'rural_wheat', walk: true, organic: 4, color: '#88734c' },
  n: { id: 'pasture', name: 'Rough pasture', tex: 'rural_pasture', walk: true, organic: 2, color: '#566047' },
  t: { id: 'farm_track', name: 'Rutted farm track', tex: 'rural_track', walk: true, organic: 5, color: '#705843' },
  j: { id: 'cable_tray', name: 'Flush cable tray', tex: 'rural_apron', walk: true, organic: 0, color: '#63717c' },
  v: { id: 'weighbridge', name: 'Weighbridge deck', tex: 'metal', walk: true, organic: 0, color: '#52565a' },
  b: { id: 'potline', name: 'Stripped potline floor', tex: 'rural_potfloor', walk: true, organic: 0, color: '#474c50' },
  u: { id: 'sand', name: 'Rippled sand', tex: 'gulf_sand', walk: true, organic: 5, color: '#9c8c77' },
  e: { id: 'sabkha', name: 'Coastal salt flat', tex: 'gulf_sabkha', walk: true, organic: 2, color: '#928879' },
  k: { id: 'plaza', name: 'Inlaid limestone', tex: 'gulf_plaza', walk: true, organic: 0, color: '#b0a496' },
  z: { id: 'quay_steps', name: 'Stone landing steps', tex: 'gulf_plaza', walk: true, organic: 0, color: '#968b7b' },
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
  Y: prop('gulf_panel', 'Photovoltaic table', 0.85, { vis: 1, span: [2, 1] }),
  D: prop('tree_date', 'Date palm', 3.4, { sprite: 'gulf_palm' }),
  h: prop('gulf_saltbush', 'Saltbush (hiding place)', 0.8, { walk: true, vis: 0, hide: true }),
  // The north-west tile anchors a landmark sprite. The other cells of its
  // rectangular base use |, the opaque counterpart of a car's +.
  U: prop('gulf_monument', 'Bronze double monument', 8.6, { span: [3, 3] }),
  j: prop('gulf_bollard', 'Promenade light', 0.6, { vis: 0, light: { color: '#ffe0a7', r: 2.6, a: 0.38, z: 0.48 } }),
  A: prop('gulf_atrium', 'Dispatch atrium', 3.6, { span: [4, 4] }),
  Q: prop('gulf_chillers', 'District cooling plant', 3.4, { span: [4, 4] }),
  E: prop('gulf_dish', 'Earth station', 4.2, { span: [3, 3] }),
  W: prop('gulf_windtower', 'Wind observatory', 6.0, { span: [3, 3] }),
  '1': prop('rural_potroom', 'East potroom', 2.4, { span: [17, 3] }),
  '2': prop('rural_potroom_west', 'West potroom', 2.4, { span: [17, 3] }),
  '3': prop('rural_silos', 'Alumina silos and conveyor', 4.6, { span: [7, 3] }),
  '4': prop('rural_stack', 'Gas treatment stack', 5.8, { span: [3, 3] }),
  '5': prop('rural_crane', 'Travelling crane and moulds', 2.6, { span: [5, 3] }),
  '6': prop('rural_bus', 'Rectifier busbars', 2.4, { span: [4, 3] }),
  '7': prop('rural_casthouse', 'Casthouse', 2.6, { span: [5, 6], mirror: true }),
  '8': prop('rural_siding', 'Hopper siding', 2, { span: [12, 2] }),
  '9': prop('rural_barn', 'Grain barn', 3.4, { span: [5, 4] }),
  Z: prop('rural_pylon', 'Transmission pylon', 5, { span: [2, 2] }),
  '{': prop('rural_railbridge', 'River railway bridge', 1.2, { span: [16, 2], sceneryOnly: true, walk: true, vis: 0 }),
  '}': prop('rural_gantry', 'Rectifier terminal gantry', 2.7, { span: [3, 1], sceneryOnly: true, walk: true, vis: 0 }),
  '[': prop('rural_intake', 'Screened cooling intake', 0.4, { span: [5, 3], sceneryOnly: true, walk: true, vis: 0, sprite: 'rural_canal_pumps' }),
  '(': prop('rural_telegraph', 'Railway telegraph pole', 2.2, { span: [1, 1], sceneryOnly: true, walk: true, vis: 0 }),
  ']': prop('rural_groundsignal', 'Ground disc and points lever', 0.5, { span: [1, 1], sceneryOnly: true, walk: true, vis: 0 }),
  d: prop('rural_deadpole', 'Unlit timber lamp', 2.6, { vis: 0 }),
  m: prop('rural_drums', 'Oil drums', 0.7, { vis: 1 }),
  I: prop('rural_gate', 'Timber field gate', 1.2, { vis: 0 }),
  y: prop('rural_pump', 'Channel pump', 1.2),
  r: prop('rural_reeds', 'Water reeds', 0.4, { walk: true, vis: 0 }),
  g: prop('rural_sheaf', 'Uncut wheat (hiding place)', 0.8, { walk: true, vis: 0, hide: true }),
  k: prop('rural_rick', 'Hayrick', 1.8),
  f: prop('rural_hopper', 'Short hopper wagon', 1.6, { span: [2, 1] }),
  '|': { id: 'foundation', name: 'Landmark footprint', shape: 'none', h: 2, walk: false, vis: 2 },
};

export const GROUND_CHARS = Object.keys(GROUND);
export const BLOCK_CHARS = Object.keys(BLOCKS);
export const EMPTY = ' ';
