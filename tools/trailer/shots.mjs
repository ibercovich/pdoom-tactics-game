// The trailer's pictures, in order, with what is said over each.
// tools/film.mjs records each as a clip; tools/trailer/build.mjs cuts them
// together with the sound. Every length is a multiple of half a second: the
// music is at 120 beats a minute, so every cut lands on a beat.
//
// Framing: the picture shows 30/zoom tiles either side of the camera along
// each of the map's axes, and beyond the map there is only black. To keep the
// edge out of a wide shot the camera has to be 32/zoom tiles from every side
// of the map, which on these maps means zoom 1.4 or more, near the middle.
//
// Besides what film.mjs reads, a shot may have:
//   act            which part of the music it belongs to
//   vo:  [[t, id]]     the narrator's lines (ids in script.mjs), t seconds into the shot
//   eli: [[t, text]]   Eliezer's lines, from the game's own recordings
//   sfx: [[t, kind]]   sounds laid in by music.py: powerdown, clink, alarm, boom, riser
//
// The game clips are the real game. Most are moments of the scripted wins that
// the tests run (levels/<id>.walk.js); the seconds after `walk(` are when in
// that playthrough the shot begins.

const M1 = 'level=stumbling-agents&brief=0&cards=0';
const M2 = 'level=trillion-dollar-cluster&brief=0&cards=0';
const M3 = 'level=covert-ai-projects&brief=0&cards=0';
const walk = (level, at) => `${level}&script=walk&warp=${at}`;
const FPS = 30;
/** Let the level run for a while before the shot, so the patrols are out on their beats. */
const roll = (seconds) => `for (let i = 0; i < ${Math.round(seconds * FPS)}; i++) RTT.film.step(1 / ${FPS});`;
/** A line appears over his head at a moment of the shot (his voice is laid in at the same moment). */
const says = (at, text, color = '#8ff3ff') => `if (n === ${Math.round(at * FPS)}) RTT.renderer.say('player', ${JSON.stringify(text)}, '${color}');`;
/** Words along the bottom of the picture, clear of the game's own panels. */
const line = (t0, t1, text) => ({ t0, t1, text, cls: 'low' });
const quote = (t0, t1, text) => ({ t0, t1, text: `“${text}”`, cls: 'low say' });
const word = (text) => ({ t0: 0.1, t1: 1.9, text, cls: 'low word', fade: 0.12 });
const tag = (title, source) => ({ t0: 0.2, t1: 99, text: `${title}<br><i>${source}</i>`, cls: 'tag' });

