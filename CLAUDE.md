# p(doom) Tactics: working notes

A browser real-time tactics stealth game (isometric, 2D canvas, no build step, no dependencies). `README.md` has the player-facing description; this file is how to work on it.

## Commands

- `npm run dev` serves http://localhost:5180 (game `/`, editor `/editor.html`). The user may have it open: don't leave the tree in a state that does not run.
- `npm test`: the simulation's rules, level checks, and a scripted no-alarm win of every level. Run after any change to `src/sim`, `src/defs` or a level.
- `npm run level -- check | map <id> | gen <id> --force | index`.
- `npm run sim -- <id> --script=walk --events [--every=10] [--view=x0,y0,x1,y1]`: play headless; prints the map as text with view cones (`:` sees anything, `.` sees only a standing figure).
- `node tools/shot.mjs out.png "<query>" [--page=editor.html]`: screenshot with headless Chrome (virtual time), printing the page's console. Query parameters are listed at the top of `src/game/main.js`; `script=walk&warp=<s>&freeze=1` shows any moment of a mission.
- `node tools/probe.mjs "<query>" --eval="<js>" [--shot=out.png]`: a live page in real time; evaluate JS in it (`RTT.cmd(...)`, `RTT.state()`, `RTT.ascii()`), measure frame cost.
- Self-tests through real mouse and key events: `probe.mjs "level=<id>&selftest=1" --wait=5000` (game) and `probe.mjs "selftest=1" --page=editor.html --wait=6000` (editor); the result is the `console.log: selftest ...` line. Run both after touching input handling or storage. Use probe, not shot, for these: under shot's virtual time IndexedDB never answers, so the page falls back to localStorage and that is all the test would cover.
- `node tools/play.mjs new <id>`, then `node tools/play.mjs "<orders>"`: play a few orders at a time, with the map printed after each (`legend` explains it; `--session=<name>` keeps separate games; `shot` draws the current moment). `http://localhost:5180/?watch=<session>` follows a session live in the browser.
- `python3 tools/assets.py [name...]` rebuilds `assets/` from `assets/raw` (needs Pillow and numpy).

## Rules

- `src/sim` and `src/defs`: no DOM, no clock, no `Math.random` (a test enforces it). Randomness comes from `rand(state)`. Everything that changes lives in `world.state`, which must stay plain JSON (no `Infinity`, no typed arrays): a quick save is `JSON.stringify` of it.
- Nothing may need a backend: the user wants the whole game to work from a static host. Everything kept between visits goes through `src/game/store.js` (IndexedDB, falling back to localStorage). The dev server's one extra is the editor's "To project" button.
- A level's JSON is the truth once it exists. `tools/gen/<id>.mjs` built the first version and is kept as a record; `gen` will not overwrite a level without `--force`, and forcing it throws away editor work. Small changes: edit the JSON rows directly or use the editor.
- Every level has a `levels/<id>.walk.js` that wins it unseen. If a level changes, rerun it (`npm run sim -- <id> --script=walk --events`) and fix the script or the level.
- The camera never rotates, and depth is `x + y`. Anything tall on the near side (large x or y) of a play area hides it: put tall buildings at the back, use fences or the Cutaway wall (`N`) on the near side of interiors.

## Conventions

- World units are tiles; x runs down-right on screen, y down-left. Entities sit at tile centres (`i + 0.5`). Angles in level files are degrees: 0 is +x, 90 is +y.
- Tiles are one character each (`src/defs/tiles.js`): `ground` and `blocks` are arrays of row strings. A car is `v+` (along x) or `V` over `+` (along y); `+` is an invisible low obstacle.
- Sight (`src/sim/vision.js`): level 2 is seen whatever the pose (solid cone), level 1 only standing (striped: beyond `near * range`, or across low cover). Numbers for the player, skills and machines are in `src/defs/units.js`.
- Enemy states are documented at the top of `src/sim/ai.js`. Presentation reacts to `world.events` (drained by the game each tick).

## Art

The user offered the Codex CLI for generating art (2026-11-28), and all of `assets/raw` came from it: `codex exec --skip-git-repo-check -s workspace-write -C <project> - < brief.txt`, run in the background, with a brief that lists one image per name and tells it to copy each PNG, unedited, to `assets/raw/<name>.png`. What worked:

- Textures: "seen from directly overhead / straight-on, fills the square, evenly lit, tiles seamlessly, about 3 m across". `tools/assets.py` cross-fades the irregular ones so they tile.
- Props and characters: "one object, isometric 3/4 view from above, flat pure magenta #FF00FF background, no ground or shadow, nothing magenta in the object". The tool keys the magenta out.
- Character walk cycles: one image with exactly six frames in a row, "FRONT" walking toward the lower right and "BACK" toward the upper right; the other two directions are mirrored at draw time. The tool cuts the frames apart and aligns them.
- Add the new name to the tables at the top of `tools/assets.py`, run it, and it lands in `assets/manifest.json`. A block or prop with no art gets a drawn stand-in.

`assets/raw` is large and is git-ignored; it is the only source for regenerating `assets/`.

## Playtesting

`tools/play.mjs` exists so the game can be played blind. The first playtest (2026-11-28) used three fresh agents, one per mission, told to play only through that tool and not to read level files, walk scripts, generators, tests or source; each reported problems with a save slot and the orders that reproduce them. That found what scripted wins could not: a sprint that won mission 1 under alarm, machines that investigated a noise without looking behind them, hints that fired too late, two patrols meeting at a door, a start position in a patrol's view. For the next one the user wants the testers run as Codex subagents (see the memory note on this). Do not change `src/sim` or a level while testers are playing it: their sessions are saved states of that level.

After a rule change, the checks that matter are `npm test` (it includes a fuzz test that mashes random orders and then requires every machine to be back on its rounds) and the three scripted wins.

## State (2026-11-28)

Built: the simulation (view cones, noise, alarms, bodies, doors, consoles, pickups, objectives, quick save), three missions with scripted wins, the renderer, HUD, synthesised sound, menus, the editor, browser-database saving, the play tool. One playable character with four skills. One blind playtest done and its findings applied; nobody has yet played it by hand with a mouse.

Known and left alone: a paperclip can be thrown through a tall building; a skill aimed far away walks him into range first (refused only when the walk is much longer than it looks); the bonus "switch nothing off" in mission 3 has not been re-proved since the hall got a third machine.

Not built, roughly in order of value: more missions (the menu lists the planned titles in `levels/index.json`); a second character and switching between them; planning a set of actions and running them together; turrets and laser tripwires; view marker; music; touch input. Sound has only been checked for running without errors, not listened to.
