#!/usr/bin/env node
// Screenshot a page from the dev server with headless Chrome, and print what
// the page wrote to the console. This is how visual work is checked without a
// person looking.
//
//   node tools/shot.mjs <out.png> ["level=stumbling-agents&script=walk&warp=30"]
//                       [--page=index.html] [--size=1440x900] [--scale=1] [--budget=4000] [--port=5180]
//
// Start the dev server first (npm run dev). Set CHROME to use another binary.
// Useful query parameters are listed in src/game/main.js.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [out, query = ''] = args.filter((a) => !a.startsWith('--'));
if (!out) {
  console.error('usage: node tools/shot.mjs <out.png> ["query"] [--page=] [--size=WxH] [--scale=] [--budget=ms] [--port=]');
  process.exit(2);
}
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const page = flags.page ?? 'index.html';
const [width, height] = (flags.size ?? '1440x900').split('x');
const url = `http://localhost:${flags.port ?? 5180}/${page}${query ? `?${query}` : ''}`;
const outPath = resolve(out);
const profile = mkdtempSync(join(tmpdir(), 'rtt-shot-'));
rmSync(outPath, { force: true });

const child = spawn(
  chrome,
  [
    '--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--mute-audio',
    '--enable-logging=stderr', `--window-size=${width},${height}`, `--force-device-scale-factor=${flags.scale ?? 1}`,
    `--virtual-time-budget=${flags.budget ?? 4000}`, `--screenshot=${outPath}`, url,
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
let log = '';
child.stderr.on('data', (chunk) => (log += chunk));

// Headless Chrome does not always exit after writing the screenshot, so wait
// for the file to settle and then stop it.
const deadline = Date.now() + 60_000;
let lastSize = -1;
const timer = setInterval(() => {
  const size = existsSync(outPath) ? statSync(outPath).size : -1;
  const settled = size > 0 && size === lastSize;
  lastSize = size;
  if (!settled && Date.now() < deadline) return;
  clearInterval(timer);
  child.kill('SIGKILL');
  setTimeout(() => {
    rmSync(profile, { recursive: true, force: true });
    const lines = log.split('\n').filter((l) => l.includes('CONSOLE')).map((l) => l.replace(/^\[[^\]]*\]\s*/, ''));
    if (lines.length) console.log(lines.join('\n'));
    console.log(settled ? `saved ${outPath}` : 'timed out without a screenshot');
    process.exit(settled ? 0 : 1);
  }, 300);
}, 250);