export default [
  // ------------------------------------------------------------ the pitch
  {
    name: 'open', act: 'cold', seconds: 6, query: M1, hud: false, fadeIn: 1.4, setup: roll(5),
    cam: [[0, 19.5, 17, 1.9], [6, 26.5, 17, 2.0]],
    vo: [[1.2, 'helpful']], captions: [line(1.2, 5.5, 'They said the machines would be <b>helpful</b>')],
  },
  {
    name: 'cluster', act: 'cold', seconds: 4.5, query: M2, hud: false, setup: roll(6),
    cam: [[0, 26, 22.6, 1.45], [4.5, 31.5, 22.8, 1.52]],
    vo: [[0.5, 'controlled']], captions: [line(0.5, 4.1, 'They said they could be <b>controlled</b>')],
  },
  {
    name: 'hall', act: 'cold', seconds: 4.5, query: M3, hud: false, setup: roll(5),
    cam: [[0, 29.5, 19.6, 1.65], [4.5, 35, 19.6, 1.8]],
    vo: [[0.5, 'time']], captions: [line(0.5, 3.9, 'They said we had <b>time</b>')],
  },
  // -------------------------------------------------------------- the man
  {
    // On the pavement under the signs, behind the back of the one walking the road.
    name: 'hero', act: 'hero', seconds: 6.5, query: M1, hud: false,
    setup: `{ const p = RTT.state().player; p.x = 9.5; p.y = 15.5; } RTT.cmd({ type: 'move', x: 13.2, y: 15.6 });`,
    frame: says(3.6, 'Your map is my territory.'),
    cam: [[0, 11.2, 15.9, 2.1], [6.5, 13.0, 15.7, 2.45]],
    vo: [[0.4, 'one']], eli: [[3.6, 'Your map is my territory.']],
    captions: [line(0.4, 3.3, 'One man <b>disagreed</b>'), quote(3.6, 6.2, 'Your map is my territory.')],
  },
  // ------------------------------------------------------------ the tools
  {
    name: 'plug', act: 'tools', seconds: 5, query: walk(M1, 5.6),
    frame: says(3.8, 'Shut it down.'),
    cam: [[0, 10.2, 21.4, 1.9], [5, 10.9, 21.0, 2.15]],
    vo: [[0.2, 'switch']], eli: [[3.8, 'Shut it down.']], sfx: [[3.9, 'powerdown']],
    captions: [line(0.2, 3.3, 'Armed with an <b>off switch</b>')],
  },
  {
    name: 'clip', act: 'tools', seconds: 8, query: walk(M1, 49.6),
    frame: says(3.7, 'Have a paperclip.'),
    cam: [[0, 34.3, 13.3, 1.75], [3.4, 33.9, 13.0, 1.85], [8, 33.2, 12.6, 2.05]],
    vo: [[0.3, 'clips']], eli: [[3.7, 'Have a paperclip.']], sfx: [[3.95, 'clink'], [7.5, 'powerdown']],
    captions: [line(0.3, 3.5, 'a pocket full of <b>paperclips</b>')],
  },
  {
    name: 'pad', act: 'tools', seconds: 6.5, query: walk(M2, 97.3),
    frame: says(0.5, 'Some light reading.'),
    cam: [[0, 22.0, 19.8, 1.8], [6.5, 22.8, 19.5, 2.0]],
    vo: [[3.0, 'words']], eli: [[0.5, 'Some light reading.']],
    captions: [line(3.0, 99, 'and <b>660,000</b> words')],
  },
  {
    name: 'padplug', act: 'tools', seconds: 2.5, query: walk(M2, 105.6),
    cam: [[0, 22.9, 19.5, 2.1], [2.5, 23.1, 19.5, 2.2]],
    sfx: [[1.57, 'powerdown']],
    captions: [{ ...line(-1, 2.3, 'and <b>660,000</b> words') }],
  },
  // ----------------------------------------------------------- the montage
  {
    name: 'sneak', act: 'montage', seconds: 2.5, query: walk(M1, 22.9), hud: false,
    cam: [[0, 22.6, 16.4, 1.7], [2.5, 24.2, 16.4, 1.8]],
    vo: [[0.2, 'sneak']], sfx: [[0, 'boom']], captions: [word('Sneak.')],
  },
  {
    name: 'distract', act: 'montage', seconds: 2.5, query: walk(M2, 72.9), hud: false,
    cam: [[0, 15.4, 19.6, 1.7], [2.5, 16.4, 18.2, 1.85]],
    vo: [[0.2, 'distract']], sfx: [[0, 'boom'], [0.9, 'clink']], captions: [word('Distract.')],
  },
  {
    name: 'unplug', act: 'montage', seconds: 3, query: walk(M3, 289.3), hud: false,
    cam: [[0, 35.0, 27.3, 2.0], [3, 35.2, 27.2, 2.2]],
    vo: [[0.3, 'unplug']], sfx: [[0, 'boom'], [1.72, 'powerdown']], captions: [word('Unplug.')],
  },
  {
    name: 'carry', act: 'montage', seconds: 2, query: walk(M1, 10.2),
    cam: [[0, 10.2, 21.6, 2.0], [2, 9.9, 22.0, 2.1]],
    eli: [[0.1, 'Heavier than its weights suggest.']],
    captions: [quote(0.1, 99, 'Heavier than its weights suggest.')],
  },
  {
    name: 'breaker', act: 'montage', seconds: 2, query: walk(M1, 30.9),
    cam: [[0, 33.6, 14.8, 1.6], [2, 34.2, 14.4, 1.7]],
    sfx: [[0.88, 'powerdown']],
    captions: [{ ...quote(-1, 0.9, 'Heavier than its weights suggest.') }],
  },
  // ---------------------------------------------------------- the missions
  {
    // The game's own menu: three mission cards.
    name: 'world0', act: 'world', seconds: 2, query: 'notes=all', wait: 3000,
    setup: `document.querySelector('.title-wrap').style.zoom = 1.6; document.querySelector('.foot').style.display = 'none';`,
    vo: [[0.25, 'missions']], sfx: [[0, 'boom']],
  },
  {
    name: 'world1', act: 'world', seconds: 4.5, query: M1, hud: false, setup: roll(3),
    cam: [[0, 19, 17, 1.9], [4.5, 25, 17, 1.95]],
    sfx: [[0, 'boom']], captions: [tag('Stumbling Agents', 'AI 2027')],
  },
  {
    name: 'world2', act: 'world', seconds: 3, query: M2, hud: false, setup: roll(6),
    cam: [[0, 25.5, 23, 1.4], [3, 31, 23, 1.45]],
    sfx: [[0, 'boom']], captions: [tag('Racing to the Trillion-Dollar Cluster', 'Situational Awareness')],
  },
  {
    name: 'world3', act: 'world', seconds: 3.5, query: M3, hud: false, setup: roll(6),
    cam: [[0, 22.5, 22, 1.5], [3.5, 27.5, 22, 1.56]],
    sfx: [[0, 'boom'], [1.2, 'riser']], captions: [tag('Covert AI Projects', 'AI 2040: Plan A')],
  },
  // ----------------------------------------------------------------- a gag
  {
    // Staged: he is stood in front of the Stumbler on the corner, and its mind is made up for it at a known frame.
    name: 'spotted', act: 'spotted', seconds: 5, query: M1,
    setup: `{ const s = RTT.state(); s.player.x = 15.5; s.player.y = 20.5; s.player.hp = 3; }`,
    frame:
      `if (n === 42) RTT.state().enemies[0].detect = 0.985;` +
      `if (n === 47) RTT.cmd({ type: 'move', x: 9.5, y: 26.5, run: true });` +
      says(2.3, 'Damn you, Dario!', '#ffb3b3') +
      `if (n > 47) RTT.state().player.hp = 3;`,
    cam: [[0, 13.6, 20.8, 1.75], [1.5, 13.6, 20.8, 1.8], [5, 11.2, 24, 1.65]],
    // The alarm sounds, and stops, before he speaks: laid over each other, neither could be made out.
    eli: [[2.3, 'Damn you, Dario!']], sfx: [[1.45, 'alarm']],
    captions: [quote(2.3, 4.7, 'Damn you, Dario!')],
  },
  // --------------------------------------------------------------- the title
  {
    name: 'title', act: 'title', seconds: 12.5, page: 'tools/trailer/card.html', wait: 1800,
    vo: [[0.9, 'title'], [8.1, 'now']], eli: [[5.2, 'Gotta lower that p(doom).']], sfx: [[0.6, 'boom']],
  },
];
