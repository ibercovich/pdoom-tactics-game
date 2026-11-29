#!/usr/bin/env node
// Development server: serves the project folder and lets the level editor
// save levels to disk. No dependencies.
//
//   node server.mjs [--port=5180]
//
// GET  /api/levels        -> levels/index.json
// PUT  /api/levels/<id>   -> writes levels/<id>.json and refreshes the index

import { createServer } from 'node:http';
import { readFile, writeFile, stat, readdir } from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import { resolve, join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLevel, serializeLevel, normalizeLevel } from './src/sim/level.js';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const portArg = process.argv.find((a) => a.startsWith('--port='));
const port = Number(portArg ? portArg.split('=')[1] : process.env.PORT || 5180);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webp': 'image/webp',
};

async function writeIndex() {
  const file = join(root, 'levels', 'index.json');
  const prev = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { levels: [], upcoming: [] };
  const order = prev.levels.map((l) => l.id);
  const ids = (await readdir(join(root, 'levels'))).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
  ids.sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999) || a.localeCompare(b));
  const levels = [];
  for (const id of ids) {
    const j = JSON.parse(await readFile(join(root, 'levels', `${id}.json`), 'utf8'));
    const who = (j.entities.find((e) => e.type === 'player') || {}).who;
    levels.push({ id, title: j.title, source: j.source, blurb: j.blurb, ...(who && who !== 'eliezer' ? { who } : {}), ...(j.art ? { art: j.art } : {}) });
  }
  await writeFile(file, JSON.stringify({ levels, upcoming: prev.upcoming || [] }, null, 2) + '\n');
}

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname);

    if (path === '/api/levels' && req.method === 'GET') {
      return send(res, 200, await readFile(join(root, 'levels', 'index.json')), TYPES['.json']);
    }
    const m = path.match(/^\/api\/levels\/([a-z0-9][a-z0-9-]{0,60})$/);
    if (m && req.method === 'PUT') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4e6) return send(res, 413, 'too large');
      }
      const json = normalizeLevel(JSON.parse(body));
      json.id = m[1];
      const { errors, warnings } = validateLevel(json);
      await writeFile(join(root, 'levels', `${m[1]}.json`), serializeLevel(json));
      await writeIndex();
      return send(res, 200, JSON.stringify({ ok: true, errors, warnings }), TYPES['.json']);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');

    let rel = normalize(path).replace(/^([/\\])+/, '');
    if (rel === '' || rel.endsWith(sep)) rel += 'index.html';
    const file = resolve(root, rel);
    if (file !== root && !file.startsWith(root + sep)) return send(res, 403, 'forbidden');
    const st = await stat(file).catch(() => null);
    if (!st || !st.isFile()) return send(res, 404, 'not found');
    const type = TYPES[extname(file)] || 'application/octet-stream';
    // A video is asked for in pieces (and some browsers will not play one served any other way).
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      const size = st.size;
      const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (!(from <= to && from < size)) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(file, { start: from, end: to }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  } catch (err) {
    send(res, 500, String(err && err.message ? err.message : err));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`p(doom) tactics: http://localhost:${port}/  ·  editor: http://localhost:${port}/editor.html`);
});
