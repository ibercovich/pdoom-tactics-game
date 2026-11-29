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
- `node tools/play.mjs new <id>`, then `node tools/play.mjs "<orders>"`: play a few orders at a time, with the map printed after each (`legend` explains it; `--session=<name>` keeps separate games; `shot` draws the current moment; `notes` reprints the field notes shown so far). `http://localhost:5180/?watch=<session>` follows a session live in the browser.
- `python3 tools/assets.py [name...]` rebuilds `assets/` from `assets/raw` (needs Pillow and numpy).
- `node tools/voice.mjs [list | check | audition]` records Eliezer's lines (see Voice).
- `node tools/film.mjs <shots.mjs> [--only=a,b] [--still[=0.5]]` records clips from the game frame by frame (`?film=1` stops the game's own loop; `RTT.film.step(dt)` is one frame). `--still` writes one frame per shot, for checking the framing before filming.
- `node tools/trailer/build.mjs [vo | film | cut | times]` makes `trailer/pdoom-tactics-trailer.mp4`; `node tools/logo.mjs` redraws `assets/logo`.

## Rules

- `src/sim` and `src/defs`: no DOM, no clock, no `Math.random` (a test enforces it). Randomness comes from `rand(state)`. Everything that changes lives in `world.state`, which must stay plain JSON (no `Infinity`, no typed arrays): a quick save is `JSON.stringify` of it.
- Nothing may need a backend: the user wants the whole game to work from a static host. Everything kept between visits goes through `src/game/store.js` (IndexedDB, falling back to localStorage). The dev server's one extra is the editor's "To project" button.
- A level's JSON is the truth once it exists. `tools/gen/<id>.mjs` built the first version and is kept as a record; `gen` will not overwrite a level without `--force`, and forcing it throws away editor work. Small changes: edit the JSON rows directly or use the editor.
- Every level has a `levels/<id>.walk.js` that wins it unseen. If a level changes, rerun it (`npm run sim -- <id> --script=walk --events`) and fix the script or the level.
- The camera never rotates, and depth is `x + y`. Anything tall on the near side (large x or y) of a play area hides it: put tall buildings at the back and fences on the near side.
- A room the player goes into is walled with `N` (Room wall) on every side, not just the near ones: the user found mixed wall heights confusing and full-tile walls too thick (2026-11-28). `N` is drawn as a thin panel cut off low, with a dark top and bright outline, through the middle of its tile; doors are drawn as a leaf between two posts in the same line; the floor is painted up to the wall on both sides (`src/render/walls.js`). The tile still blocks sight and movement whole.

## Conventions

- World units are tiles; x runs down-right on screen, y down-left. Entities sit at tile centres (`i + 0.5`). Angles in level files are degrees: 0 is +x, 90 is +y.
- Tiles are one character each (`src/defs/tiles.js`): `ground` and `blocks` are arrays of row strings. A car is `v+` (along x) or `V` over `+` (along y); `+` is an invisible low obstacle.
- Sight (`src/sim/vision.js`): level 2 is seen whatever the pose (solid cone), level 1 only standing (striped: beyond `near * range`, or across low cover). Numbers for the player, skills and machines are in `src/defs/units.js`.
- Enemy states are documented at the top of `src/sim/ai.js`. Presentation reacts to `world.events` (drained by the game each tick).

## Weapons and field notes

- A level's player entity lists the weapons he carries (`"skills": ["plug", "clip"]`; no list means all four). The user asked for them to arrive mission by mission (2026-11-28): mission 1 has the off switch and paperclips, mission 2 adds the datapad, mission 3 the EMP. An order for a weapon he does not carry is refused, its button is hidden, and no hint or bonus in a level may mention one (a test checks). A new mission should add at most one new thing to carry.
- The first time a kind of machine is on screen, and when a weapon's moment comes, the game stops and shows a field note (`src/game/notes.js`); `tools/play.mjs` prints the same note as text. The user wants these to come up when they make sense, not all at the start. `dueNotes` in `src/sim/intro.js` decides, for both: a machine when one of its kind is first in view; a weapon when he stands in a zone with `"teach": "<weapon>"`, or reaches for it; a weapon no zone of the level teaches, as soon as he has met any machine. What has been shown is kept per browser (`notes` in the store); the title screen has a link to show them again.
- The words are in `src/defs/notes.js` and every number in them is read from `src/defs/units.js`. `tests/notes.test.mjs` derives each "works / partly / no use" mark from the rules, so changing a machine without changing its note fails. A new machine or weapon needs an entry there, and a weapon needs a `weapon_<name>` picture in `tools/assets.py`'s `UI` table.
- For looking at them: `?card=enemy:overseer`, `?card=weapon:pad`, `?notes=open` (the panel), `?notes=all` (everything already met), `?notes=reset`, `?cards=0` (none). Boxes are off under `script`, `warp`, `state`, `watch` and `selftest`.

## Voice

The user asked for Eliezer to speak (2026-11-28): a line when he is clicked on ("Your map is my territory"), and remarks as he is given orders and as things happen ("Damn you, Dario!", "Gotta lower that p(doom)").

- The lines are in `src/defs/voice.js`, by occasion (`BARKS`: select, move, plug, off, clip, pad, emp, carry, stash, use, spotted, hurt, clear, refuse, won, lost). Each occasion has a priority, a `gap` (how long he must have been quiet) and a chance: weapons nearly always get a line, an order to walk only after about six quiet seconds, and a story line or being spotted cuts off anything else. `src/game/voice.js` applies those rules; `remark()` in `src/game/main.js` is the one place lines are triggered. Every line is shown as text too, so nothing depends on the recordings.
- What he says in the levels (zones, console actions, locked doors) and what the rules make him say (`RULE_LINES`, checked against `src/sim/world.js` by a test) are recorded as well, and played when the game shows that text.
- `node tools/voice.mjs` records whatever is missing or changed into `assets/voice/<line>.mp3` and `assets/voice/manifest.json`, using Gemini speech synthesis (`gemini-3.8-flash-tts`, the Interactions API; the delivery goes in the request's style field, never in the text, which is read out verbatim). A line's file name comes from its text, so rewording a line makes a new recording and drops the old one. `VOICE_NAME` picks the voice; `audition` records one line in each of `VOICE_CANDIDATES` to choose by ear.
- The key is the user's, in `.env` (git-ignored) as `GEMINI_API_KEY`. It must never be committed or reach anything the browser loads; it is sent only as a request header. The project behind it is prepaid: a 402 "credits are depleted" means the user has to top it up.
- I cannot hear. `node tools/voice.mjs check` has each recording transcribed and lists any that do not say their line; that is the only check they have had. Whether the voice suits him is the user's call.
- There are no stand-in voices. I tried filling unrecorded lines with the Mac's own `say` voice while the key had no credit, and the user heard it as a robot speaking Eliezer's lines (2026-11-28). A line without a recording is shown as text and stays silent.

## Logo and trailer

The user asked for both (2026-11-28): "a trailer for the game, using gameplay clips recorded from the game, and a trailer voice", and a logo.

- Logo: `tools/logo.mjs` draws it as stroked paths (no font): the wordmark `p(doom)` with the first o of doom as an off switch, TACTICS under it, and a square mark (the off switch in a fedora) used as the tab icon. It is on the title screen, the loading box and the trailer's last card.
- Trailer: `tools/trailer/shots.mjs` is the edit (each shot: where in which scripted playthrough it starts, the camera, the captions, and the narrator's and Eliezer's lines over it); `script.mjs` is the narration; `music.py` synthesises the score and effects from the cue sheet (numpy, D minor, 120 bpm, so every cut, all multiples of half a second, lands on a beat); `build.mjs` runs it all and mixes with ffmpeg. `trailer/build` holds the intermediates and is git-ignored.
- The narrator is a different Gemini voice from Eliezer's (`Alnilam`, chosen as the deepest by measured pitch: 79 Hz against 101).
- Framing: a 1080p picture shows 30/zoom tiles either side of the camera along each map axis, and beyond the map is black. A wide shot keeps the edge out only with the camera 32/zoom tiles from every side: zoom 1.4 or more, near the middle of the map.
- I cannot hear or watch. What was checked: a contact sheet of frames from the finished file, its loudness (-15 LUFS, peak -1.4 dB), and a speech model's transcript of the soundtrack (all twenty lines, in order). That check caught the alarm effect masking a line and two of Eliezer's lines buried under the beat; both were fixed. Whether it is any good to watch is the user's call.
- If a rule or a level changes the scripted playthroughs' timing, the shots that start at a moment of a walk (`walk(M1, 49.6)` and so on) need their times looked at again: `npm run sim -- <id> --script=walk --events` lists when things happen.

## Art

The user offered the Codex CLI for generating art (2026-11-28), and all of `assets/raw` came from it: `codex exec --skip-git-repo-check -s workspace-write -C <project> - < brief.txt`, run in the background, with a brief that lists one image per name and tells it to copy each PNG, unedited, to `assets/raw/<name>.png`. What worked:

- Textures: "seen from directly overhead / straight-on, fills the square, evenly lit, tiles seamlessly, about 3 m across". `tools/assets.py` cross-fades the irregular ones so they tile.
- Props and characters: "one object, isometric 3/4 view from above, flat pure magenta #FF00FF background, no ground or shadow, nothing magenta in the object". The tool keys the magenta out.
- Character walk cycles: one image with exactly six frames in a row, "FRONT" walking toward the lower right and "BACK" toward the upper right; the other two directions are mirrored at draw time. The tool cuts the frames apart and aligns them.
- Add the new name to the tables at the top of `tools/assets.py`, run it, and it lands in `assets/manifest.json`. A block or prop with no art gets a drawn stand-in.

- Illustrations for the briefings and the weapons' field notes: "a square painted illustration for an item card", one subject filling the frame, dark simple background, no text. They go in the `UI` table.

- Building facades: one storey per image, two tiles wide, "split into a left half and a right half, each complete in itself", walls dark and anything lit clearly brighter. List the lit windows roughly in `WINDOWS` in `tools/assets.py`; it tightens each onto the bright pixels and records them in the manifest, which is what lets the game light or darken each window by itself.

`assets/raw` is large and is git-ignored; it is the only source for regenerating `assets/`.

## Buildings

A level only says H (building), K (tower) or J (hall) per tile. `src/render/buildings.js` cuts each solid mass into lots and gives every lot its own storey count, facade style, tint, roof furniture and perhaps a neon sign, all from hashes, so the same level always looks the same. `BlockArt.building` in `src/render/blocks.js` draws a lot's tile: walls storey by storey (ground floor, upper floors, crown), each window lit, dark or tinted; a roof sunk behind parapets; blank party walls where a lot looks onto a lower neighbour. Lit shopfronts and signs add pools of light to the ground. This is drawing only: the rendered height of a lot can exceed the tile's nominal height, and sight and movement never read it. To add a facade style, add its textures to `tools/assets.py` and a line to `KINDS` in `buildings.js`. The user asked for this detail (2026-11-28) and likes the trees, bushes, cars, tanks, characters and robots as they are.

## Playtesting

`tools/play.mjs` exists so the game can be played blind. A tester's session is a newcomer's: it prints each field note the first time a machine comes into view or a weapon is reached for. The first playtest (2026-11-28) used three fresh agents, one per mission, told to play only through that tool and not to read level files, walk scripts, generators, tests or source; each reported problems with a save slot and the orders that reproduce them. That found what scripted wins could not: a sprint that won mission 1 under alarm, machines that investigated a noise without looking behind them, hints that fired too late, two patrols meeting at a door, a start position in a patrol's view. The user wants testers run as Codex subagents (see the memory note on this); a trial that day ran `gpt-6.1-terra` and `gpt-6-luna` on mission 1 with one brief. Terra kept to its 60 orders, won unseen in 3.5 minutes and found a Stumbler walking past a paperclip it had not heard land. Luna took 24 minutes and 116 orders, won with three alarms, and found that an EMP could never be fired at a camera set in a wall. Both stayed blind. Both findings were real and are fixed.

A second round the same day ran six Terra testers at once, two per mission (one told to play it straight, one to poke at it), about five minutes and 50 to 120 thousand tokens each. What it changed: he crouches again after putting a body down; a redirected paperclip is explained once; an EMP is refused without a clear shot instead of walking him into the open to find one; putting the datapad down can be called off; a machine says "?" once, not on every glimpse; a newcomer is not handed four weapon notes in a row; the notes now say a found body raises the alarm and when the datapad comes back. Left for the user: testers found being seen in mission 1 nearly fatal too fast for a tutorial, mission 3's hall a steep spike when its patrols overlap, and "plug" on a far-off machine following it across the yard by itself rather powerful. Do not change `src/sim` or a level while testers are playing it: their sessions are saved states of that level.

After a rule change, the checks that matter are `npm test` (it includes a fuzz test that mashes random orders and then requires every machine to be back on its rounds) and the three scripted wins.

## State (2026-11-28)

Built: the simulation (view cones, noise, alarms, bodies, doors, consoles, pickups, objectives, quick save), three missions with scripted wins, the renderer, HUD, synthesised sound, menus, the editor, browser-database saving, the play tool. One playable character with four weapons, handed out one mission at a time, field notes that introduce each machine and weapon, his voice, a logo and a trailer. One blind playtest done and its findings applied; nobody has yet played it by hand with a mouse.

Known and left alone: a paperclip can be thrown through a tall building; a skill aimed far away walks him into range first (refused only when the walk is much longer than it looks); the bonus "switch nothing off" in mission 3 has not been re-proved since the hall got a third machine.

Not built, roughly in order of value: more missions (the menu lists the planned titles in `levels/index.json`); a second character and switching between them; planning a set of actions and running them together; turrets and laser tripwires; view marker; music; touch input. Sound has only been checked for running without errors, not listened to; the voice recordings have been checked by transcription, not by ear.
