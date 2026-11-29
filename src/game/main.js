// The game page: loads art and a level, runs the simulation at a fixed rate,
// turns mouse and keys into orders, and shows the menus.
//
// Query parameters (mostly for checking the game with tools/shot.mjs):
//   level=<id>      start that mission straight away (level=__draft plays the editor's draft)
//                   A level saved in this browser under the same id is used in place of the built-in file.
//   brief=1         with level: show its briefing first
//   script=<name>   play levels/<id>.<name>.js as the player
//   warp=<seconds>  run the simulation that far before the first frame
//   freeze=1        stop the clock after the warp
//   cam=x,y         centre the camera on a world point;  zoom=<n>
//   follow=0        do not keep the player in view (with cam=, follow=1 turns it back on)
//   hud=0  cones=0  hide the HUD; show only the view cones that matter
//   screen=title|pause|won|lost   show that screen
//   state=<url>     with level: load a saved state (as written by tools/play.mjs) into it
//   watch=<session> show a tools/play.mjs session and keep up with it as it is played
//   cards=0         no field-note boxes (they are also off under script, warp, state, watch and selftest)
//   card=enemy:scout | card=weapon:clip   show that box straight away;  notes=open  open the Notes panel;
//   notes=all       treat every machine and weapon as already met;  notes=reset  forget them all
//   film=1          nothing moves until RTT.film.step(dt) is called: for tools/film.mjs, which records frame by frame
//   selftest=1      with level: drive the page with real mouse and key events and report to the console

import { Assets } from '../render/assets.js';
import { Renderer } from '../render/renderer.js';
import { createWorld, step, command, saveState, loadState, bonusResults, canEmp, TICK } from '../sim/world.js';
import { makeDriver } from '../sim/driver.js';
import { ascii } from '../sim/debug.js';
import { SKILLS, ENEMY } from '../defs/units.js';
import { canPlug, isActive } from '../sim/ai.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { store, savedLevels } from './store.js';
import { Notes } from './notes.js';
import { Voice } from './voice.js';
import { ENEMY_NOTES, WEAPON_NOTES, WEAPON_ORDER, MARK } from '../defs/notes.js';
import { dist } from '../sim/util.js';
import { dueNotes } from '../sim/intro.js';
import { hasSkill } from '../defs/units.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const assets = new Assets('');
const renderer = new Renderer(canvas, assets);
const sound = new Sound();
const voice = new Voice(sound);

const game = {
  mode: 'boot', // boot | title | briefing | play | paused | over
  world: null,
  json: null,
  index: { levels: [], upcoming: [] },
  speed: 1,
  acc: 0,
  quick: null, // the quick save for this mission, also written to the browser's database
  stored: null, // a quick save found in the database when the briefing opened
  progress: {},
  mine: [], // levels saved in this browser
  known: { enemies: new Set(), weapons: new Set() }, // what the field notes have covered so far
  introTick: 0,
  script: null,
  follow: params.get('follow') !== '0', // keep him on screen; panning by hand suspends it until the next order
  followPause: false,
  frozen: false,
  filming: new URLSearchParams(location.search).has('film'), // the loop stands still; RTT.film.step drives it
  ui: { mode: null, hover: null, pinned: null, showAll: params.get('cones') !== '0', cursor: null, marker: null, highlight: false, modeOk: true, time: 0 },
};
const mouse = { x: 0, y: 0, down: false, rdown: false, dragged: false, sx: 0, sy: 0, lastClick: 0, lastX: 0, lastY: 0, inside: false };
const keys = new Set();


const notes = new Notes(assets, game.known);
notes.carried = (name) => !!game.world && hasSkill(game.world.state.player, name);
// Boxes pop up by themselves only when a person is playing, not under a script or a tool.
const cardsOn = !['script', 'warp', 'state', 'watch', 'selftest', 'film'].some((k) => params.has(k)) && params.get('cards') !== '0';
const has = hasSkill;

function saveKnown() {
  store.set('notes', { enemies: [...game.known.enemies], weapons: [...game.known.weapons] }).catch(() => {});
}

