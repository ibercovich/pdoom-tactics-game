#!/usr/bin/env node
// Make the recordings of Eliezer's lines. The lines are in src/defs/voice.js
// (plus what he says in each level); each becomes assets/voice/<id>.mp3 and an
// entry in assets/voice/manifest.json, which is all the game needs. Only lines
// that are new, or whose words, delivery or voice have changed, are made again.
//
//   node tools/voice.mjs                  make what is missing, with Gemini speech synthesis
//   node tools/voice.mjs list             every line and whether it has a recording
//   node tools/voice.mjs audition ["a line"]   one line in each candidate voice -> assets/voice/audition/ (to choose by ear)
//   node tools/voice.mjs check             have each recording transcribed and compare it with its line (--only= works here too)
//   flags: --force  redo everything      --only=<part of a category or line>      --voice=<name>   --model=<id>
//          --dry    say what would be made, make nothing
//
// The key is read from GEMINI_API_KEY, or from a line GEMINI_API_KEY=... in .env (git-ignored).
// It is sent only to Google's API, in a header. Needs ffmpeg and ffprobe.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { VOICE_CANDIDATES, line, levelLines, standingLines, voiceId } from '../src/defs/voice.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [cmd = 'make', ...rest] = args.filter((a) => !a.startsWith('--'));

const model = flags.model || 'gemini-3.8-flash-tts';
const voice = typeof flags.voice === 'string' ? flags.voice : null; // one voice for everything, instead of each speaker's own
const outDir = join(root, 'assets', 'voice');
const manifestFile = join(outDir, 'manifest.json');
const API = 'https://generativelanguage.googleapis.com/v1beta/interactions';

function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const env = join(root, '.env');
  const m = existsSync(env) && readFileSync(env, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m);
  if (m) return m[1].trim();
  console.error('no key: set GEMINI_API_KEY, or put GEMINI_API_KEY=... in .env');
  process.exit(1);
}

/** Every line anybody can say: [{ text, say, style, id, who, voice, from }], each once. */
function allLines() {
  const out = new Map();
  for (const l of standingLines()) if (!out.has(l.id)) out.set(l.id, l);
  const index = JSON.parse(readFileSync(join(root, 'levels', 'index.json'), 'utf8'));
  for (const { id } of index.levels) {
    const json = JSON.parse(readFileSync(join(root, 'levels', `${id}.json`), 'utf8'));
    for (const entry of levelLines(json)) {
      const l = { ...entry, from: id };
      if (!out.has(l.id)) out.set(l.id, l);
    }
  }
  return [...out.values()];
}

/** What a recording was made from: if this changes, it is made again. */
const signature = (l) => voiceId([l.say, l.style, voice || l.voice, model].join('|'));

function run(bin, argv, opts = {}) {
  const r = spawnSync(bin, argv, { encoding: 'utf8', ...opts });
  if (r.error) throw new Error(`${bin}: ${r.error.message}`);
  return r;
}

