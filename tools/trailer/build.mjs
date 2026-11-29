#!/usr/bin/env node
// Make the trailer: trailer/pdoom-tactics-trailer.mp4.
//
//   node tools/trailer/build.mjs            everything that is missing, then the cut
//   node tools/trailer/build.mjs vo         only the narration (Gemini speech; needs the key in .env)
//   node tools/trailer/build.mjs film       only the pictures (the dev server must be running)   [--only=shot,shot]
//   node tools/trailer/build.mjs cut        only the music, the mix and the final file
//   node tools/trailer/build.mjs times      print the cue sheet: when every shot and every line falls
//   node tools/trailer/build.mjs x          a copy for X that opens on the thumbnail (X takes the first frame as the cover)
//   --force redoes a step's work even where it is already there.
//
// The pictures are in shots.mjs and the narrator's words in script.mjs. The
// clips come out of the real game, frame by frame (tools/film.mjs). Eliezer's
// lines are the game's own recordings (assets/voice). The music is synthesised
// by music.py. Intermediate files are in trailer/build (git-ignored).

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { NARRATION, NARRATOR } from './script.mjs';
import shots from './shots.mjs';
import { voiceId, lineId } from '../../src/defs/voice.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const build = join(root, 'trailer', 'build');
const voDir = join(build, 'vo');
const shotDir = join(build, 'shots');
const FINAL = join(root, 'trailer', 'pdoom-tactics-trailer.mp4');
const FPS = 30;
for (const d of [build, voDir, shotDir]) mkdirSync(d, { recursive: true });

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [cmd = 'all'] = args.filter((a) => !a.startsWith('--'));

function run(bin, argv, opts = {}) {
  const r = spawnSync(bin, argv, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
  if (r.error) throw new Error(`${bin}: ${r.error.message}`);
  if (r.status !== 0 && !opts.lenient) throw new Error(`${bin} failed:\n${(r.stderr || '').slice(-1500)}`);
  return r;
}
const duration = (f) => +parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout).toFixed(3);

// ------------------------------------------------------------- narration

async function narration() {
  const key = process.env.GEMINI_API_KEY || (readFileSync(join(root, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m) || [])[1];
  const sigFile = join(voDir, 'made.json');
  const made = existsSync(sigFile) ? JSON.parse(readFileSync(sigFile, 'utf8')) : {};
  for (const [id, [text, style]] of Object.entries(NARRATION)) {
    const sig = voiceId([text, style, NARRATOR].join('|'));
    const dest = join(voDir, `${id}.wav`);
    if (!flags.force && made[id] === sig && existsSync(dest)) continue;
    if (!key) throw new Error('no key: put GEMINI_API_KEY=... in .env');
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'x-goog-api-key': key.trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-3.8-flash-tts',
        input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: NARRATOR }] },
      }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`narration "${id}": ${(j.error && j.error.message) || res.status}`);
    const audio = (j.steps || []).flatMap((s) => (s.type === 'model_output' ? s.content || [] : [])).filter((c) => c.type === 'audio' && c.data).pop();
    const raw = join(voDir, `${id}.raw.wav`);
    writeFileSync(raw, Buffer.from(audio.data, 'base64'));
    // Trim the silence off both ends and bring the peak to a common level.
    const trim = 'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_silence=0.12:start_threshold=-48dB,areverse';
    const peak = parseFloat((run('ffmpeg', ['-hide_banner', '-i', raw, '-af', `${trim},volumedetect`, '-f', 'null', '-'], { lenient: true }).stderr.match(/max_volume: (-?[\d.]+) dB/) || [])[1]);
    run('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', `${trim},volume=${(-1.5 - peak).toFixed(2)}dB`, '-ar', '48000', '-ac', '1', dest]);
    rmSync(raw);
    made[id] = sig;
    writeFileSync(sigFile, JSON.stringify(made, null, 1));
    console.log(`  narrated ${id.padEnd(11)} ${duration(dest).toFixed(2)}s  ${text}`);
  }
}

// ------------------------------------------------------------ cue sheet