/** Pause and show field notes; the game carries on when the last is dismissed. */
function showNotes(list) {
  if (!list.length || game.mode !== 'play') return;
  game.mode = 'card';
  game.ui.mode = null;
  const pinned = game.ui.pinned;
  notes.onShow = (note) => {
    // A machine's note stands to one side of the screen, and the view is slid
    // so the machine it is about shows in the space left, its cone picked out.
    const s = game.world.state;
    const cam = renderer.cam;
    const box = notes.el;
    box.style.justifyContent = '';
    box.style.padding = '';
    if (note.kind !== 'enemy') return;
    const e = s.enemies.filter((q) => q.kind === note.id && isActive(q) && onScreen(q)).sort((a, b) => dist(a.x, a.y, s.player.x, s.player.y) - dist(b.x, b.y, s.player.x, s.player.y))[0];
    if (!e) return;
    game.ui.pinned = e.id;
    const width = box.firstElementChild.getBoundingClientRect().width;
    const free = cam.vw - width - 24; // the strip left beside the box
    if (free < 220) return;
    const [sx, sy] = cam.toScreen(e.x, e.y, 0.6);
    const left = sx < cam.vw / 2; // the machine keeps its side of the screen; the box takes the other
    box.style.justifyContent = left ? 'flex-end' : 'flex-start';
    box.style.padding = '0 24px';
    cam.x += (sx - (left ? free / 2 : cam.vw - free / 2)) / cam.zoom;
    cam.y += (sy - cam.vh * 0.46) / cam.zoom;
    cam.clamp();
    game.followPause = true;
  };
  notes.show(list, () => {
    game.ui.pinned = pinned;
    game.followPause = false;
    if (game.mode === 'card') game.mode = 'play';
    for (const n of list) if (n.kind === 'weapon') hud.flash(n.id);
    saveKnown();
  });
}

/** Is this machine on the screen, clear of the panels round the edge? (Wherever the view is: he may be scouting ahead with the camera.) */
function onScreen(e) {
  const cam = renderer.cam;
  const [sx, sy] = cam.toScreen(e.x, e.y, 0.6);
  return sx > 60 && sy > 90 && sx < cam.vw - 60 && sy < cam.vh - 130;
}

/**
 * Anything new? A kind of machine that has just come into view, or a weapon
 * whose moment has come (src/sim/intro.js decides). `reach` is a weapon he is
 * reaching for: it is explained first. Returns whether a box went up.
 */
function checkIntros(reach = null) {
  const list = dueNotes(game.world, game.known, onScreen, reach);
  showNotes(list);
  return list.length > 0;
}

function openNotes() {
  if (game.mode !== 'play') return;
  game.mode = 'card';
  game.ui.mode = null;
  notes.showPanel(() => {
    if (game.mode === 'card') game.mode = 'play';
  });
}

/**
 * Something has happened that Eliezer might remark on (the occasions are in
 * src/defs/voice.js). If he does, the line is spoken and shown over his head.
 */
function remark(occasion, color = '#8ff3ff') {
  const l = voice.bark(occasion);
  if (l) renderer.say('player', l.text, color);
  return !!l;
}

function toggleVoice() {
  voice.on = !voice.on;
  if (!voice.on) voice.stop();
  hud.button('voice', voice.on);
  hud.toast(voice.on ? 'Eliezer speaks his mind' : 'Eliezer keeps it to himself');
  store.set('voice', voice.on).catch(() => {});
}

/** Clicking on him, or his portrait: he answers, as anyone would. */
function selectHim() {
  if (game.mode !== 'play') return;
  sound.play('click');
  remark('select');
}

const hud = new Hud(
  {
    skill: (name) => setMode(game.ui.mode === name ? null : name),
    crouch: () => order({ type: 'crouch' }),
    drop: () => order({ type: 'drop' }),
    act: (name) => {
      sound.unlock();
      if (name === 'save') quickSave();
      else if (name === 'load') quickLoad();
      else if (name === 'pause') togglePause();
      else if (name === 'cones') toggleCones();
      else if (name === 'mute') toggleMute();
      else if (name === 'voice') toggleVoice();
      else if (name === 'hero') {
        if (game.mode !== 'play') return;
        const p = game.world.state.player;
        renderer.cam.lookAt(p.x, p.y);
        game.followPause = false;
        selectHim();
      }
      else if (name === 'notes') openNotes();
      else if (name === 'follow') {
        game.follow = !game.follow;
        game.followPause = false;
        hud.button('follow', game.follow);
        hud.toast(game.follow ? 'camera follows Eliezer' : 'camera stays put');
      }
    },
    go: (what, arg) => {
      sound.unlock();
      sound.play('click');
      if (what === 'brief') openBriefing(arg);
      else if (what === 'start') startMission();
      else if (what === 'continue') {
        startMission(true);
        renderer.settle();
        hud.toast('continuing from the quick save');
      }
      else if (what === 'menu') openTitle();
      else if (what === 'resume') togglePause();
      else if (what === 'restart') restart();
      else if (what === 'load') quickLoad();
      else if (what === 'next') nextMission();
      else if (what === 'resetnotes') {
        game.known.enemies.clear();
        game.known.weapons.clear();
        saveKnown();
        hud.toast('field notes forgotten: they will be shown again');
      }
    },
  },
  assets,
);

