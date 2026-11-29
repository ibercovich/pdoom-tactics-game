// The trailer's pictures, in order, with what is said over each.
// tools/film.mjs records each as a clip; tools/trailer/build.mjs cuts them
// together with the sound. Every length is a multiple of half a second: the
// music is at 120 beats a minute, so every cut lands on a beat.
//
// The second trailer (2026-11-29): three men, each in his own voice, and the narrator playing it straight while
// they undercut him. "Keep it funny", the user said.
//
// Framing: the picture shows 30/zoom tiles either side of the camera along
// each of the map's axes, and beyond the map is whatever the level draws there.
//
// Besides what film.mjs reads, a shot may have:
//   act            which part of the music it belongs to (music.py: cold, hero, tools, montage, world, spotted, title)
//   vo:  [[t, id]]          the narrator's lines (ids in script.mjs), t seconds into the shot
//   say: [[t, who, text]]   the men's lines, from the game's own recordings (src/defs/voice.js)
//   sfx: [[t, kind]]        sounds laid in by music.py: powerdown, clink, alarm, boom, riser
//
// The game clips are the real game. Most are moments of the scripted wins that
// the tests run (levels/<id>.walk.js); the seconds after `walk(` are when in
// that playthrough the shot begins (`npm run sim -- <id> --script=walk --events` lists the moments).

const M1 = 'level=stumbling-agents&brief=0&cards=0';
const M2 = 'level=trillion-dollar-cluster&brief=0&cards=0';
const M3 = 'level=covert-ai-projects&brief=0&cards=0';
const M4 = 'level=china-steals-agent-2&brief=0&cards=0';
const walk = (level, at) => `${level}&script=walk&warp=${at}`;
const FPS = 30;
/** Let the level run for a while before the shot, so the patrols are out on their beats. */
const roll = (seconds) => `for (let i = 0; i < ${Math.round(seconds * FPS)}; i++) RTT.film.step(1 / ${FPS});`;
/** A line appears over the selected man's head at a moment of the shot (his voice is laid in at the same moment). */
const says = (at, text, color = '#8ff3ff') => `if (n === ${Math.round(at * FPS)}) RTT.renderer.say('player', ${JSON.stringify(text)}, '${color}');`;
/** Words along the bottom of the picture, clear of the game's own panels. */
const line = (t0, t1, text) => ({ t0, t1, text, cls: 'low' });
const quote = (t0, t1, text) => ({ t0, t1, text: `“${text}”`, cls: 'low say' });
const tag = (title, source) => ({ t0: 0.2, t1: 99, text: `${title}<br><i>${source}</i>`, cls: 'tag' });
/** A man's line: over his head, under the picture, and in his voice. */
const quip = (at, who, text, until, color) => ({ frame: says(at, text, color), say: [[at, who, text]], captions: [quote(at, until, text)] });
/**
 * A staged "spotted": the man is stood in front of a watcher that is looking his way, its mind is made up for it
 * at a known frame, and he runs. (Nothing in the game is changed: it is a fresh start of the level, rearranged.)
 */
const spotted = (enemy, run, at) => ({
  setup: `{ const s = RTT.state(); const e = s.enemies.find((q) => q.id === '${enemy}'); s.player.x = e.x + Math.cos(e.facing) * 2.6; s.player.y = e.y + Math.sin(e.facing) * 2.6; s.player.crouch = false; s.player.hp = 3; }`,
  spot: `if (n === ${Math.round((at - 0.25) * FPS)}) RTT.state().enemies.find((q) => q.id === '${enemy}').detect = 0.985;` +
    `if (n === ${Math.round((at + 0.05) * FPS)}) RTT.cmd({ type: 'move', x: ${run[0]}, y: ${run[1]}, run: true });` +
    `if (n > ${Math.round(at * FPS)}) RTT.state().player.hp = 3;`,
});

const sp1 = spotted('s2', [21.5, 22.5], 0.9);
const sp2 = spotted('s2', [9.5, 18.5], 0.9);

