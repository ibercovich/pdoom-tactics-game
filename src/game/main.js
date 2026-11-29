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
//   selftest=1      with level: drive the page with real mouse and key events and report to the console

import { Assets } from '../render/assets.js';
import { Renderer } from '../render/renderer.js';
import { createWorld, step, command, saveState, loadState, bonusResults, TICK } from '../sim/world.js';
import { makeDriver } from '../sim/driver.js';
import { ascii } from '../sim/debug.js';
import { SKILLS, ENEMY } from '../defs/units.js';
import { canPlug, isActive } from '../sim/ai.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { store, savedLevels } from './store.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const assets = new Assets('');
const renderer = new Renderer(canvas, assets);
const sound = new Sound();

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
  script: null,
  follow: params.get('follow') !== '0', // keep him on screen; panning by hand suspends it until the next order
  followPause: false,
  frozen: false,
  ui: { mode: null, hover: null, pinned: null, showAll: params.get('cones') !== '0', cursor: null, marker: null, highlight: false, modeOk: true, time: 0 },
};
const mouse = { x: 0, y: 0, down: false, rdown: false, dragged: false, sx: 0, sy: 0, lastClick: 0, lastX: 0, lastY: 0, inside: false };
const keys = new Set();


const QUIPS = {
  off: ['Shut it down.', 'Off.', 'Not aligned. Not running.', 'One fewer.', 'It would have done the same to us, only slower.'],
  spotted: ['I updated too slowly.', 'That was a mistake.', 'Predictable. I should have predicted it.'],
};
const pickQuip = (list) => list[Math.floor(Math.random() * list.length)];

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
  hud.briefing(game.json, game.stored);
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
  }
  return ok;
}

function setMode(name) {
  if (game.mode !== 'play') return;
  const p = game.world.state.player;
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
  if (order({ type: 'move', x: c.x, y: c.y, run: double })) game.ui.marker = { x: c.x, y: c.y, t: game.ui.time, run: double };
  else if (!p.action) hud.toast('no way to get there');
}

function handleEvent(ev) {
  renderer.onEvent(ev);
  switch (ev.type) {
    case 'say':
      hud.say(ev.text, ev.who);
      break;
    case 'sfx':
      sound.play(ev.name);
      if (ev.name === 'powerdown' && Math.random() < 0.4) renderer.say('player', pickQuip(QUIPS.off), '#8ff3ff');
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
      if (Math.random() < 0.6) renderer.say('player', pickQuip(QUIPS.spotted), '#ffb3b3');
      break;
    case 'alarm':
      sound.play('alarm');
      break;
    case 'shot':
      if (!ev.emp) {
        sound.play('shot');
        sound.play('hurt');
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
  step(w);
  for (const ev of w.events) handleEvent(ev);
  w.events.length = 0;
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
  keys.add(k);
  if (k === 'Escape') {
    if (game.ui.mode) game.ui.mode = null;
    else togglePause();
    return;
  }
  if (k === 'p') return togglePause();
  if (k === 'F8') return quickLoad();
  if (k === 'm') return toggleMute();
  if (game.mode !== 'play') return;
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
    game.ui.time = w.state.t;
    game.ui.cursor = mouse.inside ? cam.toWorld(mouse.x, mouse.y) : null;
    game.ui.hover = mouse.inside && game.mode === 'play' && !mouse.dragged ? renderer.pick(mouse.x, mouse.y) : null;
    const m = game.ui.mode;
    const h = game.ui.hover;
    game.ui.modeOk = !m || m === 'clip' || m === 'pad' || (!!h && h.type === 'enemy' && isActive(h.obj) && (m === 'emp' || canPlug(h.obj, w.state.player)));
    canvas.style.cursor = m ? 'crosshair' : h ? 'pointer' : 'default';
    renderer.draw(game.ui, dt);
    hud.update(game);
  }
  requestAnimationFrame(frame);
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
  game.progress = (await store.get('progress').catch(() => null)) || {};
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
  hud.button('follow', game.follow);

  if (params.has('watch')) return watchSession(params.get('watch') || 'main');

  const id = params.get('level');
  if (id) {
    game.json = await fetchLevel(id);
    if (params.get('brief') === '1') {
      game.mode = 'briefing';
      hud.briefing(game.json);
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

  tap('d');
  expect(game.ui.mode === 'pad', 'D arms the datapad');
  mouseEv(canvas, 'mousedown', tx, ty, 2);
  mouseEv(window, 'mouseup', tx, ty, 2);
  expect(game.ui.mode === null, 'a right-click cancels it');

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
    console.log(`${fails.length ? 'selftest FAILED: ' + fails.join('; ') : 'selftest ok: walk, crouch, paperclip, cancel, save, load, zoom, pan, pause'} · frame ${renderer.frameMs.toFixed(2)} ms`);
  }, 600);
}

// For driving the game from the browser console or an automation tool.
window.RTT = {
  game,
  renderer,
  sound,
  store,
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
