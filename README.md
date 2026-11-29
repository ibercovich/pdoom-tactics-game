<p align="center"><img src="assets/logo/logo-dark.png" alt="p(doom) Tactics" width="560"></p>

# p(doom) Tactics

A real-time tactics stealth game for the browser, in the manner of the classic isometric commando games: three playable characters, a lot of machines, view cones, and a quick-save key. A handful of human rebels are trying to stop a superintelligence that controls the robots, the cameras and the doors.

![The annex yard in mission 1](docs/stumbling-agents.png)

There is a trailer: `trailer/pdoom-tactics-trailer.mp4` (86 seconds, cut from the game itself). It plays from the title screen, where each mission also has a "watch it played" link that runs its scripted win in front of you.

## Run it

```
npm run dev        # serves http://localhost:5180
```

Open http://localhost:5180 for the game and http://localhost:5180/editor.html for the level editor. There is nothing to install or build: the game is plain JavaScript modules and a canvas.

It runs entirely in the browser and needs no backend. Any static file host will serve it (GitHub Pages, Netlify, `python3 -m http.server`); only opening `index.html` straight from disk does not work, because browsers block module scripts there. Progress, quick saves and levels saved from the editor are kept in the browser's own database (IndexedDB). To publish it, upload everything except `assets/raw`, `tools/`, `tests/` and `.play/`.

## Play

The first three missions each introduce one man. Mission 1 is Eliezer's: fedora, trench coat, a pocket of paperclips; he switches machines off and hides them. Mission 2 is Daniel's: hoodie, backpack, quick on his feet; he switches nothing off, sees what is coming and is somewhere else when it arrives. Mission 3 is Jensen's: leather jacket, in no hurry; every machine on the site runs on his chips, and every guard wants a word with him. **A S D F** are the four skills of whoever you are playing.

Mission 4 puts all three on the campus together. Select one with **1**, **2**, **3**, his portrait, or a click on him. The camera moves to him. Give someone a destination or a job and switch away. He finishes it and waits there, still exposed. Objectives carry their owner's name. Finish all three parts and keep everyone alive and free.

The number in the corner is his own p(doom). Eliezer starts at 99%, and every alarm adds a nine. Daniel starts at 70% and it climbs by points. Jensen's is 0%, and nothing that happens changes his mind.

| | |
|---|---|
| **click** | walk there, or use what you clicked (a body, a console, a door, a dumpster) |
| **double-click** | run: fast, and loud |
| **Space** | crouch: slow, silent, and seen only in the solid part of a view cone |
| **A** Pull the Plug | walk up to a machine and switch it off. Silent |
| **S** Paperclip | throw one. Stumblers walk over to collect it; Enforcers turn and look |
| **D** Nerd-Snipe | leave a datapad. A machine that reaches it stops to read all 660,000 words |
| **F** EMP Round | knock out a machine or camera at range. Loud. Three per mission |
| **A** Forecast (Daniel) | on or off: where every machine will be for the next six seconds, and a red mark where on your way you would be noticed. Standing idle, it answers for the spot under the cursor |
| **S** Slowdown (Daniel) | for five seconds every machine moves and thinks at a third of its speed |
| **D** Race (Daniel) | a short silent dash to where you click |
| **F** Whistle (Daniel) | every calm machine in earshot comes to where it was blown |
| **A** Charm (Jensen) | walk up to a guard in plain view and talk: for twelve seconds she sees nothing else. If she is a spy, he is the one charmed, and follows her for eight |
| **S** Gift (Jensen) | hand a guard a boxed GPU: she is lost in it for twenty-five seconds. A spy takes it and leaves for good. Three per mission |
| **D** Throttle (Jensen) | from where he stands: a machine or camera in view runs at half speed and sees little more than half as far, for twelve seconds |
| **F** Driver Update (Jensen) | walk up to a machine and push it a new driver, by the off switch's rules: not from the front of one that has seen you, an Overseer only while it is throttled, never a camera. From then on it is friendly for good: grey cone, keeps its rounds, ignores you |
| **X** | put down the body you are carrying |
| **right-click** | cancel a skill; on a machine, pin its view cone |
| **right-drag / arrows / wheel** | move and zoom the camera; **C** centres it |
| **F5 / F8** | quick save / quick load |
| **N** | field notes: every machine and weapon met so far |
| **1 2 3** in a squad | select a character in starting order |
| **click your man** or his portrait | he says something. He also answers orders, and remarks on what happens to him. **B** shuts him up |
| **V  H  Tab  P  M** | all view cones · names of things · fast-forward · pause · all sound |

