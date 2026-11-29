#!/usr/bin/env node
// Put together the folder that is published: only what a browser asks for.
//
//   node tools/site.mjs [--out=dist]     then:  npx wrangler deploy
//
// The game needs no build step, and this is not one: files are copied as they
// are. It exists because the project folder also holds things that must never
// be published (the .env with the voice key, the raw art, the working notes,
// the tools) and one thing that is too big to be (the trailer: a static host
// takes files up to 25 MiB, so a smaller encode of it is made with ffmpeg and
// published under the same name).
//
// It copies by a list of what is wanted, not by leaving out what is not, and
// then checks the result: nothing over the size limit, nothing that looks like
// a secret, and every file the two pages name is there.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const out = resolve(root, flags.out || 'dist');
const LIMIT = 25 * 1024 * 1024; // the largest single file a Cloudflare Worker's static assets may hold
const TRAILER = 'trailer/pdoom-tactics-trailer.mp4';

const fail = (msg) => {
  console.error(`site: ${msg}`);
  process.exit(1);
};
if (out === root || !out.startsWith(root + '/')) fail('the output folder must be inside the project');

/** Every file under a folder of the project, as paths relative to the project. */
function walk(dir) {
  const list = [];
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) list.push(...walk(rel));
    else if (e.isFile()) list.push(rel);
  }
  return list;
}

// What a browser asks for, and nothing else.
const wanted = [
  'index.html', 'editor.html', 'style.css',
  ...walk('src').filter((f) => f.endsWith('.js')),
  ...walk('levels').filter((f) => f.endsWith('.json') || f.endsWith('.js')),
  ...walk('assets').filter((f) => !f.startsWith('assets/raw/') && !f.startsWith('assets/voice/audition/')),
  'trailer/poster.jpg',
];

rmSync(out, { recursive: true, force: true });
for (const f of wanted) {
  if (!existsSync(join(root, f))) fail(`missing ${f}`);
  mkdirSync(dirname(join(out, f)), { recursive: true });
  cpSync(join(root, f), join(out, f));
}

// The trailer, small enough to host. The encode is kept in trailer/build (not in git) and redone when the film changes.
{
  const src = join(root, TRAILER);
  const web = join(root, 'trailer', 'build', 'trailer-web.mp4');
  if (!existsSync(src)) fail(`missing ${TRAILER}`);
  if (statSync(src).size <= LIMIT) cpSync(src, join(out, TRAILER));
  else {
    if (!existsSync(web) || statSync(web).mtimeMs < statSync(src).mtimeMs) {
      console.log('site: encoding a smaller trailer for the web (ffmpeg)...');
      mkdirSync(dirname(web), { recursive: true });
      // A bitrate ceiling that fits the film into 22 MiB whatever its length (the second trailer runs 130 s).
      const seconds = parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], { encoding: 'utf8' }).stdout) || 90;
      const kbps = Math.floor((22 * 8 * 1048576) / seconds / 1000) - 128;
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-maxrate', `${kbps}k`, '-bufsize', `${2 * kbps}k`,
        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', web], { stdio: 'inherit' });
      if (r.status !== 0) fail('ffmpeg could not encode the trailer (is it installed?)');
    }
    cpSync(web, join(out, TRAILER));
  }
}

// ---- Checks on what is about to be published.
const files = [];
(function list(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) list(p);
    else files.push(p);
  }
})(out);
const rel = (p) => relative(out, p);

// 1. Nothing hidden, nothing too big.
for (const p of files) {
  if (rel(p).split('/').some((part) => part.startsWith('.'))) fail(`a hidden file got in: ${rel(p)}`);
  if (statSync(p).size > LIMIT) fail(`${rel(p)} is ${(statSync(p).size / 1048576).toFixed(1)} MiB: over the 25 MiB limit`);
}

// 2. Nothing secret. The values in .env must not appear anywhere, nor anything shaped like a key.
const TEXT = new Set(['.html', '.js', '.json', '.css', '.svg', '.txt', '.md']);
const secrets = [];
if (existsSync(join(root, '.env'))) {
  for (const line of readFileSync(join(root, '.env'), 'utf8').split('\n')) {
    const m = /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.+?)\s*$/.exec(line);
    if (m && m[1].replace(/^["']|["']$/g, '').length >= 8) secrets.push(m[1].replace(/^["']|["']$/g, ''));
  }
}
// (A key is a long unbroken run of letters and digits; a recording's file name, which is words joined by hyphens, is not.)
const shaped = [/AIza[0-9A-Za-z_-]{30,}/, /(?<![A-Za-z0-9-])sk-(?:[a-z]+-)?[A-Za-z0-9]{32,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /GEMINI_API_KEY\s*=/];
for (const p of files) {
  if (!TEXT.has(extname(p))) continue;
  const text = readFileSync(p, 'utf8');
  if (secrets.some((s) => text.includes(s))) fail(`${rel(p)} contains a value from .env. Nothing was published; find out how it got there.`);
  const hit = shaped.find((re) => re.test(text));
  if (hit) fail(`${rel(p)} contains something shaped like a key (${hit}).`);
}

// 3. What the two pages name is there.
for (const page of ['index.html', 'editor.html']) {
  const html = readFileSync(join(out, page), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"#?]+)(?:[?#][^"]*)?"/g)) {
    const url = m[1];
    if (/^[a-z]+:/.test(url) || url.startsWith('//')) continue;
    if (!existsSync(join(out, url))) fail(`${page} names ${url}, which is not in the folder`);
  }
}

const total = files.reduce((n, p) => n + statSync(p).size, 0);
const biggest = files.map((p) => [statSync(p).size, rel(p)]).sort((a, b) => b[0] - a[0]).slice(0, 3);
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
// Everything is served to be checked again on each visit (the files keep their names when they change), except the
// trailer: kept by Cloudflare's cache for a day, which is also what lets it be sent in pieces, as a video player asks.
writeFileSync(join(out, '_headers'), '/trailer/*\n  Cache-Control: public, max-age=86400\n');
console.log(`site: ${files.length + 1} files, ${(total / 1048576).toFixed(1)} MiB in ${relative(root, out) || '.'}/ · largest: ${biggest.map(([n, f]) => `${f} ${(n / 1048576).toFixed(1)} MiB`).join(', ')}`);
console.log('site: checked: no hidden files, nothing over 25 MiB, no secrets, both pages complete');
