# Making a level

Everything someone needs to build a mission for p(doom) Tactics without having been here before. Read `CLAUDE.md` first: it has the commands and the rules of the codebase. This file is about levels: what one is made of, how to build one, what makes one good, and how it is proved.

## What a mission consists of

| File | What it is |
|---|---|
| `tools/gen/<id>.mjs` | The program that lays the level out the first time. Kept as a record of the design. |
| `levels/<id>.json` | The level. Once it exists, this is the truth: the game, the editor and the tests read only this. |
| `levels/<id>.walk.js` | A scripted playthrough that wins the level without being seen. The tests run it. |
| `levels/index.json` | The menu. A mission built moves from `upcoming` to `levels`. |
| `assets/ui/brief_<name>.jpg` | The picture on its briefing (see Art in `CLAUDE.md`; add the name to the `UI` table in `tools/assets.py`). |

The id is the title in lower case with hyphens (`stumbling-agents`).

## How to work

1. Write `tools/gen/<id>.mjs`. Copy the shape of an existing one (`tools/gen/covert-ai-projects.mjs` is the most complete). It uses `LevelKit` from `tools/levelkit.mjs`: `g(x, y, w, h, ch)` fills ground, `b(...)` fills things, `ring(...)` draws a hollow rectangle of them, `put(ch, [x, y], ...)` places single ones, `car(x, y, 'x' | 'y')`, `scatter(x, y, w, h, 'TTO', density, seed, onGround)` strews trees and rocks, `patch(...)` lays ground with a ragged edge, and `ent`, `player`, `enemy`, `zone` add entities. `build()` clears anything standing where an entity is.
2. `npm run level -- gen <id>` writes the JSON, checks it, and adds it to the index (`--force` to write over an existing one; that throws away any hand edits). Delete the mission from `upcoming` in `levels/index.json` by hand.
3. Look at it: `npm run level -- map <id>` prints the map as text with every view cone and lists the entities. `npm run sim -- <id> --every=10 --view=x0,y0,x1,y1` runs it and prints the map as time passes, which is how to read a patrol.
4. Play it blind, a few orders at a time: `node tools/play.mjs new <id>`, then `node tools/play.mjs "sneak 9.5 21.5; plug e1"` (`legend` explains the orders and the map). This is the fastest way to find out whether the level is what you think it is.
5. Write `levels/<id>.walk.js` and make it win: `npm run sim -- <id> --script=walk --events`.
6. `npm run level -- check` and `npm test` (the scripted win of every level, a fuzz test that mashes random orders on every level and then requires every machine to find its way back to its rounds, and the rule tests).
7. With the dev server up (`npm run dev`) and Chrome available, look at the real thing: `node tools/shot.mjs out.png "level=<id>&cam=x,y&zoom=1.2&hud=0&freeze=1&cards=0"` and `node tools/probe.mjs "level=<id>" --eval="RTT.renderer.frameMs"`. If you cannot run a browser where you are working, say so in your report: somebody who can will look.

## The format