export default [
  // ------------------------------------------------------------ the pitch
  {
    name: 'open', act: 'cold', seconds: 6.5, query: M1, hud: false, fadeIn: 1.4, setup: roll(5),
    cam: [[0, 19.5, 17, 1.9], [6.5, 26.5, 17, 2.0]],
    vo: [[0.6, 'world']], captions: [line(0.6, 6.3, 'In a world where the machines get <b>smarter</b> every quarter')],
  },
  {
    name: 'richer', act: 'cold', seconds: 5, query: M4, hud: false, setup: roll(4),
    cam: [[0, 22.5, 45.5, 1.55], [5, 27.5, 46.5, 1.65]],
    vo: [[0.1, 'richer']], captions: [line(0.1, 4.9, 'and the people who build them get <b>richer</b> every quarter')],
  },
  {
    name: 'three', act: 'cold', seconds: 4.5, query: M3, hud: false, setup: roll(5),
    cam: [[0, 29.5, 19.6, 1.65], [4.5, 34.5, 19.6, 1.8]],
    vo: [[0.1, 'three']], captions: [line(0.1, 4.3, '<b>three men</b> will try to stop them')],
  },
  // ------------------------------------------------------------- the men
  {
    name: 'card_eli', act: 'hero', seconds: 7, page: 'tools/trailer/hero.html', query: 'who=eliezer', wait: 1500,
    vo: [[0.3, 'saw']], say: [[3.35, 'eliezer', 'I can see how this ends. Going anyway.']], sfx: [[0, 'boom']],
  },
  {
    name: 'card_dan', act: 'hero', seconds: 6.5, page: 'tools/trailer/hero.html', query: 'who=daniel', wait: 1500,
    vo: [[0.3, 'forecast']], say: [[4.5, 'daniel', 'I did say twenty twenty-seven.']], sfx: [[0, 'boom']],
  },
  {
    name: 'card_jen', act: 'hero', seconds: 6.5, page: 'tools/trailer/hero.html', query: 'who=jensen', wait: 1500,
    vo: [[0.3, 'chips']], say: [[3.9, 'jensen', 'Guidance raised.']], sfx: [[0, 'boom']],
  },
  // ------------------------------------------------------------ the skills
  {
    // Jensen strolling up the river bank at the start of his mission.
    name: 'skills', act: 'tools', seconds: 5.5, query: walk(M3, 2.0), hud: false,
    cam: [[0, 8.4, 33.5, 2.0], [5.5, 8.7, 29.5, 2.1]],
    vo: [[0.2, 'skills']], captions: [line(0.2, 5.4, 'each with a very particular set of <b>skills</b>')],
  },
  {
    name: 'plug', act: 'tools', seconds: 5, query: walk(M1, 5.6),
    ...quip(3.8, 'eliezer', 'Shut it down.', 4.9),
    cam: [[0, 10.2, 21.4, 1.9], [5, 10.9, 21.0, 2.15]],
    vo: [[0.3, 'offswitch']], sfx: [[3.9, 'powerdown']],
  },
  {
    name: 'forecast', act: 'tools', seconds: 4.5, query: walk(M2, 23.5),
    setup: 'RTT.game.ui.forecasting = true; RTT.game.forecastT = 0;',
    ...quip(1.9, 'daniel', 'Here is what happens next.', 4.4),
    cam: [[0, 21.5, 11.0, 1.9], [4.5, 24.0, 10.8, 2.0]],
    vo: [[0.2, 'seer']],
  },
  {
    name: 'throttle', act: 'tools', seconds: 5.5, query: walk(M3, 8.6),
    ...quip(2.4, 'jensen', 'Thermal throttling. Classic.', 5.4),
    cam: [[0, 10.6, 24.2, 2.05], [5.5, 11.4, 23.4, 2.25]],
    vo: [[0.2, 'jacket']],
  },
  {
    // The touch: a hand on the Stumbler from behind, and its cone goes grey for good.
    name: 'update', act: 'tools', seconds: 6, query: walk(M3, 23.4),
    ...quip(0.6, 'jensen', 'New driver. Do not turn off your machine.', 5.4),
    cam: [[0, 9.6, 23.4, 2.25], [6, 10.6, 22.8, 2.4]],
  },
  // ----------------------------------------------------------- the montage
  {
    name: 'race', act: 'montage', seconds: 3.5, query: walk(M2, 29.6),
    ...quip(0.1, 'daniel', 'Race. I advise against it.', 3.3),
    cam: [[0, 30.0, 10.8, 1.85], [3.5, 34.0, 11.0, 1.95]], sfx: [[0, 'boom']],
  },
  {
    name: 'clip', act: 'montage', seconds: 4.5, query: walk(M1, 50.2),
    ...quip(3.1, 'eliezer', 'Have a paperclip.', 4.4),
    cam: [[0, 34.0, 13.2, 1.8], [4.5, 33.4, 12.8, 2.0]], sfx: [[0, 'boom'], [3.35, 'clink']],
  },
  {
    // The yard walker is the spy: she takes the box and walks off the site for good.
    name: 'gift', act: 'montage', seconds: 4.5, query: walk(M3, 41.3),
    ...quip(1.9, 'jensen', 'This one is on the house.', 4.4),
    cam: [[0, 21.0, 32.6, 2.05], [4.5, 22.2, 33.8, 2.0]], sfx: [[0, 'boom']],
  },
  {
    name: 'slow', act: 'montage', seconds: 3, query: walk(M2, 42.9),
    ...quip(0.6, 'daniel', 'Slowdown. The good ending.', 2.9),
    cam: [[0, 24.6, 16.0, 2.0], [3, 25.0, 15.6, 2.15]], sfx: [[0, 'boom']],
  },
  {
    name: 'charm', act: 'montage', seconds: 3, query: walk(M3, 112.6),
    ...quip(0.4, 'jensen', 'Have we met? We should have.', 2.9),
    cam: [[0, 34.0, 20.6, 2.2], [3, 34.4, 20.8, 2.35]], sfx: [[0, 'boom']],
  },
  // ------------------------------------------------------- all three at once
  {
    name: 'together', act: 'world', seconds: 5.5, query: M4, hud: false, setup: roll(6),
    cam: [[0, 40.0, 38.0, 1.3], [5.5, 46.0, 40.0, 1.4]],
    vo: [[0.3, 'together']], sfx: [[0, 'boom']], captions: [tag('China Steals Agent-2', 'AI 2027')],
  },
  {
    name: 'statue', act: 'world', seconds: 4.5, query: walk(M4, 56.5),
    say: [[2.35, 'eliezer', 'They even preserved the air gap.']], captions: [quote(2.35, 4.4, 'They even preserved the air gap.')],
    frame: says(2.35, 'They even preserved the air gap.'),
    cam: [[0, 25.0, 50.0, 1.75], [4.5, 25.6, 50.6, 1.9]],
  },
  {
    // Jensen in honeypot mode, the case in both hands, his guide at his shoulder, past the officials to the lighter.
    name: 'freight', act: 'world', seconds: 8.5, query: walk(M4, 450.4),
    ...quip(2.3, 'jensen', 'Three cases. She says I have a future in distribution.', 8.3),
    cam: [[0, 86.5, 71.0, 1.9], [8.5, 88.5, 71.6, 2.1]],
  },
  // ----------------------------------------------------------- the bloopers
  {
    // As in the first trailer: stood in front of the Stumbler on the corner, its mind made up at a known frame.
    name: 'spotted', act: 'spotted', seconds: 4.5, query: M1,
    setup: `{ const s = RTT.state(); s.player.x = 15.5; s.player.y = 20.5; s.player.hp = 3; }`,
    frame:
      `if (n === 42) RTT.state().enemies[0].detect = 0.985;` +
      `if (n === 47) RTT.cmd({ type: 'move', x: 9.5, y: 26.5, run: true });` +
      says(2.3, 'Damn you, Dario!', '#ffb3b3') +
      `if (n > 47) RTT.state().player.hp = 3;`,
    cam: [[0, 13.6, 20.8, 1.75], [1.5, 13.6, 20.8, 1.8], [4.5, 11.6, 23.6, 1.65]],
    say: [[2.3, 'eliezer', 'Damn you, Dario!']], sfx: [[1.45, 'alarm']],
    captions: [quote(2.3, 4.4, 'Damn you, Dario!')],
  },
  {
    name: 'jacket', act: 'spotted', seconds: 5.5, query: M3, setup: sp1.setup,
    frame: sp1.spot + says(1.2, 'I am running. In this jacket.', '#ffb3b3'),
    cam: [[0, 12.4, 22.6, 2.2], [2.5, 15.5, 22.6, 2.05], [5.5, 19.8, 22.6, 1.95]],
    say: [[1.2, 'jensen', 'I am running. In this jacket.']], captions: [quote(1.2, 5.4, 'I am running. In this jacket.')],
  },
  {
    name: 'median', act: 'spotted', seconds: 3.5, query: M2, setup: sp2.setup,
    frame: sp2.spot + says(1.1, 'That was not the median case.', '#ffb3b3'),
    cam: [[0, 16.6, 18.6, 2.2], [3.5, 13.0, 18.6, 2.0]],
    say: [[1.1, 'daniel', 'That was not the median case.']], captions: [quote(1.1, 3.4, 'That was not the median case.')],
  },
  // --------------------------------------------------------------- the title
  {
    name: 'title', act: 'title', seconds: 16.5, page: 'tools/trailer/card.html', wait: 1800,
    // The last gag, in order: where to play it; Jensen's sales pitch; the narrator, flat; Eliezer, with the tagline.
    vo: [[0.9, 'title'], [4.7, 'now'], [11.9, 'free']], sfx: [[0.6, 'boom']],
    say: [[8.5, 'jensen', 'The more you buy, the more you save.'], [13.5, 'eliezer', 'Gotta lower that p(doom).']],
  },
];