/** Where everything falls: each shot's start, and every spoken line with its file and its moment. */
function cues() {
  const eli = JSON.parse(readFileSync(join(root, 'assets', 'voice', 'manifest.json'), 'utf8')).lines;
  let t = 0;
  const out = { shots: [], lines: [], hits: [], total: 0 };
  for (const s of shots) {
    out.shots.push({ name: s.name, start: +t.toFixed(3), seconds: s.seconds, act: s.act || '' });
    if (s.hit) out.hits.push({ t: +(t + (s.hit === true ? 0 : s.hit)).toFixed(3), kind: 'hit' });
    for (const [at, id] of s.vo || []) {
      const file = join(voDir, `${id}.wav`);
      out.lines.push({ who: 'narrator', id, t: +(t + at).toFixed(3), file, dur: existsSync(file) ? duration(file) : 0, shot: s.name, text: NARRATION[id][0] });
    }
    // The men's lines are the game's own recordings: `eli` is Eliezer's, `say` anybody's ([t, who, text]).
    for (const [at, who, text] of [...(s.eli || []).map(([at, text]) => [at, 'eliezer', text]), ...(s.say || [])]) {
      const c = eli[lineId(text, who)];
      if (!c) throw new Error(`${who} has no recording of "${text}"`);
      out.lines.push({ who, id: lineId(text, who), t: +(t + at).toFixed(3), file: join(root, 'assets', 'voice', c.src), dur: c.dur, shot: s.name, text });
    }
    for (const [at, kind] of s.sfx || []) out.hits.push({ t: +(t + at).toFixed(3), kind });
    t += s.seconds;
  }
  out.total = +t.toFixed(3);
  out.lines.sort((a, b) => a.t - b.t);
  return out;
}

function printCues(c) {
  for (const s of c.shots) {
    console.log(`${s.start.toFixed(1).padStart(6)}  ${s.name.padEnd(12)} ${String(s.seconds).padStart(4)}s`);
    for (const l of c.lines.filter((q) => q.shot === s.name)) {
      const over = l.t + l.dur - (s.start + s.seconds);
      console.log(`${' '.repeat(8)}${l.t.toFixed(2).padStart(6)} +${l.dur.toFixed(2)}s  ${l.who.toUpperCase().padEnd(8)}  ${l.text}${over > 0.25 ? `   <-- runs ${over.toFixed(2)}s past the cut` : ''}`);
    }
  }
  const clash = c.lines.filter((l, i) => i && c.lines[i - 1].t + c.lines[i - 1].dur > l.t + 0.05);
  for (const l of clash) console.log(`!! "${l.text}" starts before the line before it has finished`);
  console.log(`total ${c.total}s`);
}

// --------------------------------------------------------------- pictures

function film() {
  const want = shots.filter((s) => flags.force || !existsSync(join(shotDir, `${s.name}.mp4`)) || (typeof flags.only === 'string' && flags.only.split(',').includes(s.name)));
  const names = (typeof flags.only === 'string' ? want.filter((s) => flags.only.split(',').includes(s.name)) : want).map((s) => s.name);
  if (!names.length) return;
  console.log(`filming ${names.length} shot(s)`);
  run('node', [join(root, 'tools', 'film.mjs'), join(here, 'shots.mjs'), `--only=${names.join(',')}`, `--out=${shotDir}`, `--fps=${FPS}`], { stdio: 'inherit' });
}

// -------------------------------------------------------------------- cut

