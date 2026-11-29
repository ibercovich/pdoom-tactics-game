#!/usr/bin/env node
// Record video from the game, frame by frame. Nothing is screen-grabbed in
// real time: the page is told to advance exactly one frame, a picture of it is
// taken, and so on, so a clip is the same every time and never drops a frame.
//
//   node tools/film.mjs <shots.mjs> [--only=name,name] [--out=dir] [--fps=30] [--size=1920x1080] [--port=5180] [--still]
//
// The shots file exports a list of shots (see tools/trailer/shots.mjs):
//   { name, seconds, page?, query?,       which page, with which query string (film=1 is added to the game's)
//     wait?,                              milliseconds to let the page load (default 2500)
//     setup?,                             JavaScript run once in the page before the first frame
//     frame?,                             JavaScript run before every frame; `t` is seconds into the shot, `n` the frame
//     cam?: [[t, x, y, zoom], ...],       camera keyframes in tiles, eased between (the game's pages only)
//     captions?: [{ t0, t1, text, cls? }] words over the picture
//     hud?: false, talk?: true,           hide the game's panels; keep the box his story lines appear in
//     fadeIn?, fadeOut? }                 seconds of fade from and to black
// A page that is not the game drives itself: it must define window.__film = { step(t) }.
// Each shot becomes <out>/<name>.mp4. --still writes only the middle frame, as <name>.png, for a quick look.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [file] = args.filter((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: node tools/film.mjs <shots.mjs> [--only=a,b] [--out=dir] [--fps=30] [--size=1920x1080] [--still]');
  process.exit(2);
}
const fps = Number(flags.fps ?? 30);
const [width, height] = String(flags.size ?? '1920x1080').split('x').map(Number);
const outDir = resolve(String(flags.out ?? 'trailer/build/shots'));
const port = flags.port ?? 5180;
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(outDir, { recursive: true });

const all = (await import(pathToFileURL(resolve(file)).href)).default;
const only = typeof flags.only === 'string' ? flags.only.split(',') : null;
const shots = all.filter((s) => !only || only.includes(s.name));

// What the tool adds to a page: the caption layer, and for the game the camera and the frame step.
const HARNESS = `
(() => {
  const css = document.createElement('style');
  css.textContent = \`
    #film-cap { position: fixed; inset: 0; z-index: 50; pointer-events: none; display: flex; align-items: flex-end; justify-content: center; padding: 0 8vw 9.5vh; }
    #film-cap div { position: absolute; left: 8vw; right: 8vw; bottom: 9.5vh; text-align: center; font: 700 3.5vh/1.35 Menlo, Consolas, monospace; letter-spacing: 0.3em; text-transform: uppercase; color: #f1f8ff;
      text-shadow: 0 0 2.4vh rgba(0, 0, 0, 0.95), 0 0.2vh 0.5vh rgba(0, 0, 0, 0.9), 0 0 4.5vh rgba(0, 0, 0, 0.9); }
    #film-cap div.big { bottom: auto; top: 50%; transform: translateY(-50%); font-size: 6.2vh; letter-spacing: 0.34em; }
    #film-cap div.say { font-weight: 400; font-style: italic; letter-spacing: 0.06em; text-transform: none; color: #9ff0ff; font-size: 3.2vh; }
    #film-cap div.low { bottom: 15vh; }
    #film-cap div.word { font-size: 6.4vh; letter-spacing: 0.42em; }
    #film-cap div.tag { bottom: auto; top: 7.5vh; left: 5vw; right: auto; text-align: left; font-size: 3.6vh; letter-spacing: 0.2em; }
    #film-cap div.tag i { display: block; margin-top: 1vh; font-style: normal; font-weight: 400; font-size: 2.1vh; letter-spacing: 0.36em; color: #ff3bd0; }
    #film-cap div b { color: #ffb020; font-weight: 700; }
    #film-fade { position: fixed; inset: 0; z-index: 60; background: #000; opacity: 0; pointer-events: none; }
    #film-vig { position: fixed; inset: 0; z-index: 40; pointer-events: none; display: none; background: radial-gradient(ellipse at 50% 50%, rgba(0, 0, 0, 0) 52%, rgba(0, 0, 0, 0.62) 100%); }
    body.film-vig #film-vig { display: block; }
    body.film-nohud #hud, body.film-nohud #inspect { display: none !important; }
    body.film-quiet #subtitles, body.film-quiet #toast, body.film-quiet #keys { display: none !important; }
    body.film-talk #subtitles { display: block !important; }
  \`;
  document.head.appendChild(css);
  const cap = document.createElement('div');
  cap.id = 'film-cap';
  const fade = document.createElement('div');
  fade.id = 'film-fade';
  const vig = document.createElement('div');
  vig.id = 'film-vig';
  document.body.append(vig, cap, fade);
  const ease = (k) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
  const F = (window.__filmkit = { shot: null, els: [] });
  F.begin = (shot) => {
    F.shot = shot;
    cap.innerHTML = '';
    F.els = (shot.captions || []).map((c) => {
      const d = document.createElement('div');
      d.className = c.cls || '';
      d.innerHTML = c.text;
      d.style.opacity = 0;
      cap.appendChild(d);
      return d;
    });
    document.body.classList.toggle('film-nohud', shot.hud === false);
    document.body.classList.add('film-quiet');
    document.body.classList.toggle('film-talk', !!shot.talk);
    document.body.classList.toggle('film-vig', !!shot.cam); // a darkened edge on the game's pictures
  };
  F.dress = (t) => {
    const s = F.shot;
    (s.captions || []).forEach((c, i) => {
      const a = c.fade ?? 0.35;
      F.els[i].style.opacity = Math.min(ease((t - c.t0) / a), ease((c.t1 - t) / a));
    });
    const fi = s.fadeIn || 0;
    const fo = s.fadeOut || 0;
    fade.style.opacity = Math.max(fi ? 1 - ease(t / fi) : 0, fo ? ease((t - (s.seconds - fo)) / fo) : 0);
  };
  F.camera = (t) => {
    const k = F.shot.cam;
    if (!k || !window.RTT) return;
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1][0]) i++;
    const a = k[i];
    const b = k[Math.min(i + 1, k.length - 1)];
    const u = b[0] > a[0] ? ease((t - a[0]) / (b[0] - a[0])) : 0;
    const cam = RTT.renderer.cam;
    cam.zoom = a[3] + (b[3] - a[3]) * u;
    cam.lookAt(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
  };
})();
`;