Eliezer carries all four of his weapons from mission 1, and each is explained where it first makes sense: the off switch at the first machine, the paperclip at the walker on the road, the EMP at the camera over the gate, the datapad at the car park. A level can give a man fewer; the briefing lists what he has, and a weapon he does not carry has no button.

The first time a kind of machine comes on screen the game stops and a field note says what it is: how far and how wide it sees, what it hears, what each thing in his pockets does to it. A new weapon gets a note the same way, when its moment comes. They are shown once; **N** brings them back, and pointing at a machine (or pinning its cone) shows the short version beside his portrait.

![A field note](docs/field-note.png)

How the machines see: the solid part of a cone sees everything; the striped part sees only a standing figure. Walls block sight, low cover (crates, cars, barriers) hides you when crouched, and crouched in a bush you cannot be seen at all. A cone filling with yellow means you are being noticed: the machine stops and stares until it is sure or you are gone. Bodies that are seen are investigated, so carry them into bushes or dumpsters.

What goes wrong, and how:

- Running is heard five or six tiles away. A machine that hears something walks over and looks all round.
- An alarm reaches every machine in radio range, and they come already aiming. Being shot slows you, so running through fire does not work. Break line of sight and hide.
- You cannot leave a mission while the alarm is up.
- A machine that has seen you cannot be unplugged from the front.
- A machine that finds a body raises the alarm, whether or not it has seen you.
- The substation breakers in mission 2 are noisy: the nearest machines come to look.
- A quick save (F5) survives closing the tab: the mission's briefing offers to continue from it.

| Machine | |
|---|---|
| Stumbler | narrow sight, slow to notice, cannot resist a paperclip |
| Enforcer | sees further, only glances at a paperclip, will walk to a datapad it notices |
| Overseer | ignores paperclips, and cannot be unplugged unless a datapad has stunned it |
| Camera | no plug to pull: cut its power at a breaker or console, or spend an EMP round |
| Guard | a person, and unarmed: she raises the alarm and follows you, and the machines do the rest. No plug, and an EMP does nothing; she will read a datapad, and she will talk to Jensen. Some guards are spies, and nothing about them says so except that now and then they stop to photograph what they are guarding |

## Missions

Each mission takes its setting, and its title, from a section of one of three documents.

1. **Stumbling Agents** (*AI 2027*, Mid 2025): copy the Spec from an OpenBrain annex guarded by the first, clumsy generation of agents. The tutorial.
2. **Racing to the Trillion-Dollar Cluster** (*Situational Awareness*, IIIa): a datacentre campus in a pine valley takes all its power through one substation. Trip three breakers.
3. **Covert AI Projects** (*AI 2040: Plan A*, supplement): the moon is up over the wheat fields and the old aluminium works is drawing power again. Follow the cooling channel to the empty potlines, read the serials on Jensen’s chips and get back past the machines and the night shift. One of the guards has her own reason to be there.
4. **China Steals Agent-2** (*AI 2027*, February 2027) takes place during the theft. Twenty-five pieces of tonight’s checkpoint are on the wire. Eliezer can still disconnect tomorrow’s. Daniel opens the service gates from the island and lowers the harbour chain. At the quay, Jensen has promised his host three cases of GPUs for a China-bound container. She can walk him past the port officials empty-handed. They know exactly what to do if he comes back carrying a case.

![Jensen and his handler at the freight slip during the transfer](docs/china-steals-agent-2.png)

More are listed in the menu as not built yet (`levels/index.json`, `upcoming`).

![Mission 2](docs/trillion-dollar-cluster.png)

## The level editor

`/editor.html` edits the same JSON the game loads, drawn by the game's own renderer.