A level is JSON: `format` (1), `id`, `title`, `source`, `blurb`, `briefing` (a list of paragraphs), `art` (the briefing picture's name), `theme`, `weather` (`rain` or `clear`; left out, the theme decides: lab, desert and rural are dry), `width`, `height`, `objectives`, `bonus`, `ground`, `blocks`, `entities`.

`ground` and `blocks` are lists of strings, one string per row (y), one character per tile (x). The characters are defined in `src/defs/tiles.js`, which is short and worth reading whole. In brief:

- Ground: `.` asphalt, `c` concrete, `p` pavement, `m` metal deck, `l` lab floor, `w` water (cannot be walked), `;` muddy shore (to the rules it is water: nobody walks on it and it hides nothing; to the eye it is bank, so painting the edge tiles of a block of water with it, and standing a few reeds `r` on them, turns a square pond into a lake with its own outline without changing how the level plays: mission 1's lake is the example), and the natural ones `d` dirt, `s` gravel, `r` rock, `f` forest floor, `g` grass, which are drawn with ragged edges that creep over their neighbours.
- Walls that block sight and movement: `#` concrete, `B` brick, `M` metal, `L` lab, `N` the cutaway wall for rooms the player enters. `G` is glass: blocks movement, not sight.
- Buildings: `H` building, `K` tower, `J` datacentre hall. The level only marks the tiles; the renderer cuts each solid mass into lots with their own height, facade, windows and roof (see Buildings in `CLAUDE.md`).
- Low cover (blocks movement; hides a crouched figure behind it): `=` barrier, `x` crate, `o` small rock, `q` barrel, `P` cooling unit, cars. A car is two tiles: `v+` along x, or `V` with `+` below it along y; `+` is an invisible low obstacle.
- Tall things that block sight: `X` crate stack, `C` container, `S` server rack, `^` cliff, `T` pine, `O` broadleaf, `R` boulder, `t` transformer.
- See-through obstacles: `F` chain-link fence, `i` street lamp, `n` neon sign, `a` antenna. Lamps and neon light the ground around them.
- `b` bush: walkable; a crouched figure or a body in one cannot be seen.
- A space is nothing.

### Themes and desert tiles

Choose the theme in the editor’s Level inspector. City and wild have rain and different puddle densities unless the level says `"weather": "clear"` (mission 2 does: the user asked for its rain to go, 2026-11-29), which stops the rain being drawn, heard and left in puddles. Lab has dry floors. All three use the original building lots, with brick, concrete and stucco fronts for H, a glass tower for K and loading bays for J.

In `desert`, the lamps alternate between sodium and cool white. Sand creeps over paving. Dry asphalt carries paint, concrete and pavement become limestone, and the canal has stone quay faces along its hard banks. The outdoor horizon continues the material at the map edge with sea or solar fields. The horizon is scenery. Only the two grids inside the map participate in play.

| Layer | Character | Material or rule |
|---|---|---|
| Ground | `u`, `e` | Wind-rippled sand and coastal salt flat (sabkha). Both walkable with ragged edges. |
| Ground | `k`, `z` | Walkable inlaid plaza stone and shallow quay steps. In the desert the step noses run along x and the flight descends along y. |
| Blocks | `Y+` | One tilted PV table pointing along x. Both tiles block feet and give low cover. A standing target remains visible across it. Repeat tables end to end and leave service aisles. |
| Blocks | `D`, `h` | A date palm blocks feet and sight. Saltbush admits the player and conceals a crouched figure or a body. |
| Blocks | `j` | A low bronze promenade lamp. Blocks feet, admits sight and lights the ground. |
| Blocks | `U` | Double monument on a 3×3 plinth, 8.6 high: the tallest thing in the theme. Stand it where what is behind it (smaller x and y, for six tiles) is water or scenery. |
| Blocks | `A`, `Q` | Glass atrium and district cooling plant, each on a 4×4 base. |
| Blocks | `E`, `W` | Ground-station dish and wind observatory, each on a 3×3 base. |

Place a landmark by clicking its **north-west tile**. The brush fills its base towards increasing x and y. Erasing or painting over any part clears the whole structure. In a JSON row put the anchor character in the north-west corner and fill every other cell of the rectangle with `|`. All these cells block movement and sight. The 3×3 bronze occupies `U||` on its first row and `|||` on each of the next two. It draws once at the centre of that rectangle. Keep the space towards smaller x + y clear of consoles and doorways. The camera draws a figure back through the monument when it hides him. For a new landmark, give a keyed prop a `span` in `BLOCKS`, register its width or height and foot in `tools/assets.py`, and check both the collision rectangle and foot at normal zoom.

Desert H lots pick from white perforated stone screens above a glass lobby, bronze glazing and cool curtain glass. K uses bronze or curtain glass. J uses metal cassettes with clerestories or bronze ventilation louvres. Each roof with enough interior space carries strings of panels inside its parapet. Individual storeys, window lighting and lot cuts still use deterministic hashes.

The mission 4 generator applies `tools/gen/desert-campus.mjs` after laying out the playable districts. The bronze stands on the sand at (26,47) on the west bank. A palm court occupies the centre of switch island.

### Harvest country and the smelter

Choose `rural` in the Level inspector for a dry river valley. Mission 3 sets `weather` to `clear` explicitly. The farm extends beyond the map with the same bounded field-chunk cache as the Gulf campus. A rural level can opt into a canyon with `gorge.depth` in block heights and a vertical rock texture in `wall`. Each `cuts` rectangle can set its own depth and lining. Mission 3 uses `rural_gorge_a` at 4.02 heights, a 0.25-height concrete cooling basin and a timber stair at `landing`. The guards' cones, the cutaway walls and the racks still draw in their usual passes.

All names in the following tables take the prefix `rural_`. The table gives the brush character for hand-editing JSON. Ground and Things are separate palettes and can reuse characters.

| Ground | Art | Use |
|---|---|---|
| `a`, `h`, `n`, `t` | `stubble`, `wheat`, `pasture`, `track` | Harvested rows, standing crop, rough grazing and twin tractor ruts. These surfaces admit a walking figure. Paint the separate hiding brush for dense cover. The rutted track runs along y, two tiles across. |
| `w` | `river`, `moonwake` | Dark ripples with one broken silver reflection on the lowered river. Water retains its usual movement rule. |
| `c`, `j`, `v` | `apron`, existing metal | Dry jointed concrete, a flush galvanised cable tray that joins neighbouring tray cells, and a steel weighbridge with painted outer edges. |
| `b` | `potfloor` | Worn pot-cell impressions, bolts, trench plates and copper collectors. A crane rail follows each long floor edge. All the detailing is baked below figures and cones. |
| `N` (Things) | `wall` | Broken clerestory over industrial brick on the standard thin cutaway panel. Keep every side of an entered room at this height. |

| Things | Art | Footprint or use |
|---|---|---|
| `T`, `O` | `poplar`, `poplar_2`, `willow` | A narrow columnar poplar, a forked poplar and a pollarded willow. Opaque trees. |
| `R`, `k` | `bale`, `rick`, `rick_1`, `rick_2` | Single roll, three stacked rolls, a thatched hayrick and paired rolls. All block feet and sight. Position selects a rick variant. |
| `b`, `g`, `r` | `hedge`, `sheaf`, `reeds` | Hawthorn and uncut wheat hide a crouched figure. Small reed clumps decorate the waterline and have no rules of their own. |
| `o`, `I`, `y` | `trough`, `gate`, `pump` | Low-cover stone trough, see-through timber gate and opaque intake pump. |
| `i`, `d` or `a` | `lamp`, `deadpole` | Amber sodium on timber or an unlit distribution pole. Both admit sight. |
| `x`, `X`, `C`, `q`, `m` | `ingots`, `anodes`, `carbon`, `ladle`, `drums` | Banded ingots, spent anodes, carbon scrap bunker, empty crucible ladle and lubricant drums. The tall anodes and bunker are opaque. The other three give low cover. |
| `v+`, `V` over `+` | `pickup` | Old farm truck, two low-cover cells in either direction. |
| `1`, `2` | `potroom`, `potroom_west` | Two different 17×3 reduction sheds. Their raised ventilators run along x. |
| `3`, `4`, `5`, `6`, `7` | `silos`, `stack`, `crane`, `bus`, `casthouse` | 7×3 alumina silos with conveyor, 3×3 gas-treatment unit, 5×3 travelling crane, 4×3 rectifier with copper busbars and 5×6 casthouse with sliding doors. |
| `f`, `8`, `9`, `Z` | `hopper`, `siding`, `barn`, `pylon`, `ballast` | 2×1 yard wagon, 12×2 siding with two rail-free wagons, 5×4 grain barn and 2×2 transmission tower. A through railway can feed the siding by a turnout. |
| `{` | `railbridge` | Three-span steel deck-girder bridge on a 16×2 footprint. Centre the straight approach at y+1. Both open rail ends sit at field level, at x and x+16. Masonry piers and their reflections descend into the gorge. |
| `}` | `gantry` | A 3×1 lattice terminal on the rectifier foundation. Give it the incoming towers’ `line` name to connect three phase taps. |
| `[` | `canal_pumps`, `canal_blocks` | A 5×3 scenery stamp. Face the screen upstream (−x). A low deck carries twin pumps with flanged pipes running along +x into ground collars. |
| `(`, `]` | `telegraph`, `groundsignal` | Single-cell exterior stamps for the railway pole and the ground disc with its points lever. |

Stamp each building by its north-west tile as for a desert landmark. All its remaining cells use `|`. The renderer draws one sprite for the structure. It sorts a long footprint behind people anywhere along its front and in front of machinery anywhere along its back.

The editor writes scenery to a separate `scenery` array, using the same north-west anchors as Things. Pick or erase anywhere in a stamp’s footprint. Barns, sidings and towers stand outside the grid. A bridge may overlap water, a gantry may share an opaque foundation, and the intake may straddle a bank. All three leave the underlying cells intact.

Mission 3’s `railway` gives the centreline’s `westY` and `eastY`. Between `bend` and `tangent` the track curves smoothly. Both straight approaches extend through the horizon. An exterior siding east of `turnout` takes a branch from that point. Keep both rails 0.29 tiles from the centreline across the deck. Continue the siding rails and sleepers beneath the wagon wheels. The existing farm ruts receive plank crossings. Transmission towers sharing a `line` connect in y order. Telegraph poles connect in x order. Mark either end `repeat: true` to repeat its final spacing beyond camera reach. The conductors draw above scenery and figures.

The bridge spans x=−10 to 6 at y=43, downstream of Jensen’s landing. The hoppers stand at (27, 46) outside the south gate. Three phases tap off the tower at (42, −3), land at the portal at (40, 6) and drop to the busbars. The through circuit crosses the works to (39, 52). The cooling canal’s `canal.rect` gives its west headwall, north bank, length and width in tiles. Set `canal.liftIntakeX` to the x position of the screened pump flanges at river level. Their risers follow the near bank up to two elbows over the headwall. It lines rows 20–21 from x=6 through the fence at x=17. The concrete towpath is on row 22. Stamp `[` at (15, 19) to span the water and carry the pipes into the yard beside the coolers. Erasing the stamp leaves the canal walls in place.

The potrooms start at (22, 12) and (22, 9). The casthouse closes their east end at (39, 9). The strip at y=6 holds silos, two stacks, crane and rectifier. The older pump at (9, 18) occupies a boulder cell. The weighbridge leads from the south gate toward the gatehouse. Barns mark both sides of the valley. `tools/gen/harvest-smelter.mjs` upgrades the Jensen JSON and preserves later editor changes when rerun. The earlier first-layout generator records a different playable character.

### Entities

Positions are in tiles; things stand at tile centres (`12.5, 7.5`). Angles are degrees: 0 faces +x, 90 faces +y.

| type | fields |
|---|---|
| `player` | `x, y, facing`, `who` (`eliezer`, the default, `daniel` or `jensen`: see Characters in `CLAUDE.md`), `skills` (to give him fewer than his four), `emp` (rounds; default 3) |
| `enemy` | `kind` (`scout` Stumbler, `enforcer`, `overseer`, `camera`, `guard` or `official`: people), `x, y, facing`, `sweep` (degrees its head or lens swings either way), `route` (`[{ x, y, wait, look }]`: where it walks, how long it stands at each point, and which way it looks while standing), `loop` (`loop` walks the route round and round; `pingpong` there and back), `group` (a name a console can switch off); on a guard, `spy: true` and `leave: { x, y }` (where a spy walks to when she is handed a box: put it outside the fence) |
| `door` | `x, y`, `open` (starts open), `auto` (opens only for machines: an amber light), `remote` (opens only from a console), `requires` (a flag, such as a badge), `needs` (what he says when it will not open) |
| `terminal` | `x, y`, `look` (`console`, `breaker`, `rack`, `gpu` or `freight`), `label` (shown when pointed at), `duration` (seconds to use), `repeat`, `requires`, `needs`, `actions` |
| `container` | `x, y`: a dumpster. A body can be stashed in it. |
| `item` | `x, y`, `kind: 'keycard'`, `flag` (set when he walks over it), `name` |
| `zone` | `x, y, w, h` (whole tiles), and any of: `say` (a line spoken on entering), `who` (`hint` for a how-to line; left out, the member entering speaks), `flag` (set on entering), `requires` (a flag or list of flags it waits for), `unless` (a flag that cancels it), `urgent` (a hint that fires even during an alarm), `kind: 'exit'` (an objective's destination), `teach` (a weapon whose field note comes up here) |

Place one to three player entities with different `who`. Their entity order defines the portrait strip and number keys. The editor’s player brush uses the next free character. Put `owner: 'daniel'` (or either other name) on a terminal, door, pickup, zone or objective to reserve its use or credit. Opening a door frees the tile for everyone. A flag objective with an owner requires that member to have set its flag. A reach objective uses the owner of both objective and zone. It stays complete once reached, and the member stays in the world. A member who waits in a busy doorway holds it open.

For a freight mission, set `honeypot: true` on Jensen. Give him single-use `look: 'gpu'` terminals. Each represents one physical case. A `look: 'freight'` terminal takes a case per use and executes its actions once it reaches its positive integer `quota`. Put a screened return route beside the visitor entrance. His handler can walk him past an official empty-handed. Loaded, he stands, walks slowly and has no free hand for skills. The officials radio any recognised intruder and arrest Jensen at arm’s length. Clips turn them, datapads occupy them and whistles draw them. Slowdown, charm, gifts and machine weapons leave them alone.

Mission 4 sets `transfer: {pieces: 25, interval: 8, next: 300, isolate: 'isolated'}`. Lamps on terminals with `transferLights: true` and the HUD show the buffered pieces leaving. The next deadline requires the isolation flag and the harbour `deadline: 690` requires the `sailed` flag. Both clocks and all outstanding orders survive a save. Any death or arrest ends the mission. Design the three starting posts to be safe while the player reads and switches.

A terminal's `actions` run in order when it is used: `{ do: 'flag', id }`, `{ do: 'say', text }`, `{ do: 'open' | 'close' | 'toggle', target: doorId }`, `{ do: 'unlock', target: doorId }` (the door stands open for good), `{ do: 'disable' | 'enable', group }` (cut or restore the power of every machine in a group; this is how a breaker kills a camera), `{ do: 'noise', radius }` (every calm machine in earshot comes to look), `{ do: 'alarm' }`.

`objectives` are `{ id, text, type }` with `type: 'flag'` (and `flag`), `'reach'` (and `zone`, an exit zone), or `'off'` (and `targets`, machines that must be switched off); `requires` lists objectives that must be done first; `optional: true` keeps one from counting. The mission is won when every one that is not optional is done. An exit cannot be used while the alarm is up.

`bonus` are the three extra goals: `noAlarm`, `noKills`, `noBodies`, `noEmp`, `unhurt`, `noRace` (Daniel never dashed), `noLeash` (Jensen was never charmed by a spy), or `time` with `limit` in seconds.

## The camera, and what it means for layout

The camera never turns. x runs down and to the right on screen, y down and to the left, and what is nearer the viewer (larger x + y) is drawn over what is behind it. So:

- Anything tall on the near side of a place the player works in hides it. Put buildings, halls and cliffs at the back (small x or small y) of a play area, and fences, low walls and open ground on the near side (large x, large y).
- A room the player goes into is walled with `N` on every side: it is drawn as a thin panel cut off low, so the inside shows. Do not mix `N` with full-height walls round one room. A door is an entity on a tile in line with the wall; the tile either side along the wall must be wall.
- A camera is mounted in the face of a wall: put it on the wall's tile, at its edge (`y: 13.9` on a wall in row 13, facing 90), looking out.
- The picture is 30 tiles wide either way at normal zoom, and city, wild and lab have black outside the map. Rural and desert extend the landscape. Leave a margin of scenery (forest, water, building mass) round the part of the map the mission happens in, so the player does not spend the mission looking at the edge.

## What the player has, and what that asks of a level

The numbers are in `src/defs/units.js`; what the game tells the player is in `src/defs/notes.js`. The parts a level-maker must hold in mind:

- **He is fragile.** Three hits. Being seen is meant to end in hiding, not fighting. Every place a player is likely to be seen needs somewhere to break line of sight within a few seconds: a wall corner, a bush.
- **Sight.** A cone: in the solid part a machine sees anything; in the striped part, and across low cover, only a figure standing up. Stumbler 8 tiles and 62 degrees, Enforcer 10 and 70, Overseer 12 and 80, camera 9 and 48 (panning). Running is heard about 5.5 tiles away.
- **Pull the Plug** works on a machine that has not seen him, leaves a body, and a body that is found raises the alarm. Wherever the level invites a takedown, a bush or dumpster within a short carry (he cannot crouch while carrying) keeps it fair.
- **Paperclip** (thrown up to 8 tiles, heard 4.5): Stumblers walk to it, Enforcers only turn and look, Overseers ignore it.
- **Datapad**: Stumblers and Enforcers walk to one they notice and read for 11 seconds; an Overseer reads only if its route takes it over one. An Overseer cannot be unplugged unless it is reading. So an Overseer's route must have a place where the player can reach it unseen to lay the datapad.
- **EMP**: three rounds, 9 tiles, needs a clear shot, and brings every machine within 10 tiles. It is the only thing that stops a camera outright, so every camera that matters also needs a quiet answer: a breaker or console that cuts its `group`, or a way round.
- **Alarm.** A machine that is sure of him shoots and tells every machine within 13 tiles. Do not pack so many within 13 tiles of each other that one mistake brings the whole map.
- **Doors.** An `auto` door opens only for machines; he can slip through behind one, and it will not shut on him while he stands in it. Never leave him somewhere with no way out but such a door: give a release lever, a badge, or another exit.
- Eliezer has all four weapons from mission 1, each taught at its own zone, one at a time along the route (the user asked for this on 2026-11-29, so that mission 4, where all three characters play at once, does not introduce them too). He has all four everywhere unless there is a reason.
- **Daniel** (`who: 'daniel'`) is a different game. He cannot switch anything off, so a level of his has to be passable by timing alone: lanes that are out of sight when he stays low, pockets to wait in, gaps a six-second forecast can find, and something (a breaker's noise, his whistle) that moves machines out of the way. Give his four skills each a zone that teaches it.
- **Jensen** (`who: 'jensen'`) switches nothing off either, and he is slow on his feet. Two of his skills are for machines: **Throttle** (half speed and 0.6 of its sight for 12 seconds, 14 to recover) on one machine or camera in view within 9 tiles, and **Driver Update**, which goes by the off switch's rules: he walks up behind a Stumbler or an Enforcer that has not seen him and puts a hand on it, and it is friendly for good (grey cone, keeps its rounds, reacts to nothing; no body). An Overseer takes one only while throttled; a camera never. So every walker he can get behind can be taken out of the mission, and a level of his is made of the things he cannot do that to: cameras (give each a console, or a way round, or a place where 0.6 of its sight is short enough), Overseers that need the throttle first and a place to come up behind them in its twelve seconds, machines that face a wall or each other, and people.
- **Guards** (`kind: 'guard'`: 8 tiles, 70 degrees, 2 seconds to be sure) are people. They are unarmed: a guard who is sure of him raises the alarm and follows him. Nothing switches one off. Jensen walks up to one in plain view to **Charm** her (12 seconds of her whole attention) or hand her a **Gift** (25 seconds; three boxes a mission), and she stops and faces him as soon as she sees him coming. She returns to her beat after six seconds or another order. Everything else that can see the approach still sees it: put a guard where the walk up to her can be made out of the machines' sight, or can be timed. For anybody but Jensen a guard is a cone to stay out of (a datapad is the one thing of Eliezer's that works on her).
- **Spies.** `spy: true` on a guard. She must look and patrol like any other: the player tells her apart only because, every 9 to 16 seconds while she is on her rounds, she stops for a second to photograph what she guards (a flash and a shutter, and only when she is on his screen). So put her where the player can watch her for a quarter of a minute from cover before he has to deal with her. Charming her costs him 8 seconds on her leash, walking her route in the open; a box sends her away for good, by her `leave` point, even under alarm. One spy among two or three guards is the puzzle; the hint that explains Gift should say what to watch for.

## Things earlier playtests taught

Blind playtesters (see Playtesting in `CLAUDE.md`) found these, some more than once:

- The start must be safe: standing still at the start for a minute must not get him seen.
- A hint must fire before the thing it is about. Make its zone the approach, not the spot.
- No hint or bonus may mention a weapon the mission does not give him (a test checks the first missions).
- Two patrols that meet at a door or a gap jam. Give routes room, and give standing points a `wait` and a `look` so a patrol is readable.
- A machine that guards a place with its back to a wall cannot be reached: either that is the puzzle (and there is a lure or a console for it), or it is a mistake.
- Whatever the objective does (a breaker's noise, a door that opens), say so before the player commits: in a hint or in what Eliezer says.
- Check the way out as carefully as the way in. Players reach the objective, relax, and die leaving.
- Anything the player can do, a tester will: stand in every doorway, throw paperclips over every wall, carry a body through the middle of the yard. There should be no way to get stuck for good.

## A big map

The first three are 44x34, 56x46 and 50x44 tiles, with 6 and 9 machines in the first two and 7 machines plus 3 guards in the third. Their scripted wins take 90, 117 and 161 seconds. The fourth is 100x88 with 14 machines and three officials in five districts and a scripted win of 531.1 seconds. Its generator (`tools/gen/china-steals-agent-2.mjs`) gives the plan for each district. At 1440×900 and 2× device scale its warmed renderer measured 0.26–1.01 ms per frame across the districts at zoom 1 and 1.4. The five-stop tour populated 39 ground chunks, or 87.75 MiB of canvas pixels. A map that size has to earn its size:

- Build it as places, not as area: three to five districts with their own character and their own problem, joined by quieter ground where the player moves fast and chooses a way in. Give more than one route between them.
- Landmarks. On a big map the player must be able to say where he is: a tower, a river, a lit gate, a row of pylons.
- Keep the density of machines roughly what it is now inside the districts, and low between them. Thirty machines spread evenly is a slog; six groups of five with gaps is a mission.
- Let consoles and breakers change the map: cut a camera group, release a door, draw machines away with a noise. On a long mission the player should be able to make later parts easier by what he does early.
- The quick save survives closing the tab, but a long mission still needs its difficulty spread out, not saved for the end.
- Cost: each building lot (`H`, `K`, `J`) has its own drawn sprites and the ground is painted into cached chunks, so memory grows with building tiles and with area. The existing maps have about 200 to 470 building tiles. Measure if you can (`RTT.renderer.frameMs` should stay under 4 ms; watch the page's memory); if you cannot, keep building mass in proportion and say that it is unmeasured.
- The tests run every level's scripted win twice and the fuzz test on every level: a long mission makes `npm test` slower. Say how long it takes.

## Words

The player reads the title, the source, the blurb, the briefing, the objectives, the hints, and what each character says. They are part of the level.

- **Title and source.** A mission's title is the heading of a section of one of three documents (AI 2027, Situational Awareness, AI 2040: Plan A), used as it stands, and the source names the document and the section or date: `AI 2027 · February 2027`. The mission should be recognisably about what that section describes.
- **Briefing.** Three or four short paragraphs. The year first. What is true in the world; what this place is; what he is to do, concretely; and a last line with some bite. No exclamation marks, no capitals for emphasis.
- **Eliezer** is dry, tired and exact. He makes the joke a technical person would make and does not explain it. One or two sentences when he reaches a place, one when he does the thing. ("Hall B is dark, and the camera on its wall with it. They will blame the grid operator for an hour or so.")
- **Daniel** weighs the odds and notices when his own actions change them. **Jensen** makes an offer and congratulates himself on the deal. An owned station gives its line to its operator even if the player has already selected someone else.
- **Hints** (`who: 'hint'`) are instructions: what the thing is, what to press, what will happen. Plain and short.
- British spelling (datacentre, aluminium, grey). Sentences rather than fragments. Colons and full stops rather than dashes.
- His lines are recorded later by `tools/voice.mjs`, which needs a key: leave that step to whoever has it.

## The scripted win

`levels/<id>.walk.js` exports a generator `function* walk(g)`. It gives orders through `g` and waits on what happens:

- `yield* g.go(x, y, 'crouch' | 'walk' | 'run')`, `g.plug(id)`, `g.carry(id)`, `g.drop()`, `g.stash(containerId)`, `g.use(deviceId)`, `g.clip(x, y)`, `g.pad(x, y)`, `g.emp(id)`, `g.wait(seconds)`, `g.idle()`.
- `yield* g.until(() => condition, timeoutSeconds, 'what it is waiting for')` is how to wait for a patrol: on where the machine is, never on a count of seconds.
- `g.enemy(id)`, `g.device(id)`, `g.p` (the player), `g.s` (the whole state), `g.watched(x, y, crouched)`, `g.sees(id, x, y, crouched)`, and `g.cmd({...})` for a raw order.

In a squad `g.select('daniel')` switches immediately. Every existing verb uses the selected member. To overlap jobs, issue `g.cmd({type: 'use', id: 'prime'})`, switch and drive the next member. `g.use(caseId)` lifts a GPU case and `g.use(holdId)` loads it. Use `g.device(holdId).loads` to check the consignment. Daniel’s forecast simulates the other members’ outstanding orders and identifies whoever first comes under observation. In the terminal, `select <who>` selects a member, `send <order>` dispatches an order without advancing, and `look` reports the whole roster.

For Daniel, `yield* g.careful(x, y, 'crouch,walk,race', spare)` goes somewhere by the first of those ways that his forecast says is unseen, waiting for one if need be (`spare` is extra seconds to look ahead, for when he must stand there afterwards); `g.slow()`, `g.race(x, y)`, `g.whistle()` and `g.quiet(seconds)` are his other verbs. `levels/trillion-dollar-cluster.walk.js` is the example.

For Jensen, `yield* g.charm(guardId)` and `g.gift(guardId)` walk him up to her and wait until it is done (wait first, with `g.until`, for the machines that could see the approach to be looking elsewhere); `g.update(id)` walks him up to a machine, as `g.plug` does Eliezer, and fails if it did not take (wait first for it to have its back to him); `g.throttle(id)` waits for the skill to be ready and fails if the machine is not in view (to wait for it to come into view, `g.until(() => g.cmd({ type: 'throttle', id }), ...)`). `g.careful` and `g.quiet` work for him as they do for Daniel. `levels/covert-ai-projects.walk.js` is the example.

It must win with no alarm and without being spotted, and it must be the same every run (the simulation is deterministic; do not use the clock or `Math.random`). It is also the proof that the level's intended route exists, so it should take that route and use the tools the level is built to teach. Read the three existing ones before writing one.

## Done means

- `npm run level -- check` reports the level `ok` with no warnings left unexplained.
- `npm run sim -- <id> --script=walk` wins, and the other levels' scripted wins still win in the same time as before (90.1, 116.7, 160.6 and 531.1 seconds).
- `npm test` passes.
- The mission is in `levels` in the index and gone from `upcoming`.
- It has a briefing picture.
- A report: what the mission is and how it is laid out, the route the scripted win takes, anything changed outside the level's own files and why, and anything not verified (looks, speed, memory).