function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'rtt-film-'));
  const child = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--use-angle=metal', '--hide-scrollbars', '--remote-debugging-port=0', `--window-size=${width},${height}`, '--force-device-scale-factor=1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ready = new Promise((res, rej) => {
    let buf = '';
    child.stderr.on('data', (chunk) => {
      buf += chunk;
      const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) res(Number(m[1]));
    });
    setTimeout(() => rej(new Error('Chrome did not start')), 20000);
  });
  const close = () => {
    child.kill('SIGKILL');
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 300);
  };
  return { ready, close };
}

async function connect(debugPort) {
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('could not connect to Chrome'));
  });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    } else if (msg.method === 'Runtime.exceptionThrown') console.log('  PAGE ERROR:', msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const n = ++id;
      waiting.set(n, res);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, replMode: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  return { send, run, close: () => ws.close() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function film(shot, page) {
  const game = !shot.page;
  const query = game ? `${shot.query}${shot.query.includes('film=') ? '' : '&film=1'}` : shot.query || '';
  const url = `http://localhost:${port}/${shot.page || 'index.html'}${query ? `?${query}` : ''}`;
  await page.send('Page.navigate', { url });
  await sleep(shot.wait ?? 2500);
  await page.run(HARNESS);
  await page.run(`__filmkit.begin(${JSON.stringify({ captions: shot.captions, cam: shot.cam, hud: shot.hud, talk: shot.talk, seconds: shot.seconds, fadeIn: shot.fadeIn, fadeOut: shot.fadeOut })})`);
  if (game) await page.run('RTT.game.follow = false; RTT.voice.on = false; 1');
  if (shot.setup) await page.run(shot.setup);
  // One frame: the shot's own code, a step of the game (or the page's own step), then the camera and captions.
  await page.run(
    `window.__frame = (t, n) => { ${shot.frame || ''}; __filmkit.camera(t); ${game ? `RTT.film.step(${1 / fps});` : 'window.__film && window.__film.step(t);'} __filmkit.dress(t); }; 1`,
  );
  const frames = Math.round(shot.seconds * fps);
  const grab = async () => Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 })).result.data, 'base64');
  if (flags.still) {
    const mid = Math.floor(frames * (typeof flags.still === 'string' ? Number(flags.still) : 0.5));
    for (let n = 0; n <= mid; n++) await page.run(`__frame(${n / fps}, ${n})`);
    writeFileSync(join(outDir, `${shot.name}.jpg`), await grab());
    return `${shot.name}.jpg (frame ${mid} of ${frames})`;
  }
  const dest = join(outDir, `${shot.name}.mp4`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String(fps), dest], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res) => ff.on('close', res));
  for (let n = 0; n < frames; n++) {
    await page.run(`__frame(${n / fps}, ${n})`);
    const jpg = await grab();
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  return `${shot.name}.mp4 (${frames} frames)`;
}

const browser = launch();
try {
  const page = await connect(await browser.ready);
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const shot of shots) {
    const t0 = Date.now();
    try {
      console.log(`  ${await film(shot, page)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    } catch (err) {
      console.log(`  ${shot.name} FAILED: ${err.message.split('\n')[0]}`);
    }
  }
  page.close();
} finally {
  browser.close();
}
setTimeout(() => process.exit(0), 600);