- **Paint, Rect, Fill, Erase, Pick** for ground and things (walls, crates, trees, cars...). Alt-click picks the tile under the cursor; Alt with Rect draws only the outline.
- **Entities**: up to three distinct player starts (with their own skills), machines, guards and export officials, doors, consoles, breakers, dumpsters, pickups and zones (a zone can speak a line, set a flag, or be where a weapon's field note comes up). Click to place, drag to move (Shift for off-grid), **F** to face the cursor, **W** then clicks to lay a patrol route, Delete to remove. The panel on the right edits everything else, including the mission text and objectives.
- **Checks** run as you edit: unknown tiles, things standing in walls, routes that cannot be walked, goals that cannot be reached.
- **Save** keeps the level in this browser, and the game's menu lists it. Saving a built-in level makes your own copy of it, which the game then uses; **Revert** goes back to the original.
- **Export** downloads the level as a `.json` file and **Import** opens one, which is how a level moves between browsers or into the project.
- **Play** opens the level as it is now in the game, saved or not.
- Under `npm run dev` there is also **To project**, which writes `levels/<id>.json` into the folder so it can be committed.

![The editor](docs/editor.png)

## For developers

`npm run deploy` publishes it: `tools/site.mjs` gathers only the files a browser needs into `dist/` (and checks that nothing private is among them), and Wrangler uploads that folder to Cloudflare. It is a static site; the one line of server code serves the trailer in the pieces a video player asks for.

```
npm test                               # rules of the simulation, a scripted win of every level, and a fuzz test
node tools/play.mjs new stumbling-agents       # play a few orders at a time from the terminal ...
node tools/play.mjs "sneak 9.5 21.5; plug e1"  # ... (node tools/play.mjs legend explains it)
npm run level -- check                 # validate every level
npm run level -- map stumbling-agents  # draw a level as text, with view cones
npm run sim -- stumbling-agents --script=walk --events   # play a level headless
node tools/shot.mjs out.png "level=covert-ai-projects&script=walk&warp=150&freeze=1"   # screenshot a moment
node tools/probe.mjs "level=stumbling-agents" --eval="RTT.renderer.frameMs"            # measure, or drive, a live page
python3 tools/assets.py                # rebuild assets/ from assets/raw
node tools/logo.mjs                    # redraw the logo (assets/logo)
node tools/trailer/build.mjs           # remake the trailer: narration, clips filmed from the game, music, the cut
node tools/voice.mjs                   # record any of Eliezer's lines that have no recording yet (needs a Gemini key in .env)
```

- `src/sim` is the game with no screen: deterministic, fixed 60 Hz, state is plain JSON (which is all a quick save is). It runs unchanged in Node.
- `src/render` draws it on a 2D canvas: the ground is painted once into cached chunks (blended terrain, shadows, light pools); walls are textures mapped onto exact isometric boxes; everything standing is depth-sorted with the figures each frame. About 1 ms of drawing per frame at retina resolution.
- Buildings are dressed by `src/render/buildings.js`: a level only marks tiles as building, tower or hall, and each solid mass is cut into lots with their own height, facade (shopfront, upper floors with windows lit one by one, cornice), sunken roof behind parapets, and rooftop gear.
- `src/game` is the page: input, HUD, sound (synthesised, no files), menus. `src/editor` is the editor.
- The field notes' words are in `src/defs/notes.js`; their numbers are read from `src/defs/units.js`, and a test fails if a note claims something the rules do not do. `src/sim/intro.js` decides when one is due.
- `levels/<id>.json` is a level; `levels/<id>.walk.js` is a script that plays it to a win without being seen, which the tests run. The same script plays in the browser with `?script=walk`.
- `tools/play.mjs` is the game with a pause between every decision. Use `select jensen` to take his controls and `send use bayCase; select daniel` to leave him working. The report locates every teammate. `http://localhost:5180/?watch=<session>` shows such a session in the browser as it is played.
- Eliezer's lines are in `src/defs/voice.js`; `tools/voice.mjs` turns each into `assets/voice/<line>.mp3` with Gemini speech synthesis and can have them transcribed back to check them. The game shows every line as text as well, so it loses nothing when the recordings are missing or the sound is off.
- The trailer is made by `tools/trailer/`: `shots.mjs` lists the pictures and what is said over each, `tools/film.mjs` records each shot from the running game one exact frame at a time, `music.py` synthesises the score to fit, and `build.mjs` cuts it with ffmpeg. The logo is drawn by `tools/logo.mjs` as stroked geometry, so it needs no font.
- The art in `assets/` was generated (textures, props, character sheets, illustrations) and processed by `tools/assets.py`. Without it the game falls back to drawn stand-ins.

See `CLAUDE.md` for the working notes.

## Credits and disclaimer

An affectionate parody. Nobody depicted or cited is involved with this project or endorses it. The missions paraphrase ideas from *AI 2027* and *AI 2040: Plan A* (AI Futures Project) and *Situational Awareness* (Leopold Aschenbrenner); go and read the originals.