function cut() {
  const c = cues();
  writeFileSync(join(build, 'cues.json'), JSON.stringify(c, null, 1));
  for (const s of shots) if (!existsSync(join(shotDir, `${s.name}.mp4`))) throw new Error(`shot "${s.name}" has not been filmed`);
  // Pictures: the clips end to end. They were all made by the same encoder with the same settings.
  const list = join(build, 'concat.txt');
  writeFileSync(list, shots.map((s) => `file '${join(shotDir, `${s.name}.mp4`)}'`).join('\n') + '\n');
  const silent = join(build, 'picture.mp4');
  run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silent]);
  // Music and effects, written to fit the cue sheet.
  run('python3', [join(here, 'music.py'), join(build, 'cues.json'), join(build, 'music.wav')], { stdio: 'inherit' });
  // The mix: every spoken line at its moment; the music ducks under whoever is speaking.
  const inputs = ['-i', silent, '-i', join(build, 'music.wav')];
  const parts = [];
  const names = [];
  c.lines.forEach((l, i) => {
    inputs.push('-i', l.file);
    // The narrator is deep and close: his boom is trimmed. Eliezer mutters: he is evened out, lifted and given
    // some edge, or the beat swallows him. (Found by having the soundtrack transcribed: two of his lines were lost.)
    const voice = l.who === 'narrator'
      ? 'highpass=f=90,equalizer=f=115:t=q:w=1.1:g=-5,acompressor=threshold=-20dB:ratio=3:attack=8:release=160:makeup=2dB,volume=0.9'
      : 'highpass=f=110,acompressor=threshold=-24dB:ratio=3:attack=6:release=150:makeup=6dB,equalizer=f=3100:t=q:w=1.3:g=3,volume=1.0';
    parts.push(`[${i + 2}:a]aresample=48000,${voice},aformat=channel_layouts=stereo,adelay=${Math.round(l.t * 1000)}:all=1[v${i}]`);
    names.push(`[v${i}]`);
  });
  parts.push(`${names.join('')}amix=inputs=${names.length}:normalize=0:duration=longest,apad=whole_dur=${c.total},asplit=2[speech][key]`);
  parts.push('[1:a]aresample=48000,aformat=channel_layouts=stereo[m]');
  parts.push('[m][key]sidechaincompress=threshold=0.012:ratio=10:attack=25:release=380:makeup=1[ducked]');
  // Brought to the loudness the web expects (-15 LUFS), with a ceiling, and faded out at the end.
  parts.push(`[ducked][speech]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-15:TP=-2:LRA=11,alimiter=limit=0.76:level=false,atrim=0:${c.total},afade=t=out:st=${(c.total - 1.2).toFixed(2)}:d=1.2[a]`);
  mkdirSync(dirname(FINAL), { recursive: true });
  // The clips are kept nearly lossless; the finished film is encoded once, at a size that can be posted.
  run('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', parts.join(';'), '-map', '0:v', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '5500k', '-bufsize', '11000k', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', String(c.total), FINAL]);
  console.log(`\nwrote ${FINAL.replace(root + '/', '')}  (${duration(FINAL).toFixed(1)}s)`);
}

// ------------------------------------------------------------ for X

/**
 * trailer/pdoom-tactics-trailer-x.mp4: the same film for posting on X, which uses a video's first frame as its
 * cover and offers no way to choose another. The film opens on a fade from black, so this copy opens instead on the
 * thumbnail (trailer/poster.jpg) for 0.4 s; the sound is moved back by the same. (Not in git: remake it from these.)
 */
function forX() {
  const out = join(root, 'trailer', 'pdoom-tactics-trailer-x.mp4');
  const lead = 0.4;
  run('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', String(lead), '-i', join(root, 'trailer', 'poster.jpg'), '-i', FINAL,
    '-filter_complex', `[0:v]scale=1920:1080:in_range=pc:out_range=tv,setsar=1,format=yuv420p[p];[1:v]setsar=1,format=yuv420p[f];[p][f]concat=n=2:v=1:a=0[v];[1:a]adelay=${lead * 1000}:all=1[a]`,
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '20', '-maxrate', '8000k', '-bufsize', '16000k',
    '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out]);
  console.log(`wrote ${out.replace(root + '/', '')}  (${duration(out).toFixed(1)}s)`);
}

if (cmd === 'x') forX();
else if (cmd === 'vo') await narration();
else if (cmd === 'film') film();
else if (cmd === 'times') printCues(cues());
else if (cmd === 'cut') cut();
else if (cmd === 'all') {
  await narration();
  film();
  printCues(cues());
  cut();
} else {
  console.error('usage: node tools/trailer/build.mjs [vo | film | cut | times | x] [--force] [--only=shot,shot]');
  process.exit(2);
}
