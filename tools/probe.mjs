#!/usr/bin/env node
// Open a page in headless Chrome running in real time (tools/shot.mjs uses
// virtual time, which is no good for measuring speed), wait, evaluate
// JavaScript in it and print the results. Also prints console errors.
//
//   node tools/probe.mjs "level=stumbling-agents&script=walk" \
//        --eval="RTT.renderer.frameMs" [--eval=...] [--wait=4000] [--shot=out.png]
//        [--page=index.html] [--size=1440x900] [--scale=2] [--port=5180]
//
// --eval=sleep:1500 waits that many milliseconds before the next expression.
//
// Expressions may use await. This is also the way to play the game by remote
// control: --eval="RTT.cmd({type:'move',x:10,y:20})" and so on.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const evals = args.filter((a) => a.startsWith('--eval=')).map((a) => a.slice(7));
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--') && !a.startsWith('--eval=')).map((a) => a.slice(2).split('=')));
const [query = ''] = args.filter((a) => !a.startsWith('--'));
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [width, height] = (flags.size ?? '1440x900').split('x');
const url = `http://localhost:${flags.port ?? 5180}/${flags.page ?? 'index.html'}${query ? `?${query}` : ''}`;
const profile = mkdtempSync(join(tmpdir(), 'rtt-probe-'));

const child = spawn(
  chrome,
  ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0',
    `--window-size=${width},${height}`, `--force-device-scale-factor=${flags.scale ?? 1}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
const finish = (code) => {
  child.kill('SIGKILL');
  setTimeout(() => {
    rmSync(profile, { recursive: true, force: true });
    process.exit(code);
  }, 200);
};
const timeout = setTimeout(() => {
  console.error('probe timed out');
  finish(1);
}, 90_000);

let buf = '';
let started = false;
child.stderr.on('data', async (chunk) => {
  buf += chunk;
  const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
  if (!m || started) return;
  started = true;
  try {
    await session(Number(m[1]));
    clearTimeout(timeout);
    finish(0);
  } catch (err) {
    console.error(String(err && err.message ? err.message : err));
    finish(1);
  }
});

async function session(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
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
    } else if (msg.method === 'Runtime.exceptionThrown') {
      console.log('PAGE ERROR:', msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'log'].includes(msg.params.type)) {
      const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      if (!text.includes('AudioContext')) console.log(`console.${msg.params.type}:`, text);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const n = ++id;
      waiting.set(n, res);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });
  await new Promise((res) => setTimeout(res, Number(flags.wait ?? 4000)));
  for (const expression of evals) {
    // --eval=sleep:1500 just waits, for pages that need time between steps.
    if (expression.startsWith('sleep:')) {
      await new Promise((res) => setTimeout(res, Number(expression.slice(6))));
      continue;
    }
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, replMode: true });
    const out = r.result?.exceptionDetails ? `THREW ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}` : r.result?.result?.value;
    console.log(`${expression}\n  => ${typeof out === 'string' ? out : JSON.stringify(out)}`);
  }
  if (flags.shot) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(resolve(flags.shot), Buffer.from(r.result.data, 'base64'));
    console.log(`saved ${resolve(flags.shot)}`);
  }
  ws.close();
}