/** Trim the silence off both ends, bring the peak to a common level, and write an mp3. Returns its length in seconds. */
function master(src, dest) {
  const trim = 'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=-48dB,areverse';
  const probe = run('ffmpeg', ['-hide_banner', '-i', src, '-af', `${trim},volumedetect`, '-f', 'null', '-']);
  const peak = parseFloat((probe.stderr.match(/max_volume: (-?[\d.]+) dB/) || [])[1]);
  if (!Number.isFinite(peak)) throw new Error('no sound in what came back');
  const gain = Math.min(18, -2 - peak);
  const r = run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', `${trim},volume=${gain.toFixed(2)}dB`, '-ar', '24000', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '64k', dest]);
  if (r.status !== 0) throw new Error(r.stderr.trim());
  const d = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dest]);
  return +parseFloat(d.stdout).toFixed(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ask Gemini to speak one line; returns the audio as a buffer and whether it is a finished WAV. */
async function synthesise(l, key, withVoice = voice || l.voice) {
  const body = {
    model,
    input: [{ type: 'user_input', content: [{ type: 'text', text: l.say, annotations: [{ type: 'speech_metadata', style: l.style }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: withVoice }] },
  };
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await res.text();
    let j = {};
    try {
      j = JSON.parse(text);
    } catch {
      /* not JSON: reported below */
    }
    if (res.ok) {
      const audio = (j.steps || []).flatMap((s) => (s.type === 'model_output' ? s.content || [] : [])).filter((c) => c.type === 'audio' && c.data).pop();
      if (!audio) throw new Error(`no audio in the answer: ${text.slice(0, 300)}`);
      return Buffer.from(audio.data, 'base64');
    }
    const msg = (j.error && j.error.message) || text.slice(0, 300);
    if (res.status === 402 || /credits are depleted|billing/i.test(msg)) {
      const e = new Error(msg.trim());
      e.fatal = true;
      throw e;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
}

/** One line to one mp3. Returns its length. */
async function record(l, dest, key, withVoice = voice || l.voice) {
  const tmp = mkdtempSync(join(tmpdir(), 'voice-'));
  try {
    const buf = await synthesise(l, key, withVoice);
    const wav = buf.slice(0, 4).toString('latin1') === 'RIFF';
    let src = join(tmp, wav ? 'a.wav' : 'a.pcm');
    writeFileSync(src, buf);
    if (!wav) {
      // Headerless 24 kHz 16-bit mono: give it a container ffmpeg can read.
      const w = join(tmp, 'a.wav');
      const r = run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', src, w]);
      if (r.status !== 0) throw new Error(r.stderr.trim());
      src = w;
    }
    return master(src, dest);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** A recording far longer than its words need has probably had its stage directions read out. */
const suspicious = (l, dur) => dur < 0.25 || dur > 1.2 + l.say.split(/\s+/).length * 0.75;

const lines = allLines();
const readManifest = () => (existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : { lines: {} });

if (cmd === 'list') {
  const have = readManifest().lines;
  for (const l of lines) console.log(`${have[l.id] ? 'voiced' : '  -   '}  ${l.from.padEnd(24)} ${l.text}`);
  console.log(`\n${lines.length} lines · ${lines.filter((l) => have[l.id]).length} voiced · ${lines.filter((l) => !have[l.id]).length} without a recording`);
} else if (cmd === 'audition') {
  // --who=<character> auditions in that character's delivery, into a folder of its own.
  const l = line(rest.join(' ') || 'Your map is my territory. Gotta lower that p doom.', flags.who);
  const dir = join(root, 'assets', 'voice', 'audition', ...(flags.who ? [flags.who] : []));
  mkdirSync(dir, { recursive: true });
  const key = apiKey();
  for (const v of flags.voice ? flags.voice.split(',') : VOICE_CANDIDATES) {
    try {
      const dur = await record(l, join(dir, `${v}.mp3`), key, v);
      console.log(`${v.padEnd(14)} ${dur}s  ${join(dir, `${v}.mp3`).slice(root.length + 1)}`);
    } catch (e) {
      console.error(`${v}: ${e.message}`);
      if (e.fatal) process.exit(1);
    }
  }
  console.log(`\nlisten:  open ${dir}\nthen set VOICE_NAME in src/defs/voice.js and run  node tools/voice.mjs`);
} else if (cmd === 'check') {
  // Nobody has to listen to ninety clips to know they say the right words: a
  // speech model reads each back, and the ones that differ are listed.
  const key = apiKey();
  const manifest = readManifest();
  // Compared letter by letter with spacing, contractions and spelling evened out: a transcript
  // writes "paper clip", "I'm" and "data centers" where the line has "paperclip", "I am" and "datacentres".
  const words = (t) => [...t.toLowerCase().replace(/gotta/g, 'got to').replace(/i'm/g, 'i am').replace(/it's/g, 'it is').replace(/tres\b/g, 'ters').replace(/[^a-z0-9]+/g, '')];
  const distance = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const only = typeof flags.only === 'string' ? flags.only.toLowerCase() : null;
  let ok = 0;
  const bad = [];
  for (const l of lines) {
    const c = manifest.lines[l.id];
    if (!c || (only && !l.from.toLowerCase().includes(only) && !l.text.toLowerCase().includes(only))) continue;
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${flags.listener || 'gemini-3.8-flash'}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: 'audio/mp3', data: readFileSync(join(outDir, c.src)).toString('base64') } }, { text: 'Transcribe this recording word for word. Reply with only the words spoken, nothing else.' }] }],
        generationConfig: { temperature: 0 },
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      console.error(`could not check "${l.text}": ${(j.error && j.error.message) || res.status}`);
      if (res.status === 402) process.exit(1);
      continue;
    }
    const heard = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map((p) => p.text || '').join('').trim();
    const want = words(l.say);
    const off = distance(want, words(heard));
    if (off <= Math.max(2, Math.round(want.length * 0.1))) ok++;
    else bad.push(`  ${c.src}\n     line:  ${l.say}\n     heard: ${heard}`);
  }
  console.log(`${ok} recordings say their line${bad.length ? `; ${bad.length} do not:\n${bad.join('\n')}` : '; none differ'}`);
} else if (cmd === 'make') {
  mkdirSync(outDir, { recursive: true });
  const manifest = readManifest();
  const only = typeof flags.only === 'string' ? flags.only.toLowerCase() : null;
  const todo = lines.filter((l) => {
    if (only && !l.from.toLowerCase().includes(only) && !l.text.toLowerCase().includes(only)) return false;
    const have = manifest.lines[l.id];
    return flags.force || !have || have.sig !== signature(l) || !existsSync(join(outDir, have.src));
  });
  console.log(`${lines.length} lines; ${todo.length} to record with ${model}${voice ? ` as ${voice}` : ''}${flags.dry ? ' (dry run)' : ''}`);
  if (flags.dry) {
    for (const l of todo) console.log(`  ${l.from.padEnd(24)} ${l.text}`);
    process.exit(0);
  }
  const key = todo.length ? apiKey() : null;
  const save = () => {
    manifest.voices = Object.fromEntries(lines.map((l) => [l.who, voice || l.voice]));
    delete manifest.voice;
    manifest.engine = model;
    manifest.lines = Object.fromEntries(Object.entries(manifest.lines).sort(([a], [b]) => (a < b ? -1 : 1)));
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
  };
  let made = 0;
  const odd = [];
  for (const l of todo) {
    try {
      const dur = await record(l, join(outDir, `${l.id}.mp3`), key);
      manifest.lines[l.id] = { src: `${l.id}.mp3`, dur, sig: signature(l), text: l.text };
      made++;
      if (suspicious(l, dur)) odd.push(`${dur}s  ${l.text}`);
      console.log(`  ${String(dur).padStart(5)}s  ${l.who.padEnd(8)} ${l.text}`);
      if (made % 8 === 0) save();
    } catch (e) {
      console.error(`  FAILED  ${l.text}\n          ${e.message}`);
      if (e.fatal) {
        save();
        console.error(`\nstopped: the key's project cannot pay for speech. ${made} recorded, ${todo.length - made} still to do. Run this again once it has credit.`);
        process.exit(1);
      }
    }
  }
  // Recordings of lines that no longer exist go, unless only part of the list was asked for.
  if (!only) {
    const wanted = new Set(lines.map((l) => l.id));
    for (const id of Object.keys(manifest.lines)) if (!wanted.has(id)) delete manifest.lines[id];
    for (const f of readdirSync(outDir)) if (f.endsWith('.mp3') && !wanted.has(f.slice(0, -4))) rmSync(join(outDir, f));
  }
  save();
  console.log(`\n${made} recorded; ${Object.keys(manifest.lines).length} of ${lines.length} lines have a recording in ${outDir.replace(root + '/', '')}`);
  if (odd.length) console.log(`\ncheck these by ear (their length is odd for their words):\n  ${odd.join('\n  ')}`);
} else {
  console.error('usage: node tools/voice.mjs [make | list | check | audition ["a line"]] [--force] [--only=] [--voice=] [--model=] [--dry]');
  process.exit(2);
}
