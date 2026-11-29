// Eliezer's voice. Decides whether an occasion gets a line and which, plays its
// recording if there is one, and hands the words back to be shown: a line is
// always text first, so nothing depends on the recordings existing.
//
// The recordings are listed in assets/voice/manifest.json (tools/voice.mjs
// makes them). A line with no recording is shown and not heard.

import { BARKS, BARKS_OF, line, lineId } from '../defs/voice.js';

const now = () => performance.now() / 1000;
/** Roughly how long a line takes to say, when there is no recording to measure. */
const guess = (text) => 0.6 + text.split(/\s+/).length * 0.32;

export class Voice {
  constructor(sound, base = '') {
    this.sound = sound;
    this.base = base;
    this.on = true; // the VOICE button: off means he says nothing at all
    this.clips = new Map(); // line id -> { url, dur, data, buffer }
    this.cur = null; // the line in progress: { src, pri, end, id }
    this.lastPick = {}; // the line last used for each occasion, so it is not said twice running
    this.gain = null;
    this.played = 0; // recordings started so far
  }

  /**
   * Read the lists of recordings and fetch the files. They are kept as they
   * come (a couple of megabytes of mp3) and decoded when wanted: decoded, all
   * of them together would be tens of megabytes of samples.
   */
  async load() {
    const read = async (dir) => {
      try {
        const res = await fetch(`${this.base}assets/voice/${dir}manifest.json`);
        if (!res.ok) return;
        const m = await res.json();
        for (const [id, c] of Object.entries(m.lines || {})) {
          if (!this.clips.has(id)) this.clips.set(id, { url: `${this.base}assets/voice/${dir}${c.src}`, dur: c.dur, data: null, buffer: null });
        }
      } catch {
        /* no recordings: the lines are still shown */
      }
    };
    await read('');
    // A few at a time, shortest first: the remarks are wanted before the long story lines.
    const queue = [...this.clips.values()].sort((p, q) => p.dur - q.dur);
    const next = () => {
      const clip = queue.shift();
      if (!clip) return;
      fetch(clip.url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => {
          clip.data = b;
        })
        .catch(() => {})
        .then(next);
    };
    for (let n = 0; n < 4; n++) next();
  }

  /** Is he in the middle of a line? */
  get busy() {
    return !!this.cur && now() < this.cur.end;
  }

  stop() {
    if (this.cur && this.cur.src) {
      try {
        this.cur.src.stop();
      } catch {
        /* already finished */
      }
    }
    this.cur = null;
  }

  /** Begin a line. Whether or not it has a recording, he is busy for as long as it takes to say. */
  start(l, pri) {
    this.stop();
    const clip = this.clips.get(l.id);
    const c = this.sound.ctx;
    const cur = { src: null, pri, end: now() + (clip ? clip.dur : guess(l.text)), id: l.id };
    this.cur = cur;
    if (!clip || !c || this.sound.muted || !(clip.buffer || clip.data)) return false;
    if (!this.gain) {
      this.gain = c.createGain();
      this.gain.gain.value = 1.5; // speech sits above the rain and the synthesised effects
      this.gain.connect(this.sound.master);
    }
    const play = (buffer) => {
      if (this.cur !== cur || this.sound.muted) return; // something else was said, or he was cut off, in the meantime
      cur.src = c.createBufferSource();
      cur.src.buffer = buffer;
      cur.src.connect(this.gain);
      cur.src.start();
      this.played++;
    };
    if (clip.buffer) play(clip.buffer);
    else {
      // decodeAudioData takes the bytes it is given, so it gets a copy.
      c.decodeAudioData(clip.data.slice(0)).then(
        (buffer) => {
          if (clip.dur < 4) clip.buffer = buffer; // a remark will be wanted again; a story line is said once
          play(buffer);
        },
        () => {},
      );
    }
    return true;
  }

  /**
   * Something has happened that he might remark on (an occasion in BARKS).
   * Returns the line to show, or null if he keeps quiet: he is switched off,
   * the occasion's luck ran out, he is saying something that matters at least
   * as much, or he has not been silent long enough for this to be worth it.
   */
  bark(occasion, who = 'eliezer') {
    const B = (BARKS_OF[who] || BARKS)[occasion];
    if (!B || !this.on) return null;
    if (this.busy) {
      if (B.pri <= this.cur.pri) return null;
    } else if (this.cur && now() - this.cur.end < B.gap) return null;
    if (Math.random() > B.chance) return null;
    let n = Math.floor(Math.random() * B.lines.length);
    const slot = `${who}:${occasion}`;
    if (B.lines.length > 1 && n === this.lastPick[slot]) n = (n + 1) % B.lines.length;
    this.lastPick[slot] = n;
    const l = line(B.lines[n], who);
    this.start(l, B.pri);
    return l;
  }

  /** Say exactly this, a line the game is already showing: the story, and what the rules make him say. */
  speak(text, who = 'eliezer', pri = 3) {
    if (!this.on) return false;
    if (this.busy && pri < this.cur.pri) return false;
    return this.start({ id: lineId(text, who), text }, pri);
  }
}