// ----------------------------------------------------------------- flow

async function fetchLevel(id) {
  if (id === '__draft') {
    const draft = await store.get('draft');
    if (!draft) throw new Error('there is no draft: press Play in the editor first');
    return draft;
  }
  const mine = await store.get(`level:${id}`);
  if (mine) return mine;
  const res = await fetch(`levels/${id}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`no level "${id}"`);
  return res.json();
}

async function openTitle() {
  game.mode = 'title';
  game.world = null;
  hud.show(false);
  game.mine = await savedLevels().catch(() => []);
  hud.title(game.index, game.progress, game.mine);
}

async function openBriefing(id) {
  game.json = await fetchLevel(id);
  game.stored = (await store.get(`save:${game.json.id}`).catch(() => null)) || null;
  game.mode = 'briefing';
  hud.show(false);
  hud.briefing(game.json, game.stored, game.known);
}

function startMission(resume = false) {
  const json = JSON.parse(JSON.stringify(game.json));
  game.world = createWorld(json);
  game.quick = null;
  if (resume && game.stored) {
    try {
      loadState(game.world, game.stored.state);
      game.quick = game.stored.state;
    } catch {
      game.world = createWorld(json); // a save from an older version of the level: start afresh
    }
  }
  game.script = null;
  game.acc = 0;
  game.speed = 1;
  game.frozen = false;
  game.ui.mode = null;
  game.ui.pinned = null;
  game.ui.hover = null;
  game.ui.marker = null;
  renderer.setWorld(game.world);
  hud.setLevel(json);
  hud.close();
  hud.show(params.get('hud') !== '0');
  game.mode = 'play';
}

function restart() {
  startMission();
  hud.toast('restarted');
}

function nextMission() {
  const ids = game.index.levels.map((l) => l.id);
  const n = ids.indexOf(game.json.id);
  if (n >= 0 && n + 1 < ids.length) openBriefing(ids[n + 1]);
  else openTitle();
}

function togglePause() {
  if (game.mode === 'play') {
    game.mode = 'paused';
    hud.pause(!!game.quick);
  } else if (game.mode === 'paused') {
    game.mode = 'play';
    hud.close();
  }
}

function toggleCones() {
  game.ui.showAll = !game.ui.showAll;
  hud.button('cones', game.ui.showAll);
  hud.toast(game.ui.showAll ? 'all view cones' : 'only cones that matter');
}

function toggleMute() {
  sound.setMuted(!sound.muted);
  hud.button('mute', !sound.muted);
  hud.toast(sound.muted ? 'sound off' : 'sound on');
}

function quickSave() {
  if (game.mode !== 'play' || game.world.state.status !== 'playing') return;
  game.quick = saveState(game.world);
  store.set(`save:${game.json.id}`, { state: game.quick, t: game.world.state.t, when: Date.now() }).catch(() => {});
  hud.toast('saved');
  sound.play('click');
}

function quickLoad() {
  if (!game.quick && game.stored) game.quick = game.stored.state;
  if (!game.quick || !game.world) return;
  loadState(game.world, game.quick);
  renderer.settle();
  game.ui.mode = null;
  game.ui.pinned = null;
  game.acc = 0;
  hud.close();
  hud.last = {};
  game.mode = 'play';
  hud.toast('loaded');
}

function endMission() {
  const w = game.world;
  const won = w.state.status === 'won';
  remark(won ? 'won' : 'lost', won ? '#8ff3ff' : '#ffb3b3');
  game.mode = 'over';
  game.ui.mode = null;
  sound.play(won ? 'won' : 'lost');
  const bonus = won ? bonusResults(w) : [];
  if (won && params.get('level') !== '__draft') {
    const prev = game.progress[game.json.id] || {};
    game.progress[game.json.id] = { done: true, bonus: Math.max(prev.bonus || 0, bonus.filter((b) => b.ok).length), time: Math.min(prev.time || 1e9, Math.round(w.state.t)) };
    store.set('progress', game.progress).catch(() => {});
    store.del(`save:${game.json.id}`).catch(() => {});
  }
  const ids = game.index.levels.map((l) => l.id);
  const hasNext = ids.indexOf(game.json.id) >= 0 && ids.indexOf(game.json.id) + 1 < ids.length;
  setTimeout(() => {
    if (game.mode === 'over') hud.result(won, game.json, w.state.stats, w.state.t, bonus, !!game.quick, hasNext);
  }, params.has('screen') ? 0 : won ? 900 : 1300);
}

// --------------------------------------------------------------- orders

function order(c) {
  if (game.mode !== 'play' || !game.world) return false;
  const ok = command(game.world, c);
  if (ok) {
    sound.play('order');
    game.followPause = false;
    // He acknowledges an order, when he has been quiet long enough for it not to grate.
    const occasion = c.type === 'move' ? (c.run ? 'run' : 'move') : ['plug', 'clip', 'pad', 'emp', 'carry', 'stash', 'use'].includes(c.type) ? c.type : null;
    if (occasion) remark(occasion);
  }
  return ok;
}

function setMode(name) {
  if (game.mode !== 'play') return;
  const p = game.world.state.player;
  if (name && !has(p, name)) return;
  // The first time he reaches for a weapon, say what it does before it is used.
  if (name && cardsOn && !game.known.weapons.has(name) && checkIntros(name)) return;
  if (name && p.carrying) {
    hud.toast('hands full: X drops the body');
    return;
  }
  if (name === 'emp' && p.ammo.emp <= 0) {
    hud.toast('no EMP rounds left');
    return;
  }
  if (name === 'pad' && p.padOut) {
    hud.toast('the datapad is already out: click it to take it back');
    return;
  }
  if (name === 'clip' && p.cd.clip > 0) hud.toast('finding another paperclip…');
  game.ui.mode = name;
  sound.play('click');
}

function leftClick(double) {
  const w = game.world;
  const s = w.state;
  const p = s.player;
  const c = renderer.cam.toWorld(mouse.x, mouse.y);
  const hover = game.ui.hover;
  const mode = game.ui.mode;
  if (mode) {
    if (mode === 'plug' || mode === 'emp') {
      if (hover && hover.type === 'enemy') {
        if (order({ type: mode, id: hover.obj.id })) game.ui.mode = null;
      } else hud.toast('click a machine');
      return;
    }
    if (order({ type: mode, x: c.x, y: c.y })) game.ui.mode = null;
    return;
  }
  if (hover) {
    if (hover.type === 'body' && !p.carrying) return void order({ type: 'carry', id: hover.obj.id });
    if (hover.type === 'item') return void order({ type: 'pickup', id: hover.obj.id });
    if (hover.type === 'device') {
      const d = hover.obj;
      if (d.type === 'container') {
        if (p.carrying) return void order({ type: 'stash', id: d.id });
      } else if (!p.carrying && !(d.type === 'door' && d.open && !double)) {
        if (order({ type: 'use', id: d.id })) return;
      }
    }
  }
  // A click on the man himself is a word with him, not an order to walk to where he stands.
  const [hx, hy] = renderer.cam.toScreen(p.x, p.y, p.crouch ? 0.35 : 0.6);
  const z = renderer.cam.zoom;
  if (!double && Math.abs(mouse.x - hx) < 13 * z && Math.abs(mouse.y - hy) < (p.crouch ? 16 : 26) * z) return void selectHim();
  if (order({ type: 'move', x: c.x, y: c.y, run: double })) game.ui.marker = { x: c.x, y: c.y, t: game.ui.time, run: double };
  else if (!p.action) {
    hud.toast('no way to get there');
    remark('refuse');
  }
}

function handleEvent(ev) {
  renderer.onEvent(ev);
  switch (ev.type) {
    case 'say':
      hud.say(ev.text, ev.who);
      if (!ev.who || ev.who === 'eliezer') voice.speak(ev.text);
      break;
    case 'sfx':
      sound.play(ev.name);
      if (ev.name === 'powerdown') remark('off');
      break;
    case 'noise':
      if (ev.kind === 'clip') sound.play('clip');
      else if (ev.kind === 'clank') sound.play('clank');
      else if (ev.kind === 'emp') sound.play('emp');
      else sound.play('step');
      break;
    case 'bark':
      if (ev.kind === 'curious') sound.play('curious');
      break;
    case 'spotted':
      sound.play('spotted');
      remark('spotted', '#ffb3b3');
      break;
    case 'alarm':
      sound.play('alarm');
      break;
    case 'shot':
      if (!ev.emp) {
        sound.play('shot');
        sound.play('hurt');
        remark('hurt', '#ffb3b3');
      }
      break;
    case 'objective':
      sound.play('objective');
      break;
    default:
      break;
  }
}

function tick() {
  const w = game.world;
  if (game.script) {
    try {
      if (game.script.next().done) game.script = null;
    } catch (err) {
      console.warn('script stopped: ' + err.message);
      game.script = null;
    }
  }
  const alarm = w.state.alarmT > 0;
  step(w);
  for (const ev of w.events) handleEvent(ev);
  w.events.length = 0;
  if (alarm && w.state.alarmT <= 0 && w.state.status === 'playing') remark('clear');
  if (w.state.status !== 'playing') endMission();
}

// ---------------------------------------------------------------- input

canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener('mousemove', (ev) => {
  const dx = ev.clientX - mouse.x;
  const dy = ev.clientY - mouse.y;
  mouse.x = ev.clientX;
  mouse.y = ev.clientY;
  mouse.inside = true;
  if (mouse.rdown) {
    if (Math.hypot(ev.clientX - mouse.sx, ev.clientY - mouse.sy) > 5) mouse.dragged = true;
    if (mouse.dragged) {
      renderer.cam.x -= dx / renderer.cam.zoom;
      renderer.cam.y -= dy / renderer.cam.zoom;
      renderer.cam.clamp();
      game.followPause = true;
    }
  }
});
canvas.addEventListener('mouseleave', () => (mouse.inside = false));
canvas.addEventListener('mousedown', (ev) => {
  sound.unlock();
  mouse.x = ev.clientX;
  mouse.y = ev.clientY;
  if (ev.button === 0) {
    if (game.mode !== 'play') return;
    game.ui.hover = renderer.pick(mouse.x, mouse.y);
    const now = performance.now();
    const double = now - mouse.lastClick < 320 && Math.hypot(ev.clientX - mouse.lastX, ev.clientY - mouse.lastY) < 24;
    mouse.lastClick = now;
    mouse.lastX = ev.clientX;
    mouse.lastY = ev.clientY;
    leftClick(double);
  } else {
    mouse.rdown = true;
    mouse.dragged = false;
    mouse.sx = ev.clientX;
    mouse.sy = ev.clientY;
    ev.preventDefault();
  }
});
window.addEventListener('mouseup', (ev) => {
  if (ev.button === 0 || !mouse.rdown) return;
  mouse.rdown = false;
  if (mouse.dragged || game.mode !== 'play') return;
  game.ui.hover = renderer.pick(mouse.x, mouse.y);
  if (game.ui.mode) game.ui.mode = null;
  else if (game.ui.hover && game.ui.hover.type === 'enemy') game.ui.pinned = game.ui.pinned === game.ui.hover.obj.id ? null : game.ui.hover.obj.id;
  else game.ui.pinned = null;
});
canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    if (!game.world) return;
    renderer.cam.zoomAt(ev.clientX, ev.clientY, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)));
  },
  { passive: false },
);

window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.altKey) return;
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  sound.unlock();
  if (k === 'F5' || k === 'F8' || k === 'Tab' || k === ' ' || k.startsWith('Arrow')) ev.preventDefault();
  if (ev.repeat) return;
  if (notes.open) {
    // A field note is up: Enter, space or Esc moves on; nothing else gets through.
    notes.key(k);
    return;
  }
  keys.add(k);
  if (k === 'Escape') {
    if (game.ui.mode) game.ui.mode = null;
    else togglePause();
    return;
  }
  if (k === 'p') return togglePause();
  if (k === 'F8') return quickLoad();
  if (k === 'm') return toggleMute();
  if (k === 'b') return toggleVoice();
  if (game.mode !== 'play') return;
  if (k === 'n') return openNotes();
  const skill = { a: 'plug', s: 'clip', d: 'pad', f: 'emp', 1: 'plug', 2: 'clip', 3: 'pad', 4: 'emp' }[k];
  if (skill) return setMode(game.ui.mode === skill ? null : skill);
  if (k === ' ') order({ type: 'crouch' });
  else if (k === 'x') order({ type: 'drop' });
  else if (k === 'F5') quickSave();
  else if (k === 'v') toggleCones();
  else if (k === 'c') {
    const p = game.world.state.player;
    renderer.cam.lookAt(p.x, p.y);
    game.followPause = false;
  } else if (k === 'h') game.ui.highlight = true;
  else if (k === 'Tab') game.speed = 3;
});
window.addEventListener('keyup', (ev) => {
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  keys.delete(k);
  if (k === 'h') game.ui.highlight = false;
  if (k === 'Tab') game.speed = 1;
});
window.addEventListener('blur', () => {
  keys.clear();
  game.speed = 1;
  game.ui.highlight = false;
  mouse.rdown = false;
});
window.addEventListener('resize', () => renderer.resize());

// ----------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // While a film is being made the recorder calls advance() itself, one exact frame at a time.
  if (!game.filming) advance(dt);
  requestAnimationFrame(frame);
}

/** Everything one frame does: let `dt` seconds pass, move the camera, draw. */
function advance(dt) {
  const w = game.world;
  if (w) {
    if (game.mode === 'play' && !game.frozen) {
      game.acc += dt * game.speed;
      let n = 0;
      while (game.acc >= TICK && n < 12 && game.mode === 'play') {
        tick();
        game.acc -= TICK;
        n++;
      }
      if (n === 12) game.acc = 0;
    }
    const cam = renderer.cam;
    if (game.mode === 'play') {
      const pan = (520 * dt) / cam.zoom;
      if (keys.has('ArrowLeft')) cam.x -= pan;
      if (keys.has('ArrowRight')) cam.x += pan;
      if (keys.has('ArrowUp')) cam.y -= pan;
      if (keys.has('ArrowDown')) cam.y += pan;
      if (keys.has('ArrowLeft') || keys.has('ArrowRight') || keys.has('ArrowUp') || keys.has('ArrowDown')) game.followPause = true;
    }
    if (game.follow && !game.followPause && !mouse.rdown && game.mode === 'play') {
      // Only when he nears the edge of the view, so the camera is still most of the time.
      const p = w.state.player;
      const [sx, sy] = cam.toScreen(p.x, p.y);
      const mx = cam.vw * 0.26;
      const mt = cam.vh * 0.24;
      const mb = cam.vh * 0.36;
      const dx = sx < mx ? sx - mx : sx > cam.vw - mx ? sx - (cam.vw - mx) : 0;
      const dy = sy < mt ? sy - mt : sy > cam.vh - mb ? sy - (cam.vh - mb) : 0;
      const k = Math.min(1, dt * 4);
      cam.x += (dx / cam.zoom) * k;
      cam.y += (dy / cam.zoom) * k;
    }
    cam.clamp();
    if (cardsOn && game.mode === 'play' && !game.frozen && ++game.introTick % 8 === 0) checkIntros();
    game.ui.time = w.state.t;
    game.ui.cursor = mouse.inside ? cam.toWorld(mouse.x, mouse.y) : null;
    game.ui.hover = mouse.inside && game.mode === 'play' && !mouse.dragged ? renderer.pick(mouse.x, mouse.y) : null;
    const m = game.ui.mode;
    const h = game.ui.hover;
    game.ui.modeOk = !m || m === 'clip' || m === 'pad' || (!!h && h.type === 'enemy' && isActive(h.obj) && (m === 'emp' ? canEmp(w, h.obj) : canPlug(h.obj, w.state.player)));
    canvas.style.cursor = m ? 'crosshair' : h ? 'pointer' : 'default';
    renderer.draw(game.ui, dt);
    hud.update(game);
    // A machine that is pinned or under the cursor gets its short note beside the portrait.
    const seen = game.mode === 'play' ? (h && h.type === 'enemy' ? h.obj : w.state.enemies.find((e) => e.id === game.ui.pinned)) : null;
    hud.inspect(seen && game.known.enemies.has(seen.kind) ? seen.kind : null, WEAPON_ORDER.filter((k) => notes.carried(k)));
  }
}

// ----------------------------------------------------------------- boot

async function boot() {
  renderer.resize();
  await assets.load((k) => (document.getElementById('load-bar').style.width = Math.round(k * 100) + '%'));
  try {
    game.index = await (await fetch('levels/index.json', { cache: 'no-cache' })).json();
  } catch {
    /* no index: an empty menu */
  }
  voice.load();
  voice.on = (await store.get('voice').catch(() => null)) !== false;
  game.progress = (await store.get('progress').catch(() => null)) || {};
  const told = params.get('notes') === 'reset' ? null : await store.get('notes').catch(() => null);
  for (const k of (told && told.enemies) || []) game.known.enemies.add(k);
  for (const k of (told && told.weapons) || []) game.known.weapons.add(k);
  if (params.get('notes') === 'reset') saveKnown();
  if (params.get('notes') === 'all' || params.get('notes') === 'open') {
    for (const k of Object.keys(ENEMY_NOTES)) game.known.enemies.add(k);
    for (const k of Object.keys(WEAPON_NOTES)) game.known.weapons.add(k);
  }
  // Progress used to live in localStorage: carry it over once.
  try {
    const old = JSON.parse(localStorage.getItem('rtt.progress') || 'null');
    if (old && !Object.keys(game.progress).length) {
      game.progress = old;
      await store.set('progress', old);
    }
    localStorage.removeItem('rtt.progress');
    localStorage.removeItem('rtt.draft');
  } catch {
    /* nothing to carry over */
  }
  document.getElementById('loading').remove();
  hud.button('cones', game.ui.showAll);
  hud.button('mute', true);
  hud.button('voice', voice.on);
  hud.button('follow', game.follow);

  if (params.has('watch')) return watchSession(params.get('watch') || 'main');

  const id = params.get('level');
  if (id) {
    game.json = await fetchLevel(id);
    if (params.get('brief') === '1') {
      game.mode = 'briefing';
      hud.briefing(game.json, null, game.known);
    } else {
      startMission();
      const w = game.world;
      const name = params.get('script');
      if (name) {
        const mod = await import(`../../levels/${id}.${name}.js`);
        game.script = mod.default(makeDriver(w));
      }
      if (params.has('state')) {
        const saved = await (await fetch(params.get('state'), { cache: 'no-cache' })).json();
        loadState(w, saved.state || JSON.stringify(saved));
        renderer.settle();
      }
      const warp = Number(params.get('warp') || 0);
      for (let n = 0; n < warp / TICK && game.mode === 'play'; n++) tick();
      if (warp) {
        // Lines spoken during the skipped time are stale by now.
        document.getElementById('subtitles').innerHTML = '';
        renderer.texts.length = 0;
      }
      if (params.get('freeze') === '1') game.frozen = true;
      if (params.has('zoom')) renderer.cam.zoom = Number(params.get('zoom'));
      if (params.has('cam')) {
        const [x, y] = params.get('cam').split(',').map(Number);
        renderer.cam.lookAt(x, y);
        game.follow = params.get('follow') === '1';
      } else renderer.cam.lookAt(w.state.player.x, w.state.player.y);
      renderer.buildBudget = 64;
      if (params.has('selftest')) selftest();
      if (params.has('card')) {
        const [kind, id] = params.get('card').split(':');
        (kind === 'enemy' ? game.known.enemies : game.known.weapons).add(id);
        showNotes([{ kind, id }]);
      } else if (params.get('notes') === 'open') openNotes();
      const scr = params.get('screen');
      if (scr === 'pause') togglePause();
      else if (scr === 'won' || scr === 'lost') {
        w.state.status = scr;
        endMission();
      }
    }
  } else await openTitle();
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
    renderer.buildBudget = params.has('level') ? 64 : 2;
  });
}

/** Show a session being played with tools/play.mjs, and follow it as it changes. */
async function watchSession(name) {
  const url = `.play/${name}.json`;
  let stamp = -1;
  let level = null;
  const poll = async () => {
    try {
      const ses = await (await fetch(url, { cache: 'no-cache' })).json();
      if (ses.stamp === stamp && ses.level === level) return;
      if (ses.level !== level) {
        game.json = await fetchLevel(ses.level);
        startMission();
        level = ses.level;
      }
      stamp = ses.stamp;
      loadState(game.world, ses.state);
      renderer.settle();
      hud.last = {};
      game.frozen = true;
      game.follow = true;
      game.followPause = false;
      game.mode = 'play';
      hud.close();
      hud.toast(`watching "${name}" · t=${game.world.state.t.toFixed(0)}s`);
    } catch {
      /* no session yet, or it is being written: try again */
    }
  };
  await poll();
  setInterval(poll, 500);
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
}

/** A scripted session through real mouse and key events; reports to the console. */
function selftest() {
  const fails = [];
  const expect = (ok, what) => {
    if (!ok) fails.push(what);
  };
  const w = game.world;
  const s = w.state;
  const r = canvas.getBoundingClientRect();
  const at = (x, y) => {
    const [sx, sy] = renderer.cam.toScreen(x, y);
    return { clientX: r.left + sx, clientY: r.top + sy, bubbles: true };
  };
  const mouseEv = (target, type, x, y, button = 0) => target.dispatchEvent(new MouseEvent(type, { ...at(x, y), button }));
  const key = (k, type = 'keydown') => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));
  const tap = (k) => {
    key(k);
    key(k, 'keyup');
  };
  const run = (secs) => {
    for (let n = 0; n < secs / TICK && game.mode === 'play'; n++) tick();
  };
  const p = () => w.state.player;
  const tx = p().x + 1;
  const ty = p().y - 2;

  mouseEv(canvas, 'mousemove', tx, ty);
  mouseEv(canvas, 'mousedown', tx, ty);
  expect(!!p().path && !p().run, 'a click sets him walking');
  run(2.5);
  expect(Math.hypot(p().x - tx, p().y - ty) < 0.4, 'and he arrives where the click was');

  tap(' ');
  expect(p().crouch, 'space crouches');
  tap(' ');
  expect(!p().crouch, 'space again stands up');

  tap('s');
  expect(game.ui.mode === 'clip', 'S arms the paperclip');
  mouseEv(canvas, 'mousedown', tx + 3, ty);
  expect(game.ui.mode === null && (!!p().intent || !!p().action), 'a click with it armed throws it');
  run(1.5);
  expect(s.items.some((it) => it.type === 'clip'), 'the paperclip lands');

  // Arm a weapon and call it off; a weapon this mission does not give him cannot be armed at all.
  for (const [k, name] of [['a', 'plug'], ['d', 'pad'], ['f', 'emp']]) {
    tap(k);
    if (has(p(), name)) {
      expect(game.ui.mode === name, `${k.toUpperCase()} arms the ${name}`);
      mouseEv(canvas, 'mousedown', tx, ty, 2);
      mouseEv(window, 'mouseup', tx, ty, 2);
      expect(game.ui.mode === null, 'a right-click cancels it');
    } else {
      expect(game.ui.mode === null, `${k.toUpperCase()} does nothing: he does not carry the ${name}`);
      hud.update(game);
      expect(hud.btn[name].classList.contains('locked'), `the ${name} has no button`);
    }
  }

  // A click on the man himself: he answers, and does not set off anywhere.
  command(w, { type: 'stop' });
  run(0.2);
  voice.on = true;
  voice.stop();
  mouseEv(canvas, 'mousemove', p().x, p().y);
  mouseEv(canvas, 'mousedown', p().x, p().y);
  expect(!p().path && !!voice.cur, 'a click on Eliezer gets a word out of him, not a walk');
  mouseEv(window, 'mouseup', p().x, p().y);
  voice.stop();
  tap('b');
  expect(!voice.on && voice.bark('select') === null, 'B silences him');
  tap('b');
  expect(voice.on, 'B again lets him speak');

  // Field notes: the panel on N, and a box that holds the game until it is dismissed.
  tap('n');
  expect(game.mode === 'card' && notes.open, 'N opens the field notes');
  tap('Escape');
  expect(game.mode === 'play' && !notes.open, 'Esc closes them');
  showNotes([{ kind: 'enemy', id: 'scout' }, { kind: 'weapon', id: 'plug' }]);
  const t0 = s.t;
  run(0.5);
  expect(game.mode === 'card' && s.t === t0, 'a field note stops the clock');
  expect(document.querySelector('#note h3').textContent.includes('Stumbler'), 'the first note is up');
  tap('Enter');
  expect(game.mode === 'card' && document.querySelector('#note h3').textContent.includes('Pull the Plug'), 'Enter goes on to the next');
  tap('Enter');
  expect(game.mode === 'play' && !notes.open, 'and the last one hands the game back');

  tap('F5');
  expect(!!game.quick, 'F5 saves');
  const sx = p().x;
  mouseEv(canvas, 'mousedown', tx - 1, ty + 2);
  run(1.5);
  expect(Math.abs(p().x - sx) > 0.3, 'he walks on after the save');
  tap('F8');
  expect(Math.abs(p().x - sx) < 1e-9, 'F8 puts him back where he was saved');

  const z0 = renderer.cam.zoom;
  canvas.dispatchEvent(new WheelEvent('wheel', { ...at(tx, ty), deltaY: -200, cancelable: true }));
  expect(renderer.cam.zoom > z0, 'the wheel zooms in');

  const cx = renderer.cam.x;
  const a = at(tx, ty);
  canvas.dispatchEvent(new MouseEvent('mousedown', { ...a, button: 2 }));
  canvas.dispatchEvent(new MouseEvent('mousemove', { ...a, clientX: a.clientX + 60 }));
  window.dispatchEvent(new MouseEvent('mouseup', { ...a, clientX: a.clientX + 60, button: 2 }));
  expect(renderer.cam.x < cx, 'a right-drag moves the camera');

  tap('p');
  expect(game.mode === 'paused' && hud.isOpen, 'P pauses');
  tap('p');
  expect(game.mode === 'play' && !hud.isOpen, 'P again resumes');

  // Let a few frames draw, then report with how long a frame takes.
  setTimeout(() => {
    console.log(`${fails.length ? 'selftest FAILED: ' + fails.join('; ') : 'selftest ok: walk, crouch, paperclip, weapons carried, voice, field notes, save, load, zoom, pan, pause'} · frame ${renderer.frameMs.toFixed(2)} ms`);
  }, 600);
}

// For driving the game from the browser console or an automation tool.
window.RTT = {
  game,
  renderer,
  sound,
  voice,
  store,
  notes,
  // Recording: with ?film=1 the game stands still, and each call here is one frame of exactly `dt` seconds.
  film: { step: (dt) => advance(dt) },
  remark,
  showNotes,
  cmd: (c) => order(c),
  ascii: (opts) => ascii(game.world, opts),
  state: () => game.world && game.world.state,
  SKILLS,
  ENEMY,
};

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:10px;bottom:10px;color:#ff6b6b;z-index:99">${String(err.stack || err)}</pre>`);
});
